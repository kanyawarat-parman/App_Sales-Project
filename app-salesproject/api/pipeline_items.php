<?php
require_once __DIR__ . '/../config/database.php';
require_once __DIR__ . '/../config/config.php';
require_once __DIR__ . '/../includes/auth_check.php';
require_once __DIR__ . '/../includes/project_code_helper.php';
require_once __DIR__ . '/../includes/win_loss_reason_helper.php';
require_once __DIR__ . '/../includes/erp_pending_helper.php';
require_once __DIR__ . '/../includes/phone_helper.php';
require_once __DIR__ . '/../includes/account_helper.php';
require_once __DIR__ . '/../includes/usage_helper.php';
require_once __DIR__ . '/../includes/mail_helper.php';
require_once __DIR__ . '/../includes/delivery_helper.php';
require_once __DIR__ . '/../includes/notify_helper.php';   // ศูนย์กลางแจ้งเตือน (โอนดีล — 2026-10-08)
require_once __DIR__ . '/../includes/quote_request_helper.php';   // คำขอใบเสนอราคา (2026-10-14)

header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST, PUT, DELETE, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Authorization');
if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') { http_response_code(204); exit; }

$user = requireAuth();
$db   = (new Database())->getConnection();
$method = $_SERVER['REQUEST_METHOD'];

// Source type labels (for display)
define('SOURCE_LABELS', [
    'ebidding'      => 'e-Bidding',
    'purchased_data'=> 'เว็บซื้อข้อมูล',
    'self_sourced'  => 'Sales Hunt',
]);

try {
    if ($method === 'GET') {
        $action = $_GET['action'] ?? 'kanban';
        match ($action) {
            'kanban' => getKanban($db, $user),
            'list'   => getList($db, $user),
            'stats'  => getStats($db, $user),
            'one'    => getOne($db, $user, (int)($_GET['id'] ?? 0)),
            'deal_types' => getDealTypes($db),
            'contact_roles' => getContactRoles($db),
            default  => jsonError(400, 'action ไม่ถูกต้อง'),
        };
    } elseif ($method === 'POST') {
        $body = json_decode(file_get_contents('php://input'), true) ?? [];
        if (($_GET['action'] ?? '') === 'confirm_import_review') {
            confirmImportReview($db, $user, (int)($_GET['id'] ?? 0));
        } elseif (($_GET['action'] ?? '') === 'transfer_import') {
            transferImportDeal($db, $user, (int)($_GET['id'] ?? 0), (int)($body['assigned_to'] ?? 0));
        } else {
            createItem($db, $user, $body);
        }
    } elseif ($method === 'PUT') {
        $id   = (int)($_GET['id'] ?? 0);
        $body = json_decode(file_get_contents('php://input'), true) ?? [];
        updateItem($db, $user, $id, $body);
    } elseif ($method === 'DELETE') {
        $id = (int)($_GET['id'] ?? 0);
        deleteItem($db, $user, $id);
    } else {
        jsonError(405, 'Method not allowed');
    }
} catch (PDOException $e) {
    jsonError(500, 'Database error: ' . $e->getMessage());
}

/** ยอด "รายได้ที่ได้รับ" (Delivered) แยกเดือนนี้/ไตรมาสนี้/ปีนี้
    อิงวันที่ส่งมอบจริง (delivered_date) ถ้ามี — แต่ข้อมูลเก่า/นำเข้าส่วนใหญ่ไม่มีค่านี้ (NULL)
    เลย fallback ไปใช้ updated_at (วันที่แก้ไขล่าสุด) แทนถ้า delivered_date ว่าง
    คำนวณตาม "วันนี้" เสมอ ไม่ขึ้นกับ period ที่เลือกอยู่บน toolbar (เหมือนแถบ breakdown ของการ์ดชนะประมูลใน bid-pipeline.html) */
function deliveredBreakdown(PDO $db, array $user): array {
    // ไม่นับ source_type='ebidding' เหมือนสถิติการ์ดอื่นๆ ในหน้านี้ — เป็นแค่ mirror งานประมูล ไม่ใช่ผลงานขายตรงจริง
    $conds = ["pi.source_type != 'ebidding'"]; $params = [];
    if ($user['role'] === 'sale') {
        $conds[]  = 'pi.assigned_to = ?';
        $params[] = $user['id'];
    } elseif (!empty($_GET['assigned_to'])) {
        $conds[]  = 'pi.assigned_to = ?';
        $params[] = (int)$_GET['assigned_to'];
    }

    $result = [];
    foreach (['year', 'quarter', 'month'] as $key) {
        [$start, $end] = periodDateRange($key);
        $c = $conds;
        $c[] = 'pi.stage = ?';
        $c[] = 'COALESCE(pi.delivered_date, pi.updated_at) >= ? AND COALESCE(pi.delivered_date, pi.updated_at) < ?';
        $p = $params;
        $p[] = 'Delivered';
        $p[] = $start;
        $p[] = $end;

        $sql = "SELECT COUNT(*) AS cnt, COALESCE(SUM(pi.value), 0) AS val FROM pipeline_items pi WHERE " . implode(' AND ', $c);
        $stmt = $db->prepare($sql);
        $stmt->execute($p);
        $row = $stmt->fetch();
        $result[$key] = ['count' => (int)$row['cnt'], 'value' => round((float)$row['val'])];
    }
    return $result;
}

function fetchPipelineRows(PDO $db, string $where, array $params): array {
    $sql = "
        SELECT pi.id, pi.project_code, pi.source_type, pi.title, pi.client_name,
               pi.stage, pi.deal_type_id, dt.deal_type_name, pi.segment, pi.priority,
               pi.product_category, pi.brand, pi.fee_structure, pi.specialization, pi.specialization_note, pi.competitor_other_note,
               pi.value, pi.win_probability,
               pi.expected_close, pi.next_action, pi.next_followup_date, pi.notes,
               COALESCE(wlr.win_loss_reason_name, pi.win_loss_reason) AS win_loss_reason, pi.win_loss_reason_id, pi.win_loss_note,
               pi.winner_competitor_id, wc.competitor_name AS winner_name, pi.winning_price,
               pi.order_date, pi.delivered_date, pi.expected_delivery_date,
               pi.account_id, a.name AS account_name, a.account_type AS account_type,
               -- ช่องทางของดีล (ตั้งต้นจากลูกค้า Sale ปรับได้ต่อดีล — 2026-11-20) + บทบาทของลูกค้า (ใช้ตั้งต้นในฟอร์ม)
               pi.sales_channel, pi.channel_role_id, pi.channel_role_note, dcr.customer_role_name AS channel_role_name, pi.end_user_name,
               a.customer_role_id AS account_role_id, a.customer_role_note AS account_role_note, acr.customer_role_name AS account_role_name, acr.is_intermediary AS account_is_intermediary,
               u.id AS sale_id, u.full_name AS sale_name, u.avatar_color AS sale_color, u.photo_url AS sale_photo_url,
               pi.created_at, pi.updated_at,
               -- ข้อมูลย้อนหลังที่ยังไม่ตรวจ: 1 = นำเข้าแล้วยังไม่มีคนบันทึก/ย้ายสถานะ (ป้ายรอตรวจ — 2026-09-30)
               IF(EXISTS(SELECT 1 FROM quotation_import_log q WHERE q.pipeline_item_id = pi.id AND q.reviewed_at IS NULL AND pi.stage = 'Send PI'), 1, 0) AS import_pending,
               -- ดีลที่นำเข้าจากใบเสนอราคา ทุกสถานะ (ตัวกรอง ข้อมูลย้อนหลังทั้งหมด — 2026-10-01)
               IF(EXISTS(SELECT 1 FROM quotation_import_log q WHERE q.pipeline_item_id = pi.id), 1, 0) AS is_import,
               -- คำขอใบเสนอราคาที่ยังไม่ออกใบ (pending = รอออกใบ / accepted = ธุรการรับเรื่องแล้ว) — ป้ายบนการ์ด (2026-10-14)
               (SELECT qr.status FROM quote_requests qr WHERE qr.pipeline_item_id = pi.id AND qr.status IN ('pending','accepted') LIMIT 1) AS quote_request_status,
               -- ลูกค้ายืนยันสั่งซื้อตามใบเสนอราคาแล้ว (ระยะ 3) — ป้าย ลูกค้ายืนยันใบแล้ว กดปิดดีล (ไม่ปิดดีลเอง)
               (SELECT qr.quotation_id FROM quote_requests qr WHERE qr.pipeline_item_id = pi.id AND qr.confirmed_at IS NOT NULL ORDER BY qr.confirmed_at DESC LIMIT 1) AS quote_confirmed_id
        FROM pipeline_items pi
        JOIN users u ON u.id = pi.assigned_to
        LEFT JOIN accounts a ON a.id = pi.account_id
        LEFT JOIN customer_roles acr ON acr.customer_role_id = a.customer_role_id
        LEFT JOIN customer_roles dcr ON dcr.customer_role_id = pi.channel_role_id
        LEFT JOIN deal_types dt ON dt.deal_type_id = pi.deal_type_id
        LEFT JOIN competitors wc ON wc.competitor_id = pi.winner_competitor_id
        LEFT JOIN win_loss_reasons wlr ON wlr.win_loss_reason_id = pi.win_loss_reason_id
        {$where}
        ORDER BY FIELD(pi.priority,'High','Medium','Low'), pi.updated_at DESC
    ";
    $stmt = $db->prepare($sql);
    $stmt->execute($params);
    return $stmt->fetchAll();
}

/** คำนวณสถิติการ์ด (active/pipeline_value/weighted_pipeline/won/lost/win_rate ฯลฯ) จากชุดข้อมูลที่ระบุ
    ใช้ร่วมกันทั้งตอนคำนวณ stats แบบตลอดกาล/real-time และ (ถ้าจำเป็น) แบบกรองตาม period */
function computePipelineStats(array $rows): array {
    $totVal       = 0;   // Active pipeline value
    $weightedVal  = 0;   // Active pipeline value ถ่วงน้ำหนักตาม win_probability ต่อรายการ
    $wonVal       = 0;   // Deal Signed + Delivered value
    $deliveredVal = 0;   // Delivered only
    $deliveredCnt = 0;   // Delivered only (จำนวนงาน)
    $won          = 0;
    $lost         = 0;
    $active       = 0;
    $total        = 0;
    $totalVal     = 0;   // มูลค่ารวมทุก stage/source_type (รวม Lost + ebidding mirror ด้วย) — ภาพรวมทั้งหมดที่เคยทำ ไม่ใช่ forecast

    // งานในมือที่เพิ่งเข้ามาใหม่ใน 7 วันที่ผ่านมา (นับจาก created_at เพราะ pipeline_items ไม่มีตารางประวัติเปลี่ยน stage แบบ assignment_history)
    $cutoff7d      = date('Y-m-d H:i:s', strtotime('-7 days'));
    $new7dCount    = 0;
    $new7dValue    = 0;

    // แยก Weighted Pipeline ตามวันคาดปิด (expected_close) — "ภายใน 3 เดือน" = คาดปิดภายใน 90 วัน หรือยังไม่ระบุวันคาดปิด
    // (นับรวมไว้กองนี้ตามพฤติกรรมเดิม), "ระยะยาว" = คาดปิดเกิน 90 วัน เช่น งานวาง Spec (ยืนยันจากผู้ใช้ 2026-09-23)
    // กันยอดคาดการณ์ดูสูงเกินจริงจากดีลที่อีกหลายเดือนเงินถึงจะเข้า — weighted_pipeline เดิมยังเป็นยอดรวมทั้ง 2 กองเหมือนเดิม
    $today          = date('Y-m-d');
    $nearCutoff     = date('Y-m-d', strtotime('+90 days'));
    $weightedNear   = 0;
    $weightedLong   = 0;
    $followupOverdue = 0;   // ดีลที่เลยวันนัดติดตามแล้ว (next_followup_date < วันนี้)
    $followupToday   = 0;   // ดีลที่ถึงวันนัดติดตามวันนี้

    foreach ($rows as $r) {
        // "งานทั้งหมด" (total/total_value) นับเฉพาะงานขายตรง (self_sourced/purchased_data) ไม่นับ source_type='ebidding'
        // เพราะเป็นแค่ mirror ของงานประมูลที่ชนะแล้ว มาโชว์บน Kanban เพื่อติดตามการส่งของเท่านั้น ไม่ใช่ผลงานขายตรงจริง
        if ($r['source_type'] !== 'ebidding') {
            $total++;
            $totalVal += $r['value'] ?? 0;
        }
        // สถิติการ์ด (active/pipeline_value/weighted_pipeline/new_active_7d) ไม่นับ source_type='ebidding'
        // เพราะเป็นแค่ mirror ของงานประมูลที่ชนะแล้ว (รอส่งของ) ไม่ใช่ "ยังไม่แน่นอน" อีกต่อไป
        // และนับซ้ำกับตัวเลข Weighted Pipeline ฝั่งงานประมูลใน analytics.html ถ้านับรวมที่นี่ด้วย
        // (ยังคงแสดงบน Kanban board ตามปกติ เพื่อให้ sale ติดตามการส่งของได้)
        if (!in_array($r['stage'], ['Delivered','Lost']) && $r['source_type'] !== 'ebidding') {
            $totVal += $r['value'] ?? 0;
            // รวมค่าดิบก่อนแล้วปัดครั้งเดียวตอนท้าย (ไม่ใช่ sum ของค่าที่ปัดแล้วทีละแถว) ให้ตรงกับวิธีคำนวณใน api/reports.php
            $weightedVal += ($r['value'] ?? 0) * $r['win_probability'];
            if (!empty($r['expected_close']) && $r['expected_close'] > $nearCutoff) {
                $weightedLong += ($r['value'] ?? 0) * $r['win_probability'];
            } else {
                $weightedNear += ($r['value'] ?? 0) * $r['win_probability'];
            }
            // นับเฉพาะดีลที่ยังไม่ปิด (Deal Signed แล้วไม่ต้องตามขายต่อ)
            if (!empty($r['next_followup_date']) && $r['stage'] !== 'Deal Signed') {
                if ($r['next_followup_date'] < $today)       $followupOverdue++;
                elseif ($r['next_followup_date'] === $today) $followupToday++;
            }
            $active++;
            if ($r['created_at'] >= $cutoff7d) {
                $new7dCount++;
                $new7dValue += $r['value'] ?? 0;
            }
        }
        // Win Rate/รายได้ที่ได้รับ ก็ไม่นับ source_type='ebidding' เหมือนกัน เพื่อให้ผลลัพธ์ของหน้านี้เป็นผลงานขายตรงล้วนๆ
        if ($r['source_type'] === 'ebidding') continue;
        if ($r['stage'] === 'Deal Signed' || $r['stage'] === 'Delivered') {
            $wonVal += $r['value'] ?? 0;
            $won++;
        }
        if ($r['stage'] === 'Delivered') {
            $deliveredVal += $r['value'] ?? 0;
            $deliveredCnt++;
        }
        if ($r['stage'] === 'Lost') $lost++;
    }

    return [
        'total' => $total, 'total_value' => round($totalVal), 'active' => $active, 'pipeline_value' => $totVal,
        'new_active_7d' => $new7dCount, 'new_active_7d_value' => round($new7dValue),
        'weighted_pipeline' => round($weightedVal),
        'weighted_near' => round($weightedNear), 'weighted_long' => round($weightedLong),
        'followup_overdue' => $followupOverdue, 'followup_today' => $followupToday,
        'won' => $won, 'lost' => $lost, 'won_value' => $wonVal,
        'delivered_value' => $deliveredVal, 'delivered_count' => $deliveredCnt,
    ];
}

// ─── GET kanban ──────────────────────────────────────────────────────────────
function getKanban(PDO $db, array $user): void {
    // Kanban board (การ์ดที่แสดงจริงบนบอร์ด) — กรองตาม toolbar filter ทั้งหมดรวม period ตามเดิม
    [$where, $params] = buildWhere($user);

    // ตัวกรองเพิ่มเติม (ความสำคัญ/หมวดสินค้า/แบรนด์/ค้นหาลูกค้า/ช่วงมูลค่า) — กรองเฉพาะ Kanban board ที่แสดง
    // ไม่กระทบการ์ดสถิติด้านบน เหมือนตัวกรอง period (เพิ่มต่อจาก buildWhere() ไม่ใช่ในนั้น เพื่อไม่ให้กระทบ $statsWhere ด้านล่าง)
    $advConds = [];
    if (!empty($_GET['adv_priority'])) {
        $advConds[] = 'pi.priority = ?';
        $params[]   = $_GET['adv_priority'];
    }
    if (!empty($_GET['product_category'])) {
        $advConds[] = 'pi.product_category = ?';
        $params[]   = $_GET['product_category'];
    }
    if (!empty($_GET['brand'])) {
        $advConds[] = 'pi.brand = ?';
        $params[]   = $_GET['brand'];
    }
    if (!empty($_GET['adv_segment'])) {
        $advConds[] = 'pi.segment = ?';
        $params[]   = $_GET['adv_segment'];
    }
    if (!empty($_GET['specialization'])) {
        $advConds[] = 'pi.specialization = ?';
        $params[]   = $_GET['specialization'];
    }
    if (!empty($_GET['client_q'])) {
        $advConds[] = '(pi.client_name LIKE ? OR pi.title LIKE ?)';
        $params[]   = '%' . $_GET['client_q'] . '%';
        $params[]   = '%' . $_GET['client_q'] . '%';
    }
    if (!empty($_GET['value_min'])) {
        $advConds[] = 'pi.value >= ?';
        $params[]   = (float)$_GET['value_min'];
    }
    if (!empty($_GET['value_max'])) {
        $advConds[] = 'pi.value <= ?';
        $params[]   = (float)$_GET['value_max'];
    }
    if ($advConds) {
        $where = $where === '' ? 'WHERE ' . implode(' AND ', $advConds) : $where . ' AND ' . implode(' AND ', $advConds);
    }

    $boardRows = fetchPipelineRows($db, $where, $params);

    $stages = ['Interest','Send PI','Negotiating','Deal Signed','Delivered','Lost'];
    $kanban = array_fill_keys($stages, []);
    foreach ($boardRows as $r) {
        $r['source_label']   = SOURCE_LABELS[$r['source_type']] ?? $r['source_type'];
        $r['weighted_value'] = round(($r['value'] ?? 0) * $r['win_probability']);
        $kanban[$r['stage']][] = $r;
    }

    // การ์ดสถิติด้านบน (งานในมือ/Weighted Pipeline/รายได้ที่ได้รับ/Win Rate) — ไม่กรองตาม period
    // (ตลอดกาล/real-time เสมอ) เหมือน bid-pipeline.html แต่ยังกรองตาม role/stage/source_type/segment
    // เหมือนเดิม เพราะเป็นตัวกรอง "เนื้อหา" ไม่ใช่ "เวลา"
    [$statsWhere, $statsParams] = buildWhere($user, false);
    $statsRows = fetchPipelineRows($db, $statsWhere, $statsParams);
    $stats     = computePipelineStats($statsRows);

    // Per-sale summary (admin/secretary only, no filter) — ตลอดกาลเสมอ ไม่กรองตาม period เช่นกัน
    $perSale = [];
    if (in_array($user['role'], ['admin','salesadmin','manager','viewer']) && empty($_GET['assigned_to'])) {
        $pSql = "
            SELECT u.id, u.full_name, u.avatar_color, u.photo_url,
                   SUM(pi.stage NOT IN ('Delivered','Lost'))       AS active,
                   SUM(pi.stage = 'Deal Signed' OR pi.stage = 'Delivered') AS won,
                   SUM(pi.stage = 'Lost')                          AS lost,
                   SUM(CASE WHEN pi.stage IN ('Deal Signed','Delivered') THEN COALESCE(pi.value,0) ELSE 0 END) AS won_value,
                   SUM(CASE WHEN pi.stage NOT IN ('Delivered','Lost') THEN COALESCE(pi.value,0) ELSE 0 END) AS pipeline_value
            FROM pipeline_items pi
            JOIN users u ON u.id = pi.assigned_to
            GROUP BY u.id, u.full_name, u.avatar_color
            ORDER BY won DESC, active DESC
        ";
        $perSale = $db->query($pSql)->fetchAll();
    }

    $winRate = ($stats['won'] + $stats['lost']) > 0 ? round($stats['won'] / ($stats['won'] + $stats['lost']) * 100) : 0;
    $deliveredByPeriod = deliveredBreakdown($db, $user);

    echo json_encode([
        'success'  => true,
        'kanban'   => $kanban,
        'per_sale' => $perSale,
        'stats'    => [
            'total'          => $stats['total'],
            'total_value'    => $stats['total_value'],
            'active'         => $stats['active'],
            'pipeline_value' => $stats['pipeline_value'],
            'new_active_7d'       => $stats['new_active_7d'],
            'new_active_7d_value' => $stats['new_active_7d_value'],
            'weighted_pipeline' => $stats['weighted_pipeline'],
            'weighted_near'     => $stats['weighted_near'],
            'weighted_long'     => $stats['weighted_long'],
            'followup_overdue'  => $stats['followup_overdue'],
            'followup_today'    => $stats['followup_today'],
            'won'            => $stats['won'],
            'lost'           => $stats['lost'],
            'won_value'      => $stats['won_value'],
            'delivered_value'=> $stats['delivered_value'],
            'delivered_count'=> $stats['delivered_count'],
            'win_rate' => $winRate,
            'delivered_year'    => $deliveredByPeriod['year'],
            'delivered_quarter' => $deliveredByPeriod['quarter'],
            'delivered_month'   => $deliveredByPeriod['month'],
        ],
    ], JSON_UNESCAPED_UNICODE);
}

// ─── GET list (flat) ─────────────────────────────────────────────────────────
function getList(PDO $db, array $user): void {
    [$where, $params] = buildWhere($user);
    $sql = "
        SELECT pi.*, a.name AS account_name, a.account_type AS account_type,
               dcr.customer_role_name AS channel_role_name,
               u.full_name AS sale_name, u.avatar_color AS sale_color, u.photo_url AS sale_photo_url,
               COALESCE(wlr.win_loss_reason_name, pi.win_loss_reason) AS win_loss_reason
        FROM pipeline_items pi
        JOIN users u ON u.id = pi.assigned_to
        LEFT JOIN accounts a ON a.id = pi.account_id
        LEFT JOIN customer_roles dcr ON dcr.customer_role_id = pi.channel_role_id
        LEFT JOIN win_loss_reasons wlr ON wlr.win_loss_reason_id = pi.win_loss_reason_id
        {$where}
        ORDER BY FIELD(pi.stage,'Interest','Send PI','Negotiating','Deal Signed','Delivered','Lost'),
                 FIELD(pi.priority,'High','Medium','Low')
    ";
    $stmt = $db->prepare($sql);
    $stmt->execute($params);
    $rows = $stmt->fetchAll();
    foreach ($rows as &$r) $r['source_label'] = SOURCE_LABELS[$r['source_type']] ?? $r['source_type'];
    echo json_encode(['success' => true, 'items' => $rows], JSON_UNESCAPED_UNICODE);
}

// ─── GET one ─────────────────────────────────────────────────────────────────
// account_code / account_erp_codes = รหัสลูกค้า AC-… + รหัส ERP ที่ผูกไว้ (รหัสหลักก่อน) แสดงในกล่องลูกค้าของฟอร์มดีล (ยืนยันจากผู้ใช้ 2026-11-26)
function getOne(PDO $db, array $user, int $id): void {
    if (!$id) jsonError(400, 'กรุณาระบุ id');
    $stmt = $db->prepare("SELECT pi.*, a.name AS account_name, a.account_code AS account_code, (SELECT GROUP_CONCAT(e.erp_customer_code ORDER BY e.is_primary DESC, e.erp_customer_code SEPARATOR ', ') FROM account_erp_codes e WHERE e.account_id = pi.account_id) AS account_erp_codes, a.account_type AS account_type, dcr.customer_role_name AS channel_role_name, a.customer_role_id AS account_role_id, a.customer_role_note AS account_role_note, acr.customer_role_name AS account_role_name, acr.is_intermediary AS account_is_intermediary, u.full_name AS sale_name, wc.competitor_name AS winner_name, COALESCE(wlr.win_loss_reason_name, pi.win_loss_reason) AS win_loss_reason FROM pipeline_items pi JOIN users u ON u.id = pi.assigned_to LEFT JOIN accounts a ON a.id = pi.account_id LEFT JOIN customer_roles acr ON acr.customer_role_id = a.customer_role_id LEFT JOIN customer_roles dcr ON dcr.customer_role_id = pi.channel_role_id LEFT JOIN competitors wc ON wc.competitor_id = pi.winner_competitor_id LEFT JOIN win_loss_reasons wlr ON wlr.win_loss_reason_id = pi.win_loss_reason_id WHERE pi.id = ?");
    $stmt->execute([$id]);
    $row = $stmt->fetch();
    if (!$row) jsonError(404, 'ไม่พบรายการ');
    if ($user['role'] === 'sale' && $row['assigned_to'] != $user['id']) jsonError(403, 'ไม่มีสิทธิ์');

    $hist = $db->prepare("
        SELECT pih.*, u.full_name AS changed_by_name,
               hr.win_loss_reason_name, hc.competitor_name AS winner_name
        FROM pipeline_item_history pih JOIN users u ON u.id = pih.changed_by
        LEFT JOIN win_loss_reasons hr ON hr.win_loss_reason_id = pih.win_loss_reason_id
        LEFT JOIN competitors hc ON hc.competitor_id = pih.winner_competitor_id
        WHERE pih.pipeline_item_id = ? ORDER BY pih.changed_at DESC, pih.id DESC
    ");
    $hist->execute([$id]);
    $row['history'] = $hist->fetchAll();
    // ล็อกลูกค้าของดีล (มีคำขอ / ออกใบเสนอราคาแล้ว) — ฟอร์มใช้ซ่อนปุ่มเปลี่ยนลูกค้า (2026-11-26) / งานประมูลไม่ใช้
    $row['account_locked'] = ($row['source_type'] !== 'ebidding' && $row['account_id'] && dealAccountLocked($db, $id)) ? 1 : 0;

    // ผู้ติดต่อหลักของ account ที่ผูกไว้ (ถ้ามี) — ให้หน้าแก้ไขดีลเติมข้อมูลผู้ติดต่อที่เคยบันทึกไว้มาแสดงอัตโนมัติ แทนที่จะเป็นช่องว่างเปล่า
    $row['contact'] = null;
    if ($row['account_id']) {
        $c = $db->prepare('SELECT * FROM contacts WHERE account_id = ? ORDER BY is_primary DESC, id ASC LIMIT 1');
        $c->execute([$row['account_id']]);
        $row['contact'] = $c->fetch() ?: null;
    }

    // ผู้ติดต่อในดีล (pipeline_item_contacts) + ผู้ติดต่อทั้งหมดของลูกค้า ให้ฟอร์มติ๊กเลือก (Opportunity Contact Roles — 2026-09-28)
    $row['deal_contacts'] = dealContacts($db, $id);
    $row['account_contacts'] = [];
    if ($row['account_id']) {
        // ผู้ติดต่อของลูกค้าให้ติ๊กเลือก — เรียงตามชื่ออย่างเดียว (ไม่ใช้คนหลักระดับลูกค้าแล้ว — 2026-11-20)
        $ac = $db->prepare('SELECT id, full_name, phone, position, is_primary FROM contacts WHERE account_id = ? ORDER BY full_name, id');
        $ac->execute([$row['account_id']]);
        $row['account_contacts'] = $ac->fetchAll();
    }

    // คู่แข่งในดีลนี้ (ตารางเชื่อม pipeline_item_competitors) — แสดงในฟอร์มและหัว modal แก้ไขรายละเอียดงาน
    $comp = $db->prepare("
        SELECT c.competitor_id, c.competitor_name
        FROM pipeline_item_competitors pic JOIN competitors c ON c.competitor_id = pic.competitor_id
        WHERE pic.pipeline_item_id = ? ORDER BY c.competitor_name
    ");
    $comp->execute([$id]);
    $row['competitors'] = $comp->fetchAll();

    echo json_encode(['success' => true, 'item' => $row], JSON_UNESCAPED_UNICODE);
}

// บันทึกคู่แข่งของดีลแบบ "แทนที่ทั้งชุด" ตาม competitor_ids ที่ส่งมา (ลบรายที่ไม่ได้เลือกแล้ว + เพิ่มรายใหม่)
// รายที่เลือกอยู่เดิมไม่ถูกลบแล้วใส่ใหม่ — created_by/created_at เดิมจึงยังอยู่ (รู้ว่าใครระบุคู่แข่งรายนั้นไว้ตั้งแต่เมื่อไร)
// ไม่บังคับ: ส่ง [] = ไม่มี/ไม่ทราบคู่แข่ง (ยืนยันจากผู้ใช้ 2026-09-24)
// project_code copy จาก pipeline_items ไว้ทุกแถว (แบบเดียวกับ assignment_history) — อัปเดตแถวเดิมให้ตรงด้วยทุกครั้งที่บันทึก
// $otherNote = คู่แข่งอื่นที่ไม่มีในรายชื่อ (พิมพ์เอง — 2026-11-23) เก็บที่ pipeline_items.competitor_other_note / ใช้ร่วมกับตัวเลือกพิเศษไม่ได้
function saveDealCompetitors(PDO $db, int $itemId, ?string $projectCode, array $user, $competitorIds, $otherNote = ''): void {
    if (!is_array($competitorIds)) jsonError(400, 'ข้อมูลคู่แข่งไม่ถูกต้อง');
    $ids = array_values(array_unique(array_filter(array_map('intval', $competitorIds))));
    $otherNote = mb_substr(trim((string)$otherNote), 0, 255);

    if ($ids) {
        $in  = implode(',', array_fill(0, count($ids), '?'));
        $chk = $db->prepare("SELECT COUNT(*) AS total, COALESCE(SUM(is_special), 0) AS special FROM competitors WHERE competitor_id IN ($in)");
        $chk->execute($ids);
        $found = $chk->fetch();
        if ((int)$found['total'] !== count($ids)) jsonError(400, 'ไม่พบคู่แข่งบางรายในระบบ');
        // ตัวเลือกพิเศษ (ไม่มีคู่แข่ง/ยังไม่ทราบ) ต้องเลือกเดี่ยวๆ ห้ามปนกับคู่แข่งจริง
        if ((int)$found['special'] > 0 && (count($ids) > 1 || $otherNote !== '')) jsonError(400, 'เลือก "ไม่มีคู่แข่ง" หรือ "ยังไม่ทราบ" ร่วมกับคู่แข่งรายอื่นไม่ได้');

        $db->prepare("DELETE FROM pipeline_item_competitors WHERE pipeline_item_id = ? AND competitor_id NOT IN ($in)")
           ->execute(array_merge([$itemId], $ids));
        $ins = $db->prepare('INSERT IGNORE INTO pipeline_item_competitors (pipeline_item_id, project_code, competitor_id, created_by, updated_by) VALUES (?, ?, ?, ?, ?)');
        foreach ($ids as $cid) $ins->execute([$itemId, $projectCode, $cid, $user['id'], $user['id']]);
        // แก้เฉพาะแถวที่ project_code ไม่ตรงจริง — ไม่งั้น updated_by/updated_at ของคู่แข่งเดิมจะถูกทับทุกครั้งที่บันทึกดีล (2026-09-26)
        $db->prepare('UPDATE pipeline_item_competitors SET project_code = ?, updated_by = ? WHERE pipeline_item_id = ? AND NOT (project_code <=> ?)')
           ->execute([$projectCode, $user['id'], $itemId, $projectCode]);
    } else {
        $db->prepare('DELETE FROM pipeline_item_competitors WHERE pipeline_item_id = ?')->execute([$itemId]);
    }
    $db->prepare('UPDATE pipeline_items SET competitor_other_note = ? WHERE id = ? AND NOT (competitor_other_note <=> ?)')
       ->execute([$otherNote !== '' ? $otherNote : null, $itemId, $otherNote !== '' ? $otherNote : null]);
}

// ─── GET stats ───────────────────────────────────────────────────────────────
function getStats(PDO $db, array $user): void {
    [$where, $params] = buildWhere($user);
    $sql = "SELECT source_type, stage, COUNT(*) AS cnt, SUM(COALESCE(value,0)) AS total_value FROM pipeline_items pi {$where} GROUP BY source_type, stage";
    $stmt = $db->prepare($sql);
    $stmt->execute($params);
    echo json_encode(['success' => true, 'stats' => $stmt->fetchAll()], JSON_UNESCAPED_UNICODE);
}

// ─── GET deal_types ──────────────────────────────────────────────────────────
// master ประเภทดีล (ตาราง deal_types) — ส่งทุกแถวรวมที่ปิดใช้งาน (is_active=0) ด้วย ให้หน้าแก้ไขดีลเก่าที่ใช้ประเภทนั้นอยู่
// ยังแสดงชื่อได้ ส่วนฟอร์มเลือกกรองเหลือเฉพาะที่ใช้งานอยู่เองฝั่งหน้าเว็บ
function getDealTypes(PDO $db): void {
    $rows = $db->query("SELECT deal_type_id, deal_type_name, deal_type_description, sort_order, is_active FROM deal_types ORDER BY sort_order, deal_type_name")->fetchAll();
    echo json_encode(['success' => true, 'items' => $rows], JSON_UNESCAPED_UNICODE);
}

// คืนรหัสประเภทดีลที่ถูกต้อง — ว่าง/ไม่ส่งมา = 'normal' (ซื้อทันที), ไม่มีอยู่ใน deal_types = แจ้ง error ภาษาไทย
// (ถ้าปล่อยให้ FK ปฏิเสธเอง ผู้ใช้จะเห็นแค่ "Database error" ภาษาอังกฤษ)
function resolveDealType(PDO $db, $dealType): string {
    $dealType = trim((string)($dealType ?? ''));
    if ($dealType === '') return 'normal';
    $chk = $db->prepare('SELECT 1 FROM deal_types WHERE deal_type_id = ?');
    $chk->execute([$dealType]);
    if (!$chk->fetchColumn()) jsonError(400, 'ประเภทดีลไม่ถูกต้อง');
    return $dealType;
}

// ─── ช่องทางของดีล 3 ชั้น (ยืนยันจากผู้ใช้ 2026-11-20 — แทนแบบ "ลูกค้าปลายทาง = ลูกค้าในทะเบียน" ของ 2026-11-02) ───
// ลูกค้า = ตัวตนผู้ซื้อ/ผู้จ่ายเงิน / ดีล = การขายครั้งนั้น ฟอร์มตั้งต้นค่าจากลูกค้า แล้ว Sale ปรับได้ต่อดีล — แก้ลูกค้าทีหลัง ดีลเก่าไม่เปลี่ยน
// body: apply_channel = true (ฟอร์มให้บันทึกส่วนนี้)
//   ชั้น 1+2  channel_role_id (customer_roles) + channel_role_note (ตัวเลือกที่ต้องพิมพ์ระบุ) — ช่องทางตัดสินจากธง is_intermediary ของตัวเลือก ห้ามเช็กจากชื่อ
//   ขายตรง        segment (Gov / Private / Individual) บังคับ + deal_industry_id (ตลาด) บังคับ
//   ผ่านคนกลาง    deal_industry_id (ตลาดของลูกค้าปลายทาง) ไม่บังคับ + end_user_name (ชื่อลูกค้าปลายทาง พิมพ์เอง) ไม่บังคับ / segment = ว่าง
// ไม่ส่ง apply_channel (ปุ่มเลื่อนขั้น / ดีลเดิมที่ยังไม่ระบุ) → คืน null ไม่แตะช่องเหล่านี้
// $current = ค่าที่ดีลมีอยู่ (ตอนแก้ไข) — ตัวเลือกที่ซ่อนแล้วหรือตลาดเดิมที่ไม่อยู่ในรายการ คงค่าเดิมได้
function dealChannelFromBody(PDO $db, array $body, ?int $accountId, bool $required, array $current = []): ?array {
    if (empty($body['apply_channel'])) {
        if ($required) jsonError(400, 'กรุณาเลือกลูกค้า');
        return null;
    }
    if (!$accountId) jsonError(400, 'กรุณาเลือกลูกค้า');

    $roleId = trim((string)($body['channel_role_id'] ?? ''));
    $st = $db->prepare('SELECT customer_role_name, is_intermediary, requires_note, is_active FROM customer_roles WHERE customer_role_id = ?');
    $st->execute([$roleId]);
    $role = $st->fetch(PDO::FETCH_ASSOC);
    if (!$role || (!(int)$role['is_active'] && $roleId !== ($current['channel_role_id'] ?? null))) jsonError(400, 'กรุณาเลือกช่องทางและประเภทของดีลนี้');
    $roleNote = trim((string)($body['channel_role_note'] ?? ''));
    if ((int)$role['requires_note'] && $roleNote === '') jsonError(400, 'กรุณาพิมพ์ระบุ "' . $role['customer_role_name'] . '"');
    $roleNote = (int)$role['requires_note'] ? mb_substr($roleNote, 0, 255) : null;

    // ตลาด (ดีลนี้ขายไปตลาดไหน) — เก็บเป็นชื่อในช่อง specialization เดิม ให้รายงานใช้ต่อได้
    $industryId = trim((string)($body['deal_industry_id'] ?? ''));
    $market = null;
    $marketNote = null;
    if ($industryId !== '') {
        $chk = $db->prepare('SELECT customer_industry_name, requires_note, is_active FROM customer_industries WHERE customer_industry_id = ?');
        $chk->execute([$industryId]);
        $ind = $chk->fetch(PDO::FETCH_ASSOC);
        if (!$ind || (!(int)$ind['is_active'] && $ind['customer_industry_name'] !== ($current['specialization'] ?? null))) jsonError(400, 'ตลาดที่เลือกไม่ถูกต้อง');
        $market = $ind['customer_industry_name'];
        // ตัวเลือกที่ต้องพิมพ์ระบุ (ธง requires_note เช่น อื่นๆ — 2026-11-23) บังคับพิมพ์ / ตัวเลือกอื่นล้างข้อความ
        if ((int)$ind['requires_note']) {
            $marketNote = mb_substr(trim((string)($body['specialization_note'] ?? '')), 0, 255);
            if ($marketNote === '') jsonError(400, 'กรุณาพิมพ์ระบุกลุ่มตลาด "' . $ind['customer_industry_name'] . '"');
        }
    }

    if (!(int)$role['is_intermediary']) {
        $segment = (string)($body['segment'] ?? '');
        if (!in_array($segment, ['Gov', 'Private', 'Individual'], true)) jsonError(400, 'กรุณาเลือกประเภท (หน่วยงานรัฐ / หน่วยงานเอกชน / บุคคลทั่วไป)');
        if ($market === null) jsonError(400, 'กรุณาเลือกว่าดีลนี้ขายไปตลาดไหน');
        return ['sales_channel' => 'direct', 'channel_role_id' => $roleId, 'channel_role_note' => $roleNote,
                'end_user_name' => null, 'segment' => $segment, 'specialization' => $market, 'specialization_note' => $marketNote];
    }
    $endUserName = mb_substr(trim((string)($body['end_user_name'] ?? '')), 0, 255);
    return ['sales_channel' => 'indirect', 'channel_role_id' => $roleId, 'channel_role_note' => $roleNote,
            'end_user_name' => $endUserName !== '' ? $endUserName : null, 'segment' => null, 'specialization' => $market, 'specialization_note' => $marketNote];
}

// ข้อความประวัติดีล เช่น "ขายผ่านคนกลาง — ผู้รับเหมา — ลูกค้าปลายทาง: โรงพยาบาล X" / "ขายตรง"
function dealChannelLabel(PDO $db, ?string $channel, ?string $roleId, ?string $roleNote, ?string $endUserName): string {
    if (!$channel) return 'ยังไม่ระบุ';
    if ($channel === 'direct') return 'ขายตรง';
    $label = 'ขายผ่านคนกลาง';
    if ($roleId) {
        $st = $db->prepare('SELECT customer_role_name FROM customer_roles WHERE customer_role_id = ?');
        $st->execute([$roleId]);
        $name = $st->fetchColumn();
        if ($name) $label .= ' — ' . $name . ($roleNote ? ' (' . $roleNote . ')' : '');
    }
    return $label . ' — ลูกค้าปลายทาง: ' . ($endUserName ?: 'ยังไม่ทราบ');
}

// ─── POST create ─────────────────────────────────────────────────────────────
function createItem(PDO $db, array $user, array $body): void {
    // ชื่อโครงการไม่บังคับ (ยืนยันจากผู้ใช้ 2026-10-23 — อนาคตอาจกลับมาบังคับทั้งหมด) ไม่ใส่ = ค่าว่าง (คอลัมน์ NOT NULL รับ '' ได้)
    $title = trim($body['title'] ?? '');

    $assignTo = in_array($user['role'], ['admin','salesadmin','manager']) && !empty($body['assigned_to'])
        ? (int)$body['assigned_to']
        : (int)$user['id'];

    // ธุรการขายเปิดดีลแทน Sale (Sales Ops — ยืนยันจากผู้ใช้ 2026-12-04): บังคับเลือก Sale เจ้าของดีล และต้องเป็น Sale ที่ใช้งานอยู่
    // ไม่ใช้ค่าตั้งต้นเป็นตัวธุรการเอง (ดีลจะไม่มี Sale ดูแล) — admin / หัวหน้า คงกติกาเดิม (ไม่เลือก = ตัวเอง)
    if ($user['role'] === 'salesadmin') {
        if (empty($body['assigned_to'])) jsonError(400, 'กรุณาเลือก Sale เจ้าของดีล');
        $saleChk = $db->prepare("SELECT 1 FROM users WHERE id = ? AND role = 'sale' AND is_active = 1");
        $saleChk->execute([$assignTo]);
        if (!$saleChk->fetchColumn()) jsonError(400, 'Sale ที่เลือกไม่ถูกต้อง หรือไม่ได้ใช้งานแล้ว');
    }

    // บังคับเลือกแหล่งที่มาเอง ไม่เติมค่าให้ (ยืนยันจากผู้ใช้ 2026-09-23) — เดิม fallback เป็น 'self_prospect' ซึ่งไม่มีอยู่ใน ENUM
    // ของ pipeline_items.source_type ทำให้ INSERT ล้มด้วย "Database error" ภาษาอังกฤษถ้าหน้าเว็บไม่ได้ส่งค่ามา
    $sourceType    = $body['source_type'] ?? '';
    if (!in_array($sourceType, ['self_sourced', 'purchased_data', 'ebidding'], true)) jsonError(400, 'กรุณาเลือกแหล่งที่มาของงาน');
    $announcementId = $body['announcement_id'] ?? null;

    // บังคับผูกหน่วยงาน/บริษัท (account) + ผู้ติดต่อ (ชื่อ+เบอร์โทร) ตอนสร้างดีลใหม่ฝั่งขายตรงเท่านั้น (ยืนยันจากผู้ใช้ 2026-09-22)
    // ไม่บังคับฝั่ง ebidding (mirror งานประมูลที่ auto สร้างจาก api/assignments.php) เพราะตอนนั้นยังไม่มีใครติดต่อหน่วยงานจริงเลย
    $accountId      = !empty($body['account_id']) ? (int)$body['account_id'] : null;
    $channel        = null;   // งานประมูล (mirror) ไม่มีช่องทางขาย
    if ($sourceType !== 'ebidding') {
        $body['stage'] = 'Interest';   // ดีลใหม่เริ่มที่สนใจ/ติดต่อเสมอ — Sale ต้องสร้างดีลตั้งแต่ได้งาน (ยืนยันจากผู้ใช้ 2026-11-02)
        if (!$accountId)    jsonError(400, 'กรุณาเลือกหรือสร้างหน่วยงาน/บริษัท');
        // ผู้ติดต่อในดีลอย่างน้อย 1 คน (เลือกคนเดิมของลูกค้า หรือเพิ่มคนใหม่) — แทนการบังคับกรอกชื่อ+เบอร์ช่องเดียวแบบเดิม (2026-09-28)
        if (!dealContactsFromBody($body)) jsonError(400, 'กรุณาเลือกหรือเพิ่มผู้ติดต่อในดีลอย่างน้อย 1 คน');
        // บังคับเลือกประเภทดีลเอง ไม่ใช้ค่า default 'normal' — กันงานวาง Spec ถูกบันทึกเป็นซื้อทันทีเพราะเผลอไม่ได้เลือก (ยืนยันจากผู้ใช้ 2026-09-23)
        if (empty($body['deal_type_id'])) jsonError(400, 'กรุณาเลือกประเภทดีล');
        // เช่นเดียวกัน: ไม่เติม priority='Medium' / win_probability=20% ให้เองสำหรับดีลขายตรง (ยืนยันจากผู้ใช้ 2026-09-23)
        if (empty($body['priority'])) jsonError(400, 'กรุณาเลือกระดับความสำคัญของดีล');
        if (!isset($body['win_probability']) || $body['win_probability'] === '') jsonError(400, 'กรุณาเลือกโอกาสปิดดีล');
        // บังคับเลือกคู่แข่งตอนสร้างดีลใหม่ — ไม่มี/ไม่รู้ ให้เลือกตัวเลือกพิเศษ "ไม่มีคู่แข่ง"/"ยังไม่ทราบ" (ยืนยันจากผู้ใช้ 2026-09-24)
        // ตอนแก้ไขดีลเก่าไม่บังคับ (ดีลเก่ายังไม่มีข้อมูลคู่แข่ง) — ดู updateItem()
        if ((empty($body['competitor_ids']) || !is_array($body['competitor_ids'])) && trim((string)($body['competitor_other_note'] ?? '')) === '') {
            jsonError(400, 'กรุณาเลือกคู่แข่ง (ถ้าไม่มีหรือไม่ทราบ ให้เลือก "ไม่มีคู่แข่ง" หรือ "ยังไม่ทราบ")');
        }
        // ตรวจผู้ติดต่อใหม่ก่อนบันทึกดีล (เบอร์ผิดรูปแบบ / เบอร์ตรงคนเดิมแต่ชื่อต่าง) — กันดีลถูกบันทึกค้างโดยไม่มีผู้ติดต่อ (2026-09-29)
        precheckDealContacts($db, $accountId, dealContactsFromBody($body));
        // ขายตรง / ผ่านคนกลาง + ลูกค้าปลายทาง บังคับตอนสร้างดีลใหม่ (2026-11-02)
        $channel = dealChannelFromBody($db, $body, $accountId, true);

        // กันกดบันทึกซ้ำ (Idempotency — ยืนยันจากผู้ใช้ 2026-10-23): ผู้ใช้คนเดิม + ลูกค้าเดียวกัน + ชื่อโครงการเดียวกัน ภายใน 60 วินาที
        //   = กดซ้ำ / เน็ตหลุดแล้วกดใหม่ / เปิด 2 แท็บ → ตอบสำเร็จด้วยดีลเดิม ไม่สร้างใหม่ (เดิมได้ดีลซ้ำ 2 รายการ)
        //   GET_LOCK ต่อผู้ใช้ ให้คำสั่งที่มาพร้อมกันรอกันทีละคำสั่ง — ปลดเองเมื่อจบ request (ปิดการเชื่อมต่อ)
        $db->query("SELECT GET_LOCK(CONCAT('deal_create_', " . (int)$user['id'] . "), 10)");
        $dup = $db->prepare("SELECT id FROM pipeline_items
                             WHERE created_by = ? AND account_id = ? AND title = ? AND source_type <> 'ebidding'
                               AND created_at >= NOW() - INTERVAL 60 SECOND
                             ORDER BY id DESC LIMIT 1");
        $dup->execute([(int)$user['id'], $accountId, $title]);
        $dupId = $dup->fetchColumn();
        if ($dupId) {
            echo json_encode(['success' => true, 'id' => (int)$dupId, 'duplicate' => true, 'message' => 'บันทึกดีลนี้แล้ว (กดซ้ำ — ไม่ได้สร้างเพิ่ม)'], JSON_UNESCAPED_UNICODE);
            return;
        }
    }

    // รหัสงานกลาง (project_code): ถ้ามี announcement ต้นทาง (มาจากงานประมูล) ให้ copy รหัสเดิมจาก project_assignments มาใช้ ไม่ออกรหัสใหม่ซ้ำ
    // ถ้าไม่มี (งานขายตรงที่ sale หาเอง) ออกรหัสใหม่ตั้งแต่สร้าง
    // (แก้บั๊ก 2026-09-07: เดิม query ผิดตาราง "announcements" ซึ่งไม่มีคอลัมน์ project_code เลย ต้อง query project_assignments แทน)
    if ($sourceType === 'ebidding' && $announcementId) {
        $annCode = $db->prepare("SELECT project_code FROM project_assignments WHERE announcement_id = ? AND assigned_to = ? ORDER BY id DESC LIMIT 1");
        $annCode->execute([$announcementId, $assignTo]);
        $projectCode = $annCode->fetchColumn() ?: nextProjectCode($db, 'now', (int)$user['id']);
    } else {
        $projectCode = nextProjectCode($db, 'now', (int)$user['id']);
    }

    // วันที่คาดว่าจะส่งมอบ — บังคับเมื่อสร้างดีลที่ขั้นปิดดีลแล้ว (Expected Delivery Date — ยืนยันจากผู้ใช้ 2026-10-07)
    $expectedDelivery = expectedDeliveryFromBody($body);
    if (($body['stage'] ?? 'Interest') === 'Deal Signed' && !$expectedDelivery) jsonError(400, 'กรุณาระบุวันที่คาดว่าจะส่งมอบ (ใส่วันประมาณได้)');

    $stmt = $db->prepare("
        INSERT INTO pipeline_items
            (project_code, source_type, announcement_id, title, client_name, account_id, sales_channel, channel_role_id, channel_role_note, end_user_name, assigned_to,
             stage, deal_type_id, segment, priority, product_category, brand, fee_structure,
             specialization, specialization_note, value, win_probability, expected_close, expected_delivery_date, next_action, next_followup_date, notes,
             created_by, updated_by)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
    ");
    $stmt->execute([
        $projectCode,
        $sourceType,
        $announcementId,
        $title,
        $body['client_name']      ?? null,
        $accountId,
        $channel['sales_channel']     ?? null,
        $channel['channel_role_id']   ?? null,
        $channel['channel_role_note'] ?? null,
        $channel['end_user_name']     ?? null,
        $assignTo,
        $body['stage']            ?? 'Interest',
        resolveDealType($db, $body['deal_type_id'] ?? null),
        // ประเภท/ตลาดของดีล: ดีลขายตรงมาจากส่วน "ดีลนี้ขายแบบไหน" ในฟอร์ม (2026-11-20) / งานประมูลใช้ค่าที่ส่งมาแบบเดิม
        $channel ? $channel['segment'] : (!empty($body['segment']) ? $body['segment'] : null),
        $body['priority']         ?? 'Medium',
        !empty($body['product_category']) ? $body['product_category'] : null,
        !empty($body['brand'])            ? $body['brand']            : null,
        !empty($body['fee_structure'])    ? $body['fee_structure']    : null,
        $channel ? $channel['specialization'] : (!empty($body['specialization']) ? $body['specialization'] : null),
        $channel['specialization_note'] ?? null,
        !empty($body['value'])    ? (float)$body['value'] : null,
        // ใช้ isset แทน !empty — เดิม sale กรอก 0% แล้วถูกเปลี่ยนเป็น 20% เพราะ empty(0) เป็นจริง (default 0.20 เหลือไว้ให้ฝั่ง ebidding เท่านั้น)
        (isset($body['win_probability']) && $body['win_probability'] !== '') ? (float)$body['win_probability'] : 0.20,
        !empty($body['expected_close'])  ? $body['expected_close'] : null,
        $expectedDelivery,
        $body['next_action']      ?? null,
        !empty($body['next_followup_date']) ? $body['next_followup_date'] : null,
        $body['notes']            ?? null,
        // ผู้สร้าง/ผู้แก้ไข = user ที่ login (ไม่ใช่ assigned_to — ธุรการอาจสร้างดีลให้ sale) กฎการสร้าง Database ข้อ 1 (2026-09-26)
        $user['id'],
        $user['id'],
    ]);
    $id = $db->lastInsertId();

    if ($accountId && dealContactsFromBody($body)) saveDealContacts($db, (int)$id, $projectCode, $accountId, $user, dealContactsFromBody($body));
    if (array_key_exists('competitor_ids', $body)) saveDealCompetitors($db, (int)$id, $projectCode, $user, $body['competitor_ids'], $body['competitor_other_note'] ?? '');

    $db->prepare("INSERT INTO pipeline_item_history (pipeline_item_id, project_code, changed_by, old_stage, new_stage, note) VALUES (?, ?, ?, NULL, ?, 'สร้างดีลใหม่')")
       ->execute([$id, $projectCode, $user['id'], $body['stage'] ?? 'Interest']);

    // สร้างดีลที่ขั้นปิดดีลได้เลย → แจ้งหัวหน้า (2026-10-08)
    if (in_array($body['stage'] ?? 'Interest', ['Deal Signed', 'Delivered'], true)) notifyDealWon($db, 'direct', (int)$id, $user);
    // ดีลขายตรงใหม่ → แจ้งหัวหน้า ตามแบบที่ admin ตั้ง (ทุกดีล / มูลค่าถึงเกณฑ์) (2026-10-21)
    notifyDealCreated($db, (int)$id, $user, 'create');
    // คนอื่น (ธุรการ / หัวหน้า / admin) เปิดดีลให้ → แจ้ง Sale เจ้าของดีล (ยืนยันจากผู้ใช้ 2026-12-04)
    if ($sourceType !== 'ebidding' && $assignTo !== (int)$user['id']) notifyDealCreatedForSale($db, (int)$id, $assignTo, $user);

    echo json_encode(['success' => true, 'id' => $id, 'message' => 'เพิ่มรายการสำเร็จ'], JSON_UNESCAPED_UNICODE);
}

// ผูกผู้ติดต่อเข้ากับ account ที่ระบุ — ใช้เบอร์โทรเช็คก่อนว่ามีคนนี้อยู่แล้วหรือยัง (เช่น sale เพิ่มดีลที่ 2 ให้บริษัทเดิม คุยกับคนเดิม) กันสร้างซ้ำ
// ใช้ร่วมกันทั้งตอนสร้างดีลใหม่ (createItem, บังคับกรอก) และแก้ไขดีลเก่า (updateItem, ไม่บังคับ — เรียกเฉพาะเมื่อมีข้อมูลส่งมา)
// $userId = ผู้ใช้ที่ login — บันทึกเป็นผู้สร้าง/ผู้แก้ไขของผู้ติดต่อที่สร้างใหม่ (ยืนยันจากผู้ใช้ 2026-09-26)
// ตรวจผู้ติดต่อใหม่ในดีลก่อนบันทึกอะไรลง DB — ชื่อ/เบอร์ครบ, รูปแบบเบอร์ถูก, เบอร์ไม่ชนคนเดิมที่ชื่อต่างกัน (ตอบ error ทันที)
// เบอร์ไม่บังคับ + คนละชื่อใช้เบอร์เดียวกันได้ (ยืนยันจากผู้ใช้ 2026-10-23) — ตรวจแค่ชื่อครบ + รูปแบบเบอร์ถ้าใส่มา
function precheckDealContacts(PDO $db, ?int $accountId, array $list): void {
    foreach ($list as $item) {
        if (!empty($item['contact_id'])) continue;
        $nc = $item['new_contact'] ?? [];
        if (trim($nc['full_name'] ?? '') === '') jsonError(400, 'กรุณากรอกชื่อผู้ติดต่อ');
        normalizePhone(trim($nc['phone'] ?? ''), 'เบอร์โทรผู้ติดต่อ');
    }
}

// ผู้ติดต่อใหม่ที่ส่งมากับดีล (รูปแบบเดิม — ฟอร์มปัจจุบันบันทึกผ่าน api/contacts.php ก่อนแล้วส่ง contact_id)
// คนเดิม = ชื่อเดียวกัน (ตัดคำนำหน้า) ในลูกค้าเดียวกัน → ใช้คนเดิม / เบอร์ไม่บังคับ และไม่ใช้ระบุตัวคนแล้ว (ยืนยันจากผู้ใช้ 2026-10-23)
function upsertDealContact(PDO $db, ?int $accountId, string $contactName, string $contactPhone, string $contactPosition, ?int $userId = null): ?int {
    if (!$accountId || !$contactName) return null;
    $contactPhone = normalizePhone($contactPhone, 'เบอร์โทรผู้ติดต่อ');
    if ($existing = findContactByName($db, $accountId, $contactName)) return (int)$existing['id'];
    $db->prepare('INSERT INTO contacts (account_id, full_name, phone, position, created_by, updated_by) VALUES (?, ?, ?, ?, ?, ?)')
       ->execute([$accountId, $contactName, $contactPhone, $contactPosition ?: null, $userId, $userId]);
    return (int)$db->lastInsertId();
}

// ─── ผู้ติดต่อในดีล (Opportunity Contact Roles — ยืนยันจากผู้ใช้ 2026-09-28) ───
// ผู้ติดต่อยังอยู่ที่ลูกค้า (contacts) / ดีลเลือกว่าใครเกี่ยวข้อง + บทบาท (contact_roles) + คนหลัก 1 คน — ตาราง pipeline_item_contacts

// master บทบาท — ส่งทุกแถวรวมที่ซ่อน (ดีลเก่าที่ใช้บทบาทนั้นยังแสดงชื่อได้) ฟอร์มกรองเฉพาะที่ใช้งานเอง
function getContactRoles(PDO $db): void {
    $rows = $db->query("SELECT contact_role_id, contact_role_name, contact_role_description, sort_order, is_active FROM contact_roles ORDER BY sort_order, contact_role_name")->fetchAll();
    echo json_encode(['success' => true, 'items' => $rows], JSON_UNESCAPED_UNICODE);
}

function dealContacts(PDO $db, int $itemId): array {
    $stmt = $db->prepare("
        SELECT pic.contact_id, pic.contact_role_id, r.contact_role_name, pic.is_primary,
               c.full_name, c.phone, c.position
        FROM pipeline_item_contacts pic
        JOIN contacts c ON c.id = pic.contact_id
        LEFT JOIN contact_roles r ON r.contact_role_id = pic.contact_role_id
        WHERE pic.pipeline_item_id = ?
        ORDER BY pic.is_primary DESC, c.full_name
    ");
    $stmt->execute([$itemId]);
    return $stmt->fetchAll();
}

// อ่านรายการผู้ติดต่อในดีลจาก body: deal_contacts = [{contact_id | new_contact:{full_name,phone,position}, contact_role_id, is_primary}]
// รองรับรูปแบบเดิม (contact_name / contact_phone / contact_position) = เพิ่มผู้ติดต่อ 1 คนเป็นคนหลัก
function dealContactsFromBody(array $body): array {
    if (isset($body['deal_contacts']) && is_array($body['deal_contacts'])) return array_values(array_filter($body['deal_contacts'], 'is_array'));
    $name = trim($body['contact_name'] ?? ''); $phone = trim($body['contact_phone'] ?? '');
    if ($name === '' && $phone === '') return [];
    return [['new_contact' => ['full_name' => $name, 'phone' => $phone, 'position' => trim($body['contact_position'] ?? '')], 'contact_role_id' => null, 'is_primary' => true]];
}

// บันทึกผู้ติดต่อในดีลแบบ "แทนที่ทั้งชุด" (แบบเดียวกับ saveDealCompetitors) — คนที่อยู่เดิมไม่ถูกลบแล้วใส่ใหม่ created_by/created_at เดิมยังอยู่
// ผู้ติดต่อเดิมต้องเป็นของลูกค้าเดียวกับดีล / คนใหม่ต้องมีชื่อ+เบอร์ (เบอร์ตรงกับคนเดิมของลูกค้า = ใช้คนเดิม ไม่สร้างซ้ำ)
// คนหลักมีได้ 1 คน — ไม่ได้เลือก ให้คนแรกเป็นคนหลัก
function saveDealContacts(PDO $db, int $itemId, ?string $projectCode, int $accountId, array $user, array $list): void {
    $activeRoles = $db->query("SELECT contact_role_id FROM contact_roles")->fetchAll(PDO::FETCH_COLUMN);
    $chk = $db->prepare('SELECT 1 FROM contacts WHERE id = ? AND account_id = ?');
    $rows = [];
    foreach ($list as $item) {
        if (!empty($item['contact_id'])) {
            $cid = (int)$item['contact_id'];
            $chk->execute([$cid, $accountId]);
            if (!$chk->fetchColumn()) jsonError(400, 'ผู้ติดต่อที่เลือกไม่ได้อยู่ในหน่วยงาน/บริษัทนี้');
        } else {
            $nc = $item['new_contact'] ?? [];
            $name = trim($nc['full_name'] ?? ''); $phone = trim($nc['phone'] ?? '');
            if ($name === '')  jsonError(400, 'กรุณากรอกชื่อผู้ติดต่อ');   // เบอร์ไม่บังคับ (2026-10-23)
            $cid = upsertDealContact($db, $accountId, $name, $phone, trim($nc['position'] ?? ''), (int)$user['id']);
        }
        $role = ($item['contact_role_id'] ?? '') !== '' ? (string)$item['contact_role_id'] : null;
        if ($role !== null && !in_array($role, $activeRoles, true)) jsonError(400, 'บทบาทผู้ติดต่อไม่ถูกต้อง');
        $rows[$cid] = ['role' => $role, 'primary' => !empty($item['is_primary']) ? 1 : 0];   // เลือกคนเดิมซ้ำ = ใช้ค่าล่าสุด
    }
    // คนหลัก 1 คนเสมอ
    $primaries = array_keys(array_filter($rows, fn($r) => $r['primary'] === 1));
    foreach ($rows as $cid => &$r) $r['primary'] = 0;
    unset($r);
    if ($rows) $rows[$primaries[0] ?? array_key_first($rows)]['primary'] = 1;

    $ids = array_keys($rows);
    if ($ids) {
        $in = implode(',', array_fill(0, count($ids), '?'));
        $db->prepare("DELETE FROM pipeline_item_contacts WHERE pipeline_item_id = ? AND contact_id NOT IN ($in)")->execute(array_merge([$itemId], $ids));
    } else {
        $db->prepare('DELETE FROM pipeline_item_contacts WHERE pipeline_item_id = ?')->execute([$itemId]);
    }
    // แถวเดิมที่ค่าเหมือนเดิมไม่ถูกเปลี่ยนผู้แก้ไข (updated_by ต้องอยู่ก่อนช่องที่แก้ — MySQL ทำจากซ้ายไปขวา)
    $up = $db->prepare("INSERT INTO pipeline_item_contacts (pipeline_item_id, contact_id, project_code, contact_role_id, is_primary, created_by, updated_by)
                        VALUES (?, ?, ?, ?, ?, ?, ?)
                        ON DUPLICATE KEY UPDATE
                            updated_by = IF(contact_role_id <=> VALUES(contact_role_id) AND is_primary <=> VALUES(is_primary) AND project_code <=> VALUES(project_code), updated_by, VALUES(updated_by)),
                            contact_role_id = VALUES(contact_role_id), is_primary = VALUES(is_primary), project_code = VALUES(project_code)");
    foreach ($rows as $cid => $r) {
        $up->execute([$itemId, $cid, $projectCode, $r['role'], $r['primary'], $user['id'], $user['id']]);
    }
}

// ─── กติกาบันทึกผลดีลขายตรง (ยืนยันจากผู้ใช้ 2026-09-25) — แบบเดียวกับงานประมูล (api/assignments.php's validateLostResult) ───
// เหตุผลส่งมาเป็นรหัส win_loss_reason_id (เปลี่ยนจากข้อความ 2026-09-25) ต้องอยู่ใน master win_loss_reasons (applies_to = sales / both)
// เหตุผลที่ตั้ง requires_note (เช่น อื่นๆ) ต้องมีรายละเอียด — helper อยู่ใน includes/win_loss_reason_helper.php
function requireSalesNoteForReason(array $reason, array $body): void {
    $error = winLossNoteError($reason, $body);
    if ($error) jsonError(400, $error);
}
// Lost: เหตุผล + ผู้ชนะ (บังคับทุกครั้ง ไม่รู้ = "ยังไม่ทราบ") + ราคาคู่แข่ง/มูลค่าดีลเรา เมื่อเหตุผล requires_winner=1 ("ต้องกรอกราคา")
function validateSalesLost(PDO $db, array $body): void {
    if (empty($body['win_loss_reason_id'])) jsonError(400, 'กรุณาเลือกเหตุผลที่ไม่สำเร็จ');
    $r = findWinLossReason($db, $body['win_loss_reason_id'], 'lost', 'sales');
    if (!$r) jsonError(400, 'เหตุผลที่ไม่สำเร็จไม่อยู่ในรายการ');
    requireSalesNoteForReason($r, $body);

    $winnerId = !empty($body['winner_competitor_id']) ? (int)$body['winner_competitor_id'] : 0;
    if (!$winnerId) jsonError(400, 'กรุณาเลือกผู้ชนะ (ถ้าไม่รู้หรือไม่มีผู้ชนะ ให้เลือก "ยังไม่ทราบ")');
    $c = $db->prepare('SELECT competitor_code FROM competitors WHERE competitor_id = ?');
    $c->execute([$winnerId]);
    $winner = $c->fetch();
    if (!$winner) jsonError(400, 'ไม่พบผู้ชนะในรายชื่อคู่แข่ง');
    // เช็คจากรหัสตายตัว CP-NONE แทนชื่อภาษาไทย — admin แก้ชื่อตัวเลือกพิเศษได้โดยกติกาไม่พัง (2026-09-26)
    if ($winner['competitor_code'] === 'CP-NONE') {
        jsonError(400, 'เลือก "ไม่มีคู่แข่ง" เป็นผู้ชนะไม่ได้ — ถ้าไม่รู้ให้เลือก "ยังไม่ทราบ"');
    }
    // ราคาคู่แข่งไม่บังคับในงานขายตรง (ลูกค้าเอกชนมักไม่บอก — ยืนยันจากผู้ใช้ 2026-10-02) ติดตามผ่านรายงานการใช้งานแทน
    // เหตุผลที่ต้องมีราคาเทียบ (requires_winner) ยังบังคับมูลค่าที่เราเสนอ / งานประมูลบังคับราคาผู้ชนะใน api/assignments.php
    if ((int)$r['requires_winner'] === 1) {
        if (!isset($body['value']) || $body['value'] === '' || (float)$body['value'] <= 0) {
            jsonError(400, 'กรุณากรอกมูลค่าที่เราเสนอ');
        }
    }
}
// Deal Signed: เหตุผลต้องอยู่ใน master และ "อื่นๆ" ต้องมีรายละเอียด (ตรวจเมื่อส่งเหตุผลมา — ฟอร์มแก้ไขดีลที่ไม่ได้ส่งเหตุผลไม่ติด)
function validateSalesWinReason(PDO $db, array $body): void {
    $r = findWinLossReason($db, $body['win_loss_reason_id'], 'won', 'sales');
    if (!$r) jsonError(400, 'เหตุผลที่ปิดดีลได้ไม่อยู่ในรายการ');
    requireSalesNoteForReason($r, $body);
}

// ดีลมีคำขอใบเสนอราคาที่ยังไม่ยกเลิก (รอออกใบ / รับเรื่องแล้ว / ออกใบแล้ว) = ล็อกลูกค้าของดีล (2026-11-26) — ยังไม่มีตารางคำขอ = ไม่ล็อก
function dealAccountLocked(PDO $db, int $pipelineItemId): bool {
    try {
        $st = $db->prepare("SELECT 1 FROM quote_requests WHERE pipeline_item_id = ? AND status <> 'cancelled' LIMIT 1");
        $st->execute([$pipelineItemId]);
        return (bool)$st->fetchColumn();
    } catch (PDOException $e) {
        return false;
    }
}

// ─── PUT update ──────────────────────────────────────────────────────────────
function updateItem(PDO $db, array $user, int $id, array $body): void {
    if (!$id) jsonError(400, 'กรุณาระบุ id');

    // Ownership check
    $owner = $db->prepare("SELECT assigned_to, stage, project_code, account_id, source_type, announcement_id, expected_delivery_date, delivered_date,
                                  value, win_probability, expected_close, sales_channel, channel_role_id, channel_role_note, end_user_name, specialization, specialization_note FROM pipeline_items WHERE id = ?");
    $owner->execute([$id]);
    $row = $owner->fetch();
    if (!$row) jsonError(404, 'ไม่พบรายการ');
    if ($user['role'] === 'sale' && $row['assigned_to'] != $user['id']) jsonError(403, 'ไม่มีสิทธิ์');
    // กันบันทึกทับ: ฟอร์มส่งค่าตอนเปิดหน้าต่างมา (_base) — มีช่องไหนในฐานข้อมูลเปลี่ยนไปแล้ว ตอบ 409 ไม่บันทึก (2026-10-30)
    if (isset($body['_base']) && is_array($body['_base'])) guardDealConflict($db, $id, $body['_base']);

    // ล็อกลูกค้าของดีล (กฎ Taiyo — ยืนยันจากผู้ใช้ 2026-11-26): ดีลขายตรงที่มีคำขอใบเสนอราคาที่ยังไม่ยกเลิก (รอออกใบ / รับเรื่องแล้ว / ออกใบแล้ว)
    //   เปลี่ยนไปผูกลูกค้ารายอื่นไม่ได้ — ใบเสนอราคา รหัส ERP เบอร์ และที่อยู่ที่เติมกลับจากใบ ผูกกับลูกค้ารายเดิม
    //   Sale / หัวหน้า = ห้าม · ธุรการขาย / admin = ได้ เมื่อยืนยันในหน้าจอแล้ว (confirm_change_account)
    //   ดีลเก่าที่ยังไม่ผูกลูกค้า ผูกครั้งแรกได้เสมอ / งานประมูลมีกติกาเปลี่ยนลูกค้าของตัวเอง (api/assignments.php link_account)
    //   เปลี่ยนลูกค้าทุกครั้ง (ล็อกหรือไม่) จดประวัติดีลหลังบันทึก — ดู $accountChange ด้านล่าง
    $accountChange = null;
    if (array_key_exists('account_id', $body) && $row['source_type'] !== 'ebidding') {
        $oldAccountId = (int)($row['account_id'] ?? 0);
        $newAccountId = (int)($body['account_id'] ?: 0);
        if ($newAccountId !== $oldAccountId) {
            if ($oldAccountId && dealAccountLocked($db, $id)) {
                if (!in_array($user['role'], ['admin', 'salesadmin'], true)) {
                    jsonError(403, 'ดีลนี้มีคำขอใบเสนอราคาหรือออกใบเสนอราคาแล้ว — เปลี่ยนลูกค้าไม่ได้ (ชื่อ เบอร์ ที่อยู่ แก้ได้ที่หน้าลูกค้า) ถ้าต้องเปลี่ยนเป็นลูกค้ารายอื่น กรุณาแจ้งธุรการขาย');
                }
                if (empty($body['confirm_change_account'])) {
                    jsonError(400, 'ดีลนี้มีคำขอใบเสนอราคาหรือออกใบเสนอราคาแล้ว — ต้องยืนยันการเปลี่ยนลูกค้าก่อนบันทึก');
                }
            }
            $accountChange = ['old' => $oldAccountId, 'new' => $newAccountId];
        }
    }

    // ช่องทางของดีล 3 ชั้น (2026-11-20) — ฟอร์มส่ง apply_channel มา = บันทึกช่องทาง / ประเภท / ตลาด / ชื่อลูกค้าปลายทาง
    // ไม่บังคับดีลเดิม (ดีลก่อนกติกานี้ยังไม่ระบุ แก้ช่องอื่นได้) / งานประมูลไม่ใช้
    $channelAccountId = array_key_exists('account_id', $body) ? ((int)($body['account_id'] ?: 0) ?: null) : ($row['account_id'] ? (int)$row['account_id'] : null);
    $channel = $row['source_type'] !== 'ebidding' ? dealChannelFromBody($db, $body, $channelAccountId, false, $row) : null;
    if ($channel) unset($body['segment'], $body['specialization'], $body['specialization_note']);

    $allowed = ['stage','priority','segment','product_category','brand','fee_structure',
                'specialization','value','win_probability','expected_close',
                'next_action','next_followup_date','notes','win_loss_note',
                'winner_competitor_id','winning_price',
                'order_date','title','client_name','source_type','assigned_to','account_id'];   // delivered_date ตรวจแยกด้านล่าง (2026-10-07)

    $fields = []; $params = [];
    foreach ($allowed as $f) {
        if (array_key_exists($f, $body)) {
            $fields[]  = "{$f} = ?";
            // title เป็น NOT NULL และไม่บังคับกรอก (2026-10-23) → ว่าง = '' ไม่ใช่ NULL
            if ($f === 'title') { $params[] = trim((string)($body[$f] ?? '')); continue; }
            $params[]  = ($body[$f] === '' || $body[$f] === null) ? null : $body[$f];
        }
    }
    if ($channel) {
        foreach (['sales_channel', 'channel_role_id', 'channel_role_note', 'end_user_name', 'segment', 'specialization', 'specialization_note'] as $f) { $fields[] = "{$f} = ?"; $params[] = $channel[$f]; }
    }
    // deal_type_id เป็น NOT NULL (FK -> deal_types) — แยกจาก loop ด้านบนที่แปลงค่าว่างเป็น null
    if (array_key_exists('deal_type_id', $body)) {
        $fields[] = 'deal_type_id = ?';
        $params[] = resolveDealType($db, $body['deal_type_id']);
    }
    // เหตุผลแพ้/ชนะ — เก็บรหัส + ชื่อ ณ วันที่บันทึกลงคอลัมน์ข้อความเดิม (เปลี่ยนจากข้อความ 2026-09-25)
    if (array_key_exists('win_loss_reason_id', $body)) {
        $reasonId   = !empty($body['win_loss_reason_id']) ? (int)$body['win_loss_reason_id'] : null;
        $reasonName = $reasonId ? winLossReasonName($db, $reasonId) : null;
        if ($reasonId && $reasonName === null) jsonError(400, 'ไม่พบเหตุผลที่เลือก');
        $fields[] = 'win_loss_reason_id = ?'; $params[] = $reasonId;
        $fields[] = 'win_loss_reason = ?';    $params[] = $reasonName;
    }
    // วันที่คาดว่าจะส่งมอบ (Expected Delivery Date — ยืนยันจากผู้ใช้ 2026-10-07): ส่งมา = บันทึก (ตรวจรูปแบบ) / ว่าง = ล้าง
    $newExpectedDelivery = $row['expected_delivery_date'];
    if (array_key_exists('expected_delivery_date', $body)) {
        $newExpectedDelivery = expectedDeliveryFromBody($body);
        $fields[] = 'expected_delivery_date = ?'; $params[] = $newExpectedDelivery;
    }
    // วันที่ส่งมอบจริง (ยืนยันจากผู้ใช้ 2026-10-07): ส่งมา = ตรวจรูปแบบ + ห้ามเกินวันนี้ / ยอดรายได้รายเดือนนับตามวันนี้
    $newDelivered = $row['delivered_date'];
    if (array_key_exists('delivered_date', $body)) {
        $newDelivered = normalizeDeliveredDate($body['delivered_date']);
        if ($newDelivered === false)    jsonError(400, 'วันที่ส่งมอบจริงไม่ถูกต้อง');
        if ($newDelivered === 'future') jsonError(400, 'วันที่ส่งมอบจริงต้องไม่เกินวันนี้');
        $fields[] = 'delivered_date = ?'; $params[] = $newDelivered;
    }
    // กติกาบันทึกผลดีลขายตรง (ยืนยันจากผู้ใช้ 2026-09-25) — mirror งานประมูล (ebidding) ใช้กติกาของ api/assignments.php แทน
    $newStage = $body['stage'] ?? null;
    // ปิดดีลได้ (เข้าขั้น Deal Signed จากขั้นอื่น) ต้องมีวันคาดส่งมอบ — ให้ฝ่ายจัดส่ง forecast ก่อนออก SO / ดีลที่ปิดไปก่อนหน้านี้ไม่ย้อนบังคับ
    if ($row['source_type'] !== 'ebidding' && $newStage === 'Deal Signed' && $row['stage'] !== 'Deal Signed' && !$newExpectedDelivery) {
        jsonError(400, 'กรุณาระบุวันที่คาดว่าจะส่งมอบ (ใส่วันประมาณได้)');
    }
    if ($row['source_type'] !== 'ebidding') {
        if ($newStage === 'Lost') {
            validateSalesLost($db, $body);
        } elseif (!empty($body['win_loss_reason_id'])
                  && in_array($newStage ?? $row['stage'], ['Deal Signed', 'Delivered'], true)) {
            validateSalesWinReason($db, $body);
        }
        // ย้ายจากขั้นที่มีผลแล้ว (Deal Signed/Delivered/Lost) กลับไปขั้นที่ยังไม่จบ → ล้างผลแพ้/ชนะที่ตัวดีล (ยืนยันจากผู้ใช้ 2026-09-25)
        // ค่าเดิมไม่หาย เพราะถูกเก็บไว้ในแถวประวัติตอนบันทึกผลแล้ว — ล้างเฉพาะช่องที่ไม่ได้ส่งมา กันกำหนดคอลัมน์ซ้ำใน UPDATE
        $resultStages  = ['Deal Signed', 'Delivered', 'Lost'];
        $leavingResult = $newStage !== null && in_array($row['stage'], $resultStages, true) && !in_array($newStage, $resultStages, true);
        if ($leavingResult) {
            $clearColumns = ['win_loss_reason_id' => ['win_loss_reason_id', 'win_loss_reason'], 'win_loss_note' => ['win_loss_note'],
                             'winner_competitor_id' => ['winner_competitor_id'], 'winning_price' => ['winning_price']];
            foreach ($clearColumns as $bodyKey => $columns) {
                if (array_key_exists($bodyKey, $body)) continue;
                foreach ($columns as $col) $fields[] = "{$col} = NULL";
            }
        } elseif ($newStage !== null && $newStage !== 'Lost' && $row['stage'] === 'Lost' && !array_key_exists('winner_competitor_id', $body)) {
            // ย้ายจาก Lost ไป Deal Signed/Delivered (แก้ผลผิด) → ล้างผู้ชนะ/ราคาผู้ชนะที่ไม่เกี่ยวแล้ว
            $fields[] = 'winner_competitor_id = NULL';
            $fields[] = 'winning_price = NULL';
        }
    }
    // แก้เฉพาะผู้ติดต่อในดีลก็ได้ (ไม่มีช่องอื่นเปลี่ยน) — นับเป็นการแก้ดีล บันทึกผู้แก้ไข (2026-09-28)
    if (empty($fields) && !array_key_exists('deal_contacts', $body)) jsonError(400, 'ไม่มีข้อมูลที่จะอัปเดต');

    // Auto set order_date when Deal Signed
    if (isset($body['stage']) && $body['stage'] === 'Deal Signed' && empty($body['order_date'])) {
        $fields[] = "order_date = CURDATE()";
    }
    // เข้าขั้นส่งสินค้าแล้วโดยไม่ส่งวันที่มา (เช่น API เดิม) → ใช้วันนี้ — ปกติหน้าเว็บส่งวันที่ส่งจริงมาด้วย (2026-10-07)
    if (isset($body['stage']) && $body['stage'] === 'Delivered' && $row['stage'] !== 'Delivered' && !$newDelivered) {
        $fields[] = "delivered_date = CURDATE()";
    }

    // ผู้แก้ไขล่าสุด = user ที่ login (กฎการสร้าง Database ข้อ 1 — 2026-09-26)
    $fields[] = 'updated_by = ?'; $params[] = $user['id'];

    // ตรวจผู้ติดต่อใหม่ก่อนบันทึกดีล (เหมือนตอนสร้าง) — กันดีลถูกแก้ไปครึ่งเดียว (2026-09-29)
    $precheckAccountId = array_key_exists('account_id', $body) ? (int)($body['account_id'] ?: 0) : (int)($row['account_id'] ?? 0);
    if ($precheckAccountId && array_key_exists('deal_contacts', $body)) precheckDealContacts($db, $precheckAccountId, dealContactsFromBody($body));

    // ค่าก่อนแก้ของช่องทั่วไป + ผู้ติดต่อในดีล — ใช้จดประวัติ "แก้ไขข้อมูลดีล: …" หลังบันทึก (2026-12-02)
    $trackedBefore  = dealTrackedFieldValues($db, $id);
    $contactsBefore = array_key_exists('deal_contacts', $body) ? dealContactsSignature($db, $id) : null;

    $params[] = $id;
    $db->prepare("UPDATE pipeline_items SET " . implode(', ', $fields) . " WHERE id = ?")->execute($params);
    // เปลี่ยนลูกค้าของดีล → บันทึกประวัติดีล (Field History — 2026-11-26) เดิมไม่มีร่องรอยว่าดีลเคยผูกกับลูกค้ารายใด
    if ($accountChange) {
        $accLabel = function (int $accId) use ($db): string {
            if (!$accId) return 'ยังไม่ผูกลูกค้า';
            $a = $db->prepare('SELECT account_code, name FROM accounts WHERE id = ?');
            $a->execute([$accId]);
            $r = $a->fetch(PDO::FETCH_ASSOC);
            return $r ? "{$r['account_code']} {$r['name']}" : "ลูกค้า id {$accId}";
        };
        $stageNow = $body['stage'] ?? $row['stage'];
        $db->prepare('INSERT INTO pipeline_item_history (pipeline_item_id, project_code, changed_by, old_stage, new_stage, note) VALUES (?, ?, ?, ?, ?, ?)')
           ->execute([$id, $row['project_code'], $user['id'], $stageNow, $stageNow,
                      'เปลี่ยนลูกค้า: ' . $accLabel($accountChange['old']) . ' → ' . $accLabel($accountChange['new'])]);
    }
    // เปลี่ยนช่องทาง / ประเภทคนกลาง / ชื่อลูกค้าปลายทาง → บันทึกประวัติดีล (Field History)
    if ($channel && ($channel['sales_channel'] !== $row['sales_channel']
                     || $channel['channel_role_id'] !== $row['channel_role_id']
                     || $channel['channel_role_note'] !== $row['channel_role_note']
                     || $channel['end_user_name'] !== $row['end_user_name'])) {
        $stageNow = $body['stage'] ?? $row['stage'];
        $db->prepare('INSERT INTO pipeline_item_history (pipeline_item_id, project_code, changed_by, old_stage, new_stage, note) VALUES (?, ?, ?, ?, ?, ?)')
           ->execute([$id, $row['project_code'], $user['id'], $stageNow, $stageNow,
                      'ช่องทางขาย: ' . dealChannelLabel($db, $row['sales_channel'], $row['channel_role_id'], $row['channel_role_note'], $row['end_user_name'])
                      . ' → ' . dealChannelLabel($db, $channel['sales_channel'], $channel['channel_role_id'], $channel['channel_role_note'], $channel['end_user_name'])]);
    }

    // ผู้ติดต่อในดีล: บันทึกเฉพาะเมื่อฟอร์มส่งมา (ปุ่มเลื่อนขั้น/ปิดดีลที่ส่งแค่ stage ไม่แตะ) — ตอนแก้ไขไม่บังคับ เพราะดีลเก่ายังไม่มี (2026-09-28)
    $updatedAccountId = array_key_exists('account_id', $body) ? (int)($body['account_id'] ?: 0) : (int)($row['account_id'] ?? 0);
    if ($updatedAccountId && (array_key_exists('deal_contacts', $body) || trim($body['contact_name'] ?? '') !== '')) {
        saveDealContacts($db, $id, $row['project_code'], $updatedAccountId, $user, dealContactsFromBody($body));
    } elseif ($updatedAccountId !== (int)($row['account_id'] ?? 0)) {
        // เปลี่ยนลูกค้าแต่ไม่ได้ส่งผู้ติดต่อมา → ผู้ติดต่อของลูกค้าเดิมไม่เกี่ยวกับดีลนี้แล้ว
        $db->prepare('DELETE pic FROM pipeline_item_contacts pic JOIN contacts c ON c.id = pic.contact_id WHERE pic.pipeline_item_id = ? AND NOT (c.account_id <=> ?)')
           ->execute([$id, $updatedAccountId ?: null]);
    }
    // เลื่อนวันคาดส่งมอบ (มีค่าเดิมแล้วเปลี่ยน) → บันทึกประวัติ ฝ่ายจัดส่งเห็นว่างานไหนเลื่อน (Field History — 2026-10-07)
    logExpectedDeliveryChange($db, $id, $row['project_code'], (int)$user['id'], $row['expected_delivery_date'], $newExpectedDelivery, $newStage ?? $row['stage']);
    logDeliveredDateChange($db, $id, $row['project_code'], (int)$user['id'], $row['delivered_date'], $newDelivered, $newStage ?? $row['stage']);
    // ช่องที่กระทบยอดคาดการณ์ (มูลค่า / โอกาสปิดดีล / วันคาดปิดดีล) แก้แล้วบันทึกประวัติ (Field History Tracking — ยืนยันจากผู้ใช้ 2026-10-30)
    logDealKeyFieldChanges($db, $id, $row, $body, (int)$user['id'], $newStage ?? $row['stage']);
    // แก้คู่แข่งเฉพาะเมื่อส่ง competitor_ids มา (ปุ่มเลื่อนขั้น/ปิดดีลที่ส่งแค่ stage จะไม่ล้างคู่แข่งทิ้ง)
    if (array_key_exists('competitor_ids', $body)) saveDealCompetitors($db, $id, $row['project_code'], $user, $body['competitor_ids'], $body['competitor_other_note'] ?? '');
    // ช่องทั่วไปที่ยังไม่มีประวัติของตัวเอง (วันนัดติดตาม / สิ่งที่ต้องทำต่อ / หมายเหตุ ฯลฯ) → 1 บรรทัดต่อการบันทึก (2026-12-02)
    logDealOtherFieldChanges($db, $id, $row['project_code'], $trackedBefore, $contactsBefore, (int)$user['id'], $newStage ?? $row['stage']);

    // บันทึก log เฉพาะตอน stage เปลี่ยนค่าจริงๆ (ไม่ใช่ทุกครั้งที่ update ฟิลด์อื่น)
    if (isset($body['stage']) && $body['stage'] !== $row['stage']) {
        // เปลี่ยนเป็นขั้นที่มีผล (Deal Signed/Delivered/Lost) → เก็บผลแพ้/ชนะ ณ ตอนนี้ไว้ในแถวประวัติด้วย (ยืนยันจากผู้ใช้ 2026-09-25)
        // อ่านค่าหลัง UPDATE แล้ว จึงได้ค่าที่บันทึกจริง / ผู้ชนะ+ราคาผู้ชนะเก็บเฉพาะ Lost
        $snap = ['win_loss_reason_id' => null, 'win_loss_note' => null, 'winner_competitor_id' => null, 'winning_price' => null, 'value' => null];
        if (in_array($body['stage'], ['Deal Signed', 'Delivered', 'Lost'], true)) {
            $snapStmt = $db->prepare('SELECT win_loss_reason_id, win_loss_note, winner_competitor_id, winning_price, value FROM pipeline_items WHERE id = ?');
            $snapStmt->execute([$id]);
            $snap = $snapStmt->fetch();
            if ($body['stage'] !== 'Lost') { $snap['winner_competitor_id'] = null; $snap['winning_price'] = null; }
        }
        $db->prepare("INSERT INTO pipeline_item_history (pipeline_item_id, project_code, changed_by, old_stage, new_stage,
                          win_loss_reason_id, win_loss_note, winner_competitor_id, winning_price, value)
                      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
           ->execute([$id, $row['project_code'], $user['id'], $row['stage'], $body['stage'],
                      $snap['win_loss_reason_id'], $snap['win_loss_note'], $snap['winner_competitor_id'], $snap['winning_price'], $snap['value']]);

        // ปิดดีลแล้วแต่ลูกค้ายังไม่มีหน้าบัญชี ERP → แจ้งธุรการขาย (ครั้งเดียวต่อดีล — ยืนยันจากผู้ใช้ 2026-09-28)
        notifyErpPendingIfNeeded($db, $id, $user);

        // เพิ่งปิดดีลได้ (จากขั้นที่ยังไม่ชนะ) → แจ้งหัวหน้า — ดีลคู่ของงานประมูล/ดีลย้อนหลังข้ามในฟังก์ชัน (ยืนยันจากผู้ใช้ 2026-10-08)
        if (in_array($body['stage'], ['Deal Signed', 'Delivered'], true) && !in_array($row['stage'], ['Deal Signed', 'Delivered'], true)) {
            notifyDealWon($db, 'direct', $id, $user);
        // ดีลไม่สำเร็จ (Lost) → แจ้งหัวหน้า — ดีลคู่ของงานประมูล/ดีลย้อนหลังข้ามในฟังก์ชัน (ยืนยันจากผู้ใช้ 2026-10-08)
        } elseif ($body['stage'] === 'Lost') {
            notifyDealLost($db, 'direct', $id, $user);
        } else {
            // เปลี่ยนขั้นอื่น → ตามตาราง "แจ้งเมื่องานเข้าขั้น" (2026-10-22) — ดีลคู่งานประมูล/ข้อมูลย้อนหลังข้ามในฟังก์ชัน
            notifyStageChanged($db, 'direct', $id, $row['stage'], $body['stage'], (int)$user['id']);
        }

        // ดีลออกจากสถานะที่ขอใบเสนอราคาได้ (ปิดดีล / ส่งสินค้า / ไม่สำเร็จ) → คำขอที่ค้างยกเลิกเอง (2026-10-14)
        cancelStaleQuoteRequests($db, (int)$user['id']);
    }

    // ข้อมูลย้อนหลัง "ตรวจแล้ว" (รายงานการใช้งาน — ยืนยันจากผู้ใช้ 2026-09-30)
    // ต้องเลื่อนสถานะเท่านั้น — กดบันทึกฟอร์มเฉยๆ ไม่นับ
    // - ขายตรงที่นำเข้าจากใบเสนอราคา (เริ่มที่ Send PI): ยังเป็นใบเสนอราคาจริง → ปุ่มยืนยัน confirmImportReview / ไม่ใช่งานจริง → ลบดีล
    // - งานประมูล mirror (นำเข้าที่ชนะการประมูล): ยังรอส่งมอบ → ปุ่มยืนยันใน bid-pipeline (api/assignments.php confirm_import_review)
    if (isset($body['stage']) && $body['stage'] !== $row['stage']) {
        markImportReviewed($db, $user, $id, $row['source_type'] === 'ebidding' ? (int)$row['announcement_id'] : null);
    }
    // แก้มูลค่าดีล → แบบ ข (มูลค่าถึงเกณฑ์) แจ้งหัวหน้าเมื่อเพิ่งถึงเกณฑ์ / แบบ ก ไม่แจ้งตอนแก้ (ฟังก์ชันตรวจเอง, ครั้งเดียวต่อดีล — 2026-10-21)
    if (array_key_exists('value', $body)) notifyDealCreated($db, $id, $user, 'value');
    echo json_encode(['success' => true, 'message' => 'อัปเดตสำเร็จ'], JSON_UNESCAPED_UNICODE);
}

// ─── POST confirm_import_review ──────────────────────────────────────────────
// ปุ่ม "ตรวจแล้ว — ยังเป็นใบเสนอราคาอยู่" ของดีลขายตรงที่นำเข้าย้อนหลัง (ยืนยันจากผู้ใช้ 2026-09-30)
// แยกดีลที่ยังเป็น PI จริง ออกจากดีลที่ยังไม่มีใครตรวจ — เฉพาะ sale เจ้าของดีล / ธุรการขาย / admin
function confirmImportReview(PDO $db, array $user, int $id): void {
    if (!$id) jsonError(400, 'กรุณาระบุ id');
    if (!in_array($user['role'], ['sale', 'salesadmin', 'admin'], true)) jsonError(403, 'เฉพาะ Sale เจ้าของดีล ธุรการขาย หรือ admin');
    $stmt = $db->prepare("SELECT pi.assigned_to, pi.stage, pi.source_type, q.reviewed_at
                          FROM pipeline_items pi JOIN quotation_import_log q ON q.pipeline_item_id = pi.id WHERE pi.id = ?");
    $stmt->execute([$id]);
    $row = $stmt->fetch();
    if (!$row || $row['source_type'] === 'ebidding') jsonError(404, 'ดีลนี้ไม่ใช่ข้อมูลย้อนหลังที่นำเข้า');
    if ($user['role'] === 'sale' && $row['assigned_to'] != $user['id']) jsonError(403, 'ไม่มีสิทธิ์');
    if ($row['reviewed_at'] !== null) jsonError(400, 'ดีลนี้ตรวจแล้ว');
    if ($row['stage'] !== 'Send PI') jsonError(400, 'ยืนยันได้เฉพาะดีลที่ยังอยู่ขั้นส่งใบเสนอราคา');
    markImportReviewed($db, $user, $id, null, ['sale', 'salesadmin', 'admin']);
    echo json_encode(['success' => true, 'message' => 'บันทึกว่าตรวจแล้ว'], JSON_UNESCAPED_UNICODE);
}

// ─── DELETE ──────────────────────────────────────────────────────────────────
function deleteItem(PDO $db, array $user, int $id): void {
    if (!$id) jsonError(400, 'กรุณาระบุ id');
    if ($user['role'] === 'sale') {
        $check = $db->prepare("SELECT assigned_to FROM pipeline_items WHERE id = ?");
        $check->execute([$id]);
        $row = $check->fetch();
        if (!$row || $row['assigned_to'] != $user['id']) jsonError(403, 'ไม่มีสิทธิ์');
    }
    // ดีลที่มีคำขอใบเสนอราคาแล้วเป็นงานจริง ลบไม่ได้ (เก็บ log คำขอ — 2026-10-14) ให้เปลี่ยนเป็นไม่สำเร็จแทน
    $qr = $db->prepare('SELECT quote_request_code FROM quote_requests WHERE pipeline_item_id = ? LIMIT 1');
    $qr->execute([$id]);
    if ($qrCode = $qr->fetchColumn()) jsonError(400, "ดีลนี้มีคำขอใบเสนอราคา ({$qrCode}) แล้ว ลบไม่ได้ — ถ้าไม่ได้งาน ให้เปลี่ยนเป็น \"ไม่สำเร็จ\" แทน");
    // ลบดีลนำเข้าย้อนหลัง = ตรวจแล้ว (sale ดูแล้วตัดสินว่าไม่ใช่งานจริง — ยืนยันจากผู้ใช้ 2026-09-30) บันทึกผู้ลบ/เวลาก่อนลบ
    markImportReviewed($db, $user, $id);
    $db->prepare("DELETE FROM pipeline_items WHERE id = ?")->execute([$id]);
    echo json_encode(['success' => true, 'message' => 'ลบสำเร็จ'], JSON_UNESCAPED_UNICODE);
}

// ─── POST transfer_import ────────────────────────────────────────────────────
// "ไม่ใช่งานของฉัน" ของดีลขายตรงนำเข้าที่รอตรวจ — โอนให้ sale คนอื่นเอง (ยืนยันจากผู้ใช้ 2026-10-01)
// นับว่าผู้โอนตรวจแล้ว / บันทึกประวัติ (ขั้นเดิม + หมายเหตุ) / แจ้งเตือนคนรับ — sale เจ้าของดีล / ธุรการขาย / admin
function transferImportDeal(PDO $db, array $user, int $id, int $newSale): void {
    if (!$id) jsonError(400, 'กรุณาระบุ id');
    if (!in_array($user['role'], ['sale', 'salesadmin', 'admin'], true)) jsonError(403, 'ไม่มีสิทธิ์');
    $stmt = $db->prepare("SELECT pi.assigned_to, pi.stage, pi.source_type, pi.project_code, pi.title, pi.client_name, pi.value, q.reviewed_at, u.full_name AS old_name
                          FROM pipeline_items pi JOIN quotation_import_log q ON q.pipeline_item_id = pi.id
                          JOIN users u ON u.id = pi.assigned_to WHERE pi.id = ?");
    $stmt->execute([$id]);
    $row = $stmt->fetch();
    if (!$row || $row['source_type'] === 'ebidding') jsonError(404, 'ดีลนี้ไม่ใช่ข้อมูลย้อนหลังที่นำเข้า');
    if ($user['role'] === 'sale' && $row['assigned_to'] != $user['id']) jsonError(403, 'ไม่มีสิทธิ์');
    if ($row['reviewed_at'] !== null || $row['stage'] !== 'Send PI') jsonError(400, 'ดีลนี้ตรวจแล้ว');
    if (!$newSale || $newSale === (int)$row['assigned_to']) jsonError(400, 'กรุณาเลือก Sale คนอื่น');
    $u = $db->prepare("SELECT full_name FROM users WHERE id = ? AND role = 'sale' AND is_active = 1");
    $u->execute([$newSale]);
    $newName = $u->fetchColumn();
    if (!$newName) jsonError(404, 'ไม่พบ Sale ที่เลือก');

    markImportReviewed($db, $user, $id, null, ['sale', 'salesadmin', 'admin']);
    $db->prepare('UPDATE pipeline_items SET assigned_to = ?, updated_by = ? WHERE id = ?')->execute([$newSale, $user['id'], $id]);
    $note = "โอนดีลจาก {$row['old_name']} ไป {$newName} (ไม่ใช่งานของผู้โอน — ตรวจข้อมูลย้อนหลัง)";
    $db->prepare('INSERT INTO pipeline_item_history (pipeline_item_id, project_code, changed_by, old_stage, new_stage, note) VALUES (?, ?, ?, ?, ?, ?)')
       ->execute([$id, $row['project_code'], $user['id'], $row['stage'], $row['stage'], $note]);
    // ตอบกลับก่อน แล้วแจ้งผู้รับโอนเบื้องหลัง (ยืนยันจากผู้ใช้ 2026-10-01)
    // กระดิ่ง + LINE ผ่านศูนย์กลางแจ้งเตือน / อีเมลตามหน้าตั้งค่าการแจ้งเตือน + การตั้งค่าของผู้รับ (2026-10-08)
    respondThenContinue(null, 'โอนดีลแล้ว');
    $fromName = $db->prepare('SELECT full_name FROM users WHERE id = ?');
    $fromName->execute([$user['id']]);
    $from = $fromName->fetchColumn() ?: $row['old_name'];
    $value = $row['value'] !== null ? number_format((float)$row['value'], 0, '.', ',') . ' บาท' : '-';
    $sent = notify($db, 'deal_transferred', $newSale, [
        'title'      => 'มีดีลขายตรงโอนมาให้คุณ',
        'body'       => "{$row['project_code']} {$row['title']} — โอนมาจาก {$row['old_name']}",
        'ref_id'     => $id,
        'line_title' => '🔄 มีดีลขายตรงโอนมาให้คุณ',
        'line_body'  => "{$row['project_code']} {$row['title']}\nลูกค้า: " . ($row['client_name'] ?: '-') . "\nมูลค่า: {$value}\nสถานะ: ส่ง PI / ใบเสนอราคา\nโอนโดย: {$from}",
    ], (int)$user['id']);
    // sendTransferEmail เช็คหน้าตั้งค่าการแจ้งเตือน + การตั้งค่าผู้รับ แล้วบันทึกผลการส่ง (2026-10-08)
    sendTransferEmail($db, $newSale, [
        'kind' => 'ดีล', 'page' => 'sales-pipeline.html', 'project_code' => $row['project_code'], 'title' => $row['title'],
        'client' => $row['client_name'], 'value' => $row['value'], 'status' => 'ส่ง PI / ใบเสนอราคา',
        'from_name' => $from,
    ], 'deal_transferred', $sent['notification_id'], (int)$user['id']);
}

// แจ้ง Sale เจ้าของดีลว่ามีคนเปิดดีลให้ (Owner ≠ Creator แบบ Salesforce "Send notification email" — ยืนยันจากผู้ใช้ 2026-12-04)
// ใช้เรื่องแจ้งเตือน deal_transferred เดิม (ดีลขายตรงมาเป็นของคุณ) — กระดิ่ง + LINE ตามหน้าตั้งค่าการแจ้งเตือน / ไม่ส่งอีเมล
// แจ้งไม่สำเร็จไม่กระทบการสร้างดีล
function notifyDealCreatedForSale(PDO $db, int $itemId, int $saleId, array $user): void {
    try {
        $st = $db->prepare("SELECT pi.project_code, pi.title, pi.value, COALESCE(a.name, pi.client_name) AS client
                            FROM pipeline_items pi LEFT JOIN accounts a ON a.id = pi.account_id WHERE pi.id = ?");
        $st->execute([$itemId]);
        $deal = $st->fetch(PDO::FETCH_ASSOC);
        if (!$deal) return;
        $nameStmt = $db->prepare('SELECT full_name FROM users WHERE id = ?');
        $nameStmt->execute([$user['id']]);
        $creator = $nameStmt->fetchColumn() ?: ($user['username'] ?? '');
        $value = $deal['value'] !== null ? number_format((float)$deal['value'], 0, '.', ',') . ' บาท' : '-';
        notify($db, 'deal_transferred', $saleId, [
            'title'      => 'มีดีลขายตรงใหม่เปิดให้คุณ',
            'body'       => "{$deal['project_code']} {$deal['title']} — เปิดโดย {$creator}",
            'ref_id'     => $itemId,
            'line_title' => '🆕 มีดีลขายตรงใหม่เปิดให้คุณ',
            'line_body'  => "{$deal['project_code']} {$deal['title']}\nลูกค้า: " . ($deal['client'] ?: '-') . "\nมูลค่า: {$value}\nสถานะ: สนใจ / ติดต่อ\nเปิดโดย: {$creator}",
        ], (int)$user['id']);
    } catch (Throwable $e) {
        error_log("[notify] deal_created_for_sale {$itemId}: " . $e->getMessage());
    }
}

// ─── Helpers ─────────────────────────────────────────────────────────────────
// วันที่คาดว่าจะส่งมอบจาก body (includes/delivery_helper.php) — ผิดรูปแบบตอบ error
function expectedDeliveryFromBody(array $body): ?string {
    $v = normalizeExpectedDelivery($body['expected_delivery_date'] ?? null);
    if ($v === false) jsonError(400, 'วันที่คาดว่าจะส่งมอบไม่ถูกต้อง');
    return $v;
}

function periodDateRange(string $period): ?array {
    $today = new DateTime();
    switch ($period) {
        case 'month':
            $start = new DateTime($today->format('Y-m-01'));
            $end   = (clone $start)->modify('+1 month');
            return [$start->format('Y-m-d'), $end->format('Y-m-d')];
        case 'quarter':
            $qStartMonth = intdiv(((int)$today->format('n')) - 1, 3) * 3 + 1;
            $start = new DateTime($today->format('Y') . '-' . str_pad((string)$qStartMonth, 2, '0', STR_PAD_LEFT) . '-01');
            $end   = (clone $start)->modify('+3 months');
            return [$start->format('Y-m-d'), $end->format('Y-m-d')];
        case 'year':
            $start = new DateTime($today->format('Y') . '-01-01');
            $end   = (clone $start)->modify('+1 year');
            return [$start->format('Y-m-d'), $end->format('Y-m-d')];
        default:
            return null;
    }
}

function buildWhere(array $user, bool $includePeriod = true): array {
    // หน้านี้คือ "งานขายตรง" ล้วนๆ — ไม่แสดงงานที่ mirror มาจากงานประมูล (source_type='ebidding') เด็ดขาด
    // ไม่ว่าจะเป็น Kanban board, ตาราง, หรือการ์ดสถิติ ข้อมูลนั้นยังถูกบันทึกไว้ใน DB ตามปกติ (ให้หน้าอื่น/รายงานอื่นดึงไปใช้ได้)
    // แค่ไม่แสดงบนหน้านี้เท่านั้น — งานประมูลให้ดู bid-pipeline.html แทน
    $conds = ["pi.source_type != 'ebidding'"]; $params = [];
    if ($user['role'] === 'sale') {
        $conds[]  = 'pi.assigned_to = ?';
        $params[] = $user['id'];
    } elseif (!empty($_GET['assigned_to'])) {
        $conds[]  = 'pi.assigned_to = ?';
        $params[] = (int)$_GET['assigned_to'];
    }
    if (!empty($_GET['stage'])) {
        $conds[]  = 'pi.stage = ?';
        $params[] = $_GET['stage'];
    }
    if (!empty($_GET['source_type'])) {
        $conds[]  = 'pi.source_type = ?';
        $params[] = $_GET['source_type'];
    }
    if (!empty($_GET['segment'])) {
        $conds[]  = 'pi.segment = ?';
        $params[] = $_GET['segment'];
    }
    // กรองตามช่วงเวลา (เดือนนี้/ไตรมาสนี้/ปีนี้) โดยอิงวันที่สร้างรายการ (created_at) — ไม่ส่ง period หรือ 'all' = ไม่กรอง
    // $includePeriod=false ใช้ตอนคำนวณการ์ดสถิติด้านบนของ sales-pipeline.html ซึ่งต้องแสดงตลอดกาล/real-time
    // เสมอ ไม่ขึ้นกับตัวกรอง period บน toolbar ของ Kanban board (เหมือน api/assignments.php's getKanban())
    if ($includePeriod) {
        $range = periodDateRange($_GET['period'] ?? 'all');
        if ($range) {
            $conds[]  = 'pi.created_at >= ? AND pi.created_at < ?';
            $params[] = $range[0];
            $params[] = $range[1];
        }
    }
    $where = $conds ? 'WHERE ' . implode(' AND ', $conds) : '';
    return [$where, $params];
}

/**
 * ประวัติการแก้ช่องสำคัญของดีล (Field History Tracking แบบ Salesforce — ยืนยันจากผู้ใช้ 2026-10-30 แบบ ข)
 * มูลค่า / โอกาสปิดดีล / วันคาดปิดดีล — 3 ช่องที่ใช้คำนวณยอดคาดการณ์ (Weighted Pipeline) / ค่าเปลี่ยนจริงเท่านั้น (ส่งค่าเดิมมาไม่บันทึก)
 * ที่มา: Sale แก้มูลค่าให้ตรงใบเสนอราคาแล้วไม่มีประวัติ (PJ-261027-002) / ระบบเปลี่ยนมูลค่าตามใบ บันทึกแยกใน applyQuoteIssued อยู่แล้ว
 * 1 ช่อง = 1 แถวประวัติ (สถานะเดิม → เดิม + หมายเหตุ "แก้… X → Y")
 */
function logDealKeyFieldChanges(PDO $db, int $id, array $old, array $body, int $userId, string $stage): void {
    $notes = [];
    if (array_key_exists('value', $body)) {
        $o = $old['value'] !== null ? (float)$old['value'] : null;
        $n = ($body['value'] === '' || $body['value'] === null) ? null : (float)$body['value'];
        if (($o === null) !== ($n === null) || ($o !== null && abs($o - $n) >= 0.01)) {
            $notes[] = 'แก้มูลค่าดีล ' . ($o === null ? '(ว่าง)' : number_format($o, 2)) . ' → ' . ($n === null ? '(ว่าง)' : number_format($n, 2));
        }
    }
    if (array_key_exists('win_probability', $body)) {
        $o = $old['win_probability'] !== null ? (int)round((float)$old['win_probability'] * 100) : null;
        $n = ($body['win_probability'] === '' || $body['win_probability'] === null) ? null : (int)round((float)$body['win_probability'] * 100);
        if ($o !== $n) $notes[] = 'แก้โอกาสปิดดีล ' . ($o === null ? '(ว่าง)' : $o . '%') . ' → ' . ($n === null ? '(ว่าง)' : $n . '%');
    }
    if (array_key_exists('expected_close', $body)) {
        $o = $old['expected_close'] ? substr((string)$old['expected_close'], 0, 10) : null;
        $n = !empty($body['expected_close']) ? substr((string)$body['expected_close'], 0, 10) : null;
        if ($o !== $n) $notes[] = 'แก้วันคาดปิดดีล ' . ($o ? thaiShortDate($o) : '(ว่าง)') . ' → ' . ($n ? thaiShortDate($n) : '(ว่าง)');
    }
    $ins = $db->prepare('INSERT INTO pipeline_item_history (pipeline_item_id, project_code, changed_by, old_stage, new_stage, note) VALUES (?, ?, ?, ?, ?, ?)');
    foreach ($notes as $note) $ins->execute([$id, $old['project_code'], $userId, $stage, $stage, $note]);
}

/**
 * จดทุกครั้งที่แก้ข้อมูลดีล (Activity History — ยืนยันจากผู้ใช้ 2026-12-02)
 * ที่มา: รายงานกิจกรรมรายสัปดาห์ข้อ 4 ต้องรู้ว่า Sale สร้างดีลแล้วกลับมาอัปเดตสม่ำเสมอไหม — เดิมการแก้ช่องทั่วไปไม่มีประวัติ
 *        ระบบจำแค่ผู้แก้ / เวลาแก้ล่าสุด (updated_by / updated_at) จึงนับย้อนหลังเป็นจำนวนครั้งไม่ได้
 * กติกา: 1 ครั้งที่กดบันทึก = 1 บรรทัด "แก้ไขข้อมูลดีล: ชื่อช่อง, ชื่อช่อง" / จดเฉพาะช่องที่ค่าเปลี่ยนจริง (กดบันทึกเปล่าไม่จด)
 *        จดชื่อช่องอย่างเดียว ไม่จดค่าเดิม → ใหม่ (ข้อความยาว) / ช่องที่มีประวัติของตัวเองอยู่แล้วไม่จดซ้ำ:
 *        มูลค่า โอกาสปิด วันคาดปิด (logDealKeyFieldChanges) · ลูกค้า · ช่องทางขาย · วันคาดส่งมอบ · วันส่งจริง · สถานะ
 * เพิ่มช่องที่ติดตาม: เพิ่มใน dealTrackedFields() (ชื่อคอลัมน์ => ชื่อที่แสดง)
 * ใช้ฟังก์ชันแทน const: ไฟล์นี้เรียก updateItem() จากส่วนบนของไฟล์ ก่อนที่บรรทัด const ด้านล่างจะถูกรัน (ฟังก์ชันถูกยกขึ้น แต่ const ไม่)
 */
function dealTrackedFields(): array {
    return [
        'title' => 'ชื่องาน', 'priority' => 'ความสำคัญ', 'deal_type_id' => 'ประเภทดีล',
        'product_category' => 'หมวดสินค้า', 'brand' => 'แบรนด์', 'fee_structure' => 'ค่าธรรมเนียม',
        'next_followup_date' => 'วันนัดติดตาม', 'next_action' => 'สิ่งที่ต้องทำต่อ', 'notes' => 'หมายเหตุ',
    ];
}

function dealTrackedFieldValues(PDO $db, int $id): array {
    $st = $db->prepare('SELECT ' . implode(', ', array_keys(dealTrackedFields())) . ' FROM pipeline_items WHERE id = ?');
    $st->execute([$id]);
    return $st->fetch(PDO::FETCH_ASSOC) ?: [];
}

// ผู้ติดต่อในดีลเป็นข้อความเดียว (ใคร / บทบาท / คนหลัก) — ใช้เทียบก่อน-หลังบันทึก
function dealContactsSignature(PDO $db, int $id): string {
    $st = $db->prepare('SELECT contact_id, contact_role_id, is_primary FROM pipeline_item_contacts WHERE pipeline_item_id = ? ORDER BY contact_id');
    $st->execute([$id]);
    return json_encode($st->fetchAll(PDO::FETCH_NUM));
}

function logDealOtherFieldChanges(PDO $db, int $id, ?string $projectCode, array $before, ?string $contactsBefore, int $userId, string $stage): void {
    $after = dealTrackedFieldValues($db, $id);
    $norm  = fn($v): string => trim((string)($v ?? ''));
    $changed = [];
    foreach (dealTrackedFields() as $col => $label) {
        if ($norm($before[$col] ?? null) !== $norm($after[$col] ?? null)) $changed[] = $label;
    }
    if ($contactsBefore !== null && $contactsBefore !== dealContactsSignature($db, $id)) $changed[] = 'ผู้ติดต่อในดีล';
    if (!$changed) return;
    $db->prepare('INSERT INTO pipeline_item_history (pipeline_item_id, project_code, changed_by, old_stage, new_stage, note) VALUES (?, ?, ?, ?, ?, ?)')
       ->execute([$id, $projectCode, $userId, $stage, $stage, 'แก้ไขข้อมูลดีล: ' . implode(', ', $changed)]);
}

/**
 * กันบันทึกทับ (Optimistic Locking แบบ Salesforce — ยืนยันจากผู้ใช้ 2026-10-30)
 * ที่มา: Sale เปิดหน้าต่างดีลค้างไว้ ธุรการออกใบ (ระบบเปลี่ยนมูลค่า/สถานะ) แล้ว Sale กดบันทึก → ค่าเก่าในฟอร์มทับ (PJ-261027-002)
 * $base = ค่าตอนเปิดหน้าต่าง (ช่องเดียวกับ SP_LOCK_FIELDS ใน sales-pipeline.html) — ช่องไหนในฐานข้อมูลไม่ตรง = มีคนเปลี่ยนไปแล้ว
 * ตอบ 409 + conflicts[{field, label, opened, current}] + last_change (ประวัติล่าสุดของดีล) — หน้าเว็บให้โหลดข้อมูลล่าสุดก่อน
 */
function guardDealConflict(PDO $db, int $id, array $base): void {
    $lockFields = ['title' => 'ชื่อโครงการ', 'stage' => 'สถานะ', 'value' => 'มูลค่า', 'win_probability' => 'โอกาสปิดดีล',
                   'expected_close' => 'วันคาดปิดดีล', 'priority' => 'ระดับความสำคัญของดีล', 'product_category' => 'หมวดสินค้า',
                   'brand' => 'แบรนด์', 'fee_structure' => 'ค่าตอบแทนคนกลาง (Fee Structure)', 'next_action' => 'สิ่งที่ต้องทำต่อ',
                   'next_followup_date' => 'วันนัดติดตาม', 'notes' => 'หมายเหตุ', 'deal_type_id' => 'ประเภทดีล', 'assigned_to' => 'Sale', 'account_id' => 'ลูกค้า',
                   // ส่วน "ดีลนี้ขายแบบไหน" — Sale แก้ได้ต่อดีลทุกช่อง (2026-11-20)
                   'sales_channel' => 'ช่องทาง (ขายตรง / ผ่านคนกลาง)', 'channel_role_id' => 'ประเภทช่องทาง', 'channel_role_note' => 'ข้อความระบุประเภทช่องทาง',
                   'segment' => 'ประเภท (รัฐ / เอกชน / บุคคลทั่วไป)', 'specialization' => 'ตลาดของดีล', 'specialization_note' => 'ข้อความระบุกลุ่มตลาด', 'competitor_other_note' => 'คู่แข่งอื่น (พิมพ์เอง)', 'end_user_name' => 'ชื่อลูกค้าปลายทาง'];
    $st = $db->prepare('SELECT ' . implode(', ', array_keys($lockFields)) . ' FROM pipeline_items WHERE id = ?');
    $st->execute([$id]);
    $cur = $st->fetch(PDO::FETCH_ASSOC);
    if (!$cur) return;
    // เทียบแบบไม่สนรูปแบบ: ตัวเลขเทียบค่า (300000 = "300000.00") / ว่าง = null / วันที่ตัดเวลา
    $norm = function (string $f, $v): string {
        if ($v === null || $v === '') return '';
        if (in_array($f, ['value', 'win_probability'], true)) return number_format((float)$v, 4, '.', '');
        if (in_array($f, ['expected_close', 'next_followup_date'], true)) return substr((string)$v, 0, 10);
        return trim((string)$v);
    };
    $conflicts = [];
    foreach ($lockFields as $f => $label) {
        if (!array_key_exists($f, $base)) continue;
        if ($norm($f, $base[$f]) !== $norm($f, $cur[$f])) $conflicts[] = ['field' => $f, 'label' => $label, 'opened' => $base[$f], 'current' => $cur[$f]];
    }
    if (!$conflicts) return;
    $h = $db->prepare('SELECT h.changed_at, h.note, u.full_name AS changed_by_name FROM pipeline_item_history h
                       LEFT JOIN users u ON u.id = h.changed_by WHERE h.pipeline_item_id = ? ORDER BY h.changed_at DESC, h.id DESC LIMIT 1');
    $h->execute([$id]);
    http_response_code(409);
    echo json_encode(['success' => false, 'message' => 'ดีลนี้มีการเปลี่ยนแปลงหลังคุณเปิดหน้าต่าง — โหลดข้อมูลล่าสุดก่อนบันทึก',
                      'data' => ['conflicts' => $conflicts, 'last_change' => $h->fetch(PDO::FETCH_ASSOC) ?: null]], JSON_UNESCAPED_UNICODE);
    exit;
}

function jsonError(int $code, string $msg): never {
    http_response_code($code);
    echo json_encode(['success' => false, 'message' => $msg], JSON_UNESCAPED_UNICODE);
    exit;
}
