<?php
// ยอดงานในมือรายวันต่อ Sale (Pipeline Snapshot — ยืนยันจากผู้ใช้ 2026-12-02)
// ใช้กับรายงานกิจกรรมรายสัปดาห์ ข้อ 5 "Weighted pipeline เทียบสัปดาห์ก่อน" — ตาราง pipeline_daily_snapshots (sql/add_pipeline_daily_snapshots.sql)
// เก็บวันละ 1 แถวต่อ Sale เมื่อมีคนเข้าระบบครั้งแรกของวัน (เรียกจาก api/auth.php) — วันที่ไม่มีใครเข้าระบบไม่มีแถว รายงานใช้ยอดของวันล่าสุดที่มีแทน
// สูตรต้องตรงกับ computePipelineStats() ใน api/pipeline_items.php — แก้สูตรที่นั่นเมื่อไร ต้องแก้ pipelineSnapshotSelectSql() ด้วย

// ยอดของ Sale แต่ละคน ณ ตอนนี้ — 1 แถวต่อเจ้าของดีล (ใช้ทั้งตอนเก็บยอด และตอนรายงานแสดงสัปดาห์ปัจจุบัน)
// ขายตรง: ไม่ใช่ดีลคู่งานประมูล + สถานะไม่ใช่ ส่งสินค้าแล้ว / ไม่สำเร็จ / weighted = มูลค่า x โอกาสปิดดีล
//         ภายใน 3 เดือน = วันคาดปิดภายใน 90 วัน หรือยังไม่ระบุ / ระยะยาว = เกิน 90 วัน
// ดีลนำเข้าจากใบเสนอราคาระบบเก่าที่ยังไม่ตรวจ (ยังอยู่ Send PI + ไม่มีเวลาตรวจ) แยกไว้ที่ import_pending_* ไม่รวมใน direct_*
// งานประมูล: ยังไม่ยื่นซอง 10% / รอประกาศผล 50% (Weighted Pipeline convention ของ bid-pipeline)
function pipelineSnapshotSelectSql(): string {
    $direct  = "pi.source_type <> 'ebidding' AND pi.stage NOT IN ('Delivered', 'Lost')";
    $pending = "(q.pipeline_item_id IS NOT NULL AND q.reviewed_at IS NULL AND pi.stage = 'Send PI')";
    $main    = "($direct AND NOT COALESCE($pending, 0))";
    $imp     = "($direct AND COALESCE($pending, 0))";
    $w       = 'COALESCE(pi.value, 0) * COALESCE(pi.win_probability, 0)';
    $long    = '(pi.expected_close IS NOT NULL AND pi.expected_close > CURDATE() + INTERVAL 90 DAY)';
    $bidPre  = "pi.source_type = 'ebidding' AND pi.stage IN ('รอดำเนินการ', 'รับงาน/ศึกษา TOR', 'จัดเตรียมยื่นข้อเสนอ')";
    $bidWait = "pi.source_type = 'ebidding' AND pi.stage = 'รอประกาศผล'";
    return "
        SELECT pi.assigned_to AS user_id,
               SUM($main)                                             AS direct_open_count,
               COALESCE(SUM(IF($main, COALESCE(pi.value, 0), 0)), 0)  AS direct_pipeline_value,
               COALESCE(SUM(IF($main, $w, 0)), 0)                     AS direct_weighted,
               COALESCE(SUM(IF($main AND NOT $long, $w, 0)), 0)       AS direct_weighted_near,
               COALESCE(SUM(IF($main AND $long, $w, 0)), 0)           AS direct_weighted_long,
               SUM($imp)                                              AS import_pending_count,
               COALESCE(SUM(IF($imp, COALESCE(pi.value, 0), 0)), 0)   AS import_pending_value,
               COALESCE(SUM(IF($imp, $w, 0)), 0)                      AS import_pending_weighted,
               SUM(($bidPre) OR ($bidWait))                           AS bid_open_count,
               COALESCE(SUM(IF(($bidPre) OR ($bidWait), COALESCE(pi.value, 0), 0)), 0) AS bid_pipeline_value,
               COALESCE(SUM(IF($bidPre, COALESCE(pi.value, 0) * 0.10, 0) + IF($bidWait, COALESCE(pi.value, 0) * 0.50, 0)), 0) AS bid_weighted
        FROM pipeline_items pi
        JOIN users u ON u.id = pi.assigned_to AND u.role = 'sale' AND u.is_active = 1
        LEFT JOIN (SELECT pipeline_item_id, MAX(reviewed_at) AS reviewed_at FROM quotation_import_log
                   WHERE pipeline_item_id IS NOT NULL GROUP BY pipeline_item_id) q ON q.pipeline_item_id = pi.id
        GROUP BY pi.assigned_to";
}

const PIPELINE_SNAPSHOT_COLUMNS = ['direct_open_count', 'direct_pipeline_value', 'direct_weighted', 'direct_weighted_near', 'direct_weighted_long',
                                   'import_pending_count', 'import_pending_value', 'import_pending_weighted',
                                   'bid_open_count', 'bid_pipeline_value', 'bid_weighted'];

// เก็บยอดของวันนี้ ถ้ายังไม่มี — เรียกทุกครั้งที่มีคนเข้าระบบ / เปิดหน้า (ตรวจ 1 query เบาๆ) วันละครั้งเท่านั้นที่เขียนจริง
// พลาด (ยังไม่ได้รัน SQL สร้างตาราง ฯลฯ) ไม่กระทบการ login — แค่ไม่มียอดของวันนั้น
function takePipelineSnapshotIfNeeded(PDO $db): void {
    try {
        $has = $db->query('SELECT 1 FROM pipeline_daily_snapshots WHERE snapshot_date = CURDATE() LIMIT 1')->fetchColumn();
        if ($has) return;
        $cols = implode(', ', PIPELINE_SNAPSHOT_COLUMNS);
        // INSERT IGNORE: 2 คนเข้าพร้อมกันตอนเช้า แถวซ้ำถูกข้าม (PK = วันที่ + Sale)
        $db->exec("INSERT IGNORE INTO pipeline_daily_snapshots (snapshot_date, user_id, $cols)
                   SELECT CURDATE(), s.user_id, s." . implode(', s.', PIPELINE_SNAPSHOT_COLUMNS) . '
                   FROM (' . pipelineSnapshotSelectSql() . ') s');
    } catch (Throwable $e) {
        error_log('[pipeline_snapshot] ' . $e->getMessage());
    }
}
