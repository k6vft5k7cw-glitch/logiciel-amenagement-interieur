/* Lecture des catalogues fournisseurs (CSV, TSV, flux d'affiliation) : colonnes, prix, dimensions et catégorie détectés. */
(function (root) {
const norm = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
function parseCSV(text) {
  text = text.replace(/^\ufeff/, '');
  const head = text.slice(0, (text.search(/\r?\n/) + 1 || text.length + 1) - 1);
  const sep = [';', '\t', '|', ','].map(c => [c, head.split(c).length]).sort((a, b) => b[1] - a[1])[0][0];
  const rows = []; let row = [], f = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
    else if (c === '"' && f === '') q = true;
    else if (c === sep) { row.push(f); f = ''; }
    else if (c === '\n') { row.push(f.replace(/\r$/, '')); rows.push(row); row = []; f = ''; }
    else f += c;
  }
  if (f || row.length) { row.push(f.replace(/\r$/, '')); rows.push(row); }
  const all = rows.filter(r => r.some(x => x.trim()));
  return {head: (all.shift() || []).map(h => h.trim()), rows: all};
}
/* « 1 299,00 € », « 1,299.00 », « EUR 49.9 » */
function num(v) {
  let s = String(v ?? '').replace(/[^\d.,-]/g, ''); if (!/\d/.test(s)) return null;
  const c = s.lastIndexOf(','), d = s.lastIndexOf('.');
  if (c >= 0 && d >= 0) s = c > d ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  else if (c >= 0) s = s.split(',').length > 2 ? s.replace(/,/g, '') : s.replace(',', '.');
  else if (s.split('.').length > 2) s = s.replace(/\./g, '');
  const n = parseFloat(s); return Number.isFinite(n) ? n : null;
}
const FIELDS = {
  n: ['Nom', ['nom', 'name', 'product_name', 'designation', 'libelle', 'produit', 'titre', 'title', 'article']],
  p: ['Prix', ['prix', 'price', 'search_price', 'prix ttc', 'prix_ttc', 'store_price', 'tarif', 'prix public', 'prix ht', 'pu', 'sale_price']],
  s: ['Fournisseur', ['fournisseur', 'merchant_name', 'marque', 'brand', 'brand_name', 'enseigne', 'vendeur', 'supplier']],
  ref: ['Référence', ['reference', 'ref', 'sku', 'merchant_product_id', 'product_id', 'id', 'code', 'ean', 'aw_product_id', 'gtin']],
  c: ['Catégorie', ['categorie', 'category', 'merchant_category', 'category_name', 'famille', 'rayon', 'product_type']],
  w: ['Largeur', ['largeur', 'width', 'larg', 'l', 'longueur', 'length']],
  d: ['Profondeur', ['profondeur', 'depth', 'prof', 'p']],
  h: ['Hauteur', ['hauteur', 'height', 'haut', 'h']],
  dim: ['Dimensions (texte)', ['dimensions', 'dimension', 'taille', 'size', 'encombrement']],
  url: ['Lien', ['url', 'lien', 'link', 'aw_deep_link', 'merchant_deep_link', 'deep_link', 'product_url']],
};
function guess(head) {
  const H = head.map(h => norm(h).replace(/\s*\((cm|mm|m|€|eur|ttc|ht)\)\s*/g, '').trim()), m = {}, used = new Set();
  const take = (k, i) => { if (i >= 0 && !used.has(i) && m[k] == null) { m[k] = i; used.add(i); } };
  for (const [k, [, syn]] of Object.entries(FIELDS)) for (const s of syn) take(k, H.indexOf(s));
  for (const [k, [, syn]] of Object.entries(FIELDS)) if (m[k] == null) for (const s of syn) if (s.length > 3) take(k, H.findIndex((h, i) => !used.has(i) && h.startsWith(s)));
  return m;
}
/* « L160 x P90 x H75 cm », « 160 x 90 x 75 cm », « Largeur 160 cm » → cm */
function dims(t, unit) {
  const s = norm(t).replace(/×/g, 'x'), o = {}, U = {mm: .1, cm: 1, m: 100};
  const tag = {l: 'w', la: 'w', larg: 'w', largeur: 'w', longueur: 'w', p: 'd', prof: 'd', profondeur: 'd', h: 'h', ht: 'h', haut: 'h', hauteur: 'h'};
  for (const m of s.matchAll(/(?:^|[^a-z])(largeur|longueur|larg|la|l|profondeur|prof|p|hauteur|haut|ht|h)\.?\s*:?\s*(\d+(?:[.,]\d+)?)\s*(mm|cm|m)?(?![a-z0-9])/g)) if (o[tag[m[1]]] == null) o[tag[m[1]]] = [num(m[2]), m[3]];
  if (!Object.keys(o).length) {
    const m = s.match(/(\d+(?:[.,]\d+)?)\s*(mm|cm|m)?\s*x\s*(\d+(?:[.,]\d+)?)\s*(mm|cm|m)?(?:\s*x\s*(\d+(?:[.,]\d+)?)\s*(mm|cm|m)?)?/);
    if (m) { o.w = [num(m[1]), m[2]]; o.d = [num(m[3]), m[4]]; if (m[5]) o.h = [num(m[5]), m[6]]; }
  }
  const tail = (s.match(/\d\s*(mm|cm|m)\b/g) || []).map(x => x.replace(/[\d\s]/g, '')).pop();
  const r = {}; for (const k in o) { const v = o[k][0] * U[o[k][1] || tail || unit || 'cm']; if (v > 0 && v < 1500) r[k] = Math.round(v * 10) / 10; }
  return r;
}
/* mots-clés → [forme, catégorie, dimensions par défaut] ; du plus précis au plus général */
const KIND = [
  [/canape.*angle|angle.*canape/, 'corner', 'Salon', 260, 190, 85], [/canape|sofa|banquette/, 'sofa', 'Salon', 210, 92, 85],
  [/fauteuil.*bureau|chaise.*bureau/, 'armchair', 'Bureau', 62, 62, 105], [/fauteuil/, 'armchair', 'Salon', 78, 82, 85],
  [/table.*(chevet|nuit)|\bchevet/, 'cabinet', 'Chambre', 45, 38, 50], [/table basse.*rond/, 'roundtable', 'Salon', 80, 80, 38], [/table basse/, 'table', 'Salon', 110, 60, 40],
  [/bout de canape|gueridon/, 'roundtable', 'Salon', 45, 45, 50],
  [/meuble.*(tv|tele)|banc tv/, 'cabinet', 'Salon', 160, 40, 48], [/televis|\btv\b/, 'tv', 'Salon', 123, 8, 72, 55],
  [/plaque|table de cuisson/, 'hob', 'Électroménager', 60, 62, 90], [/table.*rond/, 'roundtable', 'Salle à manger', 110, 110, 75],
  [/lampe|applique/, 'smalllamp', 'Luminaires', 25, 25, 45], [/lampadaire/, 'lamp', 'Luminaires', 38, 38, 160], [/suspension|lustre|plafonnier/, 'pendant', 'Luminaires', 45, 45, 40, 180],
  [/tapis|\brug\b/, 'rug', 'Déco', 230, 160, 1], [/miroir|tableau|cadre/, 'mirror', 'Déco', 70, 3, 100, 75], [/rideau|voilage/, 'curtain', 'Déco', 140, 10, 240], [/plante/, 'plant', 'Déco', 55, 55, 150],
  [/\btable\b/, 'table', 'Salle à manger', 160, 90, 75], [/tabouret|pouf/, 'round', 'Salon', 40, 40, 45], [/chaise/, 'chair', 'Salle à manger', 45, 50, 82], [/\bbanc\b/, 'bench', 'Salle à manger', 140, 38, 45],
  [/\blit\b|sommier|matelas/, 'bed', 'Chambre', 166, 208, 95], [/bibliotheque|etagere/, 'shelf', 'Rangement', 80, 30, 180],
  [/armoire|dressing|penderie|colonne/, 'tall', 'Rangement', 100, 60, 200], [/commode|buffet|enfilade|chiffonnier|meuble a chaussures|caisson/, 'cabinet', 'Rangement', 100, 45, 80],
  [/bureau/, 'desk', 'Bureau', 140, 70, 75], [/console/, 'desk', 'Rangement', 100, 35, 80],
  [/refrigerateur|frigo|congelateur/, 'fridge', 'Électroménager', 60, 65, 186], [/\bfour\b/, 'oven', 'Électroménager', 60, 60, 60], [/lave-?\s?(linge|vaisselle)|seche-?\s?linge/, 'washer', 'Électroménager', 60, 60, 85], [/hotte/, 'hood', 'Électroménager', 60, 48, 60, 155],
  [/\bwc\b|toilette/, 'toilet', 'Salle de bain', 37, 66, 80], [/baignoire/, 'bath', 'Salle de bain', 170, 70, 58], [/douche/, 'shower', 'Salle de bain', 90, 90, 200], [/vasque|lavabo|lave-?mains/, 'basin', 'Salle de bain', 60, 46, 85],
  [/evier/, 'sink', 'Cuisine', 80, 62, 90], [/meuble haut/, 'wallcab', 'Cuisine', 60, 37, 70, 145], [/meuble bas/, 'base', 'Cuisine', 60, 62, 90], [/ilot/, 'island', 'Cuisine', 160, 90, 92],
  [/radiateur|seche-?\s?serviette/, 'radiator', 'Chauffage', 90, 11, 58, 12], [/poele/, 'stove', 'Chauffage', 55, 48, 110],
];
const kind = (n, c = '') => { for (const t of [norm(n), norm(c)]) { const k = KIND.find(r => r[0].test(t)); if (k) return {k: k[1], c: k[2], w: k[3], d: k[4], h: k[5], z: k[6] || 0}; } return {k: 'box', c: 'Autre', w: 60, d: 60, h: 60, z: 0}; };
const link = u => /^https?:\/\//i.test(u || '') ? u : '';
function toProducts({rows}, map, {supplier = '', unit = 'cm', ht = false, date = ''} = {}) {
  const U = {mm: .1, cm: 1, m: 100}[unit], out = [], bad = [], at = (r, k) => map[k] == null ? '' : String(r[map[k]] ?? '').trim();
  rows.forEach((r, i) => {
    const n = at(r, 'n').slice(0, 160), price = num(at(r, 'p'));
    if (!n || price == null || price < 0) return bad.push(i + 2);
    const g = kind(n, at(r, 'c')), D = {...dims(n, unit), ...(map.dim != null ? dims(at(r, 'dim'), unit) : {})};
    for (const k of ['w', 'd', 'h']) { const v = num(at(r, k)); if (v > 0) D[k] = Math.round(v * U * 10) / 10; }
    const s = at(r, 's') || supplier || 'Mon fournisseur', ref = at(r, 'ref');
    const miss = ['w', 'd', 'h'].filter(k => !(D[k] > 0 && D[k] < 1500));
    out.push({id: 'imp:' + norm(s) + ':' + norm(ref || n), n, s, ref, c: g.c, k: g.k, w: g.w, d: g.d, h: g.h, ...Object.fromEntries(['w', 'd', 'h'].filter(k => !miss.includes(k)).map(k => [k, D[k]])), z: g.z,
      p: Math.round(price * (ht ? 1.2 : 1) * 100) / 100, u: 'u', lab: 0, url: link(at(r, 'url')), src: 'imp', date, ...(miss.length ? {est: 1} : {})});
  });
  return {out, bad};
}
/* Fusion : même fournisseur + même référence = mise à jour du prix */
function merge(lib, add) {
  const m = new Map(lib.map(p => [p.id, p])), r = {added: 0, changed: 0, same: 0};
  for (const p of add) { const o = m.get(p.id); if (!o) r.added++; else if (o.p !== p.p) r.changed++; else r.same++; m.set(p.id, p); }
  return {lib: [...m.values()], ...r};
}
const toCSV = rows => '\ufeff' + rows.map(r => r.map(v => { let s = typeof v === 'number' ? String(v).replace('.', ',') : String(v ?? ''); if (typeof v !== 'number' && /^[=+\-@\t]/.test(s)) s = "'" + s; return /[";\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }).join(';')).join('\r\n');
const api = {norm, parseCSV, num, FIELDS, guess, dims, kind, toProducts, merge, toCSV, link};
if (typeof module !== 'undefined') module.exports = api; else root.IMP = api;
})(this);
