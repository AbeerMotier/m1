/* ============================================================
   routes/admin.js — مركز التحكّم المرن (للمشرف فقط)
   التوجيه التلقائي · سجل العمليات · نظرة عامة على النظام
   كل الإعدادات في قاعدة البيانات — لا حاجة لتعديل الكود.
   ============================================================ */
'use strict';

const express = require('express');
const db = require('../db');
const { requireRole } = require('../lib/middleware');
const { logAction } = require('../lib/audit');

const router = express.Router();
const adminOnly = requireRole('admin');

/* ============================================================
   نظرة عامة على النظام — أرقام مختصرة للوحة الإدارة
   ============================================================ */
router.get('/summary', adminOnly, (_req, res) => {
  const usersByRole = {};
  db.prepare("SELECT role, COUNT(*) AS c FROM users WHERE active = 1 GROUP BY role").all()
    .forEach((r) => { usersByRole[r.role] = r.c; });

  const categories = db.prepare("SELECT COUNT(*) AS c FROM categories WHERE kind = 'report'").get().c;
  const subcategories = db.prepare(
    "SELECT COUNT(*) AS c FROM subcategories s JOIN categories c ON c.id = s.category_id WHERE c.kind = 'report'"
  ).get().c;
  const routedSubs = db.prepare(
    "SELECT COUNT(DISTINCT subcategory_id) AS c FROM routing_rules WHERE active = 1"
  ).get().c;
  const engineers = db.prepare("SELECT COUNT(*) AS c FROM users WHERE role = 'tech' AND active = 1").get().c;
  const inactiveUsers = db.prepare("SELECT COUNT(*) AS c FROM users WHERE active = 0").get().c;

  res.json({
    users_by_role: usersByRole,
    categories, subcategories,
    routed_subcategories: routedSubs,
    unrouted_subcategories: Math.max(0, subcategories - routedSubs),
    engineers, inactive_users: inactiveUsers,
  });
});

/* ============================================================
   التوجيه التلقائي — مصفوفة (تصنيف فرعي → مهندس مختص)
   ============================================================ */

/* قائمة كل تصنيفات البلاغات الفرعية مع قاعدة التوجيه الحالية + قائمة المهندسين */
router.get('/routing', adminOnly, (_req, res) => {
  const cats = db.prepare("SELECT * FROM categories WHERE kind = 'report' ORDER BY name").all();
  const subs = db.prepare(
    `SELECT s.id, s.name, s.category_id
     FROM subcategories s JOIN categories c ON c.id = s.category_id
     WHERE c.kind = 'report' ORDER BY s.name`
  ).all();
  const rules = db.prepare('SELECT * FROM routing_rules').all();
  const ruleBySub = {};
  // نعتمد قاعدة واحدة بسيطة لكل تصنيف فرعي في الواجهة (condition='any')
  rules.forEach((r) => { if (r.condition === 'any') ruleBySub[r.subcategory_id] = r; });

  const subsByCat = {};
  subs.forEach((s) => {
    const rule = ruleBySub[s.id] || null;
    (subsByCat[s.category_id] = subsByCat[s.category_id] || []).push({
      id: s.id, name: s.name,
      rule: rule ? { action: rule.action, assignee_id: rule.assignee_id, active: rule.active } : null,
    });
  });

  const categories = cats.map((c) => ({
    id: c.id, name: c.name, default_priority: c.default_priority || 'med',
    subcategories: subsByCat[c.id] || [],
  }));
  const engineers = db.prepare(
    "SELECT id, name, title, specialty FROM users WHERE role = 'tech' AND active = 1 ORDER BY name"
  ).all();

  res.json({ categories, engineers });
});

/* ضبط/تحديث قاعدة توجيه لتصنيف فرعي (upsert) — القاعدة العامة condition='any'
   body: { action: 'assign'|'review', assignee_id?: number }
   لمسح التوجيه استخدم DELETE. */
router.put('/routing/:subcategoryId', adminOnly, (req, res) => {
  const subId = Number(req.params.subcategoryId);
  const sub = db.prepare('SELECT * FROM subcategories WHERE id = ?').get(subId);
  if (!sub) return res.status(404).json({ error: 'التصنيف الفرعي غير موجود' });

  const action = (req.body || {}).action === 'review' ? 'review' : 'assign';
  let assigneeId = (req.body || {}).assignee_id || null;

  if (action === 'assign') {
    if (!assigneeId) return res.status(400).json({ error: 'يرجى اختيار المهندس/الفني المختص' });
    const eng = db.prepare("SELECT * FROM users WHERE id = ? AND role = 'tech' AND active = 1").get(assigneeId);
    if (!eng) return res.status(400).json({ error: 'المهندس المختار غير صالح أو موقوف' });
  } else {
    assigneeId = null;
  }

  const existing = db.prepare("SELECT * FROM routing_rules WHERE subcategory_id = ? AND condition = 'any'").get(subId);
  if (existing) {
    db.prepare("UPDATE routing_rules SET action=?, assignee_id=?, active=1, updated_at=datetime('now') WHERE id=?")
      .run(action, assigneeId, existing.id);
  } else {
    db.prepare("INSERT INTO routing_rules (subcategory_id, condition, action, assignee_id) VALUES (?,?,?,?)")
      .run(subId, 'any', action, assigneeId);
  }

  const target = assigneeId
    ? db.prepare('SELECT name FROM users WHERE id = ?').get(assigneeId)
    : null;
  const summary = action === 'review'
    ? `ضبط التصنيف الفرعي «${sub.name}» للمراجعة اليدوية (بدون توجيه تلقائي)`
    : `ربط التصنيف الفرعي «${sub.name}» بالمهندس ${target ? target.name : ''}`;
  logAction(req.user, 'route', 'routing_rule', subId, summary);

  res.json({ ok: true });
});

/* مسح قاعدة التوجيه لتصنيف فرعي */
router.delete('/routing/:subcategoryId', adminOnly, (req, res) => {
  const subId = Number(req.params.subcategoryId);
  const sub = db.prepare('SELECT * FROM subcategories WHERE id = ?').get(subId);
  db.prepare('DELETE FROM routing_rules WHERE subcategory_id = ?').run(subId);
  logAction(req.user, 'delete', 'routing_rule', subId, `إلغاء توجيه التصنيف الفرعي «${sub ? sub.name : subId}»`);
  res.json({ ok: true });
});

/* ============================================================
   سجل العمليات (Logs)
   ============================================================ */
router.get('/logs', adminOnly, (req, res) => {
  const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 100));
  const { entity, action } = req.query;
  const conds = [], params = [];
  if (entity && entity !== 'all') { conds.push('entity = ?'); params.push(entity); }
  if (action && action !== 'all') { conds.push('action = ?'); params.push(action); }
  const where = conds.length ? 'WHERE ' + conds.join(' AND ') : '';
  const rows = db.prepare(
    `SELECT * FROM audit_log ${where} ORDER BY id DESC LIMIT ?`
  ).all(...params, limit);
  res.json(rows);
});

module.exports = router;
