/* ============================================================
   arabic.js — مُشكِّل الحروف العربية للطباعة في pdfkit
   pdfkit لا يملك محرّك تشكيل (HarfBuzz)، لذا نحوّل النص إلى
   أشكال العرض (Arabic Presentation Forms-B) ونعكس ترتيب RTL يدوياً.
   الخط Amiri يدعم هذه الأشكال بالكامل.
   ============================================================ */
'use strict';

// لكل حرف: [معزول، أولي، وسطي، نهائي] — قيم Unicode لأشكال العرض
const FORMS = {
  'ء': ['ﺀ', null, null, null],            // ء
  'آ': ['ﺁ', null, null, 'ﺂ'],        // آ
  'أ': ['ﺃ', null, null, 'ﺄ'],        // أ
  'ؤ': ['ﺅ', null, null, 'ﺆ'],        // ؤ
  'إ': ['ﺇ', null, null, 'ﺈ'],        // إ
  'ئ': ['ﺉ', 'ﺋ', 'ﺌ', 'ﺊ'],// ئ
  'ا': ['ﺍ', null, null, 'ﺎ'],        // ا
  'ب': ['ﺏ', 'ﺑ', 'ﺒ', 'ﺐ'],// ب
  'ة': ['ﺓ', null, null, 'ﺔ'],        // ة
  'ت': ['ﺕ', 'ﺗ', 'ﺘ', 'ﺖ'],// ت
  'ث': ['ﺙ', 'ﺛ', 'ﺜ', 'ﺚ'],// ث
  'ج': ['ﺝ', 'ﺟ', 'ﺠ', 'ﺞ'],// ج
  'ح': ['ﺡ', 'ﺣ', 'ﺤ', 'ﺢ'],// ح
  'خ': ['ﺥ', 'ﺧ', 'ﺨ', 'ﺦ'],// خ
  'د': ['ﺩ', null, null, 'ﺪ'],        // د
  'ذ': ['ﺫ', null, null, 'ﺬ'],        // ذ
  'ر': ['ﺭ', null, null, 'ﺮ'],        // ر
  'ز': ['ﺯ', null, null, 'ﺰ'],        // ز
  'س': ['ﺱ', 'ﺳ', 'ﺴ', 'ﺲ'],// س
  'ش': ['ﺵ', 'ﺷ', 'ﺸ', 'ﺶ'],// ش
  'ص': ['ﺹ', 'ﺻ', 'ﺼ', 'ﺺ'],// ص
  'ض': ['ﺽ', 'ﺿ', 'ﻀ', 'ﺾ'],// ض
  'ط': ['ﻁ', 'ﻃ', 'ﻄ', 'ﻂ'],// ط
  'ظ': ['ﻅ', 'ﻇ', 'ﻈ', 'ﻆ'],// ظ
  'ع': ['ﻉ', 'ﻋ', 'ﻌ', 'ﻊ'],// ع
  'غ': ['ﻍ', 'ﻏ', 'ﻐ', 'ﻎ'],// غ
  'ف': ['ﻑ', 'ﻓ', 'ﻔ', 'ﻒ'],// ف
  'ق': ['ﻕ', 'ﻗ', 'ﻘ', 'ﻖ'],// ق
  'ك': ['ﻙ', 'ﻛ', 'ﻜ', 'ﻚ'],// ك
  'ل': ['ﻝ', 'ﻟ', 'ﻠ', 'ﻞ'],// ل
  'م': ['ﻡ', 'ﻣ', 'ﻤ', 'ﻢ'],// م
  'ن': ['ﻥ', 'ﻧ', 'ﻨ', 'ﻦ'],// ن
  'ه': ['ﻩ', 'ﻫ', 'ﻬ', 'ﻪ'],// ه
  'و': ['ﻭ', null, null, 'ﻮ'],        // و
  'ى': ['ﻯ', null, null, 'ﻰ'],        // ى
  'ي': ['ﻱ', 'ﻳ', 'ﻴ', 'ﻲ'],// ي
};

// الحروف التي لا تتصل بما بعدها (تتصل بما قبلها فقط)
const NON_CONNECTING = new Set([
  'ء', 'آ', 'أ', 'ؤ', 'إ', 'ا',
  'ة', 'د', 'ذ', 'ر', 'ز', 'و', 'ى',
]);

// تشكيل (حركات) — تُمرَّر كما هي
const TASHKEEL = /[ً-ْٰٓ-ٟ]/;

// لام + ألف => ليغاتورة واحدة
const LAM_ALEF = {
  'ا': ['ﻻ', 'ﻼ'], // لا
  'أ': ['ﻷ', 'ﻸ'], // لأ
  'إ': ['ﻹ', 'ﻺ'], // لإ
  'آ': ['ﻵ', 'ﻶ'], // لآ
};

function isArabicChar(ch) {
  return FORMS[ch] !== undefined;
}

function connectsBefore(ch) {
  // هل يمكن لهذا الحرف الاتصال بما بعده؟ (له شكل أولي/وسطي)
  const f = FORMS[ch];
  return f && (f[1] || f[2]) && !NON_CONNECTING.has(ch);
}

function connectsAfter(ch) {
  // هل يمكن لهذا الحرف الاتصال بما قبله؟ (له شكل نهائي/وسطي)
  const f = FORMS[ch];
  return f && (f[2] || f[3]);
}

/* يشكّل سلسلة عربية متصلة (بدون مسافات) ويعيدها معكوسة للعرض RTL */
function shapeArabicRun(str) {
  // أولاً ندمج اللام مع الألف
  const chars = [];
  for (let i = 0; i < str.length; i++) {
    const ch = str[i];
    const next = str[i + 1];
    if (ch === 'ل' && LAM_ALEF[next]) {
      chars.push({ ligature: next });
      i++;
    } else {
      chars.push({ ch });
    }
  }

  const out = [];
  for (let i = 0; i < chars.length; i++) {
    const cur = chars[i];

    // ابحث عن الجار العربي السابق واللاحق (تجاوز التشكيل)
    let prev = null;
    for (let j = i - 1; j >= 0; j--) {
      if (chars[j].ligature) { prev = 'ا'; break; }
      if (TASHKEEL.test(chars[j].ch)) continue;
      prev = chars[j].ch; break;
    }
    let nxt = null;
    for (let j = i + 1; j < chars.length; j++) {
      if (chars[j].ligature) { nxt = 'ل'; break; }
      if (TASHKEEL.test(chars[j].ch)) continue;
      nxt = chars[j].ch; break;
    }

    if (cur.ligature) {
      const joinedBefore = prev && connectsBefore(prev);
      out.push(LAM_ALEF[cur.ligature][joinedBefore ? 1 : 0]);
      continue;
    }

    const ch = cur.ch;
    if (TASHKEEL.test(ch)) { out.push(ch); continue; }
    if (!isArabicChar(ch)) { out.push(ch); continue; }

    const joinedBefore = prev && connectsBefore(prev);
    const joinedAfter = nxt && connectsAfter(ch) && isArabicChar(nxt);
    const f = FORMS[ch];
    let form;
    if (joinedBefore && joinedAfter && f[2]) form = f[2];        // وسطي
    else if (joinedBefore && f[3]) form = f[3];                  // نهائي
    else if (joinedAfter && f[1]) form = f[1];                   // أولي
    else form = f[0];                                            // معزول
    out.push(form);
  }
  return out.reverse().join('');
}

/* يعالج سطراً كاملاً: يفصل المقاطع العربية عن اللاتينية/الأرقام
   ويعكس الترتيب العام مع الحفاظ على اتجاه المقاطع اللاتينية. */
function shapeLine(line) {
  if (!line) return '';
  const tokens = [];
  let buf = '';
  let bufArabic = null;

  const flush = () => {
    if (buf === '') return;
    tokens.push({ arabic: bufArabic, text: buf });
    buf = '';
    bufArabic = null;
  };

  for (const ch of line) {
    const arabic = isArabicChar(ch) || TASHKEEL.test(ch);
    if (buf === '') {
      buf = ch; bufArabic = arabic;
    } else if (arabic === bufArabic) {
      buf += ch;
    } else {
      flush(); buf = ch; bufArabic = arabic;
    }
  }
  flush();

  // اعكس ترتيب المقاطع (لأن السطر RTL) وشكّل العربية
  const rendered = tokens.reverse().map((t) =>
    t.arabic ? shapeArabicRun(t.text) : t.text
  );
  return rendered.join('');
}

/* يشكّل نصاً قد يحتوي أسطراً متعددة */
function shape(text) {
  if (text === null || text === undefined) return '';
  return String(text).split('\n').map(shapeLine).join('\n');
}

module.exports = { shape, shapeLine };
