/* ============================================================
   routes/catalog.js — المدن والفروع والمباني والتصنيفات والوكالات
   القراءة متاحة للجميع المسجّلين · التعديل للمشرف فقط
   ============================================================ */
'use strict';

const express = require('express');
const crypto = require('crypto');
const db = require('../db');
const { requireAuth, requireRole } = require('../lib/middleware');
const { logAction } = require('../lib/audit');

const router = express.Router();
const adminOnly = requireRole('admin');

const PRIORITIES = ['urgent', 'high', 'med', 'low'];

/* ===================== المدن ===================== */
router.get('/cities', requireAuth, (_req, res) => {
  res.json(db.prepare('SELECT * FROM cities ORDER BY name').all());
});
router.post('/cities', adminOnly, (req, res) => {
  const name = (req.body.name || '').trim();
  if (!name) return res.status(400).json({ error: 'اسم المدينة مطلوب' });
  try {
    const info = db.prepare('INSERT INTO cities (name) VALUES (?)').run(name);
    logAction(req.user, 'create', 'city', info.lastInsertRowid, `إضافة مدينة: ${name}`);
    res.json({ ok: true, id: info.lastInsertRowid });
  } catch (e) {
    res.status(400).json({ error: 'المدينة موجودة مسبقاً' });
  }
});
router.delete('/cities/:id', adminOnly, (req, res) => {
  const city = db.prepare('SELECT name FROM cities WHERE id = ?').get(req.params.id);
  db.prepare('DELETE FROM cities WHERE id = ?').run(req.params.id);
  logAction(req.user, 'delete', 'city', Number(req.params.id), `حذف مدينة: ${city ? city.name : req.params.id}`);
  res.json({ ok: true });
});

/* ===================== الفروع ===================== */
router.get('/branches', requireAuth, (req, res) => {
  const { city_id } = req.query;
  const rows = city_id
    ? db.prepare(`SELECT b.*, c.name AS city_name FROM branches b JOIN cities c ON c.id=b.city_id WHERE city_id = ? ORDER BY b.name`).all(city_id)
    : db.prepare(`SELECT b.*, c.name AS city_name FROM branches b JOIN cities c ON c.id=b.city_id ORDER BY c.name, b.name`).all();
  res.json(rows);
});
router.post('/branches', adminOnly, (req, res) => {
  const { city_id, name } = req.body || {};
  if (!city_id || !(name || '').trim()) return res.status(400).json({ error: 'المدينة واسم الفرع مطلوبان' });
  const info = db.prepare('INSERT INTO branches (city_id, name) VALUES (?,?)').run(city_id, name.trim());
  res.json({ ok: true, id: info.lastInsertRowid });
});
router.delete('/branches/:id', adminOnly, (req, res) => {
  db.prepare('DELETE FROM branches WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});

/* ===================== المباني ===================== */
router.get('/buildings', requireAuth, (req, res) => {
  const { branch_id } = req.query;
  const rows = branch_id
    ? db.prepare('SELECT * FROM buildings WHERE branch_id = ? ORDER BY name').all(branch_id)
    : db.prepare(`SELECT bu.*, br.name AS branch_name, c.name AS city_name
                  FROM buildings bu JOIN branches br ON br.id=bu.branch_id JOIN cities c ON c.id=br.city_id
                  ORDER BY c.name, br.name, bu.name`).all();
  res.json(rows);
});
router.post('/buildings', adminOnly, (req, res) => {
  const { branch_id, name } = req.body || {};
  if (!branch_id || !(name || '').trim()) return res.status(400).json({ error: 'الفرع واسم المبنى مطلوبان' });
  const token = crypto.randomBytes(8).toString('hex');
  const info = db.prepare('INSERT INTO buildings (branch_id, name, qr_token) VALUES (?,?,?)').run(branch_id, name.trim(), token);
  res.json({ ok: true, id: info.lastInsertRowid, qr_token: token });
});
router.delete('/buildings/:id', adminOnly, (req, res) => {
  db.prepare('DELETE FROM buildings WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});

/* ===================== التصنيفات ===================== */
router.get('/categories', requireAuth, (req, res) => {
  const kind = req.query.kind;
  const cats = kind
    ? db.prepare('SELECT * FROM categories WHERE kind = ? ORDER BY name').all(kind)
    : db.prepare('SELECT * FROM categories ORDER BY kind, name').all();
  const subs = db.prepare('SELECT * FROM subcategories ORDER BY name').all();
  const byCat = {};
  subs.forEach((s) => { (byCat[s.category_id] = byCat[s.category_id] || []).push(s); });
  res.json(cats.map((c) => Object.assign({}, c, { subcategories: byCat[c.id] || [] })));
});
router.post('/categories', adminOnly, (req, res) => {
  const { name, kind, default_priority } = req.body || {};
  if (!(name || '').trim()) return res.status(400).json({ error: 'اسم التصنيف مطلوب' });
  const pr = PRIORITIES.includes(default_priority) ? default_priority : 'med';
  try {
    const info = db.prepare('INSERT INTO categories (name, kind, default_priority) VALUES (?,?,?)')
      .run(name.trim(), kind === 'service' ? 'service' : 'report', pr);
    logAction(req.user, 'create', 'category', info.lastInsertRowid, `إضافة تصنيف رئيسي: ${name.trim()}`);
    res.json({ ok: true, id: info.lastInsertRowid });
  } catch (e) {
    res.status(400).json({ error: 'التصنيف موجود مسبقاً' });
  }
});
/* تعديل التصنيف: الاسم و/أو الأولوية الافتراضية */
router.put('/categories/:id', adminOnly, (req, res) => {
  const cat = db.prepare('SELECT * FROM categories WHERE id = ?').get(req.params.id);
  if (!cat) return res.status(404).json({ error: 'التصنيف غير موجود' });
  const { name, default_priority } = req.body || {};
  const newName = (name || '').trim() || cat.name;
  const newPr = PRIORITIES.includes(default_priority) ? default_priority : cat.default_priority;
  try {
    db.prepare('UPDATE categories SET name=?, default_priority=? WHERE id=?').run(newName, newPr, cat.id);
    logAction(req.user, 'update', 'category', cat.id, `تعديل التصنيف «${cat.name}» — الأولوية: ${newPr}`);
    res.json({ ok: true });
  } catch (e) {
    res.status(400).json({ error: 'اسم التصنيف مستخدم مسبقاً' });
  }
});
router.delete('/categories/:id', adminOnly, (req, res) => {
  const cat = db.prepare('SELECT name FROM categories WHERE id = ?').get(req.params.id);
  db.prepare('DELETE FROM categories WHERE id = ?').run(req.params.id);
  logAction(req.user, 'delete', 'category', Number(req.params.id), `حذف التصنيف: ${cat ? cat.name : req.params.id}`);
  res.json({ ok: true });
});
router.post('/subcategories', adminOnly, (req, res) => {
  const { category_id, name } = req.body || {};
  if (!category_id || !(name || '').trim()) return res.status(400).json({ error: 'التصنيف والاسم مطلوبان' });
  const info = db.prepare('INSERT INTO subcategories (category_id, name) VALUES (?,?)').run(category_id, name.trim());
  logAction(req.user, 'create', 'subcategory', info.lastInsertRowid, `إضافة تصنيف فرعي: ${name.trim()}`);
  res.json({ ok: true, id: info.lastInsertRowid });
});
router.delete('/subcategories/:id', adminOnly, (req, res) => {
  const sub = db.prepare('SELECT name FROM subcategories WHERE id = ?').get(req.params.id);
  db.prepare('DELETE FROM subcategories WHERE id = ?').run(req.params.id);
  logAction(req.user, 'delete', 'subcategory', Number(req.params.id), `حذف تصنيف فرعي: ${sub ? sub.name : req.params.id}`);
  res.json({ ok: true });
});

/* ===================== الوكالات والإدارات ===================== */
router.get('/agencies', requireAuth, (_req, res) => {
  const agencies = db.prepare('SELECT * FROM agencies ORDER BY name').all();
  const depts = db.prepare('SELECT * FROM departments ORDER BY name').all();
  const byAg = {};
  depts.forEach((d) => { (byAg[d.agency_id] = byAg[d.agency_id] || []).push(d); });
  res.json(agencies.map((a) => Object.assign({}, a, { departments: byAg[a.id] || [] })));
});
router.post('/agencies', adminOnly, (req, res) => {
  const name = (req.body.name || '').trim();
  if (!name) return res.status(400).json({ error: 'اسم الوكالة مطلوب' });
  try {
    const info = db.prepare('INSERT INTO agencies (name) VALUES (?)').run(name);
    res.json({ ok: true, id: info.lastInsertRowid });
  } catch (e) {
    res.status(400).json({ error: 'الوكالة موجودة مسبقاً' });
  }
});
router.delete('/agencies/:id', adminOnly, (req, res) => {
  db.prepare('DELETE FROM agencies WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});
router.post('/departments', adminOnly, (req, res) => {
  const { agency_id, name } = req.body || {};
  if (!agency_id || !(name || '').trim()) return res.status(400).json({ error: 'الوكالة والاسم مطلوبان' });
  const info = db.prepare('INSERT INTO departments (agency_id, name) VALUES (?,?)').run(agency_id, name.trim());
  res.json({ ok: true, id: info.lastInsertRowid });
});
router.delete('/departments/:id', adminOnly, (req, res) => {
  db.prepare('DELETE FROM departments WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});

/* ===================== المقاولون ===================== */
router.get('/contractors', requireAuth, (_req, res) => {
  res.json(db.prepare('SELECT * FROM contractors ORDER BY name').all());
});
router.post('/contractors', adminOnly, (req, res) => {
  const name = (req.body.name || '').trim();
  if (!name) return res.status(400).json({ error: 'اسم المقاول مطلوب' });
  try {
    const info = db.prepare('INSERT INTO contractors (name) VALUES (?)').run(name);
    res.json({ ok: true, id: info.lastInsertRowid });
  } catch (e) {
    res.status(400).json({ error: 'المقاول موجود مسبقاً' });
  }
});
router.delete('/contractors/:id', adminOnly, (req, res) => {
  db.prepare('DELETE FROM contractors WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});

module.exports = router;
