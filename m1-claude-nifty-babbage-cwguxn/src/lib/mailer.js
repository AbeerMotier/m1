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

/* قالب HTML موحّد للبريد بالعربية وRTL */
function wrapHtml(title, bodyHtml) {
  return `<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="UTF-8"></head>
  <body style="margin:0;background:#F8FAFC;font-family:Tajawal,Arial,sans-serif;color:#111827">
    <div style="max-width:560px;margin:24px auto;background:#fff;border:1px solid #E5E7EB;border-radius:16px;overflow:hidden">
      <div style="height:5px;background:linear-gradient(90deg,#006C35,#2E8B57,#C9A227)"></div>
      <div style="padding:26px 30px">
        <div style="display:flex;align-items:center;gap:10px;margin-bottom:18px">
          <div style="width:40px;height:40px;border-radius:11px;background:#006C35;color:#fff;display:inline-block;text-align:center;line-height:40px;font-weight:800">ص</div>
          <div style="font-weight:800;font-size:17px">بوابة الصيانة والنظافة</div>
        </div>
        <h2 style="font-size:19px;font-weight:800;margin:0 0 12px">${title}</h2>
        <div style="font-size:14.5px;line-height:1.9;color:#374151">${bodyHtml}</div>
      </div>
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

module.exports = { sendMail, wrapHtml };
