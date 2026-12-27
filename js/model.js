/* Géométrie, métrés, contrôles et chiffrage. Aucune dépendance au navigateur : testé par `npm test`. Unités : cm, degrés, euros. */
(function (root) {
const CAT = typeof module !== 'undefined' ? require('./catalog.js') : root.CAT;
const T = 12;                    // épaisseur de cloison
const BASE = 1.2;                // les prix produits sont stockés TTC à 20 %
const r2 = v => Math.round(+(v * 100).toFixed(6)) / 100;   // toFixed : 299,025 doit donner 299,03 malgré le binaire
const uid = () => Math.random().toString(36).slice(2, 9);
const rad = a => a * Math.PI / 180;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/* ---------- pièces ---------- */
const signed = pts => pts.reduce((s, [x, y], i) => { const [X, Y] = pts[(i + 1) % pts.length]; return s + x * Y - X * y; }, 0) / 2;
const area = pts => Math.abs(signed(pts)) / 1e4;              // m²
const orient = pts => signed(pts) < 0 ? pts.slice().reverse() : pts;
function edge(room, i) {
  const a = room.pts[i], b = room.pts[(i + 1) % room.pts.length], dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy) || 1e-6;
  const u = [dx / len, dy / len];
  return {a, b, len, u, n: [-u[1], u[0]], i};                 // n pointe vers l'intérieur
}
const edges = room => room.pts.map((_, i) => edge(room, i));
const perimeter = room => edges(room).reduce((s, e) => s + e.len, 0);
function inside([x, y], pts) {
  let c = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i], [xj, yj] = pts[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c;
  }
  return c;
}
function segCross(a, b, c, d) {
  const o = (p, q, r) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]));
  return o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0;
}
/* strict : refuse aussi un angle posé contre un autre mur de la pièce (passage de largeur nulle) */
function validRoom(pts, strict = false) {
  const n = pts.length;
  if (n < 3 || signed(pts) < 5000) return false;
  for (let i = 0; i < n; i++) {
    if (Math.hypot(pts[i][0] - pts[(i + 1) % n][0], pts[i][1] - pts[(i + 1) % n][1]) < 10) return false;
    for (let j = i + 2; j < n; j++) if (!(i === 0 && j === n - 1) && segCross(pts[i], pts[(i + 1) % n], pts[j], pts[(j + 1) % n])) return false;
    if (strict) for (let j = 0; j < n; j++) if (j !== i && j !== (i + 1) % n && segDist(pts[j], pts[i], pts[(i + 1) % n]) < 10) return false;
  }
  return true;
}
function segDist(p, a, b) {
  const x = b[0] - a[0], y = b[1] - a[1], t = clamp(((p[0] - a[0]) * x + (p[1] - a[1]) * y) / (x * x + y * y || 1), 0, 1);
  return Math.hypot(a[0] + x * t - p[0], a[1] + y * t - p[1]);
}
const centroid = pts => {
  const A = signed(pts) * 6; let x = 0, y = 0;
  pts.forEach(([a, b], i) => { const [c, d] = pts[(i + 1) % pts.length], k = a * d - c * b; x += (a + c) * k; y += (b + d) * k; });
  return A ? [x / A, y / A] : pts[0];
};
const roomAt = (st, x, y) => st.rooms.find(r => inside([x, y], r.pts));

/* ---------- ouvertures ---------- */
const THICK = 60, NEAR = 200;     // au-delà de 60 cm, le vide entre deux pièces n'est plus un mur ; au-delà de 200, le mur donne dehors
const extOf = st => st.ext || T;  // épaisseur des murs extérieurs, relevée sur le plan importé
/* Épaisseur du mur à l'endroit t : distance à la pièce d'en face, mur extérieur si rien n'est derrière, sinon cloison simple */
function depth(st, room, i, t) {
  const e = edge(room, i); let best = Infinity;
  for (const r of st.rooms) if (r !== room) for (const f of edges(r)) { if (f.u[0] * e.u[0] + f.u[1] * e.u[1] > -.999) continue; const d = -((f.a[0] - e.a[0]) * e.n[0] + (f.a[1] - e.a[1]) * e.n[1]), q = p => (p[0] - e.a[0]) * e.u[0] + (p[1] - e.a[1]) * e.u[1]; if (d > 3 && d <= NEAR && q(f.b) < t && q(f.a) > t && d < best) best = d; }
  return best === Infinity ? extOf(st) : best <= THICK ? best : T;
}
const openDepth = (st, o) => depth(st, st.rooms.find(r => r.id === o.room), o.edge, o.t + o.p.w / 2);
/* Masse des murs épais : plein entre deux pièces voisines et murs extérieurs, en rectangles [x, y, largeur, hauteur] ; holes : ouvertures qui les traversent {r, o} */
let massKey, massVal;
function infill(st) {
  const X0 = extOf(st), E = X0 > T ? X0 : 0, key = JSON.stringify([E, st.rooms.map(r => r.pts), st.openings.map(o => [o.id, o.room, o.edge, o.t, o.p])]); if (key === massKey) return massVal; massKey = key; const V = massVal = {mass: [], holes: []}; if (!st.rooms.length || st.rooms.length < 2 && !E) return V;
  for (const o of st.openings) { const R = st.rooms.find(r => r.id === o.room); if (!R) continue; const e = edge(R, o.edge), d = openDepth(st, o); if (d <= T + 1 || Math.min(Math.abs(e.u[0]), Math.abs(e.u[1])) > .02) continue; const p = [e.a[0] + e.u[0] * o.t, e.a[1] + e.u[1] * o.t], q = [p[0] + e.u[0] * o.p.w - e.n[0] * d, p[1] + e.u[1] * o.p.w - e.n[1] * d], x = Math.min(p[0], q[0]), y = Math.min(p[1], q[1]); V.holes.push({r: [x, y, Math.abs(p[0] - q[0]), Math.abs(p[1] - q[1])], o}); }
  const axis = k => [...new Set([...st.rooms.flatMap(r => r.pts.flatMap(p => E ? [p[k] - E, p[k], p[k] + E] : [p[k]])), ...V.holes.flatMap(h => [h.r[k], h.r[k] + h.r[k + 2]])].map(v => Math.round(v * 10) / 10))].sort((a, b) => a - b), X = axis(0), Y = axis(1), W = X.length - 1, H = Y.length - 1; if (W * H > 90000) return V;
  const mx = i => (X[i] + X[i + 1]) / 2, my = j => (Y[j] + Y[j + 1]) / 2, g = new Uint8Array(W * H), first = (A, v) => { let i = 0; while (i < A.length - 1 && (A[i] + A[i + 1]) / 2 < v) i++; return i; };
  const mark = (x0, y0, x1, y1, f) => { for (let j = first(Y, y0); j < H && my(j) < y1; j++) for (let i = first(X, x0); i < W && mx(i) < x1; i++) f(j * W + i, mx(i), my(j)); };
  for (const r of st.rooms) { const x = r.pts.map(p => p[0]), y = r.pts.map(p => p[1]); mark(Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y), (k, u, v) => { if (inside([u, v], r.pts)) g[k] = 1; }); }
  /* largeur du vide autour de chaque case, dans un sens puis dans l'autre ; Infinity s'il est ouvert sur le dehors */
  const spans = G => [1, 0].map(h => { const S = new Float32Array(W * H).fill(Infinity), [N, L, n, l, A] = h ? [H, W, W, 1, X] : [W, H, 1, W, Y]; for (let a = 0; a < N; a++) for (let b = 0, last = -1; b < L; b++) if (G[a * n + b * l]) { if (last >= 0) for (let c = last + 1; c < b; c++) S[a * n + c * l] = A[b] - A[last + 1]; last = b; } return S; });
  let G = g; for (const both of [0, 1]) { const [a, b] = spans(G), N = G.slice(); for (let k = 0; k < G.length; k++) if (!G[k]) { const p = a[k] <= THICK, q = b[k] <= THICK; if (both ? p && q : p || q) N[k] = 2; } G = N; }
  if (E) { const [a, b] = spans(g), add = new Uint8Array(W * H); for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) if (g[j * W + i] === 1 && (!i || !j || i === W - 1 || j === H - 1 || !g[j * W + i - 1] || !g[j * W + i + 1] || !g[(j - 1) * W + i] || !g[(j + 1) * W + i] || !g[(j - 1) * W + i - 1] || !g[(j - 1) * W + i + 1] || !g[(j + 1) * W + i - 1] || !g[(j + 1) * W + i + 1])) mark(X[i] - E, Y[j] - E, X[i + 1] + E, Y[j + 1] + E, k => { add[k] = 1; }); for (let k = 0; k < G.length; k++) if (add[k] && !G[k] && a[k] > NEAR && b[k] > NEAR) G[k] = 2;
    /* gaine ou décroché dans un mur extérieur : la façade reste continue, et les fentes sont pleines */
    const far = new Uint8Array(W * H); for (const r of st.rooms) for (const {a: p, b: q} of edges(r)) mark(Math.min(p[0], q[0]) - E - 35, Math.min(p[1], q[1]) - E - 35, Math.max(p[0], q[0]) + E + 35, Math.max(p[1], q[1]) + E + 35, k => { far[k] = 1; });
    for (const lim of [160, 35]) { const [c, d] = spans(G), N = G.slice(); for (let k = 0; k < G.length; k++) if (!G[k] && (lim < 40 || far[k] && a[k] > NEAR && b[k] > NEAR) && Math.min(c[k], d[k]) <= lim) N[k] = 2; G = N; } }
  for (const {r} of V.holes) mark(r[0], r[1], r[0] + r[2], r[1] + r[3], k => { if (G[k] === 2) G[k] = 3; });
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { if (G[j * W + i] !== 2) continue; let a = i, b = j; while (a + 1 < W && G[j * W + a + 1] === 2) a++; for (let ok = 1; ok && b + 1 < H;) { for (let k = i; k <= a; k++) if (G[(b + 1) * W + k] !== 2) { ok = 0; break; } if (ok) b++; } for (let y = j; y <= b; y++) for (let x = i; x <= a; x++) G[y * W + x] = 4; V.mass.push([X[i], Y[j], X[a + 1] - X[i], Y[b + 1] - Y[j]]); }
  return V;
}
/* Ouvertures percées dans un mur, y compris celles posées depuis la pièce voisine (t = début, en cm depuis l'angle). */
function edgeOpenings(st, room, i) {
  const e = edge(room, i), out = [];
  for (const o of st.openings) {
    if (o.room === room.id) { if (o.edge === i) out.push({o, t: o.t, own: true}); continue; }
    const R = st.rooms.find(r => r.id === o.room); if (!R) continue;
    const f = edge(R, o.edge); if (f.u[0] * e.u[0] + f.u[1] * e.u[1] > -0.999) continue;
    const m = o.t + o.p.w / 2, x = f.a[0] + f.u[0] * m - e.a[0], y = f.a[1] + f.u[1] * m - e.a[1];
    const dist = -(x * e.n[0] + y * e.n[1]), t = x * e.u[0] + y * e.u[1] - o.p.w / 2;
    if (dist > -3 && t + o.p.w > 1 && t < e.len - 1 && (dist < T + 6 || dist <= THICK && Math.abs(depth(st, R, o.edge, m) - dist) < 3)) out.push({o, t, own: false});
  }
  return out.sort((a, b) => a.t - b.t);
}
const isDoor = p => p.z === 0;
/* Zones au sol à laisser libres de part et d'autre d'un passage : [côté du vantail, autre côté] ; rien pour une fenêtre */
function doorZones(st, o) {
  const R = st.rooms.find(r => r.id === o.room); if (!R || o.p.k === 'window') return [];
  const e = edge(R, o.edge), dr = o.p.k === 'door', s = dr && o.out ? -1 : 1;
  const deep = openDepth(st, o), zone = (s, dep) => { const off = s < 0 ? deep : 0, P = (t, d) => [e.a[0] + e.u[0] * t + e.n[0] * s * (d + off), e.a[1] + e.u[1] * t + e.n[1] * s * (d + off)]; return [P(o.t, 0), P(o.t + o.p.w, 0), P(o.t + o.p.w, dep), P(o.t, dep)]; };
  return [zone(s, dr ? o.p.w : 60), zone(-s, 60)];
}
const doorZone = (st, o) => doorZones(st, o)[0] || null;
/* Bande de 25 cm devant une fenêtre, des deux côtés du mur : gênée par ce qui dépasse l'allège (o.p.z) */
function windowZones(st, o) { return o.p.k === 'window' ? doorZones(st, {...o, p: {...o.p, k: 'gap'}}).map(([a, b, c, d]) => { const k = 25 / 60, m = (p, q) => [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k]; return [a, b, m(b, c), m(a, d)]; }) : []; }
/* Début le plus proche de t où une largeur w tient sur le mur sans toucher une autre ouverture ; null si aucun */
function freeT(st, room, i, w, t, skip, pad = 0) {
  const L = edge(room, i).len; let c = 0, best = null;
  const gap = (a, b) => { if (b - a < w - .01) return; const q = clamp(t, a, Math.max(a, b - w)); if (best == null || Math.abs(q - t) < Math.abs(best - t)) best = q; };
  for (const x of edgeOpenings(st, room, i)) if (x.o.id !== skip) { gap(c, Math.min(L, x.t - pad)); c = Math.max(c, x.t + x.o.p.w + pad); }
  gap(c, L); return best;
}
/* Point du mur le plus proche de near (milieu par défaut) hors de toute ouverture : poignée du mur, ajout d'un angle ; null si le mur est plein */
const freeCut = (st, room, i, near = edge(room, i).len / 2, pad = 10) => { const t = freeT(st, room, i, pad * 2, near - pad); return t == null ? null : t + pad; };
/* Pièce située de l'autre côté du mur, à la distance t de l'angle */
function behind(st, room, i, t) { const e = edge(room, i), d = depth(st, room, i, t) + 8; return st.rooms.find(r => r !== room && inside([e.a[0] + e.u[0] * t - e.n[0] * d, e.a[1] + e.u[1] * t - e.n[1] * d], r.pts)) || null; }
/* Place d'une nouvelle ouverture : fenêtre et entrée sur l'extérieur, porte et passage plutôt vers une pièce voisine sans accès */
function openSpot(st, room, p) {
  const out = ['window', 'bay'].includes(p.k) || p.id === 'entree', es = edges(room).filter(e => e.len >= p.w).sort((a, b) => b.len - a.len); let second = null;
  for (const e of es) for (let k = 0, m = (e.len - p.w) / 2; k <= m + 10; k += 10) for (const t of k ? [m + k, m - k] : [m]) {
    const q = clamp(Math.round(t), 0, e.len - p.w), f = freeT(st, room, e.i, p.w, q, null, 5); if (f == null || Math.abs(f - q) > .5) continue;
    const N = behind(st, room, e.i, q + p.w / 2), full = N && behind(st, room, e.i, q + 2) === N && behind(st, room, e.i, q + p.w - 2) === N, spot = {room: room.id, edge: e.i, t: q};
    if (out ? !N && !behind(st, room, e.i, q + 2) && !behind(st, room, e.i, q + p.w - 2) : full && !edgeOpenings(st, room, e.i).some(x => x.o.p.k !== 'window' && behind(st, room, e.i, x.t + x.o.p.w / 2) === N)) return spot;
    second ??= spot;
  }
  return second;
}
/* Rideaux posés devant une ouverture ; ils la suivent quand elle bouge */
function curtainsOf(st, o) {
  const R = st.rooms.find(r => r.id === o.room); if (!R) return []; const e = edge(R, o.edge), m = o.t + o.p.w / 2;
  return st.items.filter(i => i.p.k === 'curtain').map(i => { const x = i.x - e.a[0], y = i.y - e.a[1]; return {i, d: x * e.n[0] + y * e.n[1], dt: x * e.u[0] + y * e.u[1] - m}; }).filter(c => c.d > 0 && c.d < 25 && Math.abs(c.dt) < o.p.w / 2);
}
function moveOpening(st, o, to, cur = curtainsOf(st, o)) {
  Object.assign(o, to); const e = edge(st.rooms.find(r => r.id === o.room), o.edge), r = (Math.atan2(e.u[1], e.u[0]) * 180 / Math.PI + 360) % 360;
  for (const {i, d, dt} of cur) { let m = o.t + o.p.w / 2 + dt; if (i.w <= e.len) m = clamp(m, i.w / 2, e.len - i.w / 2); i.x = r2(e.a[0] + e.u[0] * m + e.n[0] * d); i.y = r2(e.a[1] + e.u[1] * m + e.n[1] * d); i.r = r2(r); }
}
/* Modifie largeur (w), hauteur (h), allège (z) ou position (t) ; renvoie la raison d'un refus, sinon '' */
function setOpening(st, o, k, v) {
  const R = st.rooms.find(r => r.id === o.room), e = edge(R, o.edge), p = o.p; if (!Number.isFinite(v) || v < 0) return 'Valeur non valable.';
  if (k === 't') { const t = freeT(st, R, o.edge, p.w, v, o.id); if (t == null) return 'Pas de place libre sur ce mur.'; moveOpening(st, o, {t}); return ''; }
  if (k === 'z') { if (v && p.k !== 'window') return 'Seule une fenêtre peut avoir une allège.'; if (v + p.h > R.h) return `Trop haut : le plafond est à ${R.h} cm.`; p.z = v; return ''; }
  if (v < 20) return 'Dimension trop petite.';
  if (k === 'h') { if (p.z + v > R.h) return `Trop haut : le plafond est à ${R.h} cm.`; p.h = v; return ''; }
  if (v > e.len) return `Trop large : ce mur mesure ${Math.round(e.len)} cm.`;
  const t = freeT(st, R, o.edge, v, o.t + (p.w - v) / 2, o.id); if (t == null) return 'Pas assez de place : une autre ouverture est trop proche.';
  const cur = curtainsOf(st, o); p.w = v; moveOpening(st, o, {t}, cur); return '';
}
function nudgeOpening(st, o, dx, dy) {                          // flèches du clavier
  const R = st.rooms.find(r => r.id === o.room), e = edge(R, o.edge), d = dx * e.u[0] + dy * e.u[1], t = clamp(o.t + d, 0, e.len - o.p.w);
  if (Math.abs(d) < .1 || Math.abs((freeT(st, R, o.edge, o.p.w, t, o.id) ?? -9) - t) > .5) return false; moveOpening(st, o, {t}); return true;
}
function dupOpening(st, o) {                                   // copie à côté, ou null
  const R = st.rooms.find(r => r.id === o.room), t = freeT(st, R, o.edge, o.p.w, o.t + o.p.w + 10, null, 5); if (t == null) return null;
  const n = {...snap(o), id: uid(), t}; st.openings.push(n); return n;
}
/* Côté où se range un vantail coulissant : celui demandé s'il y a la place, sinon l'autre (true = vers la fin du mur) */
function slideEnd(st, o) { const L = edge(st.rooms.find(r => r.id === o.room), o.edge).len, w = o.p.w * .8, a = o.t >= w, b = L - o.t - o.p.w >= w; return o.flip ? b || !a : !a && b; }
/* Supprime une pièce : les portes mitoyennes passent à la pièce voisine, les meubles des autres pièces restent */
function removeRoom(st, room) {
  const rest = st.rooms.filter(r => r !== room), lost = [];
  st.openings = st.openings.filter(o => {
    if (o.room !== room.id) return true;
    for (const R of rest) for (const e of edges(R)) { const x = edgeOpenings(st, R, e.i).find(x => x.o === o); if (x && x.t > -1 && x.t + o.p.w < e.len + 1) { Object.assign(o, {room: R.id, edge: e.i, t: clamp(x.t, 0, e.len - o.p.w), flip: o.flip ? 0 : 1, out: o.out ? 0 : 1}); return true; } }
    lost.push(o); return false;
  });
  st.items = st.items.filter(i => !inside([i.x, i.y], room.pts) || rest.some(r => inside([i.x, i.y], r.pts))); st.rooms = rest; return lost;
}
function openingWarnings(st) {
  const w = [], seen = new Set();
  for (const R of st.rooms) R.pts.forEach((_, i) => {
    const L = edgeOpenings(st, R, i);
    L.forEach((a, j) => {
      if (a.own && a.o.p.z + a.o.p.h > R.h + 1) w.push({ids: [a.o.id], t: `${a.o.p.n} : dépasse le plafond (${R.name})`, room: R.id});
      for (const b of L.slice(j + 1)) { const k = [a.o.id, b.o.id].sort().join(); if (b.t < a.t + a.o.p.w - 1 && !seen.has(k)) { seen.add(k); w.push({ids: [a.o.id, b.o.id], t: `${a.o.p.n} et ${b.o.p.n} se chevauchent (${R.name})`, room: R.id}); } }
    });
  });
  return w;
}
function takeoff(st, room) {
  let holes = 0, doors = 0;                                    // trous réunis : deux ouvertures superposées ne comptent qu'une fois
  const span = L => { let s = 0, c = -Infinity; for (const [a, b] of L.sort((p, q) => p[0] - q[0])) { if (b > c) s += b - Math.max(a, c); c = Math.max(c, b); } return s; };
  for (const e of edges(room)) {
    const L = edgeOpenings(st, room, e.i).map(({o, t}) => ({a: Math.max(0, t), b: Math.min(e.len, t + o.p.w), z: Math.min(room.h, o.p.z), y: Math.min(room.h, o.p.z + o.p.h), door: isDoor(o.p)})).filter(q => q.b > q.a);
    const X = [...new Set(L.flatMap(q => [q.a, q.b]))].sort((a, b) => a - b);
    for (let i = 1; i < X.length; i++) holes += (X[i] - X[i - 1]) * span(L.filter(q => q.a < X[i] && q.b > X[i - 1]).map(q => [q.z, q.y]));
    doors += span(L.filter(q => q.door).map(q => [q.a, q.b]));
  }
  const per = perimeter(room);
  return {floor: area(room.pts), walls: Math.max(0, per * room.h - holes) / 1e4, skirt: Math.max(0, per - doors) / 100, per: per / 100, volume: area(room.pts) * room.h / 100};
}

/* ---------- meubles ---------- */
function poly(it, g = 0) {
  const c = Math.cos(rad(it.r)), s = Math.sin(rad(it.r)), w = it.w / 2 - g, d = it.d / 2 - g;
  return [[-w, -d], [w, -d], [w, d], [-w, d]].map(([x, y]) => [it.x + x * c - y * s, it.y + x * s + y * c]);
}
function overlap(A, B) {                                       // axes séparateurs
  for (const P of [A, B]) for (let i = 0; i < P.length; i++) {
    const [x, y] = P[i], [X, Y] = P[(i + 1) % P.length], n = [y - Y, X - x];
    const pr = Q => { const v = Q.map(q => q[0] * n[0] + q[1] * n[1]); return [Math.min(...v), Math.max(...v)]; };
    const [a, b] = pr(A), [c, d] = pr(B);
    if (b <= c || d <= a) return false;
  }
  return true;
}
const SOFT = new Set(['rug', 'pendant', 'curtain', 'smalllamp']);
const ROUND = new Set(['round', 'roundtable', 'lamp', 'plant']);
/* Contour réel au sol, en morceaux convexes : les ronds sont ronds, le creux d'un canapé d'angle est libre */
function parts(it, g = 0) {
  const c = Math.cos(rad(it.r)), s = Math.sin(rad(it.r)), w = it.w / 2 - g, d = it.d / 2 - g, at = P => P.map(([x, y]) => [it.x + x * c - y * s, it.y + x * s + y * c]);
  if (ROUND.has(it.p.k)) return [at(Array.from({length: 16}, (_, i) => [Math.cos(i * Math.PI / 8) * w, Math.sin(i * Math.PI / 8) * d]))];
  if (it.p.k !== 'corner') return [poly(it, g)];
  const D = -it.d / 2 + Math.min(98, it.d / 2) - g, X = it.w / 2 - it.w * .36 + g;
  return [at([[-w, -d], [w, -d], [w, D], [-w, D]]), at([[X, -d], [w, -d], [w, d], [X, d]])];
}
const touch = (a, b, g = .75) => { if (Math.hypot(a.x - b.x, a.y - b.y) > (Math.hypot(a.w, a.d) + Math.hypot(b.w, b.d)) / 2) return false; const B = parts(b, g); return parts(a, g).some(P => B.some(Q => overlap(P, Q))); };
function clash(a, b) {
  if (SOFT.has(a.p.k) || SOFT.has(b.p.k) || a.p.k === 'partition' && b.p.k === 'partition') return false;
  const tuck = (x, y) => (['chair', 'round', 'bench'].includes(x.p.k) || x.p.k === 'armchair' && x.p.c === 'Bureau') && ['table', 'roundtable', 'desk', 'island'].includes(y.p.k)
    || x.p.k === 'cabinet' && y.p.k === 'desk' && x.w < y.w / 2 && x.z + x.h <= y.z + y.h - 3;        // caisson sous un bureau
  if (tuck(a, b) || tuck(b, a)) return false;
  if (a.z + a.h <= b.z + 1 || b.z + b.h <= a.z + 1) return false;
  return touch(a, b);
}
/* Un meuble tient dans la pièce si aucun de ses bords ne traverse un mur */
function fits(it, room) {
  return parts(it, .75).every(P => P.every(p => inside(p, room.pts)) && !P.some((p, i) => room.pts.some((q, j) => segCross(p, P[(i + 1) % P.length], q, room.pts[(j + 1) % room.pts.length]))));
}
function warnings(st) {
  const w = [...roomWarnings(st), ...openingWarnings(st)], zones = st.openings.map(o => [o, doorZones(st, o)]), panes = st.openings.filter(o => o.p.k === 'window').map(o => [o, windowZones(st, o)]);
  st.items.forEach((a, i) => {
    const R = roomAt(st, a.x, a.y);
    if (!R) w.push({ids: [a.id], t: `${a.p.n} : hors de toute pièce`});
    else {
      if (!SOFT.has(a.p.k) && !fits(a.p.k === 'partition' ? {...a, w: Math.max(1, a.w - 2 * a.d)} : a, R)) w.push({ids: [a.id], t: `${a.p.n} : traverse un mur (${R.name})`});
      if (a.z + a.h > R.h + 1) w.push({ids: [a.id], t: `${a.p.n} : plus haut que le plafond (${R.name})`});
    }
    for (let j = i + 1; j < st.items.length; j++) if (clash(a, st.items[j])) w.push({ids: [a.id, st.items[j].id], t: `${a.p.n} et ${st.items[j].p.n} se chevauchent`});
    if (SOFT.has(a.p.k)) return;
    const S = parts(a, 1), hits = z => S.some(P => overlap(P, z));
    if (a.z < 200) for (const [o, Z] of zones) if (Z.some(hits)) w.push({ids: [a.id, o.id], t: `${a.p.n} gêne « ${o.p.n} »`});
    if (!['lamp', 'plant', 'radiator'].includes(a.p.k)) for (const [o, Z] of panes) if (a.z < o.p.z + o.p.h - 10 && a.z + a.h > o.p.z + 15 && Z.some(hits)) w.push({ids: [a.id, o.id], t: `${a.p.n} cache « ${o.p.n} »`});
  });
  return w;
}
const newItem = (p, x, y, r = 0) => ({id: uid(), p: snap(p), x, y, r, w: p.w, d: p.d, h: p.h, z: p.z || 0});
const snap = p => JSON.parse(JSON.stringify(p));
const isFree = p => CAT.FREE.has(p.k) && !(p.k === 'smalllamp' && p.z > 100);   // une applique se pose au mur

/* Demi-encombrement d'un meuble dans la direction n */
const reach = (o, n) => { const c = Math.cos(rad(o.r)), s = Math.sin(rad(o.r)); return Math.abs(o.w / 2 * (c * n[0] + s * n[1])) + Math.abs(o.d / 2 * (-s * n[0] + c * n[1])); };
const wallsOf = (R, o) => edges(R).map(e => { const x = o.x - e.a[0], y = o.y - e.a[1]; return {e, d: x * e.n[0] + y * e.n[1], t: x * e.u[0] + y * e.u[1]}; }).filter(q => q.t >= 0 && q.t <= q.e.len && q.d >= 0);
const wallAngle = e => Math.round((Math.atan2(e.u[1], e.u[0]) * 180 / Math.PI + 360) * 100) / 100 % 360;
/* Ramène un meuble dans la pièce : plus petit décalage le long de la normale d'un mur (angles rentrants compris) */
function nudge(R, o, max = 60) {
  if (o.p.k === 'rug' || fits(o, R)) return o; let best = null;
  for (const e of edges(R)) {
    const k = reach(o, e.n) - ((o.x - e.a[0]) * e.n[0] + (o.y - e.a[1]) * e.n[1]); if (k <= 0 || k > max || best && k >= best.k) continue;
    const q = {...o, x: o.x + e.n[0] * k, y: o.y + e.n[1] * k}; if (fits(q, R)) best = {k, q};
  }
  return best ? best.q : o;
}
/* L'utilisateur a volontairement tourné ce meuble par rapport au mur voisin : l'aimantation garde alors son angle */
function turned(st, o) {
  const R = roomAt(st, o.x, o.y); if (!R || isFree(o.p)) return false;
  const near = wallsOf(R, o).filter(q => q.d - reach(o, q.e.n) < 24);
  return near.length > 0 && !near.some(b => Math.abs(((o.r - wallAngle(b.e)) % 360 + 540) % 360 - 180) < 1);
}
/* Aimantation : murs (avec orientation dos au mur) puis meubles voisins, droits ou le long d'un mur incliné */
function magnet(st, it, tol = 14, keep = false) {
  const R = roomAt(st, it.x, it.y); if (!R) return it;
  const o = {...it};
  if (!keep && !isFree(o.p) && !['rug', 'partition'].includes(o.p.k)) { const b = wallsOf(R, o).filter(q => q.d < o.d / 2 + tol + 10).sort((a, b) => a.d - b.d)[0]; if (b) o.r = wallAngle(b.e); }
  const c = Math.cos(rad(o.r)), s = Math.sin(rad(o.r)); let bx = 8, by = 8, dx = 0, dy = 0;
  if (!SOFT.has(o.p.k)) for (const k of st.items) {
    const a = ((k.r - o.r) % 180 + 180) % 180, side = Math.abs(a - 90) < .6; if (k.id === o.id || SOFT.has(k.p.k) || !side && a > .6 && a < 179.4 || !inside([k.x, k.y], R.pts)) continue;
    const X = (k.x - o.x) * c + (k.y - o.y) * s, Y = (k.y - o.y) * c - (k.x - o.x) * s, W = (side ? k.d : k.w) / 2, H = (side ? k.w : k.d) / 2, hw = o.w / 2, hh = o.d / 2;   // repère du meuble
    if (Math.abs(Y) < hh + H + 10) for (const v of [X - W - hw, X + W + hw, X - W + hw, X + W - hw]) if (Math.abs(v) < bx) { bx = Math.abs(v); dx = v; }
    if (Math.abs(X) < hw + W + 10) for (const v of [Y - H - hh, Y + H + hh, Y - H + hh, Y + H - hh]) if (Math.abs(v) < by) { by = Math.abs(v); dy = v; }
  }
  o.x += dx * c - dy * s; o.y += dx * s + dy * c;
  if (o.p.k !== 'rug') for (let k = 0; k < 2; k++) for (const {e} of wallsOf(R, o)) {
    const d = (o.x - e.a[0]) * e.n[0] + (o.y - e.a[1]) * e.n[1], ext = reach(o, e.n); if (d - ext < tol) { o.x += e.n[0] * (ext - d); o.y += e.n[1] * (ext - d); }
  }
  return nudge(R, o);
}
/* Après un changement de taille, d'angle ou de modèle : ce qui touchait un mur le touche toujours, le reste rentre dans la pièce */
function refit(st, it, old) {
  const R = roomAt(st, old.x, old.y); if (!R || it.p.k === 'rug') return it; const o = {...it};
  for (const {e, d} of wallsOf(R, old)) if (Math.abs(d - reach(old, e.n)) < 3) { const k = reach(o, e.n) - ((o.x - e.a[0]) * e.n[0] + (o.y - e.a[1]) * e.n[1]); o.x += e.n[0] * k; o.y += e.n[1] * k; }
  const q = nudge(R, o, 200); return Object.assign(it, {x: r2(q.x), y: r2(q.y)});
}
/* Lampe à poser et téléviseur se placent sur le meuble qui est dessous ; renvoie l'altitude, ou null si non concerné */
const PLATEAU = new Set(['table', 'roundtable', 'desk', 'cabinet', 'base', 'drawers', 'island', 'slab', 'shelf', 'box']);
const rests = p => p.k === 'tv' || p.k === 'smalllamp' && !(p.z >= 120);
function support(st, it) {
  if (!rests(it.p)) return null;
  const top = st.items.reduce((h, k) => k.id !== it.id && PLATEAU.has(k.p.k) && k.z + k.h <= 130 && parts(k).some(P => inside([it.x, it.y], P)) ? Math.max(h, k.z + k.h) : h, 0);
  return it.p.k === 'tv' ? Math.max(it.p.z || 0, top) : top;
}
/* Objets posés sur un meuble : ils le suivent quand on le déplace */
const riders = (st, o) => PLATEAU.has(o.p.k) ? st.items.filter(k => k.id !== o.id && rests(k.p) && Math.abs(k.z - o.z - o.h) < 8 && parts(o).some(P => inside([k.x, k.y], P))) : [];
/* Emplacement libre pour une copie : à droite, à gauche, devant, derrière, puis ailleurs dans la pièce */
function copySpot(st, o) {
  const R = roomAt(st, o.x, o.y), c = Math.cos(rad(o.r)), s = Math.sin(rad(o.r)), zones = st.openings.flatMap(q => doorZones(st, q));
  const at = (x, y) => ({x: r2(o.x + x * c - y * s), y: r2(o.y + x * s + y * c), r: o.r}); if (!R) return at(o.w, 0);
  const ok = q => fits(q, R) && !st.items.some(k => clash(q, k) || (SOFT.has(o.p.k) || k.p.k === o.p.k) && touch(q, k)) && !(q.z < 200 && zones.some(z => parts(q, 1).some(P => overlap(P, z))));
  for (const L of [[[o.w, 0], [-o.w, 0]], [[0, o.d], [0, -o.d]]]) for (const n of [1, 2, 3]) for (const [x, y] of L) if (ok({...o, ...at(x * n, y * n)})) return at(x * n, y * n);
  const q = findSpot(st, {...o.p, w: o.w, d: o.d, h: o.h, z: o.z}, R); return q ? {x: r2(q.x), y: r2(q.y), r: q.r} : at(20, 20);
}

/* Place nécessaire devant un meuble pour s'en servir (cm) */
const FACE = {sink: 60, hob: 60, oven: 60, fridge: 60, base: 55, drawers: 55, washer: 55, toilet: 45, basin: 45, bath: 45, tall: 55, shelf: 40, cabinet: 40, desk: 60};
const VITAL = new Set(['sink', 'hob', 'oven', 'fridge', 'base', 'drawers', 'washer', 'toilet', 'basin', 'tall']);
const faceOf = (m, dep = FACE[m.p.k] || 0) => { const a = rad(m.r); return {...m, z: 0, h: 60, w: m.w - 4, d: dep, x: m.x - Math.sin(a) * (m.d + dep + 2) / 2, y: m.y + Math.cos(a) * (m.d + dep + 2) / 2}; };
/* q encombre-t-il l'accès au meuble m ? */
const inFront = (q, m) => !!FACE[m.p.k] && m.z < 100 && q.z < 100 && !SOFT.has(q.p.k) && !['chair', 'mirror', 'slab'].includes(q.p.k) && Math.hypot(q.x - m.x, q.y - m.y) < 320 && overlap(poly(q, .75), poly(faceOf(m)));
/* Couloir de vue entre le canapé et la télé */
function sightOf(s, t) { const a = rad(s.r), L = Math.max(10, (t.x - s.x) * -Math.sin(a) + (t.y - s.y) * Math.cos(a)); return poly({x: s.x - Math.sin(a) * L / 2, y: s.y + Math.cos(a) * L / 2, w: 120, d: L, r: s.r}); }
/* Le meuble masquerait-il une fenêtre ? */
function shades(st) { const W = st.openings.filter(o => o.p.k === 'window').map(o => [o.p, windowZones(st, o)]); return q => !SOFT.has(q.p.k) && !['lamp', 'plant', 'radiator'].includes(q.p.k) && W.some(([p, Z]) => q.z < p.z + p.h - 10 && q.z + q.h > p.z + 15 && Z.some(z => overlap(poly(q, 1), z))); }
/* Places libres et cohérentes dans la pièce, de la meilleure à la moins bonne : [[coût, meuble], …] */
function spots(st, p, room, strict = false) {     // strict : renonce plutôt que de mal placer (2 : accès plus serré toléré)
  const zones = st.openings.flatMap(o => doorZones(st, o)), panes = shades(st);
  const mates = st.items.filter(i => inside([i.x, i.y], room.pts)), it = newItem(p, 0, 0), R = m => Math.hypot(m.w, m.d) / 2, rm = mates.map(R), ri = R(it);
  if (it.z + it.h > room.h) { if (p.u === 'ml' || p.k === 'curtain') it.h = Math.max(60, room.h - it.z - 2); else if (p.k === 'pendant') it.z = room.h - it.h; else if (strict) return []; }
  const ok = q => !(q.z < 200 && zones.some(z => overlap(poly(q, 1), z))) && fits(q, room) && !panes(q) && !mates.some((m, i) => Math.hypot(q.x - m.x, q.y - m.y) < ri + rm[i] && clash(q, m));
  const max = strict === 2 ? 3600 : ['lamp', 'plant'].includes(p.k) ? 600 : 1000, C = centroid(room.pts), dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y), one = q => [[0, q]];
  const find = (...k) => mates.filter(m => k.includes(m.p.k));
  const sofa = find('sofa', 'corner')[0], screen = find('tv')[0], bed = find('bed')[0], lane = sofa && screen && sightOf(sofa, screen);
  /* gêne : devant d'un meuble déjà posé, vue sur la télé */
  const cost = q => {
    if (q.z > 100 || SOFT.has(p.k)) return 0; let c = 0;
    for (const m of mates) if (inFront(q, m)) c += VITAL.has(m.p.k) ? 3000 : 700;
    if (lane && q.h > 45 && !['sofa', 'corner', 'armchair', 'tv'].includes(p.k) && family(p) !== 'tvstand' && overlap(poly(q), lane)) c += 1500;
    return c;
  };
  /* objets qui accompagnent un autre meuble ou une fenêtre */
  const on = (m, x = {}) => ({...it, x: m.x, y: m.y, r: m.r, ...x}), taken = k => m => !mates.some(o => o.p.k === k && Math.hypot(o.x - m.x, o.y - m.y) < 30);
  if (p.k === 'pendant') { const m = find('table', 'roundtable', 'island').filter(m => m.h > 60).find(taken('pendant')); if (m) return one(on(m)); if (strict) return []; }
  if (p.k === 'hood') for (const m of find('hob').filter(taken('hood'))) { const a = rad(m.r), k = (p.d - m.d) / 2, q = on(m, {x: m.x - Math.sin(a) * k, y: m.y + Math.cos(a) * k}); if (ok(q)) return one(q); }
  if (p.k === 'hood' && strict) return [];
  if (p.id === 'lampe') { const m = mates.filter(m => m.p.id === 'chevet').find(taken('smalllamp')); if (m) return one(on(m, {z: m.h})); if (strict) return []; }
  if (p.k === 'curtain') for (const e of edges(room)) for (const {o, t} of edgeOpenings(st, room, e.i)) {
    if (!['window', 'bay'].includes(o.p.k) || o.p.w < 100) continue; const w = Math.min(o.p.w + 50, e.len), c = clamp(t + o.p.w / 2, w / 2, e.len - w / 2);
    const q = {...it, w, r: angleOf(e), x: e.a[0] + e.u[0] * c + e.n[0] * (p.d / 2 + 1), y: e.a[1] + e.u[1] * c + e.n[1] * (p.d / 2 + 1), h: Math.min(p.h, room.h - 4)}; if (taken('curtain')(q)) return one(q);
  }
  if (p.k === 'curtain' && strict) return [];
  if (p.k === 'rug') {
    const s = sofa || bed, q = {...it, x: C[0], y: C[1]};
    if (s) { const a = rad(s.r), d = s.p.k === 'bed' ? s.d / 2 - p.d / 2 + 45 : s.d / 2 + p.d / 2 - 20; q.x = s.x - Math.sin(a) * d; q.y = s.y + Math.cos(a) * d; q.r = s.r; }
    if (fits(q, room)) return one(q); if (strict) return [];
  }
  if (p.k === 'armchair' && p.c === 'Salon') {                                   // de part et d'autre de la table basse
    const l = find('table', 'roundtable').find(m => m.h < 60), L = [];
    if (sofa && l) for (const v of [1, -1]) for (const back of [0, 25]) { const a = rad(sofa.r), D = v * (l.w / 2 + 30 + p.d / 2), q = {...it, x: l.x + Math.cos(a) * D - Math.sin(a) * back, y: l.y + Math.sin(a) * D + Math.cos(a) * back, r: (sofa.r + v * 90 + 360) % 360}; if (ok(q) && cost(q) < 1000) L.push([back, q]); }
    if (L.length) return L.sort((a, b) => a[0] - b[0]);
  }
  if (p.k === 'chair' || (p.k === 'armchair' && p.c === 'Bureau')) {            // autour d'une table ou d'un bureau
    for (const t of find('table', 'roundtable', 'desk').filter(m => m.h > 60)) {
      const a = rad(t.r), n = Math.max(1, Math.floor(t.w / 58)), S = [];
      for (const side of t.p.k === 'desk' ? [1] : [1, -1]) for (let i = 0; i < n; i++) S.push([(i - (n - 1) / 2) * (t.w / n), side * (t.d / 2 + p.d / 2 - 18), side > 0 ? 180 : 0]);
      for (const [x, y, r] of S) {
        const q = {...it, x: t.x + x * Math.cos(a) - y * Math.sin(a), y: t.y + x * Math.sin(a) + y * Math.cos(a), r: (t.r + r) % 360};
        if (fits(q, room) && !zones.some(z => overlap(poly(q, 1), z)) && !mates.some(m => m !== t && (clash(q, m) || overlap(poly(q, 1), poly(m, 1)) && m.p.k !== 'rug'))) return one(q);
      }
    }
  }
  if (strict && (p.k === 'chair' || p.k === 'armchair')) return [];
  const xs = room.pts.map(q => q[0]), ys = room.pts.map(q => q[1]), cand = [];
  if (isFree(p)) {
    const low = family(p) === 'lowtable' && sofa, corner = ['lamp', 'plant'].includes(p.k);
    let goal = {x: C[0], y: C[1]}, r0 = 0;
    if (low) { const a = rad(low.r), d = low.d / 2 + p.d / 2 + 35; goal = {x: low.x - Math.sin(a) * d, y: low.y + Math.cos(a) * d}; r0 = low.r; if (ok({...it, ...goal, r: r0})) return one({...it, ...goal, r: r0}); if (strict) return []; }
    const step = corner ? 10 : clamp(Math.round(Math.sqrt(area(room.pts)) * 3 / 5) * 5, 10, 60), near = (x, y) => Math.min(...room.pts.map(([a, b]) => Math.hypot(a - x, b - y)));
    for (const r of p.w === p.d ? [r0] : [r0, r0 + 90]) for (let x = Math.min(...xs) + 10; x < Math.max(...xs); x += step) for (let y = Math.min(...ys) + 10; y < Math.max(...ys); y += step) {
      const nc = corner ? near(x, y) : 0; if (nc > 150) continue;
      const q = {...it, x, y, r: r % 360}; if (!ok(q)) continue;
      let c = cost(q); if (strict && c >= max) continue;
      if (corner) c += nc;
      else {                                                                     // passage autour des tables
        const gap = {...q, w: q.w + 110, d: q.d + 110}, G = poly(gap);
        c += dist(q, goal) * (lane ? .4 : 1) + (mates.some((m, i) => m.p.k !== 'rug' && !SOFT.has(m.p.k) && dist(q, m) < ri + 78 + rm[i] && overlap(G, poly(m))) ? 400 : 0) + (!fits(gap, room) ? 300 : 0);
      }
      cand.push([c, q]);
    }
  } else for (const e of edges(room)) {
    const r = angleOf(e), ops = edgeOpenings(st, room, e.i), last = e.len - p.w / 2, T0 = [];
    for (let t = p.w / 2; t <= last + .01; t += 5) T0.push(t); if (last - T0[T0.length - 1] > .1) T0.push(last);
    for (const t of T0) {
      const q = {...it, r, x: e.a[0] + e.u[0] * t + e.n[0] * p.d / 2, y: e.a[1] + e.u[1] * t + e.n[1] * p.d / 2}, cross = z => ops.some(({o, t: s}) => t + p.w / 2 > s && t - p.w / 2 < s + o.p.w && z > o.p.z + 5);
      if (cross(q.z + q.h) && p.k !== 'curtain') continue;
      if (!ok(q)) continue;
      const front = faceOf(q, FACE[p.k] || 58);
      let c = cost(q); if (q.z < 40 && (mates.some(m => clash(front, m)) || !fits(front, room))) c += strict && VITAL.has(p.k) ? 1200 : 500;   // garder l'accès devant
      if (strict && c >= max) continue;
      const kit = m => KITCHEN.includes(m.p.c) && !(p.k === 'micro' && ['sink', 'hob'].includes(m.p.k)) && (m.z > 100) === (q.z > 100);
      const kits = mates.filter(kit).length ? mates.filter(kit) : mates.filter(m => KITCHEN.includes(m.p.c));
      const stand = p.k === 'tv' && mates.find(m => family(m.p) === 'tvstand'), bas = find('basin')[0];
      if (p.id === 'chevet' && bed) {                                            // de chaque côté de la tête de lit
        const a = rad(bed.r), dx = q.x - bed.x, dy = q.y - bed.y, X = dx * Math.cos(a) + dy * Math.sin(a), Y = dy * Math.cos(a) - dx * Math.sin(a);
        if (strict && (Math.abs(X) > bed.w / 2 + 50 || Math.abs(X) < bed.w / 2 || Y > -bed.d / 2 + 45)) continue;
        c += dist(q, bed) + (mates.some(m => m.p.id === 'chevet' && ((m.x - bed.x) * Math.cos(a) + (m.y - bed.y) * Math.sin(a)) * X > 0) ? 900 : 0); if (strict && c >= 900) continue;
      }
      else if (p.id === 'tableau' && (sofa || bed)) c += dist(q, sofa || bed);
      else if (p.k === 'mirror' && bas) c += dist(q, bas);
      else if (stand) c += dist(q, stand);
      else if ((p.k === 'tv' || p.id === 'meubletv') && sofa) c += Math.abs((((q.r - sofa.r) % 360) + 360) % 360 - 180) * 3 + Math.abs((q.x - sofa.x) * Math.cos(rad(sofa.r)) + (q.y - sofa.y) * Math.sin(rad(sofa.r)));
      else if (KITCHEN.includes(p.c) && kits.length) c += Math.min(...kits.map(m => dist(q, m)));
      else if (['bed', 'sofa'].includes(p.k)) c += Math.abs(t - e.len / 2) - e.len / 4 + (cross(400) ? 60 : 0);
      else c += Math.min(t - p.w / 2, e.len - p.w / 2 - t);
      if (p.k === 'hob' && cross(400)) c += 300;                                 // éviter la cuisson sous une fenêtre
      cand.push([c, q]);
    }
  }
  cand.sort((a, b) => a[0] - b[0]);
  return strict && p.k === 'table' && cand[0]?.[0] >= (room.type === 'Cuisine' ? 380 : 700) ? [] : cand;
}
/* Meilleure place dans la pièce ; null si rien ne tient */
const findSpot = (st, p, room, strict) => spots(st, p, room, strict)[0]?.[1] || null;

/* ---------- chiffrage ---------- */
/* Prix unitaire TTC (base 20 %) : prix saisi, sinon gamme, sinon prix du catalogue */
const unitPrice = (st, it) => it.price ?? (it.p.g ? it.p.g[it.g ?? st.set.g] : it.p.p) ?? 0;
const finish = (id, st) => st?.fins && Object.hasOwn(st.fins, id) ? st.fins[id] : CAT.finishes.find(f => f.id === id);   // st.fins : revêtements importés, copiés dans le projet
/* Taux réduit possible seulement sur ce qui est incorporé au logement ; mobilier et électroménager restent à 20 % */
const FIXED = new Set(['toilet', 'basin', 'bath', 'shower', 'radiator', 'stove', 'partition']);
const builtIn = p => !!p.open || p.c === 'Ouvertures' || FIXED.has(p.k);
const own = (o, k) => o && Object.hasOwn(o, k) && Number.isFinite(o[k]) ? o[k] : undefined;
/* Travaux souvent oubliés : libellé, unité, métré proposé. Aucun montant : il vient d'un devis. */
const WORKS = [['Dépose et évacuation des gravats', 'forfait'], ['Protection et nettoyage du chantier', 'forfait'], ['Électricité : prises et points lumineux', 'point'], ['Plomberie : arrivées et évacuations', 'point'], ['Robinetterie', 'u'],
  ['Ragréage du sol', 'm²', 'floor'], ['Sous-couche de sol', 'm²', 'floor'], ['Colle et joints de carrelage', 'm²', 'tile'], ['Préparation des murs', 'm²', 'walls'], ['Étanchéité sous carrelage', 'm²'], ['Montage et manutention', 'forfait'], ['Éco-participation', 'forfait']];
function newExtra(st, i) {
  const [n, u, m] = WORKS[i] || ['', 'forfait'], sum = f => st.rooms.reduce((s, R) => s + f(R, takeoff(st, R)), 0), tile = id => finish(id, st)?.tex === 'tile';
  const q = m === 'floor' ? sum((R, q) => q.floor) : m === 'walls' ? sum((R, q) => tile(R.wall) ? 0 : q.walls) : m === 'tile' ? sum((R, q) => (tile(R.floor) ? q.floor : 0) + (tile(R.wall) ? q.walls : 0)) : 1;
  return {id: uid(), n, room: '', qty: Math.round(q * 10) / 10 || 1, u, pu: 0, lab: 0};
}
function lines(st) {
  const L = new Map(), S = st.set;
  const push = (key, base, qty, room, n = 1) => {
    let l = L.get(key); if (!l) L.set(key, l = {...base, key, qty: 0, count: 0, rooms: {}, ids: []});
    l.qty += qty; l.count += n; l.rooms[room] = (l.rooms[room] || 0) + qty; return l;
  };
  for (const it of [...st.items, ...st.openings]) {
    if (it.owned || it.p.k === 'gap' && !it.price) continue;                                     // déjà possédé ou existant
    const p = it.p, pu = unitPrice(st, it), ml = p.u === 'ml', room = it.room || (roomAt(st, it.x, it.y) || {}).id || '-';
    const gam = p.g && it.price == null ? ['éco', 'standard', 'premium'][it.g ?? S.g] : '';
    const lab = it.lab ?? p.lab ?? 0;
    const ref = p.open && get(p.id), size = p.open && ref && (ref.w !== p.w || ref.h !== p.h) ? ` (${p.w} × ${p.h} cm)` : '';
    push([p.id, p.open ? p.w + 'x' + p.h : '', pu, it.disc || 0, gam, lab, it.price != null, it.lab != null].join('|'), {n: p.n + size, gam, c: p.c, s: p.s, ref: p.ref || '', url: p.url || '', pu, u: ml ? 'ml' : 'u', disc: it.disc || 0, lab, labSrc: it.lab != null ? 'man' : 'ind', vat: builtIn(p) ? S.vatF : 20, vatP: S.vatP, src: it.price != null ? 'man' : p.src, date: p.date}, ml ? (it.w ?? p.w) / 100 : 1, room).ids.push(it.id);
  }
  for (const R of st.rooms) {
    const q = takeoff(st, R);
    for (const [k, m] of [['floor', q.floor], ['wall', q.walls], ['ceil', q.floor], ['skirt', q.skirt]]) {
      const f = finish(R[k], st); if (!f || !(m > 0) || R.own?.[k]) continue;                    // absent ou existant
      const fp = own(S.fp, f.id), fl = own(S.fl, f.id);
      push('f|' + f.id, {n: f.n, c: 'Revêtements', s: f.s, ref: f.ref || '', url: f.url || '', date: f.date, pu: fp ?? f.p, disc: 0, lab: fl ?? f.lab ?? 0, labSrc: fl != null ? 'man' : 'ind', vat: S.vatF, vatP: S.vatP, src: fp != null ? 'man' : f.src, pack: f.pack, pn: f.pn, fid: f.id, u: k === 'skirt' ? 'ml' : 'm²'}, m, R.id);
    }
  }
  for (const x of st.extras || []) {
    const room = st.rooms.some(r => r.id === x.room) ? x.room : '-';
    push('x|' + x.id, {n: x.n || 'Poste sans nom', c: 'Travaux et divers', s: 'Travaux et divers', ref: '', url: '', pu: x.pu || 0, disc: 0, lab: x.lab || 0, labSrc: 'man', vat: x.vat ?? S.vatF, vatP: x.vat ?? S.vatP, src: 'man', xid: x.id, todo: !x.pu && !x.lab, u: x.u || 'u'}, x.qty ?? 1, room);
  }
  return [...L.values()].map(l => {
    l.buy = l.pack ? Math.ceil(l.qty * (1 + S.waste / 100) / l.pack - 1e-9) : l.qty;
    l.net = 1 - (1 - l.disc / 100) * (1 - (own(S.sd, l.s) || 0) / 100) * (1 - S.disc / 100); if (l.xid) l.net = 0; l.lid = l.xid || (l.fid ? 'f-' + l.fid : l.ids[0]);   // un montant de devis est déjà net
    l.ht = r2(l.buy * l.pu / BASE * (1 - l.net));
    l.labHt = S.labour ? r2(l.qty * l.lab) : 0;
    return l;
  }).sort((a, b) => a.c.localeCompare(b.c) || a.n.localeCompare(b.n));
}
function totals(st) {
  const S = st.set, L = lines(st), sum = f => r2(L.reduce((s, l) => s + f(l), 0));
  const goods = sum(l => l.ht), work = sum(l => l.labHt), sub = r2(goods + work), fees = r2(sub * S.fees / 100), ship = r2(S.ship / BASE);
  const vat = {}, add = (rate, base) => { if (base) vat[rate] = r2((vat[rate] || 0) + base); };
  for (const l of L) { add(l.vat, l.ht); add(l.vatP, l.labHt); }
  let risk = 0; for (const [rate, base] of Object.entries(vat)) { const a = r2(base * S.risk / 100); risk = r2(risk + a); add(rate, a); }   // aléas au taux des postes concernés
  add(20, ship); add(20, fees);
  const ht = r2(sub + fees + risk + ship);
  const vats = Object.entries(vat).map(([rate, base]) => ({rate: +rate, base, amount: r2(base * rate / 100)})).sort((a, b) => a.rate - b.rate);
  const tva = r2(vats.reduce((s, v) => s + v.amount, 0)), rooms = {}, sup = {}, cats = {}; let ind = 0, indLab = 0;
  for (const l of L) {
    const g = l.ht * (1 + l.vat / 100), w = l.labHt * (1 + l.vatP / 100), t = g + w; l.ttc = r2(t);
    const n = l.qty || Object.keys(l.rooms).length; for (const [r, q] of Object.entries(l.rooms)) rooms[r] = (rooms[r] || 0) + t * (l.qty ? q : 1) / n;
    if (l.ht) sup[l.s] = (Object.hasOwn(sup, l.s) ? sup[l.s] : 0) + g; cats[l.c] = (cats[l.c] || 0) + t;
    if (l.src === 'ind') ind += g; if (l.labSrc === 'ind') { ind += w; indLab += w; }
  }
  return {L, goods, work, fees, risk, ship, ht, vats, tva, ttc: r2(ht + tva), rooms, sup, cats, ind: r2(ind), indLab: r2(indLab), todo: L.filter(l => l.todo).length};
}

/* ---------- projets ---------- */
const settings = () => ({g: 1, waste: 10, labour: true, vatF: 20, vatP: 10, disc: 0, sd: {}, fp: {}, fl: {}, fees: 0, risk: 5, ship: 0, budget: 25000});
const rect = (x, y, w, h) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
const newRoom = (name, type, pts) => { const wet = ['Salle de bain', 'WC', 'Cuisine'].includes(type); return {id: uid(), name, type, pts: orient(pts), h: 250, floor: wet ? 'carrb' : 'strat', wall: 'blanc', ceil: 'plafond', skirt: 'plinthe'}; };
const blank = (name = 'Nouveau projet') => ({v: 1, id: uid(), name, client: '', rooms: [], items: [], openings: [], extras: [], fins: {}, set: settings()});
const get = id => CAT.items.find(p => p.id === id) || CAT.openings.find(p => p.id === id);
const newOpening = (p, room, edge, t) => ({id: uid(), p: snap(p), room, edge, t});
/* ---------- ameublement automatique ---------- */
/* Famille d'un produit : sert à reconnaître ce que la pièce contient déjà, quel que soit le fournisseur */
function family(p) {
  const k = p.k;
  if (k === 'corner') return 'sofa'; if (k === 'bath') return 'shower'; if (k === 'drawers') return 'base';
  if (k === 'table' || k === 'roundtable') return p.h >= 60 ? 'hightable' : p.w < 55 ? 'side' : 'lowtable';
  if (k === 'cabinet') return p.w <= 55 ? 'small' : p.h <= 60 ? 'tvstand' : 'cabinet';
  if (k === 'washer') return /vaisselle/i.test(p.n) ? 'dish' : 'laundry';
  if (k === 'armchair') return p.c === 'Bureau' ? 'deskchair' : k;
  return p.id === 'tableau' ? 'picture' : k;
}
const KITCHEN = ['Cuisine', 'Électroménager'], WALKABLE = new Set(['rug', 'pendant', 'curtain', 'smalllamp', 'mirror', 'chair', 'wallcab', 'hood', 'tv']);
const angleOf = e => (Math.atan2(e.u[1], e.u[0]) * 180 / Math.PI + 360) % 360;
/* Meuble adossé au mur e, son milieu à t cm de l'angle */
const against = (p, e, t) => ({...newItem(p, e.a[0] + e.u[0] * t + e.n[0] * p.d / 2, e.a[1] + e.u[1] * t + e.n[1] * p.d / 2, angleOf(e))});
/* Contrôle de circulation : portes et meubles que l'on ne peut pas atteindre avec un passage d'environ 55 cm */
function walker(st, room) {
  const S = Math.max(10, Math.sqrt(area(room.pts)) * 1.2), xs = room.pts.map(p => p[0]), ys = room.pts.map(p => p[1]), x0 = Math.min(...xs), y0 = Math.min(...ys), W = Math.ceil((Math.max(...xs) - x0) / S), H = Math.ceil((Math.max(...ys) - y0) / S), es = edges(room), G = 27;
  const base = new Uint8Array(W * H), at = (x, y) => [Math.floor((x - x0) / S), Math.floor((y - y0) / S)];
  for (let b = 0; b < H; b++) for (let a = 0; a < W; a++) {
    const x = x0 + (a + .5) * S, y = y0 + (b + .5) * S; if (!inside([x, y], room.pts)) continue;
    base[b * W + a] = es.every(e => { const t = clamp((x - e.a[0]) * e.u[0] + (y - e.a[1]) * e.u[1], 0, e.len); return Math.hypot(x - e.a[0] - e.u[0] * t, y - e.a[1] - e.u[1] * t) >= G; }) ? 1 : 0;
  }
  const doors = es.flatMap(e => edgeOpenings(st, room, e.i).filter(({o}) => isDoor(o.p)).map(({o, t}) => { const m = t + o.p.w / 2; return [e.a[0] + e.u[0] * m + e.n[0] * 35, e.a[1] + e.u[1] * m + e.n[1] * 35]; }));
  return items => {
    const g = base.slice(), solid = items.filter(i => !WALKABLE.has(i.p.k) && family(i.p) !== 'deskchair' && i.z < 120);
    for (const i of solid) {
      const c = Math.cos(rad(i.r)), s = Math.sin(rad(i.r)), R = Math.hypot(i.w, i.d) / 2 + G, [a0, b0] = at(i.x - R, i.y - R), [a1, b1] = at(i.x + R, i.y + R);
      for (let b = Math.max(0, b0); b <= Math.min(H - 1, b1); b++) for (let a = Math.max(0, a0); a <= Math.min(W - 1, a1); a++) {
        const dx = x0 + (a + .5) * S - i.x, dy = y0 + (b + .5) * S - i.y, X = Math.max(0, Math.abs(dx * c + dy * s) - i.w / 2), Y = Math.max(0, Math.abs(dy * c - dx * s) - i.d / 2);
        if (X * X + Y * Y < G * G) g[b * W + a] = 0;
      }
    }
    const near = ([x, y], R, v) => { const [a, b] = at(x, y), n = Math.ceil(R / S); let best = -1, D = R; for (let j = Math.max(0, b - n); j <= Math.min(H - 1, b + n); j++) for (let i = Math.max(0, a - n); i <= Math.min(W - 1, a + n); i++) if (g[j * W + i] >= v) { const d = Math.hypot(x0 + (i + .5) * S - x, y0 + (j + .5) * S - y); if (d <= D) { D = d; best = j * W + i; } } return best; };
    const from = doors.length ? near(doors[0], 38, 1) : g.indexOf(1); if (from < 0) return {doors: 1, items: solid};
    const Q = [from]; g[from] = 2;
    while (Q.length) { const i = Q.pop(), a = i % W; for (const j of [a ? i - 1 : -1, a < W - 1 ? i + 1 : -1, i - W, i + W]) if (g[j] === 1) { g[j] = 2; Q.push(j); } }
    const shut = solid.filter(i => {
      if (['plant', 'lamp', 'radiator', 'round'].includes(i.p.k)) return false;
      const c = Math.cos(rad(i.r)), s = Math.sin(rad(i.r)), w = i.w / 2, d = i.d / 2, all = ['table', 'roundtable', 'island', 'shower', 'bath'].includes(i.p.k);
      const P = i.p.k === 'bed' ? [[w + 28, 20], [-w - 28, 20], [0, d + 28]] : i.p.k === 'sofa' ? [[-w * .9, d + 28], [w * .9, d + 28]] : [[0, d + 28], [-w / 2, d + 28], [w / 2, d + 28], ...(all ? [[0, -d - 28], [w + 28, 0], [-w - 28, 0]] : [])];
      return !P.some(([x, y]) => near([i.x + x * c - y * s, i.y + x * s + y * c], Math.max(24, S * 1.5), 2) >= 0);
    });
    return {doors: doors.slice(1).filter(p => near(p, 38, 2) < 0).length, items: shut};
  };
}
/* Les n meilleurs, en gardant de la variété (au plus m par clé) */
function topOf(L, n, m) { const c = {}; return L.filter(x => (c[x[2]] = (c[x[2]] || 0) + 1) <= m).slice(0, n); }
/* Vérifie un meuble mural : murs, ouvertures, portes, voisins et accès devant */
function placer(st, room) {
  const mates = st.items.filter(i => inside([i.x, i.y], room.pts)), zones = st.openings.flatMap(o => doorZones(st, o)), ops = edges(room).map(e => edgeOpenings(st, room, e.i)), panes = shades(st);
  return (q, e, more, front) => {
    const t = (q.x - e.a[0]) * e.u[0] + (q.y - e.a[1]) * e.u[1], all = [...mates, ...more];
    if (q.z + q.h > room.h || ops[e.i].some(({o, t: s}) => t + q.w / 2 > s && t - q.w / 2 < s + o.p.w && q.z + q.h > o.p.z + 5)) return false;
    if (!fits(q, room) || panes(q) || all.some(m => clash(q, m))) return false;
    if (q.z < 200 && zones.some(z => overlap(poly(q, 1), z))) return false;
    if (q.z < 100 && all.some(m => m.p.id !== 'basangle' && inFront(q, m))) return false;
    return !front || (fits(faceOf(q), room) && !all.some(m => inFront(m, q)));
  };
}
/* Cuisines possibles : linéaire droit, en L ou face à face, du plus complet au plus simple */
const RUNS = [
  ['frigo', 'four', 'bas60', 'evier', 'lavev', 'bastiroir', 'plaque', 'bas60'], ['frigo', 'four', 'evier', 'lavev', 'bastiroir', 'plaque', 'bas40'],
  ['frigo', 'evier', 'lavev', 'bastiroir', 'cuisson', 'bas40'], ['frigo', 'evier', 'lavev', 'bastiroir', 'cuisson'], ['frigo', 'evier60', 'lavev', 'bas40', 'cuisson'],
  ['frigo', 'evier', 'bas40', 'cuisson'], ['frigo', 'evier60', 'bas40', 'cuisson'], ['frigo', 'evier60', 'cuisson'], ['evier60', 'bas40', 'cuisson'], ['evier60', 'cuisson']];
function kitchens(st, room, small) {
  const es = edges(room), put = placer(st, room), out = [], big = area(room.pts) >= 9;
  const has = new Set(st.items.filter(i => inside([i.x, i.y], room.pts)).map(i => family(i.p)));
  const seqs = (small ? RUNS.slice(5) : RUNS).map(s => s.filter(id => !(['frigo', 'lavev'].includes(id) && has.has(family(get(id))))));
  /* pose une suite de meubles à partir de t, dans le sens s ; null dès qu'un meuble gêne */
  const run = (ids, e, t, s, L) => {
    const R = [];
    for (const id of ids) { const p = get(id), q = against(p, e, t + s * p.w / 2); if (t + s * p.w > e.len + .1 || t + s * p.w < -.1 || !put(q, e, [...L, ...R], true)) return null; R.push(q); t += s * p.w; }
    return R;
  };
  const rate = (L, n, extra) => {
    const by = k => L.find(i => i.p.k === k), sink = by('sink'), hob = by('hob'), ice = by('fridge'), D = (a, b) => a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 150; let c = n * 130 + extra;
    const over = i => es.some(e => Math.abs((i.x - e.a[0]) * e.n[0] + (i.y - e.a[1]) * e.n[1]) < 45 && edgeOpenings(st, room, e.i).some(({o, t}) => o.p.k === 'window' && Math.abs((i.x - e.a[0]) * e.u[0] + (i.y - e.a[1]) * e.u[1] - t - o.p.w / 2) < (o.p.w + i.w) / 2));
    if (over(hob)) c += 420; if (over(sink)) c -= 60;
    c += Math.max(0, D(sink, hob) - 260) + Math.max(0, D(ice, sink) - 300) + (D(sink, hob) < 85 ? 160 : 0);
    for (const i of L) { const a = rad(i.r), z = {...i, z: 0, h: 60, w: i.w - 6, d: 88, x: i.x - Math.sin(a) * (i.d / 2 + 45), y: i.y + Math.cos(a) * (i.d / 2 + 45)}; if (i.p.id !== 'basangle' && (!fits(z, room) || L.some(m => m !== i && clash(z, m)))) c += 60; }
    return c;
  };
  const keep = (L, n, x, key) => out.push([rate(L, n, x), L, key]);
  for (const e of es) {
    for (const s of [1, -1]) for (let n = 0; n < seqs.length; n++) {                    // droit
      let hit = false; for (let t = 0; t <= e.len; t += 15) { const R = run(seqs[n], e, s > 0 ? t : e.len - t, s, []); if (R) { hit = true; keep(R, n, t * .2 + (big && !small ? 40 : 0), 'I' + e.i + s); } }
      if (hit) break;
    }
    if (small) continue;
    const f = es[(e.i + 1) % es.length], ang = get('basangle');
    if (Math.abs(f.u[0] - e.n[0]) + Math.abs(f.u[1] - e.n[1]) < .02 && e.len > ang.w + 38 && f.len > 125) {   // en L : le meuble d'angle ferme le coin
      const K = against(ang, e, e.len - ang.w / 2);
      if (put(K, e, [], false)) for (const flip of [0, 1]) for (let n = 0; n < seqs.length; n++) {
        let hit = false; const S = flip ? seqs[n].slice().reverse() : seqs[n];
        for (let k = 1; k < S.length; k++) { const A = run(S.slice(0, k).reverse(), e, e.len - ang.w, -1, [K]), B = A && run(S.slice(k), f, 64, 1, [K, ...A]); if (B) { hit = true; keep([K, ...A, ...B], n, 0, 'L' + e.i + flip); } }
        if (hit) break;
      }
    }
    for (const g of es) if (g.i > e.i && Math.abs(e.u[0] + g.u[0]) + Math.abs(e.u[1] + g.u[1]) < .02) {     // face à face
      for (let n = 0; n < seqs.length; n++) {
        let hit = false; const S = seqs[n];
        for (const [a, b] of [[e, g], [g, e]]) for (let k = 1; k < S.length; k++) for (const s of [1, -1]) {
          let A, B; for (let t = 0; t < a.len && !A; t += 15) A = run(S.slice(0, k), a, s > 0 ? t : a.len - t, s, []); if (!A) continue;
          for (let t = 0; t < b.len && !B; t += 15) B = run(S.slice(k), b, s > 0 ? t : b.len - t, s, A);
          if (B) { hit = true; keep([...A, ...B], n, 70, 'P' + e.i + g.i); }
        }
        if (hit) break;
      }
    }
  }
  out.sort((a, b) => a[0] - b[0]);
  return topOf(out, small ? 5 : 6, 2).map(([c, L]) => [c, [...L, ...uppers(room, L, put, small ? 1 : 3)]]);
}
/* Hotte sur la plaque, puis meubles hauts au-dessus des meubles bas */
function uppers(room, low, put, max) {
  const up = [], es = edges(room), wall = i => es.find(e => Math.abs((i.x - e.a[0]) * e.n[0] + (i.y - e.a[1]) * e.n[1] - i.d / 2) < 2 && Math.abs(((angleOf(e) - i.r) % 360 + 540) % 360 - 180) < 1);
  const add = (id, i) => { const e = wall(i), p = get(id), q = e && against(p, e, (i.x - e.a[0]) * e.u[0] + (i.y - e.a[1]) * e.u[1]); if (q && put(q, e, [...low, ...up], false)) up.push(q); };
  const hob = low.find(i => i.p.k === 'hob'); if (hob) add('hotte', hob);
  for (const i of low) if (up.filter(q => q.p.k === 'wallcab').length < max && ['sink', 'base', 'drawers', 'washer'].includes(i.p.k) && i.p.id !== 'basangle') add('haut' + Math.min(80, i.w), i);
  return up;
}
/* Télé et canapé face à face, à bonne distance */
function lounges(st, room, ids) {
  const out = [], es = edges(room), put = placer(st, room), zones = st.openings.flatMap(o => doorZones(st, o)), panes = shades(st);
  ids.forEach((id, v) => { const S = get(id), stand = get('meubletv'), tv = get('tv');
    for (const e of es) for (let t = stand.w / 2; t <= e.len - stand.w / 2 + .1; t += 20) {
      const M1 = against(stand, e, t), T1 = against(tv, e, t); if (!put(M1, e, [], false) || !put(T1, e, [M1], false)) continue;
      const P = [e.a[0] + e.u[0] * t, e.a[1] + e.u[1] * t]; let L = 1e9, opp = null;
      for (const f of es) { const k = e.n[0] * f.n[0] + e.n[1] * f.n[1]; if (f === e || k > -1e-6) continue; const D = ((f.a[0] - P[0]) * f.n[0] + (f.a[1] - P[1]) * f.n[1]) / k, s = (P[0] + e.n[0] * D - f.a[0]) * f.u[0] + (P[1] + e.n[1] * D - f.a[1]) * f.u[1]; if (D > 1 && D < L && s >= 0 && s <= f.len) { L = D; opp = k < -.999 ? f : null; } }
      for (const D of [opp && L < 500 ? L - S.d / 2 : 0, L > 430 ? 300 + S.d / 2 : 0]) {
        if (!D) continue; const q = newItem(S, P[0] + e.n[0] * D, P[1] + e.n[1] * D, (angleOf(e) + 180) % 360), gap = D - S.d / 2;
        if (gap < 170 || !fits(q, room) || panes(q) || clash(q, M1) || st.items.some(m => clash(q, m) || inFront(q, m)) || zones.some(z => overlap(poly(q, 1), z))) continue;
        const back = D === L - S.d / 2, lane = sightOf(q, T1);
        out.push([Math.abs(gap - 280) * .5 + Math.abs(t - e.len / 2) * .15 + (back ? 0 : 90) + v * 130 + zones.filter(z => overlap(lane, z)).length * 45, [q, M1, T1], e.i + (back ? 'm' : 'c')]);
      }
    }
  });
  return topOf(out.sort((a, b) => a[0] - b[0]), 7, 2);
}
/* Ce qui manque à la pièce, d'après son type et ce qu'elle contient déjà */
function wishes(st, room) {
  const have = {}, big = room.type === 'Séjour' && area(room.pts) >= 28, tiny = area(room.pts) < 4.5;
  st.items.filter(i => inside([i.x, i.y], room.pts)).forEach(i => { const f = family(i.p); have[f] = (have[f] || 0) + 1; });
  let ids = (CAT.sets[room.type] || []).filter(id => !(tiny && id === 'plante'));
  if (big) ids = ids.flatMap(id => id === 'table4' ? ['table6', 'chaise', 'chaise'] : id === 'tapis160' ? ['tapis200'] : [id]);
  return ids.filter(id => { const f = family(get(id)); if (have[f]) { have[f]--; return false; } return true; });
}
/* Poids d'un élément absent dans la note d'une implantation (40 par défaut) */
const MISS = {evier: 900, plaque: 900, frigo: 700, lavev: 120, douche: 1100, wc: 1100, vasque60: 900, wcs: 1500, lavemains: 200, lit160: 1500, lit140: 1500, canape3: 900, canape2: 700, meubletv: 200, tv: 200, table4: 260, table6: 200, table2: 260, bureau: 1200, armoire3: 300, armoire2: 300, dressing: 1200, chaise: 50, fauteuilb: 200};
/* Meuble une pièce en complétant l'existant ; plusieurs implantations sont essayées et la meilleure est gardée.
   Renvoie les noms des éléments restés sans place. redo : retire d'abord le mobilier générique ni possédé ni chiffré à la main. */
function furnish(st, room, {redo} = {}) {
  const here = i => inside([i.x, i.y], room.pts);
  if (redo) st.items = st.items.filter(i => !here(i) || i.owned || i.price != null || i.lab != null || i.disc || i.p.src !== 'ind' || i.p.k === 'partition');
  const want = wishes(st, room); if (!want.length) return [];
  const walk = walker(st, room), had = st.items.filter(here), kit = id => KITCHEN.includes(get(id).c), cooks = want.includes('evier') && !had.some(i => ['sink', 'hob'].includes(i.p.k));
  const sizes = id => { const p = get(id); return id === 'dressing' ? [300, 250, 200, 160, 120, 100].map(w => ({...p, w})) : [id, ...(CAT.alt[id] || [])].map(get); };
  const vital = id => MISS[id] >= 900, tryAt = (S, p, id) => { const C = spots(S, p, room, true); return C.length || !vital(id) ? C : spots(S, p, room, 2); };   // l'indispensable accepte un accès plus serré
  const list = (S, id, n, m) => sizes(id).flatMap((p, v) => topOf(tryAt(S, p, id).map(([c, q]) => [c + v * 130, [q], q.r + '|' + Math.round(q.x / 90) + '|' + Math.round(q.y / 90)]), n, m)).sort((a, b) => a[0] - b[0]);
  const plus = L => ({...st, items: [...st.items, ...L]});
  /* points de départ : les gros éléments, dans plusieurs dispositions */
  let starts = [[0, []]];
  const then = (n, f) => { const R = starts.slice(0, n).flatMap(([c, L]) => f(plus(L)).map(([k, N]) => [c + k, [...L, ...N]])); if (R.length) starts = R.sort((a, b) => a[0] - b[0]); };
  if (cooks) then(1, S => kitchens(S, room, room.type === 'Studio'));
  const lit = want.find(id => get(id).k === 'bed'), canape = want.find(id => get(id).k === 'sofa');
  if (lit) then(4, S => list(S, lit, 7, 1));
  if (canape && want.includes('tv') && want.includes('meubletv')) then(24, S => lounges(S, room, sizes(canape).map(p => p.id)));
  if (room.type === 'Salle de bain') starts = ['douche', 'vasque60', 'wc'].filter(id => want.includes(id)).flatMap(id => list(st, id, 6, 1));
  else if (['Bureau', 'WC', 'Dressing'].includes(room.type)) then(1, S => list(S, want[0], 8, 1));
  if (!starts.length) starts = [[0, []]];
  let best = null; const t0 = Date.now();
  for (const [c0, L] of starts.slice(0, 16)) {
    if (best && Date.now() - t0 > 1500) break;
    const S = plus(L), left = L.map(i => family(i.p)), miss = []; let c = c0, bad = null;
    const state = () => { const w = walk(S.items.filter(here)); return w.doors * 9 + w.items.length; };
    for (const id of want) {
      const f = family(get(id)), k = left.indexOf(f); if (k >= 0) { left.splice(k, 1); continue; }
      if (kit(id) && !['frigo', 'evier', 'plaque', 'hotte'].includes(id)) { if (!S.items.some(i => here(i) && family(i.p) === f)) miss.push(id); continue; }
      if (id === 'suspension' && !S.items.some(i => here(i) && family(i.p) === 'hightable')) continue;
      if (id === 'chaise' && miss.includes('chaise')) { miss.push(id); continue; }
      bad ??= state(); let q = null;
      for (const [v, p] of sizes(id).entries()) {
        let tries = 0, last = null;
        for (const [, x] of tryAt(S, p, id)) {
          if (last && Math.hypot(last.x - x.x, last.y - x.y) < 25) continue; last = x; if (++tries > 5) break;
          S.items.push(x); const b = WALKABLE.has(p.k) || family(p) === 'deskchair' ? bad : state(); if (b <= bad) { q = x; bad = b; c += v * 60; break; } S.items.pop();
        }
        if (q) break;
      }
      if (!q) miss.push(id);
    }
    bad = state(); c += bad * 260 + miss.reduce((s, id) => s + (MISS[id] || 40), 0);
    const add = S.items.slice(st.items.length), bed = add.find(i => i.p.k === 'bed');
    if (bed) {                                                                     // accès aux deux côtés et au pied du lit
      const a = rad(bed.r), free = (x, y, w, d) => { const z = {...bed, w, d, z: 0, h: 60, x: bed.x + x * Math.cos(a) - y * Math.sin(a), y: bed.y + x * Math.sin(a) + y * Math.cos(a)}; return fits(z, room) && !S.items.some(i => i !== bed && here(i) && family(i.p) !== 'small' && clash(z, i)); };
      if (bed.w > 120) c += [1, -1].filter(s => !free(s * (bed.w / 2 + 26), 20, 50, bed.d - 60)).length * 130; if (!free(0, bed.d / 2 + 30, bed.w - 8, 58)) c += 110;
      if (S.items.some(i => here(i) && KITCHEN.includes(i.p.c) && Math.hypot(i.x - bed.x, i.y - bed.y) < 175)) c += 400;                       // pas de lit contre la cuisine
    }
    if (!best || c < best.c) best = {c, add, miss};
    if (best.c < 25) break;
  }
  st.items.push(...best.add);
  const got = new Set(st.items.filter(here).map(i => family(i.p)));
  return [...new Set(best.miss)].filter(id => !got.has(family(get(id))) && !(id === 'chaise' && !got.has('hightable'))).map(id => get(id).n);
}
function template(k) {
  const st = blank({studio: 'Studio 25 m²', t2: 'Appartement T2', cuisine: 'Cuisine', sdb: 'Salle de bain', vide: 'Nouveau projet'}[k]);
  const add = (n, t, ...r) => { const R = newRoom(n, t, rect(...r)); st.rooms.push(R); return R; };
  const op = (id, R, e, t, x) => st.openings.push({...newOpening(get(id), R.id, e, t), ...x});
  st.set.budget = {t2: 40000, studio: 22000, cuisine: 15000, sdb: 12000}[k] || 25000;
  if (k === 't2') {
    const s = add('Séjour', 'Séjour', 0, 0, 560, 400), c = add('Cuisine', 'Cuisine', 0, 412, 330, 260), e = add('Entrée', 'Entrée', 342, 412, 218, 260);
    const b = add('Chambre', 'Chambre', 572, 0, 340, 400), d = add('Salle de bain', 'Salle de bain', 572, 412, 340, 260);
    b.wall = 'bleu'; b.floor = 'parquet'; s.wall = 'lin'; e.wall = 'terracotta'; e.floor = 'parquet'; s.floor = 'parquet'; c.floor = 'carrg'; d.wall = 'faience'; d.skirt = ''; d.floor = 'carrb';
    op('baie', s, 0, 230); op('porte', s, 1, 300, {out: 1}); op('passage', s, 2, 60); op('passage', s, 2, 320);
    op('fenetre', c, 2, 100); op('entree', e, 2, 60); op('porte73', e, 1, 150, {out: 1}); op('fenetre', b, 0, 110); op('fenetre60', d, 1, 140);
    st.rooms.forEach(r => furnish(st, r));
  } else if (k === 'studio') {
    const s = add('Pièce de vie', 'Studio', 0, 0, 520, 400), d = add('Salle d’eau', 'Salle de bain', 532, 0, 190, 230);
    d.wall = 'faience'; d.skirt = ''; op('baie', s, 0, 220); op('entree', s, 2, 40); op('porte73', s, 1, 140);
    furnish(st, s); furnish(st, d);
  } else if (k === 'cuisine') { const r = add('Cuisine', 'Cuisine', 0, 0, 420, 320); r.floor = 'carrg'; op('fenetre', r, 1, 100); op('porte', r, 2, 40); furnish(st, r); }
  else if (k === 'sdb') { const r = add('Salle de bain', 'Salle de bain', 0, 0, 280, 220); r.wall = 'faience'; r.skirt = ''; op('fenetre60', r, 0, 180); op('porte73', r, 2, 30); furnish(st, r); }
  return st;
}
/* Édition des angles en gardant les ouvertures sur le bon mur */
function splitEdge(st, room, i, t) {
  const e = edge(room, i); room.pts.splice(i + 1, 0, [Math.round(e.a[0] + e.u[0] * t), Math.round(e.a[1] + e.u[1] * t)]);
  for (const o of st.openings) if (o.room === room.id) { if (o.edge > i) o.edge++; else if (o.edge === i && o.t + o.p.w / 2 > t) { o.edge++; o.t -= t; } }
  fixOpenings(st);
}
function removeCorner(st, room, i) {
  const n = room.pts.length; if (n < 4) return false;
  const pts = room.pts.filter((_, j) => j !== i); if (!validRoom(pts, true)) return false;
  const prev = (i - 1 + n) % n, L = edge(room, prev).len;
  for (const o of st.openings) if (o.room === room.id) { if (o.edge === i) { o.edge = prev; o.t += L; } if (o.edge > i) o.edge--; if (i === 0 && o.edge === n - 1) o.edge = n - 2; }
  room.pts = pts; fixOpenings(st); return true;
}
/* Remet les ouvertures sur leur mur ; renvoie celles qui n'y tiennent plus et ont été retirées */
function fixOpenings(st) {
  const lost = [];
  st.openings = st.openings.filter(o => { const R = st.rooms.find(r => r.id === o.room), ok = R && o.edge < R.pts.length && edge(R, o.edge).len >= o.p.w - .01; if (!ok) lost.push(o); return ok; });
  for (const o of st.openings) { const R = st.rooms.find(r => r.id === o.room), t = clamp(o.t, 0, Math.max(0, edge(R, o.edge).len - o.p.w)); if (t !== o.t) o.t = freeT(st, R, o.edge, o.p.w, t, o.id) ?? t; }
  return lost;
}
const lostText = L => L.length ? `Mur trop court, retiré : ${L.map(o => o.p.n).join(', ')}.` : '';
/* Avant de déformer une pièce : marks() note où sont ses ouvertures ; hold() les y ramène ensuite, au plus près sur le même mur */
const marks = (st, room) => st.openings.filter(o => o.room === room.id).map(o => { const e = edge(room, o.edge), m = o.t + o.p.w / 2; return [o, e.a[0] + e.u[0] * m, e.a[1] + e.u[1] * m, curtainsOf(st, o)]; });
function hold(st, room, L) { for (const [o, x, y, cur] of L) { const e = edge(room, o.edge), t = clamp((x - e.a[0]) * e.u[0] + (y - e.a[1]) * e.u[1] - o.p.w / 2, 0, Math.max(0, e.len - o.p.w)); moveOpening(st, o, {t: r2(t)}, cur); } }
/* Déplace un mur parallèlement à lui-même (d > 0 : vers l'intérieur) */
function moveWall(room, i, d) {
  const e = edge(room, i), n = room.pts.length, j = (i + 1) % n, pts = room.pts.map(p => p.slice());
  for (const [k, f] of [[i, edge(room, (i + n - 1) % n)], [j, edge(room, j)]]) {               // les bouts glissent le long des murs voisins, qui restent droits
    const c = f.u[0] * e.n[0] + f.u[1] * e.n[1], v = Math.abs(c) < .2 ? e.n : [f.u[0] / c, f.u[1] / c]; pts[k][0] += v[0] * d; pts[k][1] += v[1] * d;
  }
  const turned = pts.some((p, k) => { const q = pts[(k + 1) % n], o = edge(room, k); return (q[0] - p[0]) * o.u[0] + (q[1] - p[1]) * o.u[1] <= 0; });
  return !turned && validRoom(pts, true) ? pts : null;
}
/* Donne une longueur à un mur : le mur suivant glisse, sans changer les angles */
function setLength(room, i, len) {
  const e = edge(room, i), n = room.pts.length, nx = edge(room, (i + 1) % n), c = e.u[0] * nx.n[0] + e.u[1] * nx.n[1];
  if (Math.abs(c) >= .2) return moveWall(room, (i + 1) % n, (len - e.len) * c);
  const pts = room.pts.map(p => p.slice()), d = len - e.len;
  for (const k of n > 3 ? [(i + 1) % n, (i + 2) % n] : [(i + 1) % n]) { pts[k][0] += e.u[0] * d; pts[k][1] += e.u[1] * d; }
  return validRoom(pts, true) ? pts : null;
}
/* Murs solidaires d'un mur déplacé : ceux qui lui font face de l'autre côté de la cloison, de proche en proche */
function facing(st, room, i) {
  const out = [{room, i}];
  for (const w of out) {
    const e = edge(w.room, w.i);
    for (const r of st.rooms) if (r !== w.room) for (const f of edges(r)) {
      if (f.u[0] * e.u[0] + f.u[1] * e.u[1] > -.999 || out.some(o => o.room === r && o.i === f.i)) continue;
      const dist = -((f.a[0] - e.a[0]) * e.n[0] + (f.a[1] - e.a[1]) * e.n[1]), t = p => (p[0] - e.a[0]) * e.u[0] + (p[1] - e.a[1]) * e.u[1];
      if (Math.abs(dist - T) < 3 && Math.min(e.len, t(f.a)) - Math.max(0, t(f.b)) > 20) out.push({room: r, i: f.i});
    }
  }
  return out;
}
/* Coupe d'une pièce par la droite a-b, prolongée jusqu'aux murs de part et d'autre du milieu */
function cut(st, a, b) {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 1) return null;
  const u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], c = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], room = roomAt(st, ...c); if (!room) return null;
  const hit = s => {
    let best = null;
    for (const e of edges(room)) {
      const den = s * (u[0] * e.n[0] + u[1] * e.n[1]); if (den > -1e-6) continue;
      const t = -((c[0] - e.a[0]) * e.n[0] + (c[1] - e.a[1]) * e.n[1]) / den, p = [c[0] + s * u[0] * t, c[1] + s * u[1] * t], q = (p[0] - e.a[0]) * e.u[0] + (p[1] - e.a[1]) * e.u[1];
      if (t >= 0 && q >= -.01 && q <= e.len + .01 && (!best || t < best.t)) best = {t, i: e.i, p};
    }
    return best;
  };
  const p = hit(-1), q = hit(1); return p && q && p.i !== q.i ? {room, p, q} : null;
}
/* Contours des deux moitiés, séparées par une cloison ; null si l'une serait trop petite */
function halves({room, p, q}) {
  if (p.i > q.i) [p, q] = [q, p];
  const near = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 3, tidy = (s, mid, t) => [s, ...mid.filter(m => !near(m, s) && !near(m, t)), t];
  const A = tidy(p.p, room.pts.slice(p.i + 1, q.i + 1), q.p), B = tidy(q.p, [...room.pts.slice(q.i + 1), ...room.pts.slice(0, p.i + 1)], p.p);
  const flat = pts => { const n = pts.length, f = edge({pts}, n - 1); return [0, n - 2].some(k => { const g = edge({pts}, k); return Math.abs(g.u[0] * f.n[0] + g.u[1] * f.n[1]) < .2; }); };
  for (const [x, y] of [[T / 2, T / 2], [T, 0], [0, T]]) {                                     // dans le prolongement d'un mur, la cloison se met d'un seul côté
    const R = [[A, x], [B, y]].map(([pts, d]) => pts.length < 3 || d && flat(pts) ? null : d ? moveWall({pts}, pts.length - 1, d) : validRoom(pts, true) ? pts : null);
    if (R[0] && R[1]) return R.map(pts => pts.map(v => v.map(Math.round)).filter((v, i, l) => { const a = l[(i + l.length - 1) % l.length], b = l[(i + 1) % l.length]; return segDist(v, a, b) > .5; }));
  }
  return null;
}
/* Divise la pièce ; la plus grande moitié garde son nom, chaque ouverture reste sur son mur. Renvoie la nouvelle pièce */
function split(st, c) {
  const H = c && halves(c); if (!H) return null; H.sort((a, b) => area(b) - area(a));
  const R = c.room, base = R.name.replace(/ \d+$/, ''), mine = st.openings.filter(o => o.room === R.id).map(o => { const e = edge(R, o.edge), m = o.t + o.p.w / 2; return [o, e.a[0] + e.u[0] * m, e.a[1] + e.u[1] * m]; });
  const N = {...snap(R), id: uid(), pts: H[1]}; let k = 2; while (st.rooms.some(r => r.name === `${base} ${k}`)) k++; N.name = `${base} ${k}`;
  for (const r of [R, N]) { delete r.shape; delete r.turn; } R.pts = H[0]; st.rooms.splice(st.rooms.indexOf(R) + 1, 0, N);
  for (const [o, x, y] of mine) {
    let best = null;
    for (const r of [R, N]) for (const e of edges(r)) { if (e.len < o.p.w) continue; const t = clamp((x - e.a[0]) * e.u[0] + (y - e.a[1]) * e.u[1], o.p.w / 2, e.len - o.p.w / 2), d = Math.hypot(e.a[0] + e.u[0] * t - x, e.a[1] + e.u[1] * t - y); if (!best || d < best.d - .01) best = {d, r, i: e.i, t: t - o.p.w / 2}; }
    if (best) { o.room = best.r.id; o.edge = best.i; o.t = best.t; }
  }
  return N;
}
/* Surface commune à deux contours, en cm² : bandes horizontales entre les angles */
function overlapArea(A, B) {
  const y0 = Math.max(Math.min(...A.map(p => p[1])), Math.min(...B.map(p => p[1]))), y1 = Math.min(Math.max(...A.map(p => p[1])), Math.max(...B.map(p => p[1]))); if (y1 - y0 < 1) return 0;
  const ys = [...new Set([y0, y1, ...[...A, ...B].map(p => p[1]).filter(y => y > y0 && y < y1)])].sort((a, b) => a - b); let s = 0;
  const cross = (P, y) => P.flatMap((p, i) => { const q = P[(i + 1) % P.length]; return (p[1] > y) !== (q[1] > y) ? [p[0] + (q[0] - p[0]) * (y - p[1]) / (q[1] - p[1])] : []; }).sort((a, b) => a - b);
  for (let i = 0; i < ys.length - 1; i++) for (let k = 0; k < 4; k++) {
    const h = (ys[i + 1] - ys[i]) / 4, y = ys[i] + h * (k + .5), a = cross(A, y), b = cross(B, y);
    for (let m = 0; m + 1 < a.length; m += 2) for (let n = 0; n + 1 < b.length; n += 2) s += h * Math.max(0, Math.min(a[m + 1], b[n + 1]) - Math.max(a[m], b[n]));
  }
  return s;
}
function roomWarnings(st) {
  const w = [];
  st.rooms.forEach((a, i) => { for (const b of st.rooms.slice(i + 1)) if (overlapArea(a.pts, b.pts) > 400) w.push({ids: [], room: b.id, t: `« ${a.name} » et « ${b.name} » se superposent : la surface commune est comptée deux fois`}); });
  return w;
}
/* Formes prêtes à l'emploi, inscrites dans l'encombrement de la pièce ; turn : quarts de tour */
const SHAPES = {
  rect: ['Rectangle', [[0, 0], [1, 0], [1, 1], [0, 1]]],
  L: ['En L', [[0, 0], [1, 0], [1, .55], [.55, .55], [.55, 1], [0, 1]]],
  T: ['En T', [[0, 0], [1, 0], [1, .5], [.7, .5], [.7, 1], [.3, 1], [.3, .5], [0, .5]]],
  U: ['En U', [[0, 0], [.33, 0], [.33, .5], [.67, .5], [.67, 0], [1, 0], [1, 1], [0, 1]]],
  cut: ['Pan coupé', [[0, 0], [.7, 0], [1, .3], [1, 1], [0, 1]]],
  bay: ['Avancée', [[0, .25], [.25, .25], [.35, 0], [.65, 0], [.75, .25], [1, .25], [1, 1], [0, 1]]],
};
function shape(room, k, turn = 0) {
  const xs = room.pts.map(p => p[0]), ys = room.pts.map(p => p[1]), x = Math.min(...xs), y = Math.min(...ys), w = Math.max(...xs) - x, h = Math.max(...ys) - y;
  let u = SHAPES[k][1]; for (let i = 0; i < turn % 4; i++) u = u.map(([a, b]) => [1 - b, a]);
  return orient(u.map(([a, b]) => [Math.round(x + a * w), Math.round(y + b * h)]));
}
/* Change le contour ; chaque ouverture rejoint la place libre la plus proche. false si refusé, sinon la liste des ouvertures retirées */
function reshape(st, room, pts) {
  if (!validRoom(pts)) return false;
  const mine = marks(st, room), lost = []; st.openings = st.openings.filter(o => o.room !== room.id); room.pts = pts;
  for (const [o, x, y, cur] of mine) {
    let best = null;
    for (const e of edges(room)) { const t = freeT(st, room, e.i, o.p.w, (x - e.a[0]) * e.u[0] + (y - e.a[1]) * e.u[1] - o.p.w / 2); if (t == null) continue; const m = t + o.p.w / 2, d = Math.hypot(e.a[0] + e.u[0] * m - x, e.a[1] + e.u[1] * m - y); if (!best || d < best.d - .01) best = {d, edge: e.i, t: r2(t)}; }
    if (best) { st.openings.push(o); moveOpening(st, o, {edge: best.edge, t: best.t}, cur); } else lost.push(o);
  }
  return lost;
}
/* Vérifie un projet lu (fichier reçu, sauvegarde, stockage) avant tout calcul ou affichage : seules des valeurs
   simples passent, nombres bornés, textes tronqués, identifiants et couleurs au format attendu. */
const TEXT = new Set(['id', 'n', 's', 'c', 'ref', 'url', 'name', 'client', 'gam', 'date', 'pn']);           // toujours affichés via esc()
const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
const simple = o => Object.fromEntries(Object.entries(o).filter(([k, v]) => !(k in {}) && (v === null || typeof v === 'boolean' || Number.isFinite(v) || typeof v === 'string' && (TEXT.has(k) || /^[^<>"'&`]{0,200}$/.test(v)))));
const okId = id => typeof id === 'string' && /^[\w-]{1,40}$/.test(id) && !(id in {});
const text = (v, n = 200) => { const t = ['string', 'number'].includes(typeof v) ? String(v).slice(0, n) : ''; return t in {} ? t + ' ' : t; };
const bound = (o, k, a, b, def) => { if (Number.isFinite(o[k])) o[k] = clamp(o[k], a, b); else if (def === undefined) delete o[k]; else o[k] = def; };
const table = (o, a, b) => Object.fromEntries(Object.entries(isObj(o) ? o : {}).filter(([k, v]) => !(k in {}) && Number.isFinite(v)).map(([k, v]) => [k, clamp(v, a, b)]));
const HEX = /^#[0-9a-f]{6}$/i, FAR = 1e5, BIG = 1e7, SIZE = 2000, USES = ['floor', 'wall', 'ceil', 'skirt'];
function saneProduct(o) {
  if (!isObj(o)) return null; const p = simple(o);
  for (const k of ['id', 'n', 's', 'c']) p[k] = text(o[k]); p.n ||= 'Produit'; p.k = /^[a-z]{1,20}$/i.test(o.k) && !(o.k in {}) ? o.k : 'box';
  for (const k of ['ref', 'url']) if (k in o) p[k] = text(o[k], 2000);
  delete p.g; if (Array.isArray(o.g) && o.g.length === 3 && o.g.every(Number.isFinite)) p.g = o.g.map(v => clamp(v, 0, BIG));
  bound(p, 'p', 0, BIG); bound(p, 'lab', 0, BIG); for (const k of ['w', 'd', 'h']) bound(p, k, .1, SIZE, 60); bound(p, 'z', 0, SIZE);
  if ('col' in p && !HEX.test(p.col)) delete p.col; if (!['ind', 'imp', 'man'].includes(p.src)) p.src = 'man'; if (p.u !== 'ml') p.u = 'u'; return p;
}
function saneFinish(o, id) {
  if (!isObj(o) || o.id !== id || !/^[\w-]{1,120}$/.test(id) || !USES.includes(o.use) || !(o.pack > 0)) return null;
  const f = simple(o); for (const k of ['n', 's', 'pn']) f[k] = text(o[k]); for (const k of ['ref', 'url']) if (k in o) f[k] = text(o[k], 2000);
  bound(f, 'p', 0, BIG, 0); bound(f, 'pack', .001, BIG); bound(f, 'lab', 0, BIG, 0); if (!['wood', 'tile', 'plain'].includes(f.tex)) f.tex = 'plain'; if (!HEX.test(f.col)) f.col = '#d9d6d2'; f.src = 'imp'; return f;
}
function sane(o) {
  if (!isObj(o) || !Array.isArray(o.rooms) || !Array.isArray(o.items) || !Array.isArray(o.openings)) return null;
  const num = (...v) => v.every(Number.isFinite), near = (...v) => v.every(x => Number.isFinite(x) && Math.abs(x) <= FAR), used = new Set();
  const one = x => { if (used.has(x.id)) x.id = uid(); used.add(x.id); return x; };                          // identifiants uniques
  const def = settings(), raw = isObj(o.set) ? o.set : {}, st = {...blank(), ...simple(o)}, S = st.set = {...def, ...simple(raw)};
  if (!okId(st.id)) st.id = uid(); st.name = text(o.name).trim() || 'Sans nom'; st.client = text(o.client); delete st.at;
  /* réglages */
  if (![0, 1, 2].includes(S.g)) S.g = def.g; if (typeof S.labour !== 'boolean') S.labour = def.labour;
  for (const k in def) if (typeof def[k] === 'number' && k !== 'g') bound(S, k, 0, ['ship', 'budget'].includes(k) ? 1e9 : 100, def[k]);
  for (const k of ['sd', 'fp', 'fl']) if (k in def || k in raw) S[k] = table(raw[k], 0, k === 'sd' ? 100 : BIG);
  st.fins = Object.fromEntries(Object.entries(isObj(o.fins) ? o.fins : {}).filter(([k]) => !(k in {})).map(([k, f]) => [k, saneFinish(f, k)]).filter(e => e[1]));
  /* pièces */
  st.rooms = o.rooms.filter(r => isObj(r) && okId(r.id) && Number.isFinite(r.h) && Array.isArray(r.pts) && r.pts.length < 400 && r.pts.every(p => Array.isArray(p) && near(p[0], p[1]))).slice(0, 500).map(r => {
    const R = simple(r); R.name = text(r.name, 80) || 'Pièce'; R.type = CAT.types.includes(r.type) ? r.type : 'Autre'; R.pts = orient(r.pts.map(p => [p[0], p[1]])); bound(R, 'h', 50, SIZE);
    for (const k of USES) if (R[k] && !st.fins[R[k]] && !CAT.finishes.some(f => f.id === R[k])) R[k] = '';
    delete R.own; if (isObj(r.own)) R.own = Object.fromEntries(USES.filter(k => r.own[k]).map(k => [k, 1])); return R;
  }).filter(r => validRoom(r.pts)).map(one);
  /* meubles et ouvertures */
  const placed = i => {
    const q = simple(i); q.p = saneProduct(i.p); if (![0, 1, 2].includes(q.g)) delete q.g; if ('col' in q && !HEX.test(q.col)) delete q.col;
    bound(q, 'price', 0, BIG); bound(q, 'lab', 0, BIG); bound(q, 'disc', 0, 100); return one(q);
  };
  st.items = o.items.filter(i => isObj(i) && isObj(i.p) && okId(i.id) && near(i.x, i.y) && num(i.r, i.w, i.d, i.h, i.z)).slice(0, 5000).map(i => {
    const q = placed(i); for (const k of ['w', 'd', 'h']) bound(q, k, .1, SIZE); bound(q, 'z', 0, SIZE); if (Math.abs(q.r) >= 360) q.r %= 360; return q;
  });
  st.openings = o.openings.filter(i => isObj(i) && isObj(i.p) && okId(i.id) && okId(i.room) && near(i.t) && Number.isInteger(i.edge) && i.edge >= 0 && num(i.p.w, i.p.h, i.p.z)).slice(0, 2000).map(placed);
  /* postes libres */
  st.extras = (Array.isArray(o.extras) ? o.extras : []).filter(x => isObj(x) && okId(x.id)).slice(0, 1000).map(x => {
    const q = simple(x); q.n = text(x.n, 120); q.u = text(x.u, 20); if (!st.rooms.some(r => r.id === q.room)) q.room = ''; for (const k of ['qty', 'pu', 'lab']) bound(q, k, 0, BIG);
    if (![20, 10, 5.5, 0].includes(q.vat)) delete q.vat; return one(q);
  });
  /* image du plan importé : position seulement, l'image est ailleurs */
  delete st.ext; if (Number.isFinite(o.ext) && o.ext > T && o.ext <= THICK) st.ext = r2(o.ext);
  delete st.bg; const b = o.bg; if (isObj(b) && okId(b.id) && near(b.x, b.y, b.W, b.H) && b.W >= 50 && b.H >= 50) { st.bg = {id: b.id, x: b.x, y: b.y, W: b.W, H: b.H, o: Number.isFinite(b.o) ? clamp(b.o, .1, 1) : .8}; if (okId(b.c)) st.bg.c = b.c; if (b.off) st.bg.off = 1; }
  fixOpenings(st); return st;
}
const api = {THICK, depth, openDepth, infill, behind, parts, refit, turned, support, riders, copySpot, SOFT, T, r2, uid, rad, clamp, area, orient, edge, edges, perimeter, inside, validRoom, centroid, roomAt, edgeOpenings, doorZone, doorZones, windowZones, freeT, freeCut, behind, openSpot, curtainsOf, moveOpening, setOpening, nudgeOpening, dupOpening, slideEnd, removeRoom, openingWarnings, lostText, marks, hold, takeoff, poly, overlap, clash, fits, warnings, newItem, newOpening, snap, isFree, magnet, family, findSpot,
  unitPrice, finish, WORKS, newExtra, builtIn, lines, totals, settings, rect, newRoom, blank, get, furnish, template, splitEdge, removeCorner, facing, cut, halves, split, overlapArea, roomWarnings, fixOpenings, moveWall, setLength, SHAPES, shape, reshape, sane, saneProduct, saneFinish};
if (typeof module !== 'undefined') module.exports = api; else root.M = api;
})(this);
