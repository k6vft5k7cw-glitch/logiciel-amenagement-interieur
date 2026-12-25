/* Lecture des classeurs Excel (.xlsx, .xlsm) sans dépendance : archive ZIP puis XML → [{name, rows}], nombres en Number. */
(function (root) {
const utf = new TextDecoder(), MAX = 200e6;
async function unzip(buf, want) {
  const v = new DataView(buf), u = new Uint8Array(buf), out = {};
  let e = buf.byteLength - 22; while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw Error('archive illisible');
  let n = v.getUint16(e + 10, true), p = v.getUint32(e + 16, true), sum = 0;
  for (; n--;) {
    const method = v.getUint16(p + 10, true), packed = v.getUint32(p + 20, true), size = v.getUint32(p + 24, true), len = v.getUint16(p + 28, true), at = v.getUint32(p + 42, true), name = utf.decode(u.subarray(p + 46, p + 46 + len));
    if (want(name)) {
      if ((sum += size) > MAX) throw Error('classeur trop volumineux');
      const s = at + 30 + v.getUint16(at + 26, true) + v.getUint16(at + 28, true), raw = u.subarray(s, s + packed);
      out[name] = method ? await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text() : utf.decode(raw);
    }
    p += 46 + len + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
  }
  return out;
}
const ENT = {amp: '&', lt: '<', gt: '>', quot: '"', apos: "'"};
const plain = s => s.replace(/&(?:#x([\da-f]+)|#(\d+)|(\w+));/gi, (m, h, d, k) => { try { return h ? String.fromCodePoint(parseInt(h, 16)) : d ? String.fromCodePoint(+d) : ENT[k] ?? m; } catch { return ''; } });
const text = x => plain([...x.replace(/<rPh[\s\S]*?<\/rPh>/g, '').matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map(m => m[1]).join(''));
const att = (t, k) => t.match(new RegExp(`\\s${k}="([^"]*)"`))?.[1];
const column = ref => { let n = 0; for (const c of ref) { const k = c.charCodeAt(0) - 64; if (k < 1 || k > 26) break; n = n * 26 + k; } return n - 1; };
function sheet(xml, shared) {
  const rows = [];
  for (const [r] of xml.matchAll(/<row(?:\s[^>]*)?>[\s\S]*?<\/row>/g)) {
    const row = [];
    for (const [, a, b = ''] of r.matchAll(/<c((?:\s[^>]*?)?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const ref = att(a, 'r'), i = ref ? column(ref) : row.length, t = att(a, 't'), v = b.match(/<v(?:\s[^>]*)?>([\s\S]*?)<\/v>/)?.[1] ?? ''; if (i < 0 || i > 500) continue;
      row[i] = t === 's' ? shared[+v] ?? '' : t === 'inlineStr' ? text(b) : t === 'e' ? '' : t === 'str' || t === 'b' || v === '' ? plain(v) : +v;
    }
    const at = +att(r.slice(0, r.indexOf('>')), 'r') || rows.length + 1; while (rows.length < at - 1 && rows.length < 1e6 && at - rows.length < 1000) rows.push([]);
    rows.push(Array.from(row, x => x ?? ''));
  }
  return rows;
}
async function parse(buf) {
  if (typeof DecompressionStream === 'undefined') throw Error('navigateur trop ancien');
  const z = await unzip(buf, n => /^xl\/(workbook\.xml|_rels\/workbook\.xml\.rels|sharedStrings\.xml|worksheets\/[^/]+\.xml)$/.test(n)), rel = {}; if (!z['xl/workbook.xml']) throw Error('ce n’est pas un classeur Excel');
  for (const k in z) z[k] = z[k].replace(/<(\/?)[a-z]+\d*:(?=[a-zA-Z])/g, '<$1');                  // certains exports préfixent les balises (x:row)
  const shared = [...(z['xl/sharedStrings.xml'] || '').matchAll(/<si(?:\s[^>]*)?>([\s\S]*?)<\/si>/g)].map(m => text(m[1]));
  for (const [t] of (z['xl/_rels/workbook.xml.rels'] || '').matchAll(/<Relationship\s[^>]*>/g)) rel[att(t, 'Id')] = 'xl/' + String(att(t, 'Target')).replace(/^\/?(xl\/)?/, '');
  return [...z['xl/workbook.xml'].matchAll(/<sheet\s[^>]*>/g)].map(([t]) => ({name: plain(att(t, 'name') || ''), hidden: /hidden/i.test(att(t, 'state') || ''), xml: z[rel[t.match(/\s\w+:id="([^"]*)"/)?.[1]]]})).filter(s => s.xml && !s.hidden).map(s => ({name: s.name, rows: sheet(s.xml, shared)})).filter(s => s.rows.some(r => r.some(x => String(x).trim())));
}
const api = {parse};
if (typeof module !== 'undefined') module.exports = api; else root.XLSX = api;
})(this);
