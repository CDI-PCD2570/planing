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
let planView = { version: 'plan', quarter: 0, search: '', closed: new Set() };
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
    <div class="${CARD} overflow-hidden">
      ${!rows.length ? '<p class="p-8 text-center text-sm text-slate-500">ไม่พบรายการที่ตรงเงื่อนไข</p>' : `
      <div class="hidden lg:block overflow-x-auto">
        <table class="w-full text-sm border-collapse">
          <thead><tr class="bg-navy-950 text-white text-xs">
            <th class="py-3 px-3 text-left">โครงการ / กิจกรรม</th><th class="py-3 px-2 text-left">เป้าหมาย</th><th class="py-3 px-2 text-right">งบประมาณ</th>
            ${cols.map((c) => `<th class="py-3 px-2 text-right whitespace-nowrap">${c.label}</th>`).join('')}
          </tr></thead>
          <tbody class="divide-y divide-slate-100">${table}</tbody>
          <tfoot><tr class="bg-teal-50 font-bold text-navy-900">
            <td class="py-3 px-3" colspan="2">รวมทั้งสิ้น (ทุกรายการ)</td><td class="py-3 px-2 text-right tabular-nums">${money(total)}</td>
            ${cols.map((c) => `<td class="py-3 px-2 text-right tabular-nums">${money(sumOf(tree.map((n) => c.get(n))))}</td>`).join('')}
          </tr></tfoot>
        </table>
      </div>
      <div class="lg:hidden divide-y divide-slate-100">${rows.map(({ node, kids }) => mobileItem(node, false) + kids.map((k) => mobileItem(k, true)).join('')).join('')}</div>`}
    </div>`;
}
function setPlan(key, value) {
  planView[key] = value;
  if (key === 'version') planView.quarter = 0;
  renderPlan();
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
  const version = planView.version;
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
    ${field('หมายเหตุ', 'note', x.note)}`;

  const save = async (f) => {
    const v = (n) => f.elements[n].value.trim();
    const row = { name: v('name'), unit: v('unit'), target: v('target'), owner: v('owner'), note: v('note'),
      quarter_targets: [0, 1, 2, 3].map((q) => v(`t${q}`)), updated_at: new Date().toISOString() };
    if (!kids.length) Object.assign(row, { budget: num(v('budget')), months: FY_MONTHS.map((_, i) => num(v(`m${i}`))) });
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