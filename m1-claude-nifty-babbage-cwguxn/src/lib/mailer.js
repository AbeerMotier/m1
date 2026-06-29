/* ============================================================
   mailer.js — إرسال البريد الإلكتروني عبر Nodemailer
   يقرأ الإعدادات من ملف .env
   ============================================================ */
'use strict';

const nodemailer = require('nodemailer');

let transporter = null;

function getTransporter() {
  if (transporter) return transporter;
  transporter = nodemailer.createTransport({
    host: process.env.EMAIL_HOST,
    port: Number(process.env.EMAIL_PORT || 587),
    secure: String(process.env.EMAIL_SECURE).toLowerCase() === 'true',
    auth: {
      user: process.env.EMAIL_USER,
      pass: process.env.EMAIL_PASS,
    },
    // مهلات قصيرة حتى لا تعلّق المقابس إذا كان منفذ SMTP محجوباً
    connectionTimeout: 8000,
    greetingTimeout: 8000,
    socketTimeout: 10000,
  });
  return transporter;
}

/* تهريب الرموز الخاصة داخل قيم الجدول */
function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}

/* جدول تفاصيل موحّد (تسمية يمين مظلّلة + قيمة) — يتجاهل الصفوف الفارغة */
function detailsTable(rows) {
  const trs = (rows || [])
    .filter(([, v]) => v != null && String(v).trim() !== '')
    .map(([k, v]) => `<tr>
        <td style="background:#F3F4F6;font-weight:700;color:#111827;padding:11px 16px;border:1px solid #E5E7EB;width:38%;text-align:right;white-space:nowrap">${esc(k)}</td>
        <td style="padding:11px 16px;border:1px solid #E5E7EB;color:#374151;text-align:right">${esc(v)}</td>
      </tr>`).join('');
  if (!trs) return '';
  return `<table style="width:100%;border-collapse:collapse;margin:16px 0;font-size:14px">${trs}</table>`;
}

/* زر إجراء موحّد */
function actionButton(label, href) {
  if (!href) return '';
  return `<p style="margin:20px 0 4px"><a href="${esc(href)}" style="display:inline-block;background:#006C35;color:#fff;text-decoration:none;padding:11px 24px;border-radius:10px;font-weight:700;font-size:14px">${esc(label)}</a></p>`;
}

/* قالب HTML موحّد للبريد بالعربية وRTL — ترويسة خضراء + محتوى منظّم */
function wrapHtml(title, bodyHtml) {
  return `<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="UTF-8"></head>
  <body style="margin:0;background:#F1F4F8;font-family:Tajawal,Arial,sans-serif;color:#111827">
    <div style="max-width:600px;margin:24px auto;background:#fff;border:1px solid #E5E7EB;border-radius:14px;overflow:hidden;box-shadow:0 1px 3px rgba(0,0,0,.06)">
      <div style="background:#0B5C2E;padding:22px 30px">
        <div style="color:#ffffff;font-weight:800;font-size:20px;line-height:1.4">${title}</div>
      </div>
      <div style="padding:26px 30px;font-size:14.5px;line-height:1.9;color:#374151">${bodyHtml}</div>
      <div style="padding:16px 30px;background:#F8FAFC;border-top:1px solid #E5E7EB;font-size:12px;color:#6B7280">
        هذه رسالة آلية من بوابة الصيانة والنظافة — يُرجى عدم الرد عليها.
      </div>
    </div>
  </body></html>`;
}

/* يرسل بريداً. عند ضبط NOTIFY_OVERRIDE_EMAIL تُوجَّه كل الرسائل إليه (وضع التجربة). */
async function sendMail({ to, subject, title, html, text }) {
  const override = process.env.NOTIFY_OVERRIDE_EMAIL;
  const recipient = override && override.trim() ? override.trim() : to;
  if (!recipient) return { skipped: true, reason: 'no recipient' };

  const message = {
    from: process.env.EMAIL_FROM || process.env.EMAIL_USER,
    to: recipient,
    subject,
    text: text || subject,
    html: html ? wrapHtml(title || subject, html) : undefined,
  };

  try {
    const info = await getTransporter().sendMail(message);
    return { ok: true, id: info.messageId };
  } catch (err) {
    // لا نُسقط العملية إذا فشل البريد — نُسجّل الخطأ فقط
    console.error('[mailer] فشل إرسال البريد:', err.message);
    return { ok: false, error: err.message };
  }
}

module.exports = { sendMail, wrapHtml, detailsTable, actionButton, esc };
