/* ============================================================
   routing.js — محرّك التوجيه التلقائي للبلاغات
   يربط كل تصنيف فرعي بمهندس/فني مختص، ويُسند البلاغ تلقائياً
   عند إنشائه. الإعدادات كلها في قاعدة البيانات (routing_rules).
   ============================================================ */
'use strict';

const db = require('../db');
const { addHistory, notifyUser } = require('./notify');

/* يحوّل اسم التصنيف الفرعي (كما هو مخزَّن نصياً في البلاغ) إلى معرّفه.
   نطابق باسم التصنيف الفرعي + اسم التصنيف الرئيسي لتفادي تكرار الأسماء. */
function resolveSubcategoryId(categoryName, subcategoryName) {
  if (!subcategoryName) return null;
  const row = db.prepare(
    `SELECT s.id FROM subcategories s
     JOIN categories c ON c.id = s.category_id
     WHERE s.name = ? AND (? IS NULL OR c.name = ?)
     ORDER BY (c.name = ?) DESC LIMIT 1`
  ).get(subcategoryName, categoryName || null, categoryName || null, categoryName || null);
  return row ? row.id : null;
}

/* يختار القاعدة الأنسب لبلاغ: يفضّل القاعدة الشرطية المطابقة (materials/no_materials)
   ثم القاعدة العامة (any). يُرجع null إن لم توجد قاعدة فعّالة. */
function findRule(subcategoryId, needsMaterials) {
  if (!subcategoryId) return null;
  const wanted = needsMaterials ? 'materials' : 'no_materials';
  const rules = db.prepare(
    `SELECT * FROM routing_rules WHERE subcategory_id = ? AND active = 1`
  ).all(subcategoryId);
  if (!rules.length) return null;
  return rules.find((r) => r.condition === wanted) || rules.find((r) => r.condition === 'any') || null;
}

/* يحلّل وجهة التوجيه لبلاغ دون تنفيذ أي تغيير — مفيد للمعاينة.
   يُرجع { matched, action, assignee } */
function resolve(report) {
  const subId = resolveSubcategoryId(report.category, report.subcategory);
  const rule = findRule(subId, report.needs_materials);
  if (!rule) return { matched: false };
  if (rule.action === 'review') return { matched: true, action: 'review', assignee: null };
  let assignee = null;
  if (rule.assignee_id) {
    assignee = db.prepare("SELECT * FROM users WHERE id = ? AND role = 'tech' AND active = 1").get(rule.assignee_id) || null;
  }
  return { matched: true, action: 'assign', assignee };
}

/* يُطبّق التوجيه التلقائي على بلاغ منشأ حديثاً (يجب ألا يكون مُسنداً بعد).
   يسند المهندس/الفني المختص، يضيف للخط الزمني، ويُشعر المُعيَّن.
   يُرجع وصفاً للنتيجة، ولا يرمي استثناءً أبداً. */
function autoAssign(reportId) {
  try {
    const report = db.prepare('SELECT * FROM reports WHERE id = ?').get(reportId);
    if (!report || report.tech_id) return { applied: false, reason: 'assigned_or_missing' };

    const r = resolve(report);
    if (!r.matched) return { applied: false, reason: 'no_rule' };

    if (r.action === 'review') {
      addHistory(reportId, {
        event: 'routing_review', title: 'التوجيه التلقائي: للمراجعة',
        note: 'القاعدة تقضي بإبقاء البلاغ للمراجعة اليدوية دون إسناد تلقائي.',
        tone: 'blue', icon: 'clipboard',
      });
      return { applied: true, action: 'review' };
    }

    if (!r.assignee) {
      addHistory(reportId, {
        event: 'routing_failed', title: 'تعذّر التوجيه التلقائي',
        note: 'يوجد ربط لكن المهندس المختص غير متاح حالياً — البلاغ بانتظار الإسناد اليدوي.',
        tone: 'gold', icon: 'bell',
      });
      return { applied: false, reason: 'assignee_unavailable' };
    }

    db.prepare("UPDATE reports SET tech_id = ?, status = 'progress', updated_at = datetime('now') WHERE id = ?")
      .run(r.assignee.id, reportId);
    addHistory(reportId, {
      event: 'auto_assign', title: 'توجيه تلقائي للمهندس المختص',
      note: `أُسند البلاغ تلقائياً إلى ${r.assignee.name} حسب التصنيف الفرعي «${report.subcategory}».`,
      tone: 'green', icon: 'wrench',
    });
    notifyUser(r.assignee.id, {
      title: 'تم إسناد بلاغ إليك تلقائياً',
      body: `البلاغ رقم ${reportId} — ${report.title}`,
      link: `report-details.html?id=${reportId}`,
      icon: 'wrench', tone: 'progress', reportId,
    });
    return { applied: true, action: 'assign', assignee: r.assignee };
  } catch (e) {
    console.error('[routing] فشل التوجيه التلقائي:', e.message);
    return { applied: false, reason: 'error' };
  }
}

module.exports = { resolveSubcategoryId, findRule, resolve, autoAssign };
