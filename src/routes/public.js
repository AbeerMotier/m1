/* ============================================================
   routes/public.js — مسارات عامة بدون تسجيل دخول:
   رفع البلاغات عبر QR، صفحة التقييم، طلب إعادة الفتح
   ============================================================ */
'use strict';

const express = require('express');
const db = require('../db');
const wf = require('../lib/workflow');
const { addHistory, notifyRole, notifyUser } = require('../lib/notify');
const { upload } = require('../lib/upload');
const routing = require('../lib/routing');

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

/* ---------- رفع بلاغ / أمر عمل خدمة من المبلّغ ---------- */
router.post('/reports', upload.array('files', 8), (req, res) => {
  const b = req.body || {};
  const type = b.type === 'service' ? 'service' : 'report';
  if (!b.reporter_name || !b.reporter_email) {
    return res.status(400).json({ error: 'الاسم والبريد الإلكتروني مطلوبان' });
  }
  if (!b.category) return res.status(400).json({ error: 'التصنيف الرئيسي مطلوب' });

  // الموقع: من رمز QR إن وُجد، وإلا من الحقول المرسلة
  let city = b.city || null, branch = b.branch || null, building = b.building || null, floor = b.floor || null;
  if (b.qr) {
    const loc = db.prepare(
      `SELECT bu.name AS building, br.name AS branch, c.name AS city
       FROM buildings bu JOIN branches br ON br.id=bu.branch_id JOIN cities c ON c.id=br.city_id WHERE bu.qr_token=?`
    ).get(b.qr);
    if (loc) { city = loc.city; branch = loc.branch; building = loc.building; }
  }

  const title = (b.subcategory || b.category) + (building ? ` — ${building}` : '');

  // الأولوية: من المُبلّغ إن وُجدت، وإلا الأولوية الافتراضية للتصنيف الرئيسي (إعداد من الأدمن)
  let priority = b.priority || null;
  if (!priority && b.category) {
    const cat = db.prepare("SELECT default_priority FROM categories WHERE name = ? AND kind = 'report' LIMIT 1").get(b.category);
    priority = (cat && cat.default_priority) || 'med';
  }
  if (!priority) priority = 'med';

  const type_seq = wf.nextTypeSeq(type);
  const info = db.prepare(
    `INSERT INTO reports
      (type_seq, type, title, description, reporter_name, reporter_email, agency, department,
       city, branch, building, floor, category, subcategory, priority, status)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?, 'new')`
  ).run(
    type_seq, type, title, b.description || null,
    b.reporter_name.trim(), b.reporter_email.trim(), b.agency || null, b.department || null,
    city, branch, building, floor, b.category, b.subcategory || null, priority
  );
  const id = info.lastInsertRowid;

  // المرفقات
  (req.files || []).forEach((f) => {
    db.prepare(`INSERT INTO attachments (report_id, filename, original_name, mime, size, kind)
                VALUES (?,?,?,?,?, 'attachment')`).run(id, f.filename, f.originalname, f.mimetype, f.size);
  });

  addHistory(id, { event: 'created', title: 'فُتح البلاغ', note: `رفع ${type === 'service' ? 'أمر عمل خدمة' : 'بلاغ'} عبر البوابة بواسطة ${b.reporter_name.trim()}.`, tone: 'blue', icon: 'ticket' });
  notifyRole('admin', { title: 'بلاغ جديد بانتظار الاستلام', body: `${title} — ${city || ''}`, link: `report-details.html?id=${id}`, icon: 'ticket', tone: 'new', reportId: id });

  // التوجيه التلقائي: إن وُجدت قاعدة لربط التصنيف الفرعي بمهندس، يُسند البلاغ مباشرةً
  if (type === 'report') routing.autoAssign(id);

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
  db.prepare('INSERT INTO reopen_requests (report_id, reason) VALUES (?,?)').run(ev.report_id, reason.trim());
  addHistory(ev.report_id, { event: 'reopen_request', title: 'طلب إعادة فتح', note: reason.trim(), tone: 'gold', icon: 'bell' });
  notifyRole('admin', { title: 'طلب إعادة فتح بلاغ', body: `البلاغ رقم ${ev.report_id} — ${reason.trim()}`, link: `report-details.html?id=${ev.report_id}`, icon: 'bell', tone: 'pending', reportId: ev.report_id });
  res.json({ ok: true });
});

module.exports = router;
