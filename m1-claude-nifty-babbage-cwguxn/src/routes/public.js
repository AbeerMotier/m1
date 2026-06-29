/* ============================================================
   routes/public.js — مسارات عامة بدون تسجيل دخول:
   رفع البلاغات عبر QR، صفحة التقييم، طلب إعادة الفتح
   ============================================================ */
'use strict';

const express = require('express');
const db = require('../db');
const wf = require('../lib/workflow');
const routing = require('../lib/routing');
const { addHistory, notifyRole, notifyUser, emailReporter, reportRows } = require('../lib/notify');
const { detailsTable } = require('../lib/mailer');
const { upload } = require('../lib/upload');

const router = express.Router();

/* ---------- استعلام موقع المبنى عبر رمز QR ---------- */
router.get('/qr/:token', (req, res) => {
  const b = db.prepare(
    `SELECT bu.id, bu.name AS building, br.name AS branch, c.name AS city
     FROM buildings bu JOIN branches br ON br.id=bu.branch_id JOIN cities c ON c.id=br.city_id
     WHERE bu.qr_token = ?`
  ).get(req.params.token);
  if (!b) return res.status(404).json({ error: 'رمز غير صالح' });
  res.json(b);
});

/* ---------- بيانات نماذج الرفع العامة (تصنيفات/وكالات) ---------- */
router.get('/form-data', (_req, res) => {
  const cats = db.prepare('SELECT * FROM categories ORDER BY name').all();
  const subs = db.prepare('SELECT * FROM subcategories ORDER BY name').all();
  const byCat = {};
  subs.forEach((s) => { (byCat[s.category_id] = byCat[s.category_id] || []).push(s.name); });
  const categories = { report: {}, service: {} };
  cats.forEach((c) => { categories[c.kind][c.name] = byCat[c.id] || []; });

  const agencies = db.prepare('SELECT * FROM agencies ORDER BY name').all();
  const depts = db.prepare('SELECT * FROM departments ORDER BY name').all();
  const byAg = {};
  depts.forEach((d) => { (byAg[d.agency_id] = byAg[d.agency_id] || []).push(d.name); });
  const departments = {};
  agencies.forEach((a) => { departments[a.name] = byAg[a.id] || []; });

  res.json({
    categories,
    agencies: agencies.map((a) => a.name),
    departments,
  });
});

/* ---------- رفع بلاغ / طلب خدمة من المبلّغ ---------- */
router.post('/reports', upload.array('files', 8), (req, res) => {
  const b = req.body || {};
  const type = b.type === 'service' ? 'service' : 'report';
  if (!b.reporter_name || !b.reporter_email) {
    return res.status(400).json({ error: 'الاسم والبريد الإلكتروني مطلوبان' });
  }
  // البريد الإلكتروني: يُقبل فقط Gmail أو Hotmail
  if (!/^[^\s@]+@(gmail|hotmail)\.com$/i.test((b.reporter_email || '').trim())) {
    return res.status(400).json({ error: 'يرجى إدخال بريد إلكتروني بصيغة Gmail أو Hotmail فقط' });
  }
  if (!b.category) return res.status(400).json({ error: 'التصنيف الرئيسي مطلوب' });

  // بيانات تواصل اختيارية: رقم الجوال ورقم التحويلة (التحويلة يجب أن تبدأ بـ 012564)
  const reporterPhone = (b.reporter_phone || '').trim() || null;
  let reporterExt = (b.reporter_ext || '').trim() || null;
  if (reporterExt) {
    if (!/^012564\d*$/.test(reporterExt)) {
      return res.status(400).json({ error: 'رقم التحويلة يجب أن يبدأ بـ 012564 ويتكوّن من أرقام فقط' });
    }
  }

  // الموقع: من رمز QR إن وُجد، وإلا من الحقول المرسلة
  let city = b.city || null, branch = b.branch || null, building = b.building || null, floor = b.floor || null;
  if (b.qr) {
    const loc = db.prepare(
      `SELECT bu.name AS building, br.name AS branch, c.name AS city
       FROM buildings bu JOIN branches br ON br.id=bu.branch_id JOIN cities c ON c.id=br.city_id WHERE bu.qr_token=?`
    ).get(b.qr);
    if (loc) { city = loc.city; branch = loc.branch; building = loc.building; }
  }

  // عنوان البلاغ = بيانات البلاغ فقط (دون دمج بيانات الموقع — الموقع يبقى في حقوله المستقلة)
  const title = (b.subcategory || b.category);
  const type_seq = wf.nextTypeSeq(type);

  // الأولوية التلقائية (حسب التصنيف الفرعي) + التعيين التلقائي للمهندس (حسب التصنيف الرئيسي).
  // طلبات الخدمة (service) لا يُعيَّن لها مهندس فني — تمرّ عبر مدير المشروع مباشرة.
  const priority = routing.priorityFor(b.category, b.subcategory);
  const engineer = type === 'service' ? null : routing.engineerFor(b.category);

  const info = db.prepare(
    `INSERT INTO reports
      (type_seq, type, title, description, reporter_name, reporter_email, reporter_phone, reporter_ext, agency, department,
       city, branch, building, floor, category, subcategory, priority, engineer_id, status)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?, 'new')`
  ).run(
    type_seq, type, title, b.description || null,
    b.reporter_name.trim(), b.reporter_email.trim(), reporterPhone, reporterExt, b.agency || null, b.department || null,
    city, branch, building, floor, b.category, b.subcategory || null, priority, engineer ? engineer.id : null
  );
  const id = info.lastInsertRowid;

  // المرفقات
  (req.files || []).forEach((f) => {
    db.prepare(`INSERT INTO attachments (report_id, filename, original_name, mime, size, kind)
                VALUES (?,?,?,?,?, 'attachment')`).run(id, f.filename, f.originalname, f.mimetype, f.size);
  });

  addHistory(id, { event: 'created', title: 'فُتح البلاغ', note: `رفع ${type === 'service' ? 'طلب خدمة' : 'بلاغ'} عبر البوابة بواسطة ${b.reporter_name.trim()}.`, tone: 'blue', icon: 'ticket' });

  // التعيين التلقائي للمهندس المختص (حسب التصنيف الرئيسي)
  if (engineer) {
    addHistory(id, { event: 'assign_engineer', title: 'تعيين تلقائي للمهندس', note: `المهندس: ${engineer.name}${engineer.specialty ? ' · ' + engineer.specialty : ''} (حسب التصنيف)`, tone: 'green', icon: 'wrench' });
    notifyUser(engineer.id, { title: 'تم تعيينك مهندساً على بلاغ', body: `البلاغ رقم ${id} — ${title}`, link: `report-details.html?id=${id}`, icon: 'wrench', tone: 'new', reportId: id });
  }

  notifyRole('admin', { title: 'بلاغ جديد بانتظار الاستلام', body: `${title} — ${city || ''} · الأولوية: ${wf.PRIORITY_LABEL[priority] || priority}`, link: `report-details.html?id=${id}`, icon: 'ticket', tone: 'new', reportId: id });

  // إشعار المبلّغ بالبريد مع تفاصيل بلاغه (نفس الشكل الرسمي)
  const kind = type === 'service' ? 'طلبك' : 'بلاغك';
  emailReporter(b.reporter_email.trim(), {
    subject: `تم استلام ${kind} بنجاح — رقم #${id}`,
    title: `تم إنشاء البلاغ بنجاح`,
    html: `<p style="margin:0 0 10px">عزيزي ${b.reporter_name.trim()}،</p>`
      + `<p style="margin:0 0 6px">تم استلام ${kind} بنجاح، وفيما يلي تفاصيله:</p>`
      + detailsTable(reportRows(wf.getReport(id)))
      + `<p style="margin:16px 0 0;color:#6B7280;font-size:13px">سيتم إشعارك عند إغلاق الطلب.</p>`,
    text: `تم استلام ${kind} بنجاح. رقم البلاغ #${id}`,
  });

  res.json({ ok: true, id, type_seq });
});

/* ---------- صفحة التقييم: استعلام ---------- */
router.get('/evaluation/:token', (req, res) => {
  const ev = db.prepare('SELECT * FROM evaluations WHERE token = ?').get(req.params.token);
  if (!ev) return res.status(404).json({ error: 'رابط التقييم غير صالح' });
  const r = wf.getReportFull(ev.report_id);
  const expired = new Date(ev.expires_at + 'Z') < new Date();
  res.json({
    report: { id: r.id, title: r.title, city: r.city, building: r.building, category: r.category, status: r.status, status_label: r.status_label },
    submitted: !!ev.submitted_at,
    rating: ev.rating,
    comment: ev.comment,
    expired,
    closed: r.status === 'closed',
  });
});

/* ---------- صفحة التقييم: إرسال ---------- */
router.post('/evaluation/:token', (req, res) => {
  const ev = db.prepare('SELECT * FROM evaluations WHERE token = ?').get(req.params.token);
  if (!ev) return res.status(404).json({ error: 'رابط التقييم غير صالح' });
  if (ev.submitted_at) return res.status(400).json({ error: 'تم تسجيل تقييمك مسبقاً' });
  const rating = Number((req.body || {}).rating);
  if (!(rating >= 1 && rating <= 5)) return res.status(400).json({ error: 'يرجى اختيار تقييم من ١ إلى ٥' });
  const comment = (req.body || {}).comment || null;

  db.prepare("UPDATE evaluations SET rating=?, comment=?, submitted_at=datetime('now') WHERE id=?").run(rating, comment, ev.id);
  db.prepare("UPDATE reports SET status='closed', closed_at=datetime('now'), updated_at=datetime('now') WHERE id=?").run(ev.report_id);
  addHistory(ev.report_id, { event: 'evaluated', title: 'تقييم المبلّغ', note: `قيّم المبلّغ الخدمة (${rating}/٥)${comment ? ' · ' + comment : ''} — إغلاق نهائي.`, tone: 'green', icon: 'check2' });

  const r = wf.getReport(ev.report_id);
  if (r.pm_id) notifyUser(r.pm_id, { title: 'تم تقييم البلاغ وإغلاقه نهائياً', body: `البلاغ رقم ${r.id} — التقييم ${rating}/5`, link: `report-details.html?id=${r.id}`, icon: 'check2', tone: 'closed', reportId: r.id, email: false });
  res.json({ ok: true });
});

/* ---------- طلب إعادة فتح البلاغ ---------- */
router.post('/evaluation/:token/reopen', (req, res) => {
  const ev = db.prepare('SELECT * FROM evaluations WHERE token = ?').get(req.params.token);
  if (!ev) return res.status(404).json({ error: 'رابط غير صالح' });
  const reason = (req.body || {}).reason;
  if (!reason || !reason.trim()) return res.status(400).json({ error: 'يرجى ذكر سبب إعادة الفتح' });
  // امنع طلباً مكرراً معلّقاً لنفس البلاغ
  const existing = db.prepare("SELECT id FROM reopen_requests WHERE report_id=? AND status='pending' LIMIT 1").get(ev.report_id);
  if (existing) return res.status(400).json({ error: 'يوجد طلب إعادة فتح قيد المراجعة بالفعل' });

  db.prepare('INSERT INTO reopen_requests (report_id, reason) VALUES (?,?)').run(ev.report_id, reason.trim());
  // علّم البلاغ بحالة «تم إعادة رفع البلاغ» مع حفظ السبب لعرضه عبر أيقونة 👁
  db.prepare("UPDATE reports SET reopen_state='requested', reopen_reason=?, reopen_reject_note=NULL, updated_at=datetime('now') WHERE id=?")
    .run(reason.trim(), ev.report_id);
  addHistory(ev.report_id, { event: 'reopen_request', title: 'تم إعادة رفع البلاغ', note: reason.trim(), tone: 'gold', icon: 'bell' });
  notifyRole('admin', { title: 'تم إعادة رفع بلاغ من المبلّغ', body: `البلاغ رقم ${ev.report_id} — السبب: ${reason.trim()}`, link: `report-details.html?id=${ev.report_id}`, icon: 'bell', tone: 'pending', reportId: ev.report_id });
  res.json({ ok: true });
});

module.exports = router;
