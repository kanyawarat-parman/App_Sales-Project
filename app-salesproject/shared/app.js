/* ============================================================
   shared/app.js  —  AppNav component + shared helpers
   ============================================================ */

/* ── Global API helper ── */
async function apiCall(method, url, body = null) {
  const opts = { method, headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin' };
  if (body) opts.body = JSON.stringify(body);
  const res = await fetch(url, opts);
  if (res.status === 401) {
    if (!window.location.pathname.endsWith('login.html') && window.location.pathname !== '/') {
      window.location.href = 'login.html';
    }
    return { success: false };
  }
  return res.json();
}

/* ── อัปโหลดไฟล์ (multipart/form-data) — คู่กับ apiCall สำหรับ endpoint ที่รับไฟล์ (2026-10-20)
   ไม่ใส่ Content-Type เอง ให้เบราว์เซอร์ใส่ boundary ให้ / 401 พากลับหน้า login แบบเดียวกับ apiCall */
async function apiUpload(url, formData) {
  const res = await fetch(url, { method: 'POST', body: formData, credentials: 'same-origin' });
  if (res.status === 401) {
    if (!window.location.pathname.endsWith('login.html')) window.location.href = 'login.html';
    return { success: false };
  }
  try { return await res.json(); }
  catch { return { success: false, message: 'อัปโหลดไม่สำเร็จ (ไฟล์อาจใหญ่เกินที่เซิร์ฟเวอร์รับได้)' }; }
}

/* ── รหัสงานจากลิงก์ ?code= (ปุ่ม "ดูรายละเอียด" ใน LINE / อีเมล / กระดิ่ง — 2026-10-10) ──
   อ่านแล้วลบออกจาก URL ทันที (กดรีเฟรชแล้วไม่เปิดหน้าต่างซ้ำ) */
function takeLinkCode() {
  const params = new URLSearchParams(window.location.search);
  const code = (params.get('code') || '').trim();
  if (!code) return '';
  params.delete('code');
  const qs = params.toString();
  window.history.replaceState(null, '', window.location.pathname + (qs ? '?' + qs : '') + window.location.hash);
  return code;
}

// แท็บที่ลิงก์ขอให้เปิด ?tab= (เช่น tab=quote จากปุ่ม "เปิดดีลนี้" ในหน้าคำขอใบเสนอราคา — 2026-10-14) — อ่านแล้วลบออกจาก URL เหมือน ?code=
function takeLinkTab() {
  const params = new URLSearchParams(window.location.search);
  const tab = (params.get('tab') || '').trim();
  if (!tab) return '';
  params.delete('tab');
  const qs = params.toString();
  window.history.replaceState(null, '', window.location.pathname + (qs ? '?' + qs : '') + window.location.hash);
  return tab;
}

/* ── ชื่อเมนูภาษาไทยของแต่ละไฟล์หน้าเว็บ (ต้องตรงกับ label ที่ใช้จริงใน navGroups() ของ AppNav ด้านล่าง — ถ้าแก้ label ใน
   navGroups() ต้องแก้ตรงนี้ด้วย) ใช้แปลงชื่อไฟล์ดิบ (เช่น current_page จาก DB) ให้เป็นชื่อเมนูที่ผู้ใช้อ่านเข้าใจ เช่นในหน้า
   users.html คอลัมน์ "ใช้งานล่าสุด" (ยืนยันจากผู้ใช้ 2026-09-22) */
const PAGE_LABELS = {
  'dashboard.html': 'ภาพรวม',
  'bid-pipeline.html': 'งานประมูล (e-Bidding)',
  'my-assignments.html': 'งานที่ได้รับ',
  'sales-pipeline.html': 'งานขายตรง (Sales Hunt)',
  'quote-requests.html': 'คำขอใบเสนอราคา',
  'accounts.html': 'หน่วยงาน/ลูกค้า',
  'notify-view.html': 'ดูงานจากลิงก์แจ้งเตือน',
  'company-calendar.html': 'ปฏิทินคัดกรองประกาศ',
  'bid_decision.html': 'ประกาศวันนี้',
  'assignments.html': 'จัดการงานประมูล',
  'screening-keywords.html': 'คำเตือนคัดกรองประกาศ',
  'calendars.html': 'ปฏิทินการทำงาน',
  'sources.html': 'แหล่งที่มางานประมูล',
  'rotation-settings.html': 'ตั้งค่าวิธีคิดเวรงานประมูล',
  'duty-calendar.html': 'สร้างเวรรายปีงานประมูล',
  'analytics.html': 'ยอดขายและ Pipeline',
  'win-loss-analysis.html': 'แพ้ชนะ ปิดดีล และคู่แข่ง',
  'kpi-settings.html': 'ตั้งเกณฑ์วัดผล KPI',
  'competitors.html': 'คู่แข่ง',
  'win-loss-reasons.html': 'เหตุผลปิดงาน',
  'usage-report.html': 'การใช้งานระบบ',
  'meeting-topics.html': 'ระบบจัดการการประชุม (บันทึกวาระและมติ / งานที่ต้องติดตาม)',
  'delivery-forecast.html': 'คาดการณ์ส่งมอบ',
  'weekly-report.html': 'รายงานกิจกรรมรายสัปดาห์',
  'users.html': 'ผู้ใช้งาน',
  'notification-settings.html': 'ตั้งค่าการแจ้งเตือน',
  'file-manager.html': 'จัดการไฟล์',
  'import.html': 'นำเข้าข้อมูล',
  'holidays.html': 'วันหยุด',
  'announcements.html': 'ประกาศ',
  'login.html': 'เข้าสู่ระบบ',
  'manuals.html': 'คู่มือการใช้งาน',
  'manual-quote-request.html': 'คู่มือ: ออกใบเสนอราคางานโครงการ',
};
function pageLabel(filename) {
  if (!filename) return '-';
  return PAGE_LABELS[filename] || filename;
}

/* ── Public app config (โหลดครั้งเดียว ใช้ค่าที่ต่างกันไปตามแต่ละบริษัทที่ deploy) ──
   endpoint นี้ไม่ต้อง login ก่อน (ไม่มีความลับ) เลยเรียกได้ทุกหน้ารวมถึง login.html */
window.APP_CONFIG = { app_name: '', doc_share_root: '', brand_line1: 'Taiyo Sales Project', brand_line2: 'ระบบบริหารงานขายโครงการ', brand_logo: 'shared/logo.png' };
window.APP_CONFIG_READY = apiCall('GET', 'api/config.php?action=public')
  .then(res => {
    if (res.success) window.APP_CONFIG = { ...window.APP_CONFIG, ...res.data };
    return window.APP_CONFIG;
  })
  .catch(() => window.APP_CONFIG);

/* ต่อชื่อแบรนด์ท้าย <title> ของทุกหน้าอัตโนมัติ — แต่ละไฟล์ตั้ง <title> แค่ชื่อหน้า (เช่น "ภาพรวม") พอ */
window.APP_CONFIG_READY.then(cfg => {
  if (cfg.brand_line1) document.title = `${document.title} - ${cfg.brand_line1} ${cfg.brand_line2}`;
});

/* ── Format วันที่แบบไทย "วันสัปดาห์ d เดือน ปี(พ.ศ.)" เช่น "อังคาร 15 กันยายน 2569" ──
   ประกาศเป็น global function (ไม่ใช่แค่ method ใน SharedMethods) เพื่อให้เรียกใช้ได้ทั้งใน
   Vue template (ผ่าน SharedMethods) และโค้ด vanilla เช่น DataTables' render() ที่ไม่มี Vue instance */
function formatDateThai(dateStr) {
  if (!dateStr) return '-';
  const days   = ['อาทิตย์','จันทร์','อังคาร','พุธ','พฤหัสบดี','ศุกร์','เสาร์'];
  const months = ['มกราคม','กุมภาพันธ์','มีนาคม','เมษายน','พฤษภาคม','มิถุนายน','กรกฎาคม','สิงหาคม','กันยายน','ตุลาคม','พฤศจิกายน','ธันวาคม'];
  const d = new Date(String(dateStr).substring(0, 10) + 'T00:00:00');
  if (isNaN(d.getTime())) return dateStr;
  return `${days[d.getDay()]} ${d.getDate()} ${months[d.getMonth()]} ${d.getFullYear() + 543}`;
}

/* ── เหมือน formatDateThai() แต่ต่อเวลาไว้ท้าย เช่น "อังคาร 15 กันยายน 2569 เวลา 14:32 น." ──
   ใช้กับ field ที่เป็น TIMESTAMP/DATETIME (มีเวลาจริง) เช่น assigned_at ต่างจาก close_date/announce_date ที่เป็น DATE ล้วน */
function formatDateTimeThai(dateStr) {
  if (!dateStr) return '-';
  const days   = ['อาทิตย์','จันทร์','อังคาร','พุธ','พฤหัสบดี','ศุกร์','เสาร์'];
  const months = ['มกราคม','กุมภาพันธ์','มีนาคม','เมษายน','พฤษภาคม','มิถุนายน','กรกฎาคม','สิงหาคม','กันยายน','ตุลาคม','พฤศจิกายน','ธันวาคม'];
  const d = new Date(String(dateStr).replace(' ', 'T'));
  if (isNaN(d.getTime())) return dateStr;
  const pad = n => String(n).padStart(2, '0');
  return `${days[d.getDay()]} ${d.getDate()} ${months[d.getMonth()]} ${d.getFullYear() + 543} เวลา ${pad(d.getHours())}:${pad(d.getMinutes())} น.`;
}

/* ── Shared Vue methods (spread into each page) ── */
const SharedMethods = {
  formatDateThai,
  formatDateTimeThai,
  pageLabel,

  /* ── Modal ── */
  closeModal() { this.modal = { type: null, data: null }; },

  /** แจ้งผลสำเร็จ/ผิดพลาดแบบ modal กลางจอ — ต้องมี <app-modal ref="appModal"> ในหน้านั้นด้วย
      คืน Promise ที่ resolve เมื่อผู้ใช้กด "ตกลง" ปิดเอง ไม่ auto-dismiss เหมือน toast */
  showAlert(message, type = 'success', title = null) {
    return this.$refs.appModal.alert(message, type, title);
  },

  /** ถามยืนยันก่อนทำ (เช่นก่อนลบ) แบบ modal กลางจอ แทน confirm() ของเบราว์เซอร์ — ต้องมี <app-modal ref="appModal"> ในหน้านั้นด้วย
      คืน Promise<boolean> — true ถ้ากด "ยืนยัน", false ถ้ากด "ยกเลิก" */
  showConfirm(title, message, confirmText = 'ยืนยัน') {
    return this.$refs.appModal.confirm(title, message, confirmText);
  },

  /** วันที่แบบย่อ "15 ธ.ค. 69" — ใช้ในที่แคบ เช่น กล่องตัวเลขบนหัวหน้าต่างรายละเอียด (ว่าง = '') */
  shortDateThai(dateStr) {
    if (!dateStr) return '';
    const months = ['ม.ค.','ก.พ.','มี.ค.','เม.ย.','พ.ค.','มิ.ย.','ก.ค.','ส.ค.','ก.ย.','ต.ค.','พ.ย.','ธ.ค.'];
    const d = new Date(String(dateStr).substring(0, 10) + 'T00:00:00');
    if (isNaN(d.getTime())) return dateStr;
    return `${d.getDate()} ${months[d.getMonth()]} ${String(d.getFullYear() + 543).slice(-2)}`;
  },

  /* ── Avatar / ผู้ใช้ ── */
  avatarInitials(name) {
    if (!name) return '?';
    const parts = name.trim().split(/\s+/).filter(Boolean);
    return parts.length >= 2 ? parts[0][0] + parts[1][0] : parts[0].substring(0, 2);
  },

  /* ── ไฟล์ / เอกสารแนบ ── */
  folderPath(dateStr) {
    if (!dateStr || !window.APP_CONFIG?.doc_share_root) return '';
    const [y, m, d] = dateStr.substring(0, 10).split('-');
    const be = parseInt(y, 10) + 543;
    return `${window.APP_CONFIG.doc_share_root}\\${be}\\${m}\\${d}${m}${be}`;
  },

  openFolder(dateStr) {
    const path = this.folderPath(dateStr);
    if (!path) return;
    if (navigator.clipboard) {
      navigator.clipboard.writeText(path)
        .then(() => this.showAlert('คัดลอก path แล้ว — เปิด File Explorer (Win+E) แล้ววางในช่องที่อยู่ (Ctrl+V) แล้วกด Enter', 'success'))
        .catch(() => this.showAlert(path, 'success'));
    } else {
      this.showAlert(path, 'success');
    }
  },

  formatFileSize(bytes) {
    if (!bytes && bytes !== 0) return '';
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(0) + ' KB';
    return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
  },

  /** Export ตาราง (headers เป็น array ชื่อคอลัมน์, rows เป็น array ของ array ค่าต่อแถว) เป็นไฟล์ที่ Excel เปิดได้ตรงๆ
      ไม่ใช้ library ภายนอก (โปรเจกต์นี้ไม่มี build step) — เขียนเป็นตาราง HTML แล้วตั้งนามสกุล .xls ให้ Excel เปิดเป็นตารางให้อัตโนมัติ
      ใส่ BOM (﻿) กันข้อความไทยเพี้ยนตอน Excel เปิดไฟล์ */
  exportExcel(filename, headers, rows) {
    const esc = v => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    let html = '<table><thead><tr>' + headers.map(h => `<th>${esc(h)}</th>`).join('') + '</tr></thead><tbody>';
    rows.forEach(row => { html += '<tr>' + row.map(c => `<td>${esc(c)}</td>`).join('') + '</tr>'; });
    html += '</tbody></table>';
    const blob = new Blob(['﻿', html], { type: 'application/vnd.ms-excel' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename.endsWith('.xls') ? filename : `${filename}.xls`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  },

  docLabel(filename) {
    const rules = [
      [/^quotation\.pdf$/i,               'แบบใบเสนอราคา'],
      [/^bid[\s_]*bond\.pdf$/i,            'ตัวอย่างหนังสือค้ำประกัน (หลักประกันการเสนอราคา)'],
      [/^performance[\s_]*bond\.pdf$/i,    'ตัวอย่างหลักประกันสัญญา (5%)'],
      [/^performance\.pdf$/i,              'ตัวอย่างหลักประกันสัญญา'],
      [/^advance[\s_]*payment[\s_]*bond\.pdf$/i, 'ตัวอย่างหนังสือค้ำประกันการรับเงินล่วงหน้า'],
      [/^action_plan\.xlsx$/i,             'แผนการดำเนินงาน (Action Plan)'],
      [/^contract.*\.pdf$/i,               'ตัวอย่างร่างสัญญา'],
      [/^definition.*\.pdf$/i,             'คำนิยาม/คำจำกัดความที่เกี่ยวข้อง'],
      [/^document[\s_]*part[\s_]*1\.pdf$/i, 'เอกสารประกวดราคา ส่วนที่ 1'],
      [/^document[\s_]*part[\s_]*2\.pdf$/i, 'เอกสารประกวดราคา ส่วนที่ 2'],
      [/^attach_tor_1\.pdf$/i,             'เอกสารแนบท้าย TOR ฉบับที่ 1'],
      [/^attach_tor_2\.pdf$/i,             'เอกสารแนบท้าย TOR ฉบับที่ 2'],
      [/^tor[\s_].*\.pdf$/i,               'ขอบเขตของงาน (TOR)'],
      [/^bidding[\s_]*no?l?tice\.pdf$/i,   'ประกาศเชิญชวน/ประกาศประกวดราคา'],
      [/^annoudoc.*\.pdf$/i,               'ประกาศเชิญชวน (จากระบบ e-GP)'],
      [/^doc_\d.*\.pdf$/i,                 'เอกสารประกวดราคา (จากระบบ e-GP)'],
    ];
    for (const [re, label] of rules) {
      if (re.test(filename)) return label;
    }
    return null;
  },

  /* ── Badge นามสกุลไฟล์ (เอกสารโครงการ) ──
     ใช้ 2 ฟังก์ชันคู่กัน (docExt + docBadgeCls) แทนการใช้ emoji ตัวเดียว เพราะ emoji กลุ่ม "หนังสือสี" (📕📗📘📙)
     บางเครื่อง/บางเบราว์เซอร์ไม่มีฟอนต์ emoji สีรองรับ เรนเดอร์เป็นสี่เหลี่ยมสีทึบดูไม่ออกว่าไฟล์ประเภทไหน
     ใช้ใน: bid_decision.html, bid-pipeline.html, assignments.html, my-assignments.html */
  docExt(filename) {
    const ext = (filename || '').split('.').pop().toLowerCase();
    const map = {
      pdf: 'PDF',
      xlsx: 'XLS', xls: 'XLS', csv: 'CSV',
      doc: 'DOC', docx: 'DOC',
      ppt: 'PPT', pptx: 'PPT',
      zip: 'ZIP', rar: 'ZIP', '7z': 'ZIP',
      jpg: 'IMG', jpeg: 'IMG', png: 'IMG', gif: 'IMG',
      txt: 'TXT',
    };
    return map[ext] || ext.slice(0, 3).toUpperCase();
  },

  docBadgeCls(filename) {
    const ext = (filename || '').split('.').pop().toLowerCase();
    const map = {
      pdf: 'bg-red-600',
      xlsx: 'bg-emerald-600', xls: 'bg-emerald-600', csv: 'bg-emerald-600',
      doc: 'bg-blue-600', docx: 'bg-blue-600',
      ppt: 'bg-orange-500', pptx: 'bg-orange-500',
      zip: 'bg-amber-700', rar: 'bg-amber-700', '7z': 'bg-amber-700',
      jpg: 'bg-purple-500', jpeg: 'bg-purple-500', png: 'bg-purple-500', gif: 'bg-purple-500',
      txt: 'bg-slate-500',
    };
    return map[ext] || 'bg-slate-400';
  },

  // ใช้ใน: import.html, announcements.html — อ่านไฟล์ JSON ที่ user เลือกผ่าน <input type=file> เก็บข้อความเข้า this.importJson
  loadJsonFile(e) {
    const file = e.target.files[0];
    if (!file) return;
    this.importFileName = file.name;
    const reader = new FileReader();
    reader.onload = ev => { this.importJson = ev.target.result; this.jsonResult = null; };
    reader.readAsText(file, 'UTF-8');
    e.target.value = '';
  },

  /* ── Format ตัวเลข / วันที่ / ข้อความ ── */
  formatPrice(v) {
    if (!v) return '-';
    return Number(v).toLocaleString('th-TH') + ' บาท';
  },

  formatNumber(v) {
    if (!v) return '0';
    return Number(v).toLocaleString('th-TH');
  },

  // เบอร์โทร: ฐานข้อมูลเก็บตัวเลขล้วน (includes/phone_helper.php) — ใส่ขีดตอนแสดงผลแบบไทย
  // มือถือ 092-536-4624 / กทม. 02-963-2951 / ต่างจังหวัด 038-493-561 / มีเบอร์ต่อ "... ต่อ 2616"
  // ข้อมูลเก่าที่ยังไม่ใช่ตัวเลขล้วน / เบอร์ต่างประเทศ (+) / เบอร์สั้น แสดงตามที่เก็บ
  formatPhone(phone, ext) {
    if (!phone) return '';
    const p = String(phone);
    let text = p;
    if (/^0[689]\d{8}$/.test(p))  text = `${p.slice(0, 3)}-${p.slice(3, 6)}-${p.slice(6)}`;
    else if (/^02\d{7}$/.test(p)) text = `${p.slice(0, 2)}-${p.slice(2, 5)}-${p.slice(5)}`;
    else if (/^0\d{8}$/.test(p))  text = `${p.slice(0, 3)}-${p.slice(3, 6)}-${p.slice(6)}`;
    return ext ? `${text} ต่อ ${ext}` : text;
  },

  // ลิงก์กดโทรบนมือถือ — เฉพาะเบอร์ที่เป็นตัวเลขล้วนแล้ว (ข้อมูลเก่าที่ยังมีขีด/หลายเบอร์ ไม่ทำลิงก์)
  phoneTelHref(phone) {
    return /^(0\d{8,9}|1\d{3}|\+\d{6,15})$/.test(String(phone || '')) ? `tel:${phone}` : null;
  },

  // ตรวจเบอร์ที่กำลังพิมพ์ในฟอร์ม (กติกาเดียวกับ normalizePhone() ใน includes/phone_helper.php) — คืนข้อความเตือน หรือ '' ถ้าใช้ได้/ว่าง
  // ใช้ขึ้นข้อความสีส้มใต้ช่อง รวมถึงเบอร์เก่าที่ยังไม่ใช่รูปแบบใหม่ — API ตรวจซ้ำอีกชั้นตอนบันทึก
  phoneInputProblem(value) {
    // ขีด/ช่องว่างแบบพิเศษที่ติดมาตอนคัดลอกจาก Excel / Word / LINE → ขีด/ช่องว่างปกติ (เหมือน cleanPhoneChars() ฝั่ง PHP)
    const raw = String(value || '')
      .replace(/[‐-―−﹘﹣－]/g, '-')
      .replace(/[  -​  　﻿]/g, ' ')
      .trim();
    if (!raw) return '';
    if (!/^\+?[0-9\s\-().]+$/.test(raw)) return 'ใส่ได้ 1 เบอร์ต่อช่อง — มีหลายเบอร์ให้แยกใส่อีกช่อง / เบอร์ต่อใส่ช่องเบอร์ต่อ';
    let digits = raw.replace(/\D/g, '');
    if (raw.startsWith('+')) digits = (digits.startsWith('66') && digits.length >= 10) ? '0' + digits.slice(2) : '+' + digits;
    return /^(0\d{8,9}|1\d{3}|\+\d{6,15})$/.test(digits) ? '' : 'รูปแบบไม่ถูกต้อง — เบอร์ไทยขึ้นต้น 0 ยาว 9-10 หลัก เช่น 02-963-2951 หรือ 092-536-4624';
  },

  // ใช้ใน: bid-pipeline.html, assignments.html, my-assignments.html — ตัด comma ออกจากตัวเลขแล้ว format ใหม่
  formatNum(v) {
    const n = Number(String(v).replace(/,/g, ''));
    return isNaN(n) ? v : n.toLocaleString('en-US');
  },

  formatDateTime(v) {
    if (!v) return '-';
    const d = new Date(v.replace(' ', 'T'));
    return d.toLocaleString('th-TH', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
  },

  // ใช้ใน: bid-pipeline.html, assignments.html, my-assignments.html — แยกข้อความ items ที่คั่นด้วย ; หรือ | หรือขึ้นบรรทัดใหม่
  // เป็นรายการย่อย พร้อมแยกรายการที่มีเลขกำกับซ้อนอยู่ในบรรทัดเดียว (เช่น "1) ก 2) ข") ออกเป็นคนละบรรทัด
  splitClauses(text) {
    if (!text) return [];
    const parts = text.split(/;|\||\n/).map(s => s.trim()).filter(Boolean);
    const countRe = /(?:^|[\s,])\(?\d{1,2}\)(?=\s*[ก-๙A-Za-z])/g;
    const splitRe = /(?<=^|[\s,])(?=\(?\d{1,2}\)\s*[ก-๙A-Za-z])/;
    const result = [];
    for (const p of parts) {
      const count = (p.match(countRe) || []).length;
      if (count > 1) {
        result.push(...p.split(splitRe).map(s => s.trim()).filter(Boolean));
      } else {
        result.push(p);
      }
    }
    return result;
  },

  /* ── SLA / Countdown วันปิดรับ ── */
  daysToClose(closeDate) {
    if (!closeDate) return null;
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const close = new Date(closeDate); close.setHours(0, 0, 0, 0);
    return Math.ceil((close - today) / 86400000);
  },

  countdownColor(days) {
    if (days === null) return '#94a3b8';
    if (days < 0 || days === 0) return '#dc2626';
    if (days <= 2) return '#ea580c';
    if (days <= 5) return '#ca8a04';
    return '#16a34a';
  },

  countdownText(days) {
    if (days === null) return '';
    if (days < 0)  return `เกินกำหนด ${Math.abs(days)} วัน`;
    if (days === 0) return '⚠ ปิดรับวันนี้!';
    if (days === 1) return '⚠ พรุ่งนี้ปิดรับ';
    return `เหลือ ${days} วัน`;
  },

  countdownBarWidth(closeDate, assignedAt) {
    if (!closeDate || !assignedAt) return 50;
    const start = new Date(assignedAt.replace(' ', 'T'));
    const end   = new Date(closeDate); end.setHours(17, 0, 0, 0);
    const now   = new Date();
    const total = end - start;
    if (total <= 0) return 100;
    return Math.min(Math.max(Math.round(((now - start) / total) * 100), 2), 100);
  },

  slaClass(s) {
    return s === 'เกิน' ? 'text-red-600 font-bold' : s === 'ใกล้ถึง' ? 'text-amber-600 font-semibold' : 'text-green-600';
  },

  /* ── สี / Badge (สถานะ, priority, source, stage) ──
     จัดกลุ่มสีตามความหมายเดียวกับหัวคอลัมน์ Kanban ใน bid-pipeline.html (ยืนยันจากผู้ใช้ 2026-09-19):
     เทา=กำลังลงมือทำงานจริง, อำพัน=รอคนอื่นขยับก่อน, เขียว=สำเร็จ, แดง=ไม่สำเร็จ, เทาจาง=ยกเลิก
     ใช้ร่วมกันหลายหน้า (bid-pipeline.html, assignments.html, my-assignments.html, announcements.html, dashboard-sale.js, dashboard-admin.js) */
  statusBadge(s) {
    const m = {
      'รอดำเนินการ':           'bg-amber-50 text-amber-700',
      'รับงาน/ศึกษา TOR':     'bg-slate-100 text-slate-700',
      'จัดเตรียมยื่นข้อเสนอ': 'bg-slate-100 text-slate-700',
      'รอประกาศผล':            'bg-amber-50 text-amber-700',
      'ชนะการประมูล':          'bg-emerald-100 text-emerald-700',
      'ส่งมอบแล้ว':            'bg-emerald-100 text-emerald-700',
      'แพ้การประมูล':          'bg-rose-100 text-rose-700',
      'ยกเลิก':                'bg-slate-200 text-slate-500',
    };
    return m[s] || 'bg-slate-100 text-slate-600';
  },

  priorityBadge(p) {
    return p === 'เร่งด่วน' ? 'bg-red-100 text-red-700' : p === 'ปกติ' ? 'bg-sky-100 text-sky-700' : 'bg-slate-100 text-slate-600';
  },

  canBidBadge(v) {
    return v === 'ได้' ? 'bg-emerald-100 text-emerald-700' : v === 'ไม่ได้' ? 'bg-red-100 text-red-700' : 'bg-yellow-100 text-yellow-700';
  },

  srcBadgeCls(t) {
    if (t === 'data_vendor') return 'inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-700';
    if (t === 'manual')      return 'inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-700';
    return 'inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold bg-sky-100 text-sky-700';
  },

  srcBadgeLbl(t) {
    if (t === 'data_vendor') return 'ซื้อข้อมูล';
    if (t === 'manual')      return 'แจ้งเอง';
    return 'e-GP';
  },

  spSourceStyle(type) {
    const m = {
      'ebidding':       'background:#e0f2fe;color:#0369a1',
      'purchased_data': 'background:#fef3c7;color:#b45309',
      'self_sourced':   'background:#d1fae5;color:#047857',
    };
    return m[type] || 'background:#f1f5f9;color:#475569';
  },

  spPriorityStyle(p) {
    if (p === 'High')   return 'background:#fee2e2;color:#b91c1c';
    if (p === 'Medium') return 'background:#fef3c7;color:#b45309';
    return 'background:#ecfdf5;color:#065f46';
  },

  spStageStyle(stage) {
    const m = {
      'Interest':    'background:#f1f5f9;color:#475569',
      'Send PI':     'background:#e0f2fe;color:#0369a1',
      'Negotiating': 'background:#e0e7ff;color:#4338ca',
      'Deal Signed': 'background:#d1fae5;color:#047857',
      'Delivered':   'background:#d1fae5;color:#065f46',
      'Lost':        'background:#ffe4e6;color:#be185d',
    };
    return m[stage] || 'background:#f1f5f9;color:#475569';
  },

  /* ── โหลดข้อมูลจาก API ── */
  // ใช้ใน: announcements.html, assignments.html, bid-pipeline.html, sales-pipeline.html, duty-calendar.html, rotation-settings.html
  // ดึงรายชื่อ sale ทั้งหมดเก็บใน this.salesUsers (ใช้เป็น dropdown ตัวกรอง/มอบหมายงาน)
  async loadSales() {
    const res = await apiCall('GET', 'api/users.php?action=sales');
    if (res.success) this.salesUsers = res.data;
  },

  // ใช้ใน: bid-pipeline.html, my-assignments.html (เรียกเฉยๆ ใช้ modalType default 'detail'),
  // assignments.html (เรียกแบบ openDetail(projectCode, 'assign-detail') เพราะหน้านี้ตั้งชื่อ modal.type ต่างออกไป)
  // ดึงรายละเอียดงานประมูล + เอกสารแนบที่เกี่ยวข้อง แล้วเปิด modal
  // Phase 4c: เปลี่ยนให้รับ project_code แทน id (project_assignments.id) สำหรับ action=detail
  // ส่วน documents.php ใช้ project_no (เลขที่โครงการจาก e-GP) แทน — คือตัวเชื่อมจริงที่ resolveDocFolder() ใช้หา
  // โฟลเดอร์บน network share อยู่แล้ว (ยืนยันจากผู้ใช้ 2026-09-22) ได้ค่านี้จาก response ของ action=detail เอง
  // เปิดรายละเอียดงานประมูลจากลิงก์ ?code= (2026-10-10) — ใช้ใน: bid-pipeline.html, my-assignments.html, assignments.html ('assign-detail')
  // เปิดไม่ได้ (ไม่พบ / ไม่มีสิทธิ์ดู) → อยู่หน้ารายการตามปกติ + แจ้ง
  // ?tab= (2026-10-14): เปิดแล้วไปแท็บนั้นเลย — หน้าที่รองรับประกาศ openLinkTab(tab) เอง (bid-pipeline / my-assignments)
  //   รอ $nextTick ก่อน เพราะ watcher ของหน้าจะรีเซ็ตแท็บกลับเป็น "ภาพรวม" ตอนเปิดงานใหม่
  async openDetailFromLink(modalType = 'detail') {
    const tab = takeLinkTab();
    const code = takeLinkCode();
    if (!code) return;
    await this.openDetail(code, modalType);
    if (this.modal?.data?.project_code !== code) { await this.showAlert(`ไม่พบงาน ${code} หรือคุณไม่มีสิทธิ์ดูงานนี้`, 'error'); return; }
    if (tab && typeof this.openLinkTab === 'function') { await this.$nextTick(); this.openLinkTab(tab); }
  },

  async openDetail(projectCode, modalType = 'detail') {
    const res = await apiCall('GET', `api/assignments.php?action=detail&project_code=${encodeURIComponent(projectCode)}`);
    if (res.success) this.modal = { type: modalType, data: res.data };

    this.docs = null;
    this.docsLoading = true;
    try {
      const projectNo = res.data?.project_no;
      const dr = await apiCall('GET', `api/documents.php?action=list&project_no=${encodeURIComponent(projectNo)}`);
      this.docs = dr.success ? dr.data : { available: false, files: [] };
    } catch {
      this.docs = { available: false, files: [] };
    }
    this.docsLoading = false;
  },
};

/* ── AppNav Vue Component ── */
const AppNav = {
  props: ['user', 'page'],
  data() { return { sidebarOpen: false, notifOpen: false, notifUnread: 0, notifList: [], notifLoading: false, appConfig: window.APP_CONFIG, now: new Date() }; },
  mounted() {
    window.APP_CONFIG_READY?.then(cfg => { this.appConfig = cfg; });
    this.loadNotifCount();
    setInterval(() => this.loadNotifCount(), 30000);
    setInterval(() => { this.now = new Date(); }, 1000);
  },
  computed: {
    isAdmin()      { return this.user?.role === 'admin'; },
    isManager()    { return ['admin','manager'].includes(this.user?.role); },
    isSalesAdmin() { return ['admin','salesadmin'].includes(this.user?.role); },
    isSale()       { return this.user?.role === 'sale'; },
    // ผู้บริหาร ดูอย่างเดียว (viewer — 2026-10-22): เห็นเมนูดูข้อมูลแบบหัวหน้า ไม่มีหมวดตั้งค่า / งานธุรการ — server กันการแก้ไขทุกตัว
    isViewer()     { return this.user?.role === 'viewer'; },
    roleLabel() {
      const m = { admin:'Admin', salesadmin:'SalesAdmin', manager:'Manager', sale:'Sale', viewer:'ผู้บริหาร · ดูอย่างเดียว' };
      return m[this.user?.role] || this.user?.role;
    },
    roleBadgeCls() {
      const m = {
        admin:      'bg-indigo-100 text-indigo-700',
        salesadmin: 'bg-amber-100 text-amber-700',
        manager:    'bg-teal-100 text-teal-700',
        sale:       'bg-sky-100 text-sky-700',
        viewer:     'bg-violet-100 text-violet-700',
      };
      return m[this.user?.role] || 'bg-slate-100 text-slate-600';
    },
    // วันสัปดาห์/วันที่/เดือน/ปี (พ.ศ.)/เวลาปัจจุบัน แสดงบนแถบบนสุดทุกหน้า (ยืนยันจากผู้ใช้ 2026-09-02)
    nowDateLabel() {
      const days   = ['อาทิตย์','จันทร์','อังคาร','พุธ','พฤหัสบดี','ศุกร์','เสาร์'];
      const months = ['มกราคม','กุมภาพันธ์','มีนาคม','เมษายน','พฤษภาคม','มิถุนายน','กรกฎาคม','สิงหาคม','กันยายน','ตุลาคม','พฤศจิกายน','ธันวาคม'];
      const d = this.now;
      return `วัน${days[d.getDay()]}ที่ ${d.getDate()} ${months[d.getMonth()]} ${d.getFullYear() + 543}`;
    },
    nowTimeLabel() {
      const pad = n => String(n).padStart(2, '0');
      return `${pad(this.now.getHours())}:${pad(this.now.getMinutes())}:${pad(this.now.getSeconds())}`;
    },
    /* โครงสร้างเมนู sidebar ซ้าย — เปลี่ยนจากเมนูบนแนวนอนมาเป็น sidebar (ยืนยันจากผู้ใช้ 2026-09-21)
       จัดกลุ่มตาม "งานของผู้ใช้" (ขาย/งานประมูลราชการ/ระบบ) ไม่ใช่ตาม module โค้ด — แต่ละกลุ่มเป็นรายการเรียบ (flat)
       ไม่มี dropdown ซ้อนอีกต่อไป (เดิม type:'group' มี children ต้องกดขยาย) เพราะ sidebar มีที่ว่างพอไม่ต้องซ่อน
       ใช้ร่วมกันทั้ง sidebar บน PC และแผงมือถือ (ไม่ต้องมี navItemsFlat แยกอีกต่อไป) */
    navGroups() {
      const g = [];
      g.push({ href:'dashboard.html', page:'dashboard', label:'ภาพรวม', icon:'home' });

      g.push({ type:'section', label:'ขาย' });
      if (this.isManager || this.isSale || this.isViewer) {
        g.push({ href:'bid-pipeline.html', page:'bid-pipeline', label:'งานประมูล (e-Bidding)', icon:'bid_pipeline' });
      }
      if (this.isSale || this.isAdmin) {
        // label "งานที่ได้รับ" (ไม่ใช่ "ประกาศมอบหมายวันนี้" แบบก่อนหน้านี้) — ให้ตรงกับที่ใช้อยู่แล้วในแถบเมนูลัดล่างจอมือถือของ dashboard.html
        // (AppTabBar's tabItems) และเมนูบนแบบเดิมก่อนเปลี่ยนเป็น sidebar (เคยมี shortLabel:'งานที่ได้รับ' แยกจาก label เต็ม)
        // ยืนยันจากผู้ใช้ 2026-09-22 ว่าเปลี่ยนชื่อไปแล้วทำให้จำไม่ได้ว่าเป็นเมนูเดิม
        // เพิ่ม isAdmin — ยืนยันจากผู้ใช้ 2026-09-22 ว่า "admin ต้องเห็นทุกเมนู" (admin เดิมไม่เห็นเมนูนี้)
        g.push({ href:'my-assignments.html', page:'my-assignments', label:'งานที่ได้รับ', icon:'my_assignments' });
      }
      // ธุรการขายเข้าได้แล้ว (ยืนยันจากผู้ใช้ 2026-12-04) — เห็นดีลทั้งทีม + สร้างดีลแทน Sale แต่ละคน (Sales Ops มาตรฐาน CRM)
      if (this.isAdmin || this.isManager || this.isSale || this.isViewer || this.isSalesAdmin) {
        g.push({ href:'sales-pipeline.html', page:'sales-pipeline', label:'งานขายตรง (Sales Hunt)', icon:'sales_pipeline' });
      }
      // คำขอใบเสนอราคา (Quote Request — 2026-10-14) — ทุก role: Sale เห็นของตัวเอง / ธุรการขายใช้ติดตามงานที่ต้องออกใบ
      g.push({ href:'quote-requests.html', page:'quote-requests', label:'คำขอใบเสนอราคา', icon:'quote_request' });
      // ทะเบียนหน่วยงาน/บริษัทลูกค้า (CRM account) — ทุก role เข้าดู/แก้ไขได้เหมือนกัน เป็นข้อมูลอ้างอิงกลาง ไม่ใช่ข้อมูลอ่อนไหว (ยืนยันจากผู้ใช้ 2026-09-22)
      g.push({ href:'accounts.html', page:'accounts', label:'หน่วยงาน/ลูกค้า', icon:'accounts' });
      // นำเข้าใบเสนอราคาเก่า (import-quotations.html) — ยังไม่เปิดใช้งานจริง (ยืนยันจากผู้ใช้ 2026-09-09) ตั้งใจไม่ใส่เมนู
      // ไฟล์หน้าเว็บยังอยู่ เข้าผ่าน URL ตรงได้ตามปกติ แค่ไม่โผล่ในเมนูจนกว่าจะพร้อมเปิดใช้งานจริง

      // หมวด "งานประมูลราชการ" — ของเฉพาะ Taiyo (e-GP) แยกออกจากหมวด "ขาย" ที่เป็น concept กลาง (ยืนยันจากผู้ใช้ 2026-09-21)
      if (this.isSalesAdmin || this.isAdmin) {
        g.push({ type:'section', label:'งานประมูลราชการ' });
        if (this.isSalesAdmin) {
          g.push({ href:'company-calendar.html', page:'company-calendar', label:'ปฏิทินคัดกรองประกาศ', icon:'calendar_check' });
          g.push({ href:'bid_decision.html', page:'bid_decision', label:'ประกาศวันนี้', icon:'bid_decision' });
          g.push({ href:'assignments.html', page:'assignments', label:'จัดการงานประมูล', icon:'assignments' });
        }
        g.push({ href:'calendars.html', page:'calendars', label:'ปฏิทินการทำงาน', icon:'calendar' });
        g.push({ href:'sources.html', page:'sources', label:'แหล่งที่มางานประมูล', icon:'globe' });
        // คำเตือนคัดกรองประกาศ (ป้ายเตือนหน้าประกาศวันนี้) — admin + ธุรการขาย แก้ได้ (ยืนยันจากผู้ใช้ 2026-10-10)
        g.push({ href:'screening-keywords.html', page:'screening-keywords', label:'คำเตือนคัดกรองประกาศ', icon:'alert' });
        g.push({ href:'rotation-settings.html', page:'rotation-settings', label:'ตั้งค่าวิธีคิดเวรงานประมูล', icon:'settings' });
        g.push({ href:'duty-calendar.html', page:'duty-calendar', label:'สร้างเวรรายปีงานประมูล', icon:'calendar_plus' });
      }

      // แยกหมวด "รายงาน" กับ "ตั้งค่าระบบ" ออกจากหมวด "ระบบ" เดิม ตามมาตรฐาน CRM (Reports แยกจาก Setup — ยืนยันจากผู้ใช้ 2026-10-08)
      // หมวดตั้งค่าระบบเป็นของ admin เท่านั้น role อื่นจึงเห็นแค่หมวดรายงาน
      // แยก "รายงาน" (รายการใช้ทำงาน / ส่งต่อ) กับ "วิเคราะห์" (แนวโน้ม / หาจุดปรับ) แบบ Salesforce Reports vs Dashboards (ยืนยันจากผู้ใช้ 2026-10-10)
      if (this.isManager || this.isSale || this.isAdmin || this.isSalesAdmin || this.isViewer) {
        g.push({ type:'section', label:'รายงาน' });
        // คาดการณ์งานส่งมอบ (วันคาดส่งมอบตอนปิดดีล/ชนะ) — admin / ธุรการ / manager ส่งต่อฝ่ายจัดส่ง (ยืนยันจากผู้ใช้ 2026-10-07)
        if (this.isManager || this.isAdmin || this.isSalesAdmin || this.isViewer) {
          g.push({ href:'delivery-forecast.html', page:'delivery-forecast', label:'คาดการณ์ส่งมอบ', icon:'truck' });
        }
        // รายงานการใช้งานระบบ (Adoption Dashboard) — manager + admin เท่านั้น (ยืนยันจากผู้ใช้ 2026-09-30)
        if (this.isManager || this.isAdmin || this.isViewer) {
          g.push({ href:'usage-report.html', page:'usage-report', label:'การใช้งานระบบ', icon:'usage' });
          // รายงานกิจกรรมรายสัปดาห์ของ Sale รายบุคคล (Order ใหม่ / ยืนยัน / แพ้ เทียบสัปดาห์ก่อน) — admin / manager / ผู้บริหาร (ยืนยันจากผู้ใช้ 2026-12-01)
          g.push({ href:'weekly-report.html', page:'weekly-report', label:'กิจกรรมรายสัปดาห์', icon:'weekly_report' });
        }
        // ตรวจคุณภาพข้อมูล (Data Quality — ยืนยันจากผู้ใช้ 2026-10-30) — ทุก role ในหมวดนี้ / Sale เห็นเฉพาะดีลของตัวเอง (API บังคับ)
        g.push({ href:'data-quality.html', page:'data-quality', label:'ตรวจคุณภาพข้อมูล', icon:'data_quality' });

        // หมวดระบบจัดการการประชุม (Meeting management + Action item tracking — ยืนยันจากผู้ใช้ 2026-11-03) — admin เท่านั้น
        // ชื่อกลาง ไม่ผูกกับทีมหรือระบบงานขาย เพราะอนาคตอาจแยกเป็นระบบประชุมกลาง
        // หน้าเดียวกัน (meeting-topics.html) แยกมุมมองด้วย ?view= : บันทึกวาระและมติ = ใช้วันประชุม / งานที่ต้องติดตาม = อัปเดตระหว่างสัปดาห์
        if (this.isAdmin) {
          g.push({ type:'section', label:'ระบบจัดการการประชุม' });
          g.push({ href:'meeting-topics.html?view=meeting', page:'meeting-minutes', label:'บันทึกวาระและมติ', icon:'meeting_topics' });
          g.push({ href:'meeting-topics.html?view=work', page:'meeting-actions', label:'งานที่ต้องติดตาม', icon:'meeting_actions' });
          // ไทม์ไลน์ = แท็บในงานที่ต้องติดตาม ไม่ใช่เมนูแยก (ข้อมูลชุดเดียวกันคนละมุมมอง — ยืนยันจากผู้ใช้ 2026-11-03)
        }

        g.push({ type:'section', label:'วิเคราะห์' });
        // เดิมชื่อ "รายงานวิเคราะห์" — เปลี่ยนให้บอกเนื้อหา + admin เห็นด้วย (ธุรการไม่ต้อง) (ยืนยันจากผู้ใช้ 2026-10-10)
        if (this.isManager || this.isSale || this.isAdmin || this.isViewer) {
          g.push({ href:'analytics.html', page:'analytics', label:'ยอดขายและ Pipeline', icon:'analytics' });
        }
        // แพ้ชนะ ปิดดีล และคู่แข่ง (เดิม "วิเคราะห์ผลแพ้/ชนะ" → "วิเคราะห์ผลปิดงาน" → ชื่อนี้ ไม่ซ้ำคำกับหัวหมวด "วิเคราะห์" — ยืนยันจากผู้ใช้ 2026-10-10 — เปลี่ยน 2026-10-10 ใช้ได้ทั้งงานประมูลและขายตรง) + คู่แข่ง
        // ทุก role เห็น แต่ sale เห็นเฉพาะงานของตัวเอง (API บังคับ) ตามมาตรฐาน CRM (ยืนยันจากผู้ใช้ 2026-09-25)
        g.push({ href:'win-loss-analysis.html', page:'win-loss-analysis', label:'แพ้ชนะ ปิดดีล และคู่แข่ง', icon:'win_loss_analysis' });
        if (this.isAdmin || this.isManager) {
          g.push({ type:'section', label:'ตั้งค่าระบบ' });
        }
        if (this.isAdmin) {
          g.push({ href:'kpi-settings.html', page:'kpi-settings', label:'ตั้งเกณฑ์วัดผล KPI', icon:'kpi' });
          // รายชื่อคู่แข่ง (master) — admin เท่านั้นเป็นคนเพิ่ม/แก้ไข/ซ่อน ตามมาตรฐาน CRM, sale เลือกจากรายการในฟอร์มดีลอย่างเดียว (ยืนยันจากผู้ใช้ 2026-09-24)
          g.push({ href:'competitors.html', page:'competitors', label:'คู่แข่ง', icon:'competitors' });
          // เหตุผลปิดงาน (ชนะ / แพ้ / ไม่เข้าประมูล — ตัด "(ชนะ/แพ้)" ออกจากชื่อเมนู 2026-10-10) master ใช้ทั้งงานประมูลและงานขายตรง — admin เท่านั้นเป็นคนแก้รายการ (ยืนยันจากผู้ใช้ 2026-09-25)
          g.push({ href:'win-loss-reasons.html', page:'win-loss-reasons', label:'เหตุผลปิดงาน', icon:'win_loss' });
          g.push({ href:'users.html', page:'users', label:'ผู้ใช้งาน', icon:'users' });
          // ตั้งค่าการแจ้งเตือนรายเรื่อง (อีเมล/LINE) — admin เท่านั้น วางต่อจากผู้ใช้งาน เพราะใช้คู่กับการตั้งค่ารายคน (ยืนยันจากผู้ใช้ 2026-10-08)
          g.push({ href:'notification-settings.html', page:'notification-settings', label:'ตั้งค่าการแจ้งเตือน', icon:'bell' });
        }
        // จัดการไฟล์แนบของดีลทั้งระบบ — ค้นหา / ไฟล์ที่ลบแล้ว กู้คืน (admin + หัวหน้า), ลบถาวร (admin) — ยืนยันจากผู้ใช้ 2026-10-20
        if (this.isAdmin || this.isManager) {
          g.push({ href:'file-manager.html', page:'file-manager', label:'จัดการไฟล์', icon:'folder' });
        }
        if (this.isAdmin) {
          g.push({ href:'import.html', page:'import', label:'นำเข้าข้อมูล', icon:'import' });
        }
      }

      // คู่มือการใช้งาน (Help Center ในระบบ — ยืนยันจากผู้ใช้ 2026-10-16) ทุก role เห็น / หน้าคู่มือแต่ละเรื่องใช้ page='manuals'
      g.push({ type:'section', label:'ช่วยเหลือ' });
      g.push({ href:'manuals.html', page:'manuals', label:'คู่มือการใช้งาน', icon:'manual' });

      // ตัด section header ที่ไม่มีรายการตามหลังเลย (เช่น role salesadmin ไม่มีสิทธิ์เข้าเมนูในหมวด "ขาย" เลยสักอัน)
      return g.filter((item, idx) => {
        if (item.type !== 'section') return true;
        const next = g[idx + 1];
        return next && next.type !== 'section';
      });
    },
  },
  methods: {
    async loadNotifCount() {
      try {
        const res = await apiCall('GET', 'api/notifications.php?action=count');
        if (res.success) this.notifUnread = res.data.unread;
      } catch {}
    },
    async toggleNotif() {
      this.notifOpen = !this.notifOpen;
      if (this.notifOpen) {
        this.notifLoading = true;
        const res = await apiCall('GET', 'api/notifications.php?action=list');
        if (res.success) { this.notifList = res.data.list; this.notifUnread = res.data.unread; }
        this.notifLoading = false;
      }
    },
    avatarInitials(name) {
      if (!name) return '?';
      const parts = name.trim().split(/\s+/).filter(Boolean);
      return parts.length >= 2 ? parts[0][0] + parts[1][0] : parts[0].substring(0, 2);
    },
    async markNotifRead(n) {
      if (!n.is_read) {
        await apiCall('POST', 'api/notifications.php?action=read', { id: n.id });
        n.is_read = true;
        this.notifUnread = Math.max(0, this.notifUnread - 1);
      }
      // แจ้งเตือนลูกค้ารอเปิดหน้าบัญชี ERP → เปิดแท็บ "รอเปิดหน้าบัญชี" ในหน้าลูกค้า (2026-09-28)
      if (n.ref_type === 'erp_pending') window.location.href = 'accounts.html?tab=erp_pending';
      // แจ้งเตือนงานประมูล (มอบหมายใหม่ / ย้ายผู้รับผิดชอบ / ข้อความจากธุรการ) → หน้างานที่ได้รับ (ยืนยันจากผู้ใช้ 2026-09-28 ว่าไม่ต้องเปิดรายละเอียด)
      if (n.ref_type === 'assignment') window.location.href = 'my-assignments.html';
      // ดีลขายตรงที่ถูกโอนมาให้ (ไม่ใช่งานของฉัน — ตรวจข้อมูลย้อนหลัง 2026-10-01) → หน้างานขายตรง
      if (n.ref_type === 'pipeline_item') window.location.href = 'sales-pipeline.html' + (n.project_code ? '?code=' + encodeURIComponent(n.project_code) : '');
      // ชนะงาน / ปิดดีล → แจ้งหัวหน้า (2026-10-08) — งานประมูลเปิดหน้างานประมูล / ขายตรงเปิดหน้างานขายตรง
      // แพ้ / ยกเลิก / ดีลไม่สำเร็จ → แจ้งหัวหน้า (2026-10-08)
      // กดแล้วเปิดรายละเอียดงานนั้นทันที (?code= — 2026-10-10) / ไม่มีรหัสงาน = หน้ารายการตามเดิม
      const codeQs = n.project_code ? '?code=' + encodeURIComponent(n.project_code) : '';
      // + งานเปลี่ยนขั้น (bid_stage / deal_stage — ตาราง "แจ้งเมื่องานเข้าขั้น" 2026-10-22)
      if (['bid_won', 'bid_lost', 'bid_stage'].includes(n.ref_type)) window.location.href = 'bid-pipeline.html' + codeQs;
      if (['deal_won', 'deal_lost', 'deal_created', 'deal_stage'].includes(n.ref_type)) window.location.href = 'sales-pipeline.html' + codeQs;
      // Sale ยกเลิก / ไม่เข้าประมูล → ธุรการเปิดงานนั้นในหน้าจัดการงานประมูล (2026-10-10)
      if (n.ref_type === 'bid_cancelled_by_sale') window.location.href = 'assignments.html' + codeQs;
      // ได้รับมอบหมายดูแลลูกค้า → เปิดรายละเอียดลูกค้ารายนั้น (2026-10-09)
      if (n.ref_type === 'account' && n.ref_id) window.location.href = 'accounts.html?account_id=' + n.ref_id;
      // นำเข้าประกาศ e-GP ใหม่ → หน้า "ประกาศวันนี้" ให้ธุรการคัดกรอง (2026-10-09)
      if (n.ref_type === 'announcements_imported') window.location.href = 'bid_decision.html';
      // Sale ขอใบเสนอราคา → ธุรการเปิดคำขอนั้นในหน้าคำขอใบเสนอราคา (2026-10-14)
      if (n.ref_type === 'quote_request' && n.ref_id) window.location.href = 'quote-requests.html?request_id=' + n.ref_id;
      // รายงานกิจกรรมรายสัปดาห์ (2026-12-05) → เปิดรายงานสัปดาห์นั้น (ref_id = วันจันทร์ YYYYMMDD)
      if (n.ref_type === 'weekly_report' && n.ref_id) {
        const ymd = String(n.ref_id);
        window.location.href = 'weekly-report.html?week=' + ymd.slice(0, 4) + '-' + ymd.slice(4, 6) + '-' + ymd.slice(6, 8);
      }
    },
    async markAllRead() {
      await apiCall('POST', 'api/notifications.php?action=read_all');
      this.notifList = this.notifList.map(n => ({ ...n, is_read: true }));
      this.notifUnread = 0;
    },
    timeAgo(ts) {
      if (!ts) return '';
      const d = new Date(ts.replace(' ', 'T'));
      const diff = Math.floor((Date.now() - d) / 1000);
      if (diff < 60) return 'เพิ่งเกิดขึ้น';
      if (diff < 3600) return Math.floor(diff / 60) + ' นาทีที่แล้ว';
      if (diff < 86400) return Math.floor(diff / 3600) + ' ชั่วโมงที่แล้ว';
      return Math.floor(diff / 86400) + ' วันที่แล้ว';
    },
    onNavClick(e) {
      const link = e.target.closest('a[href]');
      if (!link) return;
      if (link.getAttribute('href') === this.page + '.html') e.preventDefault();
      this.sidebarOpen = false;
    },
    async doLogout() {
      await apiCall('POST', 'api/auth.php?action=logout');
      window.location.href = 'login.html';
    },
    /* ไอคอนแต่ละเมนู เก็บเป็น path/polyline ดิบ ใช้ v-html วาดซ้ำได้ทั้งแถบ PC และแผงมือถือ */
    iconSvg(name) {
      const icons = {
        home:           '<path d="M3 9l9-7 9 7v11a2 2 0 01-2 2H5a2 2 0 01-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/>',
        bid_decision:   '<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 010 7.07"/>',
        assignments:    '<rect x="8" y="2" width="8" height="4" rx="1"/><path d="M16 4h2a2 2 0 012 2v14a2 2 0 01-2 2H6a2 2 0 01-2-2V6a2 2 0 012-2h2"/><line x1="9" y1="12" x2="15" y2="12"/><line x1="9" y1="16" x2="13" y2="16"/>',
        import:         '<polyline points="16 16 12 12 8 16"/><line x1="12" y1="12" x2="12" y2="21"/><path d="M20.39 18.39A5 5 0 0018 9h-1.26A8 8 0 103 16.3"/>',
        calendar:       '<rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/>',
        // ไอคอนแยกไม่ให้ซ้ำกัน (ยืนยันจากผู้ใช้ 2026-10-10 — เดิม 8 เมนูใช้ปฏิทิน/ลำโพง/เฟืองซ้ำกัน)
        calendar_check: '<rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/><polyline points="9 16 11 18 15 14"/>',   // ปฏิทินคัดกรองประกาศ
        calendar_plus:  '<rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/><line x1="12" y1="13" x2="12" y2="19"/><line x1="9" y1="16" x2="15" y2="16"/>',   // สร้างเวรรายปี
        truck:          '<rect x="1" y="3" width="15" height="13"/><polygon points="16 8 20 8 23 11 23 16 16 16 16 8"/><circle cx="5.5" cy="18.5" r="2.5"/><circle cx="18.5" cy="18.5" r="2.5"/>',   // คาดการณ์ส่งมอบ
        globe:          '<circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 014 10 15.3 15.3 0 01-4 10 15.3 15.3 0 01-4-10 15.3 15.3 0 014-10z"/>',   // แหล่งที่มางานประมูล
        alert:          '<path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>',   // คำเตือนคัดกรองประกาศ
        my_assignments: '<path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/>',
        bid_pipeline:   '<path d="M18 3a3 3 0 0 0-3 3v12a3 3 0 0 0 3 3 3 3 0 0 0 3-3 3 3 0 0 0-3-3H6a3 3 0 0 0-3 3 3 3 0 0 0 3 3 3 3 0 0 0 3-3V6a3 3 0 0 0-3-3 3 3 0 0 0-3 3 3 3 0 0 0 3 3h12a3 3 0 0 0 3-3 3 3 0 0 0-3-3z"/>',
        sales_pipeline: '<line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/>',
        accounts:       '<path d="M3 21h18"/><path d="M5 21V7l7-4 7 4v14"/><path d="M9 21v-6h6v6"/>',
        analytics:      '<polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/>',
        // ตรวจคุณภาพข้อมูล — โล่ + เครื่องหมายถูก (2026-10-30)
        meeting_topics: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h5"/>',
        meeting_actions: '<polyline points="4 6 6 8 9 5"/><polyline points="4 13 6 15 9 12"/><line x1="12" y1="7" x2="20" y2="7"/><line x1="12" y1="14" x2="20" y2="14"/><line x1="4" y1="20" x2="20" y2="20"/>',
        data_quality:   '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><polyline points="9 12 11 14 15 10"/>',
        // การใช้งานระบบ — คน + เครื่องหมายถูก (เดิมใช้ analytics ซ้ำกับยอดขายและ Pipeline — 2026-10-10)
        usage:          '<path d="M16 21v-2a4 4 0 00-4-4H6a4 4 0 00-4 4v2"/><circle cx="9" cy="7" r="4"/><polyline points="16 11 18 13 22 9"/>',
        // กิจกรรมรายสัปดาห์ — แผ่นรายงานมีแท่งเทียบ 3 แท่ง (2026-12-01)
        weekly_report:  '<path d="M16 4h2a2 2 0 012 2v14a2 2 0 01-2 2H6a2 2 0 01-2-2V6a2 2 0 012-2h2"/><rect x="8" y="2" width="8" height="4" rx="1"/><line x1="9" y1="17" x2="9" y2="14"/><line x1="12" y1="17" x2="12" y2="11"/><line x1="15" y1="17" x2="15" y2="13"/>',
        win_loss_analysis: '<path d="M21.21 15.89A10 10 0 118 2.83"/><path d="M22 12A10 10 0 0012 2v10z"/>',
        win_loss:       '<path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 01-2 2H5a2 2 0 01-2-2V5a2 2 0 012-2h11"/>',
        competitors:    '<path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><line x1="4" y1="22" x2="4" y2="15"/>',
        kpi:            '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/>',
        users:          '<path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 00-3-3.87"/><path d="M16 3.13a4 4 0 010 7.75"/>',
        settings:       '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 010 2.83 2 2 0 01-2.83 0l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 01-4 0v-.09A1.65 1.65 0 009 19.4a1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 01-2.83 0 2 2 0 010-2.83l.06-.06A1.65 1.65 0 004.68 15a1.65 1.65 0 00-1.51-1H3a2 2 0 010-4h.09A1.65 1.65 0 004.6 9a1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 010-2.83 2 2 0 012.83 0l.06.06A1.65 1.65 0 009 4.68a1.65 1.65 0 001-1.51V3a2 2 0 014 0v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 012.83 0 2 2 0 010 2.83l-.06.06A1.65 1.65 0 0019.4 9a1.65 1.65 0 001.51 1H21a2 2 0 010 4h-.09a1.65 1.65 0 00-1.51 1z"/>',
        bell:           '<path d="M18 8A6 6 0 006 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 01-3.46 0"/>',
        // คำขอใบเสนอราคา — เอกสาร + ลูกศรส่ง (2026-10-14)
        quote_request:  '<path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h7"/><polyline points="14 2 14 8 20 8"/><line x1="8" y1="13" x2="13" y2="13"/><polyline points="17 15 21 18 17 21"/><line x1="21" y1="18" x2="14" y2="18"/>',
        // คู่มือการใช้งาน — หนังสือเปิด (2026-10-16)
        manual:         '<path d="M2 4h6a4 4 0 014 4v13a3 3 0 00-3-3H2z"/><path d="M22 4h-6a4 4 0 00-4 4v13a3 3 0 013-3h7z"/>',
        // จัดการไฟล์ — โฟลเดอร์ (2026-10-20)
        folder:         '<path d="M22 19a2 2 0 01-2 2H4a2 2 0 01-2-2V5a2 2 0 012-2h5l2 3h9a2 2 0 012 2z"/>',
        master_data:    '<ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3"/><path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5"/>',
      };
      return icons[name] || '';
    },
  },
  template: `
  <!-- ยืนยันจากผู้ใช้ 2026-09-20: root node ต้องแยกกัน (Vue 3 multi-root/fragment component) ไม่ครอบด้วย <div> เดียว
       ไม่งั้น position:sticky ของ header จะไม่ค้างจริงตอนเลื่อนจอ (div ครอบสูงเท่า header พอดี ไม่มีที่ว่างให้ sticky ค้าง)
       ยืนยันจากผู้ใช้ 2026-09-21: เปลี่ยนจากเมนูบนแนวนอนเป็น sidebar ซ้าย — เพราะแผนขยาย module ในอนาคต (3-6 เดือน)
       ทำให้เมนูยาวขึ้นเรื่อยๆ เมนูบนจะล้นซ้ำอีก เมนูซ้ายรองรับจำนวนรายการที่มากได้ดีกว่าและเปลี่ยนตอนนี้ (หน้ายังน้อย) ง่ายกว่ารอเปลี่ยนทีหลัง -->

  <!-- Mobile drawer click-away overlay -->
  <div v-if="sidebarOpen" class="fixed inset-0 bg-black/40 z-[39] md:hidden" @click="sidebarOpen=false"></div>

  <!-- Notification dropdown click-away overlay -->
  <div v-if="notifOpen" class="fixed inset-0 z-[39]" @click="notifOpen=false"></div>

  <!-- Sidebar ซ้าย (จอ md+ เท่านั้น) — กว้างคงที่ 240px (w-60) ไม่มีปุ่มยุบเหลือไอคอน (ยืนยันจากผู้ใช้ 2026-09-21
       กลุ่มผู้ใช้อายุ 50-60 ปี ไอคอนเดี่ยวไม่มี label ตีความยาก) จัดกลุ่มด้วยหัวข้อข้อความธรรมดา ไม่ใช้ collapsible section
       (ยังไม่จำเป็นเพราะจำนวนโมดูลที่จะเพิ่มจริงในเร็วๆ นี้ยังไม่เยอะ) -->
  <aside class="hidden md:flex md:flex-col fixed left-0 top-0 h-screen w-60 bg-white border-r border-slate-100 z-40 shrink-0">
    <a href="dashboard.html" class="flex items-center gap-2.5 px-4 py-3.5 border-b border-slate-100 no-underline shrink-0">
      <div class="min-w-0">
        <div class="text-sm font-bold text-slate-800 leading-tight truncate">{{ appConfig.brand_line1 }}</div>
        <div class="text-xs text-slate-400 truncate">{{ appConfig.brand_line2 }}</div>
      </div>
    </a>
    <nav class="flex-1 overflow-y-auto py-2 px-2.5" @click.capture="onNavClick">
      <template v-for="(entry, idx) in navGroups" :key="entry.page || ('sec'+idx)">
        <div v-if="entry.type==='section'" class="text-xs font-bold text-slate-400 uppercase tracking-wide px-2.5 pt-3.5 pb-1.5">{{ entry.label }}</div>
        <a v-else :href="entry.href"
           class="flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-sm no-underline transition-colors duration-150"
           :class="page===entry.page ? 'bg-teal-50 text-teal-700 font-semibold' : 'text-slate-600 hover:bg-slate-50'">
          <svg class="w-[17px] h-[17px] shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" v-html="iconSvg(entry.icon)"></svg>
          {{ entry.label }}
        </a>
      </template>
    </nav>
    <div class="border-t border-slate-100 p-3 flex items-center gap-2.5 shrink-0">
      <img v-if="user?.photo_url" :src="user.photo_url" class="w-9 h-9 rounded-full object-cover shrink-0"/>
      <div v-else class="w-9 h-9 rounded-full flex items-center justify-center text-white text-xs font-bold shrink-0"
        :style="{background: user?.avatar_color || '#64748b'}">{{ avatarInitials(user?.full_name) }}</div>
      <div class="flex-1 min-w-0">
        <div class="text-sm font-semibold text-slate-700 truncate">{{ user?.full_name }}</div>
        <span class="text-[11px] px-2 py-0.5 rounded-full font-semibold" :class="roleBadgeCls">{{ roleLabel }}</span>
      </div>
      <button @click="doLogout" title="ออกจากระบบ"
              class="text-slate-400 hover:text-slate-600 p-1.5 rounded-lg hover:bg-slate-100 transition-colors border-0 bg-transparent cursor-pointer flex items-center shrink-0">
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4"/>
          <polyline points="16 17 21 12 16 7"/>
          <line x1="21" y1="12" x2="9" y2="12"/>
        </svg>
      </button>
    </div>
  </aside>

  <!-- แถบบน: มือถือ = โลโก้+แจ้งเตือน+hamburger, PC = วันเวลา+แจ้งเตือน+ผู้ใช้+logout (อยู่ฝั่งขวาของ sidebar ผ่าน md:ml-60)
       z-50 (มากกว่า z-40 ที่หน้าเพจใช้เอง) กันไม่ให้ header ของหน้าเพจทับบังเมนู mobile drawer (ยืนยันบั๊กจากผู้ใช้ 2026-09-21) -->
  <header class="sticky top-0 z-50 bg-white border-b border-slate-100 shadow-sm md:ml-60">
    <div class="px-4 py-2.5 flex items-center gap-3">
      <!-- Logo (มือถือเท่านั้น — PC มีโลโก้อยู่ใน sidebar แล้ว) -->
      <a href="dashboard.html" class="flex items-center gap-2.5 shrink-0 no-underline md:hidden">
        <img :src="appConfig.brand_logo" alt="" class="h-8 w-auto object-contain shrink-0">
        <div>
          <div class="text-sm font-bold text-slate-800 leading-tight">{{ appConfig.brand_line1 }}</div>
          <div class="text-xs text-slate-400">{{ appConfig.brand_line2 }}</div>
        </div>
      </a>

      <!-- วันเวลา (PC เท่านั้น) -->
      <div class="hidden md:block text-xs text-slate-400 font-medium whitespace-nowrap">
        {{ nowDateLabel }} · เวลา {{ nowTimeLabel }} น.
      </div>

      <div class="flex items-center gap-1 ml-auto shrink-0">
        <button @click="toggleNotif" title="การแจ้งเตือน"
                class="relative text-slate-400 hover:text-slate-600 p-2 rounded-lg hover:bg-slate-100 transition-colors border-0 bg-transparent cursor-pointer flex items-center">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M18 8A6 6 0 006 8c0 7-3 9-3 9h18s-3-2-3-9"/>
            <path d="M13.73 21a2 2 0 01-3.46 0"/>
          </svg>
          <span v-if="notifUnread > 0"
                class="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 bg-red-500 text-white text-[10px] flex items-center justify-center rounded-full font-bold px-0.5 leading-none">
            {{ notifUnread > 9 ? '9+' : notifUnread }}
          </span>
        </button>

        <!-- ผู้ใช้ + logout (PC) ย้ายไปอยู่จุดเดียวที่ sidebar footer แล้ว (ยืนยันจากผู้ใช้ 2026-09-22 ว่าซ้ำกับ header เดิม ไม่ต้องมี 2 ที่) -->

        <!-- Hamburger (มือถือเท่านั้น) -->
        <button @click="sidebarOpen=!sidebarOpen" title="เมนู"
                class="p-2 rounded-lg hover:bg-slate-100 text-slate-500 border-0 bg-transparent cursor-pointer flex items-center md:hidden">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/>
          </svg>
        </button>
      </div>
    </div>

    <!-- แถบวันเวลาปัจจุบัน (มือถือเท่านั้น) -->
    <div class="md:hidden px-4 py-1 bg-slate-50 border-t border-slate-100 text-center">
      <span class="text-[11px] text-slate-500 font-medium">{{ nowDateLabel }} · เวลา {{ nowTimeLabel }} น.</span>
    </div>

    <!-- Notification Panel -->
    <div v-if="notifOpen"
         class="absolute top-full right-3 mt-1 bg-white rounded-xl shadow-2xl border border-slate-100 overflow-hidden"
         style="width:264px">
      <div class="flex items-center justify-between px-4 py-3 border-b border-slate-100">
        <span class="text-sm font-bold text-slate-700">การแจ้งเตือน</span>
        <button v-if="notifUnread > 0" @click.stop="markAllRead"
                class="text-xs text-teal-700 hover:text-teal-700 border-0 bg-transparent cursor-pointer font-medium">อ่านทั้งหมด</button>
      </div>
      <div class="overflow-y-auto" style="max-height:320px">
        <div v-if="notifLoading" class="py-8 text-center text-sm text-slate-400">กำลังโหลด...</div>
        <div v-else-if="!notifList.length" class="py-8 text-center text-sm text-slate-400">ไม่มีการแจ้งเตือน</div>
        <template v-else>
          <div v-for="n in notifList" :key="n.id" @click.stop="markNotifRead(n)"
               class="flex gap-3 px-4 py-3 border-b border-slate-50 cursor-pointer transition-colors"
               :class="n.is_read ? 'hover:bg-slate-50' : 'bg-teal-50 hover:bg-teal-100'">
            <div class="w-2 h-2 rounded-full shrink-0 mt-1.5"
                 :class="n.is_read ? 'bg-slate-200' : 'bg-teal-500'"></div>
            <div class="flex-1 min-w-0">
              <div class="text-sm font-semibold text-slate-700 leading-tight">{{ n.title }}</div>
              <div class="text-xs text-slate-500 mt-0.5 line-clamp-2">{{ n.body }}</div>
              <div class="text-[11px] text-slate-400 mt-1">{{ timeAgo(n.created_at) }}</div>
            </div>
          </div>
        </template>
      </div>
    </div>
  </header>

  <!-- แผงเมนูมือถือ — เลื่อนออกจากด้านซ้าย (ให้ตรงกับตำแหน่ง sidebar บน PC) แทนที่จะดร็อปลงมาจากด้านบนแบบเดิม (ยืนยันจากผู้ใช้ 2026-09-21) -->
  <div v-if="sidebarOpen"
       class="fixed inset-y-0 left-0 w-[82%] max-w-[300px] md:hidden bg-white shadow-lg overflow-y-auto z-50 flex flex-col">
    <a href="dashboard.html" class="flex items-center gap-2.5 px-4 py-3.5 border-b border-slate-100 no-underline shrink-0 min-w-0">
      <img :src="appConfig.brand_logo" alt="" class="h-8 w-auto object-contain shrink-0">
      <div class="min-w-0">
        <div class="text-sm font-bold text-slate-800 leading-tight truncate">{{ appConfig.brand_line1 }}</div>
        <div class="text-xs text-slate-400 truncate">{{ appConfig.brand_line2 }}</div>
      </div>
    </a>
    <nav class="flex-1 py-2 px-2.5" @click.capture="onNavClick">
      <template v-for="(entry, idx) in navGroups" :key="entry.page || ('msec'+idx)">
        <div v-if="entry.type==='section'" class="text-xs font-bold text-slate-400 uppercase tracking-wide px-3 pt-3.5 pb-1.5">{{ entry.label }}</div>
        <a v-else :href="entry.href"
           class="flex items-center gap-3 px-3 py-2.5 rounded-xl text-base no-underline transition-all duration-150"
           :class="page===entry.page ? 'text-teal-700 font-semibold bg-teal-50' : 'text-slate-500 hover:bg-slate-100 hover:text-slate-800'">
          <svg class="w-[18px] h-[18px] shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" v-html="iconSvg(entry.icon)"></svg>
          {{ entry.label }}
        </a>
      </template>
    </nav>
    <div class="p-4 border-t border-slate-100 flex items-center gap-2.5 shrink-0">
      <img v-if="user?.photo_url" :src="user.photo_url" class="w-9 h-9 rounded-full object-cover shrink-0"/>
      <div v-else class="w-9 h-9 rounded-full flex items-center justify-center text-white text-xs font-bold shrink-0"
        :style="{background: user?.avatar_color || '#64748b'}">{{ avatarInitials(user?.full_name) }}</div>
      <div class="flex-1 min-w-0">
        <div class="text-sm font-semibold text-slate-700 truncate">{{ user?.full_name }}</div>
        <span class="text-[11px] px-2 py-0.5 rounded-full font-semibold mt-0.5 inline-block" :class="roleBadgeCls">{{ roleLabel }}</span>
      </div>
      <button @click="doLogout" title="ออกจากระบบ"
              class="text-slate-400 hover:text-slate-600 p-2 rounded-lg hover:bg-slate-100 transition-colors border-0 bg-transparent cursor-pointer flex items-center">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4"/>
          <polyline points="16 17 21 12 16 7"/>
          <line x1="21" y1="12" x2="9" y2="12"/>
        </svg>
      </button>
    </div>
  </div>
  `,
};

/* ── AppTabBar Vue Component ──
   แถบเมนูลัดล่างจอบนมือถือ (md:hidden) — เดิม copy โค้ดเดียวกันซ้ำแยกทุกหน้า (10 หน้า) มี 2 สไตล์ไม่ตรงกัน
   รวมเป็น component เดียว แต่ละหน้ายังเลือกรายการเมนู (tabs) ของตัวเองได้เหมือนเดิม ไม่เปลี่ยน item/href ที่มีอยู่ */
const AppTabBar = {
  props: ['tabs'],
  methods: {
    async doLogout() {
      await apiCall('POST', 'api/auth.php?action=logout');
      window.location.href = 'login.html';
    },
    onTabClick(tab) {
      if (tab.action === 'logout') this.doLogout();
      else if (tab.href) window.location.href = tab.href;
    },
    iconSvg(name) {
      const icons = {
        home:      '<path d="M3 9l9-7 9 7v11a2 2 0 01-2 2H5a2 2 0 01-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/>',
        logout:    '<path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/>',
        briefcase: '<rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 7V5a2 2 0 00-2-2h-4a2 2 0 00-2 2v2"/>',
        clipboard: '<rect x="8" y="2" width="8" height="4" rx="1"/><path d="M16 4h2a2 2 0 012 2v14a2 2 0 01-2 2H6a2 2 0 01-2-2V6a2 2 0 012-2h2"/><line x1="9" y1="12" x2="15" y2="12"/><line x1="9" y1="16" x2="13" y2="16"/>',
        doc:       '<path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z"/><polyline points="14 2 14 8 20 8"/>',
        bell:      '<path d="M18 8A6 6 0 006 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 01-3.46 0"/>',
        bars3:     '<line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/>',
        cols3:     '<rect x="3" y="3" width="5" height="18" rx="1"/><rect x="10" y="8" width="5" height="13" rx="1"/><rect x="17" y="5" width="5" height="16" rx="1"/>',
        funnel:    '<polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3"/>',
        users:     '<path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 00-3-3.87"/><path d="M16 3.13a4 4 0 010 7.75"/>',
        import:    '<polyline points="16 16 12 12 8 16"/><line x1="12" y1="12" x2="12" y2="21"/><path d="M20.39 18.39A5 5 0 0018 9h-1.26A8 8 0 103 16.3"/>',
      };
      return icons[name] || '';
    },
  },
  template: `
<nav class="fixed bottom-0 left-0 right-0 bg-white border-t border-slate-100 flex justify-around md:hidden z-50 pb-1 pt-1">
  <button v-for="tab in tabs" :key="tab.label" type="button" @click="onTabClick(tab)"
    class="flex flex-col items-center gap-0.5 p-2 text-xs bg-transparent border-0 cursor-pointer"
    :class="tab.active ? 'text-teal-700' : 'text-slate-500'">
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" v-html="iconSvg(tab.icon)"></svg>
    {{ tab.label }}
  </button>
</nav>
  `,
};

/* ── AppErpWarning Vue Component ── (ยืนยันจากผู้ใช้ 2026-09-28)
   กล่องเตือนในหน้าต่างปิดดีล/ชนะ เมื่อลูกค้าของดีลยังไม่มีหน้าบัญชี ERP (ไม่มีรหัสใน account_erp_codes)
   กฎธุรกิจ Taiyo: ออก SO ต้องมีหน้าบัญชีลูกค้าใน ERP — เตือนอย่างเดียว ไม่บล็อกการบันทึก
   หลังบันทึก ดีลจะขึ้นในแท็บ "รอเปิดหน้าบัญชี" (accounts.html) และแจ้งธุรการขาย (includes/erp_pending_helper.php)
   ใช้: <app-erp-warning :project-code="..."></app-erp-warning> — โหลดสถานะเองจาก api/accounts.php?action=erp_status
   ใช้ใน sales-pipeline.html, bid-pipeline.html, assignments.html (ลงทะเบียนใน components:{}) */
const AppErpWarning = {
  props: ['projectCode'],
  data() { return { status: null }; },
  watch: {
    projectCode: { immediate: true, handler() { this.load(); } },
  },
  methods: {
    async load() {
      this.status = null;
      if (!this.projectCode) return;
      const res = await apiCall('GET', 'api/accounts.php?action=erp_status&project_code=' + encodeURIComponent(this.projectCode));
      if (res.success) this.status = res.data;
    },
  },
  template: `
<div v-if="status && !status.has_erp" class="mb-4 p-3.5 rounded-xl bg-amber-50 ring-1 ring-amber-300 flex gap-2.5 items-start">
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="text-amber-600 shrink-0 mt-0.5"><path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>
  <div class="text-sm text-amber-900 leading-relaxed">
    <template v-if="status.account_id">
      <div class="font-bold">ลูกค้ารายนี้ยังไม่มีหน้าบัญชีใน ERP</div>
      <div class="text-amber-800">{{ status.account_code }} {{ status.account_name }}</div>
    </template>
    <div v-else class="font-bold">ดีลนี้ยังไม่ได้ผูกลูกค้า</div>
    <div>ก่อนออก SO ต้องแจ้งบัญชีเปิดหน้าบัญชีก่อน บันทึกผลได้ตามปกติ — ระบบจะใส่ไว้ในรายการ "รอเปิดหน้าบัญชี" และแจ้งธุรการขายให้</div>
  </div>
</div>
  `,
};

/* ── AppNoBidReasons: เลือกเหตุผลที่ไม่เข้าประมูล + หมายเหตุ (Bid / No-Bid — ยืนยันจากผู้ใช้ 2026-10-09) ──
   รายการจาก master win_loss_reasons ประเภท no_bid (admin จัดการที่หน้าเหตุผลปิดงาน) — แทนการพิมพ์เหตุผลอิสระที่นับรวมไม่ได้
   ปุ่มใหญ่กดง่าย (ผู้ใช้วัย 50-60) / เลือกได้ข้อเดียว / เหตุผลที่ตั้ง requires_note (เช่น อื่นๆ) บังคับหมายเหตุ
   ใช้: <app-no-bid-reasons v-model:reason-id="form.reason_id" v-model:note="form.note"></app-no-bid-reasons>
   ใช้ใน my-assignments.html (Sale ตอนรับงาน) และ bid_decision.html (ธุรการตอนคัดกรอง) — หน้าที่เรียกตรวจ needsNote ก่อนส่งเองด้วย ref */
const AppNoBidReasons = {
  props: { reasonId: { default: null }, note: { type: String, default: '' } },
  emits: ['update:reasonId', 'update:note'],
  data() { return { reasons: [], loaded: false }; },
  computed: {
    selected() { return this.reasons.find(r => String(r.win_loss_reason_id) === String(this.reasonId)) || null; },
    needsNote() { return !!this.selected && Number(this.selected.requires_note) === 1; },
  },
  async mounted() {
    const res = await apiCall('GET', 'api/win_loss_reasons.php?action=list');
    if (res.success) this.reasons = res.data.filter(r => r.win_loss_type === 'no_bid' && Number(r.is_active) === 1);
    this.loaded = true;
  },
  template: `
<div>
  <div class="block text-sm font-semibold text-slate-600 mb-2">เหตุผลที่ไม่เข้าประมูล <span class="text-red-500">*</span></div>
  <div v-if="!loaded" class="text-sm text-slate-400 py-2">กำลังโหลดรายการเหตุผล…</div>
  <div v-else class="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
    <button v-for="r in reasons" :key="r.win_loss_reason_id" type="button" @click="$emit('update:reasonId', r.win_loss_reason_id)"
      class="text-left px-3 py-2 rounded-lg border-[1.5px] text-[.85rem] font-medium cursor-pointer transition-colors leading-snug"
      :class="String(reasonId) === String(r.win_loss_reason_id) ? 'border-red-400 bg-red-50 text-red-800' : 'border-slate-200 bg-white text-slate-700 hover:border-slate-400'">
      {{ r.win_loss_reason_name }}
    </button>
  </div>
  <label class="block text-sm font-semibold text-slate-600 mt-3 mb-1">
    หมายเหตุ <span v-if="needsNote" class="text-red-500">* ระบุว่าเพราะอะไร</span><span v-else class="font-normal text-slate-400">(ไม่บังคับ)</span>
  </label>
  <textarea :value="note" @input="$emit('update:note', $event.target.value)" rows="2"
    :placeholder="needsNote ? 'ระบุเหตุผล...' : 'รายละเอียดเพิ่มเติม เช่น ต้องเสนอพร้อมคอมพิวเตอร์ / ได้รับงาน 2 วันก่อนปิดรับ'"
    class="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm outline-none focus:border-teal-400 focus:ring-2 focus:ring-teal-100 bg-white resize-y"></textarea>
</div>
  `,
};

/* ── AppDuplicateAccounts: หน้าต่าง "พบลูกค้าที่อาจซ้ำ" (กันลูกค้าซ้ำ — ยืนยันจากผู้ใช้ 2026-09-28) ──
   ใช้ตอน API สร้าง/แก้ลูกค้าตอบ 409 พร้อม data.duplicates (api/accounts.php guardDuplicateAccount)
   - มีชื่อตรงกัน (match_type=exact) → ห้ามสร้าง ให้เลือกรายเดิมเท่านั้น
   - ชื่อคล้าย / เลขภาษีซ้ำ → เลือกรายเดิม หรือกด "ยืนยันว่าเป็นคนละราย" (หน้าที่เรียกส่ง confirm_not_duplicate: true ไปซ้ำ)
   ใช้ปุ่มกดชัดเจน ไม่ใช้ช่องติ๊ก (ผู้ใช้วัย 50-60) — ใช้ใน accounts.html, sales-pipeline.html */
const AppDuplicateAccounts = {
  props: {
    duplicates: { type: Array, default: null },     // null = ซ่อน
    pickLabel: { type: String, default: 'ใช้รายนี้' },
    confirmLabel: { type: String, default: 'ยืนยันว่าเป็นคนละราย — สร้างใหม่' },
  },
  emits: ['pick', 'confirm', 'close'],
  computed: {
    hasExact() { return (this.duplicates || []).some(d => d.match_type === 'exact'); },
  },
  methods: {
    matchLabel(t) { return { exact: 'ชื่อตรงกัน', similar: 'ชื่อคล้ายกัน', tax: 'เลขภาษีเดียวกัน' }[t] || ''; },
  },
  template: `
<div v-if="duplicates" class="fixed inset-0 bg-black/50 flex items-center justify-center z-[1100] p-4" @click.self="$emit('close')">
  <div class="bg-white rounded-2xl w-full max-w-[560px] shadow-2xl flex flex-col overflow-hidden" style="max-height:90vh">
    <div class="px-6 py-5 border-b border-slate-100">
      <h3 class="font-bold text-lg m-0" :class="hasExact ? 'text-rose-700' : 'text-amber-700'">
        {{ hasExact ? 'มีลูกค้ารายนี้อยู่แล้ว' : 'พบลูกค้าที่อาจเป็นรายเดียวกัน' }}
      </h3>
      <p class="text-sm text-slate-600 mt-1 mb-0 leading-relaxed">
        <template v-if="hasExact">สร้างซ้ำไม่ได้ — กรุณาเลือกรายเดิมด้านล่าง</template>
        <template v-else>ถ้าเป็นรายเดียวกัน กด "{{ pickLabel }}" / ถ้าไม่ใช่ กดยืนยันด้านล่าง</template>
      </p>
    </div>
    <div class="p-4 overflow-y-auto flex-1">
      <div v-for="d in duplicates" :key="d.id" class="flex items-center gap-3 p-3 mb-2 rounded-xl ring-1 ring-slate-200">
        <div class="flex-1 min-w-0">
          <div class="flex flex-wrap items-center gap-1.5">
            <span class="font-mono text-xs text-teal-700 bg-teal-50 rounded px-1.5 py-0.5 whitespace-nowrap">{{ d.account_code }}</span>
            <span class="text-xs px-1.5 py-0.5 rounded font-semibold whitespace-nowrap"
              :class="d.match_type === 'exact' ? 'bg-rose-100 text-rose-700' : 'bg-amber-100 text-amber-800'">{{ matchLabel(d.match_type) }}</span>
          </div>
          <div class="font-semibold text-slate-800 mt-1">{{ d.name }}</div>
          <div class="text-sm text-slate-500">{{ d.account_type === 'government' ? 'ราชการ' : 'เอกชน' }}<span v-if="d.tax_id"> · เลขภาษี {{ d.tax_id }}</span></div>
        </div>
        <button type="button" @click="$emit('pick', d)"
          class="shrink-0 px-4 py-2.5 rounded-xl text-sm font-bold bg-teal-700 hover:bg-teal-800 text-white border-0 cursor-pointer min-h-[44px]">{{ pickLabel }}</button>
      </div>
    </div>
    <div class="px-5 py-4 border-t border-slate-100 flex items-center justify-end gap-2 flex-wrap">
      <button type="button" @click="$emit('close')"
        class="px-4 py-2.5 rounded-xl text-[.95rem] font-semibold bg-white ring-1 ring-slate-200 text-slate-600 hover:bg-slate-50 border-0 cursor-pointer min-h-[44px]">ยกเลิก</button>
      <button v-if="!hasExact" type="button" @click="$emit('confirm')"
        class="px-4 py-2.5 rounded-xl text-[.95rem] font-bold bg-amber-500 hover:bg-amber-600 text-white border-0 cursor-pointer min-h-[44px]">{{ confirmLabel }}</button>
    </div>
  </div>
</div>
  `,
};

/* ── AppBidAccountPicker: เลือกลูกค้าของงานประมูล (Lead Convert แบบ Salesforce — ยืนยันจากผู้ใช้ 2026-09-29) ──
   ระบบ "เสนอ" ลูกค้าจากชื่อหน่วยงานในประกาศ (api/accounts.php suggest_for_announcement) → salesadmin เลือก/ยืนยันเองทุกครั้ง
   - เคยผูกกับประกาศชื่อนี้รายเดียว / ชื่อตรงรายเดียว → เลือกไว้ให้ (ยังต้องกดมอบหมายเอง) / ชื่อคล้าย → แสดงแต่ไม่เลือกไว้ให้
   - ไม่เจอเลย → เลือก "สร้างลูกค้าใหม่" ไว้ให้ (ชื่อตามประกาศ แก้ได้ / ประเภทราชการเป็นค่าเริ่มต้น)
   - ประกาศผูกลูกค้าไว้แล้ว (มอบหมายซ้ำ/เปลี่ยน sale) → แสดงลูกค้าเดิม ไม่ต้องเลือก
   v-model = { account_id } | { new_account: { name, account_type } } | null (ยังไม่เลือก)
   API ตรวจกันซ้ำอีกชั้น (409 + data.duplicates) → หน้าที่ใช้เปิด AppDuplicateAccounts แล้วเรียก $refs.xxx.pickAccount(d) หรือ confirmNew()
   ใช้ใน bid_decision.html, announcements.html (หน้าต่างมอบหมาย), bid-pipeline.html (เลือกลูกค้าให้งานที่ยังไม่ผูก) */
const AppBidAccountPicker = {
  props: {
    announcementId: { type: [Number, String], default: null },
    modelValue: { type: Object, default: null },
    allowCurrent: { type: Boolean, default: true },   // false = เลือกใหม่ได้แม้ประกาศผูกลูกค้าไว้แล้ว
    hideLabel: { type: Boolean, default: false },
    canChangeCurrent: { type: Boolean, default: false },
    excludeAccountId: { type: [Number, String], default: null },
    ignoreUnitName: { type: Boolean, default: false },   // งานประมูลย้อนหลัง: ชื่อหน่วยงานเป็นชื่อชั่วคราว — ไม่ใช้แนะนำ/ไม่เติมชื่อสร้างใหม่ เปิดค้นหาเลย (2026-09-29)   // ลูกค้าที่ผูกอยู่ (โหมดเปลี่ยนลูกค้าในหน้างานประมูล) — ไม่เสนอ/ไม่เลือกไว้ให้ และเปิดแบบเต็มทันที // true = มีปุ่ม [เปลี่ยน] ในบรรทัด "ผูกไว้แล้ว" (ธุรการ/admin — 2026-09-29)     // true = ไม่แสดงหัวข้อ "ลูกค้า (หน่วยงาน)" (หน้าที่มีหัวข้อกล่องอยู่แล้ว)
  },
  emits: ['update:modelValue'],
  data() {
    return {
      loading: false, unitName: '', current: null, suggestions: [],
      choice: '', newName: '', newType: 'government', confirmNotDuplicate: false,
      searchQ: '', searchResults: [], searched: false,
      pickedExtra: null,   // ลูกค้าที่เลือกจากผลค้นหา — ยังแสดงอยู่แม้เปลี่ยน/ลบคำค้น
      expanded: false,     // false = บรรทัดสรุป / true = แบบเต็ม (ระบบแนะนำ / ค้นหา / สร้างใหม่)
      needsDecision: false, // มีแค่ชื่อคล้าย ระบบไม่เลือกให้ — เปิดเต็มพร้อมกล่องเตือน
      changingCurrent: false, // กำลังเปลี่ยนลูกค้าของประกาศที่ผูกไว้แล้ว (กรณีผูกผิด)
      assignmentCount: 0,     // จำนวนงานที่มอบหมายแล้วของประกาศนี้ (เปลี่ยนลูกค้ามีผลทุกงาน)
      newNameExact: [],       // ลูกค้าที่ชื่อตรงกับชื่อ "สร้างลูกค้าใหม่" — มี = สร้างไม่ได้ ต้องใช้รายเดิม (2026-09-29)
      showSearch: false,      // ช่องค้นหาลูกค้าซ่อนไว้ กดลิงก์ "ค้นหา" จึงเปิด (Progressive Disclosure — ยืนยันจากผู้ใช้ 2026-09-29)
    };
  },
  watch: {
    announcementId: { immediate: true, handler() { this.load(); } },
    choice(v) {
      if (v === 'new') this.checkNewName(); else this.newNameExact = [];
      if (v.startsWith('id:')) {
        const id = Number(v.slice(3));
        const hit = this.searchResults.find(r => Number(r.id) === id);
        if (hit) this.pickedExtra = hit;
        else if (this.suggestions.some(s => Number(s.id) === id)) this.pickedExtra = null;
      } else this.pickedExtra = null;
      this.emitValue();
    },
    newName() { this.confirmNotDuplicate = false; this.checkNewName(); this.emitValue(); },
    newType() { this.emitValue(); },
  },
  computed: {
    searchOpen() { return this.showSearch || this.changingCurrent || !!Number(this.excludeAccountId || 0); },
    extraResults() { const ids = new Set(this.suggestions.map(s => Number(s.id))); return this.searchResults.filter(r => !ids.has(Number(r.id))); },
    // ลูกค้าที่เลือกอยู่ (สำหรับบรรทัดสรุป)
    chosenAccount() {
      if (!this.choice.startsWith('id:')) return null;
      const id = Number(this.choice.slice(3));
      return this.suggestions.find(s => Number(s.id) === id) || this.shownResults.find(r => Number(r.id) === id) || null;
    },
    // ผลค้นหา + รายที่เลือกไว้จากการค้นครั้งก่อน (ไม่ให้หายไปจากจอ)
    shownResults() {
      const list = [...this.extraResults];
      if (this.pickedExtra && !list.some(r => Number(r.id) === Number(this.pickedExtra.id))) list.unshift(this.pickedExtra);
      return list;
    },
  },
  methods: {
    async load() {
      this.expanded = false; this.needsDecision = false; this.changingCurrent = false; this.assignmentCount = 0; this.showSearch = false;
      this.current = null; this.suggestions = []; this.choice = ''; this.searchQ = ''; this.searchResults = []; this.searched = false; this.pickedExtra = null; this.confirmNotDuplicate = false;
      if (!this.announcementId) { this.emitValue(); return; }
      this.loading = true;
      const res = await apiCall('GET', 'api/accounts.php?action=suggest_for_announcement&announcement_id=' + encodeURIComponent(this.announcementId));
      this.loading = false;
      if (!res.success) { this.emitValue(); return; }
      this.unitName = res.data.unit_name || '';
      this.newName = this.unitName;
      // ประเภทเริ่มต้น: ชื่อบอกว่าเป็นนิติบุคคลเอกชน → เอกชน / ที่เหลือ (ประกาศ e-GP ส่วนใหญ่) → ราชการ — แก้ได้
      this.newType = /^(บริษัท|บ\.|บจก|บมจ|หจก|ห้างหุ้นส่วน)/.test(this.unitName.trim()) ? 'private' : 'government';
      this.current = this.allowCurrent ? res.data.current_account : null;
      this.assignmentCount = Number(res.data.assignment_count || 0);
      const excluded = Number(this.excludeAccountId || 0);
      this.suggestions = (res.data.suggestions || []).filter(x => Number(x.id) !== excluded);
      if (this.ignoreUnitName) {
        this.suggestions = []; this.newName = ''; this.newType = 'government';
        this.choice = ''; this.showSearch = true; this.needsDecision = false; this.expanded = true;
        this.emitValue();
        this.$nextTick(() => this.$refs.searchInput?.focus());
        return;
      }
      if (excluded) this.choice = '';   // เปลี่ยนลูกค้า: ให้เลือกเองทุกครั้ง
      else if (res.data.preselect_id) this.choice = 'id:' + res.data.preselect_id;
      else if (!this.suggestions.length) this.choice = 'new';
      // ระบบมั่นใจ (เลือกไว้ให้แล้ว) = บรรทัดสรุป / มีแค่ชื่อคล้าย = เปิดเต็มให้ตัดสินใจ
      this.needsDecision = !this.choice && !excluded;
      // ไม่เจอลูกค้าเลย (สร้างใหม่) → เปิดเต็มให้เห็น/แก้ชื่อที่จะสร้าง
      this.expanded = this.needsDecision || !!excluded || this.choice === 'new';
      this.emitValue();
    },
    emitValue() {
      let v = null;
      if (this.current && !this.changingCurrent) v = { account_id: this.current.id };
      else if (this.choice.startsWith('id:')) v = { account_id: Number(this.choice.slice(3)) };
      else if (this.choice === 'new' && this.newName.trim() && !this.newNameExact.length) v = { new_account: { name: this.newName.trim(), account_type: this.newType, confirm_not_duplicate: this.confirmNotDuplicate } };
      // เปลี่ยนลูกค้าของประกาศที่ผูกแล้ว → บอก API ให้เปลี่ยน (มีผลทุกงานของประกาศ) — หน้าที่ใช้ถามยืนยันก่อนบันทึก
      if (v && this.current && this.changingCurrent) v.change_account = true;
      this.$emit('update:modelValue', v);
    },
    reasonLabel(s) {
      return { remembered: `เคยผูกกับประกาศชื่อนี้ (${s.announce_count} งาน)`, exact: 'ชื่อตรงกัน', similar: 'ชื่อคล้ายกัน' }[s.reason] || '';
    },
    onSearch() {
      clearTimeout(this._timer);
      const q = this.searchQ.trim();
      this.searched = false;
      if (!q) { this.searchResults = []; return; }
      this._timer = setTimeout(async () => {
        const res = await apiCall('GET', 'api/accounts.php?action=search&q=' + encodeURIComponent(q));
        if (res.success) this.searchResults = res.data;
        this.searched = true;
      }, 250);
    },
    // ชื่อลูกค้าใหม่ตรงกับรายที่มีอยู่ (หลังตัด บริษัท/จำกัด/ช่องว่าง) → เตือนทันที + ปุ่มมอบหมายกดไม่ได้ จนกว่าจะใช้รายเดิมหรือแก้ชื่อ
    // เดิมให้เลือกได้แล้วค่อยโดน API ปฏิเสธตอนบันทึก ผู้ใช้รู้ตัวช้า (ผู้ใช้เจอ 2026-09-29)
    checkNewName() {
      clearTimeout(this._nameTimer);
      const name = this.newName.trim();
      if (this.choice !== 'new' || !name) { this.newNameExact = []; return; }
      this._nameTimer = setTimeout(async () => {
        const res = await apiCall('GET', 'api/accounts.php?action=check_duplicate&q=' + encodeURIComponent(name));
        if (name !== this.newName.trim()) return;   // ผู้ใช้พิมพ์ต่อแล้ว
        this.newNameExact = res.success ? res.data.filter(d => d.match_type === 'exact') : [];
        this.emitValue();
      }, 300);
    },
    useExactInstead(d) {
      if (!this.suggestions.some(x => Number(x.id) === Number(d.id))) this.suggestions.unshift({ ...d, reason: 'exact', announce_count: 0 });
      this.choice = 'id:' + d.id;
      this.expanded = false;
    },
    // กดเลือกลูกค้าในรายการ → แสดงบรรทัดสรุปทันที ไม่ต้องเลื่อนหาปุ่มยืนยัน (ผู้ใช้กดแล้วไม่เห็นอะไรเปลี่ยน — 2026-09-29)
    collapseAfterPick() { this.expanded = false; },
    openSearch() { this.showSearch = true; this.$nextTick(() => this.$refs.searchInput?.focus()); },
    startChangeCurrent() {
      this.changingCurrent = true;
      this.choice = '';
      this.needsDecision = false;
      this.expanded = true;
      this.emitValue();
    },
    cancelChangeCurrent() {
      this.changingCurrent = false;
      this.expanded = false;
      this.emitValue();
    },
    // เรียกจากหน้าที่ใช้ ตอน API ตอบ 409 แล้วผู้ใช้เลือกรายเดิมในหน้าต่างพบลูกค้าซ้ำ
    pickAccount(d) {
      if (!this.suggestions.some(s => Number(s.id) === Number(d.id))) this.suggestions.push({ ...d, reason: d.match_type || 'similar', announce_count: 0 });
      this.choice = 'id:' + d.id;
      this.expanded = false;
    },
    // ยืนยันว่าเป็นหน่วยงานใหม่ (ชื่อคล้ายรายอื่น) — ส่ง confirm_not_duplicate ไปครั้งถัดไป
    confirmNew() { this.choice = 'new'; this.confirmNotDuplicate = true; this.expanded = false; this.emitValue(); },
  },
  template: `
<div>
  <label v-if="!hideLabel" class="block text-sm font-semibold text-slate-700 mb-1">ลูกค้า (หน่วยงาน) <span class="text-red-500">*</span></label>
  <div v-if="loading" class="text-sm text-slate-400 py-2">กำลังค้นหาลูกค้าที่ตรงกับประกาศ...</div>
  <template v-else>
    <!-- ชื่อหน่วยงานจากประกาศ แสดงทุกกรณี (ผูกแล้ว / บรรทัดสรุป / แบบเต็ม) ให้ผู้ใช้เทียบกับลูกค้าที่ผูก (ยืนยันจากผู้ใช้ 2026-09-29) -->
    <div v-if="!ignoreUnitName" class="text-sm text-slate-500 mb-2">ชื่อหน่วยงานในประกาศ: <span class="font-semibold text-slate-800">"{{ unitName || '-' }}"</span></div>
    <div v-else class="text-sm text-slate-500 mb-2">งานย้อนหลัง — ค้นหาลูกค้าจริงของงานนี้ ถ้าไม่มีในระบบให้เลือก "สร้างลูกค้าใหม่"</div>
    <div v-if="current && !changingCurrent" class="flex items-center gap-2 flex-wrap p-3 rounded-xl bg-teal-50 ring-1 ring-teal-200 text-sm">
      <span class="font-mono text-xs text-teal-700 bg-white rounded px-1.5 py-0.5">{{ current.account_code }}</span>
      <span class="font-semibold text-slate-800">{{ current.name }}</span>
      <span class="ml-auto text-xs text-teal-700">ผูกไว้แล้ว</span>
      <!-- ผูกผิด (เช่น ระบบเดิมสร้างเอง) → ธุรการ/admin เปลี่ยนได้ มีผลทุกงานของประกาศนี้ (2026-09-29) -->
      <button v-if="canChangeCurrent" type="button" @click="startChangeCurrent"
        class="shrink-0 px-3 py-1.5 rounded-lg text-xs font-semibold bg-white ring-1 ring-slate-300 text-slate-600 hover:bg-slate-50 border-0 cursor-pointer">เปลี่ยน</button>
    </div>
    <!-- แบบย่อ 1 บรรทัด (Progressive Disclosure — ยืนยันจากผู้ใช้ 2026-09-29): ระบบมั่นใจ (เคยผูก / ชื่อตรง / ไม่เจอใคร) แสดงสรุปให้ตรวจ
         งานหลักของหน้าต่างคือเลือก sale จึงไม่กินพื้นที่ — กด "เปลี่ยน" เพื่อเปิดแบบเต็ม / ชื่อคล้าย (ต้องตัดสินใจ) เปิดเต็มอัตโนมัติ -->
    <div v-else-if="!expanded" class="flex items-center gap-2 flex-wrap p-3 rounded-xl ring-1 ring-teal-200 bg-teal-50/60 text-sm">
      <template v-if="choice === 'new'">
        <span class="font-semibold text-teal-800">✚ สร้างลูกค้าใหม่</span>
        <span class="font-semibold text-slate-800">"{{ newName }}"</span>
        <span class="text-slate-500">({{ newType === 'government' ? 'ราชการ' : 'เอกชน' }})</span>
      </template>
      <template v-else-if="chosenAccount">
        <span class="font-mono text-xs text-teal-700 bg-white rounded px-1.5 py-0.5">{{ chosenAccount.account_code }}</span>
        <span class="font-semibold text-slate-800">{{ chosenAccount.name }}</span>
        <span v-if="chosenAccount.reason === 'similar'" class="text-xs font-semibold text-amber-700">เลือกเอง (ชื่อคล้ายกับในประกาศ)</span>
        <span v-else-if="chosenAccount.reason" class="text-xs font-semibold text-emerald-700">✓ {{ reasonLabel(chosenAccount) }}</span>
        <span v-else class="text-xs font-semibold text-slate-500">เลือกจากการค้นหา</span>
      </template>
      <button type="button" @click="expanded = true"
        class="ml-auto shrink-0 px-3 py-1.5 rounded-lg text-xs font-semibold bg-white ring-1 ring-slate-300 text-slate-600 hover:bg-slate-50 border-0 cursor-pointer">เปลี่ยน</button>
      <div v-if="changingCurrent && current" class="basis-full text-xs text-amber-800 bg-amber-50 ring-1 ring-amber-200 rounded-lg px-2.5 py-1.5">
        เปลี่ยนจาก <b>{{ current.account_code }} {{ current.name }}</b> — มีผลกับทุกงานของประกาศนี้<span v-if="assignmentCount"> ({{ assignmentCount }} งาน)</span>
        <button type="button" @click="cancelChangeCurrent" class="ml-1 font-semibold text-slate-600 underline bg-transparent border-0 cursor-pointer p-0">ยกเลิกการเปลี่ยน</button>
      </div>
    </div>
    <template v-else>
      <div v-if="changingCurrent" class="mb-2 p-2.5 rounded-lg bg-amber-50 ring-1 ring-amber-200 text-sm text-amber-900">
        เปลี่ยนจาก <b>{{ current.account_code }} {{ current.name }}</b> — มีผลกับทุกงานของประกาศนี้<span v-if="assignmentCount"> ({{ assignmentCount }} งาน)</span> และดีลที่ผูกอยู่
        <button type="button" @click="cancelChangeCurrent" class="block mt-1.5 text-xs font-semibold text-slate-600 underline bg-transparent border-0 cursor-pointer p-0">ยกเลิกการเปลี่ยน ใช้ลูกค้าเดิม</button>
      </div>
      <div v-if="needsDecision" class="mb-2 p-2.5 rounded-lg bg-amber-50 ring-1 ring-amber-200 text-sm text-amber-900">
        พบลูกค้าชื่อคล้ายกับชื่อในประกาศ — กรุณาเลือกว่าเป็นรายเดิม หรือสร้างลูกค้าใหม่
      </div>
      <!-- เรียงเป็น 3 กลุ่มจากบนลงล่าง: ระบบแนะนำ → ค้นหาเอง (ผลขึ้นใต้ช่องค้นหา) → สร้างใหม่ (2026-09-29 — เดิมผลค้นหาไปโผล่เหนือช่องค้นหา ผู้ใช้งง) -->
      <div v-if="suggestions.length || searchOpen" class="text-sm text-slate-500 mb-2">กรุณาตรวจและเลือก 1 ข้อ</div>
      <div v-else class="mb-2 text-sm font-semibold text-amber-700">ไม่พบลูกค้าที่ชื่อตรงกับประกาศ — ระบบจะสร้างลูกค้าใหม่ตามชื่อหน่วยงานให้ (โปรดตรวจสอบแก้ไขอีกครั้ง)</div>

      <div v-if="suggestions.length" class="mb-3">
        <div class="text-xs font-bold text-slate-500 mb-1.5">ระบบแนะนำ</div>
        <label v-for="s in suggestions" :key="'s' + s.id" class="flex items-start gap-2.5 p-2.5 mb-1.5 rounded-xl ring-1 cursor-pointer"
          :class="choice === 'id:' + s.id ? 'ring-teal-400 bg-teal-50/60' : 'ring-slate-200 bg-white'">
          <input type="radio" :value="'id:' + s.id" v-model="choice" @change="collapseAfterPick" class="accent-teal-600 w-5 h-5 mt-0.5 shrink-0">
          <span class="min-w-0">
            <span class="flex flex-wrap items-center gap-1.5">
              <span class="font-mono text-xs text-teal-700 bg-teal-50 rounded px-1.5 py-0.5 whitespace-nowrap">{{ s.account_code }}</span>
              <span class="text-xs px-1.5 py-0.5 rounded font-semibold whitespace-nowrap"
                :class="s.reason === 'similar' ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-700'">{{ reasonLabel(s) }}</span>
            </span>
            <span class="block text-sm font-semibold text-slate-800 mt-0.5">{{ s.name }}</span>
            <span class="block text-xs text-slate-500">{{ s.account_type === 'government' ? 'ราชการ' : 'เอกชน' }}</span>
          </span>
        </label>
      </div>

      <div v-if="searchOpen" class="mb-3">
        <div class="text-xs font-bold text-slate-500 mb-1.5">{{ suggestions.length ? 'ไม่ใช่รายที่แนะนำ? ค้นหาลูกค้าอื่น' : 'ค้นหาลูกค้าในระบบ' }}</div>
        <!-- ไอคอนแว่นขยายเส้นสีเทา แบบเดียวกับช่องค้นหาหน้างานประมูล/งานขายตรง (แทน emoji — 2026-09-29) -->
        <div class="relative">
          <svg class="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
          <input ref="searchInput" v-model="searchQ" @input="onSearch" class="w-full border border-slate-300 rounded-xl pl-9 pr-3.5 py-2.5 text-sm outline-none focus:border-teal-500 focus:ring-2 focus:ring-teal-100 bg-white"
            placeholder="พิมพ์ชื่อ / รหัสลูกค้า / รหัส ERP">
        </div>
        <!-- ผลค้นหาแบบกระชับ แถวละ 1 บรรทัด กล่องสูงไม่เกิน ~5 แถว เลื่อนดูในกล่อง (เดิมการ์ดใหญ่ ยาวลงมาจนดันส่วนอื่น — 2026-09-29) -->
        <div v-if="searchQ.trim() || pickedExtra" class="mt-1.5 max-h-52 overflow-y-auto rounded-xl ring-1 ring-slate-200 bg-white">
        <label v-for="r in shownResults" :key="'r' + r.id" class="flex items-center gap-2 px-3 py-2 border-b border-slate-100 last:border-b-0 cursor-pointer"
          :class="choice === 'id:' + r.id ? 'bg-teal-50' : 'hover:bg-slate-50'">
          <input type="radio" :value="'id:' + r.id" v-model="choice" @change="collapseAfterPick" class="accent-teal-600 w-4 h-4 shrink-0">
          <span class="font-mono text-[11px] text-teal-700 bg-teal-50 rounded px-1.5 py-0.5 whitespace-nowrap shrink-0">{{ r.account_code }}</span>
          <span class="text-sm text-slate-800 truncate">{{ r.name }}</span>
          <!-- ผู้ดูแลลูกค้า (Account Owner — 2026-09-30) ให้เห็นว่าเป็นของใคร / ส่วนกลาง -->
          <span class="ml-auto shrink-0 text-xs" :class="r.owner_name ? 'text-slate-500' : 'text-slate-400'">{{ r.owner_name || 'ส่วนกลาง' }}</span>
          <span class="shrink-0 text-[11px] font-bold px-1.5 py-0.5 rounded-full"
            :class="r.account_type === 'government' ? 'bg-amber-100 text-amber-700' : 'bg-sky-100 text-sky-700'">{{ r.account_type === 'government' ? 'ราชการ' : 'เอกชน' }}</span>
        </label>
          <div v-if="searchQ.trim() && searched && !extraResults.length" class="text-sm text-slate-400 px-3 py-2">ไม่พบลูกค้าที่ชื่อใกล้เคียง — เลือก "สร้างลูกค้าใหม่" ด้านล่าง</div>
        </div>
      </div>

      <div v-if="suggestions.length || searchOpen" class="text-xs font-bold text-slate-500 mb-1.5">หรือ</div>
      <label class="flex items-start gap-2.5 p-2.5 mb-1.5 rounded-xl ring-1 cursor-pointer"
        :class="choice === 'new' ? 'ring-teal-400 bg-teal-50/60' : 'ring-slate-200 bg-white'">
        <input type="radio" value="new" v-model="choice" class="accent-teal-600 w-5 h-5 mt-0.5 shrink-0">
        <span class="flex-1 min-w-0">
          <span class="block text-sm font-semibold text-slate-800">สร้างลูกค้าใหม่</span>
          <template v-if="choice === 'new'">
            <input v-model="newName" class="mt-1.5 w-full border border-slate-300 rounded-lg px-3 py-2 text-sm outline-none focus:border-teal-500 bg-white" placeholder="ชื่อหน่วยงาน">
            <span v-if="newNameExact.length" class="block mt-1.5 p-2.5 rounded-lg bg-rose-50 ring-1 ring-rose-200 text-sm text-rose-800">
              มีลูกค้าชื่อนี้อยู่แล้ว สร้างซ้ำไม่ได้ — ใช้รายเดิม หรือแก้ชื่อถ้าเป็นคนละหน่วยงาน
              <span v-for="d in newNameExact" :key="'ex' + d.id" class="flex items-center gap-2 mt-1.5">
                <span class="font-mono text-xs text-teal-700 bg-white rounded px-1.5 py-0.5">{{ d.account_code }}</span>
                <span class="font-semibold text-slate-800 truncate">{{ d.name }}</span>
                <button type="button" @click.prevent="useExactInstead(d)"
                  class="ml-auto shrink-0 px-2.5 py-1 rounded-lg text-xs font-semibold bg-teal-700 hover:bg-teal-800 text-white border-0 cursor-pointer">ใช้รายนี้</button>
              </span>
            </span>
            <span class="flex gap-2 mt-1.5">
              <button type="button" @click="newType = 'government'" class="flex-1 border rounded-lg py-1.5 text-sm font-medium cursor-pointer"
                :class="newType === 'government' ? 'border-teal-500 bg-teal-50 text-teal-700' : 'border-slate-200 text-slate-500 bg-white'">ราชการ</button>
              <button type="button" @click="newType = 'private'" class="flex-1 border rounded-lg py-1.5 text-sm font-medium cursor-pointer"
                :class="newType === 'private' ? 'border-teal-500 bg-teal-50 text-teal-700' : 'border-slate-200 text-slate-500 bg-white'">เอกชน</button>
            </span>
            <button v-if="newName.trim() && !newNameExact.length" type="button" @click.prevent="expanded = false"
              class="mt-2 w-full py-2 rounded-lg text-sm font-semibold bg-teal-700 hover:bg-teal-800 text-white border-0 cursor-pointer">✓ ใช้ชื่อนี้สร้างลูกค้าใหม่</button>
          </template>
        </span>
      </label>
      <button v-if="!searchOpen" type="button" @click="openSearch"
        class="block mt-1 mb-1 text-sm font-semibold text-teal-700 underline bg-transparent border-0 cursor-pointer p-0">มีลูกค้าอยู่แล้วแต่ชื่อไม่ตรง? ค้นหาด้วยตนเอง</button>
      <button v-if="choice.startsWith('id:')" type="button" @click="expanded = false"
        class="mt-1 px-3 py-1.5 rounded-lg text-xs font-semibold bg-teal-700 hover:bg-teal-800 text-white border-0 cursor-pointer">✓ ใช้ตัวเลือกนี้</button>
    </template>
  </template>
</div>
  `,
};

/* ── AppQuoteRequests: กล่อง "ใบเสนอราคา" ในดีล — ขอใบเสนอราคา + รายการคำขอของดีลนี้ (Quote Request — ยืนยันจากผู้ใช้ 2026-10-14) ──
   กฎธุรกิจ Taiyo: ใบเสนอราคางานโครงการออกได้เฉพาะจากคำขอในดีล (ระบบใบเสนอราคาล็อกตาม Salemanid)
   - ขายตรง: ขอได้ตอน สนใจ / ส่ง PI / ต่อรอง — งานประมูล: ขอได้เฉพาะ "ชนะการประมูล" (API ตัดสิน ส่ง block_reason มา)
   - Sale เลือก "ให้ธุรการออก" (แจ้งธุรการ + ต้องมีรายละเอียด) หรือ "ออกเอง" / ใบใหม่ หรือ แก้ไขใบเดิม (Revision)
   - ค้างได้ทีละ 1 คำขอต่อดีล / ยกเลิกได้ก่อนออกใบ (ต้องมีเหตุผล)
   - ไฟล์ที่ส่งให้ธุรการ (2026-11-24): ติ๊กไฟล์ในดีล + อัปโหลดใหม่ (AppQuoteFilePicker) / การ์ดแสดงไฟล์ (AppQuoteRequestFiles) / แนบเพิ่มได้จนออกใบ
   ใช้: <app-quote-requests :project-code="..." @changed="..." @summary="..." @files-changed="..."></app-quote-requests> — โหลดเองจาก api/quote_requests.php?action=by_deal
   วางในแท็บ "ใบเสนอราคา" ของหน้าต่างรายละเอียด (Record Page: หัวสรุป + แท็บ — ยืนยันจากผู้ใช้ 2026-10-14) ปุ่มขอใบอยู่มุมขวาบนของกล่อง
   @summary ส่งสรุป {short, sub, cls, count} (หรือ null) ให้หน้าที่ใช้แสดงกล่อง "ใบเสนอราคา" บนหัวสรุป + ตัวเลขบนแท็บ
   ใช้ใน sales-pipeline.html, bid-pipeline.html, my-assignments.html / ข้อความแจ้งผลใช้ showAlert ของหน้าหลัก ($root) */
const QUOTE_REQUEST_STATUS = {
  pending:   { label: 'รอออกใบ',       cls: 'bg-amber-100 text-amber-800' },
  accepted:  { label: 'ธุรการรับเรื่องแล้ว', cls: 'bg-sky-100 text-sky-800' },
  issued:    { label: 'ออกใบแล้ว',     cls: 'bg-emerald-100 text-emerald-800' },
  cancelled: { label: 'ยกเลิก',        cls: 'bg-slate-100 text-slate-500' },
};
/* วันที่ต้องการใบ (needed_by_date — ยืนยันจากผู้ใช้ 2026-10-21) → {text, cls} หรือ null
   คำขอที่ยังค้าง: เลยกำหนด = แดง / วันนี้-พรุ่งนี้ = ส้ม / อื่นๆ = เทา — คำขอที่จบแล้วแสดงวันที่เฉยๆ
   ใช้ใน AppQuoteRequests และ quote-requests.html */
function quoteNeededBy(dateStr, isOpen) {
  if (!dateStr) return null;
  const date = SharedMethods.shortDateThai(dateStr);
  if (!isOpen) return { text: 'ต้องการภายใน ' + date, cls: 'text-slate-500' };
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const days = Math.round((new Date(String(dateStr).substring(0, 10) + 'T00:00:00') - today) / 86400000);
  if (days < 0)  return { text: 'ต้องการภายใน ' + date + ' · เลยกำหนด ' + (-days) + ' วัน', cls: 'text-red-600 font-bold' };
  if (days === 0) return { text: 'ต้องการภายใน ' + date + ' · วันนี้', cls: 'text-amber-700 font-bold' };
  if (days === 1) return { text: 'ต้องการภายใน ' + date + ' · พรุ่งนี้', cls: 'text-amber-700 font-bold' };
  return { text: 'ต้องการภายใน ' + date + ' · อีก ' + days + ' วัน', cls: 'text-slate-600 font-semibold' };
}
/* ── AppDealFiles: แท็บ "ไฟล์" ในหน้าต่างดีล — แนบไฟล์ + ประเภท + หมายเหตุ (Files แบบ Salesforce — ยืนยันจากผู้ใช้ 2026-10-20) ──
   ผูกด้วย pipeline_item_id (ไม่เปลี่ยนตามสถานะ) → เห็นไฟล์ทุกสถานะของดีล / API: api/deal_files.php (sql/add_deal_files.sql)
   แนบ: sale เจ้าของดีล, ธุรการ, admin / ลบ: ผู้แนบ, admin (API ตรวจซ้ำ) / เปิดไฟล์ผ่าน API ที่ต้อง login เท่านั้น
   @count = จำนวนไฟล์ ให้แท็บแสดงตัวเลข */
const AppDealFiles = {
  props: ['pipelineItemId'],
  emits: ['count'],
  data() {
    return {
      loading: false, files: [], canUpload: false, categories: [],
      showForm: false, saving: false, pickedFile: null,
      form: { file_category_id: '', comment: '' },
    };
  },
  watch: {
    pipelineItemId: { immediate: true, handler() { this.showForm = false; this.load(); } },
  },
  methods: {
    formatDateTimeThai,
    formatFileSize: SharedMethods.formatFileSize,
    async load() {
      this.files = [];
      if (!this.pipelineItemId) return;
      this.loading = true;
      const res = await apiCall('GET', 'api/deal_files.php?action=list&pipeline_item_id=' + this.pipelineItemId);
      this.loading = false;
      if (!res.success) return;
      this.files = res.data.files;
      this.canUpload = res.data.can_upload;
      this.$emit('count', this.files.length);
    },
    async openForm() {
      if (!this.categories.length) {
        const res = await apiCall('GET', 'api/deal_files.php?action=categories');
        if (res.success) this.categories = res.data;
      }
      this.form = { file_category_id: '', comment: '' };
      this.pickedFile = null;
      this.showForm = true;
    },
    onPick(e) {
      const f = e.target.files[0] || null;
      e.target.value = '';
      if (f && f.size > 20 * 1024 * 1024) { this.$root.showAlert('ไฟล์ใหญ่เกิน 20 MB', 'error'); return; }
      this.pickedFile = f;
    },
    async save() {
      if (!this.pickedFile) return this.$root.showAlert('กรุณาเลือกไฟล์', 'error');
      if (!this.form.file_category_id) return this.$root.showAlert('กรุณาเลือกประเภทไฟล์', 'error');
      const fd = new FormData();
      fd.append('pipeline_item_id', this.pipelineItemId);
      fd.append('file_category_id', this.form.file_category_id);
      fd.append('comment', this.form.comment);
      fd.append('file', this.pickedFile);
      this.saving = true;
      const res = await apiUpload('api/deal_files.php?action=upload', fd);
      this.saving = false;
      if (!res.success) return this.$root.showAlert(res.message || 'แนบไฟล์ไม่สำเร็จ', 'error');
      this.showForm = false;
      await this.load();
    },
    async remove(f) {
      if (!await this.$root.showConfirm('ลบไฟล์นี้?', f.original_name + ' — ย้ายไปไฟล์ที่ลบแล้ว (หัวหน้า/ผู้ดูแลระบบกู้คืนได้)', 'ลบไฟล์')) return;
      const res = await apiCall('POST', 'api/deal_files.php?action=delete', { id: f.id });
      if (!res.success) return this.$root.showAlert(res.message || 'ลบไม่สำเร็จ', 'error');
      await this.load();
    },
    fileUrl(f, inline) { return 'api/deal_files.php?action=download&id=' + f.id + (inline ? '&inline=1' : ''); },
    canPreview(f) { return ['application/pdf', 'image/jpeg', 'image/png'].includes(f.mime_type); },
    isImage(f) { return ['image/jpeg', 'image/png'].includes(f.mime_type); },
    kindOf(f) { return dealFileKind(f.mime_type); },
    quoteStatusText(q) { return q.status === 'issued' ? ' · ออกใบแล้ว' : (q.status === 'cancelled' ? ' · ยกเลิก' : ''); },
  },
  template: `
<section v-if="pipelineItemId" class="mb-4 rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
  <div class="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200">
    <h3 class="text-base font-bold text-slate-800 flex items-center gap-2">
      <svg class="w-5 h-5 text-teal-700" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21.44 11.05l-9.19 9.19a6 6 0 01-8.49-8.49l9.19-9.19a4 4 0 015.66 5.66l-9.2 9.19a2 2 0 01-2.83-2.83l8.49-8.48"/></svg>
      ไฟล์แนบของดีลนี้
    </h3>
    <button v-if="canUpload && !showForm" type="button" @click="openForm"
      class="px-4 py-2 rounded-xl text-sm font-bold text-white bg-teal-700 hover:bg-teal-800 border-0 cursor-pointer min-h-[40px]">+ แนบไฟล์</button>
  </div>

  <!-- ฟอร์มแนบไฟล์ (เปิดในกล่องเดียวกัน ไม่ซ้อนหน้าต่าง) -->
  <div v-if="showForm" class="rounded-xl border-2 border-teal-200 bg-teal-50/40 p-4 space-y-4">
    <div>
      <label class="block text-sm font-semibold text-slate-700 mb-1.5">เลือกไฟล์ <span class="text-red-500">*</span></label>
      <label class="flex items-center gap-3 px-4 py-3 rounded-xl border-2 border-dashed border-slate-300 bg-white hover:border-teal-500 cursor-pointer">
        <input type="file" class="hidden" accept=".pdf,.jpg,.jpeg,.png,.xls,.xlsx,.doc,.docx" @change="onPick">
        <span class="px-3 py-1.5 rounded-lg bg-teal-700 text-white text-sm font-semibold whitespace-nowrap">เลือกไฟล์</span>
        <span class="text-sm truncate" :class="pickedFile ? 'text-slate-800 font-semibold' : 'text-slate-400'">{{ pickedFile ? pickedFile.name + ' (' + formatFileSize(pickedFile.size) + ')' : 'PDF, รูป (JPG/PNG), Excel, Word — ไม่เกิน 20 MB' }}</span>
      </label>
    </div>
    <div>
      <label class="block text-sm font-semibold text-slate-700 mb-1.5">ประเภทไฟล์ <span class="text-red-500">*</span></label>
      <div class="flex flex-wrap gap-2">
        <button v-for="c in categories" :key="c.file_category_id" type="button" @click="form.file_category_id = c.file_category_id" :title="c.file_category_description || ''"
          class="px-3 py-2 rounded-xl border-2 text-sm font-semibold cursor-pointer"
          :class="form.file_category_id === c.file_category_id ? 'border-teal-600 bg-teal-50 text-teal-800' : 'border-slate-200 bg-white text-slate-600 hover:border-slate-400'">{{ c.file_category_name }}</button>
      </div>
    </div>
    <div>
      <label class="block text-sm font-semibold text-slate-700 mb-1.5">หมายเหตุ <span class="font-normal text-slate-400">(ไม่บังคับ)</span></label>
      <textarea v-model="form.comment" rows="2" placeholder="เช่น สเปกฉบับแก้ไขล่าสุดจากลูกค้า ใช้ฉบับนี้ทำราคา"
        class="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-base sm:text-sm outline-none focus:border-teal-500 focus:ring-2 focus:ring-teal-100 bg-white resize-y"></textarea>
    </div>
    <div class="flex justify-end gap-2">
      <button type="button" @click="showForm = false" class="px-4 py-2 rounded-xl text-sm font-semibold bg-white ring-1 ring-slate-200 text-slate-600 hover:bg-slate-50 border-0 cursor-pointer">ยกเลิก</button>
      <button type="button" @click="save" :disabled="saving" class="px-5 py-2 rounded-xl text-sm font-bold text-white bg-teal-700 hover:bg-teal-800 border-0 cursor-pointer disabled:opacity-50">{{ saving ? 'กำลังอัปโหลด…' : 'บันทึกไฟล์' }}</button>
    </div>
  </div>

  <div v-if="loading" class="text-sm text-slate-400">กำลังโหลด…</div>
  <div v-else-if="!files.length && !showForm" class="text-sm text-slate-400">ยังไม่มีไฟล์แนบ</div>
  <div v-for="f in files" :key="f.id" class="flex gap-3 items-start py-3 border-t border-slate-100 first:border-t-0">
    <!-- รูป = รูปย่อ (กดเปิดรูปเต็ม) / ไฟล์อื่น = ไอคอนเอกสารสีตามชนิด + ป้าย PDF/Excel/Word (ผู้ใช้ขอ 2026-10-20) -->
    <a v-if="isImage(f)" :href="fileUrl(f, true)" target="_blank" rel="noopener" class="shrink-0 block w-14 h-14 rounded-lg overflow-hidden ring-1 ring-slate-200 bg-slate-50">
      <img :src="fileUrl(f, true)" :alt="f.original_name" loading="lazy" class="w-full h-full object-cover">
    </a>
    <a v-else :href="fileUrl(f, canPreview(f))" target="_blank" rel="noopener" class="shrink-0 w-14 h-14 rounded-lg flex flex-col items-center justify-center no-underline" :class="kindOf(f).cls">
      <svg class="w-6 h-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="9" y1="13" x2="15" y2="13"/><line x1="9" y1="17" x2="13" y2="17"/></svg>
      <span class="text-[10px] font-bold mt-0.5">{{ kindOf(f).label }}</span>
    </a>
    <div class="min-w-0 flex-1">
      <!-- ประเภทไฟล์ขึ้นบรรทัดแรก ตัวใหญ่มีกรอบ ให้เห็นก่อนชื่อไฟล์ (ผู้ใช้ขอให้ชัดขึ้น 2026-10-20) -->
      <span class="inline-flex items-center gap-1 px-2.5 py-0.5 mb-1 rounded-lg ring-1 ring-teal-300 bg-teal-50 text-teal-800 text-sm font-bold" title="ประเภทไฟล์">
        <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20.59 13.41l-7.17 7.17a2 2 0 01-2.83 0L2 12V2h10l8.59 8.59a2 2 0 010 2.82z"/><line x1="7" y1="7" x2="7.01" y2="7"/></svg>
        {{ f.file_category_name }}
      </span>
      <!-- คำขอใบเสนอราคาที่ใช้ไฟล์นี้ (ป้าย QR — 2026-11-24) -->
      <span v-for="q in (f.quote_requests || [])" :key="q.quote_request_code" :title="'ส่งให้ธุรการกับคำขอ ' + q.quote_request_code"
        class="inline-flex items-center gap-1 px-2 py-0.5 mb-1 ml-1 rounded-lg bg-purple-50 text-purple-700 text-xs font-bold">
        <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 13a5 5 0 007.54.54l3-3a5 5 0 00-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 00-7.54-.54l-3 3a5 5 0 007.07 7.07l1.71-1.71"/></svg>
        <span class="font-mono">{{ q.quote_request_code }}</span>{{ quoteStatusText(q) }}
      </span>
      <div><a :href="fileUrl(f, canPreview(f))" target="_blank" rel="noopener" class="text-sm font-semibold text-teal-700 hover:underline break-all">{{ f.original_name }}</a></div>
      <div class="text-xs text-slate-500 mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1">
        <!-- เอาป้ายชนิดไฟล์ + ขนาดออก (ผู้ใช้ขอ 2026-10-20) — ชนิดดูจากไอคอน/รูปย่อด้านซ้าย -->
        <span>{{ f.created_by_name || '-' }}</span>
        <span>· {{ formatDateTimeThai(f.created_at) }}</span>
      </div>
      <div v-if="f.comment" class="text-sm text-slate-700 mt-1 whitespace-pre-line">{{ f.comment }}</div>
      <div v-if="f.locked_by_quote && !f.can_delete" class="text-xs text-slate-500 mt-1">ใช้ออกใบเสนอราคาแล้ว — ลบได้เฉพาะหัวหน้าหรือผู้ดูแลระบบ</div>
    </div>
    <div class="shrink-0 flex flex-col sm:flex-row gap-1.5 text-xs">
      <a :href="fileUrl(f, false)" class="px-2.5 py-1.5 rounded-lg ring-1 ring-slate-200 text-slate-600 hover:bg-slate-50 no-underline text-center">ดาวน์โหลด</a>
      <button v-if="f.can_delete" type="button" @click="remove(f)" class="px-2.5 py-1.5 rounded-lg ring-1 ring-red-200 text-red-600 hover:bg-red-50 bg-white border-0 cursor-pointer">ลบ</button>
    </div>
  </div>
</section>`,
};

/* ── เหตุผลยกเลิกคำขอใบเสนอราคา (Picklist + "อื่นๆ" แบบ Salesforce / ServiceNow — ยืนยันจากผู้ใช้ 2026-10-21) ──
   เลือกจากรายการ คลิกเดียว / "อื่นๆ" เท่านั้นที่ต้องพิมพ์ — v-model = ข้อความที่บันทึกลง quote_requests.cancel_reason ('' = ยังเลือกไม่ครบ)
   รายการเดียวกับหน้าต่างยกเลิกในระบบใบเสนอราคา (quotation.html — QUOTE_CANCEL_REASONS) แก้ที่ไหนต้องแก้อีกที่ด้วย */
const QUOTE_CANCEL_REASONS = [
  'Sale ขอยกเลิก',
  'Sale แจ้งว่าลูกค้าไม่เอาแล้ว',
  'ลูกค้าเลื่อน / ยังไม่ต้องการใบตอนนี้',
  'ขอซ้ำ — มีคำขออื่นของงานนี้อยู่แล้ว',
  'ข้อมูลไม่ครบ — ให้ Sale ขอใหม่',
  'ขอผิดงาน / ผิดแบบ (ใบใหม่ ↔ แก้ไขใบเดิม)',
];
const AppQuoteCancelReason = {
  props: { modelValue: { type: String, default: '' } },
  emits: ['update:modelValue'],
  data() { return { reasons: QUOTE_CANCEL_REASONS, choice: '', other: '' }; },
  methods: {
    pick(c) { this.choice = c; this.emitValue(); },
    emitValue() {
      const v = this.choice === 'other' ? (this.other.trim() ? 'อื่นๆ: ' + this.other.trim() : '') : this.choice;
      this.$emit('update:modelValue', v);
    },
  },
  template: `
<div class="w-full">
  <div class="text-sm font-semibold text-slate-700 mb-1.5">เหตุผลที่ยกเลิก <span class="text-red-500">*</span></div>
  <div class="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
    <button v-for="r in reasons" :key="r" type="button" @click="pick(r)"
      class="text-left px-3 py-2 rounded-xl border-2 text-sm cursor-pointer"
      :class="choice === r ? 'border-red-500 bg-red-50 text-red-800 font-semibold' : 'border-slate-200 bg-white text-slate-700 hover:border-slate-400'">{{ r }}</button>
    <button type="button" @click="pick('other')"
      class="text-left px-3 py-2 rounded-xl border-2 text-sm cursor-pointer"
      :class="choice === 'other' ? 'border-red-500 bg-red-50 text-red-800 font-semibold' : 'border-slate-200 bg-white text-slate-700 hover:border-slate-400'">อื่นๆ (พิมพ์เหตุผล)</button>
  </div>
  <input v-if="choice === 'other'" v-model="other" @input="emitValue" placeholder="พิมพ์เหตุผลที่ยกเลิก"
    class="mt-2 w-full border border-slate-300 rounded-xl px-3 py-2 text-base sm:text-sm bg-white outline-none focus:border-red-400">
</div>`,
};

/* ── ไฟล์ที่ส่งให้ธุรการกับคำขอใบเสนอราคา (แบบ Salesforce Files — ยืนยันจากผู้ใช้ 2026-11-24) ──
   ไฟล์จริงอยู่ที่ไฟล์ของดีล (แท็บ "ไฟล์") คำขอแค่ผูกไฟล์ (quote_request_files) — คำขอละไม่เกิน 5 ไฟล์ ไฟล์ละไม่เกิน 20 MB
   เปิดไฟล์ผ่าน api/deal_files.php?action=download ต้อง login ตามปกติ */
const DEAL_FILE_MAX_MB = 20;
const DEAL_FILE_ACCEPT = '.pdf,.jpg,.jpeg,.png,.xls,.xlsx,.doc,.docx';
// ชนิดไฟล์ → ป้าย + สี (ชุดเดียวกับแท็บไฟล์ของดีล AppDealFiles และหน้าจัดการไฟล์)
function dealFileKind(mime) {
  mime = mime || '';
  if (mime === 'application/pdf') return { label: 'PDF', cls: 'bg-red-50 text-red-700' };
  if (mime.startsWith('image/')) return { label: 'รูป', cls: 'bg-sky-50 text-sky-700' };
  if (/sheet|excel/.test(mime)) return { label: 'Excel', cls: 'bg-emerald-50 text-emerald-700' };
  if (/word/.test(mime)) return { label: 'Word', cls: 'bg-blue-50 text-blue-700' };
  return { label: 'ไฟล์', cls: 'bg-slate-100 text-slate-600' };
}

/* AppQuoteFilePicker: เลือกไฟล์ส่งให้ธุรการ — ① ติ๊กไฟล์ที่มีในดีล ② อัปโหลดไฟล์ใหม่ (เลือกประเภทได้ ค่าตั้งต้น "ข้อมูลขอใบเสนอราคา")
   ใช้: <app-quote-file-picker :selection="obj" :files="..." :categories="..." :default-category="..." :max="5" :existing="0">
   selection = { file_ids: [], newFiles: [{file, category}] } ของหน้าที่ใช้ (component แก้ค่าข้างในให้) / existing = จำนวนที่ผูกไว้แล้ว (แนบเพิ่ม) */
const AppQuoteFilePicker = {
  props: {
    selection: { type: Object, required: true },
    files: { type: Array, default: () => [] },
    categories: { type: Array, default: () => [] },
    defaultCategory: { type: String, default: 'quote_ref' },
    max: { type: Number, default: 5 },
    existing: { type: Number, default: 0 },
  },
  data() { return { accept: DEAL_FILE_ACCEPT }; },
  computed: {
    total() { return this.selection.file_ids.length + this.selection.newFiles.length; },
    left() { return this.max - this.existing - this.total; },
  },
  methods: {
    formatDateTimeThai,
    formatFileSize: SharedMethods.formatFileSize,
    kind(mime) { return dealFileKind(mime); },
    isPicked(id) { return this.selection.file_ids.includes(id); },
    toggle(id) {
      const i = this.selection.file_ids.indexOf(id);
      if (i >= 0) { this.selection.file_ids.splice(i, 1); return; }
      if (this.left <= 0) return this.$root.showAlert('ส่งไฟล์กับคำขอได้ไม่เกิน ' + this.max + ' ไฟล์', 'error');
      this.selection.file_ids.push(id);
    },
    onPick(e) {
      const picked = Array.from(e.target.files || []);
      e.target.value = '';
      for (const f of picked) {
        if (f.size > DEAL_FILE_MAX_MB * 1024 * 1024) { this.$root.showAlert('ไฟล์ ' + f.name + ' ใหญ่เกิน ' + DEAL_FILE_MAX_MB + ' MB', 'error'); continue; }
        if (this.left <= 0) { this.$root.showAlert('ส่งไฟล์กับคำขอได้ไม่เกิน ' + this.max + ' ไฟล์', 'error'); break; }
        this.selection.newFiles.push({ file: f, category: this.defaultCategory });
      }
    },
    removeNew(i) { this.selection.newFiles.splice(i, 1); },
    newKind(n) {
      const ext = (n.file.name.split('.').pop() || '').toLowerCase();
      return dealFileKind({ pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', xls: 'excel', xlsx: 'excel', doc: 'word', docx: 'word' }[ext] || '');
    },
  },
  template: `
<div class="space-y-3">
  <div class="text-sm font-semibold text-slate-700">ไฟล์ที่ส่งให้ธุรการใช้ทำใบ <span class="font-normal text-slate-400">(ไม่บังคับ · ไม่เกิน {{ max }} ไฟล์ ไฟล์ละไม่เกิน 20 MB)</span></div>
  <div v-if="files.length">
    <div class="text-sm text-slate-600 mb-1.5">① ติ๊กเลือกไฟล์ที่มีในดีลนี้</div>
    <div class="space-y-1.5">
      <button v-for="f in files" :key="f.id" type="button" @click="toggle(f.id)"
        class="w-full flex items-center gap-3 text-left px-3 py-2 rounded-xl border-2 cursor-pointer min-h-[52px]"
        :class="isPicked(f.id) ? 'border-teal-600 bg-teal-50' : 'border-slate-200 bg-white hover:border-slate-400'">
        <span class="shrink-0 w-6 h-6 rounded-md border-2 flex items-center justify-center" :class="isPicked(f.id) ? 'bg-teal-700 border-teal-700 text-white' : 'border-slate-400 bg-white'">
          <svg v-if="isPicked(f.id)" class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>
        </span>
        <span class="shrink-0 w-10 h-10 rounded-lg flex items-center justify-center text-[10px] font-bold" :class="kind(f.mime_type).cls">{{ kind(f.mime_type).label }}</span>
        <span class="min-w-0 flex-1">
          <span class="block text-sm font-semibold text-slate-800 break-all">{{ f.original_name }}</span>
          <span class="block text-xs text-slate-500">{{ f.file_category_name }} · {{ f.created_by_name || '-' }} · {{ formatDateTimeThai(f.created_at) }}<template v-if="f.quote_request_codes && f.quote_request_codes.length"> · เคยใช้กับ {{ f.quote_request_codes.join(', ') }}</template></span>
        </span>
      </button>
    </div>
  </div>
  <div>
    <div class="text-sm text-slate-600 mb-1.5">{{ files.length ? '② ' : '' }}อัปโหลดไฟล์ใหม่ <span class="text-slate-400">— เก็บเข้าแท็บ "ไฟล์" ของดีลนี้ด้วย</span></div>
    <label class="flex items-center gap-3 px-4 py-3 rounded-xl border-2 border-dashed border-slate-300 bg-white hover:border-teal-500 cursor-pointer">
      <input type="file" multiple class="hidden" :accept="accept" @change="onPick">
      <span class="px-4 py-2 rounded-lg bg-teal-700 text-white text-sm font-bold whitespace-nowrap">+ เลือกไฟล์</span>
      <span class="text-sm text-slate-400">Excel, PDF, รูป (JPG/PNG), Word</span>
    </label>
    <div v-for="(n, i) in selection.newFiles" :key="i" class="mt-2 px-3 py-2.5 rounded-xl ring-1 ring-teal-300 bg-white">
      <div class="flex items-center gap-3">
        <span class="shrink-0 w-10 h-10 rounded-lg flex items-center justify-center text-[10px] font-bold" :class="newKind(n).cls">{{ newKind(n).label }}</span>
        <span class="min-w-0 flex-1">
          <span class="block text-sm font-semibold text-slate-800 break-all">{{ n.file.name }}</span>
          <span class="block text-xs text-slate-500">{{ formatFileSize(n.file.size) }} · ไฟล์ใหม่</span>
        </span>
        <button type="button" @click="removeNew(i)" class="shrink-0 px-3 py-2 rounded-lg ring-1 ring-red-200 text-red-600 text-sm bg-white border-0 cursor-pointer min-h-[40px]">เอาออก</button>
      </div>
      <div v-if="categories.length" class="flex flex-wrap items-center gap-1.5 mt-2">
        <span class="text-xs text-slate-500">ประเภทไฟล์:</span>
        <button v-for="c in categories" :key="c.file_category_id" type="button" @click="n.category = c.file_category_id"
          class="px-2.5 py-1 rounded-lg border-2 text-xs font-semibold cursor-pointer"
          :class="n.category === c.file_category_id ? 'border-teal-600 bg-teal-50 text-teal-800' : 'border-slate-200 bg-white text-slate-600 hover:border-slate-400'">{{ c.file_category_name }}</button>
      </div>
    </div>
  </div>
  <div v-if="total" class="text-sm font-semibold text-teal-800">เลือกแล้ว {{ total }} ไฟล์<span v-if="existing"> (ผูกไว้แล้ว {{ existing }} ไฟล์)</span></div>
</div>`,
};

/* AppQuoteRequestFiles: รายการไฟล์ที่ส่งมากับคำขอ — ปุ่มเปิดดู (PDF/รูป) / ดาวน์โหลด / ไฟล์ที่ถูกลบแล้วแสดงชื่อ "ไฟล์ถูกลบแล้ว" (ไม่หายเงียบ)
   ใช้ใน AppQuoteRequests (การ์ดคำขอในดีล) และหน้าต่างรายละเอียดของ quote-requests.html */
const AppQuoteRequestFiles = {
  props: { files: { type: Array, default: () => [] } },
  methods: {
    formatFileSize: SharedMethods.formatFileSize,
    kind(mime) { return dealFileKind(mime); },
  },
  template: `
<div v-if="files.length" class="space-y-1.5">
  <div class="text-sm font-semibold text-slate-700 flex items-center gap-1.5">
    <svg class="w-4 h-4 text-teal-700" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21.44 11.05l-9.19 9.19a6 6 0 01-8.49-8.49l9.19-9.19a4 4 0 015.66 5.66l-9.2 9.19a2 2 0 01-2.83-2.83l8.49-8.48"/></svg>
    ไฟล์ที่ส่งให้ธุรการ ({{ files.length }})
  </div>
  <div v-for="f in files" :key="f.id" class="flex flex-wrap sm:flex-nowrap items-center gap-2.5 px-3 py-2 rounded-xl ring-1 ring-slate-200" :class="f.deleted ? 'bg-slate-50' : 'bg-white'">
    <span class="shrink-0 w-10 h-10 rounded-lg flex items-center justify-center text-[10px] font-bold" :class="f.deleted ? 'bg-slate-100 text-slate-400' : kind(f.mime_type).cls">{{ kind(f.mime_type).label }}</span>
    <span class="min-w-0 flex-1">
      <span class="block text-sm font-semibold break-all" :class="f.deleted ? 'text-slate-400 line-through' : 'text-slate-800'">{{ f.original_name }}</span>
      <span class="block text-xs" :class="f.deleted ? 'text-red-600 font-semibold' : 'text-slate-500'">{{ f.deleted ? 'ไฟล์ถูกลบแล้ว' : f.file_category_name + ' · ' + formatFileSize(f.file_size) }}</span>
    </span>
    <span v-if="!f.deleted" class="flex gap-1.5 w-full sm:w-auto">
      <a v-if="f.view_url" :href="f.view_url" target="_blank" rel="noopener" @click.stop
        class="flex-1 sm:flex-none text-center px-3 py-2 rounded-xl ring-1 ring-teal-300 text-teal-700 text-sm font-semibold bg-white hover:bg-teal-50 no-underline min-h-[40px]">เปิดดู ↗</a>
      <a :href="f.download_url" @click.stop
        class="flex-1 sm:flex-none text-center px-3 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-sm font-bold no-underline min-h-[40px]">ดาวน์โหลด</a>
    </span>
  </div>
</div>`,
};

const AppQuoteRequests = {
  components: { AppQuoteCancelReason, AppQuoteFilePicker, AppQuoteRequestFiles },
  props: ['projectCode'],
  // files-changed = ส่ง/แนบไฟล์แล้ว (ไฟล์ใหม่เข้าไฟล์ของดีล) ให้หน้าที่ใช้โหลดแท็บ "ไฟล์" ใหม่ (2026-11-24)
  emits: ['changed', 'summary', 'files-changed'],
  data() {
    return {
      loading: false, info: null, showForm: false, saving: false,
      form: { issue_by: 'salesadmin', request_type: 'new', ref_quotation_id: '', request_note: '', needed_by_date: '' },
      // ไฟล์ที่ส่งให้ธุรการ (แบบ Salesforce Files — 2026-11-24): ไฟล์ในดีลที่ติ๊ก + ไฟล์ใหม่ [{file, category}]
      formFiles: { file_ids: [], newFiles: [] },
      addCode: '', addFiles: { file_ids: [], newFiles: [] }, addSaving: false,   // แนบไฟล์เพิ่มให้คำขอที่ยังไม่ออกใบ
      cancelCode: '', cancelReason: '',
    };
  },
  watch: {
    projectCode: { immediate: true, handler() { this.showForm = false; this.load(); } },
  },
  methods: {
    formatDateTimeThai,
    formatDateThai,
    formatPrice: SharedMethods.formatPrice,
    statusOf(s) { return QUOTE_REQUEST_STATUS[s] || { label: s, cls: 'bg-slate-100 text-slate-500' }; },
    neededBy(r) { return quoteNeededBy(r.needed_by_date, r.status === 'pending' || r.status === 'accepted'); },
    todayIso() {
      const d = new Date();
      return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    },
    async load() {
      this.info = null;
      this.$emit('summary', null);
      if (!this.projectCode) return;
      this.loading = true;
      const res = await apiCall('GET', 'api/quote_requests.php?action=by_deal&project_code=' + encodeURIComponent(this.projectCode));
      if (res.success) this.info = res.data;
      this.loading = false;
      this.$emit('summary', this.summary());
    },
    // สรุปสำหรับหัวหน้าต่าง (กล่องตัวเลข "ใบเสนอราคา" + จำนวนบนแท็บ — 2026-10-14)
    // short = ค่าที่แสดงในกล่อง: คำขอที่ค้าง (สถานะ) → ใบล่าสุดที่ออกแล้ว (เลขที่ใบ) → ยังไม่ได้ขอ / count = จำนวนคำขอทั้งหมด (แสดงบนแท็บ)
    summary() {
      if (!this.info) return null;
      // จำนวนบนแท็บ = จำนวนการ์ด (ทุก Rev ที่ออก + คำขอที่ยังไม่ออกใบ — 2026-10-29)
      const count = this.info.requests.reduce((n, r) => n + Math.max(1, (r.revisions || []).length), 0);
      // มีใบที่ออกแล้ว = มูลค่าดีลรวม Rev ล่าสุดทุกใบ (หน้าต่างดีลแสดงหมายเหตุใต้ช่องมูลค่า — 2026-10-30)
      const hasIssued = this.info.requests.some(r => r.status === 'issued');
      const open = this.info.requests.find(r => r.status === 'pending' || r.status === 'accepted');
      if (open) return { short: this.statusOf(open.status).label, sub: open.quote_request_code, cls: this.statusOf(open.status).cls, count, hasIssued };
      const confirmed = this.info.requests.find(r => r.confirmed_at);
      if (confirmed) return { short: 'ลูกค้ายืนยันแล้ว', sub: confirmed.quotation_id, cls: 'bg-emerald-100 text-emerald-800', count, hasIssued };
      const issued = this.info.requests.find(r => r.status === 'issued');
      if (issued) return { short: issued.quotation_id, sub: 'ออกใบแล้ว', cls: this.statusOf('issued').cls, count, hasIssued };
      return { short: count ? 'ยังไม่มีใบ' : 'ยังไม่ได้ขอ', sub: '', cls: 'bg-slate-50 text-slate-600', count };
    },
    openForm() {
      this.form = { issue_by: 'salesadmin', request_type: 'new', ref_quotation_id: this.info?.quotations?.[0] || '', request_note: '', needed_by_date: '' };
      this.formFiles = { file_ids: [], newFiles: [] };
      this.addCode = '';
      this.showForm = true;
      this.refreshDealFiles();
    },
    // รายการไฟล์ของดีลล่าสุด (อาจเพิ่งแนบในแท็บ "ไฟล์") — แทนเฉพาะส่วนไฟล์ ไม่โหลดการ์ดคำขอใหม่
    async refreshDealFiles() {
      if (!this.projectCode) return;
      const res = await apiCall('GET', 'api/quote_requests.php?action=by_deal&project_code=' + encodeURIComponent(this.projectCode));
      if (res.success && this.info) {
        this.info.deal_files = res.data.deal_files;
        this.info.file_categories = res.data.file_categories;
      }
    },
    fileCount(sel) { return sel.file_ids.length + sel.newFiles.length; },
    // ไฟล์ที่เลือก → FormData: file_ids[] (ไฟล์ในดีล) + files[] / new_file_categories[] (ไฟล์ใหม่ ลำดับเดียวกัน)
    appendFiles(fd, sel) {
      sel.file_ids.forEach(id => fd.append('file_ids[]', id));
      sel.newFiles.forEach(n => { fd.append('files[]', n.file); fd.append('new_file_categories[]', n.category); });
    },
    // ไฟล์ในดีลที่ยังไม่ได้ผูกกับคำขอนี้ (แนบเพิ่ม)
    addableDealFiles(r) {
      const linked = new Set((r.files || []).map(f => f.id));
      return (this.info?.deal_files || []).filter(f => !linked.has(f.id));
    },
    startAddFiles(r) {
      this.addCode = r.quote_request_code;
      this.addFiles = { file_ids: [], newFiles: [] };
      this.refreshDealFiles();
    },
    async saveAddFiles(r) {
      if (!this.fileCount(this.addFiles)) return this.$root.showAlert('กรุณาเลือกไฟล์', 'error');
      const fd = new FormData();
      fd.append('quote_request_code', r.quote_request_code);
      this.appendFiles(fd, this.addFiles);
      this.addSaving = true;
      const res = await apiUpload('api/quote_requests.php?action=add_files', fd);
      this.addSaving = false;
      if (!res.success) return this.$root.showAlert(res.message || 'แนบไฟล์ไม่สำเร็จ', 'error');
      this.addCode = '';
      await this.load();
      this.$emit('files-changed');
      this.$root.showAlert(res.message);
    },
    async submit() {
      if (this.form.request_type === 'revision' && !this.form.ref_quotation_id) return this.$root.showAlert('กรุณาเลือกใบเสนอราคาเดิมที่ต้องการแก้ไข', 'error');
      // วันที่ต้องการใบ: ไม่บังคับ (ยืนยันจากผู้ใช้ 2026-10-21) — ใส่แล้วต้องไม่ใช่วันที่ผ่านมาแล้ว / Sale ออกเองไม่ส่งไป
      if (this.form.issue_by === 'salesadmin' && this.form.needed_by_date && this.form.needed_by_date < this.todayIso()) {
        return this.$root.showAlert('วันที่ต้องการใบต้องไม่ใช่วันที่ผ่านมาแล้ว', 'error');
      }
      // รายละเอียดไม่บังคับแล้ว ทั้งให้ธุรการออกและออกเอง (ยืนยันจากผู้ใช้ 2026-10-20)
      this.saving = true;
      const body = { project_code: this.projectCode, ...this.form };
      if (body.issue_by !== 'salesadmin') body.needed_by_date = '';
      // มีไฟล์ = ส่งแบบ multipart (คำขอ + ไฟล์ บันทึกพร้อมกันครั้งเดียว) / ไม่มีไฟล์ = JSON แบบเดิม
      const hasFiles = this.fileCount(this.formFiles) > 0;
      let res;
      if (hasFiles) {
        const fd = new FormData();
        Object.entries(body).forEach(([k, v]) => fd.append(k, v ?? ''));
        this.appendFiles(fd, this.formFiles);
        res = await apiUpload('api/quote_requests.php?action=create', fd);
      } else {
        res = await apiCall('POST', 'api/quote_requests.php?action=create', body);
      }
      this.saving = false;
      if (!res.success) return this.$root.showAlert(res.message || 'ส่งคำขอไม่สำเร็จ', 'error');
      this.showForm = false;
      await this.load();
      this.$emit('changed');
      if (hasFiles) this.$emit('files-changed');
      this.$root.showAlert(res.message);
    },
    startCancel(r) { this.cancelCode = r.quote_request_code; this.cancelReason = ''; },
    async confirmCancel() {
      if (!this.cancelReason.trim()) return this.$root.showAlert('กรุณาเลือกเหตุผลที่ยกเลิก (เลือก "อื่นๆ" ต้องพิมพ์เหตุผล)', 'error');
      const res = await apiCall('POST', 'api/quote_requests.php?action=cancel', { quote_request_code: this.cancelCode, cancel_reason: this.cancelReason });
      if (!res.success) return this.$root.showAlert(res.message || 'ยกเลิกไม่สำเร็จ', 'error');
      this.cancelCode = '';
      await this.load();
      this.$emit('changed');
      this.$root.showAlert(res.message);
    },
  },
  template: `
<section v-if="projectCode" class="mb-4 rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
  <div class="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200">
    <h3 class="text-base font-bold text-slate-800 flex items-center gap-2">
      <svg class="w-5 h-5 text-teal-700" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="9" y1="13" x2="15" y2="13"/><line x1="9" y1="17" x2="13" y2="17"/></svg>
      ใบเสนอราคา
    </h3>
    <!-- ลิงก์คู่มือตรงจุดใช้งาน — เปิดแท็บใหม่ หน้าต่างดีลไม่หาย (2026-10-16) -->
    <a href="manual-quote-request.html" target="_blank" rel="noopener" class="text-sm text-slate-500 hover:text-teal-700 no-underline mr-auto">ⓘ วิธีขอใบเสนอราคา</a>
    <button v-if="info?.can_request && !info.block_reason && !showForm" type="button" @click="openForm"
      class="px-4 py-2 rounded-xl text-sm font-bold text-white bg-teal-700 hover:bg-teal-800 border-0 cursor-pointer min-h-[40px]">+ ขอใบเสนอราคา</button>
  </div>
  <div v-if="loading" class="text-sm text-slate-400">กำลังโหลด…</div>
  <template v-else-if="info">
    <div v-if="info.can_request && info.block_reason && !showForm" class="text-sm text-slate-500">{{ info.block_reason }}</div>

    <!-- ฟอร์มขอใบเสนอราคา (เปิดในกล่องเดียวกัน ไม่ซ้อนหน้าต่าง) -->
    <div v-if="showForm" class="rounded-xl border-2 border-teal-200 bg-teal-50/40 p-4 space-y-3">
      <div>
        <div class="text-sm font-semibold text-slate-700 mb-1.5">เลือกผู้ที่ต้องการให้เปิดใบเสนอราคา</div>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <button type="button" @click="form.issue_by='salesadmin'" class="text-left px-3 py-2.5 rounded-xl border-2 text-sm font-semibold cursor-pointer"
            :class="form.issue_by==='salesadmin' ? 'border-teal-600 bg-teal-50 text-teal-800' : 'border-slate-200 bg-white text-slate-700'">ธุรการขาย<div class="text-xs font-normal text-slate-500">ระบบแจ้งธุรการให้ทันที</div></button>
          <button type="button" @click="form.issue_by='sale'" class="text-left px-3 py-2.5 rounded-xl border-2 text-sm font-semibold cursor-pointer"
            :class="form.issue_by==='sale' ? 'border-teal-600 bg-teal-50 text-teal-800' : 'border-slate-200 bg-white text-slate-700'">Sale ออกใบเอง<div class="text-xs font-normal text-slate-500">ไม่แจ้งธุรการ</div></button>
        </div>
      </div>
      <div v-if="info.quotations.length">
        <div class="text-sm font-semibold text-slate-700 mb-1.5">ขอใบแบบไหน</div>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <button type="button" @click="form.request_type='new'" class="px-3 py-2.5 rounded-xl border-2 text-sm font-semibold cursor-pointer"
            :class="form.request_type==='new' ? 'border-teal-600 bg-teal-50 text-teal-800' : 'border-slate-200 bg-white text-slate-700'">ใบใหม่</button>
          <button type="button" @click="form.request_type='revision'" class="px-3 py-2.5 rounded-xl border-2 text-sm font-semibold cursor-pointer"
            :class="form.request_type==='revision' ? 'border-teal-600 bg-teal-50 text-teal-800' : 'border-slate-200 bg-white text-slate-700'">แก้ไขใบเดิม (Revision)</button>
        </div>
        <select v-if="form.request_type==='revision'" v-model="form.ref_quotation_id" class="mt-2 w-full sm:max-w-xs border border-slate-300 rounded-xl px-3.5 py-2.5 text-base sm:text-sm bg-white">
          <option v-for="q in info.quotations" :key="q" :value="q">{{ q }}</option>
        </select>
      </div>
      <div v-if="form.issue_by==='salesadmin'">
        <label class="block text-sm font-semibold text-slate-700 mb-1">วันที่ต้องการ</label>
        <input type="date" v-model="form.needed_by_date" :min="todayIso()"
          class="w-full sm:max-w-xs border border-slate-300 rounded-xl px-3.5 py-2.5 text-base sm:text-sm outline-none focus:border-teal-500 focus:ring-2 focus:ring-teal-100 bg-white">
        <div v-if="form.needed_by_date" class="text-sm text-slate-600 mt-1">{{ formatDateThai(form.needed_by_date) }}</div>
      </div>
      <div>
        <label class="block text-sm font-semibold text-slate-700 mb-1">รายละเอียด</label>
        <textarea v-model="form.request_note" rows="3" placeholder="เช่น เก้าอี้รุ่น … 50 ตัว, ส่วนลด, เงื่อนไขการชำระเงิน"
          class="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-base sm:text-sm outline-none focus:border-teal-500 focus:ring-2 focus:ring-teal-100 bg-white resize-y"></textarea>
      </div>
      <!-- ไฟล์ที่ส่งให้ธุรการ (แบบ Salesforce Files — 2026-11-24): ติ๊กไฟล์ในดีล + อัปโหลดใหม่ -->
      <div class="pt-3 border-t border-teal-100">
        <app-quote-file-picker :selection="formFiles" :files="info.deal_files || []" :categories="info.file_categories || []"
          :default-category="info.default_file_category || 'quote_ref'" :max="info.max_files || 5"></app-quote-file-picker>
      </div>
      <div class="flex justify-end gap-2">
        <button type="button" @click="showForm=false" class="px-4 py-2 rounded-xl text-sm font-semibold bg-white ring-1 ring-slate-200 text-slate-600 border-0 cursor-pointer min-h-[40px]">ยกเลิก</button>
        <button type="button" @click="submit" :disabled="saving" class="px-5 py-2 rounded-xl text-sm font-bold text-white bg-teal-700 hover:bg-teal-800 border-0 cursor-pointer min-h-[40px] disabled:opacity-50">{{ saving ? 'กำลังส่ง…' : (fileCount(formFiles) ? 'ส่งคำขอ + ' + fileCount(formFiles) + ' ไฟล์' : 'ส่งคำขอ') }}</button>
      </div>
    </div>

    <div v-if="!info.requests.length && !showForm" class="text-sm text-slate-400">ยังไม่มีคำขอใบเสนอราคา</div>
    <template v-for="r in info.requests" :key="r.quote_request_code">
    <!-- คำขอที่ออกใบแล้ว: 1 Rev = 1 การ์ด ใหม่สุดก่อน (Quote Versions แบบ ข — ยืนยันจากผู้ใช้ 2026-10-29)
         Rev ที่ธุรการออกต่อเองไม่มีคำขอใหม่ ผูกกับคำขอของ Rev ล่าสุด (ป้าย "ธุรการออกต่อ") / Rev ล่าสุดของแต่ละเลข QT = "นับในมูลค่าดีล" (มูลค่าดีล = รวมทุกใบ — 2026-10-30) / Rev เก่า = "ฉบับเก่า — ไม่นับ"
         ข้อมูลคำขอ (รายละเอียด / ขอโดย / รับเรื่อง) อยู่ที่การ์ด Rev แรกของคำขอนั้น -->
    <div v-for="(v, vi) in (r.revisions || [])" :key="r.quote_request_code + '-' + v.quotation_id + '-' + v.quotation_revision"
      class="rounded-xl p-3" :class="v.is_primary && info.value_from_quotes ? 'ring-2 ring-emerald-300' : 'ring-1 ring-slate-200'">
      <div class="flex flex-wrap items-center gap-2">
        <span class="font-mono text-sm font-bold text-slate-700">{{ r.quote_request_code }}</span>
        <span class="px-2 py-0.5 rounded-full text-xs font-bold" :class="statusOf('issued').cls">{{ statusOf('issued').label }}</span>
        <span v-if="v.issue_source === 'continue'" class="px-2 py-0.5 rounded-full text-xs font-bold bg-amber-100 text-amber-800">ธุรการออกต่อ</span>
        <span v-else class="text-xs text-slate-500">{{ r.request_type==='revision' ? 'แก้ไขใบ ' + r.ref_quotation_id : 'ใบใหม่' }} · {{ r.issue_by==='sale' ? 'Sale ออกเอง' : 'ให้ธุรการออก' }}</span>
        <span v-if="info.value_from_quotes && v.is_primary" class="px-2 py-0.5 rounded-full text-xs font-bold bg-emerald-600 text-white">นับในมูลค่าดีล</span>
        <span v-else-if="info.value_from_quotes && v.is_old" class="px-2 py-0.5 rounded-full text-xs font-bold bg-slate-100 text-slate-500">ฉบับเก่า — ไม่นับ</span>
        <a v-if="v.view_url" :href="v.view_url" target="_blank" rel="noopener" title="เปิดดูใบเสนอราคาฉบับนี้ (ต้อง login ระบบใบเสนอราคา)"
          class="ml-auto font-mono text-sm font-bold underline underline-offset-2" :class="v.is_old ? 'text-slate-500 decoration-slate-300 hover:text-slate-700' : 'text-emerald-700 decoration-emerald-300 hover:text-emerald-900'"
          :title="v.is_old ? 'ฉบับเก่า — เปิดดูได้ แต่มีลายน้ำ ห้ามใช้ส่งลูกค้า' : 'เปิดดูใบเสนอราคา (ต้อง login ระบบใบเสนอราคา)'">{{ v.quotation_id }} Rev {{ v.quotation_revision }}<span v-if="v.is_old" class="no-underline"> (ฉบับเก่า)</span> ↗</a>
        <span v-else class="ml-auto font-mono text-sm font-bold text-emerald-700">{{ v.quotation_id }} Rev {{ v.quotation_revision }}</span>
      </div>
      <div v-if="v.quote_amount !== null && v.quote_amount !== undefined" class="text-sm text-emerald-800 mt-1 font-semibold">
        ยอดใบ {{ formatPrice(v.quote_amount) }} <span class="font-normal text-slate-500">(ก่อน VAT)</span>
        <span v-if="v.quote_net_amount !== null" class="font-normal text-slate-500"> · รวม VAT {{ formatPrice(v.quote_net_amount) }}</span>
      </div>
      <div v-if="vi === r.revisions.length - 1 && r.request_note" class="text-sm text-slate-700 mt-1.5 whitespace-pre-line">{{ r.request_note }}</div>
      <app-quote-request-files v-if="vi === r.revisions.length - 1" :files="r.files || []" class="mt-2"></app-quote-request-files>
      <div class="text-xs text-slate-500 mt-1.5 space-y-0.5">
        <template v-if="vi === r.revisions.length - 1">
          <div>ขอโดย {{ r.requested_by_name }} · {{ formatDateTimeThai(r.requested_at) }}</div>
          <div v-if="r.accepted_at">รับเรื่องโดย {{ r.accepted_by_name || '-' }} · {{ formatDateTimeThai(r.accepted_at) }}</div>
        </template>
        <div v-if="v.issued_at">ออกใบโดย {{ v.issued_by_name || '-' }} · {{ formatDateTimeThai(v.issued_at) }}</div>
        <div v-if="v.is_latest_of_request && r.confirmed_at" class="text-emerald-700 font-semibold">ลูกค้ายืนยันสั่งซื้อ · {{ formatDateTimeThai(r.confirmed_at) }}<span v-if="r.confirmed_so_code"> · SO {{ r.confirmed_so_code }}</span></div>
      </div>
    </div>
    <!-- คำขอที่ยังไม่ออกใบ / ยกเลิก (ไม่มี Rev) = การ์ดคำขอแบบเดิม -->
    <div v-if="!(r.revisions || []).length" class="rounded-xl ring-1 ring-slate-200 p-3">
      <div class="flex flex-wrap items-center gap-2">
        <span class="font-mono text-sm font-bold text-slate-700">{{ r.quote_request_code }}</span>
        <span class="px-2 py-0.5 rounded-full text-xs font-bold" :class="statusOf(r.status).cls">{{ statusOf(r.status).label }}</span>
        <span class="text-xs text-slate-500">{{ r.request_type==='revision' ? 'แก้ไขใบ ' + r.ref_quotation_id : 'ใบใหม่' }} · {{ r.issue_by==='sale' ? 'Sale ออกเอง' : 'ให้ธุรการออก' }}</span>
        <!-- เลข QT ฉบับล่าสุด = ลิงก์เปิดหน้าพิมพ์ระบบใบเสนอราคา (quote_view_url — 2026-10-14) / Rev เก่าเป็นตัวหนังสือ (หน้าพิมพ์แสดงได้แค่ฉบับปัจจุบัน) -->
        <a v-if="r.quotation_id && r.quote_view_url" :href="r.quote_view_url" target="_blank" rel="noopener" title="เปิดดูใบเสนอราคา (ต้อง login ระบบใบเสนอราคา)"
          class="ml-auto font-mono text-sm font-bold text-emerald-700 underline decoration-emerald-300 underline-offset-2 hover:text-emerald-900">{{ r.quotation_id }}<span v-if="r.quotation_revision !== null"> Rev {{ r.quotation_revision }}</span> ↗</a>
        <span v-else-if="r.quotation_id" class="ml-auto font-mono text-sm font-bold text-emerald-700">{{ r.quotation_id }}<span v-if="r.quotation_revision !== null"> Rev {{ r.quotation_revision }}</span></span>
      </div>
      <!-- ยอดของใบที่ออก (2026-10-14) — งานประมูลมูลค่าดีลไม่เปลี่ยนตามใบ ให้เทียบเองได้ -->
      <div v-if="r.quote_amount !== null && r.quote_amount !== undefined" class="text-sm text-emerald-800 mt-1 font-semibold">
        ยอดใบ {{ formatPrice(r.quote_amount) }} <span class="font-normal text-slate-500">(ก่อน VAT)</span>
        <span v-if="r.quote_net_amount !== null" class="font-normal text-slate-500"> · รวม VAT {{ formatPrice(r.quote_net_amount) }}</span>
      </div>
      <div v-if="neededBy(r)" class="text-sm mt-1" :class="neededBy(r).cls">{{ neededBy(r).text }}</div>
      <div v-if="r.request_note" class="text-sm text-slate-700 mt-1.5 whitespace-pre-line">{{ r.request_note }}</div>
      <app-quote-request-files :files="r.files || []" class="mt-2"></app-quote-request-files>
      <!-- แนบไฟล์เพิ่ม — ได้จนกว่าธุรการจะออกใบ (2026-11-24) -->
      <template v-if="r.can_add_files">
        <button v-if="addCode !== r.quote_request_code" type="button" @click="startAddFiles(r)"
          class="mt-2 text-sm font-semibold text-teal-700 underline bg-transparent border-0 p-0 cursor-pointer">+ แนบไฟล์เพิ่ม</button>
        <div v-else class="mt-2 rounded-xl border-2 border-teal-200 bg-teal-50/40 p-3 space-y-3">
          <app-quote-file-picker :selection="addFiles" :files="addableDealFiles(r)" :categories="info.file_categories || []"
            :default-category="info.default_file_category || 'quote_ref'" :max="info.max_files || 5" :existing="(r.files || []).length"></app-quote-file-picker>
          <div class="flex justify-end gap-2">
            <button type="button" @click="addCode = ''" class="px-4 py-2 rounded-xl text-sm font-semibold bg-white ring-1 ring-slate-200 text-slate-600 border-0 cursor-pointer min-h-[40px]">ยกเลิก</button>
            <button type="button" @click="saveAddFiles(r)" :disabled="addSaving" class="px-5 py-2 rounded-xl text-sm font-bold text-white bg-teal-700 hover:bg-teal-800 border-0 cursor-pointer min-h-[40px] disabled:opacity-50">{{ addSaving ? 'กำลังอัปโหลด…' : 'แนบไฟล์' + (fileCount(addFiles) ? ' ' + fileCount(addFiles) + ' ไฟล์' : '') }}</button>
          </div>
        </div>
      </template>
      <div class="text-xs text-slate-500 mt-1.5 space-y-0.5">
        <div>ขอโดย {{ r.requested_by_name }} · {{ formatDateTimeThai(r.requested_at) }}</div>
        <div v-if="r.accepted_at">รับเรื่องโดย {{ r.accepted_by_name || '-' }} · {{ formatDateTimeThai(r.accepted_at) }}</div>
        <div v-if="r.issued_at">ออกใบโดย {{ r.issued_by_name || '-' }} · {{ formatDateTimeThai(r.issued_at) }}</div>
        <div v-if="r.confirmed_at" class="text-emerald-700 font-semibold">ลูกค้ายืนยันสั่งซื้อ · {{ formatDateTimeThai(r.confirmed_at) }}<span v-if="r.confirmed_so_code"> · SO {{ r.confirmed_so_code }}</span></div>
        <div v-if="r.cancelled_at" class="text-slate-500">ยกเลิก{{ r.cancelled_by_name ? 'โดย ' + r.cancelled_by_name : '' }} · {{ formatDateTimeThai(r.cancelled_at) }} — {{ r.cancel_reason }}</div>
      </div>
      <template v-if="r.can_cancel">
        <button v-if="cancelCode !== r.quote_request_code" type="button" @click="startCancel(r)"
          class="mt-2 text-sm font-semibold text-red-600 underline bg-transparent border-0 p-0 cursor-pointer">ยกเลิกคำขอนี้</button>
        <div v-else class="mt-2 rounded-xl border border-red-200 bg-red-50/40 p-3 space-y-3">
          <app-quote-cancel-reason v-model="cancelReason"></app-quote-cancel-reason>
          <div class="flex justify-end gap-2">
            <button type="button" @click="cancelCode=''" class="px-3 py-2 rounded-xl text-sm font-semibold bg-white ring-1 ring-slate-200 text-slate-600 border-0 cursor-pointer">ไม่ยกเลิก</button>
            <button type="button" @click="confirmCancel" class="px-3 py-2 rounded-xl text-sm font-bold text-white bg-red-600 hover:bg-red-700 border-0 cursor-pointer">ยืนยันยกเลิก</button>
          </div>
        </div>
      </template>
    </div>
    </template>
  </template>
</section>
  `,
};

/* ── AppRecordTabs: แถบแท็บแบบแฟ้มเอกสาร (Folder tabs) ในหน้าต่างรายละเอียดงาน (Record Page — ยืนยันจากผู้ใช้ 2026-10-14) ──
   เดิมเป็นตัวหนังสือขีดเส้นใต้ ผู้ใช้ไม่รู้ว่าเป็นแท็บ → หูแฟ้มมีกรอบ + ไอคอน แท็บที่เลือกพื้นขาวต่อกับเนื้อหา + เส้นเขียวด้านบน
   ใช้: <app-record-tabs v-model="tab" :tabs="[{ key, label, count }]"></app-record-tabs> — count > 0 แสดงตัวเลขสีส้ม
   ไอคอนตาม key: overview / deal / quote / announcement / history — ใช้ใน bid-pipeline.html, my-assignments.html, sales-pipeline.html */
const RECORD_TAB_ICONS = {
  overview:     '<rect x="3" y="3" width="7" height="9" rx="1"/><rect x="14" y="3" width="7" height="5" rx="1"/><rect x="14" y="12" width="7" height="9" rx="1"/><rect x="3" y="16" width="7" height="5" rx="1"/>',
  deal:         '<rect x="3" y="3" width="7" height="9" rx="1"/><rect x="14" y="3" width="7" height="5" rx="1"/><rect x="14" y="12" width="7" height="9" rx="1"/><rect x="3" y="16" width="7" height="5" rx="1"/>',
  quote:        '<path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="9" y1="13" x2="15" y2="13"/><line x1="9" y1="17" x2="13" y2="17"/>',
  announcement: '<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 010 7.07"/>',
  history:      '<circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15 14"/>',
  files:        '<path d="M21.44 11.05l-9.19 9.19a6 6 0 01-8.49-8.49l9.19-9.19a4 4 0 015.66 5.66l-9.2 9.19a2 2 0 01-2.83-2.83l8.49-8.48"/>',
};
const AppRecordTabs = {
  props: { modelValue: { type: String, default: '' }, tabs: { type: Array, default: () => [] } },
  emits: ['update:modelValue'],
  methods: { iconOf(key) { return RECORD_TAB_ICONS[key] || ''; } },
  template: `
<div class="flex gap-1 px-4 pt-3 bg-slate-100 border-b border-slate-300 overflow-x-auto shrink-0" role="tablist">
  <button v-for="t in tabs" :key="t.key" type="button" role="tab" :aria-selected="modelValue === t.key" @click="$emit('update:modelValue', t.key)"
    class="inline-flex items-center gap-1.5 px-4 py-2.5 text-[.95rem] whitespace-nowrap rounded-t-lg border border-b-0 cursor-pointer -mb-px"
    :class="modelValue === t.key ? 'bg-white text-teal-700 font-bold border-slate-300 border-t-[3px] border-t-teal-600' : 'bg-slate-50 text-slate-600 border-slate-300 hover:bg-white hover:text-slate-800'">
    <svg class="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" v-html="iconOf(t.key)"></svg>
    {{ t.label }}
    <span v-if="t.count" class="px-1.5 rounded-full text-xs font-bold bg-amber-100 text-amber-800">{{ t.count }}</span>
  </button>
</div>
  `,
};

/* ── AppModal Vue Component ──
   Modal กลางจอแทนที่ toast (showAlert) และ confirm() ของเบราว์เซอร์ (showConfirm) ทั้งระบบ
   ใช้ผ่าน SharedMethods.showAlert()/showConfirm() เท่านั้น ไม่เรียก .alert()/.confirm() ตรงๆ
   หน้าที่ใช้ต้องมี <app-modal ref="appModal"></app-modal> ในเทมเพลตและลงทะเบียนใน components:{} */
const AppModal = {
  data() {
    return {
      visible: false,
      mode: 'success',   // success | error | confirm
      title: '',
      message: '',
      confirmText: 'ยืนยัน',
      resolvePromise: null,
    };
  },
  computed: {
    iconBg() {
      return { success: 'bg-teal-50', error: 'bg-red-50', confirm: 'bg-amber-50' }[this.mode];
    },
  },
  methods: {
    alert(message, type = 'success', title = null) {
      this.mode = type === 'error' ? 'error' : 'success';
      this.title = title || (this.mode === 'error' ? 'เกิดข้อผิดพลาด' : 'สำเร็จ');
      this.message = message;
      this.visible = true;
      return new Promise((resolve) => { this.resolvePromise = resolve; });
    },
    confirm(title, message, confirmText = 'ยืนยัน') {
      this.mode = 'confirm';
      this.title = title;
      this.message = message;
      this.confirmText = confirmText;
      this.visible = true;
      return new Promise((resolve) => { this.resolvePromise = resolve; });
    },
    onConfirm() {
      this.visible = false;
      this.resolvePromise(this.mode === 'confirm' ? true : undefined);
    },
    onCancel() {
      this.visible = false;
      this.resolvePromise(false);
    },
  },
  template: `
<transition name="fade">
  <div v-if="visible" class="fixed inset-0 z-[2000] flex items-center justify-center bg-black/50 px-4">
    <div class="bg-white rounded-2xl p-6 w-full max-w-sm shadow-2xl">
      <div class="flex flex-col items-center text-center">
        <div class="w-16 h-16 rounded-full flex items-center justify-center mb-4" :class="iconBg">
          <svg v-if="mode==='success'" width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="text-teal-600">
            <path d="M22 11.08V12a10 10 0 11-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/>
          </svg>
          <svg v-else-if="mode==='error'" width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="text-red-500">
            <circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/>
          </svg>
          <svg v-else width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="text-amber-500">
            <path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>
          </svg>
        </div>

        <h3 class="text-lg font-bold text-slate-800 mb-2">{{ title }}</h3>
        <p class="text-sm text-slate-500 mb-6 whitespace-pre-line">{{ message }}</p>

        <div v-if="mode==='confirm'" class="flex gap-3 w-full">
          <button @click="onCancel" type="button"
            class="flex-1 py-2.5 bg-slate-100 text-slate-600 rounded-xl font-bold border-0 cursor-pointer hover:bg-slate-200 transition-colors">
            ยกเลิก
          </button>
          <button @click="onConfirm" type="button"
            class="flex-1 py-2.5 bg-red-600 text-white rounded-xl font-bold border-0 cursor-pointer hover:bg-red-700 transition-colors">
            {{ confirmText }}
          </button>
        </div>
        <button v-else @click="onConfirm" type="button"
          class="w-full py-2.5 rounded-xl font-bold text-white border-0 cursor-pointer transition-colors"
          :class="mode==='error' ? 'bg-red-600 hover:bg-red-700' : 'bg-teal-700 hover:bg-teal-800'">
          ตกลง
        </button>
      </div>
    </div>
  </div>
</transition>
  `,
};
