<?php
/**
 * ดีลที่ยังเปิดอยู่แต่ Sale เจ้าของไม่ได้อัปเดตเกิน N วัน — ใช้ในหน้าภาพรวม (api/dashboard.php — 2026-12-14)
 *
 * ⚠️ นิยามต้องตรงกับ weeklyHygiene() ใน api/weekly_report.php (ข้อ 4 การดูแลดีลหลังสร้าง) ทุกเงื่อนไข
 *    ตัวเลขหน้าภาพรวม = ตัวเลข "ไม่อัปเดตเกิน 14 วัน" ของรายงานกิจกรรมรายสัปดาห์ — แก้ที่หนึ่งต้องแก้อีกที่ด้วย
 *    (แยกไฟล์เพราะ api/weekly_report.php เป็น endpoint ที่มีโค้ดรันทันที require จากไฟล์อื่นไม่ได้)
 *   - ดีลที่เปิดอยู่ = stage ใน DEAL_HYGIENE_OPEN_STAGES (ทั้งงานขายตรงและงานประมูลที่ยังไม่จบ)
 *   - ไม่นับดีลนำเข้าย้อนหลังที่ยังไม่ตรวจ (Send PI + quotation_import_log.reviewed_at IS NULL)
 *   - "อัปเดตล่าสุด" = ประวัติล่าสุดที่เจ้าของทำเอง หรือเวลาบันทึกฟอร์มล่าสุดที่เจ้าของทำ (เฉพาะก่อนวันที่ระบบเริ่มจดทุกครั้ง)
 *     ยังไม่เคยอัปเดต = นับจากวันสร้าง
 */

const DEAL_HYGIENE_STALE_DAYS  = 14;   // เท่ากับ WEEKLY_STALE_DAYS
const DEAL_HYGIENE_OPEN_STAGES = ['Interest', 'Send PI', 'Negotiating', 'รอดำเนินการ', 'รับงาน/ศึกษา TOR', 'จัดเตรียมยื่นข้อเสนอ', 'รอประกาศผล'];   // เท่ากับ WEEKLY_OPEN_STAGES

// คืน [user_id => จำนวนดีลที่ไม่อัปเดตเกิน DEAL_HYGIENE_STALE_DAYS วัน]
function staleDealCountsByOwner(PDO $db): array {
    $out = [];
    foreach (staleDeals($db) as $d) $out[$d['assigned_to']] = ($out[$d['assigned_to']] ?? 0) + 1;
    return $out;
}

// คืนรายการดีลที่ไม่อัปเดตเกิน DEAL_HYGIENE_STALE_DAYS วัน: [{project_code, source_type, assigned_to}]
//   ใช้ทั้งตัวเลขหน้าภาพรวม และตัวกรอง ?quick=stale ในหน้างานขายตรง / งานประมูล (2026-12-14 รอบ 2) — จึงตรงกันเสมอ
//   $ownerId = จำกัดเฉพาะดีลของผู้ใช้คนนั้น (Sale)
function staleDeals(PDO $db, ?int $ownerId = null): array {
    $open = "'" . implode("','", DEAL_HYGIENE_OPEN_STAGES) . "'";
    $own  = 'h.pipeline_item_id = pi.id AND h.changed_by = pi.assigned_to AND h.old_stage IS NOT NULL';
    $logSince = $db->query("SELECT MIN(changed_at) FROM pipeline_item_history WHERE note LIKE 'แก้ไขข้อมูลดีล:%' OR note LIKE 'แก้ไขข้อมูลงาน:%'")->fetchColumn();
    $st = $db->prepare("
        SELECT pi.project_code, pi.source_type, pi.assigned_to, pi.created_at,
               (SELECT MAX(h.changed_at) FROM pipeline_item_history h WHERE $own) AS last_history,
               IF(pi.updated_by = pi.assigned_to AND pi.updated_at > pi.created_at + INTERVAL 1 MINUTE AND pi.updated_at < ?, pi.updated_at, NULL) AS last_form
        FROM pipeline_items pi
        WHERE pi.stage IN ($open)
          AND NOT (pi.stage = 'Send PI' AND EXISTS (SELECT 1 FROM quotation_import_log q WHERE q.pipeline_item_id = pi.id AND q.reviewed_at IS NULL))
          " . ($ownerId !== null ? 'AND pi.assigned_to = ?' : '') . "
    ");
    $st->execute($ownerId !== null ? [$logSince ?: '9999-12-31 00:00:00', $ownerId] : [$logSince ?: '9999-12-31 00:00:00']);
    $now = time();
    $out = [];
    foreach ($st->fetchAll(PDO::FETCH_ASSOC) as $d) {
        $lastUpdate = max((string)$d['last_history'], (string)$d['last_form']);
        $lastTouch  = $lastUpdate !== '' ? $lastUpdate : $d['created_at'];
        $daysIdle   = (int)floor(($now - strtotime($lastTouch)) / 86400);
        if ($daysIdle > DEAL_HYGIENE_STALE_DAYS) {
            $out[] = ['project_code' => $d['project_code'], 'source_type' => $d['source_type'], 'assigned_to' => (int)$d['assigned_to']];
        }
    }
    return $out;
}
