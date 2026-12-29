// อ่านตารางโครงการทั้งหมดของสถาบันการพัฒนาชุมชนจาก BPM แล้วส่งเป็น JSON (อ่านอย่างเดียว ไม่เขียนข้อมูลใด ๆ)
const BPM_URL = 'https://bpm.cdd.go.th/n_bpm70/project_view_0.php?groupId=806&priority=1&typeProject=1';

const clean = (html) =>
  html
    .replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, '')
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/\s+/g, ' ')
    .trim();

// หน้าเว็บราชการไทยบางแห่งใช้ TIS-620 จึงต้องตรวจรหัสภาษาก่อนแปลง
function decode(buf, contentType) {
  const head = buf.subarray(0, 4096).toString('latin1');
  const m = /charset=["']?([\w-]+)/i.exec(contentType || '') || /charset=["']?([\w-]+)/i.exec(head);
  const cs = (m ? m[1] : 'utf-8').toLowerCase();
  const label = /tis-?620|874/.test(cs) ? 'windows-874' : 'utf-8';
  return { html: new TextDecoder(label).decode(buf), charset: cs };
}

function parseRows(html) {
  return html
    .split(/<tr\b[^>]*>/i)
    .slice(1)
    .map((chunk) => {
      const row = chunk.split(/<\/tr>|<\/table>/i)[0];
      return row
        .split(/<t[dh]\b[^>]*>/i)
        .slice(1)
        .map((c) => clean(c.split(/<\/t[dh]>/i)[0]));
    })
    .filter((cells) => cells.some(Boolean));
}

// คอลัมน์ในหน้า BPM: รหัส, รายละเอียด, งบตามแผน, แผนไตรมาส 1-4, งบรวม, เบิกจ่าย BPM, เบิกจ่าย GFMIS, PO, คงเหลือ, ส่งคืน, %, %, รวมใช้ไป
// อ่านเฉพาะ 11 คอลัมน์ตัวเลขแรก ส่วนร้อยละหน้าเว็บคำนวณเองจากยอดเงิน
const CODE = /\d{3}-\d{3}-[A-Z]\d{4}-\d{4}-\d{2}/;
const NUMBER = /^-?[\d,]+(\.\d+)?$/;
const FIELDS = ['planned', 'q1', 'q2', 'q3', 'q4', 'budget', 'bpm', 'gfmis', 'po', 'remaining', 'returned'];

function money(cells) {
  const values = cells.slice(0, FIELDS.length);
  if (values.length < FIELDS.length || !values.every((v) => NUMBER.test(v))) return null;
  const m = Object.fromEntries(FIELDS.map((f, i) => [f, Number(values[i].replace(/,/g, ''))]));
  const { q1, q2, q3, q4, ...rest } = m;
  return { ...rest, q: [q1, q2, q3, q4] };
}

function toData(rows) {
  const items = [];
  let total = null;
  let skipped = 0;
  rows.forEach((c) => {
    const t = c.findIndex((v) => v.includes('รวมทั้งสิ้น'));
    if (t >= 0) { total = money(c.slice(t + 1)) || total; return; }
    const i = c.findIndex((v) => CODE.test(v));
    if (i < 0) return;
    const code = c[i].match(CODE)[0];
    const m = money(c.slice(i + 2));
    if (m) items.push({ group: code.split('-')[1], code, name: c[i + 1], ...m });
    else skipped += 1;
  });
  return { items, total, skipped };
}

const addUp = (items) => {
  const sum = (get) => Math.round(items.reduce((s, x) => s + get(x), 0) * 100) / 100;
  return {
    ...Object.fromEntries(['planned', 'budget', 'bpm', 'gfmis', 'po', 'remaining', 'returned'].map((f) => [f, sum((x) => x[f])])),
    q: [0, 1, 2, 3].map((i) => sum((x) => x.q[i])),
  };
};

async function load() {
  const r = await fetch(BPM_URL, {
    signal: AbortSignal.timeout(8000),
    headers: { 'User-Agent': 'CDI-PCD/1.0 (+https://cdipcd.vercel.app)' },
  });
  if (!r.ok) throw new Error(`สถานะ ${r.status}`);
  const { html } = decode(Buffer.from(await r.arrayBuffer()), r.headers.get('content-type'));
  const data = toData(parseRows(html));
  if (!data.items.length) throw new Error('ไม่พบตารางงบประมาณ');
  return data;
}

module.exports = async (req, res) => {
  let out;
  try {
    const { items, total, skipped } = await load();
    const sum = addUp(items);
    const warnings = [];
    if (skipped) warnings.push(`อ่านไม่ได้ ${skipped} รายการ`);
    if (!total) warnings.push('ไม่พบแถวรวมของ BPM');
    else if (Math.abs(total.budget - sum.budget) >= 1 || Math.abs(total.bpm - sum.bpm) >= 1) warnings.push('ผลรวมรายโครงการไม่ตรงกับแถวรวมของ BPM');
    out = { ok: true, checkedAt: new Date().toISOString(), items, total: total || sum, warning: warnings.join(' · ') };
  } catch (err) {
    out = { ok: false, checkedAt: new Date().toISOString(), items: [], error: `ดึงข้อมูลจาก BPM ไม่ได้ (${(err.cause && err.cause.code) || err.message})` };
  }

  // พักผลไว้ 15 นาที เฉพาะเมื่อข้อมูลครบ
  res.setHeader('Cache-Control', out.ok && !out.warning ? 's-maxage=900, stale-while-revalidate=3600' : 'no-store');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(out));
};
module.exports.toData = toData;
module.exports.parseRows = parseRows;