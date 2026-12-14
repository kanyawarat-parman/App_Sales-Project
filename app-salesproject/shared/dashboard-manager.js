/* ============================================================
   shared/dashboard-manager.js
   หน้าภาพรวมของหัวหน้า / ผู้บริหาร / admin — แยกออกมาจาก dashboard.html (2026-09-01)

   2026-12-14 (ยืนยันจากผู้ใช้ รอบ 1): เปลี่ยนเป็น "งานที่ต้องจัดการ ณ ตอนนี้" (Action dashboard)
   - หน้าภาพรวม = เปิดมาเห็นว่าต้องตามงานอะไร ค้างที่ใคร แล้วกดเข้าไปทำได้ทันที — ทุกตัวเลขเป็นสถานะ ณ ตอนนี้ ไม่มีช่วงเวลา
   - ผลงาน / Win Rate / ชนะ-แพ้ ย้ายไปดูที่หน้างานประมูล / งานขายตรง (มีอยู่แล้ว เลือกช่วงเวลาได้) — ไม่คำนวณซ้ำที่นี่ กันตัวเลขขัดกัน
   - ทุกกล่อง / ตัวเลขในตารางกดแล้วไปหน้ารายการที่กรองไว้ (bid-pipeline ?sla= / ?status=, sales-pipeline ?quick=, ?sale=)
   - admin ใช้ component นี้ด้วย (dashboard-admin.js ส่งต่อมา) — prop role ใช้เลือกลิงก์ที่ role นั้นเข้าได้
   ============================================================ */
const DashboardManager = {
  props: ['data', 'role'],
  components: { DashboardActionCards },
  computed: {
    // หน้าคัดกรอง / มอบหมายประกาศ (bid_decision, announcements) เข้าได้เฉพาะธุรการ / admin
    //   หัวหน้า / ผู้บริหารเห็นตัวเลขอย่างเดียว (กล่องไม่มีลิงก์ + ป้าย "งานธุรการ") — ทดสอบแล้ว announcements.html ส่ง viewer กลับหน้าภาพรวม
    canOpenAnnouncements() { return this.role === 'admin'; },
    // "11 ธ.ค." — วันประกาศที่ต้องคัดกรอง (ไม่ใส่ปี)
    decisionDateLabel() { return this.shortDateThai(this.data?.decision_date).replace(/ \d+$/, ''); },
    urgentCards() {
      const d = this.data || {};
      return [
        { kind: 'bid',  count: d.sla_breach ?? 0,       label: 'งานเลยกำหนด SLA', short: 'เลย SLA', tone: 'red',   href: this.bidHref({ sla: 'over' }) },
        { kind: 'deal', count: d.followup_overdue ?? 0, label: 'ดีลเลยวันนัดติดตาม', short: 'เลยนัด', tone: 'red',   href: this.dealHref({ quick: 'followup_overdue' }) },
        { kind: 'both', count: d.stale_deals ?? 0,      label: `ดีลไม่อัปเดตเกิน ${d.stale_days ?? 14} วัน`, short: 'ไม่อัปเดต', sub: `เกิน ${d.stale_days ?? 14} วัน`, tone: 'amber', href: 'weekly-report.html?tab=hygiene' },
      ];
    },
    waitingCards() {
      const d = this.data || {};
      return [
        // วันประกาศ = วันทำงาน e-GP ก่อนหน้าวันนี้ (api/dashboard.php decision_date — ประกาศวันนี้ยังไม่เข้าระบบ, 2026-12-14)
        { kind: 'bid',  count: d.pending_decision ?? 0, label: `ประกาศ ${this.decisionDateLabel} รอตัดสินใจ`, adminOnly: true,
          href: this.canOpenAnnouncements && d.decision_date ? 'bid_decision.html?date=' + d.decision_date : null },
        { kind: 'bid',  count: d.unassigned_count ?? 0, label: 'รอมอบหมาย (ยังไม่ปิดรับ)', adminOnly: true,
          href: this.canOpenAnnouncements ? 'announcements.html?unassigned=1' : null },
        { kind: 'bid',  count: d.awaiting_result ?? 0,  label: 'รอประกาศผล',               href: this.bidHref({ status: 'รอประกาศผล' }) },
        { kind: 'deal', count: d.quote_pending ?? 0,    label: 'คำขอใบเสนอราคารอออก',      href: 'quote-requests.html' },
      ];
    },
    followRows() { return this.data?.follow_up_table || []; },
    // ไอคอน = path ชุดเดียวกับเมนู AppNav iconSvg() (bid_pipeline / sales_pipeline / weekly_report) ให้ปุ่มกับเมนูตรงกัน
    performanceLinks() {
      return [
        { label: 'งานประมูล', short: 'งานประมูล', icon: '<path d="M18 3a3 3 0 0 0-3 3v12a3 3 0 0 0 3 3 3 3 0 0 0 3-3 3 3 0 0 0-3-3H6a3 3 0 0 0-3 3 3 3 0 0 0 3 3 3 3 0 0 0 3-3V6a3 3 0 0 0-3-3 3 3 0 0 0-3 3 3 3 0 0 0 3 3h12a3 3 0 0 0 3-3 3 3 0 0 0-3-3z"/>', href: 'bid-pipeline.html' },
        { label: 'งานขายตรง', short: 'งานขายตรง', icon: '<line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/>', href: 'sales-pipeline.html' },
        { label: 'รายงานกิจกรรมรายสัปดาห์', short: 'รายงาน\nรายสัปดาห์', icon: '<path d="M16 4h2a2 2 0 012 2v14a2 2 0 01-2 2H6a2 2 0 01-2-2V6a2 2 0 012-2h2"/><rect x="8" y="2" width="8" height="4" rx="1"/><line x1="9" y1="17" x2="9" y2="14"/><line x1="12" y1="17" x2="12" y2="11"/><line x1="15" y1="17" x2="15" y2="13"/>', href: 'weekly-report.html' },
      ];
    },
  },
  methods: {
    ...SharedMethods,
    bidHref(params) { return 'bid-pipeline.html?' + new URLSearchParams(params).toString(); },
    dealHref(params) { return 'sales-pipeline.html?' + new URLSearchParams(params).toString(); },
  },
  template: `
    <div>
      <!-- ต้องจัดการด่วน + รอดำเนินการ — component กลาง shared/dashboard-action-cards.js (ใช้ร่วมทุก role) -->
      <dashboard-action-cards :urgent="urgentCards" :waiting="waitingCards"></dashboard-action-cards>

      <!-- ต้องตามใคร -->
      <div class="bg-white rounded-2xl ring-1 ring-slate-200 mb-6">
        <div class="px-5 py-4 border-b border-slate-100 flex items-baseline gap-2 flex-wrap">
          <h2 class="text-lg font-bold text-slate-800">ต้องตามใคร</h2>
          <span class="text-sm text-slate-500">เรียงจากงานค้างมากสุด · กดตัวเลขเพื่อเปิดรายการของคนนั้น</span>
        </div>
        <div v-if="!followRows.length" class="py-8 text-center text-slate-400">ยังไม่มีพนักงานขาย</div>
        <!-- จอมือถือ: แถวต่อคน (ชื่อ + ยอดรวม) ป้ายสีกดได้ด้านล่าง แทนตารางที่ต้องเลื่อนซ้ายขวา (2026-12-14) -->
        <div v-if="followRows.length" class="sm:hidden divide-y divide-slate-100">
          <div v-for="s in followRows" :key="'m' + s.id" class="px-4 py-3">
            <div class="flex items-center gap-2.5">
              <img v-if="s.photo_url" :src="s.photo_url" class="w-8 h-8 rounded-full object-cover shrink-0"/>
              <div v-else class="w-8 h-8 rounded-full flex items-center justify-center text-white text-xs font-bold shrink-0"
                :style="{background: s.avatar_color ?? '#94a3b8'}">{{ avatarInitials(s.full_name) }}</div>
              <span class="font-semibold text-slate-700 text-base min-w-0 truncate mr-auto">{{ s.full_name }}</span>
              <span class="text-lg font-black shrink-0" :class="s.total ? 'text-slate-800' : 'text-slate-300'">{{ s.total }}</span>
            </div>
            <div v-if="s.total" class="flex flex-wrap gap-1.5 mt-2 pl-[42px]">
              <a v-if="s.sla_over" :href="bidHref({ sla: 'over', sale: s.id })" class="px-2.5 py-1 rounded-full text-[13px] font-semibold bg-red-50 text-red-700 no-underline">SLA {{ s.sla_over }}</a>
              <a v-if="s.followup_overdue" :href="dealHref({ quick: 'followup_overdue', sale: s.id })" class="px-2.5 py-1 rounded-full text-[13px] font-semibold bg-red-50 text-red-700 no-underline">เลยนัด {{ s.followup_overdue }}</a>
              <a v-if="s.stale" href="weekly-report.html?tab=hygiene" class="px-2.5 py-1 rounded-full text-[13px] font-semibold bg-amber-50 text-amber-800 no-underline">ไม่อัปเดต {{ s.stale }}</a>
            </div>
          </div>
        </div>
        <!-- จอคอม: ตาราง -->
        <div v-if="followRows.length" class="hidden sm:block overflow-x-auto">
          <table class="w-full text-base">
            <thead>
              <tr class="bg-slate-50 text-slate-500 text-sm">
                <th class="text-left px-5 py-3 font-semibold">พนักงานขาย</th>
                <th class="text-center px-3 py-3 font-semibold"><span class="text-xs px-2 py-0.5 rounded-full bg-purple-50 text-purple-700">ประมูล</span><br>เลย SLA</th>
                <th class="text-center px-3 py-3 font-semibold"><span class="text-xs px-2 py-0.5 rounded-full bg-cyan-50 text-cyan-800">ขายตรง</span><br>เลยนัดติดตาม</th>
                <th class="text-center px-3 py-3 font-semibold">ไม่อัปเดต<br>เกิน {{ data.stale_days ?? 14 }} วัน</th>
                <th class="text-center px-3 py-3 font-semibold">รวมต้องตาม</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="s in followRows" :key="s.id" class="border-t border-slate-100 hover:bg-slate-50">
                <td class="px-5 py-3">
                  <div class="flex items-center gap-2.5">
                    <img v-if="s.photo_url" :src="s.photo_url" class="w-8 h-8 rounded-full object-cover shrink-0"/>
                    <div v-else class="w-8 h-8 rounded-full flex items-center justify-center text-white text-xs font-bold shrink-0"
                      :style="{background: s.avatar_color ?? '#94a3b8'}">{{ avatarInitials(s.full_name) }}</div>
                    <span class="font-semibold text-slate-700">{{ s.full_name }}</span>
                  </div>
                </td>
                <td class="text-center px-3 py-3">
                  <a v-if="s.sla_over" :href="bidHref({ sla: 'over', sale: s.id })" class="font-bold text-red-600 underline decoration-red-300 underline-offset-2">{{ s.sla_over }}</a>
                  <span v-else class="text-slate-300">0</span>
                </td>
                <td class="text-center px-3 py-3">
                  <a v-if="s.followup_overdue" :href="dealHref({ quick: 'followup_overdue', sale: s.id })" class="font-bold text-red-600 underline decoration-red-300 underline-offset-2">{{ s.followup_overdue }}</a>
                  <span v-else class="text-slate-300">0</span>
                </td>
                <td class="text-center px-3 py-3">
                  <a v-if="s.stale" href="weekly-report.html?tab=hygiene" class="font-bold text-amber-600 underline decoration-amber-300 underline-offset-2">{{ s.stale }}</a>
                  <span v-else class="text-slate-300">0</span>
                </td>
                <td class="text-center px-3 py-3 font-black" :class="s.total ? 'text-slate-800' : 'text-slate-300'">{{ s.total }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <!-- ผลงานดูที่หน้าอื่น — จอมือถือ: ปุ่ม 3 ช่องแถวเดียว ขนาดเท่ากัน + ไอคอน (แบบ ค. ผู้ใช้เลือก 2026-12-14) -->
      <div class="sm:hidden bg-slate-100 rounded-2xl p-3">
        <div class="text-base font-bold text-slate-800 mb-2">ดูผลงาน ยอดชนะ และ Win Rate</div>
        <div class="grid grid-cols-3 gap-2">
          <a v-for="l in performanceLinks" :key="l.href" :href="l.href"
            class="flex flex-col items-center justify-center gap-1 min-h-[72px] px-1 py-2 bg-white rounded-xl ring-1 ring-slate-300 no-underline text-center active:bg-teal-50">
            <svg class="w-6 h-6 text-teal-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" v-html="l.icon"></svg>
            <span class="text-[13px] font-semibold text-slate-700 leading-tight whitespace-pre-line">{{ l.short }}</span>
          </a>
        </div>
      </div>
      <!-- จอคอม: แถบเดิม -->
      <div class="hidden sm:flex items-center gap-2 flex-wrap bg-slate-100 rounded-2xl px-4 py-3">
        <span class="text-base font-semibold text-slate-700 mr-auto">ดูผลงาน ยอดชนะ และ Win Rate</span>
        <a href="bid-pipeline.html" class="px-3.5 py-2 rounded-xl bg-white ring-1 ring-slate-300 text-sm font-semibold text-slate-700 no-underline hover:bg-slate-50">งานประมูล →</a>
        <a href="sales-pipeline.html" class="px-3.5 py-2 rounded-xl bg-white ring-1 ring-slate-300 text-sm font-semibold text-slate-700 no-underline hover:bg-slate-50">งานขายตรง →</a>
        <a href="weekly-report.html" class="px-3.5 py-2 rounded-xl bg-white ring-1 ring-slate-300 text-sm font-semibold text-slate-700 no-underline hover:bg-slate-50">รายงานกิจกรรมรายสัปดาห์ →</a>
      </div>
    </div>
  `,
};
