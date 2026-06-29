/* ============================================================
   db.js — اتصال قاعدة البيانات (better-sqlite3) + إنشاء المخطط
   ============================================================ */
'use strict';

const path = require('path');
const fs = require('fs');
const Database = require('better-sqlite3');

const DATA_DIR = path.join(__dirname, '..', 'data');
if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });

const DB_PATH = process.env.DB_PATH || path.join(DATA_DIR, 'maintenance.db');

const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

/* ---------- المخطط الكامل ---------- */
db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  username      TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  name          TEXT NOT NULL,
  email         TEXT NOT NULL,
  role          TEXT NOT NULL CHECK (role IN ('admin','pm','observer','tech','procure')),
  title         TEXT,
  phone         TEXT,
  specialty     TEXT,
  city_id       INTEGER REFERENCES cities(id) ON DELETE SET NULL,
  branch_id     INTEGER REFERENCES branches(id) ON DELETE SET NULL,
  active        INTEGER NOT NULL DEFAULT 1,
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS cities (
  id   INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE
);

CREATE TABLE IF NOT EXISTS branches (
  id      INTEGER PRIMARY KEY AUTOINCREMENT,
  city_id INTEGER NOT NULL REFERENCES cities(id) ON DELETE CASCADE,
  name    TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS buildings (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  branch_id INTEGER NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
  name      TEXT NOT NULL,
  qr_token  TEXT UNIQUE
);

CREATE TABLE IF NOT EXISTS categories (
  id   INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'report' CHECK (kind IN ('report','service')),
  UNIQUE (name, kind)
);

CREATE TABLE IF NOT EXISTS subcategories (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  category_id INTEGER NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
  name        TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS agencies (
  id   INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE
);

CREATE TABLE IF NOT EXISTS departments (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  agency_id INTEGER NOT NULL REFERENCES agencies(id) ON DELETE CASCADE,
  name      TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS contractors (
  id   INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE
);

CREATE TABLE IF NOT EXISTS reports (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,   -- رقم أمر العمل (متسلسل عام)
  type_seq        INTEGER NOT NULL DEFAULT 1,          -- رقم الطلب (تسلسل لكل نوع)
  type            TEXT NOT NULL CHECK (type IN ('report','service','sup','obs')),
  title           TEXT NOT NULL,
  description     TEXT,

  reporter_name   TEXT,
  reporter_email  TEXT,
  agency          TEXT,
  department      TEXT,

  city            TEXT,
  branch          TEXT,
  building        TEXT,
  floor           TEXT,

  category        TEXT,
  subcategory     TEXT,
  priority        TEXT NOT NULL DEFAULT 'med' CHECK (priority IN ('urgent','high','med','low')),

  status          TEXT NOT NULL DEFAULT 'new'
                    CHECK (status IN ('new','received','progress','pending','done','closed','rejected')),

  needs_materials INTEGER NOT NULL DEFAULT 0,
  materials_status TEXT NOT NULL DEFAULT 'none'
                    CHECK (materials_status IN ('none','requested','approved','rejected','purchasing','purchased')),

  approval_kind   TEXT CHECK (approval_kind IN ('materials','completion')),
  approval_stage  INTEGER NOT NULL DEFAULT 0,          -- 0=لا شيء 1=بانتظار المراقب 2=مدير المشروع 3=المشرف

  contractor      TEXT,
  pm_id           INTEGER REFERENCES users(id) ON DELETE SET NULL,
  observer_id     INTEGER REFERENCES users(id) ON DELETE SET NULL,
  tech_id         INTEGER REFERENCES users(id) ON DELETE SET NULL,

  purchase_amount TEXT,
  purchase_invoice TEXT,

  created_by      INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at      TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at      TEXT NOT NULL DEFAULT (datetime('now')),
  closed_at       TEXT,
  initial_closed_at TEXT
);

CREATE TABLE IF NOT EXISTS material_items (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  report_id INTEGER NOT NULL REFERENCES reports(id) ON DELETE CASCADE,
  name      TEXT NOT NULL,
  quantity  REAL NOT NULL DEFAULT 1,
  unit      TEXT NOT NULL DEFAULT 'قطعة',
  note      TEXT
);

CREATE TABLE IF NOT EXISTS approvals (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  report_id  INTEGER NOT NULL REFERENCES reports(id) ON DELETE CASCADE,
  kind       TEXT NOT NULL CHECK (kind IN ('materials','completion')),
  role       TEXT NOT NULL,            -- tech / observer / pm / admin
  user_id    INTEGER REFERENCES users(id) ON DELETE SET NULL,
  user_name  TEXT,
  decision   TEXT NOT NULL CHECK (decision IN ('submitted','approved','rejected')),
  note       TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- تواقيع اعتماد الانتهاء (أمر العمل): توقيع لكل دور (مهندس/مراقب/مدير/مشرف)
CREATE TABLE IF NOT EXISTS signatures (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  report_id  INTEGER NOT NULL REFERENCES reports(id) ON DELETE CASCADE,
  role       TEXT NOT NULL,            -- engineer / observer / pm / admin
  user_id    INTEGER REFERENCES users(id) ON DELETE SET NULL,
  user_name  TEXT,
  image      TEXT NOT NULL,            -- صورة التوقيع (data URL)
  signed_at  TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (report_id, role)
);

CREATE TABLE IF NOT EXISTS history (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  report_id  INTEGER NOT NULL REFERENCES reports(id) ON DELETE CASCADE,
  event      TEXT NOT NULL,            -- مفتاح الحدث
  title      TEXT NOT NULL,            -- عنوان الحدث (عربي)
  note       TEXT,
  tone       TEXT NOT NULL DEFAULT 'green',  -- لون العقدة في الخط الزمني
  icon       TEXT NOT NULL DEFAULT 'clock',
  actor_id   INTEGER REFERENCES users(id) ON DELETE SET NULL,
  actor_name TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS notifications (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title      TEXT NOT NULL,
  body       TEXT,
  link       TEXT,
  icon       TEXT NOT NULL DEFAULT 'bell',
  tone       TEXT NOT NULL DEFAULT 'new',
  is_read     INTEGER NOT NULL DEFAULT 0,
  report_id  INTEGER REFERENCES reports(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS evaluations (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  report_id    INTEGER NOT NULL REFERENCES reports(id) ON DELETE CASCADE,
  token        TEXT NOT NULL UNIQUE,
  rating       INTEGER,
  comment      TEXT,
  submitted_at TEXT,
  expires_at   TEXT NOT NULL,
  created_at   TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS reopen_requests (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  report_id   INTEGER NOT NULL REFERENCES reports(id) ON DELETE CASCADE,
  reason      TEXT NOT NULL,
  status      TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  reviewed_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  review_note TEXT,
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  reviewed_at TEXT
);

CREATE TABLE IF NOT EXISTS attachments (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  report_id     INTEGER NOT NULL REFERENCES reports(id) ON DELETE CASCADE,
  filename      TEXT NOT NULL,
  original_name TEXT NOT NULL,
  mime          TEXT,
  size          INTEGER,
  kind          TEXT NOT NULL DEFAULT 'attachment',  -- attachment / invoice
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

/* ---------- الصيانة الوقائية (جدول الزيارات القابل للتعديل) ---------- */
CREATE TABLE IF NOT EXISTS pm_periods (
  id     INTEGER PRIMARY KEY AUTOINCREMENT,
  period TEXT NOT NULL UNIQUE,           -- مفتاح الفترة (مثل '2025-04')
  label  TEXT NOT NULL,                  -- التسمية المعروضة
  idx    INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS pm_assets (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  idx         INTEGER NOT NULL DEFAULT 0,
  category    TEXT,                       -- النظام / التصنيف
  asset_name  TEXT NOT NULL,              -- اسم الأصل / المعدة
  location    TEXT,                       -- الموقع
  maint_type  TEXT,                       -- نوع الصيانة
  frequency   TEXT,                       -- التكرار (أسبوعي / شهري…)
  responsible TEXT,                       -- المسؤول
  contractor  TEXT,                       -- المقاول الباطن
  note        TEXT,                       -- ملاحظات
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS pm_cells (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  asset_id   INTEGER NOT NULL REFERENCES pm_assets(id) ON DELETE CASCADE,
  period     TEXT NOT NULL,
  status     TEXT NOT NULL DEFAULT 'scheduled'
               CHECK (status IN ('scheduled','done','not_done','deferred','na')),
  note       TEXT,
  report_id  INTEGER REFERENCES reports(id) ON DELETE SET NULL,
  notified   INTEGER NOT NULL DEFAULT 0,  -- لمنع تكرار إشعار التأخّر
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  UNIQUE (asset_id, period)
);

CREATE TABLE IF NOT EXISTS pm_audit (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  asset_id   INTEGER REFERENCES pm_assets(id) ON DELETE CASCADE,
  period     TEXT,
  field      TEXT NOT NULL,
  before_val TEXT,
  after_val  TEXT,
  actor_id   INTEGER REFERENCES users(id) ON DELETE SET NULL,
  actor_name TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_pm_cells_asset ON pm_cells(asset_id);
CREATE INDEX IF NOT EXISTS idx_pm_audit_asset ON pm_audit(asset_id);

CREATE INDEX IF NOT EXISTS idx_reports_status ON reports(status);
CREATE INDEX IF NOT EXISTS idx_reports_type ON reports(type);
CREATE INDEX IF NOT EXISTS idx_history_report ON history(report_id);
CREATE INDEX IF NOT EXISTS idx_notif_user ON notifications(user_id);
CREATE INDEX IF NOT EXISTS idx_material_report ON material_items(report_id);
`);

/* ---------- ترقيات تلقائية (migrations) ---------- */
(function migrate() {
  // (1) عمود engineer_id في reports (المهندس المعيَّن)
  const reportCols = db.prepare('PRAGMA table_info(reports)').all().map((c) => c.name);
  if (!reportCols.includes('engineer_id')) {
    db.exec("ALTER TABLE reports ADD COLUMN engineer_id INTEGER REFERENCES users(id) ON DELETE SET NULL");
  }
  // (1ب) عمود parts_received: تأكيد المهندس استلام القطع بعد الشراء
  if (!reportCols.includes('parts_received')) {
    db.exec("ALTER TABLE reports ADD COLUMN parts_received INTEGER NOT NULL DEFAULT 0");
  }
  // (1ج) بيانات تواصل المبلّغ: رقم الجوال ورقم التحويلة (اختياريان)
  if (!reportCols.includes('reporter_phone')) {
    db.exec("ALTER TABLE reports ADD COLUMN reporter_phone TEXT");
  }
  if (!reportCols.includes('reporter_ext')) {
    db.exec("ALTER TABLE reports ADD COLUMN reporter_ext TEXT");
  }
  // (1و) سبب الرفض ونوعه (مواد/انتهاء) — يُحفظ على البلاغ نفسه ليُعرض في
  //       التفاصيل ولوحات التحكم. عمودان بسيطان دون قيود CHECK.
  if (!reportCols.includes('reject_reason')) {
    db.exec("ALTER TABLE reports ADD COLUMN reject_reason TEXT");
  }
  if (!reportCols.includes('reject_kind')) {
    db.exec("ALTER TABLE reports ADD COLUMN reject_kind TEXT");
  }
  // (1ز) سيناريو إعادة فتح البلاغ من المبلّغ + مراجعة المشرف.
  //       reopen_state: requested (طلب المبلّغ) / accepted / rejected
  //       reopen_reason: سبب المبلّغ · reopen_reject_note: سبب رفض المشرف
  if (!reportCols.includes('reopen_state')) {
    db.exec("ALTER TABLE reports ADD COLUMN reopen_state TEXT");
  }
  if (!reportCols.includes('reopen_reason')) {
    db.exec("ALTER TABLE reports ADD COLUMN reopen_reason TEXT");
  }
  if (!reportCols.includes('reopen_reject_note')) {
    db.exec("ALTER TABLE reports ADD COLUMN reopen_reject_note TEXT");
  }
  // (1ح) نوع المادة: 'requested' (مطلوبة من الفني) أو 'installed' (مركّبة فعلياً)
  const matCols = db.prepare('PRAGMA table_info(material_items)').all().map((c) => c.name);
  if (!matCols.includes('kind')) {
    db.exec("ALTER TABLE material_items ADD COLUMN kind TEXT NOT NULL DEFAULT 'requested'");
  }

  // (1د) توسيع قيود CHECK لجدول reports: نوع 'dev' (رصد أعمال تطوير) +
  //      حالتان جديدتان ('price_pending' بانتظار اعتماد الأسعار،
  //      'exec_pending' بانتظار اعتماد التنفيذ) — عبر إعادة بناء الجدول
  //      مع الحفاظ على جميع الصفوف والمعرّفات.
  const reportsDef = db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='reports'").get();
  if (reportsDef && !reportsDef.sql.includes("'dev'")) {
    db.pragma('foreign_keys = OFF');
    db.exec(`
      BEGIN;
      CREATE TABLE reports_new (
        id              INTEGER PRIMARY KEY AUTOINCREMENT,
        type_seq        INTEGER NOT NULL DEFAULT 1,
        type            TEXT NOT NULL CHECK (type IN ('report','service','sup','obs','dev')),
        title           TEXT NOT NULL,
        description     TEXT,
        reporter_name   TEXT,
        reporter_email  TEXT,
        agency          TEXT,
        department      TEXT,
        city            TEXT,
        branch          TEXT,
        building        TEXT,
        floor           TEXT,
        category        TEXT,
        subcategory     TEXT,
        priority        TEXT NOT NULL DEFAULT 'med' CHECK (priority IN ('urgent','high','med','low')),
        status          TEXT NOT NULL DEFAULT 'new'
                          CHECK (status IN ('new','received','progress','pending','done','closed','rejected','price_pending','exec_pending')),
        needs_materials INTEGER NOT NULL DEFAULT 0,
        materials_status TEXT NOT NULL DEFAULT 'none'
                          CHECK (materials_status IN ('none','requested','approved','rejected','purchasing','purchased')),
        approval_kind   TEXT CHECK (approval_kind IN ('materials','completion')),
        approval_stage  INTEGER NOT NULL DEFAULT 0,
        contractor      TEXT,
        pm_id           INTEGER REFERENCES users(id) ON DELETE SET NULL,
        observer_id     INTEGER REFERENCES users(id) ON DELETE SET NULL,
        tech_id         INTEGER REFERENCES users(id) ON DELETE SET NULL,
        purchase_amount TEXT,
        purchase_invoice TEXT,
        created_by      INTEGER REFERENCES users(id) ON DELETE SET NULL,
        created_at      TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at      TEXT NOT NULL DEFAULT (datetime('now')),
        closed_at       TEXT,
        initial_closed_at TEXT,
        engineer_id     INTEGER REFERENCES users(id) ON DELETE SET NULL,
        parts_received  INTEGER NOT NULL DEFAULT 0,
        reporter_phone  TEXT,
        reporter_ext    TEXT
      );
      INSERT INTO reports_new
        (id,type_seq,type,title,description,reporter_name,reporter_email,agency,department,
         city,branch,building,floor,category,subcategory,priority,status,needs_materials,materials_status,
         approval_kind,approval_stage,contractor,pm_id,observer_id,tech_id,purchase_amount,purchase_invoice,
         created_by,created_at,updated_at,closed_at,initial_closed_at,engineer_id,parts_received,reporter_phone,reporter_ext)
      SELECT
         id,type_seq,type,title,description,reporter_name,reporter_email,agency,department,
         city,branch,building,floor,category,subcategory,priority,status,needs_materials,materials_status,
         approval_kind,approval_stage,contractor,pm_id,observer_id,tech_id,purchase_amount,purchase_invoice,
         created_by,created_at,updated_at,closed_at,initial_closed_at,engineer_id,parts_received,reporter_phone,reporter_ext
      FROM reports;
      DROP TABLE reports;
      ALTER TABLE reports_new RENAME TO reports;
      CREATE INDEX IF NOT EXISTS idx_reports_status ON reports(status);
      CREATE INDEX IF NOT EXISTS idx_reports_type ON reports(type);
      COMMIT;
    `);
    db.pragma('foreign_keys = ON');
  }

  // (1هـ) رصد أعمال التطوير من مدير المشروع: عمود pm_created (هل أنشأ مدير
  //        المشروع الرصد بنفسه؟) + حالة 'price_rejected' (تم رفض الأسعار) —
  //        عبر إعادة بناء الجدول مع الحفاظ على الصفوف (pm_created يبدأ 0).
  const reportsDef2 = db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='reports'").get();
  if (reportsDef2 && !reportsDef2.sql.includes('pm_created')) {
    db.pragma('foreign_keys = OFF');
    db.exec(`
      BEGIN;
      CREATE TABLE reports_new (
        id              INTEGER PRIMARY KEY AUTOINCREMENT,
        type_seq        INTEGER NOT NULL DEFAULT 1,
        type            TEXT NOT NULL CHECK (type IN ('report','service','sup','obs','dev')),
        title           TEXT NOT NULL,
        description     TEXT,
        reporter_name   TEXT,
        reporter_email  TEXT,
        agency          TEXT,
        department      TEXT,
        city            TEXT,
        branch          TEXT,
        building        TEXT,
        floor           TEXT,
        category        TEXT,
        subcategory     TEXT,
        priority        TEXT NOT NULL DEFAULT 'med' CHECK (priority IN ('urgent','high','med','low')),
        status          TEXT NOT NULL DEFAULT 'new'
                          CHECK (status IN ('new','received','progress','pending','done','closed','rejected','price_pending','exec_pending','price_rejected')),
        needs_materials INTEGER NOT NULL DEFAULT 0,
        materials_status TEXT NOT NULL DEFAULT 'none'
                          CHECK (materials_status IN ('none','requested','approved','rejected','purchasing','purchased')),
        approval_kind   TEXT CHECK (approval_kind IN ('materials','completion')),
        approval_stage  INTEGER NOT NULL DEFAULT 0,
        contractor      TEXT,
        pm_id           INTEGER REFERENCES users(id) ON DELETE SET NULL,
        observer_id     INTEGER REFERENCES users(id) ON DELETE SET NULL,
        tech_id         INTEGER REFERENCES users(id) ON DELETE SET NULL,
        purchase_amount TEXT,
        purchase_invoice TEXT,
        created_by      INTEGER REFERENCES users(id) ON DELETE SET NULL,
        created_at      TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at      TEXT NOT NULL DEFAULT (datetime('now')),
        closed_at       TEXT,
        initial_closed_at TEXT,
        engineer_id     INTEGER REFERENCES users(id) ON DELETE SET NULL,
        parts_received  INTEGER NOT NULL DEFAULT 0,
        reporter_phone  TEXT,
        reporter_ext    TEXT,
        pm_created      INTEGER NOT NULL DEFAULT 0
      );
      INSERT INTO reports_new
        (id,type_seq,type,title,description,reporter_name,reporter_email,agency,department,
         city,branch,building,floor,category,subcategory,priority,status,needs_materials,materials_status,
         approval_kind,approval_stage,contractor,pm_id,observer_id,tech_id,purchase_amount,purchase_invoice,
         created_by,created_at,updated_at,closed_at,initial_closed_at,engineer_id,parts_received,reporter_phone,reporter_ext)
      SELECT
         id,type_seq,type,title,description,reporter_name,reporter_email,agency,department,
         city,branch,building,floor,category,subcategory,priority,status,needs_materials,materials_status,
         approval_kind,approval_stage,contractor,pm_id,observer_id,tech_id,purchase_amount,purchase_invoice,
         created_by,created_at,updated_at,closed_at,initial_closed_at,engineer_id,parts_received,reporter_phone,reporter_ext
      FROM reports;
      DROP TABLE reports;
      ALTER TABLE reports_new RENAME TO reports;
      CREATE INDEX IF NOT EXISTS idx_reports_status ON reports(status);
      CREATE INDEX IF NOT EXISTS idx_reports_type ON reports(type);
      COMMIT;
    `);
    db.pragma('foreign_keys = ON');
  }

  // (1ط) الحذف الناعم (Soft Delete) للبلاغات — المشرف فقط.
  //      is_deleted: علامة الحذف · deleted_at: وقت الحذف · deleted_by(+_name): المشرف المنفِّذ.
  //      يُقرأ تعريف الأعمدة من جديد لأن الجدول قد يكون أُعيد بناؤه في الترقيات السابقة.
  const repColsDel = db.prepare('PRAGMA table_info(reports)').all().map((c) => c.name);
  if (!repColsDel.includes('is_deleted')) {
    db.exec("ALTER TABLE reports ADD COLUMN is_deleted INTEGER NOT NULL DEFAULT 0");
  }
  if (!repColsDel.includes('deleted_at')) {
    db.exec("ALTER TABLE reports ADD COLUMN deleted_at TEXT");
  }
  if (!repColsDel.includes('deleted_by')) {
    db.exec("ALTER TABLE reports ADD COLUMN deleted_by INTEGER REFERENCES users(id) ON DELETE SET NULL");
  }
  if (!repColsDel.includes('deleted_by_name')) {
    db.exec("ALTER TABLE reports ADD COLUMN deleted_by_name TEXT");
  }

  // (2) السماح بدور 'engineer' ضمن قيد CHECK لجدول users (إعادة بناء الجدول)
  const usersDef = db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='users'").get();
  if (usersDef && !usersDef.sql.includes("'engineer'")) {
    db.pragma('foreign_keys = OFF');
    db.exec(`
      BEGIN;
      CREATE TABLE users_new (
        id            INTEGER PRIMARY KEY AUTOINCREMENT,
        username      TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        name          TEXT NOT NULL,
        email         TEXT NOT NULL,
        role          TEXT NOT NULL CHECK (role IN ('admin','pm','observer','tech','procure','engineer')),
        title         TEXT,
        phone         TEXT,
        specialty     TEXT,
        city_id       INTEGER REFERENCES cities(id) ON DELETE SET NULL,
        branch_id     INTEGER REFERENCES branches(id) ON DELETE SET NULL,
        active        INTEGER NOT NULL DEFAULT 1,
        created_at    TEXT NOT NULL DEFAULT (datetime('now'))
      );
      INSERT INTO users_new (id,username,password_hash,name,email,role,title,phone,specialty,city_id,branch_id,active,created_at)
        SELECT id,username,password_hash,name,email,role,title,phone,specialty,city_id,branch_id,active,created_at FROM users;
      DROP TABLE users;
      ALTER TABLE users_new RENAME TO users;
      COMMIT;
    `);
    db.pragma('foreign_keys = ON');
  }

  // (3) إضافة مهندسَين افتراضيين (ميكانيكي/كهربائي) إن لم يوجد أي مهندس — لتفعيل التعيين فوراً
  const engCount = db.prepare("SELECT COUNT(*) AS c FROM users WHERE role='engineer'").get().c;
  if (engCount === 0) {
    const { hashPassword } = require('./lib/auth');
    const pass = hashPassword('123456');
    const ins = db.prepare(
      "INSERT OR IGNORE INTO users (username,password_hash,name,email,role,title,specialty) VALUES (?,?,?,?,?,?,?)"
    );
    ins.run('e.electrical', pass, 'م. عبدالرحمن الجبي', 'fm.dep.2030@gmail.com', 'engineer', 'مهندس كهرباء', 'كهربائي');
    ins.run('e.mechanical', pass, 'م. حازم مدكور', 'fm.dep.2030@gmail.com', 'engineer', 'مهندس ميكانيكي', 'ميكانيكي');
  }
})();

/* ---------- تعبئة فترات الصيانة الوقائية (٣٦ شهراً) + صفوف نموذجية ---------- */
(function seedPreventive() {
  const periodCount = db.prepare('SELECT COUNT(*) AS c FROM pm_periods').get().c;
  if (periodCount === 0) {
    const insP = db.prepare('INSERT INTO pm_periods (period, label, idx) VALUES (?,?,?)');
    let y = 2025, m = 4; // البداية: أبريل ٢٠٢٥ (وفق جدول العقد)
    for (let i = 0; i < 36; i++) {
      const period = `${y}-${String(m).padStart(2, '0')}`;
      insP.run(period, period, i);
      m += 1; if (m > 12) { m = 1; y += 1; }
    }
  }

  const assetCount = db.prepare('SELECT COUNT(*) AS c FROM pm_assets').get().c;
  if (assetCount === 0) {
    const insA = db.prepare(
      `INSERT INTO pm_assets (idx, category, asset_name, location, maint_type, frequency, responsible, contractor, note)
       VALUES (?,?,?,?,?,?,?,?,?)`
    );
    const samples = [
      ['المصاعد الكهربائية', 'Mitsubishi', 'عاصمة الكون', 'دورية', 'شهري', 'م. عبدالحميد النحاس', 'Nassem', ''],
      ['المصاعد الكهربائية', 'Schindler', 'مبنى الضيافة', 'دورية', 'شهري', 'م. عبدالحميد النحاس', 'Schindler', ''],
      ['نظام الشيلر', 'Carrier', 'المشاعر', 'دورية', 'شهري', 'م. سلطان عبدالله', 'Carrier', ''],
      ['نظام إنذار الحريق', 'Simplex', 'الحمراء', 'دورية', 'شهري', 'م. سلطان عبدالله', 'Simplex', ''],
      ['المولدات الاحتياطية', 'Teksan', 'معيار المروة', 'دورية', 'شهري', 'م. عبدالحميد النحاس', 'Teksan', ''],
    ];
    samples.forEach((s, i) => insA.run(i, ...s));
  }
})();

module.exports = db;
