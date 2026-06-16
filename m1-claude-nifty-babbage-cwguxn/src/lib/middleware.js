/* ============================================================
   middleware.js — الحماية (JWT) والتحكم في الصلاحيات (RBAC)
   ============================================================ */
'use strict';

const db = require('../db');
const { verifyToken, COOKIE_NAME } = require('./auth');

/* يحمّل المستخدم الحالي من الكوكي (إن وُجد) دون إجبار */
function loadUser(req, _res, next) {
  const token = req.cookies && req.cookies[COOKIE_NAME];
  if (token) {
    const payload = verifyToken(token);
    if (payload) {
      const user = db
        .prepare('SELECT id, username, name, email, role, title, specialty, active FROM users WHERE id = ?')
        .get(payload.id);
      if (user && user.active) req.user = user;
    }
  }
  next();
}

/* يفرض تسجيل الدخول */
function requireAuth(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'يلزم تسجيل الدخول' });
  next();
}

/* يفرض دوراً واحداً أو أكثر */
function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) return res.status(401).json({ error: 'يلزم تسجيل الدخول' });
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({ error: 'لا تملك صلاحية لهذا الإجراء' });
    }
    next();
  };
}

module.exports = { loadUser, requireAuth, requireRole };
