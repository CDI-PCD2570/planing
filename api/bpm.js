// ตัวทดสอบ: อ่านตารางงบประมาณจาก BPM (อ่านอย่างเดียว ไม่เขียนข้อมูลใด ๆ)
// เปิดดูที่ https://<เว็บของคุณ>/api/bpm   (เติม ?json เพื่อดูข้อมูลดิบ)
const BPM_URL =
  'https://bpm.cdd.go.th/n_bpm70/view_P3_budget.php?owner=806&priority=1&groupB=112&typeProject=1';

const esc = (v) => String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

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

module.exports = async (req, res) => {
  const started = Date.now();
  const out = { ok: false, checkedAt: new Date().toISOString(), region: process.env.VERCEL_REGION || '-' };
  try {
    const r = await fetch(BPM_URL, {
      signal: AbortSignal.timeout(8000),
      headers: { 'User-Agent': 'CDI-PCD/1.0 (+https://cdipcd.vercel.app)' },
    });
    const buf = Buffer.from(await r.arrayBuffer());
    const { html, charset } = decode(buf, r.headers.get('content-type'));
    const rows = parseRows(html);
    Object.assign(out, {
      ok: r.ok && rows.length > 0,
      status: r.status,
      bytes: buf.length,
      charset,
      rowCount: rows.length,
      rows,
    });
  } catch (err) {
    out.error = (err.cause && err.cause.code) || err.name || 'ERROR';
    out.message = err.message;
  }
  out.ms = Date.now() - started;

  // พักผลไว้ 5 นาที ลดการเรียก BPM ซ้ำ ๆ
  res.setHeader('Cache-Control', out.ok ? 's-maxage=300, stale-while-revalidate=600' : 'no-store');
  if (req.url.includes('json')) {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    return res.end(JSON.stringify(out, null, 2));
  }
  const table = (out.rows || [])
    .map((cells) => `<tr>${cells.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`)
    .join('');
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.end(`<!doctype html><html lang="th"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>ทดสอบเชื่อมต่อ BPM</title>
<style>body{font-family:sans-serif;margin:16px;color:#0f294a}table{border-collapse:collapse;font-size:13px}td{border:1px solid #cbd5e1;padding:4px 8px;vertical-align:top}
.s{padding:12px;border-radius:10px;margin-bottom:12px;color:#fff;background:${out.ok ? '#0f766e' : '#be123c'}}div.w{overflow:auto}</style>
<div class="s"><b>${out.ok ? 'เชื่อมต่อ BPM สำเร็จ' : 'ยังเชื่อมต่อไม่สำเร็จ'}</b><br>
สถานะ ${esc(out.status || out.error || '-')} · ${out.rowCount || 0} แถว · ${out.charset ? esc(out.charset) + ' · ' : ''}${out.ms} ms · เซิร์ฟเวอร์ ${esc(out.region)}
${out.message ? '<br>' + esc(out.message) : ''}</div><div class="w"><table>${table}</table></div></html>`);
};
