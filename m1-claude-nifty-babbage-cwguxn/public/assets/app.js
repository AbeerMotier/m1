/* ============================================================
   app.js — الواجهة المشتركة: الأيقونات، الجلسة، الـ API،
   القوائم الجانبية، السمة، والتفاعلات.
   ============================================================ */

/* ---------- Soft-filled icon set (inline SVG) ---------- */
const ICONS = {
  grid: '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="3" y="3" width="8" height="8" rx="2.4"/><rect x="13" y="3" width="8" height="8" rx="2.4" opacity=".55"/><rect x="3" y="13" width="8" height="8" rx="2.4" opacity=".55"/><rect x="13" y="13" width="8" height="8" rx="2.4"/></svg>',
  plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
  ticket: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M4 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v3a2 2 0 0 0 0 4v3a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-3a2 2 0 0 0 0-4V6Z"/><path d="M14 4v16" stroke="var(--surface)" stroke-width="1.6" stroke-dasharray="2 2" opacity=".9"/></svg>',
  clipboard: '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="5" y="4" width="14" height="17" rx="3"/><rect x="9" y="2.5" width="6" height="4" rx="1.6" fill="var(--surface)" opacity=".85"/><path d="M8.5 11h7M8.5 14.5h7M8.5 18h4" stroke="var(--surface)" stroke-width="1.5" stroke-linecap="round"/></svg>',
  users: '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="9" cy="8" r="3.4"/><path d="M3 19a6 6 0 0 1 12 0Z"/><circle cx="17" cy="8.5" r="2.7" opacity=".55"/><path d="M14.5 19a5.5 5.5 0 0 1 7.5-5.1" opacity=".55"/></svg>',
  wrench: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M21 6.5a4.5 4.5 0 0 1-6 4.24l-6 6a2.1 2.1 0 0 1-3-3l6-6A4.5 4.5 0 0 1 18.5 2l-2.6 2.6 1.5 1.5L20 3.5c.6.9 1 1.9 1 3Z"/></svg>',
  box: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2.5 21 7v10l-9 4.5L3 17V7l9-4.5Z"/><path d="M3 7l9 4.5L21 7M12 11.5V21" stroke="var(--surface)" stroke-width="1.4" fill="none" opacity=".85"/></svg>',
  check2: '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="12" r="9"/><path d="M8 12.4l2.6 2.6L16 9.5" stroke="var(--surface)" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  qr: '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="3" y="3" width="7" height="7" rx="1.6"/><rect x="14" y="3" width="7" height="7" rx="1.6"/><rect x="3" y="14" width="7" height="7" rx="1.6"/><rect x="5" y="5" width="3" height="3" rx=".6" fill="var(--surface)"/><rect x="16" y="5" width="3" height="3" rx=".6" fill="var(--surface)"/><rect x="5" y="16" width="3" height="3" rx=".6" fill="var(--surface)"/><rect x="14" y="14" width="3" height="3" rx="1"/><rect x="19" y="14" width="2" height="2" rx=".6"/><rect x="14" y="19" width="2" height="2" rx=".6"/><rect x="18" y="18" width="3" height="3" rx="1"/></svg>',
  bell: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2.5a6 6 0 0 0-6 6c0 4-1.5 5.5-2 6.5h16c-.5-1-2-2.5-2-6.5a6 6 0 0 0-6-6Z"/><path d="M9.5 18a2.5 2.5 0 0 0 5 0Z"/></svg>',
  chart: '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="3" y="4" width="18" height="17" rx="3" opacity=".18"/><rect x="6.5" y="12" width="2.6" height="5.5" rx="1.2"/><rect x="10.7" y="9" width="2.6" height="8.5" rx="1.2"/><rect x="14.9" y="6.5" width="2.6" height="11" rx="1.2"/></svg>',
  search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.2-3.2"/></svg>',
  sun: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4.2" fill="currentColor" stroke="none"/><path d="M12 2v2.5M12 19.5V22M4.2 4.2l1.8 1.8M18 18l1.8 1.8M2 12h2.5M19.5 12H22M4.2 19.8 6 18M18 6l1.8-1.8"/></svg>',
  moon: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5Z"/></svg>',
  filter: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"><path d="M3 5h18l-7 8v5l-4 2v-7L3 5Z"/></svg>',
  download: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12M7 11l5 5 5-5M4 20h16"/></svg>',
  arrow: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 6l-6 6 6 6"/></svg>',
  arrowL: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 6l6 6-6 6"/></svg>',
  pin: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2a7 7 0 0 0-7 7c0 5 7 13 7 13s7-8 7-13a7 7 0 0 0-7-7Z"/><circle cx="12" cy="9" r="2.6" fill="var(--surface)"/></svg>',
  building: '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="4" y="3" width="11" height="18" rx="2"/><rect x="15" y="8" width="6" height="13" rx="2" opacity=".55"/><path d="M7 7h2M11 7h1M7 11h2M11 11h1M7 15h2M11 15h1" stroke="var(--surface)" stroke-width="1.5" stroke-linecap="round"/></svg>',
  layers: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 3 3 8l9 5 9-5-9-5Z"/><path d="m3 13 9 5 9-5M3 16.5l9 5 9-5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" opacity=".5"/></svg>',
  clock: '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2" stroke="var(--surface)" stroke-width="1.9" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  mail: '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="3" y="5" width="18" height="14" rx="3"/><path d="m4 8 8 5 8-5" fill="none" stroke="var(--surface)" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  lock: '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="4.5" y="10" width="15" height="11" rx="3"/><path d="M8 10V7.5a4 4 0 0 1 8 0V10" fill="none" stroke="currentColor" stroke-width="2.1"/><circle cx="12" cy="15" r="1.8" fill="var(--surface)"/></svg>',
  user: '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="8.5" r="4"/><path d="M4.5 20a7.5 7.5 0 0 1 15 0Z"/></svg>',
  eye: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3" fill="currentColor"/></svg>',
  eyeOff: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M2 12s3.5-7 10-7c1.6 0 3 .4 4.3 1M22 12s-3.5 7-10 7c-1.6 0-3-.4-4.3-1"/><path d="M9.5 9.5a3.5 3.5 0 0 0 5 5M3 3l18 18"/></svg>',
  logout: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M14 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h8M16 8l4 4-4 4M20 12H10"/></svg>',
  menu: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M4 7h16M4 12h16M4 17h16"/></svg>',
  paperclip: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 11l-8.5 8.5a5 5 0 0 1-7-7L13 4a3.3 3.3 0 0 1 4.7 4.7l-8.5 8.5a1.7 1.7 0 0 1-2.3-2.3l7.8-7.8"/></svg>',
  trash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2M6 7l1 13a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-13"/></svg>',
  send: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M21.5 12 3 4l3 8-3 8 18.5-8Z"/><path d="M6 12h7" stroke="var(--surface)" stroke-width="1.6" stroke-linecap="round"/></svg>',
  star: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 17l-5.2 2.6 1-5.8L3.5 9.7l5.9-.9L12 3.5Z"/></svg>',
  logo: '<svg viewBox="0 0 24 24" fill="none"><path d="M12 2.5 20 7v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V7l8-4.5Z" fill="#fff" opacity=".95"/><path d="M8.5 12.2l2.4 2.4 4.6-4.8" stroke="var(--green-600)" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
};
function icon(name){ return ICONS[name] || ''; }

/* ============================================================
   عميل الـ API + الجلسة
   ============================================================ */
const API_BASE = '/api';
async function api(path, opts = {}) {
  const o = Object.assign({ credentials: 'same-origin', headers: {} }, opts);
  if (o.body && !(o.body instanceof FormData)) {
    o.headers['Content-Type'] = 'application/json';
    o.body = JSON.stringify(o.body);
  }
  const res = await fetch(API_BASE + path, o);
  let data = null;
  try { data = await res.json(); } catch (e) { data = null; }
  if (res.status === 401 && !path.startsWith('/auth/me')) {
    location.href = 'login.html';
    throw new Error('unauthorized');
  }
  if (!res.ok) {
    const err = new Error((data && data.error) || 'حدث خطأ');
    err.status = res.status; err.data = data;
    throw err;
  }
  return data;
}

let CURRENT_USER = null;
const Auth = {
  async me() {
    if (CURRENT_USER) return CURRENT_USER;
    try {
      const d = await api('/auth/me');
      CURRENT_USER = d.user;
      return CURRENT_USER;
    } catch (e) { return null; }
  },
  async logout() {
    try { await api('/auth/logout', { method: 'POST' }); } catch (e) {}
    location.href = 'login.html';
  },
};

/* تحويل الأرقام إلى أرقام عربية */
const AR_DIGITS = ['٠','١','٢','٣','٤','٥','٦','٧','٨','٩'];
function toAr(n){ return String(n == null ? '' : n).replace(/[0-9]/g, d => AR_DIGITS[+d]); }

/* تنسيق التاريخ بصيغة عربية مقروءة */
const AR_MONTHS = ['يناير','فبراير','مارس','أبريل','مايو','يونيو','يوليو','أغسطس','سبتمبر','أكتوبر','نوفمبر','ديسمبر'];
function asDate(iso){ return new Date(iso.includes('T') ? iso : iso.replace(' ','T') + 'Z'); }
function fmtDate(iso){
  if(!iso) return '—';
  const d = asDate(iso);
  if(isNaN(d)) return iso;
  let h = d.getHours(), m = d.getMinutes();
  const am = h < 12 ? 'ص' : 'م';
  h = h % 12 || 12;
  return `${toAr(d.getDate())} ${AR_MONTHS[d.getMonth()]} ${toAr(d.getFullYear())} · ${toAr(h)}:${toAr(String(m).padStart(2,'0'))} ${am}`;
}
function fmtTime(iso){
  if(!iso) return '—';
  const d = asDate(iso); if(isNaN(d)) return iso;
  let h=d.getHours(), m=d.getMinutes(); const am=h<12?'ص':'م'; h=h%12||12;
  return `${toAr(h)}:${toAr(String(m).padStart(2,'0'))} ${am}`;
}
function timeAgo(iso){
  if(!iso) return '';
  const d = asDate(iso);
  const sec = Math.floor((Date.now() - d) / 1000);
  if(sec < 60) return 'الآن';
  if(sec < 3600) return 'قبل ' + toAr(Math.floor(sec/60)) + ' د';
  if(sec < 86400) return 'قبل ' + toAr(Math.floor(sec/3600)) + ' ساعة';
  if(sec < 172800) return 'أمس';
  return 'قبل ' + toAr(Math.floor(sec/86400)) + ' يوم';
}

/* خرائط التسميات والشارات */
const STATUS = {
  new:['b-new','جديد'], received:['b-received','تم الاستلام'], progress:['b-progress','قيد التنفيذ'],
  pending:['b-pending','بانتظار الاعتماد'], done:['b-done','منتهي'], closed:['b-closed','مغلق'], rejected:['b-rejected','مرفوض'],
  price_pending:['b-pending','بانتظار اعتماد الأسعار'], exec_pending:['b-pending','بانتظار اعتماد التنفيذ'],
  price_rejected:['b-rejected','تم الرفض'],
};
const PRIORITY = { urgent:['p-urgent','عاجلة'], high:['p-high','عالية'], med:['p-med','متوسطة'], low:['p-low','منخفضة'] };
const TYPE = { report:['tb-report','تصحيحي - بلاغ'], service:['tb-service','طلب خدمة'], sup:['tb-sup','تصحيحي - مشرف'], obs:['tb-obs','تصحيحي - مراقب'], dev:['tb-dev','رصد أعمال تطوير'] };
function badge(map, key){ const v = map[key] || ['b-new', key]; return `<span class="badge ${v[0]}"><span class="d"></span>${v[1]}</span>`; }
function typeBadge(t){ const v = TYPE[t] || ['tb-report', t]; return `<span class="tb ${v[0]}">${v[1]}</span>`; }
function initials(name){ return (name||'').replace('م. ','').split(' ').slice(0,2).map(w=>w[0]||'').join(' '); }

/* ============================================================
   قاموس الترجمة عربي → إنجليزي (تصنيفات/مهام/مواقع/قيم)
   يُستخدم في ترجمة حقل «المهمة» وتفاصيل البلاغ عند تبديل اللغة.
   enTerm(ar): يُرجع الترجمة الإنجليزية إن وُجدت وإلا النص الأصلي.
   ============================================================ */
const TERMS_EN = {
  // ---- تصنيفات البلاغات الرئيسية ----
  'أثاث وديكور':'Furniture & Decor','ترميم':'Restoration','تسريبات':'Leaks','تكييف':'Air Conditioning',
  'دهان':'Painting','سباكة':'Plumbing','كهرباء':'Electrical','مصاعد':'Elevators',
  'ميكانيكا وأجهزة':'Mechanical & Equipment','نباتات':'Landscaping','نظام الإطفاء والحريق':'Fire & Firefighting System',
  'المولدات الاحتياطية':'Backup Generators','توريد مياه':'Water Supply','تنظيف وتعقيم':'Cleaning & Sanitization',
  'مكافحة الحشرات والقوارض':'Pest & Rodent Control',
  // ---- تصنيفات الخدمات ----
  'نقل أثاث':'Furniture Moving','تجهيز قاعات':'Halls Setup','دعم الفعاليات':'Event Support',
  'إعادة ترتيب المكاتب':'Office Rearrangement','تركيب لوحات وإرشادات':'Signage Installation',
  'خدمات تشغيلية':'Operational Services','خدمات لوجستية':'Logistics Services',
  // ---- التصنيفات الفرعية / المهام ----
  'تلف أثاث':'Furniture damage','إصلاح كرسي أو مكتب':'Chair/desk repair','استبدال قطعة أثاث':'Furniture replacement','تركيب رفوف أو خزائن':'Shelf/cabinet installation',
  'تشققات في الجدران':'Wall cracks','تلف الأرضيات':'Floor damage','إصلاح الأسقف':'Ceiling repair','ترميم الواجهات':'Facade restoration',
  'تسرب مياه من السقف':'Ceiling water leak','تسرب في دورات المياه':'Restroom leak','تسرب من الخزان':'Tank leak','تسرب في المواسير':'Pipe leak',
  'توقف المكيف عن العمل':'AC not working','صيانة برودة التكييف':'AC cooling maintenance','صيانة قطع أجهزة التكييف':'AC parts maintenance','طلب تنظيف أجهزة التكييف':'AC cleaning request',
  'إعادة دهان الجدران':'Wall repainting','تقشّر الدهان':'Paint peeling','دهان الأبواب':'Door painting','معالجة الرطوبة قبل الدهان':'Moisture treatment before painting',
  'انسداد المجاري':'Drain blockage','تسريب الحنفيات':'Faucet leak','تعطل السيفون':'Toilet flush failure','تركيب أو استبدال خلاط':'Mixer install/replace',
  'انقطاع التيار الكهربائي':'Power outage','تعطل الإنارة':'Lighting failure','مشكلة في المقابس':'Socket issue','عطل في اللوحة الكهربائية':'Electrical panel fault',
  'توقف المصعد عن العمل':'Elevator out of service','عطل في الأبواب':'Door fault','صوت أو اهتزاز غير طبيعي':'Abnormal noise/vibration','صيانة دورية للمصعد':'Elevator routine maintenance',
  'عطل في المضخات':'Pump fault','عطل في المحركات':'Motor fault','صيانة المعدات':'Equipment maintenance','اهتزاز غير طبيعي':'Abnormal vibration',
  'ري الحدائق':'Garden irrigation','تقليم الأشجار':'Tree pruning','استبدال نباتات تالفة':'Replace damaged plants','تسميد ومكافحة':'Fertilizing & pest control',
  'عطل في الطفايات':'Extinguisher fault','عطل في إنذار الحريق':'Fire alarm fault','صيانة الرشاشات':'Sprinkler maintenance','فحص دوري للنظام':'Routine system inspection',
  'عطل في المولد':'Generator fault','نقص الوقود':'Low fuel','صيانة دورية':'Routine maintenance','فحص البطاريات':'Battery inspection',
  'انقطاع المياه':'Water outage','ضعف ضغط المياه':'Low water pressure','تلوث المياه':'Water contamination','تعبئة الخزان':'Tank refill',
  'تنظيف عام':'General cleaning','تعقيم دورات المياه':'Restroom sanitization','إزالة النفايات':'Waste removal','تنظيف الواجهات الزجاجية':'Glass facade cleaning',
  'مكافحة الحشرات':'Insect control','مكافحة القوارض':'Rodent control','رش دوري وقائي':'Preventive periodic spraying','معالجة الأعشاش':'Nest treatment',
  'نقل مكاتب':'Desk moving','نقل كراسي':'Chair moving','نقل أجهزة ومعدات':'Equipment moving','إخلاء مكتب':'Office clearance',
  'تجهيز قاعة اجتماعات':'Meeting room setup','تجهيز قاعة تدريب':'Training room setup','إعداد الطاولات':'Table arrangement','تجهيز الصوتيات والعرض':'Audio & display setup',
  'تجهيز منصة':'Stage setup','تجهيز استقبال':'Reception setup','دعم لوجستي للفعالية':'Event logistics support','توفير مقاعد إضافية':'Extra seating',
  'إعادة توزيع المكاتب':'Desk redistribution','تغيير تخطيط المساحة':'Space layout change','فصل مساحات العمل':'Workspace separation','دمج مكاتب':'Desk merging',
  'تركيب لوحة إرشادية':'Guide sign installation','لوحة أقسام':'Department sign','لافتة باب':'Door sign','لوحة خارجية':'Exterior sign',
  'فتح وإغلاق المرافق':'Facility open/close','تشغيل التكييف قبل الدوام':'Pre-shift AC operation','خدمة استقبال':'Reception service','مناوبة تشغيل':'Operations shift',
  'توصيل مستلزمات':'Supplies delivery','استلام شحنات':'Shipment receiving','تخزين':'Storage','نقل بين المباني':'Inter-building transport',
  // ---- المدن ----
  'مكة المكرمة':'Makkah','الرياض':'Riyadh','جدة':'Jeddah','الدمام':'Dammam','المدينة المنورة':'Madinah',
  // ---- الأدوار ----
  'الدور الأول':'1st Floor','الدور الثاني':'2nd Floor','الدور الثالث':'3rd Floor','السطح':'Roof','القبو':'Basement',
};
function enTerm(ar){
  if(ar == null) return ar;
  const s = String(ar).trim();
  if(TERMS_EN[s]) return TERMS_EN[s];
  // ترجمة أنماط شائعة للمباني والأدوار: «مبنى ٨» → «Building 8»
  const mBld = s.match(/^مبنى\s+(.+)$/);
  if(mBld) return 'Building ' + mBld[1].replace(/[٠-٩]/g, d=>'٠١٢٣٤٥٦٧٨٩'.indexOf(d));
  return ar;
}

/* ---------- Role model — كل دور يرى قائمته الخاصة ---------- */
const ROLES = {
  admin: {
    title:'فريق الإشراف', avatar:'g2', home:'admin-dashboard.html',
    nav:[
      { sec:'الإشراف', items:[
        { key:'admin', label:'لوحة التحكم', icon:'grid', href:'admin-dashboard.html' },
        { key:'create', label:'رصد حالة جديدة', icon:'plus', href:'admin-create.html' },
        { key:'dev-create', label:'رصد أعمال تطوير', icon:'building', href:'dev-create.html' },
        { key:'preventive', label:'الصيانة الوقائية', icon:'clock', href:'preventive.html' },
      ]},
      { sec:'الإدارة', items:[
        { key:'users', label:'إدارة المستخدمين', icon:'users', href:'users.html' },
        { key:'settings', label:'المدن والتصنيفات', icon:'building', href:'settings.html' },
      ]},
      { sec:'التحليلات والأدوات', items:[
        { key:'reports', label:'التقارير', icon:'chart', href:'reports.html' },
        { key:'qr', label:'رموز QR', icon:'qr', href:'qr-codes.html' },
        { key:'notif', label:'الإشعارات', icon:'bell', href:'notifications.html', badgeKey:'notif' },
      ]},
    ],
  },
  pm: {
    title:'مدير المشروع', avatar:'g4', home:'pm-dashboard.html',
    nav:[
      { sec:'مهامّي', items:[
        { key:'pm', label:'لوحة التحكم', icon:'grid', href:'pm-dashboard.html' },
        { key:'pm-dev-create', label:'رصد أعمال تطوير', icon:'building', href:'pm-dev-create.html' },
      ]},
      { sec:'عام', items:[
        { key:'notif', label:'الإشعارات', icon:'bell', href:'notifications.html', badgeKey:'notif' },
      ]},
    ],
  },
  observer: {
    title:'مراقب ميداني', avatar:'g3', home:'observer-dashboard.html',
    nav:[
      { sec:'مهامّي', items:[
        { key:'observer', label:'البلاغات المُسندة', icon:'users', href:'observer-dashboard.html' },
        { key:'observe-create', label:'رصد جديد', icon:'plus', href:'observer-create.html' },
      ]},
      { sec:'عام', items:[
        { key:'notif', label:'الإشعارات', icon:'bell', href:'notifications.html', badgeKey:'notif' },
      ]},
    ],
  },
  engineer: {
    title:'مهندس', avatar:'g4', home:'engineer-dashboard.html',
    nav:[
      { sec:'مهامّي', items:[
        { key:'engineer', label:'لوحة التحكم', icon:'grid', href:'engineer-dashboard.html' },
      ]},
      { sec:'عام', items:[
        { key:'notif', label:'الإشعارات', icon:'bell', href:'notifications.html', badgeKey:'notif' },
      ]},
    ],
  },
  tech: {
    title:'فني', avatar:'', home:'technician-dashboard.html',
    nav:[
      { sec:'مهامّي', items:[
        { key:'tech', label:'لوحة التحكم', icon:'grid', href:'technician-dashboard.html' },
      ]},
      { sec:'عام', items:[
        { key:'notif', label:'الإشعارات', icon:'bell', href:'notifications.html', badgeKey:'notif' },
      ]},
    ],
  },
  procure: {
    title:'مندوب المشتريات', avatar:'g4', home:'procurement.html',
    nav:[
      { sec:'مهامّي', items:[
        { key:'procure', label:'الطلبات الواردة', icon:'box', href:'procurement.html', badgeKey:'procure' },
      ]},
      { sec:'عام', items:[
        { key:'notif', label:'الإشعارات', icon:'bell', href:'notifications.html', badgeKey:'notif' },
      ]},
    ],
  },
};

function getRole(){ return CURRENT_USER ? CURRENT_USER.role : 'admin'; }

/* ============================================================
   التهيئة: يتحقق من الجلسة والصلاحية ثم يرسم الهيكل
   boot({ role, active, breadcrumb, search }, async (user)=>{...})
   role='auto' للصفحات المشتركة (تتبنّى دور المستخدم)
   ============================================================ */
async function boot(opts, onReady){
  const user = await Auth.me();
  if(!user){ location.href = 'login.html'; return; }

  // التحكم في الصلاحيات
  if(opts.role && opts.role !== 'auto' && opts.role !== user.role){
    location.href = (ROLES[user.role] || ROLES.admin).home;
    return;
  }
  renderShell({ active: opts.active, breadcrumb: opts.breadcrumb || [], actions: opts.actions || '', search: opts.search !== false });
  refreshBadges();
  if(onReady){ try { await onReady(user); } catch(e){ console.error(e); if(e.message && e.message!=='unauthorized') toast(e.message); } }
}

/* ---------- Sidebar + Topbar ---------- */
function renderShell(opts){
  const role = getRole();
  const user = CURRENT_USER || {};
  const { active, breadcrumb=[], actions='', search=true } = opts || {};
  const R = ROLES[role] || ROLES.admin;
  const ini = initials(user.name);
  const sb = document.querySelector('#sidebar');
  const tb = document.querySelector('#topbar');
  if (sb){
    sb.innerHTML = `
      <a class="sb-brand" href="${R.home}">
        <span class="logo-mark">${icon('logo')}</span>
        <span class="b-text"><b>صِيانة</b><span>${user.title || R.title}</span></span>
      </a>
      ${R.nav.map(g=>`
        <div class="sb-section">${g.sec}</div>
        <div class="nav-group">
          ${g.items.map(it=>`
            <a class="nav-link ${it.key===active?'active':''}" href="${it.href}">
              ${icon(it.icon)}<span>${it.label}</span>
              ${it.badgeKey?`<span class="badge-count num" data-badge="${it.badgeKey}" style="display:none"></span>`:''}
            </a>`).join('')}
        </div>`).join('')}
      <div class="sb-user">
        <span class="avatar ${R.avatar}" style="width:38px;height:38px">${ini}</span>
        <span class="u-text"><b>${user.name||''}</b><span>${user.title||R.title}</span></span>
        <button class="icon-btn" id="logoutBtn" title="تسجيل الخروج" style="margin-inline-start:auto">${icon('logout')}</button>
      </div>`;
  }
  if (tb){
    const crumbs = [user.title || R.title, ...breadcrumb];
    tb.innerHTML = `
      <button class="icon-btn" id="toggleSb" title="طي القائمة">${icon('menu')}</button>
      <nav class="breadcrumb">
        ${crumbs.map((c,i)=> i===crumbs.length-1 ? `<b>${c}</b>` : `<span>${c}</span><span class="sep">/</span>`).join('')}
      </nav>
      ${search?`<div class="search-box">${icon('search')}<input placeholder="ابحث…"></div>`:''}
      <div style="margin-inline-start:auto;display:flex;gap:10px;align-items:center">
        ${actions}
        <button class="icon-btn" id="themeBtn" title="الوضع الليلي">${icon('moon')}</button>
        <a class="icon-btn" href="notifications.html" title="الإشعارات">${icon('bell')}<span class="dot" data-badge-dot style="display:none"></span></a>
        <span class="avatar ${R.avatar}" style="width:40px;height:40px">${ini}</span>
      </div>`;
  }
  const tBtn = document.querySelector('#themeBtn');
  if (tBtn) tBtn.addEventListener('click', toggleTheme);
  const sbBtn = document.querySelector('#toggleSb');
  if (sbBtn) sbBtn.addEventListener('click', ()=> document.querySelector('.app')?.classList.toggle('collapsed'));
  const lo = document.querySelector('#logoutBtn');
  if (lo) lo.addEventListener('click', ()=> Auth.logout());
  syncThemeIcon();
}

/* يحدّث شارات القائمة */
async function refreshBadges(){
  try {
    const [stats, notif] = await Promise.all([
      api('/stats/dashboard').catch(()=>null),
      api('/notifications/count').catch(()=>({unread:0})),
    ]);
    const set = (key, val) => {
      document.querySelectorAll(`[data-badge="${key}"]`).forEach(el=>{
        if(val>0){ el.textContent = toAr(val); el.style.display=''; } else { el.style.display='none'; }
      });
    };
    if(notif){ set('notif', notif.unread);
      document.querySelectorAll('[data-badge-dot]').forEach(el=> el.style.display = notif.unread>0?'':'none'); }
    if(stats){
      set('materials', (stats.awaiting_my_approval||0));
      set('procure', (stats.materials ? (stats.materials.purchasing||0) : 0));
    }
  } catch(e){}
}

/* ---------- Reporter portal — light TOP navbar ---------- */
function renderReporterNav(){
  const el = document.querySelector('#portalnav');
  if (!el) return;
  el.innerHTML = `
    <a class="pn-brand" href="create-report.html">
      <span class="pn-mark">${icon('logo')}</span>
      <span class="pn-text"><b>صِيانة</b><span>بوابة المُبلّغ</span></span>
    </a>
    <div class="pn-right">
      <button class="icon-btn" id="themeBtn" title="الوضع الليلي">${icon('moon')}</button>
    </div>`;
  const tBtn = document.querySelector('#themeBtn');
  if (tBtn) tBtn.addEventListener('click', toggleTheme);
  syncThemeIcon();
}

/* ---------- Theme ---------- */
function applyTheme(t){ document.documentElement.setAttribute('data-theme', t); try{ localStorage.setItem('maint-theme', t);}catch(e){} syncThemeIcon(); }
function toggleTheme(){ const cur = document.documentElement.getAttribute('data-theme')==='dark'?'light':'dark'; applyTheme(cur); }
function syncThemeIcon(){ const b=document.querySelector('#themeBtn'); if(!b)return; const d=document.documentElement.getAttribute('data-theme')==='dark'; b.innerHTML=icon(d?'sun':'moon'); }
(function initTheme(){ try{ const s=localStorage.getItem('maint-theme'); if(s) document.documentElement.setAttribute('data-theme', s);}catch(e){} })();

/* ---------- Toast ---------- */
function toast(msg){
  let t=document.createElement('div'); t.className='toast'; t.textContent=msg;
  t.style.cssText='position:fixed;bottom:26px;left:50%;transform:translateX(-50%) translateY(20px);background:var(--green-700);color:#fff;padding:13px 22px;border-radius:13px;font-weight:700;font-size:14px;box-shadow:var(--sh-lg);z-index:200;opacity:0;transition:all .3s var(--ease);max-width:90vw;text-align:center';
  document.body.appendChild(t);
  requestAnimationFrame(()=>{ t.style.opacity='1'; t.style.transform='translateX(-50%) translateY(0)';});
  setTimeout(()=>{ t.style.opacity='0'; t.style.transform='translateX(-50%) translateY(20px)'; setTimeout(()=>t.remove(),300);},2600);
}

/* ---------- Modal helpers ---------- */
function openModal(id){ const m=document.getElementById(id); if(m){ m.classList.add('open'); document.body.style.overflow='hidden'; } }
function closeModal(el){ const m=el && el.closest?el.closest('.modal-overlay'):document.getElementById(el); if(m){ m.classList.remove('open'); document.body.style.overflow=''; } }

/* ---------- نافذة تأكيد منبثقة (Promise) — بديل أنيق لـ confirm() ----------
   confirm({ title, message, confirmText, cancelText, danger, icon })
   تُعيد Promise<boolean>: true عند التأكيد، false عند الإلغاء/الإغلاق.        */
function confirmDialog({ title='تأكيد', message='', confirmText='تأكيد', cancelText='إلغاء', danger=false, icon: ic='bell' } = {}){
  return new Promise((resolve)=>{
    let el = document.getElementById('confirmDialog');
    if(!el){
      el = document.createElement('div');
      el.className = 'modal-overlay'; el.id = 'confirmDialog';
      el.innerHTML = `<div class="modal" style="position:relative;max-width:430px;text-align:center">
        <div class="modal-body">
          <div id="cdIco" style="width:60px;height:60px;border-radius:50%;display:grid;place-items:center;margin:4px auto 16px"></div>
          <h3 id="cdTitle" style="font-size:19px;font-weight:800;margin-bottom:10px"></h3>
          <p id="cdMsg" style="color:var(--text-2);font-size:14px;line-height:1.85;margin:0"></p>
        </div>
        <div class="modal-foot" style="display:flex;gap:10px">
          <button class="btn btn-ghost" id="cdCancel" style="flex:1"></button>
          <button class="btn" id="cdOk" style="flex:1"></button>
        </div>
      </div>`;
      document.body.appendChild(el);
    }
    const iconWrap = el.querySelector('#cdIco');
    iconWrap.innerHTML = icon(ic);
    iconWrap.style.background = danger ? 'var(--st-rejected-bg)' : 'var(--primary-soft)';
    iconWrap.style.color = danger ? 'var(--st-rejected)' : 'var(--primary)';
    iconWrap.querySelectorAll('svg').forEach(s=>{ s.style.width='28px'; s.style.height='28px'; });
    el.querySelector('#cdTitle').textContent = title;
    el.querySelector('#cdMsg').textContent = message;
    const okBtn = el.querySelector('#cdOk');
    const cancelBtn = el.querySelector('#cdCancel');
    okBtn.textContent = confirmText;
    okBtn.className = 'btn ' + (danger ? 'btn-danger' : 'btn-primary');
    cancelBtn.textContent = cancelText;

    const done = (val)=>{ closeModal(el); okBtn.onclick=null; cancelBtn.onclick=null; el.onclick=null; resolve(val); };
    okBtn.onclick = ()=> done(true);
    cancelBtn.onclick = ()=> done(false);
    el.onclick = (e)=>{ if(e.target===el) done(false); };   // النقر خارج النافذة = إلغاء
    openModal('confirmDialog');
  });
}

/* ============================================================
   عرض الحالات التي تحمل سبباً (إرجاع اعتماد / إعادة فتح) — مشترك بين كل اللوحات
   شارة حمراء + أيقونة عين 👁 + Tooltip سريع + Modal بالسبب الكامل
   المسميات موحّدة من الخادم عبر r.status_label، والسبب عبر r.flag_reason
   ============================================================ */
const __RJ_STORE = {};
function rjEsc(s){ return String(s==null?'':s).replace(/[&<>"]/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c])); }
// المسمّى المعروض (موحّد من الخادم)؛ يبقى المعامل lang للتوافق مع النداءات القائمة
function rejectLabel(r, lang){ return r.status_label || ''; }
function flagReason(r){ return r.flag_reason != null ? r.flag_reason : (r.reject_reason || ''); }
/* خلية الحالة عند وجود سبب — تُستخدم داخل جداول اللوحات */
function rejectStatusCell(r, lang){
  const lbl = r.status_label || '';
  const reason = String(flagReason(r));
  __RJ_STORE[r.id] = { reason, label:lbl };
  const reasonK = 'السبب';
  const short = reason.length > 90 ? reason.slice(0,90)+'…' : reason;
  const tip = `${reasonK}: ${short}`;
  return `<span class="reject-status" role="button" tabindex="0"`
    + ` onclick="event.stopPropagation();openRejectReason(${r.id})"`
    + ` onkeydown="if(event.key==='Enter'||event.key===' '){event.stopPropagation();openRejectReason(${r.id});}">`
    + `<span class="badge b-rejected"><span class="d"></span>${lbl}</span>`
    + `<span class="reject-eye" aria-hidden="true">${icon('eye')}</span>`
    + `<span class="rj-tip" role="tooltip">${rjEsc(tip)}</span></span>`;
}
function ensureRejectModal(){
  if(document.getElementById('rejectReasonModal')) return;
  const el = document.createElement('div');
  el.className = 'modal-overlay'; el.id = 'rejectReasonModal';
  el.innerHTML = `<div class="modal" style="position:relative">
    <button class="icon-btn modal-x" onclick="closeModal(this)">✕</button>
    <div class="modal-body">
      <h3 style="font-size:19px;font-weight:800;margin-bottom:12px">السبب</h3>
      <span id="rjmStatus" class="badge b-rejected"><span class="d"></span></span>
      <div id="rjmBody" style="font-size:14.5px;font-weight:600;color:var(--text);background:var(--surface-2);border:1px solid var(--st-rejected);border-radius:12px;padding:14px 16px;line-height:1.9;white-space:pre-wrap;word-break:break-word;margin-top:12px"></div>
    </div>
    <div class="modal-foot"><button class="btn btn-ghost btn-block" onclick="closeModal(this)">إغلاق</button></div>
  </div>`;
  document.body.appendChild(el);
}
window.openRejectReason = function(id){
  const d = __RJ_STORE[id]; if(!d) return;
  ensureRejectModal();
  document.getElementById('rjmStatus').textContent = d.label;
  document.getElementById('rjmBody').textContent = d.reason || '—';
  openModal('rejectReasonModal');
};

/* ---------- وحدات القياس للمواد (قائمة موحّدة) ---------- */
const MATERIAL_UNITS = ['قطعة','حبة','عبوة','علبة','كرتون','لفة','كيس','طقم','زوج','متر','متر مربع','لتر','كجم','جالون'];
function unitOptions(selected){
  const sel = MATERIAL_UNITS.includes(selected) ? selected : 'قطعة';
  return MATERIAL_UNITS.map(u=>`<option value="${u}" ${u===sel?'selected':''}>${u}</option>`).join('');
}

/* ============================================================
   محرّر أصناف المواد (مشترك): اسم + كمية (+/−) + وحدة + حذف
   ============================================================ */
function matRowHtml(m){
  m = m || {};
  return `<div class="mx-row">
    <input class="input mx-name" placeholder="اسم المادة" value="${String(m.name||'').replace(/"/g,'&quot;')}">
    <div class="mx-step"><button type="button" class="mx-dec">−</button><input class="num mx-qty" inputmode="numeric" value="${m.quantity!=null?m.quantity:1}"><button type="button" class="mx-inc">+</button></div>
    <select class="select mx-unit">${unitOptions(m.unit)}</select>
    <button type="button" class="mx-del" aria-label="حذف">${icon('trash')}</button>
  </div>`;
}
function matEditorInit(container, items){
  container.innerHTML = (items && items.length ? items : [{}]).map(matRowHtml).join('');
  if(container.__wired) return;
  container.__wired = true;
  container.addEventListener('click', (e)=>{
    const row = e.target.closest('.mx-row'); if(!row) return;
    if(e.target.closest('.mx-del')){
      if(container.querySelectorAll('.mx-row').length>1) row.remove();
      else { row.querySelector('.mx-name').value=''; row.querySelector('.mx-qty').value=1; }
    } else if(e.target.closest('.mx-inc')){ const q=row.querySelector('.mx-qty'); q.value=(parseInt(q.value,10)||0)+1; }
    else if(e.target.closest('.mx-dec')){ const q=row.querySelector('.mx-qty'); q.value=Math.max(1,(parseInt(q.value,10)||1)-1); }
  });
}
function matEditorAddRow(container){ container.insertAdjacentHTML('beforeend', matRowHtml({})); }
function matEditorCollect(container){
  return [...container.querySelectorAll('.mx-row')].map(row=>({
    name: (row.querySelector('.mx-name').value||'').trim(),
    quantity: Math.max(1, parseInt(row.querySelector('.mx-qty').value,10)||1),
    unit: row.querySelector('.mx-unit').value || 'قطعة', note: ''
  })).filter(x=>x.name);
}

/* ============================================================
   لوحة التوقيع (مشتركة): رسم على Canvas أو رفع صورة
   ============================================================ */
function initSignaturePad(canvas){
  const ctx = canvas.getContext('2d');
  ctx.lineWidth = 2.6; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = '#15291f';
  let drawing = false, dirty = false, last = null;
  const pos = (e)=>{ const r=canvas.getBoundingClientRect(); const t=e.touches?e.touches[0]:e; return { x:(t.clientX-r.left)*(canvas.width/r.width), y:(t.clientY-r.top)*(canvas.height/r.height) }; };
  const down = (e)=>{ drawing=true; last=pos(e); if(e.cancelable) e.preventDefault(); };
  const move = (e)=>{ if(!drawing) return; const p=pos(e); ctx.beginPath(); ctx.moveTo(last.x,last.y); ctx.lineTo(p.x,p.y); ctx.stroke(); last=p; dirty=true; if(e.cancelable) e.preventDefault(); };
  const up = ()=>{ drawing=false; };
  canvas.addEventListener('mousedown',down); canvas.addEventListener('mousemove',move); window.addEventListener('mouseup',up);
  canvas.addEventListener('touchstart',down,{passive:false}); canvas.addEventListener('touchmove',move,{passive:false}); canvas.addEventListener('touchend',up);
  return {
    clear(){ ctx.clearRect(0,0,canvas.width,canvas.height); dirty=false; },
    isEmpty(){ return !dirty; },
    setImage(src){ const img=new Image(); img.onload=()=>{ ctx.clearRect(0,0,canvas.width,canvas.height);
      const s=Math.min(canvas.width/img.width, canvas.height/img.height); const w=img.width*s, h=img.height*s;
      ctx.drawImage(img,(canvas.width-w)/2,(canvas.height-h)/2,w,h); dirty=true; }; img.src=src; },
    toDataURL(){ return canvas.toDataURL('image/png'); }
  };
}

/* ---------- helper: query param ---------- */
function qp(name){ try { return new URLSearchParams(location.search).get(name); } catch(e){ return null; } }

/* stagger fade-in */
window.addEventListener('DOMContentLoaded', ()=>{
  document.querySelectorAll('.fx').forEach((el,i)=> el.style.animationDelay = (i*55)+'ms');
});
