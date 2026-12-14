<?php
header('Content-Type: application/json; charset=utf-8');

require_once __DIR__ . '/../config/database.php';
require_once __DIR__ . '/../includes/auth_check.php';
require_once __DIR__ . '/../includes/deal_hygiene_helper.php';   // staleDealCountsByOwner() — ตัวเดียวกับรายงานรายสัปดาห์ ข้อ 4 (2026-12-14)
require_once __DIR__ . '/../includes/erp_pending_helper.php';
require_once __DIR__ . '/../includes/calendar_helper.php';      // previousWorkDay() — วันประกาศที่ต้องคัดกรอง (2026-12-14)
require_once __DIR__ . '/../includes/rotation_helper.php';      // loadWorkConfig() — ปฏิทินอ้างอิงของแหล่งงาน e-GP    // listErpPending() — กล่องลูกค้ารอเปิดหน้าบัญชี ERP ของธุรการ (2026-12-14 รอบ 2)

$user  = requireAuth();
$db    = (new Database())->getConnection();
$today = date('Y-m-d');
$data  = [];

// วันประกาศที่ต้องคัดกรอง = วันทำงาน e-GP ก่อนหน้าวันนี้ (ประกาศ e-GP ของวันนี้ยังไม่เข้าระบบ — ยืนยันจากผู้ใช้ 2026-12-14)
//   ปฏิทินเดียวกับหน้าคัดกรองประกาศ (announcement_sources.calendar_code ของ egp) / ใช้กับกล่อง "ประกาศ … รอตัดสินใจ"
[$egpWorkDays, $egpHolidays] = loadWorkConfig($db, 'egp');
$decisionDate = previousWorkDay($egpWorkDays, $egpHolidays, $today);
$data['decision_date'] = $decisionDate;

// ?action=stale_codes — รหัสดีลที่ไม่อัปเดตเกิน 14 วัน ให้ตัวกรอง ?quick=stale ในหน้างานขายตรง / งานประมูล (2026-12-14 รอบ 2)
//   Sale = เฉพาะดีลตัวเอง / role อื่น = ทั้งทีม — แยก direct (ขายตรง) / bid (คู่งานประมูล)
if (($_GET['action'] ?? '') === 'stale_codes') {
    $codes = ['direct' => [], 'bid' => []];
    foreach (staleDeals($db, $user['role'] === 'sale' ? (int)$user['id'] : null) as $d) {
        $codes[$d['source_type'] === 'ebidding' ? 'bid' : 'direct'][] = $d['project_code'];
    }
    jsonResponse(true, $codes);
}

// ประกาศวันนี้
$stmt = $db->prepare('SELECT COUNT(*) FROM announcements WHERE announce_date = ?');
$stmt->execute([$today]);
$data['today_count'] = (int)$stmt->fetchColumn();

// ประกาศก่อนหน้า (ทุกวันก่อนวันนี้ ไม่รวม announce_date ที่เป็น NULL)
$stmt = $db->prepare('SELECT COUNT(*) FROM announcements WHERE announce_date < ?');
$stmt->execute([$today]);
$data['previous_count'] = (int)$stmt->fetchColumn();

// ประกาศวันนี้แบ่งตาม can_bid
$stmt = $db->prepare('SELECT can_bid, COUNT(*) as cnt FROM announcements WHERE announce_date = ? GROUP BY can_bid');
$stmt->execute([$today]);
$bidStats = ['ได้' => 0, 'ต้องตรวจสอบ' => 0, 'ไม่ได้' => 0];
foreach ($stmt->fetchAll() as $r) $bidStats[$r['can_bid']] = (int)$r['cnt'];
$data['bid_stats'] = $bidStats;

// งานที่ยังไม่จบ (รอดำเนินการ + กำลังดำเนินการทุกขั้น)
if ($user['role'] === 'sale') {
    $stmt = $db->prepare("SELECT COUNT(*) FROM project_assignments WHERE assigned_to = ? AND status IN ('รอดำเนินการ','รับงาน/ศึกษา TOR','จัดเตรียมยื่นข้อเสนอ','รอประกาศผล')");
    $stmt->execute([$user['id']]);
} else {
    $stmt = $db->prepare("SELECT COUNT(*) FROM project_assignments WHERE status IN ('รอดำเนินการ','รับงาน/ศึกษา TOR','จัดเตรียมยื่นข้อเสนอ','รอประกาศผล')");
    $stmt->execute();
}
$data['active_count'] = (int)$stmt->fetchColumn();

// SLA เกินกำหนด
if ($user['role'] === 'sale') {
    $stmt = $db->prepare("SELECT COUNT(*) FROM project_assignments WHERE assigned_to = ? AND sla_status = 'เกิน' AND status NOT IN ('ชนะการประมูล','ส่งมอบแล้ว','แพ้การประมูล','ยกเลิก')");
    $stmt->execute([$user['id']]);
} else {
    $stmt = $db->prepare("SELECT COUNT(*) FROM project_assignments WHERE sla_status = 'เกิน' AND status NOT IN ('ชนะการประมูล','ส่งมอบแล้ว','แพ้การประมูล','ยกเลิก')");
    $stmt->execute();
}
$data['sla_breach'] = (int)$stmt->fetchColumn();

// ยังไม่ได้มอบหมาย (can_bid = ได้ แต่ยังไม่ assign) — แยก 2 กลุ่ม: ยังทันเวลา (unassigned_count) กับหมดอายุไปแล้ว
// (unassigned_expired_count คือปิดรับไปแล้วแต่ไม่เคยมอบหมายให้ sale เลย ถือเป็นโอกาสที่พลาดไป) ปิดรับที่ยังไม่ระบุ (close_date NULL)
// ถือว่ายังไม่หมดอายุ เพราะไม่รู้กำหนดจริง
if ($user['role'] !== 'sale') {
    $stmt = $db->prepare("
        SELECT COUNT(*) FROM announcements a
        WHERE a.can_bid = 'ได้'
        AND NOT EXISTS (SELECT 1 FROM project_assignments pa WHERE pa.announcement_id = a.id)
        AND (a.close_date IS NULL OR a.close_date >= ?)
    ");
    $stmt->execute([$today]);
    $data['unassigned_count'] = (int)$stmt->fetchColumn();

    // ใช้ bid_decision (การตัดสินใจจริงของ salesadmin) ไม่ใช่ can_bid (แค่ตรวจสอบทางเทคนิคว่าทำได้ไหม)
    // แก้จาก can_bid เป็น bid_decision เพื่อให้ตรงกับนิยามเดียวกับ pending_action_count ด้านล่าง (ยืนยันจากผู้ใช้ 2026-09-02)
    $stmt = $db->prepare("
        SELECT COUNT(*) FROM announcements a
        WHERE a.bid_decision = 'เข้าประมูล'
        AND NOT EXISTS (SELECT 1 FROM project_assignments pa WHERE pa.announcement_id = a.id)
        AND a.close_date < ?
    ");
    $stmt->execute([$today]);
    $data['unassigned_expired_count'] = (int)$stmt->fetchColumn();

    // จำนวนประกาศทั้งหมดในระบบ (ทุก can_bid ทุกช่วงเวลา ไม่กรองอะไรเลย)
    $data['total_announcements'] = (int)$db->query('SELECT COUNT(*) FROM announcements')->fetchColumn();

    // สถิติตามสถานะ
    $stmt = $db->query('SELECT status, COUNT(*) as cnt FROM project_assignments GROUP BY status');
    $statusStats = [];
    foreach ($stmt->fetchAll() as $r) $statusStats[$r['status']] = (int)$r['cnt'];
    $data['status_stats'] = $statusStats;
}

// งานล่าสุด (5 รายการ)
if ($user['role'] === 'sale') {
    $stmt = $db->prepare("
        SELECT pa.id, pa.status, pa.priority, pa.sla_status, pa.assigned_at,
               a.project_name, a.close_date, a.price_median
        FROM project_assignments pa
        JOIN announcements a ON a.id = pa.announcement_id
        WHERE pa.assigned_to = ?
        ORDER BY pa.assigned_at DESC LIMIT 5
    ");
    $stmt->execute([$user['id']]);
} else {
    $stmt = $db->query("
        SELECT pa.id, pa.status, pa.priority, pa.sla_status, pa.assigned_at,
               a.project_name, a.close_date, a.price_median,
               u.full_name as sale_name, u.avatar_color as sale_color, u.photo_url as sale_photo_url
        FROM project_assignments pa
        JOIN announcements a ON a.id = pa.announcement_id
        JOIN users u ON u.id = pa.assigned_to
        ORDER BY pa.assigned_at DESC LIMIT 5
    ");
}
$data['recent'] = $stmt->fetchAll();

// ===== Sale KPI เพิ่มเติม =====
if ($user['role'] === 'sale') {
    // นับตามสถานะ
    $stmt = $db->prepare("SELECT status, COUNT(*) as cnt FROM project_assignments WHERE assigned_to = ? GROUP BY status");
    $stmt->execute([$user['id']]);
    $sc = array_fill_keys(['รอดำเนินการ','รับงาน/ศึกษา TOR','จัดเตรียมยื่นข้อเสนอ','รอประกาศผล','ชนะการประมูล','ส่งมอบแล้ว','แพ้การประมูล','ยกเลิก'], 0);
    foreach ($stmt->fetchAll() as $r) $sc[$r['status']] = (int)$r['cnt'];
    $data['status_counts'] = $sc;

    // Win rate — "ชนะ" นับรวม ส่งมอบแล้ว ด้วย (เพราะเป็นสถานะถัดจากชนะการประมูล) ตามแบบเดียวกับ getKanban() ใน assignments.php
    $won     = $sc['ชนะการประมูล'] + $sc['ส่งมอบแล้ว'];
    $lost    = $sc['แพ้การประมูล'];
    $decided = $won + $lost;
    $data['win_rate']   = $decided > 0 ? round($won / $decided * 100) : 0;
    $data['win_count']  = $won;
    $data['lose_count'] = $lost;

    // เร่งด่วน (active เท่านั้น)
    $stmt = $db->prepare("SELECT COUNT(*) FROM project_assignments WHERE assigned_to = ? AND priority='เร่งด่วน' AND status NOT IN ('ชนะการประมูล','ส่งมอบแล้ว','แพ้การประมูล','ยกเลิก')");
    $stmt->execute([$user['id']]);
    $data['urgent_count'] = (int)$stmt->fetchColumn();

    // SLA breakdown (active)
    $stmt = $db->prepare("SELECT sla_status, COUNT(*) as cnt FROM project_assignments WHERE assigned_to = ? AND status NOT IN ('ชนะการประมูล','ส่งมอบแล้ว','แพ้การประมูล','ยกเลิก') GROUP BY sla_status");
    $stmt->execute([$user['id']]);
    $sla = ['ปกติ' => 0, 'ใกล้ถึง' => 0, 'เกิน' => 0];
    foreach ($stmt->fetchAll() as $r) $sla[$r['sla_status']] = (int)$r['cnt'];
    $data['sla_breakdown'] = $sla;

    // มูลค่างาน
    $stmt = $db->prepare("
        SELECT
            COALESCE(SUM(a.price_median), 0) AS total_value,
            COALESCE(SUM(CASE WHEN pa.status NOT IN ('ชนะการประมูล','ส่งมอบแล้ว','แพ้การประมูล','ยกเลิก') THEN a.price_median ELSE 0 END), 0) AS active_value,
            COALESCE(SUM(CASE WHEN pa.status IN ('ชนะการประมูล','ส่งมอบแล้ว') THEN COALESCE(pa.bid_amount, a.price_median) ELSE 0 END), 0) AS won_value,
            COALESCE(SUM(CASE WHEN pa.status = 'แพ้การประมูล' THEN a.price_median ELSE 0 END), 0) AS lost_value
        FROM project_assignments pa
        JOIN announcements a ON a.id = pa.announcement_id
        WHERE pa.assigned_to = ?
    ");
    $stmt->execute([$user['id']]);
    $data['value_summary'] = $stmt->fetch();

    // งานใกล้ครบกำหนด
    $stmt = $db->prepare("
        SELECT pa.id, pa.status, pa.priority, pa.sla_status, pa.sla_deadline,
               a.project_no, a.project_name, a.close_date
        FROM project_assignments pa
        JOIN announcements a ON a.id = pa.announcement_id
        WHERE pa.assigned_to = ? AND pa.status NOT IN ('ชนะการประมูล','ส่งมอบแล้ว','แพ้การประมูล','ยกเลิก')
        ORDER BY pa.sla_deadline ASC, a.close_date ASC
        LIMIT 6
    ");
    $stmt->execute([$user['id']]);
    $data['upcoming'] = $stmt->fetchAll();

    // ===== หน้าภาพรวม Sale = งานของฉันที่ต้องจัดการ ณ ตอนนี้ (Action dashboard รอบ 2 — ยืนยันจากผู้ใช้ 2026-12-14) =====
    // ดีลเลยวันนัดติดตาม — เงื่อนไขเดียวกับป้ายในหน้างานขายตรง (computePipelineStats)
    $stmt = $db->prepare("SELECT COUNT(*) FROM pipeline_items
                          WHERE assigned_to = ? AND source_type <> 'ebidding' AND stage NOT IN ('Deal Signed','Delivered','Lost')
                            AND next_followup_date IS NOT NULL AND next_followup_date < ?");
    $stmt->execute([$user['id'], $today]);
    $data['followup_overdue'] = (int)$stmt->fetchColumn();

    // ดีลไม่อัปเดตเกิน 14 วัน — นิยามเดียวกับรายงานรายสัปดาห์ ข้อ 4 แยกขายตรง / งานประมูล
    $data['stale_days']   = DEAL_HYGIENE_STALE_DAYS;
    $data['stale_direct'] = 0;
    $data['stale_bid']    = 0;
    foreach (staleDeals($db, (int)$user['id']) as $d) {
        if ($d['source_type'] === 'ebidding') $data['stale_bid']++; else $data['stale_direct']++;
    }

    // ลูกค้ายืนยันใบเสนอราคาแล้วแต่ดีลยังไม่ปิด — เงื่อนไขเดียวกับป้ายการ์ด "ลูกค้ายืนยันใบ … แล้ว — กดปิดดีล"
    $stmt = $db->prepare("SELECT COUNT(*) FROM pipeline_items pi
                          WHERE pi.assigned_to = ? AND pi.stage IN ('Interest','Send PI','Negotiating')
                            AND EXISTS (SELECT 1 FROM quote_requests qr WHERE qr.pipeline_item_id = pi.id AND qr.confirmed_at IS NOT NULL)");
    $stmt->execute([$user['id']]);
    $data['quote_confirmed'] = (int)$stmt->fetchColumn();

    // ข้อมูลย้อนหลังที่ยังไม่ตรวจ — เงื่อนไขเดียวกับป้าย import_pending (ขายตรงยังอยู่ Send PI / งานประมูลยังชนะการประมูล)
    $stmt = $db->prepare("SELECT COUNT(*) FROM pipeline_items pi
                          WHERE pi.assigned_to = ? AND pi.stage = 'Send PI'
                            AND EXISTS (SELECT 1 FROM quotation_import_log q WHERE q.pipeline_item_id = pi.id AND q.reviewed_at IS NULL)");
    $stmt->execute([$user['id']]);
    $data['import_pending_direct'] = (int)$stmt->fetchColumn();
    $stmt = $db->prepare("SELECT COUNT(DISTINCT pa.id) FROM project_assignments pa JOIN quotation_import_log q ON q.project_assignment_id = pa.id
                          WHERE pa.assigned_to = ? AND pa.status = 'ชนะการประมูล' AND q.reviewed_at IS NULL");
    $stmt->execute([$user['id']]);
    $data['import_pending_bid'] = (int)$stmt->fetchColumn();
}

// ===== Manager / Admin specific =====
if (in_array($user['role'], ['manager', 'admin', 'viewer'])) {   // viewer (ผู้บริหาร) เห็นภาพรวมแบบหัวหน้า (2026-10-22)
    $stmt = $db->query("SELECT
        SUM(CASE WHEN status IN ('ชนะการประมูล','ส่งมอบแล้ว') THEN 1 ELSE 0 END) AS win_c,
        SUM(CASE WHEN status IN ('ชนะการประมูล','ส่งมอบแล้ว','แพ้การประมูล') THEN 1 ELSE 0 END) AS decided_c
      FROM project_assignments");
    $wr = $stmt->fetch();
    $data['team_win_rate']  = ($wr['decided_c'] > 0) ? round($wr['win_c'] / $wr['decided_c'] * 100) : 0;
    $data['team_win_count'] = (int)$wr['win_c'];

    $stmt = $db->query("SELECT COALESCE(SUM(COALESCE(pa.bid_amount, a.price_median)), 0)
      FROM project_assignments pa JOIN announcements a ON a.id = pa.announcement_id WHERE pa.status IN ('ชนะการประมูล','ส่งมอบแล้ว')");
    $data['team_won_value'] = (float)$stmt->fetchColumn();

    $stmt = $db->query("SELECT u.id, u.full_name, u.avatar_color, u.photo_url,
        COALESCE(SUM(CASE WHEN pa.status NOT IN ('ชนะการประมูล','ส่งมอบแล้ว','แพ้การประมูล','ยกเลิก') THEN 1 ELSE 0 END), 0) AS active,
        COALESCE(SUM(CASE WHEN pa.status IN ('ชนะการประมูล','ส่งมอบแล้ว') THEN 1 ELSE 0 END), 0) AS win,
        COALESCE(SUM(CASE WHEN pa.status = 'แพ้การประมูล' THEN 1 ELSE 0 END), 0) AS lose,
        COALESCE(SUM(CASE WHEN pa.sla_status = 'เกิน' AND pa.status NOT IN ('ชนะการประมูล','ส่งมอบแล้ว','แพ้การประมูล','ยกเลิก') THEN 1 ELSE 0 END), 0) AS sla_over
      FROM users u LEFT JOIN project_assignments pa ON pa.assigned_to = u.id
      WHERE u.role = 'sale'
      GROUP BY u.id, u.full_name, u.avatar_color, u.photo_url ORDER BY win DESC, active DESC");
    $rows = $stmt->fetchAll();
    foreach ($rows as &$r) {
        $r['active']   = (int)$r['active'];
        $r['win']      = (int)$r['win'];
        $r['lose']     = (int)$r['lose'];
        $r['sla_over'] = (int)$r['sla_over'];
    }
    $data['team_stats'] = $rows;

    // ===== หน้าภาพรวม = งานที่ต้องจัดการ ณ ตอนนี้ (Action dashboard — ยืนยันจากผู้ใช้ 2026-12-14 รอบ 1: หัวหน้า / ผู้บริหาร / admin) =====
    // ทุกตัวเลขเป็นสถานะ ณ ตอนนี้ ไม่มีช่วงเวลา — ผลงาน / Win Rate ดูที่หน้างานประมูล / งานขายตรง (ไม่คำนวณซ้ำที่นี่)

    // ประกาศวันนี้ที่ยังไม่ตัดสินใจ — เดิมคำนวณให้ธุรการ/admin เท่านั้น
    if (!isset($data['pending_decision'])) {
        $stmt = $db->prepare("SELECT COUNT(*) FROM announcements WHERE announce_date = ? AND (bid_decision IS NULL OR bid_decision = '')");
        $stmt->execute([$decisionDate]);
        $data['pending_decision'] = (int)$stmt->fetchColumn();
    }

    // งานประมูลรอประกาศผล (ยื่นซองแล้ว)
    $data['awaiting_result'] = (int)$db->query("SELECT COUNT(*) FROM project_assignments WHERE status = 'รอประกาศผล'")->fetchColumn();

    // คำขอใบเสนอราคาที่ยังไม่ออกใบ — สถานะเดียวกับป้าย "รอออกใบเสนอราคา" บนการ์ดดีล (pending = รอ / accepted = ธุรการรับเรื่องแล้ว)
    $data['quote_pending'] = (int)$db->query("SELECT COUNT(*) FROM quote_requests WHERE status IN ('pending','accepted')")->fetchColumn();

    // ดีลขายตรงเลยวันนัดติดตาม — เงื่อนไขเดียวกับ computePipelineStats() ใน api/pipeline_items.php (ป้าย "เลยนัดติดตาม" หน้างานขายตรง)
    //   ไม่นับดีลคู่งานประมูล / ไม่นับ Deal Signed / Delivered / Lost
    $stmt = $db->prepare("SELECT assigned_to, COUNT(*) AS cnt FROM pipeline_items
                          WHERE source_type <> 'ebidding' AND stage NOT IN ('Deal Signed','Delivered','Lost')
                            AND next_followup_date IS NOT NULL AND next_followup_date < ?
                          GROUP BY assigned_to");
    $stmt->execute([$today]);
    $followupBy = [];
    foreach ($stmt->fetchAll() as $r) $followupBy[(int)$r['assigned_to']] = (int)$r['cnt'];
    $data['followup_overdue'] = array_sum($followupBy);

    // ดีลไม่อัปเดตเกิน 14 วัน (ประมูล + ขายตรง) — นิยามเดียวกับรายงานกิจกรรมรายสัปดาห์ ข้อ 4
    $staleBy = staleDealCountsByOwner($db);
    $data['stale_days']  = DEAL_HYGIENE_STALE_DAYS;
    $data['stale_deals'] = array_sum($staleBy);

    // ตาราง "ต้องตามใคร" — Sale ที่ใช้งานอยู่ + ผู้ใช้อื่นที่มีงานค้างอยู่ในชื่อ (เหมือนรายงานรายสัปดาห์ — ยอดรวมการ์ดจึงเท่ากับผลรวมตาราง)
    //   เรียงจากงานค้างรวมมากสุด / SLA เกินใช้ค่าเดียวกับ team_stats
    $slaBy = [];
    foreach ($rows as $r) $slaBy[(int)$r['id']] = (int)$r['sla_over'];
    $ownerIds = array_values(array_filter(array_unique(array_merge(array_keys(array_filter($followupBy)), array_keys(array_filter($staleBy)), array_keys(array_filter($slaBy))))));
    $inOwners = $ownerIds ? ' OR id IN (' . implode(',', array_map('intval', $ownerIds)) . ')' : '';
    $followTable = [];
    foreach ($db->query("SELECT id, full_name, avatar_color, photo_url FROM users WHERE (role = 'sale' AND is_active = 1)$inOwners")->fetchAll() as $u) {
        $uid  = (int)$u['id'];
        $sla  = $slaBy[$uid] ?? 0;
        $fup  = $followupBy[$uid] ?? 0;
        $stl  = $staleBy[$uid] ?? 0;
        $followTable[] = $u + ['sla_over' => $sla, 'followup_overdue' => $fup, 'stale' => $stl, 'total' => $sla + $fup + $stl];
    }
    usort($followTable, fn($a, $b) => [$b['total'], $a['full_name']] <=> [$a['total'], $b['full_name']]);
    $data['follow_up_table'] = $followTable;
}

// ===== SalesAdmin / Admin specific =====
if (in_array($user['role'], ['salesadmin', 'admin'])) {
    $stmt = $db->prepare("SELECT COUNT(*) FROM announcements WHERE announce_date = ? AND (bid_decision IS NULL OR bid_decision = '')");
    $stmt->execute([$decisionDate]);
    $data['pending_decision'] = (int)$stmt->fetchColumn();

    // ค้าง Action รวม 2 กิจกรรมของ salesadmin เป็นตัวเลขเดียว (ยืนยันจากผู้ใช้ 2026-09-02):
    // (1) ยังไม่ตัดสินใจเข้า/ไม่เข้าประมูล (bid_decision IS NULL)
    // (2) ตัดสินใจเข้าประมูลแล้ว แต่ยังไม่มอบหมายให้ sale
    // นับทุกวันประกาศ (ไม่กรอง announce_date=วันนี้เหมือน pending_decision ด้านบน) และนับทุกสถานะ can_bid
    // ไม่กรอง close_date (ปิดรับไปแล้วก็ยังถือเป็นค้าง action ที่ salesadmin ต้องตามต่อ ไม่ใช่แค่วันนี้)
    $data['pending_action_count'] = (int)$db->query("
        SELECT COUNT(*) FROM announcements a
        WHERE a.bid_decision IS NULL
           OR (a.bid_decision = 'เข้าประมูล'
               AND NOT EXISTS (SELECT 1 FROM project_assignments pa WHERE pa.announcement_id = a.id))
    ")->fetchColumn();

    // หน้าภาพรวมธุรการ (Action dashboard รอบ 2 — 2026-12-14): คำขอใบเสนอราคารอออก + ลูกค้ารอเปิดหน้าบัญชี ERP
    if (!isset($data['quote_pending'])) {
        $data['quote_pending'] = (int)$db->query("SELECT COUNT(*) FROM quote_requests WHERE status IN ('pending','accepted')")->fetchColumn();
    }
    $data['erp_pending'] = count(listErpPending($db, $user));   // จำนวนเดียวกับแท็บ "รอเปิดหน้าบัญชี" ในหน้าลูกค้า
}

jsonResponse(true, $data);
