/* ============================================================
   form-data.js — shared data + dynamic wiring for request forms
   (agencies → departments, main category → sub-category)
   Loaded after app.js on create-report.html & service-order.html
   ============================================================ */

/* ---------- Agencies & their departments ---------- */
const AGENCIES = [
  'مركز الاستراتيجية',
  'الإدارة العامة للمراجعة الداخلية',
  'وكالة خدمات الحجاج والمعتمرين',
  'وكالة التعاون الدولي',
  'مكتب معالي الوزير',
  'مكتب معالي النائب',
  'وكالة شؤون العمرة',
  'وكالة شؤون الحج',
  'وكالة الخدمات المشتركة',
  'وكالة التخطيط والتحول الرقمي',
  'مركز الامتثال',
  'وكالة شؤون الزيارة',
  'الإدارة العامة للشؤون القانونية'
];

const DEPARTMENTS = {
  'مركز الاستراتيجية': ['إدارة التخطيط الاستراتيجي', 'إدارة الأداء المؤسسي', 'إدارة المشاريع'],
  'الإدارة العامة للمراجعة الداخلية': ['إدارة المراجعة المالية', 'إدارة مراجعة الالتزام', 'إدارة المخاطر'],
  'وكالة خدمات الحجاج والمعتمرين': ['إدارة خدمات الحجاج', 'إدارة خدمات المعتمرين', 'إدارة الإرشاد والتوعية'],
  'وكالة التعاون الدولي': ['إدارة الاتفاقيات الدولية', 'إدارة المنظمات الدولية', 'إدارة العلاقات الخارجية'],
  'مكتب معالي الوزير': ['إدارة مكتب الوزير', 'إدارة الاتصال المؤسسي'],
  'مكتب معالي النائب': ['إدارة مكتب النائب', 'إدارة المتابعة'],
  'وكالة شؤون العمرة': ['إدارة تصاريح العمرة', 'إدارة شركات العمرة', 'إدارة الرقابة الميدانية'],
  'وكالة شؤون الحج': ['إدارة تصاريح الحج', 'إدارة مؤسسات الطوافة', 'إدارة المخيمات'],
  'وكالة الخدمات المشتركة': ['إدارة الصيانة', 'إدارة التشغيل', 'إدارة النظافة'],
  'وكالة التخطيط والتحول الرقمي': ['إدارة التطبيقات', 'إدارة البنية التقنية', 'إدارة البيانات'],
  'مركز الامتثال': ['إدارة الالتزام', 'إدارة الحوكمة', 'إدارة السياسات والإجراءات'],
  'وكالة شؤون الزيارة': ['إدارة تصاريح الزيارة', 'إدارة التنظيم', 'إدارة الرقابة'],
  'الإدارة العامة للشؤون القانونية': ['إدارة العقود', 'إدارة التقاضي', 'إدارة الاستشارات القانونية'],
  'أخرى': []
};

/* ---------- Categories — Maintenance report (رفع بلاغ) ---------- */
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
  'أخرى': []
};

/* ---------- Categories — Service work order (أمر عمل خدمة) ---------- */
const SERVICE_CATEGORIES = {
  'نقل أثاث': ['نقل مكاتب', 'نقل كراسي', 'نقل أجهزة ومعدات', 'إخلاء مكتب'],
  'تجهيز قاعات': ['تجهيز قاعة اجتماعات', 'تجهيز قاعة تدريب', 'إعداد الطاولات', 'تجهيز الصوتيات والعرض'],
  'دعم الفعاليات': ['تجهيز منصة', 'تجهيز استقبال', 'دعم لوجستي للفعالية', 'توفير مقاعد إضافية'],
  'إعادة ترتيب المكاتب': ['إعادة توزيع المكاتب', 'تغيير تخطيط المساحة', 'فصل مساحات العمل', 'دمج مكاتب'],
  'تركيب لوحات وإرشادات': ['تركيب لوحة إرشادية', 'لوحة أقسام', 'لافتة باب', 'لوحة خارجية'],
  'خدمات تشغيلية': ['فتح وإغلاق المرافق', 'تشغيل التكييف قبل الدوام', 'خدمة استقبال', 'مناوبة تشغيل'],
  'خدمات لوجستية': ['توصيل مستلزمات', 'استلام شحنات', 'تخزين', 'نقل بين المباني'],
  'أخرى': []
};

/* ---------- Helpers ---------- */
function fillSelect(sel, items, placeholder) {
  if (!sel) return;
  sel.innerHTML = '';
  const ph = document.createElement('option');
  ph.value = ''; ph.textContent = placeholder; ph.disabled = true; ph.selected = true;
  sel.appendChild(ph);
  items.forEach(txt => {
    const o = document.createElement('option');
    o.value = txt; o.textContent = txt;
    sel.appendChild(o);
  });
}

/* toggle a manual "other" text field next to a select */
function toggleOther(select, otherField) {
  if (!otherField) return;
  const show = select.value === 'أخرى';
  otherField.style.display = show ? '' : 'none';
  const inp = otherField.querySelector('input');
  if (inp) inp.required = show;
}

/* ---------- Wire the whole form ---------- */
function wireRequestForm(categories) {
  const agency   = document.getElementById('agency');
  const dept     = document.getElementById('department');
  const deptOther= document.getElementById('departmentOther');
  const catMain  = document.getElementById('catMain');
  const catSub   = document.getElementById('catSub');
  const catSubOther = document.getElementById('catSubOther');

  // Agencies
  fillSelect(agency, AGENCIES, 'اختر الوكالة');
  fillSelect(dept, [], 'اختر الإدارة');
  fillSelect(catMain, Object.keys(categories), 'اختر التصنيف الرئيسي');
  fillSelect(catSub, [], 'اختر التصنيف الفرعي');

  // Agency → departments (with an "أخرى" option on the department)
  agency && agency.addEventListener('change', () => {
    const list = (DEPARTMENTS[agency.value] || []).slice();
    list.push('أخرى');
    fillSelect(dept, list, 'اختر الإدارة');
    if (deptOther) deptOther.style.display = 'none';
  });

  // Department "أخرى" → manual input
  dept && dept.addEventListener('change', () => {
    if (deptOther) deptOther.style.display = (dept.value === 'أخرى') ? '' : 'none';
  });

  // Main category → sub-category
  catMain && catMain.addEventListener('change', () => {
    const subs = categories[catMain.value] || [];
    if (catMain.value === 'أخرى' || subs.length === 0) {
      catSub.parentElement.style.display = 'none';
      if (catSubOther) { catSubOther.style.display = ''; const i = catSubOther.querySelector('input'); if (i) i.required = true; }
    } else {
      catSub.parentElement.style.display = '';
      fillSelect(catSub, subs, 'اختر التصنيف الفرعي');
      if (catSubOther) catSubOther.style.display = 'none';
    }
  });
}
