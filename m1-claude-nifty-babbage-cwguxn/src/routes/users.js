/* ============================================================
   routes/users.js — إدارة المستخدمين (للمشرف) + قوائم الأدوار
   ============================================================ */
'use strict';

const express = require('express');
const db = require('../db');
const { hashPassword } = require('../lib/auth');
const { requireAuth, requireRole } = require('../lib/middleware');

const router = express.Router();
const adminOnly = requireRole('admin');

const ROLE_LABEL = {
  admin: 'المشرف', pm: 'مدير المشروع', observer: 'المراقب',
  engineer: 'مهندس', tech: 'الفني', procure: 'مندوب المشتريات',
};

function publicUser(u) {
  return {
    id: u.id, username: u.username, name: u.name, email: u.email,
    role: u.role, role_label: ROLE_LABEL[u.role] || u.role,
    title: u.title, phone: u.phone, specialty: u.specialty,
    active: u.active, created_at: u.created_at,
  };
}

/* قائمة المستخدمين حسب الدور — يستخدمها مديرو العمل لاختيار المعيَّنين */
router.get('/by-role/:role', requireAuth, (req, res) => {
  const rows = db.prepare('SELECT * FROM users WHERE role = ? AND active = 1 ORDER BY name').all(req.params.role);
  res.json(rows.map(publicUser));
});

/* كل المستخدمين — للمشرف */
router.get('/', adminOnly, (req, res) => {
  const { role, q } = req.query;
  let sql = 'SELECT * FROM users';
  const conds = [], params = [];
  if (role && role !== 'all') { conds.push('role = ?'); params.push(role); }
  if (q) { conds.push('(name LIKE ? OR username LIKE ? OR email LIKE ?)'); params.push(`%${q}%`, `%${q}%`, `%${q}%`); }
  if (conds.length) sql += ' WHERE ' + conds.join(' AND ');
  sql += ' ORDER BY created_at DESC';
  res.json(db.prepare(sql).all(...params).map(publicUser));
});

router.get('/:id', adminOnly, (req, res) => {
  const u = db.prepare('SELECT * FROM users WHERE id = ?').get(req.params.id);
  if (!u) return res.status(404).json({ error: 'المستخدم غير موجود' });
  res.json(publicUser(u));
});

router.post('/', adminOnly, (req, res) => {
  const { username, password, name, email, role, title, phone, specialty } = req.body || {};
  if (!username || !password || !name || !email || !role) {
    return res.status(400).json({ error: 'الحقول الأساسية مطلوبة (المستخدم، الرمز، الاسم، البريد، الدور)' });
  }
  if (!ROLE_LABEL[role]) return res.status(400).json({ error: 'دور غير صالح' });
  try {
    const info = db.prepare(
      `INSERT INTO users (username, password_hash, name, email, role, title, phone, specialty)
       VALUES (?,?,?,?,?,?,?,?)`
    ).run(username.trim(), hashPassword(password), name.trim(), email.trim(), role,
      title || ROLE_LABEL[role], phone || null, specialty || null);
    res.json({ ok: true, id: info.lastInsertRowid });
  } catch (e) {
    res.status(400).json({ error: 'اسم المستخدم مستخدم مسبقاً' });
  }
});

router.put('/:id', adminOnly, (req, res) => {
  const u = db.prepare('SELECT * FROM users WHERE id = ?').get(req.params.id);
  if (!u) return res.status(404).json({ error: 'المستخدم غير موجود' });
  const { name, email, role, title, phone, specialty, active, password } = req.body || {};
  db.prepare(
    `UPDATE users SET name=?, email=?, role=?, title=?, phone=?, specialty=?, active=? WHERE id=?`
  ).run(
    name ?? u.name, email ?? u.email, role ?? u.role, title ?? u.title,
    phone ?? u.phone, specialty ?? u.specialty,
    active === undefined ? u.active : (active ? 1 : 0), u.id
  );
  if (password) db.prepare('UPDATE users SET password_hash=? WHERE id=?').run(hashPassword(password), u.id);
  res.json({ ok: true });
});

router.delete('/:id', adminOnly, (req, res) => {
  if (Number(req.params.id) === req.user.id) return res.status(400).json({ error: 'لا يمكنك حذف حسابك' });
  db.prepare('DELETE FROM users WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});

module.exports = router;
