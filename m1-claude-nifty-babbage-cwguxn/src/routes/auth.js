/* ============================================================
   routes/auth.js — تسجيل الدخول والخروج وبيانات المستخدم الحالي
   ============================================================ */
'use strict';

const express = require('express');
const db = require('../db');
const { verifyPassword, signToken, COOKIE_NAME, cookieOptions } = require('../lib/auth');
const { requireAuth } = require('../lib/middleware');

const router = express.Router();

/* خرائط القوائم الجانبية لكل دور (تُبنى في الواجهة) */
router.post('/login', (req, res) => {
  const { username, password } = req.body || {};
  if (!username || !password) {
    return res.status(400).json({ error: 'يرجى إدخال اسم المستخدم والرمز' });
  }
  const user = db.prepare('SELECT * FROM users WHERE username = ?').get(String(username).trim());
  if (!user || !user.active || !verifyPassword(password, user.password_hash)) {
    return res.status(401).json({ error: 'بيانات الدخول غير صحيحة' });
  }
  const token = signToken(user);
  res.cookie(COOKIE_NAME, token, cookieOptions());
  res.json({
    ok: true,
    user: { id: user.id, username: user.username, name: user.name, role: user.role, title: user.title },
  });
});

router.post('/logout', (req, res) => {
  res.clearCookie(COOKIE_NAME, { path: '/' });
  res.json({ ok: true });
});

router.get('/me', requireAuth, (req, res) => {
  const u = req.user;
  res.json({
    user: { id: u.id, username: u.username, name: u.name, role: u.role, title: u.title, email: u.email, specialty: u.specialty },
  });
});

module.exports = router;
