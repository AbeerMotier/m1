/* ============================================================
   qr.js — توليد رموز QR (Data URL + Buffer)
   ============================================================ */
'use strict';

const QRCode = require('qrcode');

const OPTS = {
  errorCorrectionLevel: 'M',
  margin: 1,
  width: 320,
  color: { dark: '#024524', light: '#FFFFFF' },
};

/* يبني رابط رفع بلاغ لمبنى عبر رمز الـ QR */
function buildingReportUrl(qrToken) {
  const base = process.env.APP_URL || 'http://localhost:3000';
  return `${base}/create-report.html?qr=${encodeURIComponent(qrToken)}`;
}

async function toDataUrl(text) {
  return QRCode.toDataURL(text, OPTS);
}

async function toBuffer(text) {
  return QRCode.toBuffer(text, OPTS);
}

module.exports = { toDataUrl, toBuffer, buildingReportUrl, OPTS };
