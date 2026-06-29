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

CREATE INDEX IF NOT EXISTS idx_reports_status ON reports(status);
CREATE INDEX IF NOT EXISTS idx_reports_type ON reports(type);
CREATE INDEX IF NOT EXISTS idx_history_report ON history(report_id);
CREATE INDEX IF NOT EXISTS idx_notif_user ON notifications(user_id);
CREATE INDEX IF NOT EXISTS idx_material_report ON material_items(report_id);

/* ============================================================
   جداول لوحة الإدارة المرنة (التوجيه التلقائي + سجل العمليات)
   مصمَّمة لتكون قابلة للتوسّع: كل الإعدادات في قاعدة البيانات
   ============================================================ */

-- قواعد التوجيه التلقائي: كل تصنيف فرعي → مهندس/فني مختص
-- condition: any (دائماً) · materials (إذا احتاج مواد) · no_materials (بدون مواد)
-- action:    assign (إسناد مباشر) · review (يبقى للمراجعة بدون توجيه)
CREATE TABLE IF NOT EXISTS routing_rules (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  subcategory_id INTEGER NOT NULL REFERENCES subcategories(id) ON DELETE CASCADE,
  condition      TEXT NOT NULL DEFAULT 'any' CHECK (condition IN ('any','materials','no_materials')),
  action         TEXT NOT NULL DEFAULT 'assign' CHECK (action IN ('assign','review')),
  assignee_id    INTEGER REFERENCES users(id) ON DELETE SET NULL,
  active         INTEGER NOT NULL DEFAULT 1,
  created_at     TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at     TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (subcategory_id, condition)
);

-- سجل العمليات الإداري: إضافة/تعديل/حذف/توجيه لكل إعدادات النظام
CREATE TABLE IF NOT EXISTS audit_log (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  actor_id   INTEGER REFERENCES users(id) ON DELETE SET NULL,
  actor_name TEXT,
  action     TEXT NOT NULL,          -- create / update / delete / route / toggle
  entity     TEXT NOT NULL,          -- user / category / subcategory / routing_rule / city ...
  entity_id  INTEGER,
  summary    TEXT,                   -- وصف عربي مقروء للعملية
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_routing_sub ON routing_rules(subcategory_id);
CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_log(created_at);
`);

/* ---------- ترقيات تدريجية للأعمدة (آمنة على قواعد البيانات القائمة) ---------- */
function ensureColumn(table, column, ddl) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all();
  if (!cols.some((c) => c.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${ddl}`);
  }
}

// أولوية افتراضية لكل تصنيف رئيسي — تُطبَّق تلقائياً على البلاغات الجديدة
ensureColumn('categories', 'default_priority', "default_priority TEXT NOT NULL DEFAULT 'med'");
// مدينة المستخدم كنص (المرحلة الأولى تطلب المدينة إجبارياً دون ربط معقّد)
ensureColumn('users', 'city', 'city TEXT');

module.exports = db;
