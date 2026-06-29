/* ============================================================
   audit.js — سجل العمليات الإداري (Logs)
   يسجّل كل عمليات الإضافة/التعديل/الحذف/التوجيه على إعدادات النظام.
   مصمَّم ليكون بسيطاً وقابلاً للاستدعاء من أي مسار إداري.
   ============================================================ */
'use strict';

const db = require('../db');

const insert = db.prepare(
  `INSERT INTO audit_log (actor_id, actor_name, action, entity, entity_id, summary)
   VALUES (?,?,?,?,?,?)`
);

/**
 * تسجيل عملية إدارية في السجل.
 * @param {object} actor   المستخدم المنفِّذ (req.user) — قد يكون undefined
 * @param {string} action  نوع العملية: create | update | delete | route | toggle
 * @param {string} entity  نوع الكيان: user | category | subcategory | routing_rule | city ...
 * @param {number} entityId معرّف الكيان (اختياري)
 * @param {string} summary  وصف عربي مقروء
 */
function logAction(actor, action, entity, entityId, summary) {
  try {
    insert.run(
      actor && actor.id ? actor.id : null,
      actor && actor.name ? actor.name : null,
      action, entity, entityId || null, summary || null
    );
  } catch (e) {
    // السجل مساعد — لا يجب أن يُعطّل العملية الأساسية أبداً
    console.error('[audit] تعذّر تسجيل العملية:', e.message);
  }
}

module.exports = { logAction };
