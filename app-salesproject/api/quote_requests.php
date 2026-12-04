<?php
// คำขอใบเสนอราคา (Quote Request — ยืนยันจากผู้ใช้ 2026-10-14) สำหรับผู้ใช้ที่ login
// GET  list      — หน้า quote-requests.html (sale เห็นเฉพาะดีลตัวเอง / ธุรการ, admin, manager เห็นทั้งหมด)
// GET  by_deal   — กล่อง "ใบเสนอราคา" ในดีล (AppQuoteRequests ใน shared/app.js) — คำขอของดีล + ขอได้ไหม
// POST create    — Sale เจ้าของดีล / admin ขอใบเสนอราคา
// POST cancel    — ยกเลิกคำขอที่ยังไม่ออกใบ
// POST add_files — แนบไฟล์เพิ่มให้คำขอที่ยังไม่ออกใบ (multipart)
// ไฟล์ที่ส่งให้ธุรการ (2026-11-24): create / add_files รับ multipart — file_ids[] (ไฟล์ที่มีในดีล) + files[] / new_file_categories[] (ไฟล์ใหม่)
//   ไฟล์ใหม่เก็บเข้าไฟล์ของดีล แล้วผูกกับคำขอผ่าน quote_request_files — คำขอละไม่เกิน 5 ไฟล์ (includes/quote_request_helper.php)
// ระบบใบเสนอราคาเรียก api/quote_requests_ext.php (token) แยกต่างหาก — กติกาอยู่ที่ includes/quote_request_helper.php
require_once __DIR__ . '/../config/database.php';
require_once __DIR__ . '/../config/config.php';
require_once __DIR__ . '/../includes/auth_check.php';
require_once __DIR__ . '/../includes/quote_request_helper.php';

$user   = requireAuth();
$db     = (new Database())->getConnection();
$method = $_SERVER['REQUEST_METHOD'];
$action = $_GET['action'] ?? 'list';

switch ($method) {
    case 'GET':
        switch ($action) {
            case 'list':    listQuoteRequests($db, $user);   break;
            case 'by_deal': dealQuoteRequests($db, $user);   break;
            default: jsonResponse(false, null, 'Unknown action', 400);
        }
        break;
    case 'POST':
        switch ($action) {
            case 'create': createQuoteRequest($db, $user); break;
            case 'cancel': cancelQuoteRequest($db, $user); break;
            case 'add_files': addQuoteRequestFiles($db, $user); break;
            default: jsonResponse(false, null, 'Unknown action', 400);
        }
        break;
    default:
        jsonResponse(false, null, 'Method not allowed', 405);
}

function listQuoteRequests(PDO $db, array $user): void {
    $where = []; $params = [];
    if ($user['role'] === 'sale') {
        $where[] = 'pi.assigned_to = ?'; $params[] = $user['id'];
    }
    $whereStr = $where ? 'WHERE ' . implode(' AND ', $where) : '';
    // ค้างอยู่ขึ้นก่อน (เก่าสุดก่อน — รอนานสุดอยู่บน) แล้วตามด้วยที่จบแล้ว (ล่าสุดก่อน)
    $stmt = $db->prepare(quoteRequestSelectSql() . " $whereStr
        ORDER BY qr.status IN ('pending','accepted') DESC,
                 CASE WHEN qr.status IN ('pending','accepted') THEN qr.requested_at END ASC,
                 qr.requested_at DESC
        LIMIT 500");
    $stmt->execute($params);
    $rows = attachQuoteViewUrls($db, $stmt->fetchAll(PDO::FETCH_ASSOC), $user);
    jsonResponse(true, attachQuoteRequestFiles($db, $rows));
}

function dealQuoteRequests(PDO $db, array $user): void {
    $deal = quoteRequestDeal($db, trim($_GET['project_code'] ?? ''));
    if (!$deal) jsonResponse(false, null, 'ไม่พบงาน', 404);
    if ($user['role'] === 'sale' && (int)$deal['assigned_to'] !== (int)$user['id']) jsonResponse(false, null, 'ไม่มีสิทธิ์', 403);

    $stmt = $db->prepare(quoteRequestSelectSql() . ' WHERE qr.pipeline_item_id = ? ORDER BY qr.requested_at DESC');
    $stmt->execute([$deal['id']]);
    $requests = $stmt->fetchAll(PDO::FETCH_ASSOC);
    $canRequest = canRequestQuote($user, $deal);
    foreach ($requests as &$r) {
        $isOpen = in_array($r['status'], QUOTE_REQUEST_OPEN_STATUSES, true);
        $r['can_cancel'] = $isOpen && canCancelQuoteRequest($user, $r);
        $r['can_add_files'] = $isOpen && $canRequest;   // แนบไฟล์เพิ่มได้จนกว่าธุรการจะออกใบ
    }
    unset($r);
    $requests = attachQuoteRequestFiles($db, $requests);
    $requests = attachQuoteViewUrls($db, $requests, $user);
    $requests = attachQuoteRevisions($db, $requests, $user);   // ทุก Rev ของใบ — 1 Rev = 1 การ์ด (แบบ ข 2026-10-29)

    jsonResponse(true, [
        'requests'     => $requests,
        'can_request'  => $canRequest,
        'block_reason' => $canRequest ? quoteRequestBlockReason($db, $deal) : null,
        // ขายตรง: มูลค่าดีล = รวม Rev ล่าสุดทุกใบ (ป้าย "นับในมูลค่าดีล") / งานประมูล: มูลค่าไม่มาจากใบ
        'value_from_quotes' => $deal['source_type'] !== 'ebidding',
        // ใบที่ออกแล้วของดีลนี้ — ให้เลือกตอน "ขอแก้ไขใบเดิม" (Revision)
        'quotations'   => array_values(array_unique(array_filter(array_column($requests, 'quotation_id')))),
        // ไฟล์ของดีลให้ติ๊กเลือกในฟอร์มขอใบ + ประเภทไฟล์ของไฟล์ใหม่ (เฉพาะคนที่ขอใบได้)
        'deal_files'      => $canRequest ? quoteRequestDealFiles($db, (int)$deal['id']) : [],
        'file_categories' => $canRequest ? quoteRequestFileCategories($db) : [],
        'max_files'       => QUOTE_REQUEST_MAX_FILES,
        'default_file_category' => QUOTE_REQUEST_FILE_CATEGORY,
    ]);
}

/** body ของ POST: multipart (มีไฟล์) = $_POST / JSON = getJsonBody() */
function quoteRequestBody(): array {
    return stripos((string)($_SERVER['CONTENT_TYPE'] ?? ''), 'multipart/form-data') !== false ? $_POST : getJsonBody();
}

function createQuoteRequest(PDO $db, array $user): void {
    $body = quoteRequestBody();
    $deal = quoteRequestDeal($db, trim($body['project_code'] ?? ''));
    if (!$deal) jsonResponse(false, null, 'ไม่พบงาน', 404);
    if (!canRequestQuote($user, $deal)) jsonResponse(false, null, 'ขอใบเสนอราคาได้เฉพาะ Sale เจ้าของงาน หรือธุรการขาย', 403);
    $block = quoteRequestBlockReason($db, $deal);
    if ($block) jsonResponse(false, null, $block, 400);

    $issueBy = ($body['issue_by'] ?? 'salesadmin') === 'sale' ? 'sale' : 'salesadmin';
    $requestType = ($body['request_type'] ?? 'new') === 'revision' ? 'revision' : 'new';
    $refQuotation = null;
    if ($requestType === 'revision') {
        // แก้ไขได้เฉพาะใบที่ออกจากดีลนี้แล้ว
        $refQuotation = trim($body['ref_quotation_id'] ?? '');
        $chk = $db->prepare("SELECT 1 FROM quote_requests WHERE pipeline_item_id = ? AND status = 'issued' AND quotation_id = ? LIMIT 1");
        $chk->execute([$deal['id'], $refQuotation]);
        if ($refQuotation === '' || !$chk->fetchColumn()) jsonResponse(false, null, 'กรุณาเลือกใบเสนอราคาเดิมที่ต้องการแก้ไข', 400);
    }
    $note = trim($body['request_note'] ?? '');
    // รายละเอียดไม่บังคับ (ยืนยันจากผู้ใช้ 2026-10-20 — เดิมบังคับเมื่อให้ธุรการออก)

    // วันที่ต้องการใบ (Due Date — 2026-10-21): ไม่บังคับ Sale ใส่หรือไม่ใส่ก็ได้ (ยืนยันจากผู้ใช้ 2026-10-21 — เดิมบังคับเมื่อให้ธุรการออก)
    // ใช้เฉพาะคำขอให้ธุรการออก (Sale ออกเองไม่บันทึก) / ถ้าใส่ ต้องเป็นวันที่ถูกต้องและไม่ใช่วันที่ผ่านมาแล้ว
    $neededBy = null;
    $neededByInput = trim((string)($body['needed_by_date'] ?? ''));
    if ($issueBy === 'salesadmin' && $neededByInput !== '') {
        $d = DateTime::createFromFormat('Y-m-d', $neededByInput);
        if (!$d || $d->format('Y-m-d') !== $neededByInput) jsonResponse(false, null, 'วันที่ต้องการไม่ถูกต้อง', 400);
        if ($neededByInput < date('Y-m-d')) jsonResponse(false, null, 'วันที่ต้องการใบต้องไม่ใช่วันที่ผ่านมาแล้ว', 400);
        $neededBy = $neededByInput;
    }

    // ไฟล์ที่ส่งให้ธุรการ: ตรวจครบก่อน แล้วค่อยย้ายเข้า storage (ไม่ผ่าน = ยังไม่มีอะไรถูกบันทึก)
    $files = collectQuoteRequestFiles($db, (int)$deal['id'], $body);
    $files['uploads'] = storeQuoteRequestUploads($files['uploads']);

    $db->beginTransaction();
    try {
        $code = nextQuoteRequestCode($db, (int)$user['id']);
        $db->prepare("INSERT INTO quote_requests (quote_request_code, pipeline_item_id, project_code, request_type, ref_quotation_id, issue_by,
                          request_note, needed_by_date, status, requested_by, requested_at, created_by, updated_by)
                      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, NOW(), ?, ?)")
           ->execute([$code, $deal['id'], $deal['project_code'], $requestType, $refQuotation, $issueBy,
                      $note !== '' ? $note : null, $neededBy, $user['id'], $user['id'], $user['id']]);
        $id = (int)$db->lastInsertId();
        $fileCount = linkQuoteRequestFiles($db, $deal, $id, $code, (int)$user['id'], $files);
        $db->commit();
    } catch (Throwable $e) {
        $db->rollBack();
        discardStoredDealFiles(array_column($files['uploads'], 'stored'));   // ไม่ทิ้งไฟล์ค้าง
        throw $e;
    }

    $msg = $issueBy === 'salesadmin'
        ? "ส่งคำขอ {$code} ให้ธุรการขายแล้ว — ระบบแจ้งธุรการให้แล้ว"
        : "สร้างคำขอ {$code} แล้ว — เปิดระบบใบเสนอราคาแล้วเลือกคำขอนี้เพื่อออกใบ";
    if ($fileCount) $msg .= " (แนบไฟล์ {$fileCount} ไฟล์)";
    if ($issueBy === 'salesadmin') {
        respondThenContinue(['quote_request_code' => $code], $msg);   // แจ้ง LINE หลังตอบหน้าเว็บ ผู้ใช้ไม่ต้องรอ
        notifyQuoteRequested($db, $id, $user);
        exit;
    }
    jsonResponse(true, ['quote_request_code' => $code], $msg);
}

function cancelQuoteRequest(PDO $db, array $user): void {
    $body = getJsonBody();
    $stmt = $db->prepare(quoteRequestSelectSql() . ' WHERE qr.quote_request_code = ?');
    $stmt->execute([trim($body['quote_request_code'] ?? '')]);
    $req = $stmt->fetch(PDO::FETCH_ASSOC);
    if (!$req) jsonResponse(false, null, 'ไม่พบคำขอ', 404);
    if (!in_array($req['status'], QUOTE_REQUEST_OPEN_STATUSES, true)) jsonResponse(false, null, 'คำขอนี้' . QUOTE_REQUEST_STATUS_LABELS[$req['status']] . ' ยกเลิกไม่ได้', 400);
    if (!canCancelQuoteRequest($user, $req)) jsonResponse(false, null, 'ไม่มีสิทธิ์ยกเลิกคำขอนี้', 403);
    $reason = trim($body['cancel_reason'] ?? '');
    if ($reason === '') jsonResponse(false, null, 'กรุณาระบุเหตุผลที่ยกเลิก', 400);

    // ยกเลิก + ประวัติดีล / ธุรการ/admin ยกเลิกให้ = แจ้ง Sale เจ้าของดีล (2026-10-21)
    $msg = "ยกเลิกคำขอ {$req['quote_request_code']} แล้ว";
    if (cancelQuoteRequestBy($db, $req, (int)$user['id'], $user['full_name'] ?? $user['username'], $reason)) {
        respondThenContinue(null, $msg);
        notifyQuoteCancelled($db, (int)$req['quote_request_id']);
        exit;
    }
    jsonResponse(true, null, $msg);
}

/**
 * แนบไฟล์เพิ่มให้คำขอที่ยังไม่ออกใบ (รอออกใบ / รับเรื่องแล้ว) — Sale เจ้าของดีล / admin (สิทธิ์เดียวกับการขอใบ)
 * multipart: quote_request_code + file_ids[] และ/หรือ files[] / new_file_categories[] — รวมกับที่ผูกไว้แล้วไม่เกิน 5 ไฟล์
 */
function addQuoteRequestFiles(PDO $db, array $user): void {
    $body = quoteRequestBody();
    $stmt = $db->prepare(quoteRequestSelectSql() . ' WHERE qr.quote_request_code = ?');
    $stmt->execute([trim((string)($body['quote_request_code'] ?? ''))]);
    $req = $stmt->fetch(PDO::FETCH_ASSOC);
    if (!$req) jsonResponse(false, null, 'ไม่พบคำขอ', 404);
    $deal = quoteRequestDeal($db, (string)$req['project_code']);
    if (!$deal || (int)$deal['id'] !== (int)$req['pipeline_item_id']) jsonResponse(false, null, 'ไม่พบงาน', 404);
    if (!canRequestQuote($user, $deal)) jsonResponse(false, null, 'แนบไฟล์ได้เฉพาะ Sale เจ้าของงาน หรือธุรการขาย', 403);
    if (!in_array($req['status'], QUOTE_REQUEST_OPEN_STATUSES, true)) jsonResponse(false, null, 'คำขอนี้' . QUOTE_REQUEST_STATUS_LABELS[$req['status']] . ' แนบไฟล์เพิ่มไม่ได้', 400);

    $linked = $db->prepare('SELECT pipeline_item_file_id FROM quote_request_files WHERE quote_request_id = ?');
    $linked->execute([$req['quote_request_id']]);
    $linkedIds = array_map('intval', $linked->fetchAll(PDO::FETCH_COLUMN));

    $files = collectQuoteRequestFiles($db, (int)$deal['id'], $body, count($linkedIds), $linkedIds);
    if (!$files['picked'] && !$files['uploads']) jsonResponse(false, null, 'กรุณาเลือกไฟล์', 400);
    $files['uploads'] = storeQuoteRequestUploads($files['uploads']);

    $db->beginTransaction();
    try {
        $count = linkQuoteRequestFiles($db, $deal, (int)$req['quote_request_id'], $req['quote_request_code'], (int)$user['id'], $files);
        $db->commit();
    } catch (Throwable $e) {
        $db->rollBack();
        discardStoredDealFiles(array_column($files['uploads'], 'stored'));
        throw $e;
    }
    jsonResponse(true, null, "แนบไฟล์เพิ่มให้คำขอ {$req['quote_request_code']} แล้ว {$count} ไฟล์");
}
