<?php
// ─── รายงานกิจกรรมรายสัปดาห์ (Weekly Sales Activity Report — ยืนยันจากผู้ใช้ 2026-12-01) ───
// จุดประสงค์: ดูว่า Sale แต่ละคนทำอะไรบ้างในสัปดาห์ (จันทร์–อาทิตย์) แยกตาม activity — admin / manager / viewer เท่านั้น
// activity ที่มี (เพิ่มได้ที่ WEEKLY_ACTIVITIES + weeklyEventsSql):
//   opened = Order ใหม่ (ดีลที่เปิด)  /  won = Order ยืนยัน (ปิดดีลได้ / ชนะการประมูล)  /  lost = Order แพ้ (ปิดดีลไม่ได้ / แพ้การประมูล)
// การเทียบ (มาตรฐานรายงานกิจกรรม — ยืนยันจากผู้ใช้ 2026-12-01):
//   สัปดาห์ที่เลือก vs สัปดาห์ก่อนหน้า + ค่าเฉลี่ย 4 สัปดาห์ก่อนหน้า (ตัวเลขต่อคนน้อย เทียบสัปดาห์ต่อสัปดาห์อย่างเดียวแกว่งมาก)
//   สัปดาห์ปัจจุบันที่ยังไม่จบ → สัปดาห์ก่อนนับถึงเวลาเดียวกัน (เทียบช่วงเท่ากัน)
// กฎธุรกิจ (ยืนยันจากผู้ใช้ 2026-12-01): นับเป็นของ Sale เจ้าของดีล (assigned_to) ไม่ใช่คนกดสร้าง — ดีลงานประมูลธุรการเป็นคนมอบหมาย
//   / งานประมูล "เปิด" = วันที่มอบหมายงานให้ Sale (วันที่สร้างดีลคู่) / รวมงานประมูล + ขายตรง มีป้ายกำกับ
require_once __DIR__ . '/../config/database.php';
require_once __DIR__ . '/../includes/auth_check.php';
require_once __DIR__ . '/../includes/pipeline_snapshot_helper.php';   // ข้อ 5 Weighted pipeline (ยอดรายวัน)

const WEEKLY_ACTIVITIES = [
    'opened' => 'Order ใหม่ (ดีลที่เปิด)',
    'won'    => 'Order ยืนยัน (ปิดดีลได้)',
    'lost'   => 'Order แพ้ (ปิดดีลไม่ได้)',
];
// กติกาการนับของแต่ละ activity แบบสั้น — แสดงใต้หัวกล่องในหน้ารายงาน ให้รู้ว่าตัวเลขคิดมาจากไหน (ยืนยันจากผู้ใช้ 2026-12-01)
// แก้กติกาใน weeklyEventsSql() เมื่อไร ต้องแก้ข้อความนี้ให้ตรงกันด้วย
const WEEKLY_ACTIVITY_RULES = [
    'opened' => 'นับดีลที่สร้างในสัปดาห์นี้ — ขายตรงนับวันที่สร้างดีล / งานประมูลนับวันที่ได้รับมอบหมายงาน',
    'won'    => 'นับดีลที่เปลี่ยนสถานะเป็น "ปิดดีลได้" หรือ "ชนะการประมูล" ในสัปดาห์นี้ (นับครั้งแรกครั้งเดียว)',
    'lost'   => 'นับดีลที่เปลี่ยนสถานะเป็น "ไม่สำเร็จ" หรือ "แพ้การประมูล" ในสัปดาห์นี้ — งานที่ยกเลิกไม่นับเป็นแพ้',
];
// สถานะที่ถือว่า "ได้งานแล้ว" / "แพ้" — ขายตรง + งานประมูล (ยกเลิก ไม่นับเป็นแพ้)
const WEEKLY_WON_STAGES  = ['Deal Signed', 'Delivered', 'ชนะการประมูล', 'ส่งมอบแล้ว'];
const WEEKLY_LOST_STAGES = ['Lost', 'แพ้การประมูล'];
// ข้อ 4 การดูแลดีลหลังสร้าง (ยืนยันจากผู้ใช้ 2026-12-02): ดีลที่ยังต้องตาม = ขายตรงที่ยังไม่ปิด + งานประมูลที่ยังไม่ตัดสินผล
const WEEKLY_OPEN_STAGES = ['Interest', 'Send PI', 'Negotiating', 'รอดำเนินการ', 'รับงาน/ศึกษา TOR', 'จัดเตรียมยื่นข้อเสนอ', 'รอประกาศผล'];
const WEEKLY_STALE_DAYS  = 14;   // ไม่อัปเดตเกินกี่วัน = ค้าง (เท่ากับ usage_stale_days ของรายงานการใช้งานระบบ)
const WEEKLY_NEVER_DAYS  = 7;    // สร้างมาเกินกี่วันแล้วยังไม่เคยอัปเดต = "สร้างแล้วไม่เคยอัปเดต"

$user   = requireRole(['admin', 'manager', 'viewer']);
$db     = (new Database())->getConnection();
$method = $_SERVER['REQUEST_METHOD'];
$action = $_GET['action'] ?? 'summary';

switch ($method) {
    case 'GET':
        switch ($action) {
            case 'summary': weeklySummary($db); break;
            default: jsonResponse(false, null, 'Unknown action', 400);
        }
        break;
    default:
        jsonResponse(false, null, 'Method not allowed', 405);
}

// วันจันทร์ของสัปดาห์ที่มีวันที่นั้น (Y-m-d)
function weeklyMonday(string $date): string {
    $ts = strtotime($date);
    return date('Y-m-d', strtotime('-' . ((int)date('N', $ts) - 1) . ' days', $ts));
}

// เหตุการณ์ของทุก activity ในช่วงเวลาเดียว — 1 แถว = 1 ดีล 1 เหตุการณ์ (activity, pipeline_item_id, event_at)
// opened: วันที่สร้างดีล — ไม่นับดีลที่นำเข้าจากใบเสนอราคาระบบเก่า (created_at เป็นวันที่ของใบเดิม ไม่ใช่งานที่ Sale เปิดในระบบนี้)
// won / lost: ครั้งแรกที่ดีลเข้าสถานะนั้น (ประวัติดีล — งานประมูลบันทึกประวัติที่ตารางเดียวกัน) และตอนนี้ยังอยู่ในสถานะกลุ่มนั้น
//             (กดผิดแล้วแก้กลับ = ไม่นับ) — ดีลนำเข้าย้อนหลังที่ Sale ตรวจแล้วเลื่อนสถานะ นับตามวันที่เลื่อนจริง มีป้าย "ย้อนหลัง"
function weeklyEventsSql(): string {
    $in   = fn(array $stages): string => "'" . implode("','", $stages) . "'";
    $won  = $in(WEEKLY_WON_STAGES);
    $lost = $in(WEEKLY_LOST_STAGES);
    return "
        SELECT 'opened' AS activity, pi.id AS pipeline_item_id, pi.created_at AS event_at
        FROM pipeline_items pi
        WHERE pi.created_at >= :from1 AND pi.created_at < :to1
          AND NOT EXISTS (SELECT 1 FROM quotation_import_log q WHERE q.pipeline_item_id = pi.id)
          AND NOT EXISTS (SELECT 1 FROM quotation_import_log q JOIN project_assignments pa ON pa.id = q.project_assignment_id
                          WHERE pa.project_code = pi.project_code)
        UNION ALL
        SELECT 'won', w.pipeline_item_id, w.event_at
        FROM (SELECT h.pipeline_item_id, MIN(h.changed_at) AS event_at FROM pipeline_item_history h
              WHERE h.new_stage IN ($won) GROUP BY h.pipeline_item_id) w
        JOIN pipeline_items pi ON pi.id = w.pipeline_item_id AND pi.stage IN ($won)
        WHERE w.event_at >= :from2 AND w.event_at < :to2
        UNION ALL
        SELECT 'lost', l.pipeline_item_id, l.event_at
        FROM (SELECT h.pipeline_item_id, MIN(h.changed_at) AS event_at FROM pipeline_item_history h
              WHERE h.new_stage IN ($lost) GROUP BY h.pipeline_item_id) l
        JOIN pipeline_items pi ON pi.id = l.pipeline_item_id AND pi.stage IN ($lost)
        WHERE l.event_at >= :from3 AND l.event_at < :to3";
}

function weeklySummary(PDO $db): void {
    $today   = date('Y-m-d');
    $thisMon = weeklyMonday($today);
    // ค่าตั้งต้น = สัปดาห์ที่จบแล้วล่าสุด / เลือกสัปดาห์อื่นด้วย ?week=วันใดก็ได้ในสัปดาห์นั้น (ห้ามเกินสัปดาห์ปัจจุบัน)
    $week = trim((string)($_GET['week'] ?? ''));
    $d    = DateTime::createFromFormat('Y-m-d', $week);
    $start = ($d && $d->format('Y-m-d') === $week) ? weeklyMonday($week) : date('Y-m-d', strtotime($thisMon . ' -7 days'));
    if ($start > $thisMon) $start = $thisMon;

    $end       = date('Y-m-d', strtotime($start . ' +7 days'));     // วันจันทร์ถัดไป (ไม่รวม)
    $prevStart = date('Y-m-d', strtotime($start . ' -7 days'));
    $avgStart  = date('Y-m-d', strtotime($start . ' -28 days'));    // 4 สัปดาห์ก่อนหน้า (ไม่รวมสัปดาห์ที่เลือก)
    $isCurrent = $start === $thisMon;
    // สัปดาห์ปัจจุบันยังไม่จบ: สัปดาห์ก่อนนับถึงเวลาเดียวกัน
    $now        = date('Y-m-d H:i:s');
    $prevCutoff = $isCurrent ? date('Y-m-d H:i:s', strtotime($now . ' -7 days')) : $start . ' 00:00:00';

    $from = $avgStart . ' 00:00:00';
    $to   = $end . ' 00:00:00';
    $st = $db->prepare("
        SELECT e.activity, e.event_at, pi.id, pi.project_code, pi.title, pi.source_type, pi.stage, pi.value, pi.assigned_to,
               COALESCE(a.name, pi.client_name) AS client_name,
               (EXISTS (SELECT 1 FROM quotation_import_log q WHERE q.pipeline_item_id = pi.id)
                OR EXISTS (SELECT 1 FROM quotation_import_log q JOIN project_assignments pa ON pa.id = q.project_assignment_id
                           WHERE pa.project_code = pi.project_code)) AS is_import
        FROM (" . weeklyEventsSql() . ") e
        JOIN pipeline_items pi ON pi.id = e.pipeline_item_id
        LEFT JOIN announcements ann ON ann.id = pi.announcement_id
        LEFT JOIN accounts a ON a.id = COALESCE(pi.account_id, ann.account_id)
        ORDER BY e.event_at
    ");
    $st->execute([':from1' => $from, ':to1' => $to, ':from2' => $from, ':to2' => $to, ':from3' => $from, ':to3' => $to]);
    $events = $st->fetchAll(PDO::FETCH_ASSOC);

    // คนในรายงาน = Sale ที่ใช้งานอยู่ทุกคน (ไม่มีกิจกรรมก็ต้องเห็น) + เจ้าของดีลคนอื่นที่มีเหตุการณ์ในช่วงนี้
    $people = [];
    foreach ($db->query("SELECT id, full_name, role, is_active, photo_url, avatar_color FROM users WHERE role = 'sale' AND is_active = 1 ORDER BY full_name")
                 ->fetchAll(PDO::FETCH_ASSOC) as $u) {
        $people[(int)$u['id']] = $u;
    }
    $missing = array_diff(array_unique(array_map(fn($e) => (int)$e['assigned_to'], $events)), array_keys($people));
    if ($missing) {
        $in = implode(',', array_fill(0, count($missing), '?'));
        $us = $db->prepare("SELECT id, full_name, role, is_active, photo_url, avatar_color FROM users WHERE id IN ($in)");
        $us->execute(array_values($missing));
        foreach ($us->fetchAll(PDO::FETCH_ASSOC) as $u) $people[(int)$u['id']] = $u;
    }

    $emptyCell = fn(): array => ['count' => 0, 'value' => 0.0, 'prev_count' => 0, 'prev_value' => 0.0, 'avg4_count' => 0.0, 'items' => []];
    $rows = [];
    foreach ($people as $id => $u) {
        $rows[$id] = ['user_id' => $id, 'full_name' => $u['full_name'], 'role' => $u['role'], 'is_active' => (int)$u['is_active'],
                      'photo_url' => $u['photo_url'], 'avatar_color' => $u['avatar_color'], 'activities' => []];
        foreach (WEEKLY_ACTIVITIES as $key => $label) $rows[$id]['activities'][$key] = $emptyCell();
    }

    $startTs = $start . ' 00:00:00';
    $prevTs  = $prevStart . ' 00:00:00';
    foreach ($events as $e) {
        $uid = (int)$e['assigned_to'];
        if (!isset($rows[$uid])) continue;   // เจ้าของดีลถูกลบจากระบบ
        $cell  = &$rows[$uid]['activities'][$e['activity']];
        $value = (float)($e['value'] ?? 0);
        if ($e['event_at'] >= $startTs) {
            $cell['count']++;
            $cell['value'] += $value;
            $cell['items'][] = [
                'project_code' => $e['project_code'], 'title' => $e['title'], 'client_name' => $e['client_name'],
                'source_type'  => $e['source_type'],  'stage' => $e['stage'], 'value' => $e['value'] === null ? null : $value,
                'event_at'     => $e['event_at'],     'is_import' => (int)$e['is_import'],
            ];
        } else {
            $cell['avg4_count']++;   // รวม 4 สัปดาห์ก่อนหน้า — หาร 4 ด้านล่าง
            // สัปดาห์ก่อน: จบแล้ว = ทั้งสัปดาห์ ($prevCutoff = ต้นสัปดาห์ที่เลือก) / สัปดาห์ปัจจุบัน = ถึงเวลาเดียวกันของสัปดาห์ก่อน
            if ($e['event_at'] >= $prevTs && $e['event_at'] < $prevCutoff) {
                $cell['prev_count']++;
                $cell['prev_value'] += $value;
            }
        }
        unset($cell);
    }

    // รายการในสัปดาห์เรียงมูลค่าสูง → ต่ำ (top 3 = 3 รายการแรก) / ยังไม่ระบุมูลค่าอยู่ท้าย
    $totals = [];
    foreach (WEEKLY_ACTIVITIES as $key => $label) $totals[$key] = ['count' => 0, 'value' => 0.0, 'prev_count' => 0, 'prev_value' => 0.0, 'avg4_count' => 0.0];
    foreach ($rows as &$r) {
        foreach ($r['activities'] as $key => &$cell) {
            usort($cell['items'], fn($a, $b) => ($b['value'] ?? -1) <=> ($a['value'] ?? -1));
            $cell['avg4_count'] = round($cell['avg4_count'] / 4, 1);
            foreach (['count', 'value', 'prev_count', 'prev_value', 'avg4_count'] as $f) $totals[$key][$f] += $cell[$f];
        }
        unset($cell);
    }
    unset($r);
    foreach ($totals as &$t) $t['avg4_count'] = round($t['avg4_count'], 1);
    unset($t);

    // ข้อ 4 การดูแลดีลหลังสร้าง + ข้อ 5 Weighted pipeline (2026-12-02) — ต่อเข้าแถวของแต่ละคน
    $hygiene  = weeklyHygiene($db, $startTs, $to, $prevTs, $prevCutoff);
    $weighted = weeklyWeighted($db, $start, $isCurrent);
    $emptyHygiene = ['open_count' => 0, 'touched_open' => 0, 'deals' => 0, 'prev_deals' => 0, 'updates' => 0, 'prev_updates' => 0,
                     'moves' => 0, 'prev_moves' => 0, 'stale_count' => 0, 'never_count' => 0, 'stale_items' => [], 'never_items' => []];
    $hygieneTotal = ['open_count' => 0, 'touched_open' => 0, 'deals' => 0, 'prev_deals' => 0, 'updates' => 0, 'prev_updates' => 0,
                     'moves' => 0, 'prev_moves' => 0, 'stale_count' => 0, 'never_count' => 0];
    foreach ($rows as $uid => &$r) {
        $r['hygiene']  = ($hygiene[$uid] ?? []) + $emptyHygiene;
        $r['weighted'] = ['now' => $weighted['now'][$uid] ?? null, 'prev' => $weighted['prev'][$uid] ?? null];
        foreach ($hygieneTotal as $k => $v) $hygieneTotal[$k] += $r['hygiene'][$k];
    }
    unset($r);

    jsonResponse(true, [
        'today'      => $today,
        'week'       => ['start' => $start, 'end' => date('Y-m-d', strtotime($end . ' -1 day'))],
        'prev_week'  => ['start' => $prevStart, 'end' => date('Y-m-d', strtotime($start . ' -1 day'))],
        'avg_weeks'  => ['start' => $avgStart, 'end' => date('Y-m-d', strtotime($start . ' -1 day'))],
        'is_current' => $isCurrent,
        'prev_until' => $isCurrent ? $prevCutoff : null,
        'can_next'   => !$isCurrent,
        'activities' => array_map(fn($key, $label) => ['key' => $key, 'label' => $label, 'rule' => WEEKLY_ACTIVITY_RULES[$key] ?? ''], array_keys(WEEKLY_ACTIVITIES), WEEKLY_ACTIVITIES),
        'totals'     => $totals,
        'hygiene'    => ['total' => $hygieneTotal, 'stale_days' => WEEKLY_STALE_DAYS, 'never_days' => WEEKLY_NEVER_DAYS,
                         'edit_log_since' => weeklyEditLogSince($db)],
        'weighted'   => ['available' => $weighted['available'], 'now_date' => $weighted['now_date'], 'prev_date' => $weighted['prev_date'],
                         'since' => $weighted['since'], 'is_live' => $weighted['is_live']],
        'people'     => array_values($rows),
    ]);
}


// ─── ข้อ 4 การดูแลดีลหลังสร้าง (Pipeline hygiene — ยืนยันจากผู้ใช้ 2026-12-02) ───
// จุดประสงค์: Sale สร้างดีลแล้วหายไปเลย หรือกลับมาอัปเดตสม่ำเสมอ — นับเฉพาะสิ่งที่ Sale เจ้าของดีลทำเอง (changed_by = assigned_to)
//   ธุรการ / admin / ระบบแก้ให้ ไม่นับ — "อัปเดต" = แถวประวัติดีลที่ไม่ใช่การสร้าง (เลื่อนสถานะ + แก้ข้อมูล + แนบไฟล์ ฯลฯ)
//   งานประมูลจดประวัติที่ pipeline_item_history ของดีลคู่เช่นกัน จึงนับจากตารางเดียว
// เทียบสัปดาห์ก่อนได้ (มีประวัติทุกครั้ง): updates = จำนวนครั้งที่กดบันทึก (1 ดีล 1 เวลา = 1 ครั้ง แม้จดหลายบรรทัด) / moves = เลื่อนสถานะ / deals = จำนวนดีลที่ถูกอัปเดต
// ค่า ณ ตอนนี้ (ไม่ขึ้นกับสัปดาห์ที่เลือก): open_count / stale (ไม่อัปเดตเกิน WEEKLY_STALE_DAYS วัน) / never (สร้างเกิน WEEKLY_NEVER_DAYS วันแล้วยังไม่เคยอัปเดต)
//   "อัปเดตล่าสุด" = ประวัติล่าสุดที่เจ้าของทำ หรือเวลาบันทึกฟอร์มล่าสุดที่เจ้าของทำ (เฉพาะก่อนวันที่ระบบเริ่มจดทุกครั้ง) — ยังไม่เคย = นับจากวันสร้าง
//   ไม่นับดีลนำเข้าจากใบเสนอราคาระบบเก่าที่ยังไม่ตรวจ (กติกาเดียวกับดีลค้างในรายงานการใช้งานระบบ)
function weeklyHygiene(PDO $db, string $startTs, string $endTs, string $prevTs, string $prevCutoff): array {
    $out = [];
    $concat = "CONCAT(h.pipeline_item_id, '|', h.changed_at)";
    $st = $db->prepare("
        SELECT pi.assigned_to AS uid,
               COUNT(DISTINCT IF(h.changed_at >= ?, $concat, NULL))               AS updates,
               COALESCE(SUM(h.changed_at >= ? AND h.old_stage <> h.new_stage), 0) AS moves,
               COUNT(DISTINCT IF(h.changed_at >= ?, h.pipeline_item_id, NULL))    AS deals,
               COUNT(DISTINCT IF(h.changed_at < ?, $concat, NULL))                AS prev_updates,
               COALESCE(SUM(h.changed_at < ? AND h.old_stage <> h.new_stage), 0)  AS prev_moves,
               COUNT(DISTINCT IF(h.changed_at < ?, h.pipeline_item_id, NULL))     AS prev_deals
        FROM pipeline_item_history h
        JOIN pipeline_items pi ON pi.id = h.pipeline_item_id
        WHERE h.changed_by = pi.assigned_to AND h.old_stage IS NOT NULL
          AND h.changed_at >= ? AND h.changed_at < ? AND (h.changed_at >= ? OR h.changed_at < ?)
        GROUP BY pi.assigned_to
    ");
    $st->execute([$startTs, $startTs, $startTs, $prevCutoff, $prevCutoff, $prevCutoff, $prevTs, $endTs, $startTs, $prevCutoff]);
    foreach ($st->fetchAll(PDO::FETCH_ASSOC) as $r) {
        $uid = (int)$r['uid']; unset($r['uid']);
        $out[$uid] = array_map('intval', $r);
    }

    // ดีลที่ยังเปิดอยู่ตอนนี้ + เวลาที่เจ้าของอัปเดตล่าสุด
    $open = "'" . implode("','", WEEKLY_OPEN_STAGES) . "'";
    $own  = 'h.pipeline_item_id = pi.id AND h.changed_by = pi.assigned_to AND h.old_stage IS NOT NULL';
    $st = $db->prepare("
        SELECT pi.id, pi.project_code, pi.title, pi.stage, pi.source_type, pi.value, pi.assigned_to, pi.created_at,
               COALESCE(a.name, pi.client_name) AS client_name,
               (SELECT MAX(h.changed_at) FROM pipeline_item_history h WHERE $own) AS last_history,
               IF(pi.updated_by = pi.assigned_to AND pi.updated_at > pi.created_at + INTERVAL 1 MINUTE AND pi.updated_at < ?, pi.updated_at, NULL) AS last_form,
               (SELECT COUNT(*) FROM pipeline_item_history h WHERE $own AND h.changed_at >= ? AND h.changed_at < ?) AS touched_in_week
        FROM pipeline_items pi
        LEFT JOIN announcements ann ON ann.id = pi.announcement_id
        LEFT JOIN accounts a ON a.id = COALESCE(pi.account_id, ann.account_id)
        WHERE pi.stage IN ($open)
          AND NOT (pi.stage = 'Send PI' AND EXISTS (SELECT 1 FROM quotation_import_log q WHERE q.pipeline_item_id = pi.id AND q.reviewed_at IS NULL))
    ");
    // เวลาบันทึกฟอร์มล่าสุด (updated_at) ใช้เฉพาะช่วงก่อนเริ่มจดทุกครั้ง — หลังจากนั้นดูจากประวัติอย่างเดียว
    // (กดบันทึกโดยไม่แก้อะไรยังเปลี่ยน updated_at จึงใช้นับเป็นการอัปเดตไม่ได้)
    $logSince = $db->query("SELECT MIN(changed_at) FROM pipeline_item_history WHERE note LIKE 'แก้ไขข้อมูลดีล:%' OR note LIKE 'แก้ไขข้อมูลงาน:%'")->fetchColumn();
    $st->execute([$logSince ?: '9999-12-31 00:00:00', $startTs, $endTs]);
    $now = time();
    foreach ($st->fetchAll(PDO::FETCH_ASSOC) as $d) {
        $uid = (int)$d['assigned_to'];
        if (!isset($out[$uid])) $out[$uid] = [];
        $o = &$out[$uid];
        $o += ['open_count' => 0, 'touched_open' => 0, 'stale_count' => 0, 'never_count' => 0, 'stale_items' => [], 'never_items' => []];
        $o['open_count']++;
        if ((int)$d['touched_in_week'] > 0) $o['touched_open']++;
        $lastUpdate = max((string)$d['last_history'], (string)$d['last_form']);          // '' = ยังไม่เคยอัปเดต
        $lastTouch  = $lastUpdate !== '' ? $lastUpdate : $d['created_at'];
        $daysIdle   = (int)floor(($now - strtotime($lastTouch)) / 86400);
        $daysOld    = (int)floor(($now - strtotime($d['created_at'])) / 86400);
        $item = ['project_code' => $d['project_code'], 'title' => $d['title'], 'client_name' => $d['client_name'], 'stage' => $d['stage'],
                 'source_type' => $d['source_type'], 'value' => $d['value'] === null ? null : (float)$d['value'],
                 'created_at' => $d['created_at'], 'last_update' => $lastUpdate !== '' ? $lastUpdate : null,
                 'days_idle' => $daysIdle, 'days_old' => $daysOld];
        if ($daysIdle > WEEKLY_STALE_DAYS) { $o['stale_count']++; $o['stale_items'][] = $item; }
        if ($lastUpdate === '' && $daysOld > WEEKLY_NEVER_DAYS) { $o['never_count']++; $o['never_items'][] = $item; }
        unset($o);
    }
    foreach ($out as &$o) {   // นานที่สุดขึ้นก่อน
        if (!empty($o['stale_items'])) usort($o['stale_items'], fn($a, $b) => $b['days_idle'] <=> $a['days_idle']);
        if (!empty($o['never_items'])) usort($o['never_items'], fn($a, $b) => $b['days_old'] <=> $a['days_old']);
    }
    unset($o);
    return $out;
}

// วันแรกที่ระบบเริ่มจด "แก้ไขข้อมูลดีล / งาน" ทุกครั้ง — ก่อนวันนี้จำนวนครั้งอัปเดตนับได้เฉพาะเลื่อนสถานะและช่องสำคัญ (รายงานขึ้นหมายเหตุ)
function weeklyEditLogSince(PDO $db): ?string {
    $v = $db->query("SELECT MIN(changed_at) FROM pipeline_item_history WHERE note LIKE 'แก้ไขข้อมูลดีล:%' OR note LIKE 'แก้ไขข้อมูลงาน:%'")->fetchColumn();
    return $v ? substr((string)$v, 0, 10) : null;
}

// ─── ข้อ 5 Weighted pipeline เทียบสัปดาห์ก่อน (ยืนยันจากผู้ใช้ 2026-12-02) ───
// ยอดเป็นค่า ณ เวลาหนึ่ง จึงใช้ยอดรายวันที่ระบบเก็บไว้ (pipeline_daily_snapshots — เก็บตอนมีคนเข้าระบบครั้งแรกของวัน = ยอดต้นวันนั้น ≈ ยอดสิ้นวันก่อนหน้า)
//   ยอดสิ้นสัปดาห์ (อาทิตย์) = ยอดที่เก็บวันจันทร์ถัดไป — วันนั้นไม่มี (วันหยุด) ใช้ยอดของวันล่าสุดก่อนหน้าภายในสัปดาห์นั้น
//   สัปดาห์ปัจจุบัน = คำนวณสดจากข้อมูลตอนนี้ (is_live) / สัปดาห์ก่อน = ยอดที่เก็บวันจันทร์ของสัปดาห์ที่เลือก หรือวันล่าสุดก่อนหน้าภายใน 7 วัน
// ยังไม่ได้รัน SQL สร้างตาราง = available false (สัปดาห์ปัจจุบันยังแสดงยอดสดได้)
function weeklyWeighted(PDO $db, string $start, bool $isCurrent): array {
    $res  = ['available' => true, 'now' => [], 'prev' => [], 'now_date' => null, 'prev_date' => null, 'since' => null, 'is_live' => $isCurrent];
    $cast = function (array $r): array {
        $o = [];
        foreach (PIPELINE_SNAPSHOT_COLUMNS as $c) $o[$c] = str_ends_with($c, '_count') ? (int)$r[$c] : round((float)$r[$c], 2);
        return $o;
    };
    // ยอดของทุกคน ณ วันล่าสุดที่มีในช่วง (from, to]
    $pick = function (string $fromExclusive, string $toInclusive) use ($db, $cast): array {
        $d = $db->prepare('SELECT MAX(snapshot_date) FROM pipeline_daily_snapshots WHERE snapshot_date > ? AND snapshot_date <= ?');
        $d->execute([$fromExclusive, $toInclusive]);
        $date = $d->fetchColumn();
        if (!$date) return [null, []];
        $st = $db->prepare('SELECT * FROM pipeline_daily_snapshots WHERE snapshot_date = ?');
        $st->execute([$date]);
        $rows = [];
        foreach ($st->fetchAll(PDO::FETCH_ASSOC) as $r) $rows[(int)$r['user_id']] = $cast($r);
        return [$date, $rows];
    };
    $nextMonday = date('Y-m-d', strtotime($start . ' +7 days'));
    $prevMonday = date('Y-m-d', strtotime($start . ' -7 days'));
    try {
        $res['since'] = $db->query('SELECT MIN(snapshot_date) FROM pipeline_daily_snapshots')->fetchColumn() ?: null;
        [$res['prev_date'], $res['prev']] = $pick($prevMonday, $start);
        if (!$isCurrent) [$res['now_date'], $res['now']] = $pick($start, $nextMonday);
    } catch (Throwable $e) {
        $res['available'] = false;
        error_log('[weekly_report] weeklyWeighted (ยังไม่ได้รัน sql/add_pipeline_daily_snapshots.sql?): ' . $e->getMessage());
    }
    if ($isCurrent) {
        foreach ($db->query(pipelineSnapshotSelectSql())->fetchAll(PDO::FETCH_ASSOC) as $r) $res['now'][(int)$r['user_id']] = $cast($r);
        $res['now_date'] = date('Y-m-d');
    }
    return $res;
}
