<?php
require_once __DIR__ . '/../config/database.php';
require_once __DIR__ . '/../includes/auth_check.php';
require_once __DIR__ . '/../includes/calendar_helper.php';
require_once __DIR__ . '/../includes/rotation_helper.php';

$user   = requireAuth();
$db     = (new Database())->getConnection();
$method = $_SERVER['REQUEST_METHOD'];
$action = $_GET['action'] ?? 'list';

switch ($method) {
    case 'GET':
        switch ($action) {
            case 'calendar_holidays': listCalendarHolidays($db); break;
            default: jsonResponse(false, null, 'Unknown action', 400);
        }
        break;
    case 'POST':
        switch ($action) {
            case 'add':      requireRole(['admin','salesadmin']); addCalendarHoliday($db, $user);      break;
            case 'bulk_add': requireRole(['admin','salesadmin']); bulkAddCalendarHolidays($db, $user);  break;
            case 'delete':   requireRole(['admin','salesadmin']); deleteCalendarHoliday($db, $user);    break;
            default: jsonResponse(false, null, 'Unknown action', 400);
        }
        break;
    default:
        jsonResponse(false, null, 'Method not allowed', 405);
}

/** คืนวันหยุดของปฏิทินเดียว ตาม code — วันหยุดเป็นสมบัติของปฏิทินนั้นๆ ตรงๆ ไม่แชร์ข้ามปฏิทิน (แต่ละปฏิทินมีวันที่/ชื่อของตัวเองอิสระ)
    ใช้ทั้งหน้าดูวันหยุด (holidays.html) และเช็ค "วันนี้เป็นวันหยุดของปฏิทินนี้ไหม" จากหน้าอื่น เช่น bid_decision.html ตอนเลือกวันที่ดูประกาศ
    ถ้าไม่พบปฏิทินตาม code คืน array ว่าง ไม่ error (กันพังถ้ายังไม่ได้ตั้งค่า) */
function listCalendarHolidays(PDO $db): void {
    $code = trim($_GET['code'] ?? '');
    $year = $_GET['year'] ?? null;
    if ($code === '') jsonResponse(false, null, 'กรุณาระบุ code ปฏิทิน', 400);

    $calStmt = $db->prepare('SELECT id FROM calendars WHERE code = ?');
    $calStmt->execute([$code]);
    $calId = $calStmt->fetchColumn();
    if (!$calId) jsonResponse(true, []);

    $where = $year ? 'AND YEAR(holiday_date) = ' . (int)$year : '';
    $stmt = $db->prepare("SELECT id, holiday_date, name FROM calendar_holidays WHERE calendar_id = ? $where ORDER BY holiday_date");
    $stmt->execute([$calId]);
    jsonResponse(true, $stmt->fetchAll());
}

/* clearAutoDutyForHoliday() เดิม (ลบเวรอัตโนมัติเฉพาะวันหยุดนั้น วันถัดไปไม่เลื่อน) แทนด้วย reflowDutyForCalendar()
   ใน includes/rotation_helper.php แล้ว (2026-12-09) — เพิ่ม/ลบวันหยุดแล้วเวรเลื่อนเองตั้งแต่วันนั้น */

/** เพิ่ม/แก้ไขวันหยุด 1 วันของปฏิทินเดียว — วันหยุดผูกกับปฏิทินตรงๆ (UNIQUE calendar_id+holiday_date) ไม่กระทบปฏิทินอื่นเลยไม่ว่ากรณีใด */
function addCalendarHoliday(PDO $db, array $user): void {
    $body       = getJsonBody();
    $calendarId = (int)($body['calendar_id'] ?? 0);
    $date       = trim($body['holiday_date'] ?? '');
    $name       = trim($body['name'] ?? '');
    if (!$calendarId || !$date || !preg_match('/^\d{4}-\d{2}-\d{2}$/', $date) || $name === '') {
        jsonResponse(false, null, 'กรุณาระบุปฏิทิน วันที่ และชื่อวันหยุดให้ถูกต้อง', 400);
    }

    // วันหยุดเดิมที่มีอยู่แล้ว: เปลี่ยนผู้แก้ไขเฉพาะเมื่อชื่อเปลี่ยนจริง — updated_by ต้องอยู่ก่อน name เพราะ MySQL ทำจากซ้ายไปขวา (กฎการสร้าง Database ข้อ 1 — 2026-09-26)
    $db->prepare('INSERT INTO calendar_holidays (calendar_id, holiday_date, name, created_by, updated_by) VALUES (?, ?, ?, ?, ?)
                   ON DUPLICATE KEY UPDATE
                       updated_by = IF(name <=> VALUES(name), updated_by, VALUES(updated_by)),
                       name       = VALUES(name)')
       ->execute([$calendarId, $date, $name, $user['id'], $user['id']]);
    $shift = reflowDutyForCalendar($db, $calendarId, $date, (int)$user['id']);
    jsonResponse(true, ['duty_shift' => $shift], trim('เพิ่มวันหยุดเรียบร้อย ' . $shift['message']));
}

/** เพิ่มวันหยุดหลายรายการพร้อมกันให้ปฏิทินเดียว — รับ calendar_id + items เป็น [{holiday_date, name}, ...]
    ข้ามรายการที่รูปแบบผิด ไม่ทำให้ทั้งชุดล้มเหลว แล้วรายงานกลับว่าเพิ่มสำเร็จกี่รายการ ข้ามไปกี่รายการ */
function bulkAddCalendarHolidays(PDO $db, array $user): void {
    $body       = getJsonBody();
    $calendarId = (int)($body['calendar_id'] ?? 0);
    $items      = $body['items'] ?? [];
    if (!$calendarId) jsonResponse(false, null, 'กรุณาระบุปฏิทิน', 400);
    if (!is_array($items) || !count($items)) {
        jsonResponse(false, null, 'ไม่มีรายการวันหยุดให้เพิ่ม', 400);
    }

    // เพิ่มชุดเดิมซ้ำ: วันที่ชื่อเท่าเดิมไม่ถูกเปลี่ยนผู้แก้ไข (แบบเดียวกับ addCalendarHoliday)
    $stmt = $db->prepare('INSERT INTO calendar_holidays (calendar_id, holiday_date, name, created_by, updated_by) VALUES (?, ?, ?, ?, ?)
                           ON DUPLICATE KEY UPDATE
                               updated_by = IF(name <=> VALUES(name), updated_by, VALUES(updated_by)),
                               name       = VALUES(name)');
    $added   = 0;
    $skipped = [];

    foreach ($items as $item) {
        $date = trim($item['holiday_date'] ?? '');
        $name = trim($item['name'] ?? '');
        if (!$date || !preg_match('/^\d{4}-\d{2}-\d{2}$/', $date) || $name === '') {
            $skipped[] = $item['raw'] ?? "{$date} {$name}";
            continue;
        }
        $stmt->execute([$calendarId, $date, $name, $user['id'], $user['id']]);
        $firstDate = isset($firstDate) && $firstDate < $date ? $firstDate : $date;
        $added++;
    }

    // เวรเลื่อนครั้งเดียวตั้งแต่วันหยุดที่เร็วที่สุดในชุด (คำนวณถึงสิ้นปีอยู่แล้ว ครอบคลุมทุกวันในชุด)
    $shift = isset($firstDate) ? reflowDutyForCalendar($db, $calendarId, $firstDate, (int)$user['id']) : ['days' => 0, 'message' => ''];

    $msg = "เพิ่มวันหยุดสำเร็จ {$added} รายการ";
    if ($skipped) $msg .= ' (ข้าม ' . count($skipped) . ' รายการที่รูปแบบไม่ถูกต้อง)';
    if ($shift['message'] !== '') $msg .= ' ' . $shift['message'];
    jsonResponse(true, ['added' => $added, 'skipped' => $skipped, 'duty_shift' => $shift], $msg);
}

function deleteCalendarHoliday(PDO $db, array $user): void {
    $body = getJsonBody();
    $id = (int)($body['id'] ?? 0);
    if (!$id) jsonResponse(false, null, 'Invalid ID', 400);

    // จำปฏิทิน + วันที่ไว้ก่อนลบ — ใช้เลื่อนเวรกลับ (วันนั้นกลับเป็นวันทำงาน ทุกวันถัดไปเลื่อนตาม)
    $holStmt = $db->prepare('SELECT calendar_id, holiday_date FROM calendar_holidays WHERE id = ?');
    $holStmt->execute([$id]);
    $holiday = $holStmt->fetch(PDO::FETCH_ASSOC);

    $db->prepare('DELETE FROM calendar_holidays WHERE id = ?')->execute([$id]);
    $shift = $holiday ? reflowDutyForCalendar($db, (int)$holiday['calendar_id'], $holiday['holiday_date'], (int)$user['id']) : ['days' => 0, 'message' => ''];
    jsonResponse(true, ['duty_shift' => $shift], trim('ลบวันหยุดเรียบร้อย ' . $shift['message']));
}
