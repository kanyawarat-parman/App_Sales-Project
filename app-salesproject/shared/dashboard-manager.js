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
  computed: {
    // หน้าคัดกรอง / มอบหมายประกาศ (bid_decision, announcements) เข้าได้เฉพาะธุรการ / admin
    //   หัวหน้า / ผู้บริหารเห็นตัวเลขอย่างเดียว (กล่องไม่มีลิงก์ + ป้าย "งานธุรการ") — ทดสอบแล้ว announcements.html ส่ง viewer กลับหน้าภาพรวม
    canOpenAnnouncements() { return this.role === 'admin'; },
    urgentCards() {
      const d = this.data || {};
      return [
        { kind: 'bid',  count: d.sla_breach ?? 0,       label: 'งานเลยกำหนด SLA',                       tone: 'red',   href: this.bidHref({ sla: 'over' }) },
        { kind: 'deal', count: d.followup_overdue ?? 0, label: 'ดีลเลยวันนัดติดตาม',                     tone: 'red',   href: this.dealHref({ quick: 'followup_overdue' }) },
        { kind: 'both', count: d.stale_deals ?? 0,      label: `ดีลไม่อัปเดตเกิน ${d.stale_days ?? 14} วัน`, tone: 'amber', href: 'weekly-report.html?tab=hygiene' },
      ];
    },
    waitingCards() {
      const d = this.data || {};
      return [
        { kind: 'bid',  count: d.pending_decision ?? 0, label: 'ประกาศวันนี้รอตัดสินใจ',   adminOnly: true,
          href: this.canOpenAnnouncements ? 'bid_decision.html?date=' + new Date().toLocaleDateString('sv-SE') : null },
        { kind: 'bid',  count: d.unassigned_count ?? 0, label: 'รอมอบหมาย (ยังไม่ปิดรับ)', adminOnly: true,
          href: this.canOpenAnnouncements ? 'announcements.html?unassigned=1' : null },
        { kind: 'bid',  count: d.awaiting_result ?? 0,  label: 'รอประกาศผล',               href: this.bidHref({ status: 'รอประกาศผล' }) },
        { kind: 'deal', count: d.quote_pending ?? 0,    label: 'คำขอใบเสนอราคารอออก',      href: 'quote-requests.html' },
      ];
    },
    followRows() { return this.data?.follow_up_table || []; },
  },
  methods: {
    ...SharedMethods,
    bidHref(params) { return 'bid-pipeline.html?' + new URLSearchParams(params).toString(); },
    dealHref(params) { return 'sales-pipeline.html?' + new URLSearchParams(params).toString(); },
    kindLabel(kind) { return kind === 'bid' ? 'งานประมูล' : kind === 'deal' ? 'งานขายตรง' : 'ประมูล + ขายตรง'; },
    kindClass(kind) {
      if (kind === 'bid')  return 'bg-purple-50 text-purple-700';
      if (kind === 'deal') return 'bg-cyan-50 text-cyan-800';
      return 'bg-slate-100 text-slate-600';
    },
    countClass(card) {
      if (!card.count) return 'text-slate-300';
      if (card.tone === 'red')   return 'text-red-600';
      if (card.tone === 'amber') return 'text-amber-600';
      return 'text-slate-800';
    },
  },
  template: `
    <div>
      <!-- ต้องจัดการด่วน -->
      <div class="flex items-baseline gap-2 mb-2.5 flex-wrap">
        <h2 class="text-lg font-bold text-slate-800">ต้องจัดการด่วน</h2>
        <span class="text-sm text-slate-500">ณ ตอนนี้ · กดกล่องเพื่อเปิดรายการ</span>
      </div>
      <div class="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-6">
        <a v-for="c in urgentCards" :key="c.label" :href="c.href"
          class="block bg-white rounded-2xl p-4 ring-1 no-underline hover:shadow-md transition-shadow"
          :class="c.count && c.tone === 'red' ? 'ring-red-300' : c.count && c.tone === 'amber' ? 'ring-amber-300' : 'ring-slate-200'">
          <span class="inline-block text-xs font-semibold px-2 py-0.5 rounded-full" :class="kindClass(c.kind)">{{ kindLabel(c.kind) }}</span>
          <div class="text-4xl font-black leading-none mt-2" :class="countClass(c)">{{ c.count }}</div>
          <div class="text-base font-semibold text-slate-700 mt-1.5">{{ c.label }}</div>
          <div class="text-sm font-semibold text-teal-700 mt-2">ดูรายการ →</div>
        </a>
      </div>

      <!-- รอดำเนินการ -->
      <div class="flex items-baseline gap-2 mb-2.5 flex-wrap">
        <h2 class="text-lg font-bold text-slate-800">รอดำเนินการ</h2>
        <span class="text-sm text-slate-500">ณ ตอนนี้</span>
      </div>
      <div class="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-6">
        <component :is="c.href ? 'a' : 'div'" v-for="c in waitingCards" :key="c.label" :href="c.href || undefined"
          class="block bg-white rounded-2xl p-4 ring-1 ring-slate-200 no-underline" :class="c.href ? 'hover:shadow-md transition-shadow' : ''">
          <span class="inline-block text-xs font-semibold px-2 py-0.5 rounded-full" :class="kindClass(c.kind)">{{ kindLabel(c.kind) }}</span>
          <div class="text-3xl font-black leading-none mt-2" :class="c.count ? 'text-slate-800' : 'text-slate-300'">{{ c.count }}</div>
          <div class="text-sm font-semibold text-slate-600 mt-1.5">{{ c.label }}</div>
          <div v-if="!c.href && c.adminOnly" class="text-xs text-slate-400 mt-1">งานธุรการ · ดูอย่างเดียว</div>
        </component>
      </div>

      <!-- ต้องตามใคร -->
      <div class="bg-white rounded-2xl ring-1 ring-slate-200 mb-6">
        <div class="px-5 py-4 border-b border-slate-100 flex items-baseline gap-2 flex-wrap">
          <h2 class="text-lg font-bold text-slate-800">ต้องตามใคร</h2>
          <span class="text-sm text-slate-500">เรียงจากงานค้างมากสุด · กดตัวเลขเพื่อเปิดรายการของคนนั้น</span>
        </div>
        <div v-if="!followRows.length" class="py-8 text-center text-slate-400">ยังไม่มีพนักงานขาย</div>
        <div v-else class="overflow-x-auto">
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

      <!-- ผลงานดูที่หน้าอื่น -->
      <div class="flex items-center gap-2 flex-wrap bg-slate-100 rounded-2xl px-4 py-3">
        <span class="text-base font-semibold text-slate-700 mr-auto">ดูผลงาน ยอดชนะ และ Win Rate</span>
        <a href="bid-pipeline.html" class="px-3.5 py-2 rounded-xl bg-white ring-1 ring-slate-300 text-sm font-semibold text-slate-700 no-underline hover:bg-slate-50">งานประมูล →</a>
        <a href="sales-pipeline.html" class="px-3.5 py-2 rounded-xl bg-white ring-1 ring-slate-300 text-sm font-semibold text-slate-700 no-underline hover:bg-slate-50">งานขายตรง →</a>
        <a href="weekly-report.html" class="px-3.5 py-2 rounded-xl bg-white ring-1 ring-slate-300 text-sm font-semibold text-slate-700 no-underline hover:bg-slate-50">รายงานกิจกรรมรายสัปดาห์ →</a>
      </div>
    </div>
  `,
};
