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
    'audit_log', 'routing_rules',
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
  // الفنيون
  { username: 'f.alsubaie', name: 'فهد السبيعي', role: 'tech', title: 'فني كهرباء', specialty: 'كهرباء' },
  { username: 'm.alqarni', name: 'ماجد القرني', role: 'tech', title: 'فني تكييف', specialty: 'تكييف' },
  { username: 's.alzahrani', name: 'سعد الزهراني', role: 'tech', title: 'فني سباكة', specialty: 'سباكة' },
  { username: 't.alanazi', name: 'تركي العنزي', role: 'tech', title: 'فني مدني', specialty: 'مدني' },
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
      `INSERT INTO users (username, password_hash, name, email, role, title, specialty, phone, city)
       VALUES (?,?,?,?,?,?,?,?,?)`
    );
    const userId = {};
    const byRole = { admin: [], pm: [], observer: [], tech: [], procure: [] };
    USERS.forEach((u, i) => {
      const info = insUser.run(u.username, hashPassword(DEMO_PASS), u.name, DEMO_EMAIL, u.role,
        u.title || null, u.specialty || null, '05' + String(50000000 + i * 111111).slice(0, 8), u.city || 'مكة المكرمة');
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

    /* الأولويات الافتراضية للتصنيفات (المرحلة الثانية) */
    console.log('• ضبط الأولويات الافتراضية…');
    const PR_BY_CAT = {
      'مصاعد': 'high', 'كهرباء': 'high', 'تسريبات': 'high', 'سباكة': 'high',
      'نظام الإطفاء والحريق': 'urgent', 'المولدات الاحتياطية': 'high', 'توريد مياه': 'high',
      'نباتات': 'low', 'تنظيف وتعقيم': 'low',
    };
    const updPr = db.prepare("UPDATE categories SET default_priority=? WHERE name=? AND kind='report'");
    Object.entries(PR_BY_CAT).forEach(([n, p]) => updPr.run(p, n));

    /* قواعد التوجيه التلقائي: ربط تصنيفات فرعية بمهندسين حسب التخصص */
    console.log('• إنشاء قواعد التوجيه التلقائي…');
    const insRoute = db.prepare(
      "INSERT INTO routing_rules (subcategory_id, condition, action, assignee_id) VALUES (?, 'any', 'assign', ?)"
    );
    const SPECIALTY_TECH = {
      'كهرباء': userId['f.alsubaie'], 'تكييف': userId['m.alqarni'],
      'سباكة': userId['s.alzahrani'], 'تسريبات': userId['s.alzahrani'],
      'ترميم': userId['t.alanazi'], 'دهان': userId['t.alanazi'],
    };
    const reportSubs = db.prepare(
      "SELECT s.id, c.name AS cat FROM subcategories s JOIN categories c ON c.id=s.category_id WHERE c.kind='report'"
    ).all();
    reportSubs.forEach((s) => { const t = SPECIALTY_TECH[s.cat]; if (t) insRoute.run(s.id, t); });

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

    /* ---------- بلاغات تجريبية ---------- */
    console.log('• إنشاء بلاغات تجريبية…');
    const seqByType = { report: 0, service: 0, sup: 0, obs: 0 };
    const insReport = db.prepare(
      `INSERT INTO reports
        (type_seq, type, title, description, reporter_name, reporter_email, agency, department,
         city, branch, building, floor, category, subcategory, priority, status,
         needs_materials, materials_status, approval_kind, approval_stage,
         contractor, pm_id, observer_id, tech_id, created_at, initial_closed_at)
       VALUES (@type_seq,@type,@title,@description,@reporter_name,@reporter_email,@agency,@department,
         @city,@branch,@building,@floor,@category,@subcategory,@priority,@status,
         @needs_materials,@materials_status,@approval_kind,@approval_stage,
         @contractor,@pm_id,@observer_id,@tech_id,@created_at,@initial_closed_at)`
    );
    const insHist = db.prepare(
      `INSERT INTO history (report_id, event, title, note, tone, icon, actor_id, actor_name, created_at)
       VALUES (?,?,?,?,?,?,?,?,?)`
    );
    const insMat = db.prepare('INSERT INTO material_items (report_id, name, quantity, unit, note) VALUES (?,?,?,?,?)');
    const insApp = db.prepare('INSERT INTO approvals (report_id, kind, role, user_id, user_name, decision, note) VALUES (?,?,?,?,?,?,?)');

    const pmA = userId['a.alnahhas'], pmB = userId['s.alqahtani'];
    const obsA = userId['m.alanazi'], obsB = userId['m.abdulkarim'];
    const techE = userId['f.alsubaie'], techAC = userId['m.alqarni'];
    const adminId = userId['a.almalki'];

    function daysAgo(n) {
      const d = new Date(Date.now() - n * 86400000);
      return d.toISOString().slice(0, 19).replace('T', ' ');
    }

    const samples = [
      { type: 'report', title: 'عطل في مصعد المبنى الرئيسي', description: 'توقّف المصعد الرئيسي بين الدورين الثاني والثالث مع ظهور رسالة خطأ على لوحة التحكم.', reporter_name: 'خالد العتيبي', city: 'مكة المكرمة', branch: 'فرع الحمراء', building: 'مبنى B-14', floor: 'الدور الثالث', category: 'مصاعد', subcategory: 'توقف المصعد عن العمل', priority: 'urgent', status: 'progress', contractor: 'شركة أسوار البناء', pm_id: pmA, observer_id: obsA, tech_id: techE, days: 2 },
      { type: 'report', title: 'انقطاع التيار الكهربائي', description: 'انقطاع متكرر للتيار في الدور الأول يؤثّر على المكاتب.', reporter_name: 'خالد العتيبي', city: 'الرياض', branch: 'فرع العليا', building: 'البرج الرئيسي', floor: 'الدور الأول', category: 'كهرباء', subcategory: 'انقطاع التيار الكهربائي', priority: 'urgent', status: 'new', days: 2 },
      { type: 'service', title: 'نقل أثاث قاعة الاجتماعات', description: 'نقل طاولات وكراسي قاعة الاجتماعات للدور الثاني.', reporter_name: 'سارة الحربي', city: 'جدة', branch: 'فرع الروضة', building: 'مبنى ٣', floor: 'الدور الثاني', category: 'نقل أثاث', subcategory: 'نقل مكاتب', priority: 'med', status: 'received', pm_id: pmB, days: 3 },
      { type: 'report', title: 'صيانة وحدة التكييف المركزي', description: 'ضعف التبريد في الدور الثاني وحاجة لصيانة الوحدة المركزية.', reporter_name: 'ماجد السالم', city: 'مكة المكرمة', branch: 'فرع الحمراء', building: 'مبنى ١٢', floor: 'الدور الثاني', category: 'تكييف', subcategory: 'صيانة برودة التكييف', priority: 'high', status: 'pending', needs_materials: 1, materials_status: 'requested', approval_kind: 'materials', approval_stage: 2, contractor: 'شركة الصيانة الشاملة', pm_id: pmA, observer_id: obsB, tech_id: techAC, days: 3, materials: [['ضاغط تكييف ٥ طن', 1, 'قطعة', 'بديل للضاغط التالف'], ['غاز تبريد R410', 4, 'كجم', '—'], ['فلتر هواء', 6, 'قطعة', 'صيانة دورية']] },
      { type: 'obs', title: 'تنظيف وتعقيم دورات المياه', description: 'ملاحظة ميدانية: حاجة لتعقيم شامل لدورات المياه بالدور الثالث.', city: 'مكة المكرمة', branch: 'فرع الششة', building: 'مبنى ١٥', floor: 'الدور الثالث', category: 'تنظيف وتعقيم', subcategory: 'تعقيم دورات المياه', priority: 'low', status: 'done', observer_id: obsA, tech_id: techE, days: 5, initial: true, evaluate: false },
      { type: 'sup', title: 'تسريب مياه في القبو', description: 'رصد المشرف تسرباً في القبو يحتاج معالجة عاجلة.', city: 'مكة المكرمة', branch: 'فرع الششة', building: 'مبنى ١٥', floor: 'القبو', category: 'سباكة', subcategory: 'تسرب في المواسير', priority: 'high', status: 'progress', contractor: 'مؤسسة المرافق المتقدمة', pm_id: pmA, observer_id: obsB, tech_id: userId['s.alzahrani'], days: 3 },
      { type: 'report', title: 'إعادة دهان واجهة المبنى', description: 'تقشّر الدهان في الواجهة الخارجية.', reporter_name: 'نورة القحطاني', city: 'مكة المكرمة', branch: 'فرع الحمراء', building: 'مبنى ٨', floor: 'السطح', category: 'دهان', subcategory: 'تقشّر الدهان', priority: 'low', status: 'closed', contractor: 'شركة الإعمار الحديثة', pm_id: pmB, observer_id: obsA, tech_id: techAC, days: 8, initial: true, evaluate: true },
      { type: 'report', title: 'إصلاح اللوحة الكهربائية الرئيسية', description: 'حاجة لاستبدال قواطع باللوحة الرئيسية.', reporter_name: 'خالد العتيبي', city: 'مكة المكرمة', branch: 'فرع الحمراء', building: 'مبنى B-14', floor: 'الدور الثالث', category: 'كهرباء', subcategory: 'عطل في اللوحة الكهربائية', priority: 'high', status: 'progress', needs_materials: 1, materials_status: 'purchasing', contractor: 'شركة الصيانة الشاملة', pm_id: pmA, observer_id: obsA, tech_id: techE, days: 1, materials: [['قاطع رئيسي ٦٣ أمبير', 2, 'قطعة', 'للوحة الرئيسية'], ['كابل تحكّم ٤ مم', 15, 'متر', '—']] },
    ];

    for (const s of samples) {
      seqByType[s.type] += 1;
      const created = daysAgo(s.days || 1);
      const id = insReport.run({
        type_seq: seqByType[s.type], type: s.type, title: s.title, description: s.description || null,
        reporter_name: s.reporter_name || null, reporter_email: s.reporter_name ? DEMO_EMAIL : null,
        agency: s.agency || null, department: s.department || null,
        city: s.city, branch: s.branch, building: s.building, floor: s.floor,
        category: s.category, subcategory: s.subcategory || null, priority: s.priority, status: s.status,
        needs_materials: s.needs_materials || 0, materials_status: s.materials_status || 'none',
        approval_kind: s.approval_kind || null, approval_stage: s.approval_stage || 0,
        contractor: s.contractor || null, pm_id: s.pm_id || null, observer_id: s.observer_id || null, tech_id: s.tech_id || null,
        created_at: created, initial_closed_at: (s.initial ? daysAgo((s.days || 1) - 0.2) : null),
      }).lastInsertRowid;

      // الخط الزمني الأساسي
      insHist.run(id, 'created', s.type === 'sup' ? 'إنشاء رصد (المشرف)' : s.type === 'obs' ? 'إنشاء رصد (المراقب)' : 'فُتح البلاغ', s.title, 'blue', s.type === 'report' || s.type === 'service' ? 'ticket' : 'plus', s.type === 'sup' ? adminId : (s.observer_id || null), null, created);
      if (s.pm_id) insHist.run(id, 'assign_pm', 'تعيين مدير المشروع', `المقاول: ${s.contractor || '—'}`, 'green', 'building', adminId, 'أحمد المالكي', created);
      if (s.observer_id) insHist.run(id, 'assign_observer', 'إرسال البلاغ للمراقب', null, 'green', 'users', s.pm_id || null, null, created);
      if (s.tech_id) insHist.run(id, 'assign_tech', 'تعيين الفني', null, 'green', 'wrench', s.observer_id || null, null, created);

      // المواد
      if (s.materials) {
        s.materials.forEach((m) => insMat.run(id, m[0], m[1], m[2], m[3]));
        insApp.run(id, 'materials', 'tech', s.tech_id, null, 'submitted', `رفع طلب مواد (${s.materials.length} أصناف)`);
        insHist.run(id, 'materials_request', 'طلب مواد', `رفع الفني طلب مواد (${s.materials.length} أصناف).`, 'gold', 'box', s.tech_id, null, created);
        if (s.materials_status === 'purchasing' || s.materials_status === 'purchased') {
          insApp.run(id, 'materials', 'observer', s.observer_id, null, 'approved', 'المواد مطابقة للعطل');
          insApp.run(id, 'materials', 'pm', s.pm_id, null, 'approved', 'ضمن الميزانية');
          insApp.run(id, 'materials', 'admin', adminId, 'أحمد المالكي', 'approved', null);
          insHist.run(id, 'materials_approved', 'اعتماد المواد مكتمل', 'اكتملت سلسلة اعتماد المواد.', 'green', 'check2', adminId, 'أحمد المالكي', created);
          insHist.run(id, 'sent_procurement', 'إرسال لمندوب المشتريات', null, 'green', 'send', s.pm_id, null, created);
        }
      }

      // إغلاق مبدئي / نهائي
      if (s.initial) {
        insHist.run(id, 'initial_closed', 'إغلاق مبدئي', 'اكتمل اعتماد الانتهاء.', 'green', 'check2', adminId, 'أحمد المالكي', created);
        const token = crypto.randomBytes(16).toString('hex');
        const expires = new Date(Date.now() + 48 * 3600000).toISOString().slice(0, 19).replace('T', ' ');
        if (s.evaluate) {
          db.prepare(`INSERT INTO evaluations (report_id, token, rating, comment, submitted_at, expires_at) VALUES (?,?,?,?,datetime('now'),?)`).run(id, token, 5, 'خدمة ممتازة وسريعة', expires);
          insHist.run(id, 'evaluated', 'تقييم المبلّغ', 'قيّم المبلّغ الخدمة (٥/٥) — إغلاق نهائي.', 'green', 'check2', null, null, created);
        } else {
          db.prepare(`INSERT INTO evaluations (report_id, token, expires_at) VALUES (?,?,?)`).run(id, token, expires);
        }
      }
    }

    /* بعض الإشعارات للمشرف */
    const insNotif = db.prepare(`INSERT INTO notifications (user_id, title, body, link, icon, tone, report_id) VALUES (?,?,?,?,?,?,?)`);
    insNotif.run(adminId, 'بلاغ جديد بانتظار الاستلام', '#٢ · انقطاع التيار الكهربائي — الرياض', 'report-details.html?id=2', 'ticket', 'new', 2);
    insNotif.run(adminId, 'طلب مواد بانتظار اعتمادك', 'طلب مواد للبلاغ #٤ — وصل لمرحلة اعتماد المشرف', 'material-approval.html?id=4', 'box', 'pending', 4);
    insNotif.run(adminId, 'الفني بدأ التنفيذ', 'فهد السبيعي بدأ تنفيذ #١', 'report-details.html?id=1', 'wrench', 'progress', 1);
  });

  tx();
  console.log('\n✓ اكتملت تعبئة البيانات الافتراضية.');
  console.log('  المستخدمون (كلمة المرور للجميع: 123456):');
  USERS.forEach((u) => console.log(`   - ${u.username}  ·  ${u.name}  (${u.role})`));
  console.log(`  بريد الإشعارات الموحّد: ${DEMO_EMAIL}\n`);
}

module.exports = seed;

/* يُشغَّل مباشرةً عبر `npm run seed` فقط — وليس عند الاستيراد من الخادم */
if (require.main === module) {
  seed();
  process.exit(0);
}
