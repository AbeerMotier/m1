/* ============================================================
   workflow.js — محرّك سير العمل: الحالات، سلسلة الاعتماد،
   تسلسل أرقام الطلبات، وتجهيز بيانات البلاغ للعرض.
   ============================================================ */
'use strict';

const db = require('../db');

/* ---------- التسميات ---------- */
const STATUS_LABEL = {
  new: 'جديد', received: 'تم الاستلام', progress: 'قيد التنفيذ',
  pending: 'بانتظار الاعتماد', done: 'منتهي', closed: 'مغلق', rejected: 'مرفوض',
};
const STATUS_BADGE = {
  new: 'b-new', received: 'b-received', progress: 'b-progress',
  pending: 'b-pending', done: 'b-done', closed: 'b-closed', rejected: 'b-rejected',
};
const PRIORITY_LABEL = { urgent: 'عاجلة', high: 'عالية', med: 'متوسطة', low: 'منخفضة' };
const TYPE_LABEL = { report: 'بلاغ', service: 'أمر عمل خدمة', sup: 'رصد من مشرف', obs: 'رصد من مراقب' };
const TYPE_BADGE = { report: 'tb-report', service: 'tb-service', sup: 'tb-sup', obs: 'tb-obs' };
const MAT_LABEL = {
  none: 'لا يوجد', requested: 'بانتظار الاعتماد', approved: 'تم اعتماد المواد',
  rejected: 'مرفوضة', purchasing: 'بانتظار الشراء', purchased: 'تم شراء المواد',
};

/* ---------- سلسلة الاعتماد الصاعدة ---------- */
const STAGE_ROLE = { 1: 'observer', 2: 'pm', 3: 'admin' };
const ROLE_STAGE = { observer: 1, pm: 2, admin: 3 };
const STAGE_LABEL = { 1: 'المراقب', 2: 'مدير المشروع', 3: 'المشرف' };

function currentApproverRole(report) {
  if (report.status !== 'pending' || !report.approval_stage) return null;
  return STAGE_ROLE[report.approval_stage] || null;
}

/* هل يستطيع هذا المستخدم اعتماد البلاغ في مرحلته الحالية؟ */
function canApprove(report, user) {
  const role = currentApproverRole(report);
  if (!role) return false;
  if (user.role !== role) return false;
  // المراقب/المدير المعيَّن تحديداً، أو المشرف بشكل عام
  if (role === 'observer') return report.observer_id === user.id;
  if (role === 'pm') return report.pm_id === user.id;
  return true; // admin
}

/* ---------- تسلسل رقم الطلب لكل نوع ---------- */
function nextTypeSeq(type) {
  const row = db.prepare('SELECT MAX(type_seq) AS m FROM reports WHERE type = ?').get(type);
  return (row && row.m ? row.m : 0) + 1;
}

/* ---------- تجهيز بيانات البلاغ للعرض (مع الأسماء والتسميات) ---------- */
function serialize(report) {
  if (!report) return null;
  const userName = (id) => {
    if (!id) return null;
    const u = db.prepare('SELECT name FROM users WHERE id = ?').get(id);
    return u ? u.name : null;
  };
  const out = Object.assign({}, report);
  out.pm_name = userName(report.pm_id);
  out.observer_name = userName(report.observer_id);
  out.tech_name = userName(report.tech_id);
  out.status_label = STATUS_LABEL[report.status] || report.status;
  out.status_badge = STATUS_BADGE[report.status] || 'b-new';
  out.priority_label = PRIORITY_LABEL[report.priority] || report.priority;
  out.type_label = TYPE_LABEL[report.type] || report.type;
  out.type_badge = TYPE_BADGE[report.type] || 'tb-report';
  out.materials_label = MAT_LABEL[report.materials_status] || '';
  out.current_approver = currentApproverRole(report);
  out.current_approver_label = out.approval_stage ? STAGE_LABEL[out.approval_stage] : null;
  return out;
}

function getReport(id) {
  return db.prepare('SELECT * FROM reports WHERE id = ?').get(id);
}
function getReportFull(id) {
  return serialize(getReport(id));
}

function touch(id) {
  db.prepare("UPDATE reports SET updated_at = datetime('now') WHERE id = ?").run(id);
}

module.exports = {
  STATUS_LABEL, STATUS_BADGE, PRIORITY_LABEL, TYPE_LABEL, TYPE_BADGE, MAT_LABEL,
  STAGE_ROLE, ROLE_STAGE, STAGE_LABEL,
  currentApproverRole, canApprove, nextTypeSeq,
  serialize, getReport, getReportFull, touch,
};
