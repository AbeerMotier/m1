/* ============================================================
   seed.js — تعبئة البيانات الافتراضية للنظام
   التشغيل:  npm run seed   (يعيد بناء البيانات من الصفر)
   ============================================================ */
'use strict';

require('dotenv').config();

const db = require('./db');
const { hashPassword } = require('./lib/auth');
const crypto = require('crypto');

const DEMO_EMAIL = process.env.NOTIFY_OVERRIDE_EMAIL || 'ytuy299@gmail.com';
const DEMO_PASS = '123456';

/* ---------- تفريغ الجداول ---------- */
function wipe() {
  const tables = [
    'attachments', 'reopen_requests', 'evaluations', 'notifications', 'history',
    'approvals', 'material_items', 'reports', 'departments', 'agencies',
    'subcategories', 'categories', 'buildings', 'branches', 'cities', 'contractors', 'users',
  ];
  db.pragma('foreign_keys = OFF');
  tables.forEach((t) => db.prepare(`DELETE FROM ${t}`).run());
  db.prepare(`DELETE FROM sqlite_sequence`).run();
  db.pragma('foreign_keys = ON');
}

/* ---------- المدن والفروع والمباني ---------- */
const GEO = {
  'مكة المكرمة': {
    'فرع الحمراء': ['مبنى ٨', 'مبنى ٩', 'مبنى ١٢', 'مبنى B-14'],
    'فرع العزيزية': ['مبنى ١', 'مبنى ٢'],
    'فرع الششة': ['مبنى ١٥', 'المبنى الإداري'],
  },
  'الرياض': {
    'فرع العليا': ['البرج الرئيسي', 'مبنى الخدمات'],
    'فرع الملز': ['مبنى أ', 'مبنى ب'],
  },
  'جدة': {
    'فرع الروضة': ['مبنى ٣', 'مبنى ٤'],
    'فرع الحمراء': ['المبنى الرئيسي'],
  },
  'الدمام': {
    'فرع الفيصلية': ['مبنى الإدارة', 'مبنى التشغيل'],
  },
  'المدينة المنورة': {
    'فرع قباء': ['المبنى الرئيسي'],
  },
};

/* ---------- التصنيفات ---------- */
const REPORT_CATEGORIES = {
  'أثاث وديكور': ['تلف أثاث', 'إصلاح كرسي أو مكتب', 'استبدال قطعة أثاث', 'تركيب رفوف أو خزائن'],
  'ترميم': ['تشققات في الجدران', 'تلف الأرضيات', 'إصلاح الأسقف', 'ترميم الواجهات'],
  'تسريبات': ['تسرب مياه من السقف', 'تسرب في دورات المياه', 'تسرب من الخزان', 'تسرب في المواسير'],
  'تكييف': ['توقف المكيف عن العمل', 'صيانة برودة التكييف', 'صيانة قطع أجهزة التكييف', 'طلب تنظيف أجهزة التكييف'],
  'دهان': ['إعادة دهان الجدران', 'تقشّر الدهان', 'دهان الأبواب', 'معالجة الرطوبة قبل الدهان'],
  'سباكة': ['انسداد المجاري', 'تسريب الحنفيات', 'تعطل السيفون', 'تركيب أو استبدال خلاط'],
  'كهرباء': ['انقطاع التيار الكهربائي', 'تعطل الإنارة', 'مشكلة في المقابس', 'عطل في اللوحة الكهربائية'],
  'مصاعد': ['توقف المصعد عن العمل', 'عطل في الأبواب', 'صوت أو اهتزاز غير طبيعي', 'صيانة دورية للمصعد'],
  'ميكانيكا وأجهزة': ['عطل في المضخات', 'عطل في المحركات', 'صيانة المعدات', 'اهتزاز غير طبيعي'],
  'نباتات': ['ري الحدائق', 'تقليم الأشجار', 'استبدال نباتات تالفة', 'تسميد ومكافحة'],
  'نظام الإطفاء والحريق': ['عطل في الطفايات', 'عطل في إنذار الحريق', 'صيانة الرشاشات', 'فحص دوري للنظام'],
  'المولدات الاحتياطية': ['عطل في المولد', 'نقص الوقود', 'صيانة دورية', 'فحص البطاريات'],
  'توريد مياه': ['انقطاع المياه', 'ضعف ضغط المياه', 'تلوث المياه', 'تعبئة الخزان'],
  'تنظيف وتعقيم': ['تنظيف عام', 'تعقيم دورات المياه', 'إزالة النفايات', 'تنظيف الواجهات الزجاجية'],
  'مكافحة الحشرات والقوارض': ['مكافحة الحشرات', 'مكافحة القوارض', 'رش دوري وقائي', 'معالجة الأعشاش'],
};
const SERVICE_CATEGORIES = {
  'نقل أثاث': ['نقل مكاتب', 'نقل كراسي', 'نقل أجهزة ومعدات', 'إخلاء مكتب'],
  'تجهيز قاعات': ['تجهيز قاعة اجتماعات', 'تجهيز قاعة تدريب', 'إعداد الطاولات', 'تجهيز الصوتيات والعرض'],
  'دعم الفعاليات': ['تجهيز منصة', 'تجهيز استقبال', 'دعم لوجستي للفعالية', 'توفير مقاعد إضافية'],
  'إعادة ترتيب المكاتب': ['إعادة توزيع المكاتب', 'تغيير تخطيط المساحة', 'فصل مساحات العمل', 'دمج مكاتب'],
  'تركيب لوحات وإرشادات': ['تركيب لوحة إرشادية', 'لوحة أقسام', 'لافتة باب', 'لوحة خارجية'],
  'خدمات تشغيلية': ['فتح وإغلاق المرافق', 'تشغيل التكييف قبل الدوام', 'خدمة استقبال', 'مناوبة تشغيل'],
  'خدمات لوجستية': ['توصيل مستلزمات', 'استلام شحنات', 'تخزين', 'نقل بين المباني'],
};

/* ---------- الوكالات والإدارات ---------- */
const DEPARTMENTS = {
  'مركز الاستراتيجية': ['إدارة التخطيط الاستراتيجي', 'إدارة الأداء المؤسسي', 'إدارة المشاريع'],
  'الإدارة العامة للمراجعة الداخلية': ['إدارة المراجعة المالية', 'إدارة مراجعة الالتزام', 'إدارة المخاطر'],
  'وكالة خدمات الحجاج والمعتمرين': ['إدارة خدمات الحجاج', 'إدارة خدمات المعتمرين', 'إدارة الإرشاد والتوعية'],
  'وكالة التعاون الدولي': ['إدارة الاتفاقيات الدولية', 'إدارة المنظمات الدولية', 'إدارة العلاقات الخارجية'],
  'مكتب معالي الوزير': ['إدارة مكتب الوزير', 'إدارة الاتصال المؤسسي'],
  'وكالة الخدمات المشتركة': ['إدارة الصيانة', 'إدارة التشغيل', 'إدارة النظافة'],
  'وكالة التخطيط والتحول الرقمي': ['إدارة التطبيقات', 'إدارة البنية التقنية', 'إدارة البيانات'],
  'وكالة شؤون الحج': ['إدارة تصاريح الحج', 'إدارة مؤسسات الطوافة', 'إدارة المخيمات'],
  'وكالة شؤون العمرة': ['إدارة تصاريح العمرة', 'إدارة شركات العمرة', 'إدارة الرقابة الميدانية'],
};

const CONTRACTORS = ['شركة أسوار البناء', 'شركة الصيانة الشاملة', 'مؤسسة المرافق المتقدمة', 'شركة الإعمار الحديثة'];

/* ---------- المستخدمون ---------- */
const USERS = [
  { username: 'a.almalki', name: 'أحمد المالكي', role: 'admin', title: 'فريق الإشراف', specialty: null },
  // مديرو المشاريع
  { username: 'a.alnahhas', name: 'م. عبدالحميد النحاس', role: 'pm', title: 'مدير المشروع' },
  { username: 's.alqahtani', name: 'سعد القحطاني', role: 'pm', title: 'مدير المشروع' },
  { username: 'f.aldosari', name: 'فيصل الدوسري', role: 'pm', title: 'مدير المشروع' },
  // المراقبون
  { username: 'm.alanazi', name: 'محمد العنزي', role: 'observer', title: 'مراقب ميداني' },
  { username: 'm.abdulkarim', name: 'مصطفى عبدالكريم', role: 'observer', title: 'مراقب ميداني' },
  { username: 's.abdo', name: 'سعيد عبده', role: 'observer', title: 'مراقب ميداني' },
  // الفنيون (وفق القائمة المعتمدة)
  { username: 't.turkistani', name: 'عبدالرحمن تركستاني', role: 'tech', title: 'فني كهرباء', specialty: 'كهرباء' },
  { username: 't.alzahrani', name: 'عبدالرحمن الزهراني', role: 'tech', title: 'فني تكييف', specialty: 'تكييف' },
  { username: 't.alafifi', name: 'مهند العفيفي', role: 'tech', title: 'فني تكييف', specialty: 'تكييف' },
  { username: 't.hosawi', name: 'خالد هوساوي', role: 'tech', title: 'فني أنظمة سلامة', specialty: 'أنظمة سلامة' },
  { username: 't.alharbi', name: 'عبدالله الحربي', role: 'tech', title: 'فني أنظمة سلامة', specialty: 'أنظمة سلامة' },
  { username: 't.raednooh', name: 'عبدالله رائد نوح', role: 'tech', title: 'فني تكييف شيلرات', specialty: 'تكييف شيلرات' },
  { username: 't.wahib', name: 'وهيب عبدالرحمن محمد نور', role: 'tech', title: 'فني سباكة', specialty: 'سباكة' },
  { username: 't.muammal', name: 'مؤمل سفطل', role: 'tech', title: 'فني مزارع', specialty: 'مزارع' },
  // المهندسون (تخصصان: كهربائي / ميكانيكي) — يُستخدمان في التعيين التلقائي حسب التصنيف
  { username: 'e.electrical', name: 'م. عبدالرحمن الجبي', role: 'engineer', title: 'مهندس كهرباء', specialty: 'كهربائي' },
  { username: 'e.mechanical', name: 'م. حازم مدكور', role: 'engineer', title: 'مهندس ميكانيكي', specialty: 'ميكانيكي' },
  // المشتريات
  { username: 's.aldosari', name: 'سلطان الدوسري', role: 'procure', title: 'مندوب المشتريات' },
];

function seed() {
  console.log('• تفريغ الجداول…');
  wipe();

  const tx = db.transaction(() => {
    /* المستخدمون */
    console.log('• إنشاء المستخدمين…');
    const insUser = db.prepare(
      `INSERT INTO users (username, password_hash, name, email, role, title, specialty)
       VALUES (?,?,?,?,?,?,?)`
    );
    const userId = {};
    const byRole = { admin: [], pm: [], observer: [], tech: [], procure: [], engineer: [] };
    USERS.forEach((u) => {
      const info = insUser.run(u.username, hashPassword(DEMO_PASS), u.name, DEMO_EMAIL, u.role, u.title || null, u.specialty || null);
      userId[u.username] = info.lastInsertRowid;
      byRole[u.role].push(info.lastInsertRowid);
    });

    /* الجغرافيا */
    console.log('• إنشاء المدن والفروع والمباني…');
    const insCity = db.prepare('INSERT INTO cities (name) VALUES (?)');
    const insBranch = db.prepare('INSERT INTO branches (city_id, name) VALUES (?,?)');
    const insBuilding = db.prepare('INSERT INTO buildings (branch_id, name, qr_token) VALUES (?,?,?)');
    const buildings = [];
    for (const [city, branches] of Object.entries(GEO)) {
      const cid = insCity.run(city).lastInsertRowid;
      for (const [branch, blds] of Object.entries(branches)) {
        const bid = insBranch.run(cid, branch).lastInsertRowid;
        for (const b of blds) {
          const token = crypto.randomBytes(8).toString('hex');
          insBuilding.run(bid, b, token);
          buildings.push({ city, branch, building: b });
        }
      }
    }

    /* التصنيفات */
    console.log('• إنشاء التصنيفات…');
    const insCat = db.prepare('INSERT INTO categories (name, kind) VALUES (?,?)');
    const insSub = db.prepare('INSERT INTO subcategories (category_id, name) VALUES (?,?)');
    const seedCats = (obj, kind) => {
      for (const [name, subs] of Object.entries(obj)) {
        const cid = insCat.run(name, kind).lastInsertRowid;
        subs.forEach((s) => insSub.run(cid, s));
      }
    };
    seedCats(REPORT_CATEGORIES, 'report');
    seedCats(SERVICE_CATEGORIES, 'service');

    /* الوكالات */
    console.log('• إنشاء الوكالات والإدارات…');
    const insAg = db.prepare('INSERT INTO agencies (name) VALUES (?)');
    const insDep = db.prepare('INSERT INTO departments (agency_id, name) VALUES (?,?)');
    for (const [ag, deps] of Object.entries(DEPARTMENTS)) {
      const aid = insAg.run(ag).lastInsertRowid;
      deps.forEach((d) => insDep.run(aid, d));
    }

    /* المقاولون */
    const insCon = db.prepare('INSERT INTO contractors (name) VALUES (?)');
    CONTRACTORS.forEach((c) => insCon.run(c));

    /* ---------- بلاغات تجريبية ----------
       لا تُنشَأ بلاغات تجريبية: النظام يبدأ بقاعدة بيانات نظيفة من البلاغات،
       مع الإبقاء على البيانات المرجعية (المدن/الفروع/التصنيفات/الوكالات/المستخدمين). */
    console.log('• تخطّي إنشاء البلاغات التجريبية (قاعدة بيانات نظيفة).');
  });

  tx();
  console.log('\n✓ اكتملت تعبئة البيانات الافتراضية.');
  console.log('  المستخدمون (كلمة المرور للجميع: 123456):');
  USERS.forEach((u) => console.log(`   - ${u.username}  ·  ${u.name}  (${u.role})`));
  console.log(`  بريد الإشعارات الموحّد: ${DEMO_EMAIL}\n`);
}

seed();
process.exit(0);
