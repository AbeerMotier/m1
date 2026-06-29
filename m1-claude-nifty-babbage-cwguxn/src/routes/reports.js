/* ============================================================
   routes/reports.js — البلاغات وأوامر العمل + محرّك سير العمل
   ============================================================ */
'use strict';

const express = require('express');
const crypto = require('crypto');
const db = require('../db');
const { requireAuth, requireRole } = require('../lib/middleware');
const wf = require('../lib/workflow');
const routing = require('../lib/routing');
const { addHistory, notifyUser, notifyUsers, notifyRole, emailReporter } = require('../lib/notify');
const { buildReportPdf } = require('../lib/pdf');
const { toDataUrl, buildingReportUrl } = require('../lib/qr');
const { upload } = require('../lib/upload');

const router = express.Router();

/* ---------- تحديد نطاق رؤية البلاغات حسب الدور ---------- */
function scope(user) {
  switch (user.role) {
    case 'admin': return { cond: '1=1', params: [] };
    case 'pm': return { cond: 'pm_id = ?', params: [user.id] };
    case 'observer': return { cond: 'observer_id = ?', params: [user.id] };
    case 'engineer': return { cond: 'engineer_id = ?', params: [user.id] };
    case 'tech': return { cond: 'tech_id = ?', params: [user.id] };
    case 'procure': return { cond: "materials_status IN ('purchasing','purchased')", params: [] };
    default: return { cond: '0=1', params: [] };
  }
}

function canSee(user, report) {
  if (user.role === 'admin') return true;
  if (user.role === 'pm') return report.pm_id === user.id;
  if (user.role === 'observer') return report.observer_id === user.id;
  if (user.role === 'engineer') return report.engineer_id === user.id;
  if (user.role === 'tech') return report.tech_id === user.id;
  if (user.role === 'procure') return ['purchasing', 'purchased'].includes(report.materials_status);
  return false;
}

/* ---------- قائمة البلاغات ---------- */
router.get('/', requireAuth, (req, res) => {
  const s = scope(req.user);
  const conds = [s.cond];
  const params = [...s.params];
  const { type, status, priority, q, materials_status, deleted } = req.query;
  // الحذف الناعم: تُخفى البلاغات المحذوفة افتراضياً. المشرف وحده يمكنه عرضها:
  //   deleted=only → المحذوفة فقط · deleted=all → الكل (محذوف وغير محذوف)
  if (req.user.role === 'admin' && deleted === 'only') conds.push('is_deleted = 1');
  else if (req.user.role === 'admin' && deleted === 'all') { /* بلا قيد على الحذف */ }
  else conds.push('is_deleted = 0');
  if (type && type !== 'all') { conds.push('type = ?'); params.push(type); }
  if (status && status !== 'all') { conds.push('status = ?'); params.push(status); }
  if (priority && priority !== 'all') { conds.push('priority = ?'); params.push(priority); }
  if (materials_status) { conds.push('materials_status = ?'); params.push(materials_status); }
  if (q) {
    conds.push('(title LIKE ? OR city LIKE ? OR building LIKE ? OR category LIKE ? OR CAST(id AS TEXT) LIKE ?)');
    params.push(`%${q}%`, `%${q}%`, `%${q}%`, `%${q}%`, `%${q}%`);
  }
  const rows = db.prepare(
    `SELECT * FROM reports WHERE ${conds.join(' AND ')} ORDER BY created_at DESC, id DESC`
  ).all(...params);
  res.json(rows.map(wf.serialize));
});

/* ---------- تفاصيل بلاغ ---------- */
router.get('/:id', requireAuth, (req, res) => {
  const report = wf.getReport(req.params.id);
  if (!report) return res.status(404).json({ error: 'البلاغ غير موجود' });
  // البلاغات المحذوفة (حذف ناعم) لا تظهر لغير المشرف حتى عبر الرابط المباشر
  if (report.is_deleted && req.user.role !== 'admin') return res.status(404).json({ error: 'البلاغ غير موجود' });
  if (!canSee(req.user, report)) return res.status(403).json({ error: 'لا تملك صلاحية لعرض هذا البلاغ' });
  const full = wf.serialize(report);
  const allMats = db.prepare('SELECT * FROM material_items WHERE report_id = ? ORDER BY id').all(report.id);
  full.materials = allMats.filter((m) => (m.kind || 'requested') === 'requested');     // المواد المطلوبة
  full.installed_materials = allMats.filter((m) => m.kind === 'installed');             // المواد المركّبة
  full.signatures = db.prepare('SELECT role, user_id, user_name, image, signed_at FROM signatures WHERE report_id = ?').all(report.id);
  full.timeline = db.prepare('SELECT * FROM history WHERE report_id = ? ORDER BY id DESC').all(report.id);
  full.approvals = db.prepare('SELECT * FROM approvals WHERE report_id = ? ORDER BY id').all(report.id);
  full.attachments = db.prepare('SELECT id, filename, original_name, mime, kind FROM attachments WHERE report_id = ?').all(report.id);
  full.can_approve = wf.canApprove(report, req.user);
  res.json(full);
});

/* ---------- إنشاء بلاغ/رصد من داخل النظام ----------
   المشرف: رصد (sup) — يدخل مسار التعيين الكامل
   المراقب: رصد (obs) — يُسند مباشرة لفني                       */
router.post('/', requireRole('admin', 'observer', 'pm'), (req, res) => {
  const b = req.body || {};
  // المشرف: رصد عادي (sup) أو رصد أعمال تطوير (dev) عند تمرير kind='dev'
  // مدير المشروع: رصد أعمال تطوير (dev) فقط — يكون هو المالك تلقائياً
  // المراقب: رصد (obs)
  const role = req.user.role;
  let type;
  if (role === 'admin') type = b.kind === 'dev' ? 'dev' : 'sup';
  else if (role === 'pm') type = 'dev';
  else type = 'obs';
  const isDev = type === 'dev';
  const pmCreated = role === 'pm';
  if (!b.title || !(b.title || '').trim()) return res.status(400).json({ error: 'عنوان/وصف الرصد مطلوب' });

  const type_seq = wf.nextTypeSeq(type);

  // الأولوية التلقائية (حسب التصنيف الفرعي) + التعيين التلقائي للمهندس (حسب التصنيف الرئيسي).
  // رصد أعمال التطوير (dev) له مسار خاص (عروض أسعار) ولا يُعيَّن له مهندس فني.
  const priority = routing.priorityFor(b.category, b.subcategory);
  const engineer = isDev ? null : routing.engineerFor(b.category);

  const info = db.prepare(
    `INSERT INTO reports
      (type_seq, type, title, description, city, branch, building, floor, category, subcategory,
       priority, engineer_id, status, created_by, reporter_name)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
  ).run(
    type_seq, type, b.title.trim(), b.description || null,
    b.city || null, b.branch || null, b.building || null, b.floor || null,
    b.category || null, b.subcategory || null,
    priority, engineer ? engineer.id : null,
    // رصد المشرف: يُستلم تلقائياً (المشرف هو من رصد) · رصد المراقب: قيد التنفيذ مباشرة
    type === 'obs' ? 'progress' : 'received',
    req.user.id, req.user.name
  );
  const id = info.lastInsertRowid;

  // مدير المشروع المنشئ يصبح المالك تلقائياً (لا حاجة لخطوة تعيين)
  if (pmCreated) {
    db.prepare('UPDATE reports SET pm_id = ?, pm_created = 1 WHERE id = ?').run(req.user.id, id);
  }

  addHistory(id, {
    event: 'created',
    title: isDev ? 'إنشاء رصد أعمال تطوير' : (type === 'sup' ? 'إنشاء رصد (المشرف)' : 'إنشاء رصد (المراقب)'),
    note: b.title.trim(), tone: 'blue', icon: 'plus', actor: req.user,
  });

  // التعيين التلقائي للمهندس المختص (حسب التصنيف الرئيسي) — للرصد التصحيحي (مشرف/مراقب)
  // (engineer_id مُسجَّل بالفعل في INSERT أعلاه — هنا فقط سجل الحدث والإشعار)
  if (engineer) {
    addHistory(id, { event: 'assign_engineer', title: 'تعيين تلقائي للمهندس', note: `المهندس: ${engineer.name}${engineer.specialty ? ' · ' + engineer.specialty : ''} (حسب التصنيف)`, tone: 'green', icon: 'wrench', actor: req.user });
    notifyUser(engineer.id, { title: 'تم تعيينك مهندساً على بلاغ', body: `البلاغ رقم ${id} — ${b.title.trim()}`, link: `report-details.html?id=${id}`, icon: 'wrench', tone: 'new', reportId: id });
  }

  // المنشئ هو من رصد الحالة → استلام تلقائي دون الحاجة لزر «استلام»
  if (type === 'sup' || isDev) {
    addHistory(id, {
      event: 'received', title: 'استلام تلقائي',
      note: (pmCreated ? 'مدير المشروع' : 'المشرف') + ' هو من رصد الحالة — تم استلام الطلب تلقائياً.',
      tone: 'green', icon: 'clipboard', actor: req.user,
    });
  }

  if (type === 'obs') {
    // الرصد من المراقب: تعيين الفني مباشرة + المراقب هو نفسه
    db.prepare('UPDATE reports SET observer_id = ? WHERE id = ?').run(req.user.id, id);
    if (b.tech_id) {
      const tech = db.prepare("SELECT * FROM users WHERE id = ? AND role = 'tech'").get(b.tech_id);
      if (tech) {
        db.prepare('UPDATE reports SET tech_id = ? WHERE id = ?').run(tech.id, id);
        addHistory(id, { event: 'assign_tech', title: 'إسناد مباشر للفني', note: tech.name, tone: 'green', icon: 'wrench', actor: req.user });
        notifyUser(tech.id, { title: 'تم إسناد رصد إليك', body: `الرصد رقم ${id} — ${b.title.trim()}`, link: `report-details.html?id=${id}`, icon: 'wrench', tone: 'progress', reportId: id });
      }
    }
  } else if (!pmCreated) {
    // رصد المشرف: يبدأ مسار التوزيع — يُشعَر مديرو المشاريع
    notifyRole('pm', { title: 'رصد جديد بانتظار التوزيع', body: `${b.title.trim()} — بانتظار اختيار مدير المشروع`, link: `report-details.html?id=${id}`, icon: 'plus', tone: 'new', reportId: id });
  }

  res.json({ ok: true, id, type_seq });
});

/* ============================================================
   انتقالات سير العمل
   ============================================================ */
function loadOwned(req, res, next) {
  const report = wf.getReport(req.params.id);
  if (!report) { res.status(404).json({ error: 'البلاغ غير موجود' }); return; }
  req.report = report;
  next();
}

/* المشرف: استلام البلاغ */
router.post('/:id/receive', requireRole('admin'), loadOwned, (req, res) => {
  const r = req.report;
  if (r.status !== 'new') return res.status(400).json({ error: 'لا يمكن استلام البلاغ في حالته الحالية' });
  db.prepare("UPDATE reports SET status='received', updated_at=datetime('now') WHERE id=?").run(r.id);
  addHistory(r.id, { event: 'received', title: 'تم الاستلام', note: 'استلم المشرف البلاغ', tone: 'green', icon: 'clipboard', actor: req.user });
  res.json({ ok: true, report: wf.getReportFull(r.id) });
});

/* المشرف: تعيين مدير المشروع (والمقاول) → يبدأ المسار */
router.post('/:id/assign-pm', requireRole('admin'), loadOwned, (req, res) => {
  const r = req.report;
  const { pm_id, contractor } = req.body || {};
  const pm = db.prepare("SELECT * FROM users WHERE id = ? AND role = 'pm'").get(pm_id);
  if (!pm) return res.status(400).json({ error: 'يرجى اختيار مدير مشروع صحيح' });
  db.prepare("UPDATE reports SET pm_id=?, contractor=?, reopen_state=NULL, status=CASE WHEN status='new' THEN 'received' ELSE status END, updated_at=datetime('now') WHERE id=?")
    .run(pm.id, contractor || r.contractor || null, r.id);
  addHistory(r.id, { event: 'assign_pm', title: 'تعيين مدير المشروع', note: `مدير المشروع: ${pm.name}${contractor ? ' · المقاول: ' + contractor : ''}`, tone: 'green', icon: 'building', actor: req.user });
  notifyUser(pm.id, { title: 'تم تعيينك مدير مشروع', body: `البلاغ رقم ${r.id} — ${r.title}`, link: `report-details.html?id=${r.id}`, icon: 'building', tone: 'new', reportId: r.id });
  res.json({ ok: true, report: wf.getReportFull(r.id) });
});

/* ============================================================
   مسار «رصد أعمال تطوير» (type='dev') — منفصل عن مسار البلاغات
   التسلسل: إنشاء (استلام تلقائي) → تعيين مدير مشروع → إرفاق عروض
   الأسعار → اعتماد/رفض الأسعار → التنفيذ → اعتماد/رفض التنفيذ → إغلاق
   ============================================================ */

/* مدير المشروع: إرفاق عروض الأسعار (ملف أو أكثر) → بانتظار اعتماد الأسعار */
router.post('/:id/quotes', requireRole('pm'), upload.array('files', 8), loadOwned, (req, res) => {
  const r = req.report;
  if (r.type !== 'dev') return res.status(400).json({ error: 'هذا الإجراء خاص برصد أعمال التطوير' });
  if (r.pm_id !== req.user.id) return res.status(403).json({ error: 'هذا الطلب ليس ضمن مشاريعك' });
  if (r.status !== 'received' && r.status !== 'price_rejected') return res.status(400).json({ error: 'لا يمكن إرفاق عروض الأسعار في حالة الطلب الحالية' });
  const files = req.files || [];
  if (!files.length) return res.status(400).json({ error: 'يرجى إرفاق ملف واحد على الأقل' });

  const ins = db.prepare(`INSERT INTO attachments (report_id, filename, original_name, mime, size, kind)
                          VALUES (?,?,?,?,?, 'quote')`);
  files.forEach((f) => ins.run(r.id, f.filename, f.originalname, f.mimetype, f.size));

  db.prepare("UPDATE reports SET status='price_pending', updated_at=datetime('now') WHERE id=?").run(r.id);
  addHistory(r.id, { event: 'quotes_uploaded', title: 'إرفاق عروض الأسعار', note: `أرفق مدير المشروع ${files.length} ملف(ات) — بانتظار اعتماد المشرف.`, tone: 'gold', icon: 'paperclip', actor: req.user });
  notifyRole('admin', { title: 'عروض أسعار بانتظار الاعتماد', body: `الطلب رقم ${r.id} — ${r.title}`, link: `report-details.html?id=${r.id}`, icon: 'paperclip', tone: 'pending', reportId: r.id });
  res.json({ ok: true, report: wf.getReportFull(r.id) });
});

/* المشرف: اعتماد الأسعار → قيد التنفيذ */
router.post('/:id/price-approve', requireRole('admin'), loadOwned, (req, res) => {
  const r = req.report;
  if (r.type !== 'dev') return res.status(400).json({ error: 'هذا الإجراء خاص برصد أعمال التطوير' });
  if (r.status !== 'price_pending') return res.status(400).json({ error: 'لا يوجد عروض أسعار بانتظار الاعتماد' });
  db.prepare("UPDATE reports SET status='progress', updated_at=datetime('now') WHERE id=?").run(r.id);
  addHistory(r.id, { event: 'price_approved', title: 'اعتماد الأسعار', note: (req.body || {}).note || 'اعتمد المشرف عروض الأسعار — أُحيل الطلب للتنفيذ.', tone: 'green', icon: 'check2', actor: req.user });
  if (r.pm_id) notifyUser(r.pm_id, { title: 'تم اعتماد الأسعار', body: `الطلب رقم ${r.id} — ${r.title} · يمكنك البدء بالتنفيذ`, link: `report-details.html?id=${r.id}`, icon: 'check2', tone: 'progress', reportId: r.id });
  res.json({ ok: true, report: wf.getReportFull(r.id) });
});

/* المشرف: رفض الأسعار (ملاحظة إلزامية) → يعود لمدير المشروع للتعديل */
router.post('/:id/price-reject', requireRole('admin'), loadOwned, (req, res) => {
  const r = req.report;
  if (r.type !== 'dev') return res.status(400).json({ error: 'هذا الإجراء خاص برصد أعمال التطوير' });
  if (r.status !== 'price_pending') return res.status(400).json({ error: 'لا يوجد عروض أسعار بانتظار الاعتماد' });
  const note = ((req.body || {}).note || '').trim();
  if (!note) return res.status(400).json({ error: 'يجب إدخال سبب الرفض' });
  db.prepare("UPDATE reports SET status='price_rejected', updated_at=datetime('now') WHERE id=?").run(r.id);
  addHistory(r.id, { event: 'price_rejected', title: 'رفض الأسعار', note, tone: 'gold', icon: 'box', actor: req.user });
  if (r.pm_id) notifyUser(r.pm_id, { title: 'رُفضت عروض الأسعار', body: `الطلب رقم ${r.id} — السبب: ${note} · يمكنك إعادة رفع عروض جديدة`, link: `report-details.html?id=${r.id}`, icon: 'paperclip', tone: 'rejected', reportId: r.id });
  res.json({ ok: true, report: wf.getReportFull(r.id) });
});

/* مدير المشروع: نتيجة التنفيذ (تم التنفيذ / رفض التنفيذ) → بانتظار اعتماد التنفيذ */
router.post('/:id/dev-execute', requireRole('pm'), loadOwned, (req, res) => {
  const r = req.report;
  if (r.type !== 'dev') return res.status(400).json({ error: 'هذا الإجراء خاص برصد أعمال التطوير' });
  if (r.pm_created) return res.status(400).json({ error: 'هذا الرصد من إنشاء مدير المشروع — استخدم «تم التنفيذ»' });
  if (r.pm_id !== req.user.id) return res.status(403).json({ error: 'هذا الطلب ليس ضمن مشاريعك' });
  if (r.status !== 'progress') return res.status(400).json({ error: 'لا يمكن تحديث التنفيذ في حالة الطلب الحالية' });
  const outcome = (req.body || {}).outcome === 'rejected' ? 'rejected' : 'done';
  const note = ((req.body || {}).note || '').trim();
  if (outcome === 'rejected' && !note) return res.status(400).json({ error: 'يجب إدخال سبب رفض التنفيذ' });
  db.prepare("UPDATE reports SET status='exec_pending', updated_at=datetime('now') WHERE id=?").run(r.id);
  if (outcome === 'done') {
    addHistory(r.id, { event: 'dev_executed', title: 'تم التنفيذ', note: note || 'أبلغ مدير المشروع بإتمام التنفيذ — بانتظار اعتماد المشرف.', tone: 'green', icon: 'check2', actor: req.user });
  } else {
    addHistory(r.id, { event: 'dev_exec_rejected', title: 'رفض التنفيذ (مدير المشروع)', note, tone: 'gold', icon: 'box', actor: req.user });
  }
  notifyRole('admin', { title: outcome === 'done' ? 'تنفيذ بانتظار الاعتماد' : 'رفض تنفيذ بانتظار المراجعة', body: `الطلب رقم ${r.id} — ${r.title}`, link: `report-details.html?id=${r.id}`, icon: 'check2', tone: 'pending', reportId: r.id });
  res.json({ ok: true, report: wf.getReportFull(r.id) });
});

/* المشرف: الإغلاق النهائي (اعتماد التنفيذ) أو رفضه (ملاحظة إلزامية) */
router.post('/:id/dev-final', requireRole('admin'), loadOwned, (req, res) => {
  const r = req.report;
  if (r.type !== 'dev') return res.status(400).json({ error: 'هذا الإجراء خاص برصد أعمال التطوير' });
  if (r.status !== 'exec_pending') return res.status(400).json({ error: 'لا يوجد تنفيذ بانتظار الاعتماد' });
  const decision = (req.body || {}).decision === 'reject' ? 'reject' : 'approve';
  const note = ((req.body || {}).note || '').trim();
  if (decision === 'approve') {
    db.prepare("UPDATE reports SET status='closed', closed_at=datetime('now'), updated_at=datetime('now') WHERE id=?").run(r.id);
    addHistory(r.id, { event: 'closed', title: 'اعتماد التنفيذ وإغلاق نهائي', note: note || 'اعتمد المشرف التنفيذ وأُغلق الطلب نهائياً.', tone: 'green', icon: 'check2', actor: req.user });
    if (r.pm_id) notifyUser(r.pm_id, { title: 'تم اعتماد التنفيذ وإغلاق الطلب', body: `الطلب رقم ${r.id} — ${r.title}`, link: `report-details.html?id=${r.id}`, icon: 'check2', tone: 'closed', reportId: r.id });
  } else {
    if (!note) return res.status(400).json({ error: 'يجب إدخال سبب رفض التنفيذ' });
    db.prepare("UPDATE reports SET status='progress', updated_at=datetime('now') WHERE id=?").run(r.id);
    addHistory(r.id, { event: 'dev_final_rejected', title: 'رفض التنفيذ (المشرف)', note, tone: 'gold', icon: 'box', actor: req.user });
    if (r.pm_id) notifyUser(r.pm_id, { title: 'أُعيد الطلب للتنفيذ', body: `الطلب رقم ${r.id} — السبب: ${note}`, link: `report-details.html?id=${r.id}`, icon: 'wrench', tone: 'rejected', reportId: r.id });
  }
  res.json({ ok: true, report: wf.getReportFull(r.id) });
});

/* مدير المشروع (رصد من إنشائه): «تم التنفيذ» → إغلاق الطلب مباشرة */
router.post('/:id/dev-complete', requireRole('pm'), loadOwned, (req, res) => {
  const r = req.report;
  if (r.type !== 'dev' || !r.pm_created) return res.status(400).json({ error: 'هذا الإجراء خاص برصد التطوير المُنشأ من مدير المشروع' });
  if (r.pm_id !== req.user.id) return res.status(403).json({ error: 'هذا الطلب ليس ضمن مشاريعك' });
  if (r.status !== 'progress') return res.status(400).json({ error: 'لا يمكن إغلاق الطلب في حالته الحالية' });
  db.prepare("UPDATE reports SET status='closed', closed_at=datetime('now'), updated_at=datetime('now') WHERE id=?").run(r.id);
  addHistory(r.id, { event: 'closed', title: 'تم التنفيذ وإغلاق الطلب', note: 'أنهى مدير المشروع التنفيذ وأُغلق الطلب.', tone: 'green', icon: 'check2', actor: req.user });
  notifyRole('admin', { title: 'إغلاق رصد أعمال تطوير', body: `الطلب رقم ${r.id} — ${r.title}`, link: `report-details.html?id=${r.id}`, icon: 'check2', tone: 'closed', reportId: r.id, email: false });
  res.json({ ok: true, report: wf.getReportFull(r.id) });
});

/* مدير المشروع: إرسال البلاغ للمراقب */
router.post('/:id/assign-observer', requireRole('pm'), loadOwned, (req, res) => {
  const r = req.report;
  if (r.pm_id !== req.user.id) return res.status(403).json({ error: 'هذا البلاغ ليس ضمن مشاريعك' });
  const obs = db.prepare("SELECT * FROM users WHERE id = ? AND role = 'observer'").get((req.body || {}).observer_id);
  if (!obs) return res.status(400).json({ error: 'يرجى اختيار مراقب صحيح' });
  db.prepare("UPDATE reports SET observer_id=?, updated_at=datetime('now') WHERE id=?").run(obs.id, r.id);
  addHistory(r.id, { event: 'assign_observer', title: 'إرسال البلاغ للمراقب', note: `المراقب: ${obs.name}`, tone: 'green', icon: 'users', actor: req.user });
  notifyUser(obs.id, { title: 'تم إسناد بلاغ إليك', body: `البلاغ رقم ${r.id} — ${r.title}`, link: `report-details.html?id=${r.id}`, icon: 'users', tone: 'new', reportId: r.id });
  res.json({ ok: true, report: wf.getReportFull(r.id) });
});

/* مدير المشروع: تعيين المهندس (إلى جانب المراقب) */
router.post('/:id/assign-engineer', requireRole('pm'), loadOwned, (req, res) => {
  const r = req.report;
  if (r.pm_id !== req.user.id) return res.status(403).json({ error: 'هذا البلاغ ليس ضمن مشاريعك' });
  const eng = db.prepare("SELECT * FROM users WHERE id = ? AND role = 'engineer'").get((req.body || {}).engineer_id);
  if (!eng) return res.status(400).json({ error: 'يرجى اختيار مهندس صحيح' });
  db.prepare("UPDATE reports SET engineer_id=?, updated_at=datetime('now') WHERE id=?").run(eng.id, r.id);
  addHistory(r.id, { event: 'assign_engineer', title: 'تعيين المهندس', note: `المهندس: ${eng.name}${eng.specialty ? ' · ' + eng.specialty : ''}`, tone: 'green', icon: 'wrench', actor: req.user });
  notifyUser(eng.id, { title: 'تم تعيينك مهندساً على بلاغ', body: `البلاغ رقم ${r.id} — ${r.title}`, link: `report-details.html?id=${r.id}`, icon: 'wrench', tone: 'new', reportId: r.id });
  res.json({ ok: true, report: wf.getReportFull(r.id) });
});

/* المراقب: تعيين الفني → قيد التنفيذ */
router.post('/:id/assign-tech', requireRole('observer', 'admin'), loadOwned, (req, res) => {
  const r = req.report;
  if (req.user.role === 'observer' && r.observer_id !== req.user.id) {
    return res.status(403).json({ error: 'هذا البلاغ ليس مُسنداً إليك' });
  }
  const tech = db.prepare("SELECT * FROM users WHERE id = ? AND role = 'tech'").get((req.body || {}).tech_id);
  if (!tech) return res.status(400).json({ error: 'يرجى اختيار فني صحيح' });
  db.prepare("UPDATE reports SET tech_id=?, status='progress', updated_at=datetime('now') WHERE id=?").run(tech.id, r.id);
  addHistory(r.id, { event: 'assign_tech', title: 'تعيين الفني وبدء التنفيذ', note: `الفني: ${tech.name}`, tone: 'green', icon: 'wrench', actor: req.user });
  notifyUser(tech.id, { title: 'تم تعيينك على بلاغ', body: `البلاغ رقم ${r.id} — ${r.title}`, link: `report-details.html?id=${r.id}`, icon: 'wrench', tone: 'progress', reportId: r.id });
  res.json({ ok: true, report: wf.getReportFull(r.id) });
});

/* الفني: طلب مواد → بدء سلسلة الاعتماد (مواد) */
router.post('/:id/materials', requireRole('tech'), loadOwned, (req, res) => {
  const r = req.report;
  if (r.tech_id !== req.user.id) return res.status(403).json({ error: 'هذا البلاغ ليس مُسنداً إليك' });
  // لا يمكن إرسال/تعديل الطلب بعد دخوله سلسلة الاعتماد (يجب أن يكون قيد التنفيذ)
  if (r.status !== 'progress') return res.status(400).json({ error: 'لا يمكن تعديل الطلب بعد إرساله للاعتماد' });
  const items = Array.isArray((req.body || {}).items) ? req.body.items : [];
  const valid = items.filter((i) => i && (i.name || '').trim());
  if (!valid.length) return res.status(400).json({ error: 'أضف صنفاً واحداً على الأقل' });

  const tx = db.transaction(() => {
    db.prepare("DELETE FROM material_items WHERE report_id = ? AND kind = 'requested'").run(r.id);
    const ins = db.prepare("INSERT INTO material_items (report_id, name, quantity, unit, note, kind) VALUES (?,?,?,?,?,'requested')");
    valid.forEach((i) => ins.run(r.id, i.name.trim(), Number(i.quantity) || 1, i.unit || 'قطعة', i.note || null));
    db.prepare("UPDATE reports SET needs_materials=1, materials_status='requested', status='pending', approval_kind='materials', approval_stage=1, reject_reason=NULL, reject_kind=NULL, updated_at=datetime('now') WHERE id=?").run(r.id);
  });
  tx();

  db.prepare(`INSERT INTO approvals (report_id, kind, role, user_id, user_name, decision, note)
              VALUES (?,?,?,?,?,?,?)`).run(r.id, 'materials', 'tech', req.user.id, req.user.name, 'submitted',
    `رفع طلب مواد (${valid.length} أصناف)`);
  addHistory(r.id, { event: 'materials_request', title: 'طلب مواد', note: `رفع الفني طلب مواد (${valid.length} أصناف) — أُحيل لسلسلة الاعتماد.`, tone: 'gold', icon: 'box', actor: req.user });

  const firstMatApprover = r.engineer_id || r.observer_id;
  if (firstMatApprover) notifyUser(firstMatApprover, { title: 'طلب مواد بانتظار اعتمادك', body: `البلاغ رقم ${r.id} — ${r.title}`, link: `material-approval.html?id=${r.id}`, icon: 'box', tone: 'pending', reportId: r.id });
  res.json({ ok: true, report: wf.getReportFull(r.id) });
});

/* الفني: تم التنفيذ → بدء سلسلة اعتماد الانتهاء */
router.post('/:id/complete', requireRole('tech'), loadOwned, (req, res) => {
  const r = req.report;
  if (r.tech_id !== req.user.id) return res.status(403).json({ error: 'هذا البلاغ ليس مُسنداً إليك' });
  if (r.needs_materials && r.materials_status !== 'purchased' && r.materials_status !== 'none') {
    return res.status(400).json({ error: 'لا يمكن إنهاء التنفيذ قبل اكتمال شراء المواد' });
  }
  if (r.needs_materials && r.materials_status === 'purchased' && !r.parts_received) {
    return res.status(400).json({ error: 'بانتظار تأكيد المهندس استلام القطع قبل إنهاء التنفيذ' });
  }
  // المواد المركّبة (اختيارية) يدخلها الفني عند إنهاء التنفيذ — قد لا توجد مواد مركّبة
  const items = Array.isArray((req.body || {}).items) ? req.body.items : [];
  const valid = items.filter((i) => i && (i.name || '').trim());
  const doneNote = ((req.body || {}).note || '').trim();
  const matNote = valid.length ? `ركّب ${valid.length} صنفاً` : 'دون مواد مركّبة';

  const tx = db.transaction(() => {
    db.prepare("DELETE FROM material_items WHERE report_id = ? AND kind = 'installed'").run(r.id);
    const ins = db.prepare("INSERT INTO material_items (report_id, name, quantity, unit, note, kind) VALUES (?,?,?,?,?,'installed')");
    valid.forEach((i) => ins.run(r.id, i.name.trim(), Number(i.quantity) || 1, i.unit || 'قطعة', i.note || null));
    db.prepare("UPDATE reports SET status='pending', approval_kind='completion', approval_stage=1, reject_reason=NULL, reject_kind=NULL, updated_at=datetime('now') WHERE id=?").run(r.id);
  });
  tx();
  db.prepare(`INSERT INTO approvals (report_id, kind, role, user_id, user_name, decision, note)
              VALUES (?,?,?,?,?,?,?)`).run(r.id, 'completion', 'tech', req.user.id, req.user.name, 'submitted', `أنهى الفني التنفيذ — ${matNote}` + (doneNote ? ` · ${doneNote}` : ''));
  addHistory(r.id, { event: 'tech_done', title: 'تم التنفيذ', note: `أنهى الفني العمل ${valid.length ? `وركّب ${valid.length} صنفاً ` : '(لا توجد مواد مركّبة) '}وأحاله لاعتماد الانتهاء.` + (doneNote ? ` ملاحظات: ${doneNote}` : ''), tone: 'green', icon: 'check2', actor: req.user });
  const firstCompletionApprover = r.engineer_id || r.observer_id;
  if (firstCompletionApprover) notifyUser(firstCompletionApprover, { title: 'اعتماد انتهاء بانتظارك', body: `البلاغ رقم ${r.id} — ${r.title}`, link: `report-details.html?id=${r.id}`, icon: 'check2', tone: 'pending', reportId: r.id });
  res.json({ ok: true, report: wf.getReportFull(r.id) });
});

/* هل هذا المستخدم معتمِد/مسؤول عن البلاغ (لتعديل المواد أو التوقيع)؟ */
function isApproverOf(report, user) {
  if (user.role === 'admin') return true;
  if (user.role === 'engineer') return report.engineer_id === user.id;
  if (user.role === 'observer') return report.observer_id === user.id;
  if (user.role === 'pm') return report.pm_id === user.id;
  return false;
}

/* استبدال أصناف نوع معيّن (requested/installed) — يُستخدم لتعديل المواد من المعتمِدين */
function replaceMaterials(reportId, kind, items) {
  const valid = (Array.isArray(items) ? items : []).filter((i) => i && (i.name || '').trim());
  const tx = db.transaction(() => {
    db.prepare('DELETE FROM material_items WHERE report_id = ? AND kind = ?').run(reportId, kind);
    const ins = db.prepare('INSERT INTO material_items (report_id, name, quantity, unit, note, kind) VALUES (?,?,?,?,?,?)');
    valid.forEach((i) => ins.run(reportId, i.name.trim(), Number(i.quantity) || 1, i.unit || 'قطعة', i.note || null, kind));
  });
  tx();
  return valid.length;
}

/* صلاحية تعديل المواد:
   - الفني: قبل إرسال الطلب للاعتماد فقط (الحالة «قيد التنفيذ»).
   - المهندس: وهو المعتمِد الحالي لهذا النوع فقط — أي قبل أن يضغط «اعتماد»
     (kind = 'materials' للمطلوبة · 'completion' للمركّبة). بعد الاعتماد يُقفل التعديل.
   isAssigned للتمييز بين «ليست صلاحيتك» (403) و«لا يمكن في هذه المرحلة» (400). */
function canEditMaterials(r, user, kind) {
  const isEng = user.role === 'engineer' && r.engineer_id === user.id;
  const isTech = user.role === 'tech' && r.tech_id === user.id;
  if (isTech) return { isAssigned: true, ok: r.status === 'progress' };
  if (isEng) return { isAssigned: true, ok: r.status === 'pending' && r.approval_kind === kind && wf.canApprove(r, user) };
  return { isAssigned: false, ok: false };
}

/* المهندس/الفني: تعديل المواد المطلوبة — المهندس قبل اعتمادها، أو الفني قبل الإرسال */
router.put('/:id/materials', requireRole('engineer', 'tech'), loadOwned, (req, res) => {
  const r = req.report;
  const perm = canEditMaterials(r, req.user, 'materials');
  if (!perm.isAssigned) return res.status(403).json({ error: 'لا تملك صلاحية تعديل مواد هذا البلاغ' });
  if (!perm.ok) return res.status(400).json({ error: 'لا يمكن تعديل المواد بعد اعتمادها' });
  const n = replaceMaterials(r.id, 'requested', (req.body || {}).items);
  if (!n) return res.status(400).json({ error: 'أبقِ صنفاً واحداً على الأقل' });
  addHistory(r.id, { event: 'materials_edited', title: 'تعديل المواد المطلوبة', note: `عدّل ${wf.ROLE_AR[req.user.role] || (req.user.role === 'tech' ? 'الفني' : req.user.role)} المواد المطلوبة (${n} أصناف).`, tone: 'gold', icon: 'box', actor: req.user });
  res.json({ ok: true, report: wf.getReportFull(r.id) });
});

/* المهندس/الفني: تعديل المواد المركّبة — المهندس قبل اعتماد الانتهاء، أو الفني قبل الإرسال */
router.put('/:id/installed', requireRole('engineer', 'tech'), loadOwned, (req, res) => {
  const r = req.report;
  const perm = canEditMaterials(r, req.user, 'completion');
  if (!perm.isAssigned) return res.status(403).json({ error: 'لا تملك صلاحية تعديل المواد المركّبة' });
  if (!perm.ok) return res.status(400).json({ error: 'لا يمكن تعديل المواد بعد اعتمادها' });
  const n = replaceMaterials(r.id, 'installed', (req.body || {}).items);
  if (!n) return res.status(400).json({ error: 'أبقِ صنفاً واحداً على الأقل' });
  addHistory(r.id, { event: 'installed_edited', title: 'تعديل المواد المركّبة', note: `عدّل ${wf.ROLE_AR[req.user.role] || (req.user.role === 'tech' ? 'الفني' : req.user.role)} المواد المركّبة (${n} أصناف).`, tone: 'gold', icon: 'box', actor: req.user });
  res.json({ ok: true, report: wf.getReportFull(r.id) });
});

/* تسجيل توقيع المعتمِد (لا يُسمح بالتوقيع مرتين ولا التعديل بعده) */
router.post('/:id/sign', requireRole('engineer', 'observer', 'pm', 'admin'), loadOwned, (req, res) => {
  const r = req.report;
  if (!isApproverOf(r, req.user)) return res.status(403).json({ error: 'لا تملك صلاحية التوقيع على هذا البلاغ' });
  const image = (req.body || {}).image;
  if (!image || !/^data:image\//.test(image)) return res.status(400).json({ error: 'صورة التوقيع مطلوبة' });
  const exists = db.prepare('SELECT id FROM signatures WHERE report_id=? AND role=?').get(r.id, req.user.role);
  if (exists) return res.status(400).json({ error: 'سبق أن وقّعت على هذا الطلب ولا يمكن التعديل' });
  db.prepare('INSERT INTO signatures (report_id, role, user_id, user_name, image) VALUES (?,?,?,?,?)')
    .run(r.id, req.user.role, req.user.id, req.user.name, image);
  addHistory(r.id, { event: 'signed', title: `توقيع ${wf.ROLE_AR[req.user.role] || req.user.role}`, note: 'تم تسجيل التوقيع على أمر العمل.', tone: 'green', icon: 'check2', actor: req.user });
  res.json({ ok: true, report: wf.getReportFull(r.id) });
});

/* اعتماد المرحلة الحالية (المراقب → مدير المشروع → المشرف) */
router.post('/:id/approve', requireRole('engineer', 'observer', 'pm', 'admin'), loadOwned, (req, res) => {
  const r = req.report;
  if (!wf.canApprove(r, req.user)) return res.status(403).json({ error: 'ليست هذه مرحلتك للاعتماد' });
  const role = req.user.role;
  const note = (req.body || {}).note || null;
  const kind = r.approval_kind;

  // اعتماد الانتهاء يتطلّب توقيع المعتمِد (مرة واحدة) — يُقبل ضمن نفس الطلب أو يكون موجوداً مسبقاً
  if (kind === 'completion') {
    const signed = db.prepare('SELECT id FROM signatures WHERE report_id=? AND role=?').get(r.id, role);
    if (!signed) {
      const sig = (req.body || {}).signature;
      if (!sig || !/^data:image\//.test(sig)) return res.status(400).json({ error: 'التوقيع مطلوب لاعتماد الانتهاء' });
      db.prepare('INSERT INTO signatures (report_id, role, user_id, user_name, image) VALUES (?,?,?,?,?)')
        .run(r.id, role, req.user.id, req.user.name, sig);
      addHistory(r.id, { event: 'signed', title: `توقيع ${wf.ROLE_AR[role] || role}`, note: 'تم تسجيل التوقيع على أمر العمل.', tone: 'green', icon: 'check2', actor: req.user });
    }
  }

  db.prepare(`INSERT INTO approvals (report_id, kind, role, user_id, user_name, decision, note)
              VALUES (?,?,?,?,?,?,?)`).run(r.id, kind, role, req.user.id, req.user.name, 'approved', note);
  addHistory(r.id, { event: 'approve', title: `اعتماد ${kind === 'materials' ? 'المواد' : 'الانتهاء'} — ${wf.stageLabel(kind, r.approval_stage)}`, note, tone: 'green', icon: 'check2', actor: req.user });

  const nextStage = r.approval_stage + 1;
  if (nextStage <= wf.chainLength(kind)) {
    db.prepare("UPDATE reports SET approval_stage=?, reject_reason=NULL, reject_kind=NULL, updated_at=datetime('now') WHERE id=?").run(nextStage, r.id);
    const nextRole = wf.stageRole(kind, nextStage);
    if (nextRole === 'engineer' && r.engineer_id) notifyUser(r.engineer_id, approverNotif(r, kind));
    else if (nextRole === 'observer' && r.observer_id) notifyUser(r.observer_id, approverNotif(r, kind));
    else if (nextRole === 'pm' && r.pm_id) notifyUser(r.pm_id, approverNotif(r, kind));
    else if (nextRole === 'admin') notifyRole('admin', approverNotif(r, kind));
    return res.json({ ok: true, report: wf.getReportFull(r.id) });
  }

  // اكتملت السلسلة
  if (kind === 'materials') {
    finalizeMaterialsApproval(r, req.user);
  } else {
    finalizeInitialClosure(r, req.user);
  }
  res.json({ ok: true, report: wf.getReportFull(r.id) });
});

function approverNotif(r, kind) {
  return {
    title: kind === 'materials' ? 'طلب مواد بانتظار اعتمادك' : 'اعتماد انتهاء بانتظارك',
    body: `البلاغ رقم ${r.id} — ${r.title}`,
    link: kind === 'materials' ? `material-approval.html?id=${r.id}` : `report-details.html?id=${r.id}`,
    icon: kind === 'materials' ? 'box' : 'check2', tone: 'pending', reportId: r.id,
  };
}

/* رفض المرحلة الحالية */
router.post('/:id/reject', requireRole('engineer', 'observer', 'pm', 'admin'), loadOwned, (req, res) => {
  const r = req.report;
  if (!wf.canApprove(r, req.user)) return res.status(403).json({ error: 'ليست هذه مرحلتك للاعتماد' });
  const note = (req.body || {}).note;
  if (!note || !note.trim()) return res.status(400).json({ error: 'يجب إدخال سبب الرفض' });
  const kind = r.approval_kind;

  const reason = note.trim();
  const stage = r.approval_stage;                         // المرحلة المرفوضة الآن
  const target = wf.returnTargetRole(kind, stage);         // جهة الإرجاع: خطوة واحدة للخلف
  const kindLabel = wf.RETURN_KIND_LABEL[kind] || '';   // «اعتماد المواد» / «اعتماد الانتهاء» (مسمّى موحّد)

  db.prepare(`INSERT INTO approvals (report_id, kind, role, user_id, user_name, decision, note)
              VALUES (?,?,?,?,?,?,?)`).run(r.id, kind, req.user.role, req.user.id, req.user.name, 'rejected', reason);
  addHistory(r.id, { event: 'reject', title: `تم إرجاع ${kindLabel}`, note: reason, tone: 'gold', icon: 'box', actor: req.user });

  if (target === 'tech') {
    // الإرجاع للفني (مُقدِّم الطلب): يُعاد للتنفيذ ليُعدّل ويُعيد الإرسال من جديد
    db.prepare("UPDATE reports SET status='progress', approval_kind=NULL, approval_stage=0, " +
      "reject_reason=?, reject_kind=?, " +
      (kind === 'materials' ? "materials_status='rejected', " : '') +
      "updated_at=datetime('now') WHERE id=?").run(reason, kind, r.id);
    if (r.tech_id) notifyUser(r.tech_id, { title: `تم إرجاع ${kindLabel} إليك`, body: `${r.title} — السبب: ${reason}`, link: `report-details.html?id=${r.id}`, icon: 'wrench', tone: 'rejected', reportId: r.id });
  } else {
    // الإرجاع لمعتمِد أدنى: يبقى البلاغ في الاعتماد لكن يتراجع مرحلة واحدة
    const prevStage = stage - 1;
    db.prepare("UPDATE reports SET status='pending', approval_kind=?, approval_stage=?, reject_reason=?, reject_kind=?, updated_at=datetime('now') WHERE id=?")
      .run(kind, prevStage, reason, kind, r.id);
    const targetUserId = target === 'engineer' ? r.engineer_id : target === 'observer' ? r.observer_id : target === 'pm' ? r.pm_id : null;
    if (targetUserId) notifyUser(targetUserId, { title: `تم إرجاع ${kindLabel} إليك`, body: `${r.title} — السبب: ${reason}`, link: `report-details.html?id=${r.id}`, icon: 'box', tone: 'rejected', reportId: r.id });
  }
  res.json({ ok: true, report: wf.getReportFull(r.id) });
});

/* عند اكتمال اعتماد المواد (اعتماد المشرف النهائي):
   تُحال المواد تلقائياً إلى مندوب المشتريات دون الحاجة لإرسال يدوي من المدير. */
function finalizeMaterialsApproval(r, actor) {
  db.prepare("UPDATE reports SET materials_status='purchasing', status='progress', approval_kind=NULL, approval_stage=0, reject_reason=NULL, reject_kind=NULL, updated_at=datetime('now') WHERE id=?").run(r.id);
  addHistory(r.id, { event: 'materials_approved', title: 'اعتماد المواد مكتمل', note: 'اكتملت سلسلة اعتماد المواد · أُحيل الطلب تلقائياً إلى مندوب المشتريات.', tone: 'green', icon: 'check2', actor });
  addHistory(r.id, { event: 'sent_procurement', title: 'إحالة تلقائية لمندوب المشتريات', note: 'بعد اعتماد المشرف، أُرسل ملف المواد مباشرةً لتنفيذ الشراء.', tone: 'green', icon: 'send', actor });
  notifyRole('procure', { title: 'طلب شراء وارد', body: `البلاغ رقم ${r.id} — ${r.title}`, link: 'procurement.html', icon: 'box', tone: 'pending', reportId: r.id });
  if (r.pm_id) notifyUser(r.pm_id, { title: 'تم اعتماد المواد وإحالتها للمشتريات تلقائياً', body: `البلاغ رقم ${r.id} — ${r.title}`, link: `report-details.html?id=${r.id}`, icon: 'box', tone: 'progress', reportId: r.id, email: false });
}

/* عند اكتمال اعتماد الانتهاء: إغلاق مبدئي + إرسال رابط التقييم للمبلّغ */
function finalizeInitialClosure(r, actor) {
  db.prepare("UPDATE reports SET status='done', approval_kind=NULL, approval_stage=0, reject_reason=NULL, reject_kind=NULL, initial_closed_at=datetime('now'), updated_at=datetime('now') WHERE id=?").run(r.id);
  addHistory(r.id, { event: 'initial_closed', title: 'إغلاق مبدئي', note: 'اكتمل اعتماد الانتهاء · أُرسل رابط التقييم للمبلّغ.', tone: 'green', icon: 'check2', actor });

  const hours = Number(process.env.EVALUATION_DEADLINE_HOURS || 48);
  const token = crypto.randomBytes(16).toString('hex');
  db.prepare(`INSERT INTO evaluations (report_id, token, expires_at) VALUES (?,?, datetime('now', ?))`)
    .run(r.id, token, `+${hours} hours`);

  if (r.reporter_email) {
    const link = `${process.env.APP_URL || ''}/evaluation.html?token=${token}`;
    emailReporter(r.reporter_email, {
      subject: `تقييم الخدمة — البلاغ رقم ${r.id}`,
      title: 'نعتذر عن الإزعاج، ونسعد بتقييمك',
      html: `<p>تم إنجاز بلاغك رقم <b>${r.id}</b> — ${r.title}.</p>
             <p>يسعدنا تقييمك لمستوى الخدمة خلال <b>${hours / 24 >= 1 ? (hours / 24) + ' يوم' : hours + ' ساعة'}</b>، وإلا سيُغلق البلاغ نهائياً تلقائياً.</p>
             <p style="margin-top:18px"><a href="${link}" style="display:inline-block;background:#006C35;color:#fff;text-decoration:none;padding:12px 24px;border-radius:10px;font-weight:700">تقييم الخدمة الآن</a></p>`,
      text: `تقييم البلاغ رقم ${r.id}: ${link}`,
    });
  }
}

/* مدير المشروع: إرسال الملف لمندوب المشتريات */
router.post('/:id/send-procurement', requireRole('pm'), loadOwned, (req, res) => {
  const r = req.report;
  if (r.pm_id !== req.user.id) return res.status(403).json({ error: 'هذا البلاغ ليس ضمن مشاريعك' });
  if (r.materials_status !== 'approved') return res.status(400).json({ error: 'لا يمكن الإرسال قبل اعتماد المواد' });
  db.prepare("UPDATE reports SET materials_status='purchasing', updated_at=datetime('now') WHERE id=?").run(r.id);
  addHistory(r.id, { event: 'sent_procurement', title: 'إرسال لمندوب المشتريات', note: 'أُحيل ملف اعتماد المواد لتنفيذ الشراء.', tone: 'green', icon: 'send', actor: req.user });
  notifyRole('procure', { title: 'طلب شراء وارد', body: `البلاغ رقم ${r.id} — ${r.title}`, link: `procurement.html`, icon: 'box', tone: 'pending', reportId: r.id });
  res.json({ ok: true, report: wf.getReportFull(r.id) });
});

/* مندوب المشتريات: تم الشراء */
router.post('/:id/purchase', requireRole('procure'), loadOwned, (req, res) => {
  const r = req.report;
  if (r.materials_status !== 'purchasing') return res.status(400).json({ error: 'الطلب ليس بانتظار الشراء' });
  const { amount, invoice } = req.body || {};
  db.prepare("UPDATE reports SET materials_status='purchased', purchase_amount=?, purchase_invoice=?, updated_at=datetime('now') WHERE id=?")
    .run(amount || null, invoice || null, r.id);
  addHistory(r.id, { event: 'purchased', title: 'تم شراء المواد', note: `أنجز مندوب المشتريات الشراء${amount ? ' · المبلغ: ' + amount + ' ر.س' : ''}.`, tone: 'green', icon: 'box', actor: req.user });
  // الخطوة التالية: المهندس يستلم القطع، فإن لم يوجد مهندس يُخطر الفني مباشرة
  if (r.engineer_id) notifyUser(r.engineer_id, { title: 'استلام القطع بانتظارك', body: `البلاغ رقم ${r.id} — ${r.title}`, link: `report-details.html?id=${r.id}`, icon: 'box', tone: 'pending', reportId: r.id });
  else if (r.tech_id) notifyUser(r.tech_id, { title: 'وصلت المواد — جاهز للتنفيذ', body: `البلاغ رقم ${r.id} — ${r.title}`, link: `report-details.html?id=${r.id}`, icon: 'wrench', tone: 'progress', reportId: r.id });
  if (r.pm_id) notifyUser(r.pm_id, { title: 'تم شراء مواد البلاغ', body: `البلاغ رقم ${r.id}`, link: `report-details.html?id=${r.id}`, icon: 'box', tone: 'progress', reportId: r.id, email: false });
  res.json({ ok: true, report: wf.getReportFull(r.id) });
});

/* المهندس: تأكيد استلام القطع بعد الشراء (المسار الأول) */
router.post('/:id/receive-parts', requireRole('engineer'), loadOwned, (req, res) => {
  const r = req.report;
  if (r.engineer_id !== req.user.id) return res.status(403).json({ error: 'هذا البلاغ ليس مُسنداً إليك' });
  if (r.materials_status !== 'purchased') return res.status(400).json({ error: 'لا توجد قطع مشتراة بانتظار الاستلام' });
  if (r.parts_received) return res.status(400).json({ error: 'تم تأكيد استلام القطع مسبقاً' });
  db.prepare("UPDATE reports SET parts_received=1, updated_at=datetime('now') WHERE id=?").run(r.id);
  addHistory(r.id, { event: 'parts_received', title: 'استلام القطع', note: 'أكّد المهندس استلام القطع — جاهزة لتنفيذ الإصلاح.', tone: 'green', icon: 'box', actor: req.user });
  if (r.tech_id) notifyUser(r.tech_id, { title: 'وصلت القطع — جاهز للتنفيذ', body: `البلاغ رقم ${r.id} — ${r.title}`, link: `report-details.html?id=${r.id}`, icon: 'wrench', tone: 'progress', reportId: r.id });
  res.json({ ok: true, report: wf.getReportFull(r.id) });
});

/* المشرف: تغيير الأولوية / الحالة يدوياً */
router.post('/:id/priority', requireRole('admin', 'pm', 'observer'), loadOwned, (req, res) => {
  const pr = (req.body || {}).priority;
  if (!['urgent', 'high', 'med', 'low'].includes(pr)) return res.status(400).json({ error: 'أولوية غير صالحة' });
  db.prepare("UPDATE reports SET priority=?, updated_at=datetime('now') WHERE id=?").run(pr, req.report.id);
  addHistory(req.report.id, { event: 'priority', title: 'تحديث الأولوية', note: wf.PRIORITY_LABEL[pr], tone: 'blue', icon: 'bell', actor: req.user });
  res.json({ ok: true, report: wf.getReportFull(req.report.id) });
});

router.post('/:id/status', requireRole('admin'), loadOwned, (req, res) => {
  const st = (req.body || {}).status;
  if (!wf.STATUS_LABEL[st]) return res.status(400).json({ error: 'حالة غير صالحة' });
  db.prepare("UPDATE reports SET status=?, updated_at=datetime('now') WHERE id=?").run(st, req.report.id);
  addHistory(req.report.id, { event: 'status', title: 'تحديث الحالة', note: wf.STATUS_LABEL[st], tone: 'blue', icon: 'clipboard', actor: req.user });
  res.json({ ok: true, report: wf.getReportFull(req.report.id) });
});

/* ============================================================
   حذف البلاغات (المشرف فقط) — أسلوب Soft Delete
   ============================================================ */

/* المشرف: حذف ناعم — لا يُحذف البلاغ فعلياً بل يُعلَّم كمحذوف ويُسجَّل في السجل */
router.post('/:id/delete', requireRole('admin'), loadOwned, (req, res) => {
  const r = req.report;
  if (r.is_deleted) return res.status(400).json({ error: 'البلاغ محذوف مسبقاً' });
  db.prepare("UPDATE reports SET is_deleted=1, deleted_at=datetime('now'), deleted_by=?, deleted_by_name=?, updated_at=datetime('now') WHERE id=?")
    .run(req.user.id, req.user.name, r.id);
  // سجل الحذف: رقم البلاغ + اسم المشرف + تاريخ ووقت الحذف (يُحفظ تلقائياً في history)
  addHistory(r.id, {
    event: 'deleted', title: 'حذف البلاغ',
    note: `حذف المشرف ${req.user.name} البلاغ رقم ${r.id} (حذف ناعم — يمكن استرجاعه).`,
    tone: 'gold', icon: 'trash', actor: req.user,
  });
  res.json({ ok: true });
});

/* المشرف: استرجاع بلاغ محذوف (إلغاء الحذف الناعم) */
router.post('/:id/restore', requireRole('admin'), loadOwned, (req, res) => {
  const r = req.report;
  if (!r.is_deleted) return res.status(400).json({ error: 'البلاغ غير محذوف' });
  db.prepare("UPDATE reports SET is_deleted=0, deleted_at=NULL, deleted_by=NULL, deleted_by_name=NULL, updated_at=datetime('now') WHERE id=?").run(r.id);
  addHistory(r.id, {
    event: 'restored', title: 'استرجاع البلاغ',
    note: `استرجع المشرف ${req.user.name} البلاغ رقم ${r.id} من المحذوفات.`,
    tone: 'green', icon: 'clipboard', actor: req.user,
  });
  res.json({ ok: true });
});

/* المشرف: حذف نهائي (Hard Delete) — يحذف البلاغ وكل سجلاته المرتبطة نهائياً */
router.delete('/:id', requireRole('admin'), loadOwned, (req, res) => {
  const r = req.report;
  db.prepare('DELETE FROM reports WHERE id=?').run(r.id);   // CASCADE يحذف المواد والاعتمادات والسجل…
  res.json({ ok: true, hard: true });
});

/* المشرف: مراجعة طلب إعادة الفتح — خياران فقط: قبول أو رفض */
router.post('/:id/reopen-review', requireRole('admin'), loadOwned, (req, res) => {
  const r = req.report;
  const { decision, note } = req.body || {};
  const reopenReq = db.prepare("SELECT * FROM reopen_requests WHERE report_id=? AND status='pending' ORDER BY id DESC LIMIT 1").get(r.id);
  if (!reopenReq) return res.status(400).json({ error: 'لا يوجد طلب إعادة فتح معلّق' });

  if (decision === 'approve') {
    // ✅ قبول: يُستلم البلاغ من جديد ويعود لمسار التوزيع (تعيين مدير) من البداية
    db.prepare("UPDATE reopen_requests SET status='approved', reviewed_by=?, review_note=?, reviewed_at=datetime('now') WHERE id=?").run(req.user.id, note || null, reopenReq.id);
    db.prepare(`UPDATE reports SET status='received', reopen_state='accepted',
        pm_id=NULL, observer_id=NULL, engineer_id=NULL, tech_id=NULL,
        approval_kind=NULL, approval_stage=0, materials_status='none', needs_materials=0,
        parts_received=0, reject_reason=NULL, reject_kind=NULL,
        closed_at=NULL, initial_closed_at=NULL, updated_at=datetime('now')
      WHERE id=?`).run(r.id);
    addHistory(r.id, { event: 'reopened', title: 'تم إعادة فتح البلاغ', note: 'وافق المشرف على إعادة الفتح — استُلم البلاغ من جديد بانتظار تعيين مدير المشروع.', tone: 'gold', icon: 'wrench', actor: req.user });
    return res.json({ ok: true, report: wf.getReportFull(r.id) });
  }

  // ❌ رفض: سبب إجباري، يُغلق البلاغ نهائياً ويُرسَل السبب للمبلّغ بالبريد
  const reason = (note || '').trim();
  if (!reason) return res.status(400).json({ error: 'يجب إدخال سبب رفض إعادة الفتح' });
  db.prepare("UPDATE reopen_requests SET status='rejected', reviewed_by=?, review_note=?, reviewed_at=datetime('now') WHERE id=?").run(req.user.id, reason, reopenReq.id);
  db.prepare("UPDATE reports SET status='closed', reopen_state='rejected', reopen_reject_note=?, closed_at=datetime('now'), updated_at=datetime('now') WHERE id=?").run(reason, r.id);
  addHistory(r.id, { event: 'reopen_rejected', title: 'تم رفض إعادة فتح البلاغ', note: reason, tone: 'gold', icon: 'box', actor: req.user });
  if (r.reporter_email) {
    emailReporter(r.reporter_email, {
      subject: `رفض طلب إعادة فتح البلاغ رقم ${r.id}`,
      title: 'بخصوص طلب إعادة فتح بلاغك',
      html: `<p>نشكر تواصلك. نفيدك بأنه تمت مراجعة طلب إعادة فتح البلاغ رقم <b>${r.id}</b> — ${r.title}، وتقرّر <b>رفض الطلب</b> وإبقاء البلاغ مغلقاً.</p>
             <p><b>سبب الرفض:</b> ${reason}</p>`,
      text: `رفض إعادة فتح البلاغ رقم ${r.id}. السبب: ${reason}`,
    });
  }
  res.json({ ok: true, report: wf.getReportFull(r.id) });
});

/* ---------- تحميل PDF أمر العمل ---------- */
router.get('/:id/pdf', requireAuth, async (req, res) => {
  const report = wf.getReport(req.params.id);
  if (!report) return res.status(404).json({ error: 'البلاغ غير موجود' });
  if (report.is_deleted && req.user.role !== 'admin') return res.status(404).json({ error: 'البلاغ غير موجود' });
  if (!canSee(req.user, report)) return res.status(403).json({ error: 'لا تملك صلاحية' });
  const full = wf.serialize(report);
  const items = db.prepare("SELECT * FROM material_items WHERE report_id = ? AND kind = 'requested'").all(report.id);
  const approvals = db.prepare("SELECT * FROM approvals WHERE report_id = ? AND kind='materials' ORDER BY id").all(report.id);

  let qrDataUrl = null;
  const building = db.prepare('SELECT qr_token FROM buildings WHERE name = ? LIMIT 1').get(report.building || '');
  try { qrDataUrl = await toDataUrl(building && building.qr_token ? buildingReportUrl(building.qr_token) : `${process.env.APP_URL}/report-details.html?id=${report.id}`); } catch (e) {}

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="work-order-${report.id}.pdf"`);
  const kind = items.length ? 'materials' : 'work';
  const doc = buildReportPdf(full, { items, qrDataUrl, approvals, kind });
  doc.pipe(res);
});

module.exports = router;
