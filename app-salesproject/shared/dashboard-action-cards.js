/* ============================================================
   shared/dashboard-action-cards.js
   กล่อง "ต้องจัดการด่วน" + "รอดำเนินการ" ของหน้าภาพรวม (Action dashboard — ยืนยันจากผู้ใช้ 2026-12-14)
   ใช้ร่วมกันทุก role (dashboard-manager / dashboard-salesadmin / dashboard-sale) ให้หน้าตาเหมือนกัน

   แต่ละกล่อง: { kind: 'bid'|'deal'|'both', count, label, tone: 'red'|'amber'|undefined, href, adminOnly?, parts? }
     - href ว่าง = ดูอย่างเดียว (adminOnly = ขึ้นป้าย "งานธุรการ · ดูอย่างเดียว")
     - parts = [{ label, count, href }] — กล่องที่รวม 2 ประเภท (ประมูล + ขายตรง) กดแยกไปแต่ละหน้า
     - short / sub = ชื่อสั้น + บรรทัดรองในช่องเล็กบนมือถือ (ไม่ใส่ = ใช้ label / ประเภทงาน)

   จอมือถือ (< 640px — ยืนยันจากผู้ใช้ 2026-12-14): ผู้บริหารเปิดจากมือถือนอกออฟฟิศ ต้องเห็นทุกส่วนในจอแรก
     - ต้องจัดการด่วน = 3 ช่องในแถวเดียว / รอดำเนินการ = รายการแบบแถว (ชื่อซ้าย ตัวเลขขวา, 0 = สีเทากดไม่ได้)
     - จอคอม (sm ขึ้นไป) = กล่องแบบเดิม
   ============================================================ */
const DashboardActionCards = {
  props: {
    urgent:  { type: Array, default: () => [] },
    waiting: { type: Array, default: () => [] },
  },
  methods: {
    kindTextClass(kind) {
      if (kind === 'bid')  return 'text-purple-700';
      if (kind === 'deal') return 'text-cyan-800';
      return 'text-slate-500';
    },
    // ช่อง / แถวบนมือถือกดได้เมื่อมีลิงก์และมีงาน (0 = ไม่มีอะไรต้องเปิด)
    mobileTag(card) { return card.href && !card.parts && card.count ? 'a' : 'div'; },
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
    ringClass(card) {
      if (card.count && card.tone === 'red')   return 'ring-red-300';
      if (card.count && card.tone === 'amber') return 'ring-amber-300';
      return 'ring-slate-200';
    },
    // กล่องทั้งใบเป็นลิงก์ได้เมื่อมี href และไม่ได้แยกเป็น parts
    cardTag(card) { return card.href && !card.parts ? 'a' : 'div'; },
  },
  template: `
    <div>
      <!-- ===== จอมือถือ ===== -->
      <div class="sm:hidden">
        <template v-if="urgent.length">
          <div class="flex items-baseline gap-2 mb-2">
            <h2 class="text-lg font-bold text-slate-800">ต้องจัดการด่วน</h2>
            <span class="text-sm text-slate-500">ณ ตอนนี้</span>
          </div>
          <div class="grid gap-2 mb-5" :style="{ gridTemplateColumns: 'repeat(' + urgent.length + ', minmax(0, 1fr))' }">
            <component :is="mobileTag(c)" v-for="c in urgent" :key="c.label" :href="mobileTag(c) === 'a' ? c.href : undefined"
              class="flex flex-col items-center text-center bg-white rounded-xl px-1.5 py-3 ring-1 no-underline" :class="ringClass(c)">
              <div class="text-3xl font-black leading-none" :class="countClass(c)">{{ c.count }}</div>
              <div class="text-sm font-semibold text-slate-700 leading-tight mt-1.5">{{ c.short || c.label }}</div>
              <div class="text-[13px] leading-tight mt-0.5" :class="kindTextClass(c.kind)">{{ c.sub || kindLabel(c.kind) }}</div>
              <div v-if="c.parts" class="w-full mt-2 pt-1.5 border-t border-slate-100 space-y-1">
                <a v-for="p in c.parts" :key="p.label" :href="p.count ? p.href : undefined"
                  class="block text-[13px] font-semibold no-underline" :class="p.count ? 'text-teal-700' : 'text-slate-400'">{{ p.label }} {{ p.count }}<span v-if="p.count"> ›</span></a>
              </div>
            </component>
          </div>
        </template>

        <template v-if="waiting.length">
          <div class="flex items-baseline gap-2 mb-2">
            <h2 class="text-lg font-bold text-slate-800">รอดำเนินการ</h2>
            <span class="text-sm text-slate-500">ณ ตอนนี้</span>
          </div>
          <div class="bg-white rounded-xl ring-1 ring-slate-200 divide-y divide-slate-100 mb-5">
            <template v-for="c in waiting" :key="c.label">
              <component :is="mobileTag(c)" :href="mobileTag(c) === 'a' ? c.href : undefined"
                class="flex items-center justify-between gap-3 px-4 min-h-[52px] py-2 no-underline">
                <span class="text-base text-slate-700 leading-snug">{{ c.label }}
                  <span v-if="!c.href && !c.parts && c.adminOnly" class="block text-xs text-slate-400">งานธุรการ · ดูอย่างเดียว</span>
                </span>
                <span class="flex items-center gap-1 shrink-0 text-lg font-bold" :class="c.count ? 'text-slate-800' : 'text-slate-300'">
                  {{ c.count }}
                  <svg v-if="mobileTag(c) === 'a'" class="w-4 h-4 text-slate-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.2"><path stroke-linecap="round" stroke-linejoin="round" d="M9 5l7 7-7 7"/></svg>
                </span>
              </component>
              <component :is="p.count ? 'a' : 'div'" v-for="p in (c.parts || [])" :key="c.label + p.label" :href="p.count ? p.href : undefined"
                class="flex items-center justify-between gap-3 pl-8 pr-4 min-h-[44px] py-1.5 no-underline bg-slate-50/60">
                <span class="text-sm text-slate-600">{{ p.label }}</span>
                <span class="flex items-center gap-1 text-base font-bold" :class="p.count ? 'text-slate-800' : 'text-slate-300'">
                  {{ p.count }}
                  <svg v-if="p.count" class="w-4 h-4 text-slate-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.2"><path stroke-linecap="round" stroke-linejoin="round" d="M9 5l7 7-7 7"/></svg>
                </span>
              </component>
            </template>
          </div>
        </template>
      </div>

      <!-- ===== จอคอม (sm ขึ้นไป) — กล่องแบบเดิม ===== -->
      <div class="hidden sm:block">
      <!-- ต้องจัดการด่วน -->
      <template v-if="urgent.length">
        <div class="flex items-baseline gap-2 mb-2.5 flex-wrap">
          <h2 class="text-lg font-bold text-slate-800">ต้องจัดการด่วน</h2>
          <span class="text-sm text-slate-500">ณ ตอนนี้ · กดกล่องเพื่อเปิดรายการ</span>
        </div>
        <div class="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-6">
          <component :is="cardTag(c)" v-for="c in urgent" :key="c.label" :href="cardTag(c) === 'a' ? c.href : undefined"
            class="block bg-white rounded-2xl p-4 ring-1 no-underline" :class="[ringClass(c), cardTag(c) === 'a' ? 'hover:shadow-md transition-shadow' : '']">
            <span class="inline-block text-xs font-semibold px-2 py-0.5 rounded-full" :class="kindClass(c.kind)">{{ kindLabel(c.kind) }}</span>
            <div class="text-4xl font-black leading-none mt-2" :class="countClass(c)">{{ c.count }}</div>
            <div class="text-base font-semibold text-slate-700 mt-1.5">{{ c.label }}</div>
            <div v-if="c.parts" class="flex flex-wrap gap-x-4 gap-y-1 mt-2">
              <a v-for="p in c.parts" :key="p.label" :href="p.href" class="text-sm font-semibold text-teal-700 no-underline hover:underline">{{ p.label }} {{ p.count }} →</a>
            </div>
            <div v-else-if="c.href" class="text-sm font-semibold text-teal-700 mt-2">ดูรายการ →</div>
          </component>
        </div>
      </template>

      <!-- รอดำเนินการ -->
      <template v-if="waiting.length">
        <div class="flex items-baseline gap-2 mb-2.5 flex-wrap">
          <h2 class="text-lg font-bold text-slate-800">รอดำเนินการ</h2>
          <span class="text-sm text-slate-500">ณ ตอนนี้</span>
        </div>
        <div class="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-6">
          <component :is="cardTag(c)" v-for="c in waiting" :key="c.label" :href="cardTag(c) === 'a' ? c.href : undefined"
            class="block bg-white rounded-2xl p-4 ring-1 ring-slate-200 no-underline" :class="cardTag(c) === 'a' ? 'hover:shadow-md transition-shadow' : ''">
            <span class="inline-block text-xs font-semibold px-2 py-0.5 rounded-full" :class="kindClass(c.kind)">{{ kindLabel(c.kind) }}</span>
            <div class="text-3xl font-black leading-none mt-2" :class="c.count ? 'text-slate-800' : 'text-slate-300'">{{ c.count }}</div>
            <div class="text-sm font-semibold text-slate-600 mt-1.5">{{ c.label }}</div>
            <div v-if="c.parts" class="flex flex-wrap gap-x-3 gap-y-1 mt-1.5">
              <a v-for="p in c.parts" :key="p.label" :href="p.href" class="text-xs font-semibold text-teal-700 no-underline hover:underline">{{ p.label }} {{ p.count }} →</a>
            </div>
            <div v-if="!c.href && !c.parts && c.adminOnly" class="text-xs text-slate-400 mt-1">งานธุรการ · ดูอย่างเดียว</div>
          </component>
        </div>
      </template>
      </div>
    </div>
  `,
};
