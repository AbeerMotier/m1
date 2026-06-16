/* ============================================================
   notify.js — السجل التاريخي + الإشعارات الداخلية + البريد
   ============================================================ */
'use strict';

const db = require('../db');
const { sendMail } = require('./mailer');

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
      sendMail({
        to: u.email,
        subject: title,
        title,
        html: `${body ? `<p>${body}</p>` : ''}${fullLink ? `<p style="margin-top:18px"><a href="${fullLink}" style="display:inline-block;background:#006C35;color:#fff;text-decoration:none;padding:11px 22px;border-radius:10px;font-weight:700">فتح في النظام</a></p>` : ''}`,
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

module.exports = { addHistory, notifyUser, notifyUsers, notifyRole, emailReporter };
