/* ============================================================
   routes/stats.js — إحصاءات لوحات التحكم (مفلترة حسب الدور)
   ============================================================ */
'use strict';

const express = require('express');
const db = require('../db');
const wf = require('../lib/workflow');
const { requireAuth } = require('../lib/middleware');

const router = express.Router();

function scopeCond(user) {
  switch (user.role) {
    case 'admin': return { c: '1=1', p: [] };
    case 'pm': return { c: 'pm_id = ?', p: [user.id] };
    case 'observer': return { c: 'observer_id = ?', p: [user.id] };
    case 'engineer': return { c: 'engineer_id = ?', p: [user.id] };
    case 'tech': return { c: 'tech_id = ?', p: [user.id] };
    case 'procure': return { c: "materials_status IN ('purchasing','purchased')", p: [] };
    default: return { c: '0=1', p: [] };
  }
}

router.get('/dashboard', requireAuth, (req, res) => {
  const u = req.user;
  const s = scopeCond(u);
  // استبعاد البلاغات المحذوفة (حذف ناعم) من جميع الإحصاءات
  s.c = `(${s.c}) AND is_deleted = 0`;
  const count = (extra = '', params = []) =>
    db.prepare(`SELECT COUNT(*) AS c FROM reports WHERE ${s.c}${extra ? ' AND ' + extra : ''}`).get(...s.p, ...params).c;

  const by_status = {};
  ['new', 'received', 'progress', 'pending', 'done', 'closed', 'rejected', 'price_pending', 'exec_pending', 'price_rejected'].forEach((st) => {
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

  // البلاغات بانتظار اعتماد المستخدم الحالي — تُحسب حسب سلسلة كل نوع (تختلف مراحل المواد عن الانتهاء)
  payload.needs_engineer = count('engineer_id IS NULL AND observer_id IS NOT NULL');
  if (['engineer', 'observer', 'pm', 'admin'].includes(u.role)) {
    const pend = db.prepare(`SELECT approval_kind, approval_stage FROM reports WHERE ${s.c} AND status='pending'`).all(...s.p);
    payload.awaiting_my_approval = pend.filter((p) => wf.stageRole(p.approval_kind, p.approval_stage) === u.role).length;
  }

  res.json(payload);
});

module.exports = router;
