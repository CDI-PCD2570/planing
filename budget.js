// หน้าแรก, แผนยุทธศาสตร์, เป้าเบิกจ่ายตามแผน และงบ/การเบิกจ่ายรายกิจกรรม (ข้อมูลชุดนี้แยกจาก BPM)
const FY = 2570;
const BPM_LINK = 'https://bpm.cdd.go.th/n_bpm70/s_project_view_0.php?typeProject=1&groupId=806&priority=1';
const FY_MONTHS = ['ต.ค.', 'พ.ย.', 'ธ.ค.', 'ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.'];
const Q_ENDS = ['2026-12-31', '2027-03-31', '2027-06-30', '2027-09-30'];
const Q_STARTS = ['2026-10-01', '2027-01-01', '2027-04-01', '2027-07-01'];
const VERSIONS = { plan: 'แผนตั้งต้น (ข้อมูล ณ 14 ก.ย. 2569)', allocated: 'หลังปรับจัดสรร (แสดงไตรมาส 1–2)' };

let planItems = [];
let actBudgets = [];
let spends = []; // ยอดเบิกจ่ายงบยุทธศาสตร์ที่กรอกจากแบบฟอร์ม
let extrasState = 'loading'; // loading | ok | error
let planView = { version: 'plan', quarter: 0, search: '', closed: new Set(), sort: { key: '', dir: 1 } };
let targetQuarter = null;
let budgetPairs = [];

const num = (v) => Number(v) || 0;
const sumOf = (list) => list.reduce((a, b) => a + num(b), 0);
const money = (v) => num(v).toLocaleString('th-TH', { maximumFractionDigits: 2 });
const percent = (a, b) => (b ? ((a / b) * 100).toFixed(2) : '0.00');
const todayBkk = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Bangkok' });
const quarterNow = () => Math.max(0, Math.min(3, Q_STARTS.filter((d) => todayBkk() >= d).length - 1));
const INPUT = 'w-full border border-slate-300 rounded-lg px-2.5 py-1.5 text-sm disabled:bg-slate-100';
const CARD = 'bg-white rounded-xl border border-slate-200';

async function loadExtras() {
  try {
    const [p, a, d] = await Promise.all([
      sb.from('plan_items').select('*').eq('fiscal_year', FY).order('sort_order').order('id'),
      sb.from('activity_budgets').select('*').eq('fiscal_year', FY),
      sb.from('disbursements').select('*').eq('fiscal_year', FY).order('id'),
    ]);
    const failed = p.error || a.error || d.error;
    if (failed) throw failed;
    planItems = p.data || [];
    actBudgets = a.data || [];
    spends = d.data || [];
    extrasState = 'ok';
  } catch (err) {
    extrasState = 'error';
    toast(`โหลดข้อมูลงบประมาณไม่สำเร็จ: ${err.message || err}`, 'error');
  }
  renderTracking();
  renderExtras();
}

function renderExtras() {
  renderHome();
  renderTarget();
  renderPlan();
  renderBudgetSettings();
  renderCalendar();
  renderNoti();
  updateFormBudget('inline');
  updateFormBudget('modal');
}

/* ---------- หน้าแรก ---------- */
function renderHome() {
  const el = document.getElementById('home-cards');
  if (!el) return;
  const t = typeof bpmData !== 'undefined' && bpmData && bpmData.total;
  const card = (tag, attrs, icon, color, title, desc, foot) => `
    <${tag} ${attrs} class="group ${CARD} card-edge p-6 text-left flex flex-col gap-3 hover:shadow-lg hover:-translate-y-0.5 transition" style="--c:${color}">
      <span class="w-12 h-12 rounded-xl grid place-items-center text-white" style="background:${color}"><i data-lucide="${icon}" class="w-6 h-6"></i></span>
      <span class="text-lg font-bold text-navy-900">${title}</span>
      <span class="text-sm text-slate-500 leading-relaxed">${desc}</span>
      <span class="mt-auto pt-2 text-sm font-semibold text-teal-700">${foot} →</span>
    </${tag}>`;
  el.innerHTML =
    card('button', 'type="button" onclick="switchTab(\'form\')"', 'file-plus-2', '#0f766e', 'กรอกแบบฟอร์ม', 'รายงานผลความคืบหน้าโครงการและกิจกรรม', 'ไปหน้ากรอกแบบฟอร์ม') +
    card('button', 'type="button" onclick="switchTab(\'tracking\')"', 'clipboard-list', '#1e40af', 'ติดตามความคืบหน้า', 'ดูสถานะ ขั้นตอน และงบประมาณของแต่ละรายการ', 'ไปหน้าติดตามความคืบหน้า') +
    card('button', 'type="button" onclick="switchTab(\'bpm\')"', 'receipt', '#7c3aed', 'งบประมาณและการเบิกจ่าย (จาก BPM)',
      t ? `งบ ${money(t.budget)} บาท · เบิกจ่ายแล้ว ${percent(t.bpm, t.budget)}%` : 'สรุปงบประมาณและการเบิกจ่ายที่ดึงจาก BPM', 'ดูสรุปในเว็บนี้') +
    card('a', `href="${BPM_LINK}" target="_blank" rel="noopener noreferrer"`, 'landmark', '#0f294a', 'ข้อมูล BPM',
      'ระบบ BPM ของกรมการพัฒนาชุมชน (เว็บภายนอก)', 'เปิดระบบ BPM (หน้าต่างใหม่)');
  if (window.lucide) lucide.createIcons();
}

/* ---------- เป้าเบิกจ่ายตามแผนยุทธศาสตร์ ---------- */
function renderTarget() {
  const el = document.getElementById('dash-target');
  if (!el) return;
  const head = (note) => `<div class="px-5 py-3.5 border-b border-slate-100">
    <h4 class="text-sm sm:text-base font-bold text-navy-900">ความคืบหน้าการเบิกจ่ายตามเป้าหมาย ปีงบประมาณ ${FY} (งบประมาณแผนยุทธศาสตร์)</h4>
    <p class="text-xs text-slate-500">${note}</p></div>`;
  if (extrasState !== 'ok') { el.innerHTML = head(extrasState === 'loading' ? 'กำลังโหลด...' : 'โหลดข้อมูลไม่สำเร็จ'); return; }
  const tree = planTree('plan');
  const total = sumOf(tree.map((n) => n.budget));
  if (!total) { el.innerHTML = head('ยังไม่มีข้อมูลแผน'); return; }

  const now = quarterNow();
  const i = targetQuarter ?? now;
  const goalAmt = sumOf(tree.flatMap((n) => n.months.slice(0, (i + 1) * 3)));
  const done = spends.filter((x) => x.spent_on <= Q_ENDS[i]);
  const actual = sumOf(done.map((x) => x.amount));
  const gap = Math.max(0, goalAmt - actual);
  const days = Math.round((new Date(Q_ENDS[i]) - new Date(todayBkk())) / 86400000);
  const time = days > 0 ? `เหลืออีก ${days} วันถึงสิ้นไตรมาส` : days === 0 ? 'วันนี้เป็นวันสุดท้ายของไตรมาส' : 'สิ้นสุดไตรมาสแล้ว';
  const pairs = catalog.flatMap((c) => c.activities.map((activity) => [c.project, activity]));
  const filled = pairs.filter(([p, a]) => findBudget(p, a)).length;

  const tabs = [0, 1, 2, 3].map((q) => `<button type="button" onclick="pickTargetQuarter(${q})"
    class="px-3 py-1.5 rounded-lg text-xs font-semibold ${q === i ? 'bg-navy-900 text-white' : 'bg-slate-100 text-slate-600'}">ไตรมาส ${q + 1}${q === now ? ' (ปัจจุบัน)' : ''}</button>`).join('');
  const tile = (label, big, small, cls = 'text-navy-900') => `<div class="p-3.5 rounded-xl border border-slate-200 bg-slate-50">
    <p class="text-xs text-slate-500">${label}</p><p class="text-xl font-bold tabular-nums ${cls}">${big}</p><p class="text-[11px] text-slate-500 tabular-nums">${small}</p></div>`;

  el.innerHTML = head(`เป้าหมายและงบตามแผนการปฏิบัติงานและแผนการใช้จ่าย · ยอดเบิกจ่ายจากแบบฟอร์ม · ${time}`) + `
    <div class="p-4 space-y-3">
      <div class="no-print flex flex-wrap gap-2">${tabs}</div>
      <div class="grid grid-cols-2 xl:grid-cols-4 gap-3">
        ${tile(`เป้าหมายสะสมถึงไตรมาส ${i + 1}`, `${percent(goalAmt, total)}%`, `${money(goalAmt)} บาท จากงบ ${money(total)}`)}
        ${tile('เบิกจ่ายแล้ว', `${percent(actual, total)}%`, `${money(actual)} บาท (${done.length} รายการ)`, 'text-teal-700')}
        ${tile('ต้องเบิกอีกจึงครบเป้า', `${percent(gap, total)}%`, `${money(gap)} บาท${gap && days > 0 ? ` · เฉลี่ยวันละ ${money(Math.ceil(gap / days))}` : ''}`, gap ? 'text-rose-600' : 'text-teal-700')}
        ${tile('ทำได้เทียบเป้าไตรมาส', `${percent(actual, goalAmt)}%`, `งบทั้งปีคงเหลือ ${money(total - actual)} บาท`, actual >= goalAmt ? 'text-teal-700' : 'text-amber-600')}
      </div>
      <div>
        <div class="relative h-3 rounded-full bg-slate-200 overflow-hidden">
          <div class="absolute inset-y-0 left-0 bg-teal-600" style="width:${Math.min(100, (actual / total) * 100)}%"></div>
          <div class="absolute inset-y-0 w-0.5 bg-rose-600" style="left:${Math.min(99.5, (goalAmt / total) * 100)}%"></div>
        </div>
        <p class="text-[11px] text-slate-500 mt-1">แถบเขียว = เบิกแล้ว · เส้นแดง = เป้าหมาย · เจ้าหน้าที่กรอกงบรายกิจกรรมแล้ว ${filled} จาก ${pairs.length} รายการ</p>
      </div>
    </div>`;
}
function pickTargetQuarter(q) { targetQuarter = q; renderTarget(); }

/* ---------- แผนยุทธศาสตร์ ---------- */
// รวมรายการหลักกับรายการย่อย ยอดของรายการหลักคำนวณจากรายการย่อยเสมอ
function planTree(version) {
  const tree = [];
  planItems.filter((x) => x.version === version).forEach((x) => {
    if (x.level === 2 && tree.length) tree[tree.length - 1].kids.push(x);
    else tree.push({ ...x, kids: [] });
  });
  tree.forEach((n) => {
    if (!n.kids.length) return;
    n.budget = sumOf(n.kids.map((k) => k.budget));
    n.months = FY_MONTHS.map((_, m) => sumOf(n.kids.map((k) => k.months[m])));
  });
  return tree;
}
const quarterSum = (x, q) => sumOf(x.months.slice(q * 3, q * 3 + 3));

function renderPlan() {
  const el = document.getElementById('plan-body');
  if (!el) return;
  if (extrasState !== 'ok') {
    el.innerHTML = `<p class="${CARD} p-8 text-center text-sm text-slate-500">${extrasState === 'loading' ? 'กำลังโหลดแผน...' : 'โหลดแผนไม่สำเร็จ ลองรีเฟรชหน้าเว็บ'}</p>`;
    return;
  }
  const tree = planTree(planView.version);
  const total = sumOf(tree.map((n) => n.budget));
  const qTotals = [0, 1, 2, 3].map((q) => sumOf(tree.map((n) => quarterSum(n, q))));
  const sel = planView.quarter; // 0 = ทั้งปี
  const search = planView.search.trim().toLowerCase();
  const inQuarter = (x) => !sel || quarterSum(x, sel - 1) > 0 || x.quarter_targets[sel - 1];
  const rows = [];
  tree.forEach((n) => {
    const own = !search || n.name.toLowerCase().includes(search);
    const kids = n.kids.filter((k) => inQuarter(k) && (own || k.name.toLowerCase().includes(search)));
    if ((own && inQuarter(n)) || kids.length) rows.push({ node: n, kids });
  });

  const stat = (q, label, value) => `<button type="button" onclick="setPlan('quarter',${q})"
    class="text-left p-3.5 rounded-xl border ${sel === q ? 'border-teal-600 bg-teal-50' : 'border-slate-200 bg-white'}">
    <span class="block text-xs text-slate-500">${label}</span>
    <span class="block text-lg font-bold text-navy-900 tabular-nums">${money(value)}</span>
    <span class="block text-[11px] text-teal-700 tabular-nums">${percent(value, total)}%</span></button>`;

  const cols = sel
    ? [0, 1, 2].map((m) => ({ label: FY_MONTHS[(sel - 1) * 3 + m], get: (x) => x.months[(sel - 1) * 3 + m] })).concat({ label: `รวมไตรมาส ${sel}`, get: (x) => quarterSum(x, sel - 1) })
    : [0, 1, 2, 3].map((q) => ({ label: `ไตรมาส ${q + 1}`, get: (x) => quarterSum(x, q) }));
  const cell = (v) => (num(v) ? money(v) : '<span class="text-slate-300">–</span>');
  const warn = (x) => (Math.abs(sumOf(x.months) - num(x.budget)) >= 1 && (planView.version === 'allocated')
    ? `<span class="block text-[11px] text-amber-600">แผนรายเดือนรวม ${money(sumOf(x.months))} ไม่เท่างบ</span>` : '');
  const meta = (x) => [x.owner && `หน่วยดำเนินการ ${esc(x.owner)}`, x.note && esc(x.note)].filter(Boolean).join(' · ');
  const staff = (x, parent) => (isStaff ? `<span class="no-print whitespace-nowrap">
    <button type="button" onclick="openPlanModal(${x.id})" class="text-xs text-navy-800 underline">แก้ไข</button>
    ${parent ? `<button type="button" onclick="openPlanModal(null,${x.id})" class="text-xs text-teal-700 underline ml-2">+ ย่อย</button>` : ''}</span>` : '');
  const targetText = (x) => (sel ? x.quarter_targets[sel - 1] : x.target);

  // เรียงรายการหลัก และรายการย่อยภายในกลุ่มเดียวกัน (กดครั้งที่ 3 กลับลำดับตามแผน)
  const columns = [
    { key: 'name', label: 'โครงการ / กิจกรรม', get: (x) => x.name },
    { key: 'target', label: 'เป้าหมาย', get: (x) => parseFloat(String(targetText(x) || '').replace(/,/g, '')) },
    { key: 'budget', label: 'งบประมาณ', get: (x) => num(x.budget) },
    ...cols.map((c, i) => ({ key: `c${i}`, label: c.label, get: (x) => num(c.get(x)) })),
  ];
  const { key: sortKey, dir } = planView.sort;
  const column = columns.find((c) => c.key === sortKey);
  if (column) {
    const compare = (a, b) => {
      const x = column.get(a);
      const y = column.get(b);
      if (typeof x === 'string') return x.localeCompare(y, 'th', { numeric: true }) * dir;
      if (Number.isNaN(x) || Number.isNaN(y)) return Number.isNaN(x) - Number.isNaN(y); // ไม่มีตัวเลขอยู่ท้าย
      return (x - y) * dir;
    };
    rows.sort((a, b) => compare(a.node, b.node));
    rows.forEach((r) => r.kids.sort(compare));
  }
  const sortButton = (c, cls) => {
    const on = c.key === sortKey;
    return `<button type="button" onclick="setPlanSort('${c.key}')" title="เรียงตาม${c.label}" class="${cls}">${c.label} <span class="${on ? '' : 'opacity-50'}" aria-hidden="true">${on ? (dir === 1 ? '↑' : '↓') : '↕'}</span></button>`;
  };
  const th = (c, align) => `<th class="py-3 px-2 ${align} whitespace-nowrap"${c.key === sortKey ? ` aria-sort="${dir === 1 ? 'ascending' : 'descending'}"` : ''}>${sortButton(c, `min-h-[28px] hover:text-teal-300 ${c.key === sortKey ? 'text-teal-300' : ''}`)}</th>`;

  const tr = (x, isKid, hasKids) => `
    <tr class="${isKid ? 'bg-white' : 'bg-slate-50/70'} align-top">
      <td class="py-2.5 px-3 ${isKid ? 'pl-9' : ''} min-w-[320px]">
        <div class="flex gap-1.5">
          ${hasKids ? `<button type="button" onclick="togglePlan(${x.id})" aria-label="เปิดหรือปิดรายการย่อย" class="shrink-0 w-5 text-slate-500">${planView.closed.has(x.id) ? '▸' : '▾'}</button>` : ''}
          <div><span class="${isKid ? 'text-slate-700' : 'font-semibold text-navy-900'}">${esc(x.name)}</span>
            <span class="block text-[11px] text-slate-400">${meta(x)}</span>${warn(x)}${staff(x, !isKid)}</div>
        </div>
      </td>
      <td class="py-2.5 px-2 text-xs text-slate-500 whitespace-nowrap">${esc(targetText(x)) || '–'}<span class="block text-[11px]">${esc(x.unit)}</span></td>
      <td class="py-2.5 px-2 text-right font-semibold text-navy-900 tabular-nums">${cell(x.budget)}</td>
      ${cols.map((c) => `<td class="py-2.5 px-2 text-right tabular-nums">${cell(c.get(x))}</td>`).join('')}
    </tr>`;
  const table = rows.map(({ node, kids }) => tr(node, false, node.kids.length > 0) +
    (planView.closed.has(node.id) && !search ? '' : kids.map((k) => tr(k, true, false)).join(''))).join('');

  const mobileItem = (x, isKid) => `
    <div class="p-3 ${isKid ? 'pl-6 border-l-4 border-teal-100' : ''}">
      <p class="text-sm ${isKid ? 'text-slate-700' : 'font-semibold text-navy-900'}">${esc(x.name)}</p>
      <p class="text-[11px] text-slate-400">${[targetText(x) && `เป้าหมาย ${esc(targetText(x))} ${esc(x.unit)}`, meta(x)].filter(Boolean).join(' · ')}</p>
      <p class="text-sm font-bold text-navy-900 tabular-nums mt-1">${money(x.budget)} บาท</p>
      <div class="grid grid-cols-4 gap-1 mt-1">${cols.map((c) => `<div class="rounded-lg bg-slate-50 px-1 py-1 text-center">
        <span class="block text-[10px] text-slate-500">${c.label.replace('รวมไตรมาส', 'รวม Q')}</span><span class="block text-[11px] tabular-nums">${cell(c.get(x))}</span></div>`).join('')}</div>
      ${warn(x)}${staff(x, !isKid)}
    </div>`;

  el.innerHTML = `
    <div class="grid grid-cols-2 lg:grid-cols-5 gap-3">
      ${stat(0, 'งบประมาณรวมทั้งปี', total)}
      ${qTotals.map((v, q) => stat(q + 1, `ไตรมาส ${q + 1} (${FY_MONTHS[q * 3]}–${FY_MONTHS[q * 3 + 2]})`, v)).join('')}
    </div>
    <div class="${CARD} overflow-clip">
      ${!rows.length ? '<p class="p-8 text-center text-sm text-slate-500">ไม่พบรายการที่ตรงเงื่อนไข</p>' : `
      <div class="hidden lg:block table-scroll">
        <table class="w-full text-sm border-collapse">
          <thead><tr class="bg-navy-950 text-white text-xs">
            ${columns.map((c, i) => th(c, i < 2 ? 'text-left' : 'text-right')).join('')}
          </tr></thead>
          <tbody class="divide-y divide-slate-100">${table}</tbody>
          <tfoot><tr class="bg-teal-50 font-bold text-navy-900">
            <td class="py-3 px-3" colspan="2">รวมทั้งสิ้น (ทุกรายการ)</td><td class="py-3 px-2 text-right tabular-nums">${money(total)}</td>
            ${cols.map((c) => `<td class="py-3 px-2 text-right tabular-nums">${money(sumOf(tree.map((n) => c.get(n))))}</td>`).join('')}
          </tr></tfoot>
        </table>
      </div>
      <div class="lg:hidden sticky top-[53px] z-20 bg-navy-950 px-2 py-2 flex gap-1.5 overflow-x-auto">
        ${columns.map((c) => sortButton(c, `shrink-0 px-3 min-h-[32px] rounded-full text-xs whitespace-nowrap ${c.key === sortKey ? 'bg-teal-600 text-white font-semibold' : 'bg-white/10 text-slate-200'}`)).join('')}
      </div>
      <div class="lg:hidden divide-y divide-slate-100">${rows.map(({ node, kids }) => mobileItem(node, false) + kids.map((k) => mobileItem(k, true)).join('')).join('')}</div>`}
    </div>`;
}
function setPlan(key, value) {
  planView[key] = value;
  if (key === 'version') planView.quarter = 0;
  // คอลัมน์รายไตรมาส/รายเดือนเปลี่ยนความหมายเมื่อสลับมุมมอง
  if ((key === 'version' || key === 'quarter') && planView.sort.key.startsWith('c')) planView.sort = { key: '', dir: 1 };
  renderPlan();
}
function setPlanSort(key) {
  const s = planView.sort;
  planView.sort = s.key !== key ? { key, dir: 1 } : s.dir === 1 ? { key, dir: -1 } : { key: '', dir: 1 };
  const box = document.querySelector('#plan-body .table-scroll');
  const left = box ? box.scrollLeft : 0;
  renderPlan();
  const next = document.querySelector('#plan-body .table-scroll');
  if (next) next.scrollLeft = left;
}
function togglePlan(id) {
  if (planView.closed.has(id)) planView.closed.delete(id); else planView.closed.add(id);
  renderPlan();
}

/* ---------- หน้าต่างกรอกข้อมูล ---------- */
function budgetModal(title, body, onSave, onDelete) {
  let box = document.getElementById('budget-modal');
  if (!box) {
    box = document.createElement('div');
    box.id = 'budget-modal';
    document.body.appendChild(box);
  }
  box.className = 'no-print fixed inset-0 z-[55] flex items-center justify-center p-3 bg-navy-950/60';
  box.innerHTML = `<form class="bg-white rounded-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden shadow-2xl">
    <div class="bg-navy-900 text-white px-5 py-3.5 font-bold text-sm">${esc(title)}</div>
    <div class="p-5 overflow-y-auto space-y-3 text-sm">${body}</div>
    <div class="bg-slate-50 border-t border-slate-200 px-5 py-3 flex justify-between gap-2">
      <span>${onDelete ? '<button type="button" data-del class="text-xs text-rose-600 font-semibold">ลบรายการ</button>' : ''}</span>
      <span class="flex gap-2"><button type="button" data-cancel class="px-4 py-1.5 border bg-white rounded-xl text-xs">ยกเลิก</button>
      <button class="px-4 py-1.5 bg-navy-900 text-white rounded-xl text-xs font-semibold">บันทึก</button></span>
    </div></form>`;
  const form = box.querySelector('form');
  const close = () => { box.className = 'hidden'; box.innerHTML = ''; };
  box.querySelector('[data-cancel]').onclick = close;
  if (onDelete) box.querySelector('[data-del]').onclick = async () => { if (await onDelete()) close(); };
  form.onsubmit = async (e) => {
    e.preventDefault();
    const button = e.submitter;
    if (button) button.disabled = true;
    if (await onSave(form)) close();
    else if (button) button.disabled = false;
  };
  return form;
}
const field = (label, name, value, attrs = '') => `<label class="block"><span class="text-xs text-slate-500">${label}</span>
  <input name="${name}" value="${esc(value)}" class="${INPUT}" ${attrs}></label>`;
const moneyField = (label, name, value, attrs = '') => field(label, name, value, `type="number" min="0" step="0.01" ${attrs}`);

function openPlanModal(id, parentId) {
  const item = id ? planItems.find((x) => x.id === id) : null;
  const parent = parentId ? planItems.find((x) => x.id === parentId) : null;
  const version = item ? item.version : planView.version;
  const kids = item ? (planTree(version).find((n) => n.id === item.id)?.kids || []) : [];
  const x = item || { name: '', unit: '', target: '', budget: 0, months: Array(12).fill(0), quarter_targets: ['', '', '', ''], owner: '', note: '' };
  const lock = kids.length ? 'disabled' : '';
  const body = `
    ${field('ชื่อโครงการ / กิจกรรม', 'name', x.name, 'required maxlength="600"')}
    <div class="grid grid-cols-3 gap-2">${field('หน่วยนับ', 'unit', x.unit)}${field('เป้าหมายรวม', 'target', x.target)}${field('หน่วยดำเนินการ', 'owner', x.owner)}</div>
    ${kids.length ? '<p class="text-xs text-amber-600">ยอดเงินของรายการนี้คำนวณจากรายการย่อย จึงแก้ที่รายการย่อย</p>' : ''}
    ${moneyField('งบประมาณ (บาท)', 'budget', kids.length ? sumOf(kids.map((k) => k.budget)) : x.budget, lock)}
    <p class="text-xs font-semibold text-navy-900">แผนการใช้จ่ายรายเดือน (บาท)</p>
    <div class="grid grid-cols-3 sm:grid-cols-6 gap-2">${FY_MONTHS.map((m, i) => moneyField(m, `m${i}`, kids.length ? sumOf(kids.map((k) => k.months[i])) : x.months[i], lock)).join('')}</div>
    <p class="text-xs font-semibold text-navy-900">เป้าหมายรายไตรมาส</p>
    <div class="grid grid-cols-4 gap-2">${[0, 1, 2, 3].map((q) => field(`ไตรมาส ${q + 1}`, `t${q}`, x.quarter_targets[q])).join('')}</div>
    ${kids.length || version !== 'plan' ? '' : `<p class="text-xs font-semibold text-navy-900">วันดำเนินงานจริง (ใช้แสดงในปฏิทินและแจ้งเตือน)</p>
    <div class="grid grid-cols-2 gap-2">${field('วันเริ่ม', 'start_date', x.start_date || '', 'type="date"')}${field('วันสิ้นสุด (ไม่บังคับ)', 'end_date', x.end_date || '', 'type="date"')}</div>`}
    ${field('หมายเหตุ', 'note', x.note)}`;

  const save = async (f) => {
    const v = (n) => f.elements[n].value.trim();
    const row = { name: v('name'), unit: v('unit'), target: v('target'), owner: v('owner'), note: v('note'),
      quarter_targets: [0, 1, 2, 3].map((q) => v(`t${q}`)), updated_at: new Date().toISOString() };
    if (!kids.length) Object.assign(row, { budget: num(v('budget')), months: FY_MONTHS.map((_, i) => num(v(`m${i}`))) });
    if (f.elements.start_date) {
      const start = v('start_date') || null;
      const end = v('end_date') || null;
      if (end && (!start || end < start)) { toast('กรุณาตรวจวันเริ่มและวันสิ้นสุด', 'error'); return false; }
      Object.assign(row, { start_date: start, end_date: end });
    }
    let query;
    if (item) query = sb.from('plan_items').update(row).eq('id', item.id);
    else {
      const all = planItems.filter((p) => p.version === version);
      let order = Math.max(0, ...all.map((p) => p.sort_order)) + 1;
      if (parent) {
        const node = planTree(version).find((n) => n.id === parent.id);
        order = node.kids.length ? node.kids[node.kids.length - 1].sort_order : parent.sort_order;
      }
      query = sb.from('plan_items').insert({ ...row, fiscal_year: FY, version, level: parent ? 2 : 1, sort_order: order });
    }
    const { error } = await query.select().single();
    if (error) { toast(`บันทึกไม่สำเร็จ: ${error.message}`, 'error'); return false; }
    toast('บันทึกแผนแล้ว');
    await loadExtras();
    return true;
  };
  const remove = item && !kids.length ? async () => {
    if (!confirm(`ลบ "${item.name}" ออกจากแผน?`)) return false;
    const { data, error } = await sb.from('plan_items').delete().eq('id', item.id).select();
    if (error || !data.length) { toast(`ลบไม่สำเร็จ: ${error ? error.message : 'ไม่มีสิทธิ์'}`, 'error'); return false; }
    toast('ลบรายการแล้ว');
    await loadExtras();
    return true;
  } : null;
  budgetModal(item ? 'แก้ไขรายการแผน' : parent ? `เพิ่มรายการย่อยของ ${parent.name}` : 'เพิ่มรายการแผน', body, save, remove);
}

/* ---------- งบรายโครงการ / กิจกรรม ---------- */
const findBudget = (project, activity) => actBudgets.find((b) => b.project === project && b.activity === activity);
const spendsOf = (project, activity) => spends.filter((x) => x.project === project && x.activity === activity);
const spentOf = (project, activity) => sumOf(spendsOf(project, activity).map((x) => x.amount));
const thDate = (d) => new Date(`${d}T00:00:00`).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: '2-digit' });

function budgetFigures(project, activity) {
  const b = findBudget(project, activity);
  if (!b) return { budget: null, spent: null, left: null };
  const spent = spentOf(project, activity);
  return { budget: num(b.budget), spent, left: num(b.budget) - spent };
}

function budgetLine(project, activity) {
  const b = findBudget(project, activity);
  if (!b) return '';
  const used = spentOf(project, activity);
  return `<div class="text-[11px] text-navy-800 tabular-nums mt-0.5">งบยุทธศาสตร์ ${money(b.budget)} · เบิก ${money(used)} · เหลือ ${money(num(b.budget) - used)}</div>`;
}

function budgetIndex(project, activity) {
  let i = budgetPairs.findIndex((p) => p.project === project && p.activity === activity);
  if (i < 0) i = budgetPairs.push({ project, activity }) - 1;
  return i;
}

function spendList(list, withName) {
  if (!list.length) return '<p class="text-xs text-slate-500">ยังไม่มีการเบิกจ่าย</p>';
  return `<div class="divide-y divide-slate-100 border border-slate-200 rounded-lg">${list.slice().reverse().map((x) => `
    <div class="px-3 py-1.5 flex justify-between items-center gap-3 text-xs">
      <span class="min-w-0">${withName ? `<span class="block font-semibold text-navy-900">${esc(x.project)}</span><span class="block text-teal-700">${esc(x.activity)}</span>` : ''}
        <span class="text-slate-500">${thDate(x.spent_on)}${x.note ? ` · ${esc(x.note)}` : ''}</span></span>
      <span class="shrink-0 tabular-nums font-semibold">${money(x.amount)}
        ${isStaff ? `<button type="button" onclick="deleteSpend(${x.id})" class="no-print ml-2 text-rose-600 underline font-normal">ลบ</button>` : ''}</span>
    </div>`).join('')}</div>`;
}

async function deleteSpend(id) {
  const x = spends.find((y) => y.id === id);
  if (!x || !confirm(`ลบยอดเบิกจ่าย ${money(x.amount)} บาท?`)) return;
  const { data, error } = await sb.from('disbursements').delete().eq('id', id).select();
  if (error || !data.length) return toast(`ลบไม่สำเร็จ: ${error ? error.message : 'ไม่มีสิทธิ์'}`, 'error');
  closeEl('detail-modal');
  toast('ลบยอดเบิกจ่ายแล้ว');
  await loadExtras();
}

function budgetBlock(project, activity) {
  const b = findBudget(project, activity);
  const edit = isStaff ? `<button type="button" onclick="closeEl('detail-modal');openBudgetModal(${budgetIndex(project, activity)})"
    class="no-print text-xs text-navy-800 underline">${b ? 'แก้ไขงบประมาณ' : 'กรอกงบประมาณ'}</button>` : '';
  const item = (label, v) => `<div><span class="text-xs text-slate-500 block">${label}</span><strong class="tabular-nums">${v}</strong></div>`;
  const used = spentOf(project, activity);
  return `<div class="p-3.5 border border-slate-200 rounded-xl space-y-2">
    <div class="flex justify-between items-center"><h4 class="font-bold text-xs text-navy-900">งบประมาณแผนยุทธศาสตร์</h4>${edit}</div>
    ${b ? `<div class="grid grid-cols-3 gap-2">${item('งบที่ได้รับ', money(b.budget))}${item('เบิกจ่ายแล้ว', `${money(used)} (${percent(used, num(b.budget))}%)`)}${item('คงเหลือ', money(num(b.budget) - used))}</div>
      ${spendList(spendsOf(project, activity))}`
    : '<p class="text-xs text-slate-500">เจ้าหน้าที่ยังไม่ได้กรอกงบประมาณ</p>'}
  </div>`;
}

/* ---------- ช่องเบิกจ่ายในแบบฟอร์ม ---------- */
function formPair(prefix) {
  const title = document.getElementById(`${prefix}-title`);
  const act = document.getElementById(`${prefix}-act`);
  return title && act ? [title.value, act.value] : null;
}

// ปรับเฉพาะตัวเลขแสดงผล ไม่ล้างค่าที่ผู้ใช้กำลังพิมพ์
function updateFormBudget(prefix) {
  const info = document.getElementById(`${prefix}-budget-info`);
  const input = document.getElementById(`${prefix}-spend`);
  const pair = formPair(prefix);
  if (!info || !input || !pair) return;
  const b = findBudget(...pair);
  const used = spentOf(...pair);
  const left = b ? num(b.budget) - used : 0;
  input.disabled = !b || left <= 0;
  if (b && left > 0) input.max = left.toFixed(2); else { input.removeAttribute('max'); input.value = ''; }
  const item = (label, v, cls = 'text-navy-900') => `<div><span class="block text-xs text-slate-500">${label}</span><strong class="tabular-nums ${cls}">${v}</strong></div>`;
  info.innerHTML = b
    ? `<div class="grid grid-cols-3 gap-2">${item('งบที่เจ้าหน้าที่กรอก', money(b.budget))}${item('เบิกจ่ายแล้ว', money(used))}${item('คงเหลือ', money(left), left > 0 ? 'text-teal-700' : 'text-rose-600')}</div>`
    : `<p class="text-xs text-slate-500">${extrasState === 'loading' ? 'กำลังโหลดงบประมาณ...' : 'เจ้าหน้าที่ยังไม่ได้กรอกงบประมาณของรายการนี้ จึงยังกรอกยอดเบิกจ่ายไม่ได้'}</p>`;
}

function renderBudgetSettings() {
  const el = document.getElementById('set-budgets');
  if (!el) return;
  if (!isStaff) { el.innerHTML = ''; return; }
  const pairs = catalog.flatMap((c) => c.activities.map((activity) => ({ project: c.project, activity })));
  el.innerHTML = `<div class="${CARD} overflow-hidden">
    <div class="px-5 py-3.5 border-b border-slate-100"><h3 class="text-base font-bold text-navy-900">งบประมาณรายโครงการ / กิจกรรม</h3>
      <p class="text-xs text-slate-500">กรอกแล้ว ${pairs.filter((p) => findBudget(p.project, p.activity)).length} จาก ${pairs.length} รายการ</p></div>
    <div class="divide-y divide-slate-100 max-h-[480px] overflow-y-auto">${pairs.map((p) => `
      <div class="px-5 py-2.5 flex justify-between items-center gap-3">
        <div class="min-w-0"><p class="text-sm font-semibold text-navy-900">${esc(p.project)}</p>
          <p class="text-xs text-teal-700">${esc(p.activity)}</p>${budgetLine(p.project, p.activity)}</div>
        <button type="button" onclick="openBudgetModal(${budgetIndex(p.project, p.activity)})"
          class="shrink-0 px-3 py-1.5 rounded-lg text-xs font-semibold ${findBudget(p.project, p.activity) ? 'bg-slate-100 text-navy-900' : 'bg-navy-900 text-white'}">
          ${findBudget(p.project, p.activity) ? 'แก้ไข' : 'กรอกงบ'}</button>
      </div>`).join('')}</div></div>
    <div class="${CARD} mt-5 p-5 space-y-2"><h3 class="text-base font-bold text-navy-900">ยอดเบิกจ่ายที่กรอกจากแบบฟอร์ม (${spends.length})</h3>
      <p class="text-xs text-slate-500">ตรวจและลบรายการที่กรอกผิดได้ที่นี่</p>
      <div class="max-h-[360px] overflow-y-auto">${spendList(spends, true)}</div></div>`;
}

const normName = (v) => String(v).toLowerCase().replace(/&/g, 'and').replace(/^[\d.\s]+/, '').replace(/[^a-z0-9ก-๙]/g, '');

// รายการแผนที่ชื่อตรงหรือใกล้เคียงกับโครงการ/กิจกรรม
function guessPlanItem(project, activity) {
  const want = normName(activity === DEFAULT_ACT ? project : activity);
  const items = planItems.filter((x) => x.version === 'plan');
  return items.find((x) => normName(x.name) === want)
    || items.find((x) => want.length >= 12 && (normName(x.name).includes(want) || want.includes(normName(x.name))));
}

function openBudgetModal(index) {
  if (!isStaff) return;
  const { project, activity } = budgetPairs[index];
  const b = findBudget(project, activity);
  const guess = b ? null : guessPlanItem(project, activity);
  const selected = b ? b.plan_item_id : guess && guess.id;
  const options = planTree('plan').flatMap((n) => [n, ...n.kids.map((k) => ({ ...k, child: true }))]);
  const body = `
    <p class="text-sm font-semibold text-navy-900">${esc(project)}<span class="block text-xs text-teal-700">${esc(activity)}</span></p>
    <label class="block"><span class="text-xs text-slate-500">รายการในแผนยุทธศาสตร์ (เลือกแล้วระบบเติมงบตามแผน)</span>
      <select name="plan_item_id" required class="${INPUT}"><option value="">-- เลือกรายการในแผน --</option>
      ${options.map((o) => `<option value="${o.id}" ${o.id === selected ? 'selected' : ''}>${o.child ? '— ' : ''}${esc(o.name.slice(0, 90))} (${money(o.budget)})</option>`).join('')}
      </select></label>
    ${moneyField('งบประมาณของรายการนี้ (บาท)', 'budget', b ? b.budget : guess ? guess.budget : '', 'required')}
    ${field('หมายเหตุ', 'note', b ? b.note : '', 'maxlength="1000"')}`;
  const save = async (f) => {
    const v = (n) => f.elements[n].value.trim();
    const row = { fiscal_year: FY, project, activity, plan_item_id: Number(v('plan_item_id')), budget: num(v('budget')), note: v('note'), updated_at: new Date().toISOString() };
    if (row.budget < spentOf(project, activity)) { toast(`งบน้อยกว่ายอดที่เบิกไปแล้ว (${money(spentOf(project, activity))} บาท)`, 'error'); return false; }
    const { error } = await sb.from('activity_budgets').upsert(row).select().single();
    if (error) { toast(`บันทึกไม่สำเร็จ: ${error.message}`, 'error'); return false; }
    toast('บันทึกงบประมาณแล้ว');
    await loadExtras();
    return true;
  };
  const remove = b ? async () => {
    if (spendsOf(project, activity).length) { toast('รายการนี้มียอดเบิกจ่ายแล้ว ต้องลบยอดเบิกจ่ายก่อน', 'error'); return false; }
    if (!confirm('ลบข้อมูลงบประมาณของรายการนี้?')) return false;
    const { data, error } = await sb.from('activity_budgets').delete().match({ fiscal_year: FY, project, activity }).select();
    if (error || !data.length) { toast(`ลบไม่สำเร็จ: ${error ? error.message : 'ไม่มีสิทธิ์'}`, 'error'); return false; }
    toast('ลบข้อมูลงบประมาณแล้ว');
    await loadExtras();
    return true;
  } : null;
  const form = budgetModal('งบประมาณตามแผนยุทธศาสตร์', body, save, remove);
  form.elements.plan_item_id.onchange = (e) => {
    const picked = options.find((o) => o.id === Number(e.target.value));
    if (picked) form.elements.budget.value = picked.budget;
  };
}

/* ---------- ปฏิทินการดำเนินงานและการแจ้งเตือน ---------- */
const NOTI_DAYS = 30;
const DAY_MS = 86400000;
let calMonth = null; // ลำดับเดือนในปีงบประมาณ 0 = ต.ค.
let calDay = null;

const isoDay = (y, m, d) => new Date(Date.UTC(y, m, d)).toISOString().slice(0, 10);
const fyYear = (i) => (i < 3 ? FY - 544 : FY - 543);
const fyMonthNo = (i) => (9 + i) % 12;
const monthStart = (i) => isoDay(fyYear(i), fyMonthNo(i), 1);
const monthEnd = (i) => isoDay(fyYear(i), fyMonthNo(i) + 1, 0);
const daysBetween = (from, to) => Math.round((new Date(to) - new Date(from)) / DAY_MS);
const fullDate = (d) => new Date(`${d}T00:00:00`).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: '2-digit' });
const nowFyMonth = () => {
  const t = todayBkk();
  if (t < monthStart(0)) return 0;
  if (t > monthEnd(11)) return 11;
  return (Number(t.slice(5, 7)) + 2) % 12;
};

// กำหนดการจากแผนยุทธศาสตร์: ใช้วันที่เจ้าหน้าที่ระบุ ถ้าไม่มีใช้ช่วงเดือนที่ลงงบต่อเนื่องกัน
function calEvents() {
  const leaves = planTree('plan').flatMap((n) => (n.kids.length ? n.kids : [n]));
  return leaves.flatMap((item) => {
    if (item.start_date) return [{ item, start: item.start_date, end: item.end_date || item.start_date, exact: true }];
    const runs = [];
    item.months.forEach((v, i) => {
      if (num(v) <= 0) return;
      const last = runs[runs.length - 1];
      if (last && last.to === i - 1) last.to = i;
      else runs.push({ from: i, to: i });
    });
    return runs.map((r) => ({ item, start: monthStart(r.from), end: monthEnd(r.to), exact: false }));
  }).sort((a, b) => a.start.localeCompare(b.start) || a.item.sort_order - b.item.sort_order);
}

function countdown(ev) {
  const today = todayBkk();
  const left = daysBetween(today, ev.start);
  if (left > 1) return { text: `อีก ${left} วัน`, cls: left <= 7 ? 'bg-rose-100 text-rose-700' : 'bg-amber-100 text-amber-700' };
  if (left === 1) return { text: 'พรุ่งนี้', cls: 'bg-rose-100 text-rose-700' };
  if (left === 0) return { text: 'เริ่มวันนี้', cls: 'bg-rose-600 text-white' };
  if (today <= ev.end) return { text: ev.exact ? 'กำลังดำเนินการ' : 'อยู่ในช่วงเดือนตามแผน', cls: 'bg-teal-100 text-teal-800' };
  return { text: 'พ้นกำหนดตามแผน', cls: 'bg-slate-100 text-slate-500' };
}

const whenText = (ev) => (ev.exact
  ? (ev.start === ev.end ? fullDate(ev.start) : `${fullDate(ev.start)} – ${fullDate(ev.end)}`)
  : `เริ่มตามแผนเดือน ${new Date(`${ev.start}T00:00:00`).toLocaleDateString('th-TH', { month: 'short', year: '2-digit' })} · ยังไม่ระบุวันแน่นอน`);

function eventRow(ev, amountLabel = '') {
  const c = countdown(ev);
  return `<div class="px-4 py-2.5 flex items-start justify-between gap-3">
    <div class="min-w-0">
      <p class="text-sm font-semibold text-navy-900">${esc(ev.item.name)}</p>
      <p class="text-[11px] text-slate-500">${whenText(ev)}${ev.item.owner ? ` · ${esc(ev.item.owner)}` : ''}</p>
      ${amountLabel ? `<p class="text-[11px] text-navy-800 tabular-nums">${amountLabel}</p>` : ''}
    </div>
    <div class="shrink-0 text-right space-y-1">
      <span class="inline-block px-2 py-0.5 rounded-full text-[11px] font-semibold ${c.cls}">${c.text}</span>
      ${isStaff ? `<button type="button" onclick="openPlanModal(${ev.item.id})" class="no-print block ml-auto text-[11px] text-navy-800 underline">${ev.exact ? 'แก้วันที่' : 'ระบุวันที่'}</button>` : ''}
    </div></div>`;
}

function pickMonth(i) { calMonth = i; calDay = null; renderCalendar(); }
function pickDay(d) { calDay = calDay === d ? null : d; renderCalendar(); }

function renderCalendar() {
  const el = document.getElementById('home-calendar');
  if (!el) return;
  const head = `<div class="px-4 sm:px-5 py-3.5 border-b border-slate-100">
    <h3 class="text-sm sm:text-base font-bold text-navy-900">ปฏิทินการดำเนินงาน ปีงบประมาณ ${FY}</h3>
    <p class="text-xs text-slate-500">โครงการ/กิจกรรมตามงบประมาณแผนยุทธศาสตร์ แยกตามไตรมาส</p></div>`;
  if (extrasState !== 'ok') { el.innerHTML = head + `<p class="p-4 text-sm text-slate-500">${extrasState === 'loading' ? 'กำลังโหลด...' : 'โหลดข้อมูลไม่สำเร็จ'}</p>`; return; }

  if (calMonth === null) calMonth = nowFyMonth();
  const quarter = Math.floor(calMonth / 3);
  const tree = planTree('plan');
  const thMonth = (i, style) => new Date(`${monthStart(i)}T00:00:00`).toLocaleDateString('th-TH', { month: style });

  const quarters = [0, 1, 2, 3].map((q) => `<button type="button" onclick="pickMonth(${q * 3})"
    class="p-2.5 rounded-xl border text-left ${q === quarter ? 'bg-navy-900 text-white border-navy-900' : 'bg-white border-slate-200 text-navy-900'}">
    <span class="block text-xs font-semibold">ไตรมาส ${q + 1} · ${thMonth(q * 3, 'short')}–${thMonth(q * 3 + 2, 'short')}</span>
    <span class="block text-sm font-bold tabular-nums">${money(sumOf(tree.map((n) => quarterSum(n, q))))} บาท</span></button>`).join('');
  const months = [0, 1, 2].map((k) => quarter * 3 + k).map((i) => `<button type="button" onclick="pickMonth(${i})"
    class="px-3 py-1.5 rounded-lg text-xs font-semibold ${i === calMonth ? 'bg-teal-700 text-white' : 'bg-slate-100 text-slate-600'}">${thMonth(i, 'long')} ${fyYear(i) + 543}</button>`).join('');

  const first = monthStart(calMonth);
  const last = monthEnd(calMonth);
  const events = calEvents();
  const inMonth = events.filter((ev) => ev.start <= last && ev.end >= first);
  const dated = inMonth.filter((ev) => ev.exact);
  const today = todayBkk();
  const cells = Array(new Date(`${first}T00:00:00Z`).getUTCDay()).fill('<div></div>');
  for (let d = 1; d <= Number(last.slice(8)); d++) {
    const date = isoDay(fyYear(calMonth), fyMonthNo(calMonth), d);
    const hits = dated.filter((ev) => ev.start <= date && ev.end >= date).length;
    cells.push(`<button type="button" onclick="pickDay('${date}')" aria-label="${fullDate(date)}${hits ? ` มี ${hits} กิจกรรม` : ''}"
      class="h-11 sm:h-12 rounded-lg border text-xs flex flex-col items-center justify-center ${date === calDay ? 'border-navy-900 border-2' : 'border-slate-100'} ${date === today ? 'bg-navy-900 text-white font-bold' : hits ? 'bg-teal-50 text-navy-900' : 'text-slate-600'}">
      <span>${d}</span>${hits ? `<span class="mt-0.5 px-1.5 rounded-full bg-teal-600 text-white text-[10px] leading-4">${hits}</span>` : ''}</button>`);
  }

  const amount = (ev) => {
    const v = num(ev.item.months[calMonth]);
    return v ? `งบเดือนนี้ ${money(v)} บาท` : `งบรวม ${money(ev.item.budget)} บาท`;
  };
  const list = calDay ? dated.filter((ev) => ev.start <= calDay && ev.end >= calDay) : inMonth;

  el.innerHTML = head + `
    <div class="p-3 sm:p-4 space-y-3">
      <div class="grid grid-cols-2 lg:grid-cols-4 gap-2">${quarters}</div>
      <div class="flex flex-wrap gap-2">${months}</div>
      <div class="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
        <div>
          <div class="grid grid-cols-7 gap-1 text-center text-[11px] font-semibold text-slate-500 mb-1">${['อา', 'จ', 'อ', 'พ', 'พฤ', 'ศ', 'ส'].map((d) => `<div>${d}</div>`).join('')}</div>
          <div class="grid grid-cols-7 gap-1">${cells.join('')}</div>
          <p class="text-[11px] text-slate-500 mt-2">ตัวเลขในวันที่ = จำนวนกิจกรรมที่เจ้าหน้าที่ระบุวันดำเนินงานแล้ว แตะวันเพื่อดูรายการ</p>
        </div>
        <div class="border border-slate-200 rounded-xl overflow-hidden">
          <p class="px-4 py-2 bg-slate-50 text-xs font-semibold text-navy-900">${calDay ? `วันที่ ${fullDate(calDay)}` : `เดือน${thMonth(calMonth, 'long')}`} · ${list.length} รายการ</p>
          <div class="divide-y divide-slate-100 max-h-[380px] overflow-y-auto">${list.map((ev) => eventRow(ev, amount(ev))).join('') || '<p class="p-4 text-xs text-slate-500">ไม่มีรายการ</p>'}</div>
        </div>
      </div>
    </div>`;
}

// รายการที่ต้องแจ้งเตือน: เริ่มภายใน 30 วัน และกิจกรรมที่ระบุวันแล้วและกำลังดำเนินการ
function notiEvents() {
  const today = todayBkk();
  return calEvents().filter((ev) => {
    const left = daysBetween(today, ev.start);
    return (left >= 0 && left <= NOTI_DAYS) || (ev.exact && left < 0 && ev.end >= today);
  });
}

function renderNoti() {
  const list = extrasState === 'ok' ? notiEvents() : [];
  document.querySelectorAll('[data-noti-count]').forEach((b) => {
    b.textContent = list.length > 99 ? '99+' : list.length;
    b.classList.toggle('hidden', !list.length);
  });
  const next = extrasState === 'ok' ? calEvents().find((ev) => ev.start > todayBkk()) : null;

  const panel = document.getElementById('noti-panel');
  if (panel && !panel.classList.contains('hidden')) {
    panel.innerHTML = `<div class="px-4 py-2.5 bg-navy-900 text-white text-sm font-bold flex justify-between">
        <span>แจ้งเตือน (ภายใน ${NOTI_DAYS} วัน)</span><button type="button" onclick="toggleNoti()" aria-label="ปิด">✕</button></div>
      <div class="divide-y divide-slate-100 overflow-y-auto">${list.map((ev) => eventRow(ev)).join('') || `<p class="p-4 text-xs text-slate-500">ไม่มีกิจกรรมที่ใกล้ถึงกำหนด</p>${next ? eventRow(next) : ''}`}</div>`;
  }
}

function toggleNoti() {
  if (window.closeMobileMenu) closeMobileMenu();
  document.getElementById('noti-panel').classList.toggle('hidden');
  renderNoti();
}

// ข้ามวันแล้วตัวเลขนับถอยหลังต้องเปลี่ยน แม้เปิดหน้าค้างไว้
setInterval(() => { renderCalendar(); renderNoti(); }, 3600000);