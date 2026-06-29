/* ============================================================
   server.js — نقطة تشغيل بوابة الصيانة والنظافة
   ============================================================ */
'use strict';

require('dotenv').config();

const path = require('path');
const express = require('express');
const cookieParser = require('cookie-parser');

const db = require('./src/db');
const { loadUser } = require('./src/lib/middleware');
const { addHistory, notifyUser } = require('./src/lib/notify');

const app = express();
const PORT = Number(process.env.PORT || 3000);

/* ضروري خلف بروكسي مثل Railway/Render/Heroku حتى تعمل الكوكي الآمنة (HTTPS) بشكل صحيح */
app.set('trust proxy', 1);

app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());
app.use(loadUser);

/* ---------- مسارات الـ API ---------- */
app.use('/api/auth', require('./src/routes/auth'));
app.use('/api/users', require('./src/routes/users'));
app.use('/api/admin', require('./src/routes/admin'));
app.use('/api/catalog', require('./src/routes/catalog'));
app.use('/api/reports', require('./src/routes/reports'));
app.use('/api/notifications', require('./src/routes/notifications'));
app.use('/api/stats', require('./src/routes/stats'));
app.use('/api/qr', require('./src/routes/qr'));
app.use('/api/public', require('./src/routes/public'));

/* ملفات الرفع */
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

/* الواجهة الثابتة */
app.use(express.static(path.join(__dirname, 'public')));

/* الصفحة الافتراضية → تسجيل الدخول */
app.get('/', (_req, res) => res.redirect('/login.html'));

/* معالج أخطاء عام */
app.use((err, _req, res, _next) => {
  if (err && err.code === 'LIMIT_FILE_SIZE') {
    return res.status(400).json({ error: 'حجم الملف يتجاوز الحد المسموح (١٠ ميجابايت)' });
  }
  console.error('[error]', err);
  res.status(500).json({ error: 'حدث خطأ غير متوقع' });
});

/* ============================================================
   مهمة الإغلاق النهائي التلقائي للبلاغات غير المُقيَّمة بعد المهلة
   ============================================================ */
function runAutoClose() {
  try {
    const due = db.prepare(
      `SELECT e.id AS eval_id, e.report_id, r.title, r.pm_id
       FROM evaluations e JOIN reports r ON r.id = e.report_id
       WHERE e.submitted_at IS NULL
         AND r.status = 'done'
         AND datetime(e.expires_at) <= datetime('now')`
    ).all();
    for (const row of due) {
      db.prepare("UPDATE reports SET status='closed', closed_at=datetime('now'), updated_at=datetime('now') WHERE id=?").run(row.report_id);
      addHistory(row.report_id, {
        event: 'auto_closed', title: 'إغلاق نهائي تلقائي',
        note: 'لم يُقيّم المبلّغ خلال المهلة المحددة — أُغلق البلاغ نهائياً تلقائياً.',
        tone: 'green', icon: 'clock',
      });
      if (row.pm_id) notifyUser(row.pm_id, { title: 'إغلاق نهائي تلقائي', body: `البلاغ رقم ${row.report_id} — ${row.title}`, link: `report-details.html?id=${row.report_id}`, icon: 'clock', tone: 'closed', reportId: row.report_id, email: false });
    }
    if (due.length) console.log(`[auto-close] أُغلق ${due.length} بلاغاً تلقائياً.`);
  } catch (e) {
    console.error('[auto-close] خطأ:', e.message);
  }
}

/* ============================================================
   تعبئة تلقائية للبيانات عند أول تشغيل إذا كانت قاعدة البيانات فارغة
   (مهم على الاستضافات المؤقتة مثل Railway حيث لا تُرفع قاعدة البيانات مع الكود)
   ============================================================ */
function ensureSeeded() {
  try {
    const { c } = db.prepare('SELECT COUNT(*) AS c FROM users').get();
    if (c === 0) {
      console.log('[seed] قاعدة البيانات فارغة — يتم الآن تعبئة البيانات الافتراضية تلقائياً…');
      require('./src/seed')();
    } else {
      console.log(`[seed] قاعدة البيانات جاهزة (${c} مستخدماً).`);
    }
  } catch (e) {
    console.error('[seed] تعذّرت التعبئة التلقائية:', e.message);
  }
}

ensureSeeded();

app.listen(PORT, () => {
  console.log(`\n  بوابة الصيانة والنظافة تعمل على المنفذ:  ${PORT}\n`);
  runAutoClose();
  setInterval(runAutoClose, 15 * 60 * 1000); // كل ١٥ دقيقة
});

module.exports = app;
