/* Lecture des textes d'un plan : cotes, surfaces et noms de pièces, puis échelle déduite des cotes. Calculs purs ; la reconnaissance des lettres est fournie de l'extérieur. */
(function (root) {
const T = typeof module !== 'undefined' ? require('./trace.js') : root.TRACE;
const norm = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const med = L => L.slice().sort((a, b) => a - b)[L.length >> 1];

/* ---------- où sont les textes ---------- */
/* Groupes de caractères : {x, y, w, h, v} ; v = 1 pour un texte écrit de bas en haut. glued : lettres floues qui se touchent, admises jusqu'à la longueur d'un mot */
function words(ink, w, h, glued) {
  const {id, L} = T.regions(ink, w, h), top = Math.max(16, Math.max(w, h) / 22), C = [];
  L.forEach((r, i) => { if (!r) return; const a = r.X - r.x + 1, b = r.Y - r.y + 1; if (Math.max(a, b) < 6 && Math.max(a, b) > 1 || Math.max(a, b) >= 6 && (Math.max(a, b) <= top || glued && Math.min(a, b) <= top && Math.max(a, b) <= top * 6 && r.n > a * b * .18) && r.n > 5) C.push({x: r.x, y: r.y, X: r.X + 1, Y: r.Y + 1, w: a, h: b, n: r.n, id: i, big: Math.max(a, b) >= 6}); });
  /* un sens : 0 à l'horizontale, 1 en tournant les axes */
  const flow = v => {
    const A = C.filter(c => c.big).map(c => v ? {a: c.y, A: c.Y, b: c.x, B: c.X, c} : {a: c.x, A: c.X, b: c.y, B: c.Y, c}).filter(q => { const t = q.B - q.b, l = q.A - q.a; return t >= 8 && t <= top && l <= t * (glued ? 9 : 1.7); }).sort((p, q) => p.a - q.a), up = A.map((_, i) => i), root = i => up[i] === i ? i : up[i] = root(up[i]);
    for (let i = 0; i < A.length; i++) for (let j = i + 1; j < A.length; j++) { const p = A[i], q = A[j], t = Math.max(p.B - p.b, q.B - q.b); if (q.a - p.A > t * 1.1) { if (q.a - p.a > top * 3) break; continue; } const o = Math.min(p.B, q.B) - Math.max(p.b, q.b); if (o > .6 * Math.min(p.B - p.b, q.B - q.b) && Math.min(p.B - p.b, q.B - q.b) > .5 * t) up[root(j)] = root(i); }
    const G = new Map(); A.forEach((q, i) => { const k = root(i); (G.get(k) || G.set(k, []).get(k)).push(q); }); return [...G.values()].map(g => ({g, v}));
  };
  /* chaque caractère va au plus long de ses deux groupes */
  const all = [...flow(0), ...flow(1)].map(o => { const f = o.g, t = med(f.map(q => q.B - q.b)); return {...o, r: (Math.max(...f.map(q => q.A)) - Math.min(...f.map(q => q.a))) / t}; }).filter(o => o.g.length > 1 || glued && o.r > 1.6).sort(glued ? (a, b) => b.r - a.r : (a, b) => b.g.length - a.g.length || a.v - b.v), used = new Set(), out = [];
  for (const {g, v} of all) {
    const f = g.filter(q => !used.has(q.c)); if (!f.length || !glued && f.length < 2 || f.length < g.length * .6) continue; f.forEach(q => used.add(q.c)); const t = med(f.map(q => q.B - q.b)), a = Math.min(...f.map(q => q.a)), A = Math.max(...f.map(q => q.A)), b = Math.min(...f.map(q => q.b)), B = Math.max(...f.map(q => q.B)); if (B - b > t * 2.2) continue;
    /* virgules et points au pied des chiffres, accents, exposants */
    const ids = new Set(f.map(q => q.c.id)); for (const c of C) { const [p, P, q, Q] = v ? [c.y, c.Y, c.x, c.X] : [c.x, c.X, c.y, c.Y]; if (p >= a - t * .3 && P <= A + t * .9 && q >= b - t * .35 && Q <= B + t * .45) ids.add(c.id); }
    out.push({x: v ? b : a, y: v ? a : b, w: v ? B - b : A - a, h: v ? A - a : B - b, v, t, n: f.length, ids});
  }
  return {list: out, id};
}
/* Image d'un groupe seul, à l'horizontale, chiffres hauts de 36 points : {g, w, h} */
function crop(gray, w, h, id, z, turn = -1) {
  const m = Math.round(z.t * .45), x0 = z.x - m, y0 = z.y - m, W = z.w + 2 * m + (z.v ? 0 : Math.round(z.t * .6)), H = z.h + 2 * m + (z.v ? Math.round(z.t * .6) : 0), Y0 = z.v ? y0 - Math.round(z.t * .6) : y0, src = new Uint8Array(W * H).fill(255), near = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const X = x + x0, Y = y + Y0; if (X >= 0 && Y >= 0 && X < w && Y < h && z.ids.has(id[Y * w + X])) near[y * W + x] = 1; }
  const wide = T.dilate(near, W, H, 1); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (wide[y * W + x]) { const X = x + x0, Y = y + Y0; if (X >= 0 && Y >= 0 && X < w && Y < h) src[y * W + x] = gray[Y * w + X]; }
  const box = []; for (let y = Math.max(0, z.y - 2); y < Math.min(h, z.y + z.h + 2); y += 2) for (let x = Math.max(0, z.x - 2); x < Math.min(w, z.x + z.w + 2); x += 2) box.push(gray[y * w + x]); box.sort((a, b) => a - b);
  const paper = Math.max(40, box[box.length * .7 | 0] * .94);      // papier ombré ramené au blanc
  for (let i = 0; i < src.length; i++) src[i] = Math.min(255, src[i] / paper * 255);
  const [rw, rh] = z.v ? [H, W] : [W, H], k = Math.min(6, 36 / z.t), ow = Math.max(1, Math.round(rw * k)), oh = Math.max(1, Math.round(rh * k)), g = new Uint8Array(ow * oh);
  const at = (x, y) => z.v ? turn < 0 ? src[(H - 1 - x) * W + y] : src[x * W + (W - 1 - y)] : src[y * W + x];
  for (let y = 0; y < oh; y++) for (let x = 0; x < ow; x++) { const u = Math.min(rw - 1.001, Math.max(0, (x + .5) / k - .5)), v = Math.min(rh - 1.001, Math.max(0, (y + .5) / k - .5)), i = u | 0, j = v | 0, a = u - i, b = v - j, i1 = Math.min(rw - 1, i + 1), j1 = Math.min(rh - 1, j + 1); g[y * ow + x] = (at(i, j) * (1 - a) + at(i1, j) * a) * (1 - b) + (at(i, j1) * (1 - a) + at(i1, j1) * a) * b; }
  return {g, w: ow, h: oh};
}

/* ---------- ce qu'ils disent ---------- */
/* « 5,20 », « 5.20 m », « 5m20 », « 520 », « 5200 » → longueurs possibles en cm ; « 21,84 m² » → surface ; « 5,00 x 4,48 » → deux longueurs */
function parse(s) {
  const t = norm(s).replace(/[|!\[\]{}'’`"“”‘]/g, ' ').replace(/(\d)\s*[,.;:]\s*(\d)/g, '$1.$2').replace(/m\s*[°º*?³]+/g, 'm2').replace(/(\d)\s*°/g, '$1').replace(/^(\D{0,2}\d{1,2}) (\d{2})(?= ?m)/, '$1.$2').replace(/(\d)[ .]?[do0]{2} ?m\b/g, '$1.00m').replace(/²/g, '2').replace(/\s+/g, ' ').trim(), num = x => { const v = +x; return x.includes('.') ? v * 100 : NaN; };
  let m = t.match(/(?<!\d)(\d{1,3}(?:\.\d{1,2})?)\s*m\s*[2z?*7](?!\d)/); if (m) return {area: /^\d{3}$/.test(m[1]) ? +m[1] / 100 : +m[1]}; m = t.match(/^\D{0,2}(\d{3,4})\s*m\s*[2z?*7]\D{0,2}$/); if (m) return {area: +m[1] / 100};
  m = t.match(/(\d{1,2}\.\d{1,2})\s*m?\s*[x×*]\s*(\d{1,2}\.\d{1,2})/); if (m) return {pair: [num(m[1]), num(m[2])]};
  m = t.match(/^\D{0,2}(\d{1,2})\s*m\s*(\d{2})\D{0,2}$/); if (m) return {len: [+m[1] * 100 + +m[2]]};
  m = t.match(/^\D{0,2}(\d{1,2}\.\d{1,3})\s*(m|cm)?\D{0,2}$/); if (m) return {len: [m[2] === 'cm' ? +m[1] : num(m[1])]};
  m = t.match(/^(\d{3,4}\.\d)\s*(cm)?$/); if (m) return {len: [+m[1]]};
  m = t.match(/^\D{0,1}(\d{2,5})\s*(mm|cm|m)?\D{0,1}$/); if (m) { const v = +m[1]; return {len: m[2] === 'mm' ? [v / 10] : m[2] === 'cm' ? [v] : v >= 2500 ? [v / 10, v] : v >= 100 ? [v, v / 10] : [v]}; }
  return null;
}
const NAMES = [['Salle de bain', /salle de? ?bain|\bsdb\b|s\.? ?d\.? ?b\b|salle d.?eau|\bs[da][e£]|\bbains?\b|bathroom|shower/], ['WC', /^\W*w\.? ?c\W*$|toilet|\bwc\b/], ['Cuisine', /cuisine|kitchen|\bcuis\b/], ['Chambre', /chamb|bedroom|\bch\.? ?\d|suite/], ['Bureau', /bureau|\bstudy|office/], ['Entrée', /entree|\ben ?t?r? ?e?e\b|\bhall\b|degagement|couloir|\bdgt\b|palier|entry/], ['Dressing', /dress|penderie|wardrobe/], ['Séjour', /sejour|salon|living|salle a manger|piece de vie|piece a vivre|dining/]];
const ACC = {sejour: 'Séjour', entree: 'Entrée', degagement: 'Dégagement', cellier: 'Cellier', garage: 'Garage', buanderie: 'Buanderie', placard: 'Placard', rangement: 'Rangement', terrasse: 'Terrasse', balcon: 'Balcon', commun: 'Partie commune', 'piece de vie': 'Pièce de vie', veranda: 'Véranda'};
/* « CHAMBRE 1 » → {type: 'Chambre', name: 'Chambre 1'} */
function name(s) {
  const t = norm(s).replace(/[^a-z0-9£ .'’/-]/g, ' ').replace(/\s+/g, ' ').trim(); if (!/[a-z]{2}|^w\.? ?c/.test(t)) return null; if (/sejour|salon|living|piece (de|a) vi/.test(t) && /cuis|kitchen/.test(t)) return {type: 'Séjour', name: 'Séjour cuisine'}; const hit = NAMES.find(n => n[1].test(t)), a = Object.keys(ACC).find(k => t.includes(k)); if (!hit && !a) return null;
  const d = t.match(/\b(\d)\b/), type = hit ? hit[0] : 'Autre'; let n = a && (!hit || type !== 'Séjour' || a === 'sejour') ? ACC[a] : type; if (type === 'Séjour' && /salon/.test(t) && a !== 'sejour') n = 'Salon'; if (type === 'Salle de bain' && /eau|\bs[da][e£]|shower/.test(t)) n = 'Salle d’eau'; return {type, name: n + (d ? ' ' + d[1] : '')};
}

/* ---------- échelle ---------- */
/* Segments droits (lignes de cotes, murs) : [{v, c, a, b}] position c, de a à b */
function lines(ink, w, h, min) {
  const out = [];
  for (const v of [0, 1]) {
    const [N, L, dn, dl] = v ? [w, h, 1, w] : [h, w, w, 1]; let open = [];
    for (let c = 0; c < N; c++) { const next = []; for (let i = 0; i < L;) { if (!ink[c * dn + i * dl]) { i++; continue; } let j = i, gap = 0, e = i; while (j < L && gap <= 2) { if (ink[c * dn + j * dl]) { e = j; gap = 0; } else gap++; j++; } if (e - i >= min) { const o = open.find(o => Math.min(o.e, e) - Math.max(o.i, i) > .5 * Math.min(o.e - o.i, e - i)); if (o) { o.C = c; o.e = Math.max(o.e, e); o.i = Math.min(o.i, i); next.push(o); } else { const q = {v, c, C: c, i, e}; out.push(q); next.push(q); } } i = j; } open = next; }
  }
  return out.map(o => ({v: o.v, c: (o.c + o.C) / 2, t: o.C - o.c + 1, a: o.i, b: o.e + 1}));
}
/* Repères le long d'une ligne de cote : bouts, traits qui la croisent, obliques et flèches */
function marks(ink, w, h, l, t) {
  const at = (p, q) => { const x = l.v ? q : p, y = l.v ? p : q; return x >= 0 && y >= 0 && x < w && y < h && ink[y * w + x]; }, r = Math.max(3, Math.round(t * .35)), half = Math.ceil(l.t / 2) + 1, P = [];
  let on = 0; for (let p = l.a - 2; p <= l.b + 2; p++) { let up = 0, dn = 0; for (let k = half; k <= half + r; k++) { for (const s of [0, -1, 1]) { if (at(p + s * (k > half + 1 ? 1 : 0), Math.round(l.c) - k)) { up++; break; } } for (const s of [0, -1, 1]) if (at(p + s * (k > half + 1 ? 1 : 0), Math.round(l.c) + k)) { dn++; break; } } const hit = up + dn >= r && up > 1 && dn > 1; if (hit) { if (!on) P.push([p, p]); else P.at(-1)[1] = p; } on = hit; }
  const M = P.filter(q => q[1] - q[0] < t * 1.5).map(q => (q[0] + q[1]) / 2); for (const e of [l.a, l.b]) if (!M.some(m => Math.abs(m - e) < t * .8)) M.push(e); return M.sort((a, b) => a - b);
}
/* Cotes lues + lignes → {kx, ky, n, used : [{v, a, b, c, cm}]} ou null. La bonne échelle est celle sur laquelle le plus de cotes s'accordent. */
function scale(ink, w, h, texts, rooms = []) {
  const nums = texts.filter(z => z.p?.len), L = lines(ink, w, h, Math.max(24, Math.min(w, h) / 40)), cand = [];
  nums.forEach((z, i) => {
    const mid = z.v ? z.y + z.h / 2 : z.x + z.w / 2, c0 = z.v ? z.x : z.y, c1 = z.v ? z.x + z.w : z.y + z.h;
    for (const l of L) { if (l.v !== z.v || mid < l.a - z.t || mid > l.b + z.t) continue; const off = l.c < c0 ? c0 - l.c : l.c > c1 ? l.c - c1 : 0; if (off > z.t * 2.2) continue;
      const M = marks(ink, w, h, l, z.t); let lo = null, hi = null; for (let a = 0; a < M.length; a++) for (let b = a + 1; b < M.length; b++) { const A = M[a], B = M[b], len = B - A; if (len < z.t * 1.2 || A > mid || B < mid) continue; const skew = Math.abs((A + B) / 2 - mid) / len; if (skew > .3) continue; for (const [j, cm] of z.p.len.entries()) if (cm >= 20 && cm <= 5000) cand.push({i, v: z.v, a: A, b: B, c: l.c, cm, k: cm / len, q: (1 - skew) * (off > z.t * 1.3 ? .6 : 1) * (j ? .6 : 1)}); } }
    /* ligne coupée par le nombre : les deux moitiés se rejoignent */
    const S = L.filter(l => l.v === z.v && l.c > c0 - 2 && l.c < c1 + 2), left = S.filter(l => l.b <= (z.v ? z.y : z.x) + z.t && (z.v ? z.y : z.x) - l.b < z.t * 1.5), right = S.filter(l => l.a >= (z.v ? z.y + z.h : z.x + z.w) - z.t && l.a - (z.v ? z.y + z.h : z.x + z.w) < z.t * 1.5);
    for (const p of left) for (const q of right) if (Math.abs(p.c - q.c) <= 3) { const A = marks(ink, w, h, p, z.t).filter(m => m < mid).slice(-3), B = marks(ink, w, h, q, z.t).filter(m => m > mid).slice(0, 3); for (const a of A) for (const b of B) { const skew = Math.abs((a + b) / 2 - mid) / (b - a); if (skew < .2) for (const cm of z.p.len) cand.push({i, v: z.v, a, b, c: p.c, cm, k: cm / (b - a), q: 1 - skew}); } }
  });
  const vote = (f, tol) => { let best = null; for (const s of f) { const by = new Map(); for (const c of f) { const d = Math.abs(Math.log(c.k / s.k)); if (d < tol) { const q = c.q * (1 - d / tol / 2); if (!(by.get(c.i)?.s >= q)) by.set(c.i, {s: q, c}); } } const sum = [...by.values()].reduce((t, x) => t + x.s, 0); if (!best || sum > best.sum) best = {sum, set: [...by.values()].map(x => x.c)}; } return best; };
  const fit = S => { let a = 0, b = 0; for (const c of S) { a += c.cm * (c.b - c.a); b += (c.b - c.a) ** 2; } return a / b; }, all = vote(cand, .06), zone = surfaces(texts, rooms);
  if (!all || all.set.length < 2) return zone;
  const k = fit(all.set), near = cand.filter(c => Math.abs(Math.log(c.k / k)) < .12), S = v => { const f = near.filter(c => c.v === v), wide = vote(f, .025)?.set || [], fine = vote(f, .008)?.set || []; return fine.length >= Math.max(2, wide.length * .5) ? fine : wide; };
  let X = S(0), Y = S(1); const same = vote(near, .008).set; if (same.length >= 3 && same.length >= (X.length + Y.length) * .6) { X = same.filter(c => !c.v); Y = same.filter(c => c.v); }
  let kx = X.length ? fit(X) : fit(Y), ky = Y.length ? fit(Y) : kx; if (Math.abs(Math.log(kx / ky)) > .06 && Math.min(X.length, Y.length) < 2) kx = ky = k;
  const used = [...X, ...Y]; if (used.length < 2 || used.length < 3 && nums.length > 6) return zone; return {kx, ky, n: used.length, total: nums.length, used, dims: [...(vote(near, .05)?.set || []), ...used], by: 'cotes'};
}
/* À défaut : surfaces écrites dans des pièces déjà cernées. rooms : [{pts, px2}] en pixels */
function surfaces(texts, rooms) {
  const R = []; for (const r of rooms) { const z = texts.filter(z => (z.p?.area > 1 || z.p?.pair) && r.has(z.x + z.w / 2, z.y + z.h / 2)); if (z.length) R.push(Math.sqrt(z.reduce((s, z) => s + (z.p.area ? z.p.area * 1e4 : z.p.pair[0] * z.p.pair[1]), 0) / r.px2)); }
  const ok = R.map(k => R.filter(v => Math.abs(v / k - 1) < .06)).sort((a, b) => b.length - a.length)[0]; return ok?.length >= 2 && ok.length >= R.length / 2 ? {kx: med(ok), ky: med(ok), n: ok.length, total: R.length, used: [], by: 'surfaces'} : null;
}
/* Cotes hors tout écrites sans trait, aux angles du bâtiment : box = {x, y, X, Y}, son emprise en points */
function overall(fit, texts, box) {
  const used = []; for (const v of [0, 1]) { const [a, b, c] = v ? [box.y, box.Y, box.x] : [box.x, box.X, box.y], L = texts.filter(z => z.p?.len && z.v === v).flatMap(z => z.p.len.map(cm => ({v, a, b, c, cm, e: Math.abs(cm / (b - a) / (v ? fit.ky : fit.kx) - 1)}))).filter(o => o.e < .05).sort((p, q) => p.e - q.e); if (L[0]) used.push(L[0]); }
  if (!used.length) return fit; const k = v => { const o = used.find(o => o.v === v); return o && o.cm / (o.b - o.a); }; return {...fit, kx: k(0) || k(1), ky: k(1) || k(0), used};
}
/* Image agrandie : les petites écritures se découpent mal en dessous d'une quinzaine de points */
function grow(g, w, h, k) {
  const W = Math.round(w * k), H = Math.round(h * k), o = new Uint8Array(W * H);
  for (let y = 0, i = 0; y < H; y++) { const v = Math.min(h - 1.001, Math.max(0, (y + .5) / k - .5)), Y = v | 0, b = v - Y; for (let x = 0; x < W; x++, i++) { const u = Math.min(w - 1.001, Math.max(0, (x + .5) / k - .5)), X = u | 0, a = u - X, j = Y * w + X; o[i] = (g[j] * (1 - a) + g[j + 1] * a) * (1 - b) + (g[j + w] * (1 - a) + g[j + w + 1] * a) * b; } }
  return {g: o, w: W, h: H};
}
/* Tous les textes du plan. ocr({g, w, h}) → [texte, confiance 0-100]. Positions rendues dans l'image d'origine. */
function* texts(gray, w, h, ocr, max = 500) {
  const k = Math.min(2.5, Math.max(1, 2800 / Math.max(w, h))), G = k > 1.05 ? grow(gray, w, h, k) : {g: gray, w, h}, q = k > 1.05 ? k : 1, out = [];
  /* deux découpages : lettres séparées, puis lettres floues qui se touchent */
  const P = [[T.ink(G.g, G.w, G.h)], [T.ink(G.g, G.w, G.h, 205), true]].map(([m, glued]) => words(m, G.w, G.h, glued)), of = P.reduce((n, p) => n + Math.min(max, p.list.length), 0); let done = 0;
  const holds = (a, b) => { const x = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), y = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y); return x > 0 && y > 0 && x * y > .5 * Math.min(a.w * a.h, b.w * b.h); };
  for (const [n, {list, id}] of P.entries()) for (const z of list.slice(0, max)) {
    done++; const box = {x: z.x / q, y: z.y / q, w: z.w / q, h: z.h / q}, dup = out.filter(o => holds(o, box)); if (n && dup.some(o => (o.p || o.name) && o.c > 75 && o.w * o.h > box.w * box.h * .8)) continue;
    let [s, c] = ocr(crop(G.g, G.w, G.h, id, z)), p = parse(s), m = name(s);
    if (z.v && !p && !m && c < 85) { const r = ocr(crop(G.g, G.w, G.h, id, z, 1)); if (parse(r[0]) || name(r[0])) { [s, c] = r; p = parse(s); m = name(s); } }
    const t = {...box, t: z.t / q, v: z.v, s, c, p: c < 25 ? null : p, name: c < 20 ? null : m}, worth = o => (o.p || o.name ? 100 : 0) + o.c + 60 * Math.min(1, o.w * o.h / (t.w * t.h)); if (dup.length) { if (dup.some(o => worth(o) >= (t.p || t.name ? 160 : 60) + c)) continue; for (const o of dup) out.splice(out.indexOf(o), 1); } out.push(t); yield {done, of};
  }
  return out;
}
/* Textes d'un PDF, exacts : items de pdf.js + matrice de la page → même forme que texts(). Les morceaux d'une même ligne sont recollés. */
function typed(items, [a, b, c, d, e, f]) {
  const L = []; for (const i of items) {
    if (!i.str?.trim()) continue; const m = i.transform, x = a * m[4] + c * m[5] + e, y = b * m[4] + d * m[5] + f, ux = a * m[0] + c * m[1], uy = b * m[0] + d * m[1], z = Math.hypot(ux, uy) || 1, q = {s: i.str, x, y, u: [ux / z, uy / z], z: Math.hypot(a * m[2] + c * m[3], b * m[2] + d * m[3]), l: i.width * Math.hypot(a, b)};
    const p = L.findLast(p => { const g = (q.x - p.x) * p.u[0] + (q.y - p.y) * p.u[1] - p.l, h = Math.abs((q.x - p.x) * p.u[1] - (q.y - p.y) * p.u[0]); return p.u[0] * q.u[0] + p.u[1] * q.u[1] > .99 && h < p.z * .45 && g > -p.z * .4 && g < p.z * .7; });
    if (p) { const g = (q.x - p.x) * p.u[0] + (q.y - p.y) * p.u[1] - p.l; p.s += (g > p.z * .18 && !/\s$/.test(p.s) ? ' ' : '') + q.s; p.l = Math.max(p.l, g + p.l + q.l); } else L.push(q);
  }
  return L.map(q => { const t = q.z * .72, v = Math.abs(q.u[1]) > Math.abs(q.u[0]) ? 1 : 0, P = [[0, 0], [q.l, 0], [0, t], [q.l, t]].map(([g, h]) => [q.x + q.u[0] * g + q.u[1] * h, q.y + q.u[1] * g - q.u[0] * h]), X = P.map(p => p[0]), Y = P.map(p => p[1]), x = Math.min(...X), y = Math.min(...Y), s = q.s.trim(); return {x, y, w: Math.max(...X) - x, h: Math.max(...Y) - y, t, v, s, c: 99, p: parse(s), name: name(s)}; });
}
/* Rectangles à effacer avant de chercher les murs : textes et lignes de cotes, sans toucher aux traits qui les croisent */
function wipe(ink, w, h, texts, dims = []) {
  const T = texts.filter(z => z.p && z.c > 40 || z.name || z.c > 85 && /[a-z]{3}/i.test(z.s)).map(z => [z.x - 2, z.y - 2, z.w + 4 + (z.v ? 0 : z.t * .7), z.h + 4].map(Math.round)), D = [], seen = new Set();
  for (const d of dims) {
    const c = Math.round(d.c), key = [d.v, c >> 1, Math.round(d.a / 4), Math.round(d.b / 4)].join(); if (seen.has(key)) continue; seen.add(key); const at = (p, q) => { const x = d.v ? q : p, y = d.v ? p : q; return x >= 0 && y >= 0 && x < w && y < h && ink[y * w + x]; }, run = []; let q = c;      // q suit la ligne si elle penche un peu
    const walk = (from, to, s) => { q = c; for (let p = from; s > 0 ? p <= to : p >= to; p += s) { const g = [0, -1, 1, -2, 2].find(g => at(p, q + g)); if (g == null) { run.push([p, q, q]); continue; } let lo = q + g, hi = lo; while (at(p, lo - 1) && q - lo < 40) lo--; while (at(p, hi + 1) && hi - q < 40) hi++; run.push([p, lo, hi]); if (hi - lo < 5 && Math.abs((lo + hi) / 2 - c) < Math.max(4, (d.b - d.a) / 60)) q = Math.round((lo + hi) / 2); } }, mid = Math.round((d.a + d.b) / 2); walk(mid, Math.floor(d.a), -1); run.reverse(); walk(mid + 1, d.b, 1);
    const S = run.map(r => r[2] - r[1] + 1), t = med(S); if (t > Math.max(5, Math.max(w, h) / 350)) continue; let o = null;      // trait épais : c'est un mur
    for (const [i, [p, lo, hi]] of run.entries()) { if (S[i] > t + 2) { o = null; continue; } if (o && o.lo === lo && o.hi === hi) { o.n++; continue; } D.push(o = {p, lo, hi, n: 1}); o.v = d.v; }
  }
  return {T, D: D.map(o => o.v ? [o.lo - 3, o.p, o.hi - o.lo + 7, o.n] : [o.p, o.lo - 3, o.n, o.hi - o.lo + 7])};      // avec le flou de part et d'autre
}
/* Accord entre des pièces et les noms écrits : une pièce, un nom */
const score = (rooms, names, inside) => rooms.reduce((s, P) => { const n = names.filter(p => inside(p, P)).length; return s + (n === 1 ? 1 : n ? -.5 : -.4); }, 0);
/* Pièces (cm) ajustées aux cotes écrites : deux murs que relie une cote prennent exactement sa longueur */
function snap(pts, used, tol = 9) {
  const P = pts.map(p => p.slice()); let n = 0;
  for (const v of [0, 1]) { const vals = [...new Set(P.map(p => p[v]))], done = new Set(), C = used.filter(c => c.v === v); const H = []; for (const a of vals) for (const b of vals) if (b - a > 40) for (const c of C) { const e = Math.abs(b - a - c.cm), d = Math.abs(a - c.a) + Math.abs(b - c.b); if (e <= tol && Math.abs(a - c.a) <= tol * 1.6 && Math.abs(b - c.b) <= tol * 1.6) H.push([d, a, b, c.cm]); }
    for (const [, a, b, cm] of H.sort((x, y) => x[0] - y[0])) { if (done.has(a) || done.has(b)) continue; done.add(a).add(b); const A = Math.round((a + b - cm) / 2), B = Math.round((A + cm) * 10) / 10; pts.forEach((p, i) => { if (p[v] === a) P[i][v] = A; if (p[v] === b) P[i][v] = B; }); n++; } }
  return {pts: P, n};
}
/* Nom et type d'une pièce d'après les textes qu'elle contient */
function label(Z) {
  const N = Z.filter(z => z.name).sort((a, b) => b.t * (b.c + 50) - a.t * (a.c + 50)).map(z => z.name); if (!N.length) { const L = Z.filter(z => !z.p && !z.v && z.c > 60 && /[a-zà-ÿ]{2}/i.test(z.s)).sort((a, b) => a.x - b.x), a = L[0], b = L[1]; return L.length === 2 && Math.abs(a.y + a.h - b.y - b.h) < a.t ? name(a.s + ' ' + b.s) : null; }
  if (N.some(n => n.type === 'Séjour') && N.some(n => n.type === 'Cuisine')) return {type: 'Séjour', name: 'Séjour cuisine'}; return N[0];
}
const api = {typed, overall, wipe, score, label, snap, texts, words, crop, parse, name, lines, marks, scale};
if (typeof module !== 'undefined') module.exports = api; else root.COTES = api;
})(this);
