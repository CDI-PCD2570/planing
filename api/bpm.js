// อ่านตารางงบประมาณจาก BPM แล้วส่งเป็น JSON (อ่านอย่างเดียว ไม่เขียนข้อมูลใด ๆ)
const BPM_URL =
  'https://bpm.cdd.go.th/n_bpm70/view_P3_budget.php?owner=806&priority=1&groupB=112&typeProject=1';
  'https://bpm.cdd.go.th/n_bpm70/view_P3_budget.php?owner=806&priority=1&groupB=113&typeProject=1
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

// คอลัมน์ในหน้า BPM: รหัส, กิจกรรม, งบ, เงินยืม, ผูกพัน, จัดซื้อเบิกแล้ว, รวม BPM, %, รวม GFMIS, %, ส่งคืน, คงเหลือ
// ไม่ใช้คอลัมน์ % ของ BPM เพราะค่าไม่ตรงกับยอดรวม หน้าเว็บคำนวณ % เองจากยอดเงิน
const num = (v) => Number(String(v).replace(/,/g, '')) || 0;
const money = (c) => ({
  budget: num(c[0]), loan: num(c[1]), committed: num(c[2]), procured: num(c[3]),
  bpm: num(c[4]), gfmis: num(c[6]), returned: num(c[8]), remaining: num(c[9]),
});
const CODE = /^\d{3}-\d{3}-[A-Z]\d{4}-\d{4}-\d{2}$/;

function toData(rows) {
  const items = [];
  let total = null;
  rows.forEach((c) => {
    if (c.length !== 12) return;
    const code = c[0].replace(/\s/g, '');
    if (CODE.test(code)) items.push({ code, name: c[1], ...money(c.slice(2)) });
    else if (c[1].includes('รวมทั้งสิ้น')) total = money(c.slice(2));
  });
  return { items, total };
}

module.exports = async (req, res) => {
  const out = { ok: false, checkedAt: new Date().toISOString() };
  try {
    const r = await fetch(BPM_URL, {
      signal: AbortSignal.timeout(8000),
      headers: { 'User-Agent': 'CDI-PCD/1.0 (+https://cdipcd.vercel.app)' },
    });
    const { html } = decode(Buffer.from(await r.arrayBuffer()), r.headers.get('content-type'));
    Object.assign(out, toData(parseRows(html)));
    out.ok = r.ok && out.items.length > 0;
    if (!out.ok) out.error = r.ok ? 'ไม่พบตารางงบประมาณในหน้า BPM' : `BPM ตอบกลับสถานะ ${r.status}`;
  } catch (err) {
    out.error = 'เชื่อมต่อ BPM ไม่ได้ (' + ((err.cause && err.cause.code) || err.name) + ')';
  }
  // พักผลไว้ 15 นาที ลดการเรียก BPM ซ้ำ ๆ
  res.setHeader('Cache-Control', out.ok ? 's-maxage=900, stale-while-revalidate=3600' : 'no-store');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(out));
};
module.exports.toData = toData;
module.exports.parseRows = parseRows;
