// หน้าแรก, แผนยุทธศาสตร์, เป้าเบิกจ่ายรายไตรมาส และงบรายโครงการ/กิจกรรม
const FY = 2570;
const BPM_LINK = 'https://bpm.cdd.go.th/n_bpm70/s_project_view_0.php?typeProject=1&groupId=806&priority=1';
const FY_MONTHS = ['ต.ค.', 'พ.ย.', 'ธ.ค.', 'ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.'];
const Q_ENDS = ['2026-12-31', '2027-03-31', '2027-06-30', '2027-09-30'];
const Q_STARTS = ['2026-10-01', '2027-01-01', '2027-04-01', '2027-07-01'];
const VERSIONS = { plan: 'แผนตั้งต้น (ข้อมูล ณ 14 ก.ย. 2569)', allocated: 'หลังปรับจัดสรร (แสดงไตรมาส 1–2)' };

let planItems = [];
let actBudgets = [];
let targets = [];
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
    const [p, a, t] = await Promise.all([
      sb.from('plan_items').select('*').eq('fiscal_year', FY).order('sort_order').order('id'),
      sb.from('activity_budgets').select('*').eq('fiscal_year', FY),
      sb.from('disbursement_targets').select('*').eq('fiscal_year', FY),
    ]);
    const failed = p.error || a.error || t.error;
    if (failed) throw failed;
    planItems = p.data || [];
    actBudgets = a.data || [];
    targets = t.data || [];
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
    card('a', `href="${BPM_LINK}" target="_blank" rel="noopener noreferrer"`, 'landmark', '#0f294a', 'ข้อมูล BPM',
      t ? `งบ ${money(t.budget)} บาท · เบิกจ่ายแล้ว ${percent(t.bpm, t.budget)}%` : 'ข้อมูลงบประมาณและการเบิกจ่ายจากระบบ BPM', 'เปิดระบบ BPM (หน้าต่างใหม่)');
  if (window.lucide) lucide.createIcons();
}

/* ---------- เป้าเบิกจ่ายรายไตรมาส ---------- */
function renderTarget() {
  const el = document.getElementById('dash-target');
  if (!el) return;
  const head = (note) => `<div class="px-5 py-3.5 border-b border-slate-100">
    <h4 class="text-sm sm:text-base font-bold text-navy-900">ความคืบหน้าการเบิกจ่ายตามเป้าหมาย ปีงบประมาณ ${FY}</h4>
    <p class="text-xs text-slate-500">${note}</p></div>`;
  const data = typeof bpmData !== 'undefined' ? bpmData : null;
  if (!data) { el.innerHTML = head('กำลังโหลดข้อมูลจาก BPM...') + '<div class="p-4"><span class="sk" style="height:120px"></span></div>'; return; }
  if (!data.ok || !data.total || !data.total.budget) { el.innerHTML = head('ยังดึงข้อมูลจาก BPM ไม่ได้ จึงคำนวณเป้าหมายไม่ได้'); return; }

  const t = data.total;
  const now = quarterNow();
  const i = targetQuarter ?? now;
  const gov = targets.find((x) => x.quarter === i + 1);
  const planPct = t.q ? (sumOf(t.q.slice(0, i + 1)) / t.budget) * 100 : null;
  const goal = gov ? num(gov.target_pct) : planPct;
  const goalName = gov ? gov.source : 'แผนการใช้จ่ายสะสมของสถาบัน (จาก BPM)';
  const actualPct = (t.bpm / t.budget) * 100;
  const withPoPct = ((t.bpm + num(t.po)) / t.budget) * 100;

  const tabs = [0, 1, 2, 3].map((q) => `<button type="button" onclick="pickTargetQuarter(${q})"
    class="px-3 py-1.5 rounded-lg text-xs font-semibold ${q === i ? 'bg-navy-900 text-white' : 'bg-slate-100 text-slate-600'}">ไตรมาส ${q + 1}${q === now ? ' (ปัจจุบัน)' : ''}</button>`).join('');
  const form = isStaff ? `<form onsubmit="saveTarget(event,${i + 1})" class="no-print flex flex-wrap items-center gap-2 text-xs">
    <label for="target-input">ตั้งเป้าไตรมาส ${i + 1} (%)</label>
    <input id="target-input" type="number" min="0" max="100" step="0.01" required value="${gov ? gov.target_pct : ''}" class="w-24 border border-slate-300 rounded-lg px-2 py-1">
    <button class="px-3 py-1.5 rounded-lg bg-navy-900 text-white font-semibold">บันทึกเป้า</button></form>` : '';

  if (goal === null) { el.innerHTML = head('ยังไม่ได้ตั้งเป้าหมาย') + `<div class="p-4 space-y-3"><div class="no-print flex flex-wrap gap-2">${tabs}</div>${form}</div>`; return; }

  const goalAmt = Math.round(t.budget * goal) / 100;
  const gap = Math.max(0, goalAmt - t.bpm);
  const gapPo = Math.max(0, goalAmt - t.bpm - num(t.po));
  const days = Math.round((new Date(Q_ENDS[i]) - new Date(todayBkk())) / 86400000);
  const time = days > 0 ? `เหลืออีก ${days} วันถึงสิ้นไตรมาส` : days === 0 ? 'วันนี้เป็นวันสุดท้ายของไตรมาส' : 'สิ้นสุดไตรมาสแล้ว';
  const tile = (label, big, small, cls = 'text-navy-900') => `<div class="p-3.5 rounded-xl border border-slate-200 bg-slate-50">
    <p class="text-xs text-slate-500">${label}</p><p class="text-xl font-bold tabular-nums ${cls}">${big}</p><p class="text-[11px] text-slate-500 tabular-nums">${small}</p></div>`;

  el.innerHTML = head(`เป้าที่ใช้: ${esc(goalName)} · ${time}`) + `
    <div class="p-4 space-y-3">
      <div class="no-print flex flex-wrap gap-2">${tabs}</div>
      ${i < now ? '<p class="text-xs text-rose-600">BPM ไม่เก็บผลย้อนหลังรายไตรมาส ตัวเลขผลด้านล่างเป็นยอดสะสมปัจจุบัน</p>' : ''}
      <div class="grid grid-cols-2 xl:grid-cols-4 gap-3">
        ${tile(`เป้าหมายสะสมไตรมาส ${i + 1}`, `${goal.toFixed(2)}%`, `${money(goalAmt)} บาท`)}
        ${tile('เบิกจ่ายจริง (BPM)', `${actualPct.toFixed(2)}%`, `${money(t.bpm)} บาท`, 'text-teal-700')}
        ${tile('ต้องเบิกอีกจึงครบเป้า', `${Math.max(0, goal - actualPct).toFixed(2)}%`, `${money(gap)} บาท${gap && days > 0 ? ` · เฉลี่ยวันละ ${money(Math.ceil(gap / days))}` : ''}`, gap ? 'text-rose-600' : 'text-teal-700')}
        ${tile('คาดการณ์เมื่อ PO เบิกครบ', `${withPoPct.toFixed(2)}%`, gapPo ? `ยังขาดเป้าอีก ${money(gapPo)} บาท` : 'ถึงเป้าหมาย', gapPo ? 'text-amber-600' : 'text-teal-700')}
      </div>
      <div>
        <div class="relative h-3 rounded-full bg-slate-200 overflow-hidden">
          <div class="absolute inset-y-0 left-0 bg-teal-200" style="width:${Math.min(100, withPoPct)}%"></div>
          <div class="absolute inset-y-0 left-0 bg-teal-600" style="width:${Math.min(100, actualPct)}%"></div>
          <div class="absolute inset-y-0 w-0.5 bg-rose-600" style="left:${Math.min(99.5, goal)}%"></div>
        </div>
        <p class="text-[11px] text-slate-500 mt-1">เขียวเข้ม = เบิกแล้ว · เขียวอ่อน = รวม PO · เส้นแดง = เป้าหมาย${
          planPct !== null && gov ? ` · แผนสะสมของสถาบันถึงไตรมาสนี้ ${planPct.toFixed(2)}%` : ''}</p>
      </div>
      ${form}
    </div>`;
}
function pickTargetQuarter(q) { targetQuarter = q; renderTarget(); }

async function saveTarget(e, quarter) {
  e.preventDefault();
  const row = { fiscal_year: FY, quarter, target_pct: num(document.getElementById('target-input').value), source: 'เป้าหมายที่เจ้าหน้าที่กำหนด', updated_at: new Date().toISOString() };
  const { error } = await sb.from('disbursement_targets').upsert(row).select().single();
  if (error) return toast(`บันทึกไม่สำเร็จ: ${error.message}`, 'error');
  toast('บันทึกเป้าหมายแล้ว');
  await loadExtras();
}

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

function budgetLine(project, activity) {
  const b = findBudget(project, activity);
  return b ? `<div class="text-[11px] text-navy-800 tabular-nums mt-0.5">งบ ${money(b.budget)} · เบิก ${money(b.disbursed)} (${percent(num(b.disbursed), num(b.budget))}%)</div>` : '';
}

function budgetIndex(project, activity) {
  let i = budgetPairs.findIndex((p) => p.project === project && p.activity === activity);
  if (i < 0) i = budgetPairs.push({ project, activity }) - 1;
  return i;
}

function budgetBlock(project, activity) {
  const b = findBudget(project, activity);
  const edit = isStaff ? `<button type="button" onclick="closeEl('detail-modal');openBudgetModal(${budgetIndex(project, activity)})"
    class="no-print text-xs text-navy-800 underline">${b ? 'แก้ไขงบประมาณ' : 'กรอกงบประมาณ'}</button>` : '';
  const item = (label, v) => `<div><span class="text-xs text-slate-500 block">${label}</span><strong class="tabular-nums">${v}</strong></div>`;
  return `<div class="p-3.5 border border-slate-200 rounded-xl space-y-2">
    <div class="flex justify-between items-center"><h4 class="font-bold text-xs text-navy-900">ข้อมูลงบประมาณ</h4>${edit}</div>
    ${b ? `<div class="grid grid-cols-2 sm:grid-cols-4 gap-2">
      ${item('งบที่ได้รับ', money(b.budget))}${item('เบิกจ่ายแล้ว', `${money(b.disbursed)} (${percent(num(b.disbursed), num(b.budget))}%)`)}
      ${item('ใบสั่งซื้อ/จ้าง (PO)', money(b.po))}${item('คงเหลือ', money(num(b.budget) - num(b.disbursed) - num(b.po)))}</div>
      <p class="text-[11px] text-slate-400">${b.budget_code ? `รหัส ${esc(b.budget_code)} · ` : ''}${b.note ? `${esc(b.note)} · ` : ''}อัปเดต ${new Date(b.updated_at).toLocaleDateString('th-TH')}</p>`
    : '<p class="text-xs text-slate-500">เจ้าหน้าที่ยังไม่ได้กรอกงบประมาณ</p>'}
  </div>`;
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
      </div>`).join('')}</div></div>`;
}

function openBudgetModal(index) {
  if (!isStaff) return;
  const { project, activity } = budgetPairs[index];
  const b = findBudget(project, activity);
  const bpmItems = (typeof bpmData !== 'undefined' && bpmData && bpmData.items) || [];
  const x = b || { budget_code: '', budget: '', disbursed: '', po: '', note: '' };
  const body = `
    <p class="text-sm font-semibold text-navy-900">${esc(project)}<span class="block text-xs text-teal-700">${esc(activity)}</span></p>
    <label class="block"><span class="text-xs text-slate-500">รหัสงบประมาณใน BPM (ถ้ามี เลือกแล้วระบบเติมตัวเลขให้ ตรวจและแก้ได้)</span>
      <select name="budget_code" class="${INPUT}"><option value="">ไม่ระบุ</option>
      ${bpmItems.map((i) => `<option value="${esc(i.code)}" ${i.code === x.budget_code ? 'selected' : ''}>${esc(i.code)} · ${esc(i.name.slice(0, 80))}</option>`).join('')}
      ${x.budget_code && !bpmItems.some((i) => i.code === x.budget_code) ? `<option selected value="${esc(x.budget_code)}">${esc(x.budget_code)}</option>` : ''}
      </select></label>
    <div class="grid grid-cols-1 sm:grid-cols-3 gap-2">
      ${moneyField('งบที่ได้รับ (บาท)', 'budget', x.budget, 'required')}${moneyField('เบิกจ่ายแล้ว (บาท)', 'disbursed', x.disbursed)}${moneyField('PO (บาท)', 'po', x.po)}
    </div>
    ${field('หมายเหตุ', 'note', x.note, 'maxlength="1000"')}`;
  const save = async (f) => {
    const v = (n) => f.elements[n].value.trim();
    const row = { fiscal_year: FY, project, activity, budget_code: v('budget_code'), budget: num(v('budget')),
      disbursed: num(v('disbursed')), po: num(v('po')), note: v('note'), updated_at: new Date().toISOString() };
    const { error } = await sb.from('activity_budgets').upsert(row).select().single();
    if (error) { toast(`บันทึกไม่สำเร็จ: ${error.message}`, 'error'); return false; }
    toast('บันทึกงบประมาณแล้ว');
    await loadExtras();
    return true;
  };
  const remove = b ? async () => {
    if (!confirm('ลบข้อมูลงบประมาณของรายการนี้?')) return false;
    const { data, error } = await sb.from('activity_budgets').delete().match({ fiscal_year: FY, project, activity }).select();
    if (error || !data.length) { toast(`ลบไม่สำเร็จ: ${error ? error.message : 'ไม่มีสิทธิ์'}`, 'error'); return false; }
    toast('ลบข้อมูลงบประมาณแล้ว');
    await loadExtras();
    return true;
  } : null;
  const form = budgetModal('ข้อมูลงบประมาณ', body, save, remove);
  form.elements.budget_code.onchange = (e) => {
    const i = bpmItems.find((y) => y.code === e.target.value);
    if (!i) return;
    form.elements.budget.value = i.budget;
    form.elements.disbursed.value = i.bpm;
    form.elements.po.value = i.po;
  };
}