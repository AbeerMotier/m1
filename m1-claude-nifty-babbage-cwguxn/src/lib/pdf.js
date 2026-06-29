/* ============================================================
   pdf.js — توليد ملفات PDF (أمر العمل / اعتماد المواد) عبر pdfkit
   نص عربي مُشكَّل + خط Amiri + تخطيط RTL + رمز QR
   ============================================================ */
'use strict';

const path = require('path');
const PDFDocument = require('pdfkit');
const { shape } = require('./arabic');

const FONT_REG = path.join(__dirname, '..', 'assets', 'fonts', 'Amiri-Regular.ttf');
const FONT_BOLD = path.join(__dirname, '..', 'assets', 'fonts', 'Amiri-Bold.ttf');

const GREEN = '#006C35';
const GREEN_DARK = '#024524';
const GOLD = '#C9A227';
const GRAY = '#6B7280';
const LIGHT = '#F1F4F8';
const BORDER = '#D8DCE2';

const AR_DIGITS = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
function toAr(n) {
  return String(n).replace(/[0-9]/g, (d) => AR_DIGITS[+d]);
}

const TYPE_LABEL = {
  report: 'تصحيحي - بلاغ',
  service: 'طلب خدمة',
  sup: 'تصحيحي - مشرف',
  obs: 'تصحيحي - مراقب',
};
const PR_LABEL = { urgent: 'عاجلة', high: 'عالية', med: 'متوسطة', low: 'منخفضة' };
const ST_LABEL = {
  new: 'جديد', received: 'تم الاستلام', progress: 'قيد التنفيذ',
  pending: 'بانتظار الاعتماد', done: 'منتهي (إغلاق مبدئي)', closed: 'مغلق نهائي', rejected: 'مرفوض',
};

/* يكتب نصاً عربياً مُحاذى لليمين */
function rtl(doc, text, x, y, opts = {}) {
  const width = opts.width || doc.page.width - doc.page.margins.left - doc.page.margins.right;
  doc.text(shape(text), x, y, Object.assign({ width, align: 'right' }, opts));
}

/* يبني مستند أمر العمل ويعيد كائن PDFDocument جاهزاً للـ pipe */
function buildReportPdf(report, { items = [], qrDataUrl = null, approvals = [], kind = 'work' } = {}) {
  const doc = new PDFDocument({ size: 'A4', margin: 40, bufferPages: true });
  doc.registerFont('reg', FONT_REG);
  doc.registerFont('bold', FONT_BOLD);
  doc.font('reg');

  const left = doc.page.margins.left;
  const right = doc.page.width - doc.page.margins.right;
  const fullW = right - left;

  // ===== الترويسة =====
  doc.rect(left, 40, fullW, 62).fill(GREEN_DARK);
  doc.fillColor('#FFFFFF').font('bold').fontSize(20);
  doc.text(shape('بوابة الصيانة والنظافة'), left + 16, 56, { width: fullW - 32, align: 'right' });
  doc.font('reg').fontSize(11).fillColor('#C2DECF');
  doc.text(shape(kind === 'materials' ? 'نموذج اعتماد المواد' : 'أمر عمل — منصّة إدارة البلاغات وأوامر العمل'),
    left + 16, 82, { width: fullW - 32, align: 'right' });

  let y = 122;

  // ===== شريط رقم الطلب =====
  doc.roundedRect(left, y, fullW, 40, 8).fillAndStroke(LIGHT, BORDER);
  doc.fillColor(GREEN).font('bold').fontSize(15);
  doc.text(shape(`رقم أمر العمل: ${toAr(report.id)}  ·  رقم الطلب: ${toAr(report.type_seq)}  ·  ${TYPE_LABEL[report.type] || ''}`),
    left + 14, y + 11, { width: fullW - 28, align: 'right' });
  y += 56;

  // ===== العنوان =====
  doc.fillColor('#111827').font('bold').fontSize(16);
  doc.text(shape(report.title || ''), left, y, { width: fullW, align: 'right' });
  y = doc.y + 10;

  // ===== جدول المعلومات (صفّان لكل سطر) =====
  const info = [
    ['الحالة', ST_LABEL[report.status] || report.status],
    ['الأولوية', PR_LABEL[report.priority] || report.priority],
    ['المدينة', report.city || '—'],
    ['الفرع', report.branch || '—'],
    ['المبنى', report.building || '—'],
    ['الدور', report.floor || '—'],
    ['التصنيف الرئيسي', report.category || '—'],
    ['التصنيف الفرعي', report.subcategory || '—'],
    ['اسم المبلّغ', report.reporter_name || '—'],
    ['البريد الإلكتروني', report.reporter_email || '—'],
    ['الوكالة', report.agency || '—'],
    ['الإدارة', report.department || '—'],
    ['المقاول', report.contractor || '—'],
    ['مدير المشروع', report.pm_name || '—'],
    ['المراقب', report.observer_name || '—'],
    ['الفني', report.tech_name || '—'],
  ];

  const colW = fullW / 2;
  const rowH = 26;
  for (let i = 0; i < info.length; i += 2) {
    const rowY = y;
    [0, 1].forEach((c) => {
      const item = info[i + c];
      if (!item) return;
      // العمود الأيمن أولاً (RTL): c=0 يمين, c=1 يسار
      const cellX = c === 0 ? left + colW : left;
      doc.rect(cellX, rowY, colW, rowH).stroke(BORDER);
      // القيمة
      doc.font('bold').fontSize(10).fillColor('#111827');
      doc.text(shape(String(item[1])), cellX + 6, rowY + 7, { width: colW - 90, align: 'right' });
      // المفتاح
      doc.font('reg').fontSize(9).fillColor(GRAY);
      doc.text(shape(item[0]), cellX + colW - 84, rowY + 8, { width: 78, align: 'right' });
    });
    y += rowH;
  }
  y += 14;

  // ===== الوصف =====
  if (report.description) {
    doc.font('bold').fontSize(11).fillColor(GREEN);
    doc.text(shape('وصف الطلب'), left, y, { width: fullW, align: 'right' });
    y = doc.y + 4;
    doc.font('reg').fontSize(10.5).fillColor('#374151');
    doc.text(shape(report.description), left, y, { width: fullW, align: 'right', lineGap: 3 });
    y = doc.y + 16;
  }

  // ===== جدول المواد =====
  if (items && items.length) {
    if (y > doc.page.height - 220) { doc.addPage(); y = 50; }
    doc.font('bold').fontSize(12).fillColor(GREEN);
    doc.text(shape(`المواد المطلوبة (${toAr(items.length)} أصناف)`), left, y, { width: fullW, align: 'right' });
    y = doc.y + 6;

    // رؤوس الأعمدة: المادة | الكمية | الوحدة | الملاحظات (RTL)
    const cols = [
      { key: 'name', label: 'المادة', w: fullW * 0.40 },
      { key: 'quantity', label: 'الكمية', w: fullW * 0.13 },
      { key: 'unit', label: 'الوحدة', w: fullW * 0.15 },
      { key: 'note', label: 'الملاحظات', w: fullW * 0.32 },
    ];
    const hH = 24;
    doc.rect(left, y, fullW, hH).fill(GREEN);
    let cx = right;
    doc.font('bold').fontSize(10).fillColor('#FFFFFF');
    cols.forEach((col) => {
      cx -= col.w;
      doc.text(shape(col.label), cx + 4, y + 6, { width: col.w - 8, align: 'right' });
    });
    y += hH;

    doc.font('reg').fontSize(10).fillColor('#111827');
    items.forEach((it, idx) => {
      const rH = 22;
      if (idx % 2 === 0) doc.rect(left, y, fullW, rH).fill('#F8FAFC');
      doc.fillColor('#111827');
      let rx = right;
      cols.forEach((col) => {
        rx -= col.w;
        let val = it[col.key];
        if (col.key === 'quantity') val = toAr(val);
        doc.text(shape(val == null || val === '' ? '—' : String(val)), rx + 4, y + 5, { width: col.w - 8, align: 'right' });
      });
      doc.rect(left, y, fullW, rH).stroke(BORDER);
      y += rH;
    });
    y += 16;
  }

  // ===== سجل الاعتمادات =====
  if (approvals && approvals.length) {
    if (y > doc.page.height - 160) { doc.addPage(); y = 50; }
    doc.font('bold').fontSize(12).fillColor(GREEN);
    doc.text(shape('سجل الاعتمادات'), left, y, { width: fullW, align: 'right' });
    y = doc.y + 6;
    doc.font('reg').fontSize(10).fillColor('#374151');
    const DEC = { submitted: 'أرسل الطلب', approved: 'موافق', rejected: 'مرفوض' };
    const ROLE = { tech: 'الفني', observer: 'المراقب', pm: 'مدير المشروع', admin: 'المشرف' };
    approvals.forEach((a) => {
      const line = `${ROLE[a.role] || a.role}: ${a.user_name || ''} — ${DEC[a.decision] || a.decision}${a.note ? ' · ' + a.note : ''}`;
      doc.text(shape(line), left, y, { width: fullW, align: 'right' });
      y = doc.y + 4;
    });
    y += 10;
  }

  // ===== رمز QR + الترويسة السفلية =====
  if (qrDataUrl) {
    try {
      const img = Buffer.from(qrDataUrl.split(',')[1], 'base64');
      doc.image(img, left, y, { width: 90 });
      doc.font('reg').fontSize(9).fillColor(GRAY);
      doc.text(shape('امسح الرمز لمتابعة الطلب'), left + 96, y + 36, { width: 160, align: 'left' });
    } catch (e) { /* تجاهل صورة QR التالفة */ }
  }

  // التذييل
  const footY = doc.page.height - 54;
  doc.moveTo(left, footY).lineTo(right, footY).stroke(BORDER);
  doc.font('reg').fontSize(8.5).fillColor(GRAY);
  doc.text(shape(`صدر تلقائياً من بوابة الصيانة والنظافة · ${toAr(new Date().toLocaleDateString('en-GB'))}`),
    left, footY + 8, { width: fullW, align: 'right' });

  doc.end();
  return doc;
}

module.exports = { buildReportPdf, toAr };
