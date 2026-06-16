/* ============================================================
   routes/qr.js — رموز QR للمباني (عرض وتحميل)
   ============================================================ */
'use strict';

const express = require('express');
const db = require('../db');
const { requireAuth } = require('../lib/middleware');
const { toDataUrl, toBuffer, buildingReportUrl } = require('../lib/qr');

const router = express.Router();

/* قائمة المباني مع روابط ورموز QR (Data URL) */
router.get('/buildings', requireAuth, async (_req, res) => {
  const rows = db.prepare(
    `SELECT bu.id, bu.name AS building, bu.qr_token, br.name AS branch, c.name AS city
     FROM buildings bu JOIN branches br ON br.id=bu.branch_id JOIN cities c ON c.id=br.city_id
     ORDER BY c.name, br.name, bu.name`
  ).all();
  const out = [];
  for (const b of rows) {
    const url = buildingReportUrl(b.qr_token);
    out.push({ id: b.id, building: b.building, branch: b.branch, city: b.city, url, dataUrl: await toDataUrl(url) });
  }
  res.json(out);
});

/* صورة PNG لرمز مبنى محدد (للتحميل/الطباعة) */
router.get('/buildings/:token.png', async (req, res) => {
  const b = db.prepare('SELECT qr_token FROM buildings WHERE qr_token = ?').get(req.params.token);
  if (!b) return res.status(404).send('غير موجود');
  const buf = await toBuffer(buildingReportUrl(b.qr_token));
  res.setHeader('Content-Type', 'image/png');
  res.setHeader('Content-Disposition', `inline; filename="qr-${req.params.token}.png"`);
  res.send(buf);
});

module.exports = router;
