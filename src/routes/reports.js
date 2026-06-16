/* ============================================================
   routes/reports.js — البلاغات وأوامر العمل + محرّك سير العمل
   ============================================================ */
'use strict';

const express = require('express');
const crypto = require('crypto');
const db = require('../db');
const { requireAuth, requireRole } = require('../lib/middleware');
const wf = require('../lib/workflow');
const { addHistory, notifyUser, notifyUsers, notifyRole, emailReporter } = require('../lib/notify');
const { buildReportPdf } = require('../lib/pdf');
const { toDataUrl, buildingReportUrl } = require('../lib/qr');

const router = express.Router();

/* ---------- تحديد نطاق رؤية البلاغات حسب الدور ---------- */
function scope(user) {
  switch (user.role) {
    case 'admin': return { cond: '1=1', params: [] };
    case 'pm': return { cond: 'pm_id = ?', params: [user.id] };
    case 'observer': return { cond: 'observer_id = ?', params: [user.id] };
    case 'tech': return { cond: 'tech_id = ?', params: [user.id] };
    case 'procure': return { cond: "materials_status IN ('purchasing','purchased')", params: [] };
    default: return { cond: '0=1', params: [] };
  }
}

function canSee(user, report) {
  if (user.role === 'admin') return true;
  if (user.role === 'pm') return report.pm_id === user.id;
  if (user.role === 'observer') return report.observer_id === user.id;
  if (user.role === 'tech') return report.tech_id === user.id;
  if (user.role === 'procure') return ['purchasing', 'purchased'].includes(report.materials_status);
  return false;
}

/* ---------- قائمة البلاغات ---------- */
router.get('/', requireAuth, (req, res) => {
  const s = scope(req.user);
  const conds = [s.cond];
  const params = [...s.params];
  const { type, status, priority, q, materials_status } = req.query;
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
  if (!canSee(req.user, report)) return res.status(403).json({ error: 'لا تملك صلاحية لعرض هذا البلاغ' });
  const full = wf.serialize(report);
  full.materials = db.prepare('SELECT * FROM material_items WHERE report_id = ?').all(report.id);
  full.timeline = db.prepare('SELECT * FROM history WHERE report_id = ? ORDER BY id DESC').all(report.id);
  full.approvals = db.prepare('SELECT * FROM approvals WHERE report_id = ? ORDER BY id').all(report.id);
  full.attachments = db.prepare('SELECT id, original_name, mime, kind FROM attachments WHERE report_id = ?').all(report.id);
  full.can_approve = wf.canApprove(report, req.user);
  res.json(full);
});

/* ---------- إنشاء بلاغ/رصد من داخل النظام ----------
   المشرف: رصد (sup) — يدخل مسار التعيين الكامل
   المراقب: رصد (obs) — يُسند مباشرة لفني                       */
router.post('/', requireRole('admin', 'observer'), (req, res) => {
  const b = req.body || {};
  const type = req.user.role === 'admin' ? 'sup' : 'obs';
  if (!b.title || !(b.title || '').trim()) return res.status(400).json({ error: 'عنوان/وصف الرصد مطلوب' });

  const type_seq = wf.nextTypeSeq(type);
  const info = db.prepare(
    `INSERT INTO reports
      (type_seq, type, title, description, city, branch, building, floor, category, subcategory,
       priority, status, created_by, reporter_name)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
  ).run(
    type_seq, type, b.title.trim(), b.description || null,
    b.city || null, b.branch || null, b.building || null, b.floor || null,
    b.category || null, b.subcategory || null,
    b.priority || 'med',
    type === 'obs' ? 'progress' : 'new',
    req.user.id, req.user.name
  );
  const id = info.lastInsertRowid;

  addHistory(id, {
    event: 'created', title: type === 'sup' ? 'إنشاء رصد (المشرف)' : 'إنشاء رصد (المراقب)',
    note: b.title.trim(), tone: 'blue', icon: 'plus', actor: req.user,
  });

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
  } else {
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
  db.prepare("UPDATE reports SET pm_id=?, contractor=?, status=CASE WHEN status='new' THEN 'received' ELSE status END, updated_at=datetime('now') WHERE id=?")
    .run(pm.id, contractor || r.contractor || null, r.id);
  addHistory(r.id, { event: 'assign_pm', title: 'تعيين مدير المشروع', note: `مدير المشروع: ${pm.name}${contractor ? ' · المقاول: ' + contractor : ''}`, tone: 'green', icon: 'building', actor: req.user });
  notifyUser(pm.id, { title: 'تم تعيينك مدير مشروع', body: `البلاغ رقم ${r.id} — ${r.title}`, link: `report-details.html?id=${r.id}`, icon: 'building', tone: 'new', reportId: r.id });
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
  const items = Array.isArray((req.body || {}).items) ? req.body.items : [];
  const valid = items.filter((i) => i && (i.name || '').trim());
  if (!valid.length) return res.status(400).json({ error: 'أضف صنفاً واحداً على الأقل' });

  const tx = db.transaction(() => {
    db.prepare('DELETE FROM material_items WHERE report_id = ?').run(r.id);
    const ins = db.prepare('INSERT INTO material_items (report_id, name, quantity, unit, note) VALUES (?,?,?,?,?)');
    valid.forEach((i) => ins.run(r.id, i.name.trim(), Number(i.quantity) || 1, i.unit || 'قطعة', i.note || null));
    db.prepare("UPDATE reports SET needs_materials=1, materials_status='requested', status='pending', approval_kind='materials', approval_stage=1, updated_at=datetime('now') WHERE id=?").run(r.id);
  });
  tx();

  db.prepare(`INSERT INTO approvals (report_id, kind, role, user_id, user_name, decision, note)
              VALUES (?,?,?,?,?,?,?)`).run(r.id, 'materials', 'tech', req.user.id, req.user.name, 'submitted',
    `رفع طلب مواد (${valid.length} أصناف)`);
  addHistory(r.id, { event: 'materials_request', title: 'طلب مواد', note: `رفع الفني طلب مواد (${valid.length} أصناف) — أُحيل لسلسلة الاعتماد.`, tone: 'gold', icon: 'box', actor: req.user });

  if (r.observer_id) notifyUser(r.observer_id, { title: 'طلب مواد بانتظار اعتمادك', body: `البلاغ رقم ${r.id} — ${r.title}`, link: `material-approval.html?id=${r.id}`, icon: 'box', tone: 'pending', reportId: r.id });
  res.json({ ok: true, report: wf.getReportFull(r.id) });
});

/* الفني: تم التنفيذ → بدء سلسلة اعتماد الانتهاء */
router.post('/:id/complete', requireRole('tech'), loadOwned, (req, res) => {
  const r = req.report;
  if (r.tech_id !== req.user.id) return res.status(403).json({ error: 'هذا البلاغ ليس مُسنداً إليك' });
  if (r.needs_materials && r.materials_status !== 'purchased' && r.materials_status !== 'none') {
    return res.status(400).json({ error: 'لا يمكن إنهاء التنفيذ قبل اكتمال شراء المواد' });
  }
  db.prepare("UPDATE reports SET status='pending', approval_kind='completion', approval_stage=1, updated_at=datetime('now') WHERE id=?").run(r.id);
  db.prepare(`INSERT INTO approvals (report_id, kind, role, user_id, user_name, decision, note)
              VALUES (?,?,?,?,?,?,?)`).run(r.id, 'completion', 'tech', req.user.id, req.user.name, 'submitted', 'أنهى الفني التنفيذ');
  addHistory(r.id, { event: 'tech_done', title: 'تم التنفيذ', note: 'أنهى الفني العمل وأحاله لاعتماد الانتهاء.', tone: 'green', icon: 'check2', actor: req.user });
  if (r.observer_id) notifyUser(r.observer_id, { title: 'اعتماد انتهاء بانتظارك', body: `البلاغ رقم ${r.id} — ${r.title}`, link: `report-details.html?id=${r.id}`, icon: 'check2', tone: 'pending', reportId: r.id });
  res.json({ ok: true, report: wf.getReportFull(r.id) });
});

/* اعتماد المرحلة الحالية (المراقب → مدير المشروع → المشرف) */
router.post('/:id/approve', requireRole('observer', 'pm', 'admin'), loadOwned, (req, res) => {
  const r = req.report;
  if (!wf.canApprove(r, req.user)) return res.status(403).json({ error: 'ليست هذه مرحلتك للاعتماد' });
  const role = req.user.role;
  const note = (req.body || {}).note || null;
  const kind = r.approval_kind;

  db.prepare(`INSERT INTO approvals (report_id, kind, role, user_id, user_name, decision, note)
              VALUES (?,?,?,?,?,?,?)`).run(r.id, kind, role, req.user.id, req.user.name, 'approved', note);
  addHistory(r.id, { event: 'approve', title: `اعتماد ${kind === 'materials' ? 'المواد' : 'الانتهاء'} — ${wf.STAGE_LABEL[r.approval_stage]}`, note, tone: 'green', icon: 'check2', actor: req.user });

  const nextStage = r.approval_stage + 1;
  if (nextStage <= 3) {
    db.prepare("UPDATE reports SET approval_stage=?, updated_at=datetime('now') WHERE id=?").run(nextStage, r.id);
    const nextRole = wf.STAGE_ROLE[nextStage];
    if (nextRole === 'pm' && r.pm_id) notifyUser(r.pm_id, approverNotif(r, kind));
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
router.post('/:id/reject', requireRole('observer', 'pm', 'admin'), loadOwned, (req, res) => {
  const r = req.report;
  if (!wf.canApprove(r, req.user)) return res.status(403).json({ error: 'ليست هذه مرحلتك للاعتماد' });
  const note = (req.body || {}).note;
  if (!note || !note.trim()) return res.status(400).json({ error: 'يجب إدخال سبب الرفض' });
  const kind = r.approval_kind;

  db.prepare(`INSERT INTO approvals (report_id, kind, role, user_id, user_name, decision, note)
              VALUES (?,?,?,?,?,?,?)`).run(r.id, kind, req.user.role, req.user.id, req.user.name, 'rejected', note.trim());
  addHistory(r.id, { event: 'reject', title: `رفض ${kind === 'materials' ? 'طلب المواد' : 'الانتهاء'}`, note: note.trim(), tone: 'gold', icon: 'box', actor: req.user });

  db.prepare("UPDATE reports SET status='progress', approval_kind=NULL, approval_stage=0, " +
    (kind === 'materials' ? "materials_status='rejected', " : '') +
    "updated_at=datetime('now') WHERE id=?").run(r.id);

  if (r.tech_id) notifyUser(r.tech_id, { title: kind === 'materials' ? 'رُفض طلب المواد' : 'أُعيد البلاغ للتنفيذ', body: `${r.title} — السبب: ${note.trim()}`, link: `report-details.html?id=${r.id}`, icon: 'wrench', tone: 'rejected', reportId: r.id });
  res.json({ ok: true, report: wf.getReportFull(r.id) });
});

/* عند اكتمال اعتماد المواد: توليد PDF + إشعار مدير المشروع لإرسالها للمشتريات */
function finalizeMaterialsApproval(r, actor) {
  db.prepare("UPDATE reports SET materials_status='approved', status='progress', approval_kind=NULL, approval_stage=0, updated_at=datetime('now') WHERE id=?").run(r.id);
  addHistory(r.id, { event: 'materials_approved', title: 'اعتماد المواد مكتمل', note: 'اكتملت سلسلة اعتماد المواد · تم توليد PDF اعتماد المواد.', tone: 'green', icon: 'check2', actor });
  if (r.pm_id) notifyUser(r.pm_id, { title: 'تم اعتماد المواد — جاهزة للإرسال للمشتريات', body: `البلاغ رقم ${r.id} — ${r.title}`, link: `report-details.html?id=${r.id}`, icon: 'box', tone: 'progress', reportId: r.id });
}

/* عند اكتمال اعتماد الانتهاء: إغلاق مبدئي + إرسال رابط التقييم للمبلّغ */
function finalizeInitialClosure(r, actor) {
  db.prepare("UPDATE reports SET status='done', approval_kind=NULL, approval_stage=0, initial_closed_at=datetime('now'), updated_at=datetime('now') WHERE id=?").run(r.id);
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
  if (r.tech_id) notifyUser(r.tech_id, { title: 'وصلت المواد — جاهز للتنفيذ', body: `البلاغ رقم ${r.id} — ${r.title}`, link: `report-details.html?id=${r.id}`, icon: 'wrench', tone: 'progress', reportId: r.id });
  if (r.pm_id) notifyUser(r.pm_id, { title: 'تم شراء مواد البلاغ', body: `البلاغ رقم ${r.id}`, link: `report-details.html?id=${r.id}`, icon: 'box', tone: 'progress', reportId: r.id, email: false });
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

/* المشرف: مراجعة طلب إعادة الفتح */
router.post('/:id/reopen-review', requireRole('admin'), loadOwned, (req, res) => {
  const { decision, note } = req.body || {};
  const reopenReq = db.prepare("SELECT * FROM reopen_requests WHERE report_id=? AND status='pending' ORDER BY id DESC LIMIT 1").get(req.report.id);
  if (!reopenReq) return res.status(400).json({ error: 'لا يوجد طلب إعادة فتح معلّق' });
  if (decision === 'approve') {
    db.prepare("UPDATE reopen_requests SET status='approved', reviewed_by=?, review_note=?, reviewed_at=datetime('now') WHERE id=?").run(req.user.id, note || null, reopenReq.id);
    db.prepare("UPDATE reports SET status='progress', closed_at=NULL, updated_at=datetime('now') WHERE id=?").run(req.report.id);
    addHistory(req.report.id, { event: 'reopened', title: 'إعادة فتح البلاغ', note: 'وافق المشرف على إعادة الفتح — عاد للتنفيذ.', tone: 'gold', icon: 'wrench', actor: req.user });
    if (req.report.tech_id) notifyUser(req.report.tech_id, { title: 'أُعيد فتح بلاغ', body: req.report.title, link: `report-details.html?id=${req.report.id}`, icon: 'wrench', tone: 'progress', reportId: req.report.id });
  } else {
    db.prepare("UPDATE reopen_requests SET status='rejected', reviewed_by=?, review_note=?, reviewed_at=datetime('now') WHERE id=?").run(req.user.id, note || null, reopenReq.id);
    db.prepare("UPDATE reports SET status='closed', closed_at=datetime('now'), updated_at=datetime('now') WHERE id=?").run(req.report.id);
    addHistory(req.report.id, { event: 'closed', title: 'إغلاق نهائي', note: 'رُفض طلب إعادة الفتح — أُغلق البلاغ نهائياً.', tone: 'green', icon: 'check2', actor: req.user });
  }
  res.json({ ok: true, report: wf.getReportFull(req.report.id) });
});

/* ---------- تحميل PDF أمر العمل ---------- */
router.get('/:id/pdf', requireAuth, async (req, res) => {
  const report = wf.getReport(req.params.id);
  if (!report) return res.status(404).json({ error: 'البلاغ غير موجود' });
  if (!canSee(req.user, report)) return res.status(403).json({ error: 'لا تملك صلاحية' });
  const full = wf.serialize(report);
  const items = db.prepare('SELECT * FROM material_items WHERE report_id = ?').all(report.id);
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
