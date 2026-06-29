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

app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());
app.use(loadUser);

/* ---------- مسارات الـ API ---------- */
app.use('/api/auth', require('./src/routes/auth'));
app.use('/api/users', require('./src/routes/users'));
app.use('/api/catalog', require('./src/routes/catalog'));
app.use('/api/reports', require('./src/routes/reports'));
app.use('/api/notifications', require('./src/routes/notifications'));
app.use('/api/stats', require('./src/routes/stats'));
app.use('/api/qr', require('./src/routes/qr'));
app.use('/api/public', require('./src/routes/public'));
app.use('/api/preventive', require('./src/routes/preventive'));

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
   تذكير الصيانة الوقائية: إشعار المشرفين بالزيارات المتأخرة
   (خلية «مجدولة» مرّت فترتها ولم تُنفَّذ) — مرة واحدة لكل خلية
   ============================================================ */
function runPreventiveReminders() {
  try {
    const now = new Date();
    const curPeriod = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const due = db.prepare(
      `SELECT c.id, c.period, a.asset_name, a.location
       FROM pm_cells c JOIN pm_assets a ON a.id = c.asset_id
       WHERE c.status = 'scheduled' AND c.notified = 0 AND c.period < ?`
    ).all(curPeriod);
    for (const row of due) {
      notifyRole('admin', {
        title: 'صيانة وقائية متأخرة',
        body: `${row.asset_name}${row.location ? ' — ' + row.location : ''} · الفترة ${row.period}`,
        link: 'preventive.html', icon: 'bell', tone: 'pending', email: false,
      });
      db.prepare('UPDATE pm_cells SET notified = 1 WHERE id = ?').run(row.id);
    }
    if (due.length) console.log(`[preventive] أُشعِر بـ ${due.length} زيارة متأخرة.`);
  } catch (e) {
    console.error('[preventive] خطأ:', e.message);
  }
}

app.listen(PORT, () => {
  console.log(`\n  بوابة الصيانة والنظافة تعمل على:  http://localhost:${PORT}\n`);
  runAutoClose();
  runPreventiveReminders();
  setInterval(runAutoClose, 15 * 60 * 1000); // كل ١٥ دقيقة
  setInterval(runPreventiveReminders, 60 * 60 * 1000); // كل ساعة
});

module.exports = app;
