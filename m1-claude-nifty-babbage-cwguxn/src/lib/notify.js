/* ============================================================
   notify.js — السجل التاريخي + الإشعارات الداخلية + البريد
   ============================================================ */
'use strict';

const db = require('../db');
const wf = require('./workflow');
const { sendMail, detailsTable, actionButton } = require('./mailer');

/* تنسيق تاريخ مختصر للبريد */
function fmtDate(iso) {
  if (!iso) return '';
  const d = new Date(String(iso).includes('T') ? iso : String(iso).replace(' ', 'T') + 'Z');
  if (isNaN(d)) return String(iso);
  const p = (n) => String(n).padStart(2, '0');
  return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

/* صفوف تفاصيل البلاغ بالتسميات العربية (نفس ترتيب الرسالة الرسمية) */
function reportRows(r) {
  if (!r) return [];
  const cat = [r.category, r.subcategory].filter(Boolean).join(' · ');
  return [
    ['رقم البلاغ', '#' + r.id],
    ['نوع الطلب', wf.TYPE_LABEL[r.type] || r.type],
    ['اسم المبلّغ', r.reporter_name],
    ['المدينة', r.city],
    ['الفرع', r.branch],
    ['المبنى', r.building],
    ['الدور', r.floor],
    ['الإدارة', r.department || r.agency],
    ['التصنيف', cat],
    ['الأولوية', wf.PRIORITY_LABEL[r.priority] || r.priority],
    ['الحالة', wf.STATUS_LABEL[r.status] || r.status],
    ['التاريخ', fmtDate(r.created_at)],
  ];
}

/* يبني جدول تفاصيل بلاغ من معرّفه */
function reportTable(reportId) {
  if (!reportId) return '';
  const r = db.prepare('SELECT * FROM reports WHERE id = ?').get(reportId);
  return r ? detailsTable(reportRows(r)) : '';
}

/* ---------- السجل التاريخي للبلاغ ---------- */
function addHistory(reportId, { event, title, note = null, tone = 'green', icon = 'clock', actor = null }) {
  db.prepare(
    `INSERT INTO history (report_id, event, title, note, tone, icon, actor_id, actor_name)
     VALUES (?,?,?,?,?,?,?,?)`
  ).run(
    reportId,
    event,
    title,
    note,
    tone,
    icon,
    actor ? actor.id : null,
    actor ? actor.name : null
  );
}

/* ---------- إنشاء إشعار داخلي لمستخدم + إرسال بريد ---------- */
const insertNotif = db.prepare(
  `INSERT INTO notifications (user_id, title, body, link, icon, tone, report_id)
   VALUES (@user_id,@title,@body,@link,@icon,@tone,@report_id)`
);

function notifyUser(userId, { title, body = null, link = null, icon = 'bell', tone = 'new', reportId = null, email = true }) {
  insertNotif.run({ user_id: userId, title, body, link, icon, tone, report_id: reportId });
  if (email) {
    const u = db.prepare('SELECT email, name FROM users WHERE id = ?').get(userId);
    if (u && u.email) {
      const fullLink = link ? `${process.env.APP_URL || ''}/${link}` : null;
      const greeting = u.name ? `<p style="margin:0 0 10px">مرحباً ${u.name}،</p>` : '';
      const table = reportTable(reportId); // جدول تفاصيل البلاغ تلقائياً عند توفّر المعرّف
      sendMail({
        to: u.email,
        subject: title,
        title,
        html: `${greeting}${body ? `<p style="margin:0 0 6px">${body}</p>` : ''}${table}${actionButton('فتح في النظام', fullLink)}`,
        text: `${title}\n${body || ''}\n${fullLink || ''}`,
      });
    }
  }
}

function notifyUsers(userIds, payload) {
  const seen = new Set();
  for (const id of userIds) {
    if (id && !seen.has(id)) {
      seen.add(id);
      notifyUser(id, payload);
    }
  }
}

/* يُشعِر جميع المستخدمين النشطين في دور معيّن */
function notifyRole(role, payload) {
  const rows = db.prepare('SELECT id FROM users WHERE role = ? AND active = 1').all(role);
  notifyUsers(rows.map((r) => r.id), payload);
}

/* يُرسل بريداً خارجياً للمبلّغ (لا يملك حساباً) */
async function emailReporter(email, payload) {
  return sendMail({ to: email, ...payload });
}

module.exports = { addHistory, notifyUser, notifyUsers, notifyRole, emailReporter, reportRows, reportTable, fmtDate };
