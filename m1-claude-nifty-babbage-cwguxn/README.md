# بوابة الصيانة والنظافة — نظام إدارة البلاغات وأوامر العمل

نظام ويب متكامل وجاهز للإنتاج لإدارة بلاغات الصيانة والنظافة وأوامر العمل، مبني على
**Node.js + Express + better-sqlite3**، بواجهة عربية كاملة **RTL** بخط **Tajawal** مع
**الوضع الليلي/النهاري** وتصميم متجاوب لجميع الأجهزة.

يغطي النظام دورة حياة البلاغ كاملة: من الإنشاء عبر رمز QR، مروراً بالتوزيع والتعيين
والتنفيذ واعتماد المواد والشراء واعتماد الانتهاء، وصولاً إلى التقييم والإغلاق النهائي
(يدوياً أو تلقائياً)، مع نظام إشعارات داخلي وبريد إلكتروني وسجل تاريخي كامل وتوليد PDF.

---

## التقنيات

| الطبقة | التقنية |
|--------|---------|
| الواجهة الأمامية | HTML + CSS + JavaScript (Vanilla) · RTL · Responsive · Dark/Light · خط Tajawal |
| الخادم | Node.js + Express.js |
| قاعدة البيانات | SQLite عبر `better-sqlite3` |
| المصادقة | JWT داخل HttpOnly Cookies + تحكم بالصلاحيات (RBAC) |
| البريد | Nodemailer |
| PDF | pdfkit + تشكيل عربي + خط Amiri |
| QR | qrcode |

---

## الأدوار (Roles)

1. **المشرف** (`admin`) — إنشاء الرصد، الاستلام، تعيين مدير المشروع، الاعتماد النهائي، إدارة المستخدمين والبيانات الأساسية.
2. **مدير المشروع** (`pm`) — اختيار المراقب، اعتماد المواد، إرسال الطلبات للمشتريات.
3. **المراقب** (`observer`) — تعيين الفني، اعتماد المواد والانتهاء، إنشاء رصد بإسناد مباشر.
4. **الفني** (`tech`) — تنفيذ العمل، طلب المواد، إنهاء التنفيذ.
5. **مندوب المشتريات** (`procure`) — استلام طلبات الشراء وتنفيذها.

> المُبلّغ (الموظف) لا يملك حساباً — يرفع البلاغ عبر صفحة عامة تُفتح من رمز QR للمبنى،
> ويقيّم الخدمة عبر رابط يصله بالبريد.

---

## سير العمل (Workflows)

النظام يطبّق السيناريوهات الأربعة بالكامل:

1. **بلاغ من المبلّغ — لا يحتاج مواد:** الإنشاء → الاستلام → (مدير المشروع → المراقب → الفني) → التنفيذ → اعتماد الانتهاء الصاعد (المراقب → مدير المشروع → المشرف) → **إغلاق مبدئي** → التقييم → **إغلاق نهائي**.
2. **بلاغ من المبلّغ — يحتاج مواد:** يُضاف بعد التعيين مسار: طلب المواد → اعتماد المواد الصاعد → توليد PDF اعتماد المواد → إرسال لمندوب المشتريات → الشراء → ثم التنفيذ والإغلاق.
3. **رصد من المشرف:** المشرف ينشئ الرصد ويختار مدير المشروع، ثم يتبع نفس مسار التنفيذ والإغلاق.
4. **رصد من المراقب:** المراقب يُسند الرصد للفني مباشرة، ثم يصعد الاعتماد للأعلى.

**الإغلاق النهائي التلقائي:** إذا لم يُقيّم المبلّغ خلال المهلة (`EVALUATION_DEADLINE_HOURS`،
افتراضياً ٤٨ ساعة) يُغلق البلاغ نهائياً تلقائياً عبر مهمة دورية. كما يمكن للمبلّغ طلب
**إعادة فتح** البلاغ، ويراجعه المشرف (موافقة = عودة للتنفيذ / رفض = إغلاق نهائي).

---

## التشغيل

### المتطلبات
- Node.js 18+ (تم الاختبار على 22)

### الخطوات

```bash
# 1) تثبيت الحزم
npm install

# 2) إعداد ملف البيئة (انسخ المثال وعدّل القيم حسب الحاجة)
cp .env.example .env

# 3) تعبئة البيانات الافتراضية (المستخدمون، المدن، التصنيفات، بلاغات تجريبية)
npm run seed

# 4) تشغيل الخادم
npm start
```

ثم افتح المتصفح على: **http://localhost:3000**

> يكفي تنفيذ `npm install` ثم `npm run seed` ثم `npm start` لتشغيل النظام كاملاً.

### حسابات الدخول (كلمة المرور للجميع: `123456`)

| الدور | اسم الدخول |
|------|------------|
| المشرف | `a.almalki` |
| مدير المشروع | `a.alnahhas` (و `s.alqahtani`، `f.aldosari`) |
| المراقب | `m.alanazi` (و `m.abdulkarim`، `s.abdo`) |
| الفني | `f.alsubaie` (و `m.alqarni`، `s.alzahrani`، `t.alanazi`) |
| مندوب المشتريات | `s.aldosari` |

جميع المستخدمين يستخدمون البريد `ytuy299@gmail.com` لاستقبال الإشعارات (حسب المطلوب).

---

## إعدادات البيئة (.env)

```
PORT=3000
APP_URL=http://localhost:3000
JWT_SECRET=...            # غيّره في الإنتاج
JWT_EXPIRES=12h
COOKIE_SECURE=false       # true خلف HTTPS

# البريد (Nodemailer)
EMAIL_HOST=smtp.gmail.com
EMAIL_PORT=587
EMAIL_SECURE=false
EMAIL_USER=commainalr@gmail.com
EMAIL_PASS=...            # كلمة مرور تطبيق Gmail
EMAIL_FROM=بوابة الصيانة والنظافة <commainalr@gmail.com>

NOTIFY_OVERRIDE_EMAIL=ytuy299@gmail.com   # توجيه كل الإشعارات لهذا البريد أثناء التجربة
EVALUATION_DEADLINE_HOURS=48
```

> **ملاحظة عن البريد:** يُرسَل البريد بأسلوب "أطلق وانسَ" (fire-and-forget) فلا يُعطّل
> استجابة الـ API أبداً، وأي فشل في SMTP يُسجَّل فقط دون إيقاف النظام. إذا كان منفذ SMTP
> الصادر محجوباً في بيئة التشغيل، تستمر الإشعارات الداخلية بالعمل بشكل طبيعي ويُسجَّل فشل البريد.

---

## بنية المشروع

```
.
├── server.js                # نقطة التشغيل + مهمة الإغلاق التلقائي
├── package.json
├── .env / .env.example
├── data/                    # قاعدة بيانات SQLite (تُنشأ تلقائياً)
├── uploads/                 # مرفقات البلاغات
├── src/
│   ├── db.js                # الاتصال + إنشاء المخطط الكامل
│   ├── seed.js              # تعبئة البيانات الافتراضية
│   ├── lib/
│   │   ├── auth.js          # JWT + bcrypt + الكوكيز
│   │   ├── middleware.js    # حماية + RBAC
│   │   ├── mailer.js        # Nodemailer
│   │   ├── notify.js        # السجل التاريخي + الإشعارات + البريد
│   │   ├── workflow.js      # محرّك الحالات وسلسلة الاعتماد
│   │   ├── pdf.js           # توليد PDF
│   │   ├── arabic.js        # تشكيل النص العربي للـ PDF
│   │   ├── qr.js            # توليد رموز QR
│   │   └── upload.js        # رفع الملفات (multer)
│   ├── routes/
│   │   ├── auth.js          # دخول/خروج/المستخدم الحالي
│   │   ├── reports.js       # البلاغات + كل انتقالات سير العمل + PDF
│   │   ├── users.js         # إدارة المستخدمين
│   │   ├── catalog.js       # المدن/الفروع/المباني/التصنيفات/الوكالات/المقاولون
│   │   ├── notifications.js # الإشعارات الداخلية
│   │   ├── stats.js         # إحصاءات لوحات التحكم
│   │   ├── qr.js            # رموز QR للمباني
│   │   └── public.js        # الرفع عبر QR + التقييم + إعادة الفتح (عام)
│   └── assets/fonts/        # خطوط Amiri/Tajawal للـ PDF
└── public/                  # الواجهة الأمامية كاملة
    ├── assets/              # theme.css, components.css, screens.css, app.js, form-data.js
    ├── login.html
    ├── admin-dashboard.html / pm-dashboard.html / observer-dashboard.html / technician-dashboard.html
    ├── procurement.html
    ├── report-details.html / material-approval.html / material-request.html
    ├── create-report.html / service-order.html        # بوابة المُبلّغ (عامة)
    ├── admin-create.html / observer-create.html        # إنشاء الرصد
    ├── evaluation.html                                 # صفحة التقييم (عامة)
    ├── notifications.html / reports.html / qr-codes.html
    ├── users.html / settings.html                      # إدارة المستخدمين والبيانات الأساسية
    └── request-success.html
```

---

## أبرز واجهات الـ API

> جميع المسارات تحت `/api`. المصادقة عبر كوكي `maint_token` (HttpOnly). التفاصيل في ملفات `src/routes/`.

- `POST /api/auth/login` · `POST /api/auth/logout` · `GET /api/auth/me`
- `GET /api/reports` (مُفلتر حسب الدور) · `GET /api/reports/:id` · `GET /api/reports/:id/pdf`
- انتقالات سير العمل: `/receive` `/assign-pm` `/assign-observer` `/assign-tech` `/materials` `/complete` `/approve` `/reject` `/send-procurement` `/purchase` `/priority` `/status` `/reopen-review`
- `GET /api/stats/dashboard` · `GET /api/notifications` · `GET /api/qr/buildings`
- `GET/POST/PUT/DELETE /api/users` · `/api/catalog/*` (المدن، الفروع، المباني، التصنيفات، الوكالات، المقاولون)
- عام (بدون دخول): `GET /api/public/qr/:token` · `POST /api/public/reports` · `GET/POST /api/public/evaluation/:token`

---

## الميزات المنجزة

- [x] قاعدة بيانات كاملة بجميع الجداول والعلاقات والفهارس
- [x] REST APIs لكل الوظائف
- [x] Middleware للحماية والصلاحيات (RBAC) لكل دور
- [x] تسجيل دخول/خروج عبر JWT + HttpOnly Cookies
- [x] نظام إشعارات داخلية + شارات حيّة في القائمة
- [x] إرسال بريد إلكتروني عبر Nodemailer (قراءة الإعدادات من `.env`)
- [x] سجل تاريخي كامل لكل حركة على البلاغ (Timeline)
- [x] توليد PDF لأمر العمل واعتماد المواد (عربي مشكَّل + QR)
- [x] توليد رموز QR لكل مبنى ورفع البلاغات عبرها
- [x] لوحة تحكم مخصّصة لكل دور بإحصاءات حيّة
- [x] صفحة تفاصيل البلاغ مع المسار الزمني والإجراءات حسب الدور
- [x] صفحة التقييم + الإغلاق النهائي التلقائي + طلب إعادة الفتح
- [x] صفحة الإشعارات · إدارة المستخدمين · إدارة المدن والفروع والتصنيفات والوكالات
- [x] Seeder للبيانات الافتراضية
- [x] RTL كامل · Responsive · Dark/Light · خط Tajawal

---

## ملاحظات للإنتاج
- غيّر `JWT_SECRET` إلى قيمة عشوائية طويلة، واضبط `COOKIE_SECURE=true` خلف HTTPS.
- احذف/عطّل `NOTIFY_OVERRIDE_EMAIL` ليصل البريد لكل مستخدم على بريده الفعلي.
- استخدم كلمة مرور تطبيق Gmail (App Password) في `EMAIL_PASS`.
- لإعادة ضبط البيانات: `npm run seed` (يعيد البناء من الصفر).
