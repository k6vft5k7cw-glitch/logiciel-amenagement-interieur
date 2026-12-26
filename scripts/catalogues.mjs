/* Met à jour les catalogues automatiques à partir des flux de produits des fournisseurs (affiliation ou tarif en ligne).
   FLUX_FOURNISSEURS : une ligne par fournisseur, « Nom = https://adresse-du-flux ». Ces adresses contiennent des clés : elles ne sont jamais écrites ni affichées.
   Usage : node scripts/catalogues.mjs <dossier>      met à jour <dossier>/index.json et un fichier par fournisseur
           node scripts/catalogues.mjs <dossier> --check   échoue si le dernier passage demande une vérification */
import {readFileSync as read, writeFileSync as write, mkdirSync, existsSync, readdirSync, rmSync, appendFileSync} from 'node:fs';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createRequire} from 'node:module';
import {gunzipSync, inflateRawSync} from 'node:zlib';
const IMP = createRequire(import.meta.url)('../js/import.js');

const MAX = 3000, BYTES = 4e8;                                   // produits gardés par fournisseur ; taille d'un flux décompressé
const DAY = 864e5, KEEP_GONE = 180;

/* « Nom = https://… » → [{id, s, url}] */
export function sources(text) {
  const out = [], seen = new Set(); let bad = 0;
  for (const l of String(text || '').split(/\r?\n/)) {
    if (!l.trim() || l.trim().startsWith('#')) continue; const m = l.match(/^\s*([^=]{1,60}?)\s*=\s*(https:\/\/\S+)\s*$/), id = m && IMP.norm(m[1]).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    if (!id || id === 'index' || seen.has(id)) { bad++; continue; } seen.add(id); out.push({id, s: m[1], url: m[2]});
  }
  return {out, bad};
}
/* Contenu reçu, compressé ou non → texte */
export function unpack(buf) {
  if (buf[0] === 0x1f && buf[1] === 0x8b) return unpack(gunzipSync(buf, {maxOutputLength: BYTES}));
  if (buf[0] === 0x50 && buf[1] === 0x4b) {                       // zip : plus gros fichier, lu depuis le répertoire central
    let e = buf.length - 22; while (e >= 0 && buf.readUInt32LE(e) !== 0x06054b50) e--; if (e < 0) throw Error('archive illisible'); let p = buf.readUInt32LE(e + 16), best = null;
    for (let i = buf.readUInt16LE(e + 10); i--;) { if (buf.readUInt32LE(p) !== 0x02014b50) break; const f = {how: buf.readUInt16LE(p + 10), len: buf.readUInt32LE(p + 20), size: buf.readUInt32LE(p + 24), at: buf.readUInt32LE(p + 42)}; if (!best || f.size > best.size) best = f; p += 46 + buf.readUInt16LE(p + 28) + buf.readUInt16LE(p + 30) + buf.readUInt16LE(p + 32); }
    if (!best) throw Error('archive vide'); const s = best.at + 30 + buf.readUInt16LE(best.at + 26) + buf.readUInt16LE(best.at + 28), d = buf.subarray(s, s + best.len); return unpack(best.how ? inflateRawSync(d, {maxOutputLength: BYTES}) : d);
  }
  if (buf.length > BYTES) throw Error('flux trop volumineux : limitez-le aux rayons utiles');
  try { return new TextDecoder('utf-8', {fatal: true}).decode(buf); } catch { return new TextDecoder('windows-1252').decode(buf); }
}
const col = (head, re) => head.findIndex(h => re.test(IMP.norm(h).replace(/[_.-]+/g, ' ').trim()));
/* Texte du flux → produits utiles à l'aménagement, en stock et en euros */
export function products(text, s, date) {
  const csv = IMP.parseCSV(text), map = IMP.guess(csv.head); if (map.n == null || map.p == null) throw Error('colonnes Nom et Prix introuvables'); delete map.s;
  const stock = col(csv.head, /^(in stock|is for sale|en stock|disponible)$/), avail = col(csv.head, /^(stock status|availability|disponibilite)$/), money = col(csv.head, /^(currency|devise)$/), keep = csv.rows.map((r, i) => i).filter(i => {
    const r = csv.rows[i], no = v => /^(0|no|non|false|n)$/i.test(String(v ?? '').trim()); if (stock >= 0 && no(r[stock])) return false; if (avail >= 0 && /out of stock|out_of_stock|rupture|indisponible|epuise|discontinued/.test(IMP.norm(r[avail]))) return false; return money < 0 || !String(r[money] ?? '').trim() || /^(eur|€)$/i.test(String(r[money]).trim());
  });
  const rows = keep.map(i => csv.rows[i]), lines = keep.map(i => csv.lines[i]), one = {...csv, rows, lines}, {out, sus} = IMP.toProducts(one, map, {supplier: s, unit: IMP.unitOf(one, map), ht: IMP.isHT(csv.head[map.p] || ''), date});
  const odd = new Set(sus.map(x => x.p)); return {all: csv.rows.length, out: out.filter(p => p.p > 0 && !odd.has(p) && (p.use || p.open || p.c !== 'Autre'))};
}
/* Choix stable d'une semaine à l'autre : d'abord ce qui était déjà là, puis les fiches complètes, réparties entre les types de produits */
export function choose(L, had, max = MAX) {
  if (L.length <= max) return L; const G = new Map(), rank = p => (had.has(p.id) ? 0 : 2) + (p.est ? 1 : 0);
  for (const p of L.map(p => [rank(p), IMP.hash(p.id), p]).sort((a, b) => a[0] - b[0] || (a[1] < b[1] ? -1 : 1))) { const k = p[2].use || p[2].k; (G.get(k) || G.set(k, []).get(k)).push(p[2]); }
  const out = [], Q = [...G.values()]; for (let i = 0; out.length < max; i++) for (const q of Q) if (q[i] && out.length < max) out.push(q[i]); return out;
}
/* Ancien catalogue + produits lus → nouveau. Un prix qui bouge de plus de moitié attend d'être confirmé au passage suivant ; un catalogue qui fond de moitié aussi. */
export function update(old, L, {id, s, date, now = Date.now()}) {
  const was = new Map((old?.items || []).map(p => [p.id, p])), notes = []; if (!L.length) return {cat: old, notes: ['aucun produit utilisable dans le flux'], ok: false};
  if (was.size >= 20 && L.length < was.size / 2 && !(old.low && Math.abs(L.length - old.low) <= old.low * .3)) return {cat: {...old, low: L.length}, notes: [`${L.length} produits au lieu de ${was.size} : ancien catalogue gardé, à confirmer au prochain passage`], ok: false};
  let held = 0, up = 0, added = 0; const items = choose(L, was).map(p => {
    const {src, date: d, s: n, ...q} = p, o = was.get(p.id); if (!o) { added++; return q; } if (o.p === q.p) return q;
    const r = q.p / o.p; if ((r > 1.5 || r < .5) && !(o.next && Math.abs(q.p / o.next - 1) <= .1)) { held++; return {...q, p: o.p, next: q.p}; } up++; return q;
  }), has = new Set(items.map(p => p.id)), gone = Object.fromEntries(Object.entries(old?.gone || {}).filter(([k, t]) => !has.has(k) && now - t < KEEP_GONE * DAY)); let lost = 0;
  for (const k of was.keys()) if (!has.has(k)) { gone[k] = now; lost++; }
  if (held) notes.push(`${held} prix en attente de confirmation`); return {cat: {v: 1, id, s, date, items, gone}, notes, ok: true, up, added, lost};
}
/* Message d'erreur sans adresse ni clé */
const safe = e => String(e?.message || e).replace(/https?:\/\/\S+/g, '[adresse]').slice(0, 160);
async function get(url) {
  for (let n = 1; ; n++) {
    try { const r = await fetch(url, {signal: AbortSignal.timeout(240000), headers: {'user-agent': 'atelier-catalogues/1.0'}}); if (!r.ok) throw Error(`réponse ${r.status}`); return Buffer.from(await r.arrayBuffer()); }
    catch (e) { if (n > 2 || /réponse 4/.test(e.message)) throw Error(/réponse/.test(e.message) ? e.message : 'téléchargement impossible'); await new Promise(ok => setTimeout(ok, n * 5000)); }
  }
}
export async function run(dir, text, load = get) {
  const {out: S, bad} = sources(text), now = Date.now(), date = new Date(now).toLocaleDateString('fr-FR', {timeZone: 'Europe/Paris'}), file = id => join(dir, id + '.json'), json = p => { try { return JSON.parse(read(p, 'utf8')); } catch { return null; } };
  mkdirSync(dir, {recursive: true}); const list = [], log = [];
  for (const {id, s, url} of S) {
    const old = json(file(id)); let r;
    try { const p = products(unpack(await load(url)), s, date); r = update(old, p.out, {id, s, date, now}); } catch (e) { r = {cat: old, notes: [safe(e)], ok: false}; }
    if (r.cat) write(file(id), JSON.stringify(r.cat)); list.push({id, s, n: r.cat?.items?.length || 0, date: r.cat?.date || '', ok: r.ok, note: r.notes.join(' ; ')});
    log.push(`${r.ok ? 'OK' : 'À VÉRIFIER'} ${s} : ${r.cat?.items?.length || 0} produits${r.ok ? `, ${r.up} prix changés, ${r.added} nouveaux, ${r.lost} disparus` : ''}${r.notes.length ? ` (${r.notes.join(' ; ')})` : ''}`);
  }
  for (const f of readdirSync(dir)) if (f.endsWith('.json') && f !== 'index.json' && !S.some(s => s.id + '.json' === f)) rmSync(join(dir, f));      // fournisseur retiré de la liste
  if (bad) log.push(`À VÉRIFIER : ${bad} ligne(s) de la liste mal écrite(s) ou en double. Format attendu : Nom = https://…`);
  write(join(dir, 'index.json'), JSON.stringify({v: 1, date, at: now, bad, list}, null, 1)); return {list, log, bad};
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const dir = process.argv[2]; if (!dir) throw Error('dossier manquant');
  if (process.argv.includes('--check')) { const i = existsSync(join(dir, 'index.json')) ? JSON.parse(read(join(dir, 'index.json'), 'utf8')) : null, L = (i?.list || []).filter(x => !x.ok); if (L.length || i?.bad) { console.error('À vérifier : ' + [...L.map(x => `${x.s} (${x.note})`), i.bad && `${i.bad} ligne(s) de la liste`].filter(Boolean).join(', ')); process.exit(1); } console.log('Rien à signaler.'); }
  else if (!sources(process.env.FLUX_FOURNISSEURS).out.length && !process.env.FLUX_FOURNISSEURS?.trim()) console.log('Aucun flux configuré : rien à faire.');
  else { const {log} = await run(dir, process.env.FLUX_FOURNISSEURS); console.log(log.join('\n')); if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, '## Catalogues\n\n' + log.map(l => '- ' + l).join('\n') + '\n'); }
}
