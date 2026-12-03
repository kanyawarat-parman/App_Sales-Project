<?php
// ตรวจคุณภาพข้อมูล (Data Quality — ยืนยันจากผู้ใช้ 2026-10-30) — รายการข้อมูลที่ผิดปกติ ให้เจ้าของงานกดแก้ได้จากหน้านี้
// ข้อแรก: มูลค่าดีลไม่ตรงกับใบเสนอราคา (ควรเป็น = ยอดก่อน VAT รวมทุกเลข QT ที่ Rev ล่าสุด — dealQuoteTotal())
//   ขายตรงทุกสถานะ ยกเว้นไม่สำเร็จ (Lost) — ดีลที่ปิดแล้วตรวจด้วย เพราะนับเป็นยอดขาย (ยืนยันจากผู้ใช้ 2026-10-30) / งานประมูลไม่ตรวจ (มูลค่าไม่มาจากใบ)
// ข้อ 2 (ยืนยันจากผู้ใช้ 2026-12-02): ใบเสนอราคายืนยันสั่งซื้อแล้ว แต่ดีลยังไม่ปิดได้ — ดีลไม่สำเร็จ (ข้อมูลขัดกัน) + ดีลที่ยังเปิดอยู่ (Sale ยังไม่กดปิดดีล)
// สิทธิ์: sale เห็นเฉพาะดีลของตัวเอง / admin ธุรการ manager ผู้บริหาร เห็นทุกคน — ผู้บริหารดูอย่างเดียว (auth_check กัน POST)
require_once __DIR__ . '/../config/database.php';
require_once __DIR__ . '/../includes/auth_check.php';
require_once __DIR__ . '/../includes/quote_request_helper.php';

$user   = requireAuth();
requireRole(['admin', 'salesadmin', 'manager', 'sale', 'viewer']);
$db     = (new Database())->getConnection();
$method = $_SERVER['REQUEST_METHOD'];
$action = $_GET['action'] ?? 'deal_value';

switch ($method) {
    case 'GET':
        switch ($action) {
            case 'deal_value': listDealValueMismatch($db, $user); break;
            case 'confirmed_not_won': listConfirmedNotWon($db, $user); break;
            default: jsonResponse(false, null, 'Unknown action', 400);
        }
        break;
    case 'POST':
        switch ($action) {
            case 'apply_quote_value': applyQuoteValue($db, $user); break;
            default: jsonResponse(false, null, 'Unknown action', 400);
        }
        break;
    default:
        jsonResponse(false, null, 'Method not allowed', 405);
}

// ดีลขายตรงที่มีใบเสนอราคาออกแล้ว แต่มูลค่าดีลไม่ตรงกับยอดตามใบ
function listDealValueMismatch(PDO $db, array $user): void {
    $where = ["pi.source_type <> 'ebidding'", "pi.stage <> 'Lost'",
              "EXISTS (SELECT 1 FROM quote_requests qr WHERE qr.pipeline_item_id = pi.id AND qr.status = 'issued')"];
    $params = [];
    if ($user['role'] === 'sale') { $where[] = 'pi.assigned_to = ?'; $params[] = $user['id']; }
    $stmt = $db->prepare("
        SELECT pi.id, pi.project_code, pi.title, pi.stage, pi.value, pi.assigned_to,
               COALESCE(a.name, pi.client_name) AS client_name, u.full_name AS sale_name
        FROM pipeline_items pi
        JOIN users u ON u.id = pi.assigned_to
        LEFT JOIN accounts a ON a.id = pi.account_id
        WHERE " . implode(' AND ', $where) . "
        ORDER BY pi.project_code DESC
    ");
    $stmt->execute($params);

    // ดีลที่ผู้ดูแลระบบตรวจแล้วว่ามูลค่าถูก (ประวัติ "ตรวจมูลค่าดีลแล้ว …" — บันทึกด้วย SQL) ไม่ต้องขึ้น (ยืนยันจากผู้ใช้ 2026-10-30)
    //   เช่น PJ-261021-004 ใบสินค้าออกก่อนเริ่มใช้คำขอใบเสนอราคา ระบบไม่เห็นใบนั้น — กรณีนี้ไม่เกิดกับใบใหม่ จึงไม่ทำปุ่ม/ตารางยกเว้น
    //   ขึ้นใหม่เองเมื่อหลังจากตรวจ มีการออกใบ/Rev หรือมีคนแก้มูลค่า (ประวัติ "ออกใบ…" / "มูลค่าดีล …" / "แก้มูลค่าดีล …" ที่ใหม่กว่า)
    $reviewed = $db->prepare("
        SELECT MAX(h.id) FROM pipeline_item_history h
        WHERE h.pipeline_item_id = ? AND h.note LIKE 'ตรวจมูลค่าดีลแล้ว%'
          AND NOT EXISTS (SELECT 1 FROM pipeline_item_history h2
                          WHERE h2.pipeline_item_id = h.pipeline_item_id AND h2.id > h.id
                            AND (h2.note LIKE 'ออกใบ%' OR h2.note LIKE 'มูลค่าดีล %' OR h2.note LIKE 'แก้มูลค่าดีล%'))
    ");

    $items = [];
    foreach ($stmt->fetchAll(PDO::FETCH_ASSOC) as $r) {
        $sum = dealQuoteTotal($db, (int)$r['id']);
        if (!$sum || $sum['total'] <= 0) continue;   // ใบยังไม่มียอด — ระบบไม่เปลี่ยนมูลค่าให้อยู่แล้ว
        if (abs($sum['total'] - (float)$r['value']) < 0.01) continue;
        $reviewed->execute([$r['id']]);
        if ($reviewed->fetchColumn()) continue;
        $r['quote_total'] = $sum['total'];
        $r['quote_parts'] = $sum['parts'];
        $items[] = $r;
    }
    jsonResponse(true, ['items' => $items, 'can_fix' => $user['role'] !== 'viewer']);
}

// ใบเสนอราคาลูกค้ายืนยันสั่งซื้อแล้ว (quote_requests.confirmed_at) แต่สถานะดีลยังไม่ใช่ปิดดีลได้ / ส่งสินค้าแล้ว (ยืนยันจากผู้ใช้ 2026-12-02)
// ที่มา: PJ-261016-001 ดีล "ไม่สำเร็จ" แต่มีใบยืนยันสั่งซื้อ 2 ใบ — ยอดขายที่เกิดแล้วไม่ถูกนับในรายงาน
// 2 กลุ่ม (ผู้ใช้เลือกรวมทั้งคู่): lost = ดีลไม่สำเร็จ (ข้อมูลขัดกัน) / open = ดีลยังเปิดอยู่ (Sale ยังไม่กดปิดดีล)
// ขายตรงเท่านั้น — สถานะงานประมูลไม่ขึ้นกับใบเสนอราคา / ไม่มีปุ่มแก้อัตโนมัติ: Sale ต้องตัดสินเองว่าดีลได้หรือแพ้จริง
// หายจากรายการเอง: Sale ปิดดีลได้ หรือธุรการยกเลิกการยืนยันใบ (confirmed_at ถูกล้าง)
function listConfirmedNotWon(PDO $db, array $user): void {
    $where = ["pi.source_type <> 'ebidding'", "pi.stage NOT IN ('Deal Signed', 'Delivered')"];
    $params = [];
    if ($user['role'] === 'sale') { $where[] = 'pi.assigned_to = ?'; $params[] = $user['id']; }
    $stmt = $db->prepare("
        SELECT pi.id, pi.project_code, pi.title, pi.stage, pi.value, pi.assigned_to,
               COALESCE(a.name, pi.client_name) AS client_name, u.full_name AS sale_name,
               c.quotes, c.so_codes, c.first_confirmed_at, c.last_confirmed_at,
               DATEDIFF(CURDATE(), DATE(c.first_confirmed_at)) AS days_since_confirmed,
               IF(pi.stage = 'Lost', 'lost', 'open') AS issue_group
        FROM pipeline_items pi
        JOIN (
            SELECT qr.pipeline_item_id,
                   GROUP_CONCAT(CONCAT(qr.quotation_id, IF(qr.quotation_revision > 0, CONCAT(' Rev ', qr.quotation_revision), ''))
                                ORDER BY qr.confirmed_at SEPARATOR ', ') AS quotes,
                   GROUP_CONCAT(DISTINCT NULLIF(TRIM(qr.confirmed_so_code), '') ORDER BY qr.confirmed_at SEPARATOR ', ') AS so_codes,
                   MIN(qr.confirmed_at) AS first_confirmed_at, MAX(qr.confirmed_at) AS last_confirmed_at
            FROM quote_requests qr
            WHERE qr.status = 'issued' AND qr.confirmed_at IS NOT NULL
            GROUP BY qr.pipeline_item_id
        ) c ON c.pipeline_item_id = pi.id
        JOIN users u ON u.id = pi.assigned_to
        LEFT JOIN accounts a ON a.id = pi.account_id
        WHERE " . implode(' AND ', $where) . "
        ORDER BY (pi.stage = 'Lost') DESC, c.first_confirmed_at
    ");
    $stmt->execute($params);
    jsonResponse(true, ['items' => $stmt->fetchAll(PDO::FETCH_ASSOC)]);
}

// [ใช้ยอดตามใบ] — คำนวณยอดตามใบใหม่ที่ server (ไม่เชื่อตัวเลขจากหน้าเว็บ) + บันทึกประวัติดีลว่าใครกด
function applyQuoteValue(PDO $db, array $user): void {
    $body = getJsonBody();
    $st = $db->prepare("SELECT id, project_code, source_type, stage, value, assigned_to FROM pipeline_items WHERE project_code = ?");
    $st->execute([trim($body['project_code'] ?? '')]);
    $d = $st->fetch(PDO::FETCH_ASSOC);
    if (!$d) jsonResponse(false, null, 'ไม่พบดีล', 404);
    if ($user['role'] === 'sale' && (int)$d['assigned_to'] !== (int)$user['id']) jsonResponse(false, null, 'แก้ได้เฉพาะดีลของตัวเอง', 403);
    if ($d['source_type'] === 'ebidding') jsonResponse(false, null, 'งานประมูล มูลค่าไม่มาจากใบเสนอราคา', 400);

    // มูลค่าเปลี่ยนไปแล้วหลังเปิดหน้านี้ (มีคนแก้ / ออกใบใหม่) — ให้โหลดใหม่ก่อน ไม่ทับ
    if (isset($body['value']) && abs((float)$body['value'] - (float)$d['value']) >= 0.01)
        jsonResponse(false, null, 'มูลค่าดีลนี้เพิ่งถูกเปลี่ยน — โหลดหน้าใหม่แล้วตรวจอีกครั้ง', 409);

    $sum = dealQuoteTotal($db, (int)$d['id']);
    if (!$sum || $sum['total'] <= 0) jsonResponse(false, null, 'ดีลนี้ยังไม่มีใบเสนอราคาที่มียอด', 400);
    if (abs($sum['total'] - (float)$d['value']) < 0.01) jsonResponse(true, ['value' => $sum['total']], 'มูลค่าตรงกับใบอยู่แล้ว');

    $db->beginTransaction();
    try {
        $db->prepare('UPDATE pipeline_items SET value = ?, updated_by = ? WHERE id = ?')->execute([$sum['total'], $user['id'], $d['id']]);
        $db->prepare('INSERT INTO pipeline_item_history (pipeline_item_id, project_code, changed_by, old_stage, new_stage, note) VALUES (?, ?, ?, ?, ?, ?)')
           ->execute([$d['id'], $d['project_code'], $user['id'], $d['stage'], $d['stage'],
                      'แก้มูลค่าดีล ' . number_format((float)$d['value'], 2) . ' → ' . number_format($sum['total'], 2)
                      . ' — ใช้ยอดตามใบ ' . implode(' + ', $sum['parts']) . ' (หน้าตรวจคุณภาพข้อมูล, ก่อน VAT)']);
        $db->commit();
    } catch (Throwable $e) {
        $db->rollBack();
        throw $e;
    }
    jsonResponse(true, ['value' => $sum['total']], 'ปรับมูลค่าดีลตามใบแล้ว');
}
