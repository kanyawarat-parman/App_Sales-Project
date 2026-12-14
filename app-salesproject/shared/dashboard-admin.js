/* ============================================================
   shared/dashboard-admin.js
   การ์ด dashboard เฉพาะ role admin — แยกออกมาจาก dashboard.html (2026-09-01)

   2026-12-14 (ยืนยันจากผู้ใช้ รอบ 1): admin ใช้หน้าภาพรวมแบบ "งานที่ต้องจัดการ ณ ตอนนี้" ชุดเดียวกับหัวหน้า (dashboard-manager.js)
   - เดิมไฟล์นี้มี Win Rate ทีม / ตารางผลงานทีม / สถานะงานทั้งหมด / ประกาศวันนี้แยกประเภท / งานล่าสุด
     ผลงานย้ายไปดูที่หน้างานประมูล / งานขายตรง ส่วนประกาศวันนี้รอตัดสินใจ / รอมอบหมาย อยู่ในกล่อง "รอดำเนินการ" ของ dashboard-manager.js แล้ว
   - ต้องโหลดหลัง shared/dashboard-manager.js (dashboard.html เรียงไว้แล้ว)
   ============================================================ */
const DashboardAdmin = {
  props: ['data'],
  components: { DashboardManager },
  template: `<dashboard-manager :data="data" role="admin"></dashboard-manager>`,
};
