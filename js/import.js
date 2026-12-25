/* Lecture des catalogues fournisseurs (CSV, Excel, flux d'affiliation) : colonnes, prix, unités, dimensions et type de produit détectés. */
(function (root) {
const CAT = typeof module !== 'undefined' ? require('./catalog.js') : root.CAT;
const norm = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const cell = v => String(v ?? '').trim();
/* Découpe une ligne après l'autre. Un guillemet jamais refermé est traité comme un caractère ordinaire. */
function split(text, sep, max = Infinity) {
  const rows = [], n = text.length; let row = [], f = '', q = null, i = 0; const back = () => { i = q.i; rows.length = q.rows; row = q.row; f = '"'; q = null; };
  for (; i <= n; i++) {
    const c = text[i];
    if (q) {
      if (c === undefined || i - q.i > 20000) { back(); continue; }
      if (c !== '"') f += c; else if (text[i + 1] === '"') { f += '"'; i++; }
      else { let j = i + 1; while (text[j] === ' ') j++; if (j >= n || text[j] === sep || text[j] === '\n' || text[j] === '\r') { if (q.odd && f.includes('\n')) { back(); continue; } q = null; i = j - 1; } else { q.odd = 1; f += '"'; } }
    } else if (c === '"' && !f.trim()) { q = {i, rows: rows.length, row: [...row]}; f = ''; }
    else if (c === sep) { row.push(f); f = ''; }
    else if (c === '\n' || c === undefined) { if (c || f || row.length) { row.push(f.replace(/\r$/, '')); rows.push(row); if (rows.length >= max) break; } row = []; f = ''; }
    else f += c;
  }
  return rows;
}
/* Tableau brut → en-tête (cherché dans les premières lignes) et lignes utiles */
function table(rows) {
  let at = 0, score = 0;
  rows.slice(0, 15).forEach((r, i) => { const m = guess(r.map(cell)), s = Object.keys(m).length + (m.n != null && m.p != null ? 2 : 0); if (s > score) { score = s; at = i; } });
  const bare = !score && rows[0]?.some(x => /^-?[\d\s.,]+\s*€?$/.test(cell(x))), wide = Math.max(0, ...rows.slice(0, 50).map(r => r.length));
  while (!score && at < rows.length - 1 && !rows[at].some(cell)) at++;
  const head = bare ? Array.from({length: wide}, (_, i) => `Colonne ${i + 1}`) : (rows[at] || []).map(cell), out = [], lines = [];
  rows.forEach((r, i) => { if ((bare || i > at) && r.some(cell)) { out.push(r); lines.push(i + 1); } });
  return {head, rows: out, lines, score};
}
function parseCSV(text) {
  text = text.replace(/^\ufeff/, ''); if (!text.includes('\n')) text = text.replace(/\r/g, '\n');
  const given = text.match(/^"?sep=(.)"?\r?\n/i); if (given) text = text.slice(given[0].length);
  const sep = given ? given[1] : [';', '\t', '|', ','].map(c => {
    const r = split(text, c, 40), t = table(r), n = {}; for (const x of r) if (x.length > 1) n[x.length] = (n[x.length] || 0) + 1;
    return [c, t.score * 100 + Math.max(0, ...Object.values(n))];
  }).sort((a, b) => b[1] - a[1])[0][0];
  return table(split(text, sep));
}
/* « 1 299,00 € », « 1,299.00 », « 49€90 », « 1 299 € / 1 499 € » → premier nombre. dec : signes toujours décimaux (« 1,299 » vaut 1299 sinon). */
const NUM = Object.fromEntries(['', ',', '.', '.,'].map(d => [d, new RegExp(`-?(?:([1-9]\\d{0,2})([ '’${[...'.,'].filter(c => !d.includes(c)).join('')}])\\d{3}(?:\\2\\d{3})*(?!\\d)(?:[.,]\\d+)?|\\d+(?:[.,]\\d+)?)`)]));
function num(v, dec = '') {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  const s = String(v ?? '').replace(/\s/g, ' ').replace(/(\d) ?(?:€|eur) ?(\d\d)(?! ?[\d€.,])/i, '$1.$2'), m = s.match(NUM[dec]); if (!m) return null;
  let t = m[0]; if (m[2]) { const g = t.lastIndexOf(m[2]); t = t.slice(0, g + 4).split(m[2]).join('') + t.slice(g + 4); }
  const n = parseFloat(t.replace(',', '.')); return Number.isFinite(n) ? n : null;
}
/* Signe décimal d'une colonne de prix : révélé par les prix à 1 ou 2 décimales */
const decimal = vals => { const n = {',': 0, '.': 0}; for (const v of vals) { const m = typeof v === 'string' && v.match(/\d([.,])\d{1,2}(?!\d)/); if (m) n[m[1]]++; } return n[','] > n['.'] ? ',' : n['.'] ? '.' : ''; };
const FIELDS = {
  n: ['Nom', ['nom', 'name', 'product name', 'designation', 'libelle', 'produit', 'titre', 'title', 'article', 'description']],
  p: ['Prix', []],
  s: ['Fournisseur', ['fournisseur', 'merchant name', 'marque', 'brand', 'brand name', 'enseigne', 'vendeur', 'supplier', 'fabricant']],
  ref: ['Référence', ['reference', 'ref', 'sku', 'merchant product id', 'product id', 'id', 'code article', 'code', 'ean', 'aw product id', 'gtin', 'article']],
  c: ['Catégorie', ['categorie', 'category', 'merchant category', 'category name', 'famille', 'rayon', 'product type']],
  w: ['Largeur', ['largeur', 'width', 'larg', 'longueur', 'length', 'long', 'l']],
  d: ['Profondeur', ['profondeur', 'depth', 'prof', 'p']],
  h: ['Hauteur', ['hauteur', 'height', 'haut', 'h']],
  dim: ['Dimensions (texte)', ['dimensions', 'dimension', 'taille', 'size', 'encombrement']],
  pack: ['Surface par paquet', ['conditionnement', 'surface par paquet', 'surface par carton', 'm2 par paquet', 'm2 par carton', 'm2 par colis', 'colisage', 'surface', 'couverture', 'contenance']],
  col: ['Couleur', ['couleur', 'coloris', 'colour', 'color', 'teinte']],
  url: ['Lien', ['url', 'lien', 'link', 'aw deep link', 'merchant deep link', 'deep link', 'product url']],
};
const plain = h => norm(h).replace(/²/g, '2').replace(/[_.:,;]+/g, ' ').replace(/\s+/g, ' ').trim();
const clean = h => plain(h).replace(/[([]\s*(en )?(cm|mm|m|€|eur|euros?|ttc|ht)\s*[)\]]/g, '').replace(/\s(en )?(cm|mm|m)$/, '').trim();
const isHT = h => /\bht\b|hors taxe/.test(plain(h)) && !/\bttc\b/.test(plain(h));
const perM2 = h => /m2\b|metre carre/.test(plain(h)) && !/par (paquet|carton|colis)/.test(plain(h));
function priceRank(h) {
  const s = plain(h); if (!/\b(prix|price|tarif|pu|pv|montant)\b/.test(s) || /barre|ancien|\bold\b|\brrp\b|avant|livraison|deliver|shipping|remise|devise/.test(s)) return 0;
  return 5 + (/\bttc\b/.test(s) ? 4 : 0) + (/^(prix|price|search price|tarif)( ttc| ht)?$/.test(s) ? 2 : 0) + (/vente|public/.test(s) ? 1 : 0) - (/achat/.test(s) ? 3 : 0) - (/promo|sale|solde|base|display/.test(s) ? 1 : 0);
}
function guess(head) {
  const H = head.map(clean), m = {}, used = new Set();
  const take = (k, i) => { if (i >= 0 && !used.has(i) && m[k] == null) { m[k] = i; used.add(i); } };
  const best = head.map((h, i) => [priceRank(h), i]).sort((a, b) => b[0] - a[0] || a[1] - b[1])[0]; if (best?.[0]) take('p', best[1]);
  for (const [k, [, syn]] of Object.entries(FIELDS)) for (const s of syn) take(k, H.findIndex((h, i) => h === s && !used.has(i)));
  for (const [k, [, syn]] of Object.entries(FIELDS)) if (m[k] == null) for (const s of syn) take(k, H.findIndex((h, i) => !used.has(i) && (h.startsWith(s + ' ') || s.length > 3 && h.startsWith(s)) && !(k === 'n' && /fournisseur|marque|merchant|categor|enseigne|court$/.test(h) && H.length > 2 && !/libelle|designation/.test(h)) && !(s.length < 3 && k !== 'ref')));
  if (m.d == null) { const L = H.findIndex(h => /^(longueur|length|long)\b/.test(h)), l = H.findIndex(h => /^(largeur|width|larg)\b/.test(h)); if (L >= 0 && l >= 0) { m.w = L; m.d = l; } }   // longueur × largeur
  return m;
}
/* Unité des colonnes de dimensions : écrite dans l'en-tête, sinon déduite de l'ordre de grandeur */
function unitOf({head, rows}, map) {
  const K = ['w', 'd', 'h', 'dim'].filter(k => map[k] != null); for (const k of K) { const u = plain(head[map[k]]).match(/\b(mm|cm)\b|\((m)\)|\ben (m)$/); if (u) return u[1] || 'm'; }
  const v = rows.slice(0, 400).flatMap(r => K.filter(k => k !== 'dim').map(k => cell(r[map[k]])).filter(x => !/[a-z]/i.test(x)).map(x => num(x, '.,'))).filter(x => x > 0).sort((a, b) => a - b), md = v[v.length >> 1];
  return md >= 350 ? 'mm' : md < 4 && v.at(-1) < 8 && v.some(x => x % 1) ? 'm' : 'cm';
}
const U = {mm: .1, cm: 1, m: 100}, r1 = v => Math.round(v * 10) / 10;
/* « L160 x P90 x H75 cm », « 160L x 90P », « Ø 80 », « 160 x 90 x 75 cm » → cm */
const TAG = {l: 'w', la: 'w', lg: 'w', long: 'w', larg: 'w', largeur: 'w', longueur: 'w', p: 'd', pr: 'd', prof: 'd', profondeur: 'd', h: 'h', ht: 'h', haut: 'h', hauteur: 'h', width: 'w', depth: 'd', height: 'h', w: 'w', d: 'd'};
const TAGS = Object.keys(TAG).sort((a, b) => b.length - a.length).join('|'), N = '(\\d+(?:[.,]\\d+)?)\\s*(mm|cm|m)?';
const RE1 = new RegExp(`(?:^|[^a-z])(${TAGS})\\)?\\.?\\s*[:=]?\\s*${N}(?![a-z0-9])`, 'g'), RE2 = new RegExp(`${N}\\s*\\(?(${TAGS})\\)?(?![a-z0-9])`, 'g'), RE3 = new RegExp(`${N}\\s*x\\s*${N}(?:\\s*x\\s*${N})?`), REO = new RegExp(`(?:ø|⌀|diam(?:etre|\\.)?|\\bd\\.)\\s*:?\\s*${N}`);
function dims(t, unit) {
  const s = norm(t).replace(/[×*]/g, 'x').replace(/(\d) (\d{3})(?= ?(mm|x|$))/g, '$1$2').replace(/(\d)(?:\/\d+)+/g, '$1'), o = {}, wide = [];
  const put = (tag, v, u) => { const k = TAG[tag]; if (k === 'w') wide.push([num(v, '.,'), u]); else o[k] ??= [num(v, '.,'), u]; };
  const ro = s.match(REO); if (ro) o.w = o.d = [num(ro[1], '.,'), ro[2]];
  for (const m of s.matchAll(RE1)) put(m[1], m[2], m[3]);
  if (!wide.length && !o.d && !o.h) { const L = [...s.matchAll(RE2)]; if (L.length > 1) L.forEach(m => put(m[3], m[1], m[2])); }
  if (wide.length) { o.w = wide[0]; if (wide.length > 1 && !o.d) { const v = x => x[0] * U[x[1] || 'cm']; if (v(wide[1]) > v(wide[0])) wide.reverse(); [o.w, o.d] = wide; } }
  if (!Object.keys(o).length) { const m = s.match(RE3); if (m) { o.w = [num(m[1], '.,'), m[2]]; o.d = [num(m[3], '.,'), m[4]]; if (m[5]) o.h = [num(m[5], '.,'), m[6]]; } }
  const tail = (s.match(/\d\s*(mm|cm|m)\b/g) || []).map(x => x.replace(/[\d\s]/g, '')).pop(), r = {};
  for (const k in o) { const v = o[k][0] * U[o[k][1] || tail || unit || 'cm']; if (v > 0 && v < 1500) r[k] = r1(v); }
  return r;
}
/* mots-clés → [forme, catégorie, dimensions par défaut] ; du plus précis au plus général */
const KIND = [
  [/^(housse|coussin|plaid|drap|linge|parure|couette|oreiller|taie|surmatelas|protege|nappe)/, 'box', 'Déco', 50, 50, 15], [/^tapis de souris/, 'box', 'Bureau', 25, 20, 1],
  [/^(robinet|mitigeur|melangeur)/, 'box', 'Salle de bain', 20, 20, 25], [/colonne de douche/, 'box', 'Salle de bain', 30, 45, 110], [/^tete de lit/, 'box', 'Chambre', 160, 8, 110], [/cadre de lit/, 'bed', 'Chambre', 166, 208, 95],
  [/canape.*angle|angle.*canape/, 'corner', 'Salon', 260, 190, 85], [/canape|sofa|banquette/, 'sofa', 'Salon', 210, 92, 85],
  [/fauteuil.*bureau|chaise.*bureau/, 'armchair', 'Bureau', 62, 62, 105], [/fauteuil/, 'armchair', 'Salon', 78, 82, 85],
  [/table.*(chevet|nuit)|\bchevet/, 'cabinet', 'Chambre', 45, 38, 50], [/table basse.*rond/, 'roundtable', 'Salon', 80, 80, 38], [/table basse/, 'table', 'Salon', 110, 60, 40],
  [/bout de canape|gueridon/, 'roundtable', 'Salon', 45, 45, 50],
  [/meuble.*(tv|tele)|banc tv/, 'cabinet', 'Salon', 160, 40, 48], [/televis|\btv\b/, 'tv', 'Salon', 123, 8, 72, 55],
  [/plaque.*(cuisson|induction|gaz|vitro)|table (de cuisson|induction)/, 'hob', 'Électroménager', 60, 62, 90], [/table.*rond/, 'roundtable', 'Salle à manger', 110, 110, 75],
  [/lampadaire/, 'lamp', 'Luminaires', 38, 38, 160], [/lampe|applique/, 'smalllamp', 'Luminaires', 25, 25, 45], [/suspension|lustre|plafonnier/, 'pendant', 'Luminaires', 45, 45, 40, 180],
  [/tapis|\brug\b/, 'rug', 'Déco', 230, 160, 1], [/miroir|tableau|cadre/, 'mirror', 'Déco', 70, 3, 100, 75], [/^(double )?(rideau|voilage)|paire de rideau/, 'curtain', 'Déco', 140, 10, 240], [/plante/, 'plant', 'Déco', 55, 55, 150],
  [/\btable\b/, 'table', 'Salle à manger', 160, 90, 75], [/tabouret|pouf/, 'round', 'Salon', 40, 40, 45], [/chaise/, 'chair', 'Salle à manger', 45, 50, 82], [/\bbanc\b/, 'bench', 'Salle à manger', 140, 38, 45],
  [/\blit\b|sommier|matelas/, 'bed', 'Chambre', 166, 208, 95], [/bibliotheque|etagere/, 'shelf', 'Rangement', 80, 30, 180],
  [/armoire|dressing|penderie|colonne|vitrine/, 'tall', 'Rangement', 100, 60, 200], [/vasque|lavabo|lave-?mains/, 'basin', 'Salle de bain', 60, 46, 85], [/commode|buffet|enfilade|chiffonnier|meuble a chaussures|caisson/, 'cabinet', 'Rangement', 100, 45, 80],
  [/bureau/, 'desk', 'Bureau', 140, 70, 75], [/console/, 'desk', 'Rangement', 100, 35, 80],
  [/micro-?\s?onde/, 'box', 'Électroménager', 50, 40, 30], [/refrigerateur|frigo|congelateur/, 'fridge', 'Électroménager', 60, 65, 186], [/\bfour\b/, 'oven', 'Électroménager', 60, 60, 60], [/lave-?\s?(linge|vaisselle)|seche-?\s?linge/, 'washer', 'Électroménager', 60, 60, 85], [/hotte/, 'hood', 'Électroménager', 60, 48, 60, 155],
  [/\bwc\b|toilette/, 'toilet', 'Salle de bain', 37, 66, 80], [/baignoire/, 'bath', 'Salle de bain', 170, 70, 58], [/douche/, 'shower', 'Salle de bain', 90, 90, 200],
  [/evier/, 'sink', 'Cuisine', 80, 62, 90], [/meuble haut/, 'wallcab', 'Cuisine', 60, 37, 70, 145], [/meuble bas/, 'base', 'Cuisine', 60, 62, 90], [/ilot/, 'island', 'Cuisine', 160, 90, 92],
  [/radiateur|seche-?\s?serviette/, 'radiator', 'Chauffage', 90, 11, 58, 12], [/poele/, 'stove', 'Chauffage', 55, 48, 110],
];
const EN = [[/corner (sofa|couch)/g, 'canape d angle'], [/coffee table/g, 'table basse'], [/(bedside table|nightstand)/g, 'table de chevet'], [/tv (stand|unit|bench)/g, 'meuble tv'], [/floor lamp/g, 'lampadaire'], [/pendant (light|lamp)/g, 'suspension'], [/(office|desk) chair/g, 'chaise de bureau'], [/\barmchair/g, 'fauteuil'], [/\bchair/g, 'chaise'], [/(wardrobe|closet)/g, 'armoire'], [/(bookcase|shelf|shelves)/g, 'etagere'], [/\bbed\b/g, 'lit'], [/\bmattress/g, 'matelas'], [/\bdesk\b/g, 'bureau'], [/(sideboard|chest of drawers|dresser)/g, 'commode'], [/\blamp\b/g, 'lampe'], [/\bmirror\b/g, 'miroir'], [/\bstool\b/g, 'tabouret'], [/\bbench\b/g, 'banc'], [/\bcurtains?\b/g, 'rideau'], [/\bbathtub\b/g, 'baignoire'], [/\bcouch\b/g, 'canape']];
/* texte normalisé, au singulier et avec les termes anglais courants traduits */
const words = t => { t = norm(t); for (const [a, b] of EN) t = t.replace(a, b); return [t, t.replace(/([a-z]{3,})[sx]\b/g, '$1')]; };
const kind = (n, c = '') => { for (const T of [words(n), words(c)]) { const k = KIND.find(r => T.some(t => r[0].test(t))); if (k) return {k: k[1], c: k[2], w: k[3], d: k[4], h: k[5], z: k[6] || 0}; } return {k: 'box', c: 'Autre', w: 60, d: 60, h: 60, z: 0}; };
/* mots-clés de revêtement → [usage, motif, revêtement générique de référence] */
const FIN = [
  [/plinthe(?!.*(chauff|electri))/, 'skirt', 'plain', 'plinthe'], [/peinture.*plafond|plafond.*peinture/, 'ceil', 'plain', 'plafond'], [/papier peint|panoramique|toile de verre|intisse/, 'wall', 'plain', 'papier'],
  [/faience|carrelage.*(mural|mur\b)|credence/, 'wall', 'tile', 'faience'], [/peinture(?!.*(radiateur|\bfer\b|metal|boiserie|meuble|volet|aerosol))|enduit decoratif/, 'wall', 'plain', 'lin'],
  [/carrelage|gres cerame|tomette|carreau/, 'floor', 'tile', 'carrb'], [/parquet/, 'floor', 'wood', 'parquet'], [/(sol|lame|dalle).*(vinyle|pvc|lvt)|(vinyle|pvc|lvt).*(sol|lame|dalle|clipser)|\blino/, 'floor', 'tile', 'vinyle'], [/(sol|lame|lame de).*stratifie|stratifie.*(sol|lame|\bac\d)|\bstratifie.*\d mm/, 'floor', 'wood', 'strat'], [/moquette/, 'floor', 'plain', 'moquette'], [/beton cire/, 'floor', 'plain', 'beton'],
];
const EXTRA = /sous-?\s?couche|\bcolle\b|\bjoint|croisillon|pinceau|rouleau (a|de|pour) pein|bac a peinture|nettoyant|barre de seuil|profile|ruban|kit de pose|perceuse|coupe-?carr|nuancier|echantillon/;
const COLORS = [[/chene.*gris|gris.*chene/, '#b5a797'], [/noyer|wenge/, '#7a5136'], [/anthracite|graphite/, '#55585c'], [/\bnoir|black/, '#2f2f31'], [/chene|oak|hetre|pin\b/, '#c9a26d'], [/terracotta|terre cuite|brique/, '#c1714f'], [/beige|sable|lin\b/, '#d9cdb8'], [/taupe/, '#a3958a'], [/creme|ivoire|ecru/, '#f0e8d8'], [/bleu nuit|marine/, '#33475f'], [/bleu|blue/, '#6d8aa5'], [/sauge/, '#a9b59b'], [/vert|green/, '#7f9a80'], [/rose|pink/, '#e2bdb3'], [/rouge|bordeaux|\bred\b/, '#9e4a41'], [/jaune|ocre|moutarde/, '#d9ae57'], [/marron|brun|chocolat/, '#7b5b47'], [/gris|grey|gray/, '#a9a9a8'], [/blanc|white/, '#f2f0ec']];
const color = t => String(t).match(/#[\da-f]{6}\b/i)?.[0].toLowerCase() || (t = norm(t), COLORS.find(c => c[0].test(t))?.[1]) || '';
/* Famille d'un produit : revêtement {use, tex, base}, ouverture {open} ou null (mobilier) */
function family(n, c = '') {
  const [a, b] = words(n), C = words(c), hit = T => FIN.find(f => T.some(t => f[0].test(t)));
  if (EXTRA.test(a)) return null;
  if (/^(bloc[- ]?)?porte-?\s?fenetre|^baie|^bloc baie/.test(a)) return {open: /^baie/.test(a) ? 'baie' : 'portefenetre'};
  if (/^(bloc[- ]?porte|porte)\b(?![- ]?(manteau|serviette|savon|revue|parapluie|bouteille|papier|rouleau|cle|couteau|bagage|vetement|document|photo|plante|bougie|cintre|torchon|brosse|balai))/.test(b) && !/placard|douche|meuble|cuisine|garage|armoire|frigo/.test(a)) return {open: /coulissant|galandage/.test(a) ? 'coulissante' : /entree|palier|blindee/.test(a) ? 'entree' : 'porte'};
  if (/^(fenetre|velux|chassis)/.test(b)) return {open: 'fenetre'};
  const f = hit([a, b]); if (f) { const i = b.search(f[0]), k = KIND.find(r => r[0].test(b)); if (k && b.search(k[0]) < i) return null; return {use: f[1], tex: f[2], base: f[3]}; }
  if (kind(n).k === 'box' && kind(n).c === 'Autre') { const g = hit(C); if (g) return {use: g[1], tex: g[2], base: g[3]}; }
  return null;
}
const TYPES = {auto: 'Détection automatique', item: 'Mobilier et équipement', floor: 'Revêtements de sol', wall: 'Revêtements muraux', ceil: 'Plafonds', skirt: 'Plinthes', open: 'Portes et fenêtres'};
const hash = s => { let a = 0xdeadbeef, b = 0x41c6ce57; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); a ^= a >>> 15; b ^= b >>> 13; } return (a >>> 0).toString(36) + (b >>> 0).toString(36); };
/* Pose HT : celle du produit générique de même forme et de taille proche */
const labOf = p => { const L = (p.open ? CAT.openings : CAT.items).filter(i => i.k === p.k && i.u === 'u').sort((a, b) => (a.c !== p.c) - (b.c !== p.c) || Math.abs(a.w - p.w) - Math.abs(b.w - p.w)); return L[0]?.lab || 0; };
const link = u => /^https?:\/\//i.test(u || '') ? u : '';
const FINBASE = {floor: ['tile', 'carrb'], wall: ['plain', 'lin'], ceil: ['plain', 'plafond'], skirt: ['plain', 'plinthe']};
/* Conditionnement : colonne du fichier, sinon le nom (« 10 L », « barre 2,40 m »), sinon à l'unité de mesure */
function packing(n, use, base, raw, per) {
  const t = norm(n).replace(/²/g, '2'), L = +(t.match(/(\d+(?:[.,]\d+)?)\s*(?:l\b|litres?)/)?.[1] || '').replace(',', '.'), v = num(raw, '.,'), litre = /\bl\b|litre/.test(norm(raw)), ml = +(t.match(/(\d+(?:[.,]\d+)?)\s*m(?:l|etres?)?\b(?!2)/)?.[1] || '').replace(',', '.'), paint = ['lin', 'plafond'].includes(base);
  if (per && !(paint && (L || litre))) return v > 0 && !litre ? {pack: v, pn: 'paquet', mul: v} : {pack: 1, pn: use === 'skirt' ? 'm' : 'm²', mul: 1};
  if (v > 0 && !litre) return {pack: v, pn: paint ? 'pot' : base === 'papier' ? 'rouleau' : use === 'skirt' ? 'barre' : 'paquet', mul: 1};
  if (paint) { const q = litre && v || L; return {pack: q ? r1(q * 5) : 12.5, pn: q ? `pot ${String(q).replace('.', ',')} L` : 'pot', mul: 1, est: 1}; }   // 10 m²/L, deux couches
  if (base === 'papier') return {pack: 5.3, pn: 'rouleau', mul: 1, est: 1};
  if (use === 'skirt') return ml > 0 && ml < 6 ? {pack: ml, pn: `barre ${String(ml).replace('.', ',')} m`, mul: 1} : {pack: 2.4, pn: 'barre 2,4 m', mul: 1, est: 1};
  return {pack: 1, pn: 'm²', mul: 1, est: 1};
}
/* → {out : produits, bad : lignes ignorées, dup : doublons, sus : produits douteux [{p, t}]} */
function toProducts({head = [], rows, lines}, map, {supplier = '', unit = 'cm', ht = false, date = '', type = 'auto', per} = {}) {
  const out = [], bad = [], sus = [], at = (r, k) => map[k] == null ? '' : cell(r[map[k]]), dec = decimal(rows.map(r => r[map.p])), m2 = per ?? perM2(head[map.p] || ''), groups = new Map(); let dup = 0;
  rows.forEach((r, i) => {
    const n = at(r, 'n').replace(/\s+/g, ' ').slice(0, 160), price = map.p == null ? null : num(r[map.p], dec);
    if (!n || price == null || price < 0) return bad.push(lines?.[i] ?? i + 2);
    const cat = at(r, 'c'), F = type === 'auto' ? family(n, cat) : type === 'item' ? null : type === 'open' ? family(n)?.open ? family(n) : {open: 'porte'} : family(n, cat)?.use === type ? family(n, cat) : {use: type, tex: FINBASE[type][0], base: FINBASE[type][1]};
    const s = at(r, 's') || supplier || 'Mon fournisseur', raw = at(r, 'ref'), broken = /^\d+(?:[.,]\d+)?e\+?\d+$/i.test(raw), ref = broken ? '' : raw, tint = at(r, 'col'), why = [], p = {n, s, ref};
    if (broken) why.push('référence abîmée par Excel');
    const D = {...dims(n, unit), ...(map.dim != null ? dims(at(r, 'dim'), unit) : {})};
    for (const k of ['w', 'd', 'h']) { const x = at(r, k), v = num(typeof r[map[k]] === 'number' ? r[map[k]] : x, '.,'), u = x.toLowerCase().match(/\d\s*(mm|cm|m)\b/)?.[1]; if (v > 0) D[k] = r1(v * U[u || unit]); }
    let val = price * (ht ? 1.2 : 1);
    if (F?.use) {
      const g = CAT.finishes.find(f => f.id === F.base), k = packing(n, F.use, F.base, at(r, 'pack'), m2 && F.use !== 'skirt'); val *= k.mul;
      Object.assign(p, {c: 'Revêtements', use: F.use, k: 'rug', w: 60, d: 60, h: 1, z: 0, pack: k.pack, pn: k.pn, tex: F.tex, col: color(tint) || color(n) || g.col, lab: g.lab, u: 'u'}); if (k.est && !m2) p.est = 1;
      if (k.pack > 200) why.push('conditionnement inhabituel'); else if (val / k.pack > 400) why.push('prix au m² très élevé');
    } else {
      const o = F?.open && CAT.openings.find(x => x.id === F.open), g = o || kind(n, cat);
      if (o) { D.h ??= D.d; D.w ??= +(n.match(/\b(\d{2,3}) ?cm\b/)?.[1] || 0); if (D.w > D.h && o.k !== 'window' && o.k !== 'bay') [D.w, D.h] = [D.h, D.w]; delete D.d; }
      if (g.k === 'bed' && D.w > D.d) [D.w, D.d] = [D.d, D.w];
      const K = o ? ['w', 'h'] : ['w', 'd', 'h'], miss = K.filter(k => !(D[k] > 0 && D[k] < 1500));
      Object.assign(p, {c: g.c, k: g.k, w: g.w, d: g.d, h: g.h, z: g.z || 0}, Object.fromEntries(K.filter(k => !miss.includes(k)).map(k => [k, D[k]])), {u: 'u', ...(o ? {open: 1} : {}), ...(miss.length ? {est: 1} : {})}); p.lab = labOf(p);
      if (K.some(k => !miss.includes(k) && D[k] > 500)) why.push('dimension supérieure à 5 m'); else if (Math.max(p.w, p.d, p.h) < 8) why.push('dimensions minuscules');
    }
    p.p = Math.round(val * 100) / 100; if (!p.p) why.push('prix nul'); else if (p.p > 30000) why.push('prix très élevé');
    if (head.length && r.length > head.length && r.slice(head.length).some(cell)) why.push('trop de colonnes sur la ligne : prix peut-être coupé');
    Object.assign(p, {url: link(at(r, 'url')), src: 'imp', date});
    const key = norm(s) + ':' + norm(ref || n); let G = groups.get(key); if (!G) groups.set(key, G = []);
    const full = norm(`${n} ${tint}`); if (G.some(x => x.full === full)) return dup++;                     // même article répété : le premier est gardé
    G.push({p, full, key}); if (tint && !norm(n).includes(norm(tint))) p.tint = tint; if (why.length) sus.push({p, t: why.join(', '), line: lines?.[i] ?? i + 2}); out.push(p);
  });
  for (const G of groups.values()) for (const {p, full, key} of G) { const k = G.length > 1 ? key + ':' + full : key; if (G.length > 1 && p.tint) p.n += ', ' + p.tint; delete p.tint; p.id = p.use ? 'fin-' + hash(k) : 'imp:' + k; }
  return {out: out.map(({id, ...p}) => ({id, ...p})), bad, dup, sus};
}
/* Fusion : même fournisseur + même référence = prix, date et lien mis à jour ; les corrections faites à la main (ed) et les dimensions connues restent */
const KEEP = ['w', 'd', 'h', 'z', 'k', 'c', 'open', 'lab', 'use', 'pack', 'pn', 'tex', 'col', 'est'];
function merge(lib, add) {
  const m = new Map(lib.map(p => [p.id, p])), r = {added: 0, changed: 0, same: 0}, name = new Map(lib.map(p => [norm(p.s), p.s]));
  for (const p of add) {
    const o = m.get(p.id), q = {...p, s: name.get(norm(p.s)) ?? p.s}; name.set(norm(q.s), q.s);
    if (o && !p.ed && (o.ed || q.est && !o.est || !!o.open !== !!q.open)) { for (const k of KEEP) k in o ? q[k] = o[k] : delete q[k]; if (o.ed) { q.ed = 1; q.n = o.n; } }
    if (!o) r.added++; else if (o.p !== q.p) r.changed++; else r.same++; m.set(q.id, q);
  }
  return {lib: [...m.values()], ...r};
}
const toCSV = rows => '\ufeff' + rows.map(r => r.map(v => { let s = typeof v === 'number' ? String(v).replace('.', ',') : String(v ?? ''); if (typeof v !== 'number' && /^[=+\-@\t]/.test(s)) s = "'" + s; return /[";\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }).join(';')).join('\r\n');
/* Identifiant stable : fournisseur + référence (ou nom) */
const idOf = p => { const k = norm(p.s) + ':' + norm(p.ref || p.n); return p.use ? 'fin-' + hash(k) : 'imp:' + k; };
const api = {idOf, norm, table, parseCSV, num, FIELDS, TYPES, guess, isHT, perM2, unitOf, family, color, hash, labOf, dims, kind, toProducts, merge, toCSV, link};
if (typeof module !== 'undefined') module.exports = api; else root.IMP = api;
})(this);
