<?php
/**
 * helper คำนวณเวร sale ตาม algorithm round-robin/workload ใช้ร่วมกันข้าม endpoint
 * ย้ายออกมาจาก api/rotation.php (2026-09-01) เพื่อให้ api/calendar.php เรียกใช้ computeDutyLive()
 * เป็น fallback ในมุมมองรายเดือนได้ด้วย (เดิมมีแต่ api/rotation.php ที่ใช้ตอนดูทีละวัน)
 * require_once __DIR__ . '/calendar_helper.php' ไว้ก่อนเรียกไฟล์นี้เสมอ (ใช้ loadCalendarConfig())
 */

/* Count working days from $from to $to (exclusive start, inclusive end), 0-based index.
   $workDays = ISO day numbers that are workdays (1=Mon … 7=Sun)
   $holidays = array of 'Y-m-d' strings to skip */
function workdayIndex(string $from, string $to, array $workDays, array $holidays): int {
    $cur = new DateTime($from);
    $end = new DateTime($to);
    if ($end < $cur) return -1;
    $index = 0;
    while ($cur < $end) {
        $cur->modify('+1 day');
        $dow     = (int)$cur->format('N');
        $dateStr = $cur->format('Y-m-d');
        if (in_array($dow, $workDays) && !in_array($dateStr, $holidays)) {
            $index++;
        }
    }
    return $index;
}

/** ปฏิทินอ้างอิงของแหล่งงาน — ใช้ตัวเดียวกันทั้งเช็ควันประกาศและคำนวณเวร (เก็บที่ announcement_sources.calendar_code)
    ยุบมาจาก rotation_configs.calendar_code เดิม (2026-08-30) เพราะเวรมีไว้ตรวจประกาศของแหล่งนี้โดยเฉพาะ
    ไม่มีงานอื่นให้ทำในวันที่แหล่งนี้ไม่ประกาศ ปฏิทินทั้งสองด้านจึงควรเป็นตัวเดียวกันเสมอ ไม่ใช่ตั้งแยกกันได้ */
function loadSourceCalendarCode(PDO $db, string $sourceType): string {
    $stmt = $db->prepare("SELECT calendar_code FROM announcement_sources WHERE source_type = ?");
    $stmt->execute([$sourceType]);
    return $stmt->fetchColumn() ?: 'CAL-01';
}

/* loadCalendarConfig() (work_days + holidays) อยู่ที่ includes/calendar_helper.php ใช้ร่วมกับ SLA deadline calc ใน api/assignments.php (SLA อิงปฏิทิน CAL-01 ตรงๆ เสมอ ไม่เกี่ยวกับที่นี่) */
function loadWorkConfig(PDO $db, string $sourceType): array {
    return loadCalendarConfig($db, loadSourceCalendarCode($db, $sourceType));
}

function loadRotationSettings(PDO $db, string $sourceType): array {
    $calendarCode = loadSourceCalendarCode($db, $sourceType);
    $stmt = $db->prepare("SELECT method, workload_cap, start_date, user_ids FROM rotation_configs WHERE source_type = ?");
    $stmt->execute([$sourceType]);
    $row = $stmt->fetch(PDO::FETCH_ASSOC);
    if (!$row) return [null, null, 'roundrobin', 5, $calendarCode];
    return [$row['start_date'], $row['user_ids'], $row['method'], (int)$row['workload_cap'], $calendarCode];
}

/** คำนวณเวรสดตาม algorithm เดิม ใช้เป็น fallback สำหรับวันที่ยังไม่ได้ generate ลง duty_calendar
    (เช่น ยังไม่เคยกด "สร้างเวรทั้งปี" หรือแถวถูกลบไปจากกลไก clearAutoDutyForHoliday() แล้วไม่มีใครสร้างคืน) */
function computeDutyLive(PDO $db, string $date, string $sourceType): array {
    [$startDate, $idsStr, $method, $cap] = loadRotationSettings($db, $sourceType);
    if (!$startDate || !$idsStr) return ['user' => null, 'not_configured' => true];

    [$workDays, $holidays] = loadWorkConfig($db, $sourceType);

    $dow = (int)(new DateTime($date))->format('N');
    if (!in_array($dow, $workDays) || in_array($date, $holidays)) {
        return ['user' => null, 'off' => true, 'holiday' => in_array($date, $holidays)];
    }

    $ids = array_map('intval', explode(',', $idsStr));
    // วันที่อยู่ก่อนวันเริ่มนับเวร (rotation_start_date) — ไม่ใช่วันหยุด แค่ยังไม่มีจุดเริ่มนับให้คำนวณ ต้องแยกจากกรณี "off" ข้างบน
    $idx = workdayIndex($startDate, $date, $workDays, $holidays);
    if ($idx < 0) return ['user' => null, 'before_start' => true];

    $baseSlot = $idx % count($ids);
    $userId   = $ids[$baseSlot];
    $skipped  = false;

    if ($method === 'workload') {
        $n = count($ids);
        for ($i = 0; $i < $n; $i++) {
            $candidate = $ids[($baseSlot + $i) % $n];
            $chk = $db->prepare("SELECT COUNT(*) FROM pipeline_items WHERE assigned_to=? AND stage NOT IN ('Delivered','Lost')");
            $chk->execute([$candidate]);
            if ((int)$chk->fetchColumn() < $cap) {
                $userId  = $candidate;
                $skipped = ($i > 0);
                break;
            }
        }
    }

    $stmt = $db->prepare('SELECT id, full_name, avatar_color, photo_url FROM users WHERE id=?');
    $stmt->execute([$userId]);
    $u = $stmt->fetch(PDO::FETCH_ASSOC);

    return [
        'user'    => $u ?: null,
        'slot'    => $baseSlot + 1,
        'total'   => count($ids),
        'method'  => $method,
        'skipped' => $skipped,
        'cap'     => $method === 'workload' ? $cap : null,
    ];
}

/** คำนวณเวรอัตโนมัติ (is_manual = 0) ของแหล่งงานเดียว ช่วง $from ถึง $to (รวมทั้ง 2 วัน) แล้วบันทึกลง duty_calendar
    ใช้ร่วมกัน 2 จุด (ยืนยันจากผู้ใช้ 2026-12-09): ปุ่ม "สร้างเวรทั้งปี" (generateYear — ทั้งปี) และตอนเพิ่ม/ลบวันหยุด
    (reflowDutyForCalendar — ตั้งแต่วันหยุดนั้นถึงสิ้นปีที่สร้างเวรไว้) — สูตรเดียวกัน ไม่เขียนซ้ำ 2 ที่
    - วันทำงาน: คนลำดับที่ (workdayIndex % จำนวนคน) / วันก่อนวันเริ่มนับ: ไม่แตะ
    - วันหยุด / วันไม่ทำงาน: ลบเวรอัตโนมัติที่ค้างอยู่ (เช่น สร้างเวรไปก่อนแล้วมาเพิ่มวันหยุดทีหลัง)
    - วันที่สลับ / แก้มือไว้ (is_manual = 1): ไม่แตะเลย — เป็นการตัดสินใจของธุรการขายเอง
    คืน null ถ้ายังไม่ได้ตั้งค่าเวร / คืน ['generated' => จำนวนวันทำงานที่มีเวร, 'changes' => [วันที่เวรเปลี่ยนคน]] */
function rebuildAutoDuty(PDO $db, string $sourceType, string $from, string $to, int $userId): ?array {
    [$startDate, $idsStr, , ] = loadRotationSettings($db, $sourceType);
    if (!$startDate || !$idsStr) return null;

    [$workDays, $holidays] = loadWorkConfig($db, $sourceType);
    $ids = array_map('intval', explode(',', $idsStr));
    $n   = count($ids);

    // เวรเดิมในช่วงนี้ — ใช้เทียบว่าวันไหนเปลี่ยนคนจริง และข้ามวันที่แก้มือไว้
    $existStmt = $db->prepare('SELECT duty_date, user_id, is_manual FROM duty_calendar WHERE source_type = ? AND duty_date BETWEEN ? AND ?');
    $existStmt->execute([$sourceType, $from, $to]);
    $existing = [];
    foreach ($existStmt->fetchAll(PDO::FETCH_ASSOC) as $row) $existing[$row['duty_date']] = $row;

    $upsert = $db->prepare("
        INSERT INTO duty_calendar (duty_date, source_type, user_id, is_manual, created_by, updated_by) VALUES (?, ?, ?, 0, ?, ?)
        ON DUPLICATE KEY UPDATE
            -- เปลี่ยนผู้แก้ไขเฉพาะวันที่คนเข้าเวรเปลี่ยนจริง (วันที่แก้มือไว้ is_manual=1 ไม่ถูกทับอยู่แล้ว)
            -- updated_by ต้องอยู่ก่อน user_id เพราะ MySQL ทำจากซ้ายไปขวา (กฎการสร้าง Database ข้อ 1 — 2026-09-26)
            updated_by = IF(is_manual = 0 AND NOT (user_id <=> VALUES(user_id)), VALUES(updated_by), updated_by),
            user_id    = IF(is_manual = 0, VALUES(user_id), user_id)
    ");
    $delete = $db->prepare('DELETE FROM duty_calendar WHERE source_type = ? AND duty_date = ? AND is_manual = 0');

    $generated = 0;
    $changes   = []; // [['date' => 'Y-m-d', 'from' => user_id|null, 'to' => user_id|null], ...]
    $cur = new DateTime($from);
    $end = new DateTime($to);
    while ($cur <= $end) {
        $dateStr = $cur->format('Y-m-d');
        $dow     = (int)$cur->format('N');
        $old     = $existing[$dateStr] ?? null;
        $oldUser = $old && $old['user_id'] !== null ? (int)$old['user_id'] : null;
        $isManual = $old && (int)$old['is_manual'] === 1;

        if (!in_array($dow, $workDays) || in_array($dateStr, $holidays)) {
            // วันหยุด: เอาเวรอัตโนมัติที่ค้างออก
            if ($old && !$isManual) {
                $delete->execute([$sourceType, $dateStr]);
                if ($oldUser !== null) $changes[] = ['date' => $dateStr, 'from' => $oldUser, 'to' => null];
            }
        } else {
            $idx = workdayIndex($startDate, $dateStr, $workDays, $holidays);
            if ($idx >= 0) {
                $newUser = $ids[$idx % $n];
                $upsert->execute([$dateStr, $sourceType, $newUser, $userId, $userId]);
                $generated++;
                if (!$isManual && $oldUser !== $newUser) $changes[] = ['date' => $dateStr, 'from' => $oldUser, 'to' => $newUser];
            }
        }
        $cur->modify('+1 day');
    }

    return ['generated' => $generated, 'changes' => $changes];
}

/** วันหยุดของปฏิทินเปลี่ยน (เพิ่ม / เพิ่มหลายวัน / ลบ) → เวรเลื่อนเองทันที ตั้งแต่วันหยุดนั้น (ยืนยันจากผู้ใช้ 2026-12-09 แบบ ข.)
    เดิมเพิ่มวันหยุดแล้วแค่ลบเวรวันนั้น วันถัดไปไม่เลื่อน ต้องจำไปกด "สร้างเวรทั้งปี" เอง (เหตุการณ์จริง: วันหยุดชดเชยวันพ่อ 7 ธ.ค. 2569)
    - ทำกับทุกแหล่งงานที่ใช้ปฏิทินนี้ (announcement_sources.calendar_code — ว่าง = CAL-01 แบบเดียวกับ loadSourceCalendarCode)
    - คำนวณถึงสิ้นปีของวันสุดท้ายที่เคยสร้างเวรไว้ — ปีที่ยังไม่เคยสร้างเวรไม่แตะ (ยังใช้เวรคาดการณ์ได้ตามเดิม)
    - เลื่อนตั้งแต่วันหยุดนั้นแม้เป็นวันที่ผ่านมาแล้ว (ผู้ใช้เลือก) / วันก่อนหน้านั้นไม่แตะ / งานที่มอบหมายแล้วไม่ย้ายตาม
    คืน ['days' => จำนวนวันที่เวรเปลี่ยน, 'message' => ข้อความภาษาไทยสำหรับแสดงผู้ใช้ ('' = ไม่มีวันไหนเปลี่ยน)] */
function reflowDutyForCalendar(PDO $db, int $calendarId, string $fromDate, int $userId): array {
    $codeStmt = $db->prepare('SELECT code FROM calendars WHERE id = ?');
    $codeStmt->execute([$calendarId]);
    $code = $codeStmt->fetchColumn();
    if (!$code) return ['days' => 0, 'message' => ''];

    $srcStmt = $db->prepare("SELECT source_type FROM announcement_sources WHERE COALESCE(NULLIF(calendar_code, ''), 'CAL-01') = ?");
    $srcStmt->execute([$code]);

    $allChanges = [];
    foreach ($srcStmt->fetchAll(PDO::FETCH_COLUMN) as $sourceType) {
        $lastStmt = $db->prepare('SELECT MAX(duty_date) FROM duty_calendar WHERE source_type = ?');
        $lastStmt->execute([$sourceType]);
        $last = $lastStmt->fetchColumn();
        if (!$last) continue;
        $to = substr($last, 0, 4) . '-12-31';
        if ($fromDate > $to) continue;

        $result = rebuildAutoDuty($db, $sourceType, $fromDate, $to, $userId);
        if ($result) $allChanges = array_merge($allChanges, $result['changes']);
    }

    return ['days' => count($allChanges), 'message' => dutyShiftMessage($db, $allChanges)];
}

/** ข้อความสรุปเวรที่เลื่อน เช่น "เวรเลื่อนอัตโนมัติ 18 วัน ตั้งแต่ 8 ธ.ค. 2569 — วันนี้ (9 ธ.ค.) คุณสุพิมล → คุณพิภัทรา" */
function dutyShiftMessage(PDO $db, array $changes): string {
    if (!$changes) return '';
    usort($changes, fn($a, $b) => strcmp($a['date'], $b['date']));

    $text = 'เวรเลื่อนอัตโนมัติ ' . count($changes) . ' วัน ตั้งแต่ ' . dutyThaiDate($changes[0]['date'], true);

    // บอกเวรวันนี้ที่เปลี่ยน (ถ้ามี) — คนที่ต้องคัดกรองประกาศวันนี้ต้องรู้ทันที
    $today = date('Y-m-d');
    foreach ($changes as $c) {
        if ($c['date'] !== $today) continue;
        $text .= ' — วันนี้ (' . dutyThaiDate($today, false) . ') ' . dutyUserName($db, $c['from']) . ' → ' . dutyUserName($db, $c['to']);
        break;
    }
    return $text;
}

function dutyUserName(PDO $db, ?int $userId): string {
    if ($userId === null) return 'ว่าง';
    $stmt = $db->prepare('SELECT full_name FROM users WHERE id = ?');
    $stmt->execute([$userId]);
    $name = trim((string)$stmt->fetchColumn());
    return $name !== '' ? preg_split('/\s+/u', $name)[0] : 'ไม่พบชื่อ';
}

// ชื่อแยกจาก thaiShortDate() ใน includes/delivery_helper.php — ถ้าไฟล์ไหน require ทั้ง 2 ตัวพร้อมกันจะ error ชื่อซ้ำ (2026-12-14)
function dutyThaiDate(string $date, bool $withYear): string {
    $months = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
    $d = new DateTime($date);
    return (int)$d->format('j') . ' ' . $months[(int)$d->format('n') - 1] . ($withYear ? ' ' . ((int)$d->format('Y') + 543) : '');
}
