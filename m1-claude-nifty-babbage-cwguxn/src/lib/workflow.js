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
  price_pending: 'بانتظار اعتماد الأسعار', exec_pending: 'بانتظار اعتماد التنفيذ',
  price_rejected: 'تم الرفض',
};
const STATUS_BADGE = {
  new: 'b-new', received: 'b-received', progress: 'b-progress',
  pending: 'b-pending', done: 'b-done', closed: 'b-closed', rejected: 'b-rejected',
  price_pending: 'b-pending', exec_pending: 'b-pending', price_rejected: 'b-rejected',
};
const PRIORITY_LABEL = { urgent: 'عاجلة', high: 'عالية', med: 'متوسطة', low: 'منخفضة' };
const TYPE_LABEL = { report: 'تصحيحي - بلاغ', service: 'طلب خدمة', sup: 'تصحيحي - مشرف', obs: 'تصحيحي - مراقب', dev: 'رصد أعمال تطوير' };
const TYPE_BADGE = { report: 'tb-report', service: 'tb-service', sup: 'tb-sup', obs: 'tb-obs', dev: 'tb-dev' };
const MAT_LABEL = {
  none: 'لا يوجد', requested: 'بانتظار الاعتماد', approved: 'تم اعتماد المواد',
  rejected: 'مرفوضة', purchasing: 'بانتظار الشراء', purchased: 'تم شراء المواد',
};

/* ---------- سلاسل الاعتماد حسب النوع (من اليمين لليسار) ----------
   المواد   : المهندس (اعتماد القطع فنياً) → مدير المشروع (إدارياً) → المشرف (النهائي)
   الانتهاء : المهندس (اعتماد الإصلاح) → المراقب → مدير المشروع → المشرف           */
const APPROVAL_CHAINS = {
  materials: ['engineer', 'pm', 'admin'],
  completion: ['engineer', 'observer', 'pm', 'admin'],
};
const ROLE_AR = { engineer: 'المهندس', observer: 'المراقب', pm: 'مدير المشروع', admin: 'المشرف' };
// تسميات مختصرة لجهة الإرجاع (تُستخدم في الإشعارات الموجّهة فقط، لا في الحالة المعروضة)
const RETURN_ROLE_AR = { tech: 'الفني', engineer: 'المهندس', observer: 'المراقب', pm: 'المدير', admin: 'المشرف' };
const REJECT_KIND_LABEL = { materials: 'طلب مواد', completion: 'اعتماد الانتهاء' };
// مسميات موحّدة للحالات (بدون ذكر الجهة) — تُطبَّق في جميع الصفحات
const RETURN_KIND_LABEL = { materials: 'اعتماد المواد', completion: 'اعتماد الانتهاء' };

function chainFor(kind) { return APPROVAL_CHAINS[kind] || APPROVAL_CHAINS.completion; }
function stageRole(kind, stage) { return chainFor(kind)[stage - 1] || null; }
function chainLength(kind) { return chainFor(kind).length; }
function stageLabel(kind, stage) { return ROLE_AR[stageRole(kind, stage)] || ''; }

/* جهة الإرجاع عند الرفض = خطوة واحدة للخلف فقط.
   المرحلة 1 (المهندس) ترجع للفني (مُقدِّم الطلب)، وما فوقها ترجع للمعتمِد الأدنى. */
function returnTargetRole(kind, stage) { return stage <= 1 ? 'tech' : (stageRole(kind, stage - 1) || 'tech'); }
// مسمّى موحّد بدون ذكر الجهة: «تم إرجاع اعتماد المواد» / «تم إرجاع اعتماد الانتهاء»
function returnedStatusLabel(kind) { return `تم إرجاع ${RETURN_KIND_LABEL[kind] || ''}`; }

function currentApproverRole(report) {
  if (report.status !== 'pending' || !report.approval_stage) return null;
  return stageRole(report.approval_kind, report.approval_stage);
}

/* هل يستطيع هذا المستخدم اعتماد البلاغ في مرحلته الحالية؟ */
function canApprove(report, user) {
  const role = currentApproverRole(report);
  if (!role) return false;
  if (user.role !== role) return false;
  // المهندس/المراقب/المدير المعيَّن تحديداً، أو المشرف بشكل عام
  if (role === 'engineer') return report.engineer_id === user.id;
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
  out.engineer_name = userName(report.engineer_id);
  out.tech_name = userName(report.tech_id);
  out.status_label = STATUS_LABEL[report.status] || report.status;
  out.status_badge = STATUS_BADGE[report.status] || 'b-new';
  out.priority_label = PRIORITY_LABEL[report.priority] || report.priority;
  out.type_label = TYPE_LABEL[report.type] || report.type;
  out.type_badge = TYPE_BADGE[report.type] || 'tb-report';
  out.materials_label = MAT_LABEL[report.materials_status] || '';

  // مسمّى موحّد لحالة الانتظار حسب نوع الاعتماد (يُطبَّق في جميع الصفحات)
  if (report.status === 'pending' && report.approval_kind) {
    out.status_label = report.approval_kind === 'materials' ? 'بانتظار اعتماد المواد' : 'بانتظار اعتماد الانتهاء';
  }

  // ---- الحالات التي تحمل سبباً يُعرض عبر أيقونة 👁 (flagged) ----
  // flag_reason = النص المعروض في الـ Tooltip/Popup
  out.flagged = false;
  out.flag_reason = null;

  // (أ) الإرجاع: سبب الرفض موجود على البلاغ — خطوة واحدة للخلف
  out.reject_reason = report.reject_reason || null;
  out.reject_kind = report.reject_kind || null;
  out.return_to_role = null;
  if (report.reject_reason) {
    out.return_to_role = report.status === 'progress' ? 'tech' : currentApproverRole(report);
    out.is_rejected = true;
    out.flagged = true;
    out.flag_reason = report.reject_reason;
    out.status_label = returnedStatusLabel(report.reject_kind);
    out.status_badge = 'b-rejected';
  }

  // (ب) إعادة فتح البلاغ من المبلّغ ومراجعة المشرف
  out.reopen_state = report.reopen_state || null;
  if (report.reopen_state === 'requested') {
    out.is_reopen = true;
    out.flagged = true;
    out.flag_reason = report.reopen_reason || '';
    out.status_label = 'تم إعادة رفع البلاغ';
    out.status_badge = 'b-rejected';
  } else if (report.reopen_state === 'rejected') {
    // رفض المشرف لإعادة الفتح ⇐ يُغلق البلاغ نهائياً ويُعرض بحالة «مغلق» العادية
    out.is_reopen = true;
    out.status_label = STATUS_LABEL.closed;
    out.status_badge = STATUS_BADGE.closed;
  } else if (report.reopen_state === 'accepted' && report.status === 'received' && !report.pm_id) {
    // حالة انتقالية مباشرةً بعد قبول المشرف، قبل تعيين مدير المشروع
    out.status_label = 'تم إعادة فتح البلاغ';
    out.status_badge = 'b-received';
  }

  out.current_approver = currentApproverRole(report);
  out.current_approver_label = out.approval_stage ? stageLabel(report.approval_kind, out.approval_stage) : null;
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
  APPROVAL_CHAINS, ROLE_AR, RETURN_ROLE_AR, REJECT_KIND_LABEL, RETURN_KIND_LABEL,
  chainFor, stageRole, chainLength, stageLabel, returnTargetRole, returnedStatusLabel,
  currentApproverRole, canApprove, nextTypeSeq,
  serialize, getReport, getReportFull, touch,
};
