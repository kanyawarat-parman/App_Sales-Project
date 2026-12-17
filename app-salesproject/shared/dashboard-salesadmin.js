/* ============================================================
   shared/dashboard-salesadmin.js
   การ์ด dashboard เฉพาะ role salesadmin — แยกออกมาจาก dashboard.html (2026-09-01)
   เพื่อให้แต่ละ role มีไฟล์ของตัวเอง อ่านง่ายกว่าเดิมที่ยัด 4 dashboard ไว้ไฟล์เดียว
   ============================================================ */
const DashboardSalesadmin = {
  props: ['data'],
  components: { DashboardActionCards },
  data() {
    const now = new Date();
    return {
      calYear: now.getFullYear(),
      calMonth: now.getMonth() + 1,
      calendarData: {},
      companyWorkDays: [1,2,3,4,5,6], // ค่า default ระหว่างรอโหลดปฏิทิน CAL-01 จริง (จ-ส)
      calLoading: false,
      showAllDays: false, // จอมือถือ: รายการวันแสดง 7 แถวแรก กด "ดูวันก่อนหน้า" แสดงทั้งเดือน
      dayLabels: ['จ','อ','พ','พฤ','ศ','ส','อา'],
      thMonths: ['','มกราคม','กุมภาพันธ์','มีนาคม','เมษายน','พฤษภาคม','มิถุนายน','กรกฎาคม','สิงหาคม','กันยายน','ตุลาคม','พฤศจิกายน','ธันวาคม'],
    };
  },
  computed: {
    // "11 ธ.ค." — วันประกาศที่ต้องคัดกรอง (ไม่ใส่ปี)
    decisionDateLabel() { return this.shortDateThai(this.data?.decision_date).replace(/ \d+$/, ''); },
    // หน้าภาพรวมธุรการ = งานที่ต้องจัดการ ณ ตอนนี้ (Action dashboard รอบ 2 — ยืนยันจากผู้ใช้ 2026-12-14)
    //   ย้ายออก: ประกาศทั้งหมด / ประกาศก่อนหน้า / หมดอายุยังไม่มอบหมาย (สถิติ ไม่ใช่งานที่ต้องทำ)
    urgentCards() {
      const d = this.data || {};
      return [
        // วันประกาศ = วันทำงาน e-GP ก่อนหน้าวันนี้ (api/dashboard.php decision_date — ประกาศวันนี้ยังไม่เข้าระบบ, 2026-12-14)
        { kind: 'bid', count: d.pending_decision ?? 0,     label: `ประกาศ ${this.decisionDateLabel} รอตัดสินใจ`, short: 'รอตัดสินใจ', sub: `ประกาศ ${this.decisionDateLabel}`, tone: 'red',
          href: d.decision_date ? 'bid_decision.html?date=' + d.decision_date : 'bid_decision.html' },
        { kind: 'bid', count: d.pending_action_count ?? 0, label: 'ค้างตัดสินใจ / ค้างมอบหมาย (ทุกวัน)', short: 'ค้างคัดกรอง', sub: 'ทุกวัน', tone: 'amber',
          href: 'announcements.html?pending_action=1' },
        { kind: 'bid', count: d.sla_breach ?? 0,           label: 'งานเลยกำหนด SLA', short: 'เลย SLA', tone: 'red',
          href: 'assignments.html?view=sla_over' },
      ];
    },
    waitingCards() {
      const d = this.data || {};
      return [
        { kind: 'bid',  count: d.unassigned_count ?? 0, label: 'รอมอบหมาย (ยังไม่ปิดรับ)',   href: 'announcements.html?unassigned=1' },
        { kind: 'deal', count: d.quote_pending ?? 0,    label: 'คำขอใบเสนอราคารอออก',       href: 'quote-requests.html' },
        { kind: 'both', count: d.erp_pending ?? 0,      label: 'ลูกค้ารอเปิดหน้าบัญชี ERP', href: 'accounts.html?tab=erp_pending' },
      ];
    },
    calMonthLabel() {
      return `${this.thMonths[this.calMonth]} ${this.calYear + 543}`;
    },
    // ปฏิทิน "คัดกรองประกาศ" เหมือน company-calendar.html ทุกจุด แค่ fit ตามเนื้อหา ไม่ล็อก h-screen
    // เพราะอยู่ในการ์ดที่หน้า dashboard เลื่อนได้อยู่แล้ว (ยืนยันจากผู้ใช้ 2026-09-02 ให้นำมาแสดงต่อจาก card สรุปจำนวน)
    calendarCells() {
      const first = new Date(this.calYear, this.calMonth - 1, 1);
      const startOffset = (first.getDay() + 6) % 7; // จันทร์=0
      const daysInMonth = new Date(this.calYear, this.calMonth, 0).getDate();
      const todayStr = new Date().toISOString().slice(0, 10);
      const cells = [];
      for (let i = 0; i < startOffset; i++) cells.push(null);
      for (let d = 1; d <= daysInMonth; d++) {
        const mm = String(this.calMonth).padStart(2, '0');
        const dd = String(d).padStart(2, '0');
        const date = `${this.calYear}-${mm}-${dd}`;
        const dow = new Date(this.calYear, this.calMonth - 1, d).getDay();
        const isoDow = dow === 0 ? 7 : dow;
        const info = this.calendarData[date] || null;
        const isWorkDay = this.companyWorkDays.includes(isoDow);
        cells.push({ date, day: d, isToday: date === todayStr, info, isWorkDay, isOff: !!info?.holiday || !isWorkDay });
      }
      return cells;
    },
    calNumWeeks() {
      return Math.ceil(this.calendarCells.length / 7);
    },
    /* จอมือถือ: ปฏิทินเป็น "รายการทีละวัน" (Agenda view — ผู้ใช้เลือกแบบ 2026-12-14) ตาราง 7 ช่องแคบจนชื่อเวร/วันหยุดถูกตัด
       - เดือนนี้: วันนี้ → ย้อนลงไปวันที่ 1 (ไม่แสดงวันถัดไปที่ยังไม่มีประกาศ) / เดือนก่อน: ทั้งเดือนจากท้ายเดือนลงไป / เดือนถัดไป: ทั้งเดือนเรียงขึ้น (ดูเวรล่วงหน้า)
       - วันหยุดที่ไม่มีเวรและไม่มีประกาศ ชื่อเดียวกันติดกัน รวมเป็นแถวเดียว (เช่น 12–13 วันหยุดสุดสัปดาห์)
       - ค้างคัดกรอง = พื้นแดง / ข้อมูลชุดเดียวกับตาราง (calendarCells) */
    mobileDayRows() {
      const todayStr = new Date().toLocaleDateString('sv-SE');
      const now = new Date();
      const viewKey = this.calYear * 12 + this.calMonth;
      const nowKey = now.getFullYear() * 12 + now.getMonth() + 1;
      const weekdays = ['อา','จ','อ','พ','พฤ','ศ','ส'];
      let days = this.calendarCells.filter(Boolean);
      if (viewKey === nowKey) days = days.filter(c => c.date <= todayStr);
      if (viewKey <= nowKey) days = [...days].reverse();

      const rows = [];
      for (const c of days) {
        const info = c.info || {};
        const isPlainOff = !info.duty && !info.announcements_count && (!!info.holiday || !!info.source_holiday || !c.isWorkDay);
        const offLabel = info.holiday ? info.holiday.name
          : info.source_holiday ? 'หยุด e-GP ' + info.source_holiday.name
          : !c.isWorkDay ? 'วันหยุดสุดสัปดาห์' : '';
        const last = rows[rows.length - 1];
        if (isPlainOff && last && last.isPlainOff && last.offLabel === offLabel) {
          last.dayNumbers.push(c.day);
          continue;
        }
        const [y, m, d] = c.date.split('-').map(Number);
        rows.push({
          date: c.date, dayNumbers: [c.day], info, isPlainOff, offLabel,
          offIsSource: !info.holiday && !!info.source_holiday,
          isToday: c.date === todayStr,
          weekday: weekdays[new Date(y, m - 1, d).getDay()],
          hasPending: (info.pending_decision_count || 0) > 0,
        });
      }
      return rows;
    },
    mobileDayRowsShown() {
      return this.showAllDays ? this.mobileDayRows : this.mobileDayRows.slice(0, 7);
    },
  },
  mounted() {
    this.loadCompanyWorkDays();
    this.loadCalMonth();
  },
  methods: {
    ...SharedMethods,

    goToPendingAction() {
      window.location.href = 'announcements.html?pending_action=1';
    },

    goToCompanyCalendar() {
      window.location.href = 'company-calendar.html';
    },

    async loadCompanyWorkDays() {
      const res = await apiCall('GET', 'api/calendars.php?action=list');
      const cal = res.success ? res.data.find(c => c.code === 'CAL-01') : null;
      this.companyWorkDays = cal ? cal.work_days.split(',').map(Number) : [1,2,3,4,5,6];
    },

    // รวม 2 endpoint เหมือน company-calendar.html: company_month (วันหยุด+เวร+จำนวนประกาศ e-GP)
    // + assignments.php?action=calendar_by_announce_date (จำนวนมอบหมาย/กดรับทั้งทีมต่อวัน group ตามวันที่ประกาศเข้ามา)
    async loadCalMonth() {
      this.calLoading = true;
      const [calRes, assignRes] = await Promise.all([
        apiCall('GET', `api/calendar.php?action=company_month&year=${this.calYear}&month=${this.calMonth}&source_type=egp`),
        apiCall('GET', `api/assignments.php?action=calendar_by_announce_date&year=${this.calYear}&month=${this.calMonth}`),
      ]);
      const merged = calRes.success ? { ...calRes.data } : {};
      if (assignRes.success) {
        for (const [date, info] of Object.entries(assignRes.data)) {
          merged[date] = { ...(merged[date] || {}), assigned: info.assigned, accepted: info.accepted };
        }
      }
      this.calendarData = merged;
      this.calLoading = false;
    },

    // "11" หรือ "12–13" (วันหยุดที่รวมแถว)
    dayRangeLabel(row) {
      const lo = Math.min(...row.dayNumbers), hi = Math.max(...row.dayNumbers);
      return lo === hi ? String(lo) : `${lo}–${hi}`;
    },

    prevCalMonth() {
      this.showAllDays = false;
      this.calMonth--; if (this.calMonth < 1) { this.calMonth = 12; this.calYear--; }
      this.loadCalMonth();
    },
    nextCalMonth() {
      this.showAllDays = false;
      this.calMonth++; if (this.calMonth > 12) { this.calMonth = 1; this.calYear++; }
      this.loadCalMonth();
    },

    goToDecision(date) {
      window.location.href = `bid_decision.html?date=${date}`;
    },
  },
  template: `
    <div>
      <!-- ต้องจัดการด่วน + รอดำเนินการ — component กลาง shared/dashboard-action-cards.js (2026-12-14 รอบ 2) -->
      <dashboard-action-cards :urgent="urgentCards" :waiting="waitingCards"></dashboard-action-cards>

      <!-- Calendar: ปฏิทินคัดกรองประกาศ — เหมือน company-calendar.html ทุกจุด (ยืนยันจากผู้ใช้ 2026-09-02) -->
      <div class="bg-white rounded-2xl shadow-sm ring-1 ring-slate-100">
        <div class="flex items-center justify-between px-5 py-4 border-b border-slate-100 font-bold text-slate-700 flex-wrap gap-2">
          <span class="flex items-center gap-1.5">
            <svg class="w-4 h-4 text-slate-300 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.8"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
            ปฏิทินคัดกรองประกาศ
          </span>
          <div class="flex items-center gap-2">
            <button @click="prevCalMonth" type="button" class="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 cursor-pointer text-slate-500">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg>
            </button>
            <div class="text-sm font-bold text-slate-700 min-w-[110px] text-center">{{ calMonthLabel }}</div>
            <button @click="nextCalMonth" type="button" class="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 cursor-pointer text-slate-500">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg>
            </button>
          </div>
        </div>
        <div class="p-3">
          <div v-if="calLoading" class="flex items-center justify-center py-8 text-slate-400 text-sm">กำลังโหลด...</div>
          <template v-else>
            <!-- จอมือถือ: รายการทีละวัน (2026-12-14) — จอคอมใช้ตารางด้านล่างเหมือนเดิม -->
            <div class="sm:hidden">
              <div class="text-[13px] text-slate-500 px-1 mb-2">กดวันที่เพื่อไปคัดกรองประกาศ</div>
              <div v-if="!mobileDayRows.length" class="text-sm text-slate-400 text-center py-6">ไม่มีข้อมูลในเดือนนี้</div>
              <div class="rounded-xl ring-1 ring-slate-200 divide-y divide-slate-100 overflow-hidden">
                <template v-for="row in mobileDayRowsShown" :key="row.date">
                  <!-- วันหยุด (รวมแถว) — กดไม่ได้ -->
                  <div v-if="row.isPlainOff" class="flex items-center gap-3 px-3 min-h-[44px] py-2"
                    :class="row.offIsSource ? 'bg-indigo-50' : 'bg-orange-50'">
                    <div class="w-12 shrink-0 text-center text-base font-bold text-slate-500">{{ dayRangeLabel(row) }}</div>
                    <div class="text-[13px] font-semibold" :class="row.offIsSource ? 'text-indigo-600' : 'text-orange-700'">{{ row.offLabel }}</div>
                  </div>
                  <!-- วันทำงาน: เวร + ป้ายประกาศ — กดไปหน้าคัดกรองวันนั้น -->
                  <a v-else :href="'bid_decision.html?date=' + row.date"
                    class="flex items-center gap-3 px-3 min-h-[56px] py-2.5 no-underline"
                    :class="[row.hasPending ? 'bg-red-50' : 'bg-white', row.isToday ? 'border-l-4 border-l-teal-500' : '']">
                    <div class="w-12 shrink-0 text-center leading-tight">
                      <div class="text-lg font-bold text-slate-800">{{ row.dayNumbers[0] }}</div>
                      <div class="text-[13px]" :class="row.isToday ? 'text-teal-600 font-bold' : 'text-slate-400'">{{ row.isToday ? 'วันนี้' : row.weekday }}</div>
                    </div>
                    <div class="flex-1 min-w-0">
                      <div v-if="row.info.duty" class="flex items-center gap-2">
                        <img v-if="row.info.duty.photo_url" :src="row.info.duty.photo_url" class="w-7 h-7 rounded-full object-cover shrink-0"
                             :class="row.info.duty.computed ? 'opacity-60 border-2 border-dashed border-amber-400' : ''"/>
                        <div v-else class="w-7 h-7 rounded-full flex items-center justify-center text-white text-[11px] font-bold shrink-0"
                             :class="row.info.duty.computed ? 'opacity-60 border-2 border-dashed border-amber-400' : ''"
                             :style="{background: row.info.duty.avatar_color || '#64748b'}">{{ avatarInitials(row.info.duty.full_name) }}</div>
                        <span class="text-sm leading-tight break-words min-w-0" :class="row.info.duty.computed ? 'text-amber-600 italic' : 'text-slate-700 font-semibold'">{{ row.info.duty.full_name }}</span>
                        <span v-if="row.info.duty.computed" class="text-[13px] text-amber-600 shrink-0">คาดการณ์</span>
                      </div>
                      <div v-if="row.info.holiday || row.info.source_holiday" class="text-[13px] font-semibold mt-0.5"
                        :class="row.info.holiday ? 'text-orange-700' : 'text-indigo-600'">{{ row.offLabel }}</div>
                      <div v-if="row.info.announcements_count" class="flex items-center gap-1.5 flex-wrap mt-1.5">
                        <span class="text-[13px] px-2 py-0.5 rounded-full bg-sky-500 text-white font-bold leading-none whitespace-nowrap">{{ row.info.announcements_count }} ประกาศ</span>
                        <span class="text-[13px] px-2 py-0.5 rounded-full font-bold leading-none whitespace-nowrap" :class="row.hasPending ? 'bg-red-600 text-white' : 'bg-slate-100 text-slate-400'">ค้าง {{ row.info.pending_decision_count || 0 }}</span>
                        <span class="text-[13px] px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 font-bold leading-none whitespace-nowrap">เข้า {{ row.info.in_count || 0 }}{{ row.info.assigned ? '/รับ ' + row.info.assigned : '' }}</span>
                        <span class="text-[13px] px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 font-bold leading-none whitespace-nowrap">ไม่เข้า {{ row.info.out_count || 0 }}</span>
                      </div>
                      <div v-else class="text-[13px] text-slate-400 mt-0.5">{{ row.isToday ? 'ยังไม่มีประกาศ' : 'ไม่มีประกาศ' }}</div>
                    </div>
                    <svg class="w-4 h-4 text-slate-300 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.2"><path stroke-linecap="round" stroke-linejoin="round" d="M9 5l7 7-7 7"/></svg>
                  </a>
                </template>
              </div>
              <button v-if="!showAllDays && mobileDayRows.length > 7" type="button" @click="showAllDays = true"
                class="w-full mt-2 min-h-[44px] rounded-xl border border-teal-200 bg-white text-teal-700 text-sm font-semibold cursor-pointer">
                ดูวันอื่นในเดือนนี้ ({{ mobileDayRows.length - 7 }} แถว)
              </button>
            </div>

            <!-- จอคอม: ตาราง 7 ช่องเดิม -->
            <div class="hidden sm:block">
            <div class="flex items-center gap-4 flex-wrap text-xs text-slate-500 mb-2 px-1">
              <span class="flex items-center gap-1.5"><span class="w-3 h-3 rounded-full bg-orange-200 inline-block"></span> วันหยุดบริษัท</span>
              <span class="flex items-center gap-1.5"><span class="w-3 h-3 rounded-full bg-indigo-100 border border-indigo-300 inline-block"></span> วันหยุดของแหล่งงาน (บริษัทไม่หยุด)</span>
              <span class="flex items-center gap-1.5"><span class="w-3 h-3 rounded-full bg-sky-100 border border-sky-300 inline-block"></span> จำนวนประกาศ</span>
              <span class="flex items-center gap-1.5"><span class="w-3 h-3 rounded-full bg-red-100 border border-red-300 inline-block"></span> ยังไม่ตัดสินใจ (ค้าง)</span>
              <span class="flex items-center gap-1.5"><span class="w-3 h-3 rounded-full bg-emerald-100 border border-emerald-300 inline-block"></span> เข้าประมูล (ทั้งหมด/รับมาแล้ว)</span>
              <span class="flex items-center gap-1.5"><span class="w-3 h-3 rounded-full bg-slate-200 inline-block"></span> ไม่เข้าประมูล</span>
              <span class="flex items-center gap-1.5"><span class="w-3 h-3 rounded-full bg-teal-500 inline-block"></span> เวร sale ที่รับผิดชอบ</span>
              <span class="flex items-center gap-1.5"><span class="w-3 h-3 rounded-full border-2 border-dashed border-amber-400 inline-block"></span> คาดการณ์ (ยังไม่ได้สร้างเวรจริง)</span>
              <span class="text-slate-400">คลิกวันที่เพื่อไปคัดกรองประกาศ</span>
            </div>
            <div class="grid grid-cols-7 gap-1.5 mb-1.5">
              <div v-for="d in dayLabels" :key="d" class="text-center text-xs font-bold text-slate-400 py-1">{{ d }}</div>
            </div>
            <div class="grid grid-cols-7 gap-1.5" :style="{ gridTemplateRows: \`repeat(\${calNumWeeks}, minmax(4.5rem, auto))\` }">
              <div v-for="(cell, idx) in calendarCells" :key="idx"
                class="rounded-xl border p-2 flex flex-col transition-colors overflow-hidden"
                :class="[
                  cell ? 'cursor-pointer hover:ring-2 hover:ring-teal-200' : 'bg-transparent border-transparent',
                  cell && cell.isOff ? 'bg-orange-50 border-orange-200' : cell ? 'bg-white border-slate-100' : '',
                  cell && cell.isToday ? 'ring-2 ring-teal-400' : ''
                ]"
                @click="cell && goToDecision(cell.date)">
                <template v-if="cell">
                  <!-- เลขวันที่ — ตรึงตำแหน่งบนสุดเหมือนเดิมเสมอ ไม่ขึ้นกับว่ามี badge สถานะกี่บรรทัด (ยืนยันจากผู้ใช้ 2026-09-03 ว่าห้ามให้เลขวันที่เลื่อนตำแหน่ง) -->
                  <span class="text-xs font-semibold text-slate-400 leading-none shrink-0">{{ cell.day }}</span>
                  <!-- มีเวร (ต้องแสดงคู่กับ badge สถานะ) — แบ่ง 2 ฝั่ง: ซ้ายรูป+ชื่อ, ขวา badge สถานะ -->
                  <div v-if="cell.info?.duty" class="flex-1 min-h-0 flex gap-2 mt-1">
                    <div class="flex flex-col items-center justify-start gap-1 shrink-0">
                      <img v-if="cell.info.duty.photo_url" :src="cell.info.duty.photo_url" class="w-7 h-7 rounded-full object-cover shrink-0"
                           :class="cell.info.duty.computed ? 'opacity-60 border-2 border-dashed border-amber-400' : ''"/>
                      <div v-else class="w-7 h-7 rounded-full flex items-center justify-center text-white text-[11px] font-bold shrink-0"
                           :class="cell.info.duty.computed ? 'opacity-60 border-2 border-dashed border-amber-400' : ''"
                           :style="{background: cell.info.duty.avatar_color || '#64748b'}">{{ avatarInitials(cell.info.duty.full_name) }}</div>
                      <!-- แสดงชื่อเต็มบรรทัดเดียว ไม่ตัด/ไม่ขึ้นบรรทัดใหม่ (ยืนยันจากผู้ใช้ 2026-09-04) — เอา w-11 คงที่ออกให้คอลัมน์นี้กว้างตามความยาวชื่อจริงแทน -->
                      <span class="text-[10px] text-center leading-tight whitespace-nowrap" :class="cell.info.duty.computed ? 'text-amber-600 italic' : 'text-slate-600'">{{ (cell.info.duty.full_name||'').split(' ')[0] }}</span>
                    </div>
                    <!-- ฝั่งขวา: badge สถานะทั้งหมด (จำนวนประกาศ + ค้าง/เข้า/ไม่เข้า) — ตรึงชิดบนแทนกึ่งกลาง (ยืนยันจากผู้ใช้ 2026-09-04 ว่าอยากให้ badge ขยับขึ้นบน ไม่ทับพื้นที่ชื่อ sale) -->
                    <div class="flex-1 min-w-0 flex flex-col gap-1 justify-start overflow-hidden">
                      <div v-if="cell.info?.announcements_count" class="flex items-center gap-1 flex-wrap justify-end">
                        <span class="text-[10px] px-1.5 py-0.5 rounded-full bg-sky-500 text-white font-bold leading-none whitespace-nowrap shadow-sm shadow-sky-200">{{ cell.info.announcements_count }} ประกาศ</span>
                      </div>
                      <!-- แจกแจงผลตัดสินใจ (ค้าง/เข้า/ไม่เข้า) — เอาค้างขึ้นก่อนให้เห็นงานคงค้างก่อนเป็นอันดับแรก "เข้า" รวมจำนวนที่รับมอบหมายรับมาแล้วไว้ในตัวเดียวแบบ N/M (เข้าทั้งหมด/รับมาแล้ว)
                           ให้เห็นครบว่าประกาศทั้งหมดของวันนั้นไปทางไหนบ้างโดยไม่ต้องกดเข้าไปดู
                           (ยืนยันจากผู้ใช้ 2026-09-03 ว่าต้องการเห็นตัวเลขเต็มในช่องปฏิทินเลย ไม่ใช่แค่ tooltip)
                           badge ทั้งหมดชิดขวา ให้เห็นเป็น 2 ฝั่งชัดเจน: รูป+ชื่อชิดซ้าย / badge ชิดขวา (ยืนยันจากผู้ใช้ 2026-09-04)
                           แยกแต่ละ badge คนละบรรทัดตายตัว (ไม่ใช้ flex-wrap รวมกัน) เพราะจุดตัดบรรทัดของ flex-wrap ขยับไปมาตามความกว้างข้อความ
                           (เช่น "เข้า 1/รับ 1" กว้างกว่า "เข้า 0") ทำให้แต่ละวันใน 1 เดือนแสดงจัดกลุ่มบรรทัดไม่เหมือนกัน (ยืนยันจากผู้ใช้ 2026-09-04) -->
                      <div v-if="cell.info?.announcements_count" class="flex justify-end">
                        <span class="text-[9px] px-1.5 py-0.5 rounded-full font-bold leading-none whitespace-nowrap" :class="cell.info.pending_decision_count ? 'bg-red-100 text-red-700' : 'bg-slate-100 text-slate-400'">ค้าง {{ cell.info.pending_decision_count || 0 }}</span>
                      </div>
                      <div v-if="cell.info?.announcements_count" class="flex justify-end">
                        <span class="text-[9px] px-1.5 py-0.5 rounded-full bg-emerald-100 text-emerald-700 font-bold leading-none whitespace-nowrap">เข้า {{ cell.info.in_count || 0 }}{{ cell.info?.assigned ? '/รับ ' + cell.info.assigned : '' }}</span>
                      </div>
                      <div v-if="cell.info?.announcements_count" class="flex justify-end">
                        <span class="text-[9px] px-1.5 py-0.5 rounded-full bg-slate-100 text-slate-600 font-bold leading-none whitespace-nowrap">ไม่เข้า {{ cell.info.out_count || 0 }}</span>
                      </div>
                    </div>
                  </div>
                  <!-- ไม่มีเวร (วันหยุดบริษัท/วันหยุดแหล่งงาน/วันหยุดสุดสัปดาห์/ไม่มีอะไร) — ไม่มีอะไรฝั่งขวาให้จับคู่ จึงจัดกึ่งกลางเต็มความกว้าง cell แทนการชิดซ้าย -->
                  <div v-else class="flex-1 min-h-0 flex items-center justify-center overflow-hidden mt-1">
                    <span v-if="cell.info?.holiday" class="text-[11px] text-orange-700 font-semibold text-center leading-tight line-clamp-2">{{ cell.info.holiday.name }}</span>
                    <span v-else-if="cell.info?.source_holiday" class="text-[11px] text-indigo-600 font-semibold text-center leading-tight line-clamp-2">หยุด e-GP<br>{{ cell.info.source_holiday.name }}</span>
                    <span v-else-if="!cell.isWorkDay" class="text-[11px] text-orange-600 font-semibold text-center">วันหยุดสุดสัปดาห์</span>
                    <span v-else class="text-sm text-slate-300">-</span>
                  </div>
                </template>
              </div>
            </div>
            </div>
          </template>
        </div>
      </div>
    </div>
  `,
};
