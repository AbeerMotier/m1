/* ============================================================
   routes/stats.js — إحصاءات لوحات التحكم (مفلترة حسب الدور)
   ============================================================ */
'use strict';

const express = require('express');
const db = require('../db');
const { requireAuth } = require('../lib/middleware');

const router = express.Router();

function scopeCond(user) {
  switch (user.role) {
    case 'admin': return { c: '1=1', p: [] };
    case 'pm': return { c: 'pm_id = ?', p: [user.id] };
    case 'observer': return { c: 'observer_id = ?', p: [user.id] };
    case 'tech': return { c: 'tech_id = ?', p: [user.id] };
    case 'procure': return { c: "materials_status IN ('purchasing','purchased')", p: [] };
    default: return { c: '0=1', p: [] };
  }
}

router.get('/dashboard', requireAuth, (req, res) => {
  const u = req.user;
  const s = scopeCond(u);
  const count = (extra = '', params = []) =>
    db.prepare(`SELECT COUNT(*) AS c FROM reports WHERE ${s.c}${extra ? ' AND ' + extra : ''}`).get(...s.p, ...params).c;

  const by_status = {};
  ['new', 'received', 'progress', 'pending', 'done', 'closed', 'rejected'].forEach((st) => {
    by_status[st] = count('status = ?', [st]);
  });
  const by_priority = {};
  ['urgent', 'high', 'med', 'low'].forEach((pr) => { by_priority[pr] = count('priority = ?', [pr]); });

  const payload = {
    role: u.role,
    total: count(),
    by_status,
    by_priority,
    materials: {
      requested: count("materials_status = 'requested'"),
      approved: count("materials_status = 'approved'"),
      purchasing: count("materials_status = 'purchasing'"),
      purchased: count("materials_status = 'purchased'"),
    },
  };

  // مساعدات خاصة بكل دور
  payload.needs_pm = count("pm_id IS NULL AND status IN ('new','received')");
  payload.needs_observer = count('observer_id IS NULL AND pm_id IS NOT NULL');
  payload.needs_tech = count('tech_id IS NULL AND observer_id IS NOT NULL');

  // البلاغات بانتظار اعتماد المستخدم الحالي
  if (u.role === 'observer') payload.awaiting_my_approval = count("status='pending' AND approval_stage=1");
  else if (u.role === 'pm') payload.awaiting_my_approval = count("status='pending' AND approval_stage=2");
  else if (u.role === 'admin') payload.awaiting_my_approval = count("status='pending' AND approval_stage=3");

  res.json(payload);
});

module.exports = router;
