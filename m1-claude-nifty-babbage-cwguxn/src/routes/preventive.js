/* ============================================================
   routes/preventive.js — الصيانة الوقائية (جدول الزيارات القابل
   للتعديل) + سجل التعديلات + الاستيراد + الربط بالبلاغات
   ============================================================ */
'use strict';

const express = require('express');
const db = require('../db');
const { requireRole } = require('../lib/middleware');
const wf = require('../lib/workflow');
const routing = require('../lib/routing');
const { addHistory, notifyRole, notifyUser } = require('../lib/notify');

const router = express.Router();

const CELL_STATUS = ['scheduled', 'done', 'not_done', 'deferred', 'na'];
const ASSET_FIELDS = ['category', 'asset_name', 'location', 'maint_type', 'frequency', 'responsible', 'contractor', 'note'];

/* تسجيل تعديل في السجل (قبل/بعد) */
function logAudit(assetId, period, field, before, after, user) {
  db.prepare(
    `INSERT INTO pm_audit (asset_id, period, field, before_val, after_val, actor_id, actor_name)
     VALUES (?,?,?,?,?,?,?)`
  ).run(
    assetId, period || null, field,
    before == null ? null : String(before),
    after == null ? null : String(after),
    user ? user.id : null, user ? user.name : null
  );
}

/* ---------- الجدول الكامل: الفترات + الأصول مع خلاياها ---------- */
router.get('/', requireRole('admin'), (_req, res) => {
  const periods = db.prepare('SELECT period, label FROM pm_periods ORDER BY idx, id').all();
  const assets = db.prepare('SELECT * FROM pm_assets ORDER BY idx, id').all();
  const cells = db.prepare('SELECT asset_id, period, status, note, report_id FROM pm_cells').all();
  const byAsset = {};
  cells.forEach((c) => {
    (byAsset[c.asset_id] = byAsset[c.asset_id] || {})[c.period] = { status: c.status, note: c.note, report_id: c.report_id };
  });
  assets.forEach((a) => { a.cells = byAsset[a.id] || {}; });
  res.json({ periods, assets });
});

/* ---------- إضافة أصل (صف) ---------- */
router.post('/asset', requireRole('admin'), (req, res) => {
  const b = req.body || {};
  if (!b.asset_name || !String(b.asset_name).trim()) return res.status(400).json({ error: 'اسم الأصل مطلوب' });
  const idx = (db.prepare('SELECT MAX(idx) AS m FROM pm_assets').get().m || 0) + 1;
  const info = db.prepare(
    `INSERT INTO pm_assets (idx, category, asset_name, location, maint_type, frequency, responsible, contractor, note)
     VALUES (?,?,?,?,?,?,?,?,?)`
  ).run(
    idx, b.category || null, String(b.asset_name).trim(), b.location || null,
    b.maint_type || null, b.frequency || null, b.responsible || null, b.contractor || null, b.note || null
  );
  logAudit(info.lastInsertRowid, null, 'asset', '—', 'إنشاء صف', req.user);
  res.json({ ok: true, id: info.lastInsertRowid });
});

/* ---------- تعديل حقول أصل (Inline) ---------- */
router.patch('/asset/:id', requireRole('admin'), (req, res) => {
  const a = db.prepare('SELECT * FROM pm_assets WHERE id = ?').get(req.params.id);
  if (!a) return res.status(404).json({ error: 'الصف غير موجود' });
  const b = req.body || {};
  const sets = [];
  const params = [];
  ASSET_FIELDS.forEach((f) => {
    if (f in b) {
      const nv = b[f] == null ? null : String(b[f]);
      if (String(a[f] == null ? '' : a[f]) !== String(nv == null ? '' : nv)) {
        sets.push(`${f} = ?`); params.push(nv);
        logAudit(a.id, null, f, a[f], nv, req.user);
      }
    }
  });
  if (sets.length) {
    db.prepare(`UPDATE pm_assets SET ${sets.join(', ')}, updated_at=datetime('now') WHERE id=?`).run(...params, a.id);
  }
  res.json({ ok: true });
});

/* ---------- حذف أصل ---------- */
router.delete('/asset/:id', requireRole('admin'), (req, res) => {
  const a = db.prepare('SELECT * FROM pm_assets WHERE id = ?').get(req.params.id);
  if (!a) return res.status(404).json({ error: 'الصف غير موجود' });
  logAudit(a.id, null, 'asset', a.asset_name, 'حذف صف', req.user);
  db.prepare('DELETE FROM pm_assets WHERE id = ?').run(a.id);
  res.json({ ok: true });
});

/* ---------- تعيين/تعديل حالة خلية (يوم/فترة) ---------- */
router.put('/cell', requireRole('admin'), (req, res) => {
  const { asset_id, period } = req.body || {};
  let { status, note } = req.body || {};
  const asset = db.prepare('SELECT id FROM pm_assets WHERE id = ?').get(asset_id);
  if (!asset) return res.status(404).json({ error: 'الصف غير موجود' });
  const per = db.prepare('SELECT period FROM pm_periods WHERE period = ?').get(period);
  if (!per) return res.status(400).json({ error: 'فترة غير صالحة' });

  const existing = db.prepare('SELECT * FROM pm_cells WHERE asset_id = ? AND period = ?').get(asset_id, period);
  const beforeStatus = existing ? existing.status : '—';

  // مسح الخلية
  if (!status || status === 'clear') {
    if (existing) {
      db.prepare('DELETE FROM pm_cells WHERE id = ?').run(existing.id);
      logAudit(asset_id, period, 'status', beforeStatus, '—', req.user);
    }
    return res.json({ ok: true, cleared: true });
  }
  if (!CELL_STATUS.includes(status)) return res.status(400).json({ error: 'حالة غير صالحة' });

  if (existing) {
    db.prepare("UPDATE pm_cells SET status=?, note=?, notified=0, updated_at=datetime('now'), updated_by=? WHERE id=?")
      .run(status, note != null ? note : existing.note, req.user.id, existing.id);
  } else {
    db.prepare("INSERT INTO pm_cells (asset_id, period, status, note, updated_by) VALUES (?,?,?,?,?)")
      .run(asset_id, period, status, note || null, req.user.id);
  }
  if (beforeStatus !== status) logAudit(asset_id, period, 'status', beforeStatus, status, req.user);
  if (note != null && existing && (existing.note || '') !== note) logAudit(asset_id, period, 'note', existing.note, note, req.user);
  res.json({ ok: true });
});

/* ---------- سجل التعديلات ---------- */
router.get('/audit', requireRole('admin'), (req, res) => {
  const { asset_id } = req.query;
  const rows = asset_id
    ? db.prepare('SELECT * FROM pm_audit WHERE asset_id = ? ORDER BY id DESC LIMIT 200').all(asset_id)
    : db.prepare('SELECT * FROM pm_audit ORDER BY id DESC LIMIT 200').all();
  res.json(rows);
});

/* ---------- استيراد صفوف دفعة واحدة (JSON من Excel/CSV) ---------- */
router.post('/import', requireRole('admin'), (req, res) => {
  const rows = Array.isArray((req.body || {}).rows) ? req.body.rows : [];
  const valid = rows.filter((r) => r && String(r.asset_name || '').trim());
  if (!valid.length) return res.status(400).json({ error: 'لا توجد صفوف صالحة للاستيراد (اسم الأصل مطلوب)' });
  let idx = (db.prepare('SELECT MAX(idx) AS m FROM pm_assets').get().m || 0);
  const ins = db.prepare(
    `INSERT INTO pm_assets (idx, category, asset_name, location, maint_type, frequency, responsible, contractor, note)
     VALUES (?,?,?,?,?,?,?,?,?)`
  );
  const tx = db.transaction(() => {
    valid.forEach((r) => {
      idx += 1;
      ins.run(idx, r.category || null, String(r.asset_name).trim(), r.location || null,
        r.maint_type || null, r.frequency || null, r.responsible || null, r.contractor || null, r.note || null);
    });
  });
  tx();
  logAudit(null, null, 'import', '—', `استيراد ${valid.length} صف`, req.user);
  res.json({ ok: true, count: valid.length });
});

/* ---------- ربط خلية ببلاغ/أمر عمل جديد ---------- */
router.post('/asset/:id/report', requireRole('admin'), (req, res) => {
  const a = db.prepare('SELECT * FROM pm_assets WHERE id = ?').get(req.params.id);
  if (!a) return res.status(404).json({ error: 'الصف غير موجود' });
  const period = (req.body || {}).period || null;
  const title = `صيانة وقائية: ${a.asset_name}${period ? ' · ' + period : ''}`;
  const type_seq = wf.nextTypeSeq('sup');
  // التعيين التلقائي للمهندس المختص (حسب تصنيف الأصل)
  const engineer = routing.engineerFor(a.category);
  const info = db.prepare(
    `INSERT INTO reports (type_seq, type, title, description, building, category, priority, engineer_id, status, created_by, reporter_name)
     VALUES (?,?,?,?,?,?,?,?,?,?,?)`
  ).run(
    type_seq, 'sup', title,
    `أُنشئ من جدول الصيانة الوقائية · ${a.category || ''} · ${a.location || ''}`.trim(),
    a.location || null, a.category || 'صيانة وقائية', 'med', engineer ? engineer.id : null, 'received', req.user.id, req.user.name
  );
  const reportId = info.lastInsertRowid;
  addHistory(reportId, { event: 'created', title: 'إنشاء من الصيانة الوقائية', note: title, tone: 'blue', icon: 'plus', actor: req.user });
  addHistory(reportId, { event: 'received', title: 'استلام تلقائي', note: 'أُنشئ من جدول الصيانة الوقائية — تم الاستلام تلقائياً.', tone: 'green', icon: 'clipboard', actor: req.user });
  if (engineer) {
    addHistory(reportId, { event: 'assign_engineer', title: 'تعيين تلقائي للمهندس', note: `المهندس: ${engineer.name}${engineer.specialty ? ' · ' + engineer.specialty : ''} (حسب التصنيف)`, tone: 'green', icon: 'wrench', actor: req.user });
    notifyUser(engineer.id, { title: 'تم تعيينك مهندساً على أمر صيانة وقائية', body: title, link: `report-details.html?id=${reportId}`, icon: 'wrench', tone: 'new', reportId });
  }
  notifyRole('pm', { title: 'أمر صيانة وقائية بانتظار التوزيع', body: title, link: `report-details.html?id=${reportId}`, icon: 'plus', tone: 'new', reportId });

  if (period) {
    const existing = db.prepare('SELECT id FROM pm_cells WHERE asset_id=? AND period=?').get(a.id, period);
    if (existing) db.prepare('UPDATE pm_cells SET report_id=? WHERE id=?').run(reportId, existing.id);
    else db.prepare("INSERT INTO pm_cells (asset_id, period, status, report_id, updated_by) VALUES (?,?,?,?,?)").run(a.id, period, 'scheduled', reportId, req.user.id);
    logAudit(a.id, period, 'report', '—', `بلاغ #${reportId}`, req.user);
  }
  res.json({ ok: true, report_id: reportId });
});

module.exports = router;
