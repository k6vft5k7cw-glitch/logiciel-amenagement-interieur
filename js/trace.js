/* Lecture d'un plan en image : redressement d'une photo, murs, pièces fermées. Calculs purs, sans page (testés par tests/trace.test.js). */
(function (root) {
/* ---------- redressement ---------- */
/* Transformation qui envoie le carré unité sur les 4 coins Q (haut gauche, haut droit, bas droit, bas gauche) */
function homography(Q) {
  const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = Q, sx = x0 - x1 + x2 - x3, sy = y0 - y1 + y2 - y3, ax = x1 - x2, bx = x3 - x2, ay = y1 - y2, by = y3 - y2, d = ax * by - bx * ay;
  const g = (sx * by - bx * sy) / d, h = (ax * sy - sx * ay) / d;
  return [x1 - x0 + g * x1, x3 - x0 + h * x3, x0, y1 - y0 + g * y1, y3 - y0 + h * y3, y0, g, h, 1];
}
const area2 = Q => Q.reduce((s, p, i) => { const q = Q[(i + 1) % Q.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0);
/* Quatre coins utilisables : contour convexe, dans l'ordre, pas trop plat */
const quadOk = (Q, w, h) => area2(Q) > w * h * .06 && Q.every((p, i) => { const a = Q[(i + 1) % 4], b = Q[(i + 2) % 4]; return (a[0] - p[0]) * (b[1] - a[1]) - (a[1] - p[1]) * (b[0] - a[0]) > w * h * .002; });
/* Rapport largeur / hauteur réel du rectangle photographié, avec la focale habituelle d'un téléphone (0,6 × diagonale) */
function ratio(Q, w, h) {
  const f = .6 * Math.hypot(w, h), H = homography(Q.map(([x, y]) => [x - w / 2, y - h / 2])), n = k => Math.hypot(H[k] / f, H[k + 3] / f, H[k + 6]);
  return n(0) / n(1);
}
/* Taille de l'image redressée : même finesse que l'original, bornée */
function warpSize(Q, w, h, max = 2200) {
  const L = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]), r = ratio(Q, w, h); let W = Math.max(L(Q[0], Q[1]), L(Q[3], Q[2])), H = Math.max(L(Q[0], Q[3]), L(Q[1], Q[2]));
  if (W / H > r) H = W / r; else W = H * r; const k = Math.min(1, max / Math.max(W, H)); return [Math.max(1, Math.round(W * k)), Math.max(1, Math.round(H * k))];
}
function warp(src, w, h, Q, W, H) {
  const m = homography(Q), out = new Uint8ClampedArray(W * H * 4); let o = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++, o += 4) {
    const u = (x + .5) / W, v = (y + .5) / H, q = m[6] * u + m[7] * v + 1, X = Math.min(w - 1.001, Math.max(0, (m[0] * u + m[1] * v + m[2]) / q - .5)), Y = Math.min(h - 1.001, Math.max(0, (m[3] * u + m[4] * v + m[5]) / q - .5));
    const i = X | 0, j = Y | 0, a = X - i, b = Y - j, p = (j * w + i) * 4, r = p + w * 4;
    for (let c = 0; c < 3; c++) out[o + c] = (src[p + c] * (1 - a) + src[p + 4 + c] * a) * (1 - b) + (src[r + c] * (1 - a) + src[r + 4 + c] * a) * b; out[o + 3] = 255;
  }
  return out;
}

/* ---------- masques ---------- */
/* 1 si le rectangle (2rx+1) × (2ry+1) autour du point contient un pixel du masque */
function dilate(m, w, h, rx, ry = rx) {
  let a = m;
  if (rx) { const o = new Uint8Array(w * h); for (let y = 0; y < h; y++) { let last = -1e9; const s = y * w; for (let x = 0; x < w; x++) { if (a[s + x]) last = x; if (x - last <= rx) o[s + x] = 1; } last = 1e9; for (let x = w - 1; x >= 0; x--) { if (a[s + x]) last = x; if (last - x <= rx) o[s + x] = 1; } } a = o; }
  if (ry) { const o = new Uint8Array(w * h), last = new Int32Array(w).fill(-1e9); for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) { if (a[i]) last[x] = y; if (y - last[x] <= ry) o[i] = 1; } last.fill(1e9); for (let y = h - 1; y >= 0; y--) for (let x = 0, i = y * w; x < w; x++, i++) { if (a[i]) last[x] = y; if (last[x] - y <= ry) o[i] = 1; } a = o; }
  return a === m ? m.slice() : a;
}
const not = m => { const o = new Uint8Array(m.length); for (let i = 0; i < o.length; i++) o[i] = m[i] ? 0 : 1; return o; };
const or = (a, b) => { const o = new Uint8Array(a.length); for (let i = 0; i < o.length; i++) o[i] = a[i] | b[i]; return o; };
const erode = (m, w, h, rx, ry) => not(dilate(not(m), w, h, rx, ry));
/* Ne garde que ce qui contient un segment ou un carré de n pixels */
const keep = (m, w, h, nx, ny) => { const a = nx >> 1, b = ny >> 1; return dilate(erode(m, w, h, a, b), w, h, a, b); };
const fill = (m, w, h, nx, ny) => { const a = Math.ceil(nx / 2), b = Math.ceil(ny / 2); return erode(dilate(m, w, h, a, b), w, h, a, b); };

/* Image grise → encre, malgré les ombres : chaque point est comparé au papier qui l'entoure */
function ink(g, w, h, soft) {
  const B = Math.max(8, Math.round(Math.max(w, h) / 60)), W = Math.ceil(w / B), H = Math.ceil(h / B), M = new Float32Array(W * H), N = new Float32Array(W * H), hist = new Uint32Array(256);
  for (let Y = 0; Y < H; Y++) for (let X = 0; X < W; X++) { hist.fill(0); let n = 0; for (let y = Y * B; y < Math.min(h, (Y + 1) * B); y++) for (let x = X * B; x < Math.min(w, (X + 1) * B); x++) { hist[g[y * w + x]]++; n++; } let v = 255, s = 0; while (v > 0 && (s += hist[v]) < n * .1) v--; M[Y * W + X] = v; }
  for (let Y = 0; Y < H; Y++) for (let X = 0; X < W; X++) { let v = 0; for (let y = Math.max(0, Y - 3); y <= Math.min(H - 1, Y + 3); y++) for (let x = Math.max(0, X - 3); x <= Math.min(W - 1, X + 3); x++) v = Math.max(v, M[y * W + x]); N[Y * W + X] = Math.max(40, v); }
  const r = new Uint8Array(w * h); hist.fill(0);
  for (let y = 0, i = 0; y < h; y++) { const fy = Math.min(H - 1.001, Math.max(0, (y + .5) / B - .5)), Y = fy | 0, b = fy - Y, Y1 = Math.min(H - 1, Y + 1); for (let x = 0; x < w; x++, i++) { const fx = Math.min(W - 1.001, Math.max(0, (x + .5) / B - .5)), X = fx | 0, a = fx - X, X1 = Math.min(W - 1, X + 1), p = (N[Y * W + X] * (1 - a) + N[Y * W + X1] * a) * (1 - b) + (N[Y1 * W + X] * (1 - a) + N[Y1 * W + X1] * a) * b; hist[r[i] = Math.min(255, g[i] / p * 255) | 0]++; } }
  let sum = 0, n = w * h, sb = 0, nb = 0, best = 0, t = 128; for (let i = 0; i < 256; i++) sum += i * hist[i];                 // seuil d'Otsu
  for (let i = 0; i < 256; i++) { nb += hist[i]; if (!nb || nb === n) continue; sb += i * hist[i]; const d = sb / nb - (sum - sb) / (n - nb), v = nb * (n - nb) * d * d; if (v > best) { best = v; t = i; } }
  t = soft || Math.min(185, Math.max(105, t)); for (let i = 0; i < n; i++) r[i] = r[i] <= t ? 1 : 0; return r;
}
/* Régions d'un masque, voisinage à 4 : numéro par pixel (à partir de 1) et {n, x, y, X, Y} */
function regions(m, w, h) {
  const id = new Int32Array(w * h), L = [null], q = new Int32Array(w * h);
  for (let s = 0; s < id.length; s++) {
    if (!m[s] || id[s]) continue; const k = L.length, r = {n: 0, x: w, y: h, X: 0, Y: 0}; L.push(r); let a = 0, b = 0; q[b++] = s; id[s] = k;
    while (a < b) { const i = q[a++], x = i % w, y = (i - x) / w; r.n++; if (x < r.x) r.x = x; if (x > r.X) r.X = x; if (y < r.y) r.y = y; if (y > r.Y) r.Y = y;
      if (x && m[i - 1] && !id[i - 1]) { id[i - 1] = k; q[b++] = i - 1; } if (x < w - 1 && m[i + 1] && !id[i + 1]) { id[i + 1] = k; q[b++] = i + 1; } if (y && m[i - w] && !id[i - w]) { id[i - w] = k; q[b++] = i - w; } if (y < h - 1 && m[i + w] && !id[i + w]) { id[i + w] = k; q[b++] = i + w; } }
  }
  return {id, L};
}

/* ---------- murs et pièces ---------- */
/* Portes et baies : un vide entre un bout de mur et le mur d'en face est refermé. Au-delà de 105 cm il faut y voir un tracé (vitrage, seuil) ou que le vide donne dehors, sinon c'est un vrai passage. */
function gates(m, ink, w, h, cm) {
  const n = w * h, lim = 260 / cm, thick = 45 / cm, near = 3 / cm + 1, out = m.slice(), all = m.slice(), doubt = [];
  const run = v => { const o = new Uint16Array(n), [N, L, dn, dl] = v ? [w, h, 1, w] : [h, w, w, 1]; for (let a = 0; a < N; a++) for (let b = 0, i = a * dn; b < L;) { if (!m[i]) { b++; i += dl; continue; } let e = b, j = i; while (e < L && m[j]) { e++; j += dl; } for (let k = i; k !== j; k += dl) o[k] = e - b; b = e; i = j; } return o; };
  const R = [run(0), run(1)];                                    // épaisseur du mur dans chaque sens
  for (const v of [0, 1]) {
    const [N, L, dn, dl] = v ? [w, h, 1, w] : [h, w, w, 1], along = R[v], across = R[1 - v]; let open = []; const G = [];
    /* vides successifs de même largeur → une ouverture [a0..a1] × [b0..b1] */
    for (let a = 0; a < N; a++) {
      const next = [];
      for (let b = 1, last = -1; b < L; b++) {
        const i = a * dn + b * dl; if (!m[i]) continue; const len = b - last - 1, p = a * dn + last * dl, f = last + 1; last = b;
        if (f < 1 || len < 2 || len > lim || along[p] * cm < 4.5 || along[i] * cm < 4.5 || across[p] > thick && across[i] > thick) continue;
        const g = open.find(g => g.a1 === a - 1 && Math.abs(g.f - f) <= near && Math.abs(g.e - b + 1) <= near); if (g) { g.a1 = a; g.f = f; g.e = b - 1; g.b0 = Math.min(g.b0, f); g.b1 = Math.max(g.b1, b - 1); next.push(g); } else { const q = {a0: a, a1: a, f, e: b - 1, b0: f, b1: b - 1}; G.push(q); next.push(q); }
      }
      open = next;
    }
    for (const g of G) {
      const t = (g.a1 - g.a0 + 1) * cm, l = g.b1 - g.b0 + 1; if (t < 4 || t > 50) continue; let ok = l * cm <= 105;
      if (!ok) { let k = 0; for (let b = g.b0; b <= g.b1; b++) for (let a = g.a0; a <= g.a1; a++) if (ink[a * dn + b * dl]) { k++; break; } ok = k >= .55 * l; }
      const c = v ? {x: g.a0, X: g.a1, y: g.b0, Y: g.b1} : {x: g.b0, X: g.b1, y: g.a0, Y: g.a1}; for (let y = c.y; y <= c.Y; y++) for (let x = c.x; x <= c.X; x++) { all[y * w + x] = 1; if (ok) out[y * w + x] = 1; } if (!ok) doubt.push(c);
    }
  }
  if (doubt.length) {
    const s = sweep(all, w, h, cm, HALF[0], 0), ext = new Uint8Array(n); for (const o of s.out) if (o.edge) { const z = s.mask(o.k); for (let y = 0; y < z.h; y++) for (let x = 0; x < z.w; x++) if (z.m[y * z.w + x]) ext[(y + z.y) * w + x + z.x] = 1; }
    for (const c of doubt) { let k = 0; for (let y = Math.max(0, c.y - 2); y <= Math.min(h - 1, c.Y + 2); y++) for (let x = Math.max(0, c.x - 2); x <= Math.min(w - 1, c.X + 2); x++) k += ext[y * w + x]; if (k * cm > 60) for (let y = c.y; y <= c.Y; y++) for (let x = c.x; x <= c.X; x++) out[y * w + x] = 1; }
  }
  return out;
}
/* Cinq lectures des murs : pleins ; hachurés ou creux ; aussi les doubles traits ouverts ; aussi les simples traits droits (sans arcs de porte) ; tous les traits */
function walls(ink, w, h, cm) {
  const px = v => Math.max(1, Math.round(v / cm)), t = Math.max(3, px(5)), n = w * h, solid = ink.slice();
  /* un mur creux est un espace blanc fermé où un carré de 34 cm ne tient pas */
  const white = regions(not(ink), w, h), core = erode(not(ink), w, h, px(17), px(17)), wide = new Uint8Array(white.L.length); for (let i = 0; i < n; i++) if (core[i]) wide[white.id[i]] = 1; white.L.forEach((r, k) => { if (!r) return; const a = (r.X - r.x) * cm, b = (r.Y - r.y) * cm; if (Math.min(a, b) > 24 && Math.max(a, b) < 60) wide[k] = 1; }); for (let i = 0; i < n; i++) if (!ink[i] && !wide[white.id[i]]) solid[i] = 1;
  /* sans les lettres, ni les petits objets creux (cuvette, évier) ; un bout de mur creux, lui, est un rectangle fin */
  const clean = m => { const {id, L} = regions(m, w, h), dark = keep(ink, w, h, t, t), D = new Uint32Array(L.length); for (let i = 0; i < n; i++) if (dark[i]) D[id[i]]++;
    const out = L.map((r, k) => { if (!r) return 0; const a = r.X - r.x + 1, b = r.Y - r.y + 1, M = Math.max(a, b); return M < px(40) || M < px(130) && D[k] < r.n * .4 && !(r.n > .93 * a * b && Math.min(a, b) <= px(32)); }); for (let i = 0; i < n; i++) if (m[i] && out[id[i]]) m[i] = 0; return m; };
  const full = clean(keep(solid, w, h, t, t)), thin = fill(ink, w, h, 2, 2), V = fill(keep(thin, w, h, 1, px(45)), w, h, px(34), 1), U = fill(keep(thin, w, h, px(45), 1), w, h, 1, px(34));
  const pair = or(full, or(keep(V, w, h, t, px(45)), keep(U, w, h, px(45), t)));
  /* simples traits : le plus grand tracé et ce qu'il contient, sans les lignes de cotes autour */
  const {id, L} = regions(dilate(ink, w, h, 1), w, h), lim = px(280), size = r => (r.X - r.x) * (r.Y - r.y), top = L.slice(1).reduce((a, b) => size(b) > size(a) ? b : a, {x: 0, y: 0, X: 0, Y: 0}), one = full.slice(), line = full.slice(), long = or(keep(thin, w, h, 1, px(45)), keep(thin, w, h, px(45), 1));
  const ok = L.map(r => r && Math.max(r.X - r.x, r.Y - r.y) > lim && r.x >= top.x && r.X <= top.X && r.y >= top.y && r.Y <= top.Y); for (let i = 0; i < n; i++) if (ink[i] && ok[id[i]]) { one[i] = 1; if (long[i]) line[i] = 1; }
  const bold = clean(keep(ink, w, h, t, t)); return [bold, full, pair, line, one].map((m, i) => i < 3 ? gates(m, ink, w, h, cm) : m);
}
/* Un carré qui ne passe pas les portes balaie l'espace libre : ce qu'il couvre d'un seul tenant est une pièce */
const HALF = [47, 42, 36, 30, 25];                              // demi-côté du carré, en cm
function sweep(wall, w, h, cm, half, min) {
  const r = Math.max(1, Math.round(half / cm)), free = not(dilate(wall, w, h, r)), {id, L} = regions(free, w, h), out = [];
  for (let k = 1; k < L.length; k++) { const b = L[k], edge = b.x <= r || b.y <= r || b.X >= w - 1 - r || b.Y >= h - 1 - r; out.push({k, b, edge}); }
  /* zone couverte par une région, découpée à sa taille : {x, y, w, h, m} */
  const mask = k => { const b = L[k], X = b.x - r, Y = b.y - r, W = b.X - b.x + 1 + 2 * r, H = b.Y - b.y + 1 + 2 * r, m = new Uint8Array(W * H); for (let y = b.y; y <= b.Y; y++) for (let x = b.x; x <= b.X; x++) if (id[y * w + x] === k) m[(y - Y) * W + x - X] = 1; return clip({x: X, y: Y, w: W, h: H, m: dilate(m, W, H, r)}, w, h); };
  return {out: out.filter(o => o.edge || (o.b.X - o.b.x + 2 * r) * (o.b.Y - o.b.y + 2 * r) * cm * cm >= min), mask};
}
const clip = (z, w, h) => { const x = Math.max(0, z.x), y = Math.max(0, z.y), W = Math.min(w, z.x + z.w) - x, H = Math.min(h, z.y + z.h) - y; if (W === z.w && H === z.h) return z; const m = new Uint8Array(W * H); for (let j = 0; j < H; j++) m.set(z.m.subarray((j + y - z.y) * z.w + x - z.x, (j + y - z.y) * z.w + x - z.x + W), j * W); return {x, y, w: W, h: H, m}; };
const has = (z, x, y) => x >= z.x && y >= z.y && x < z.x + z.w && y < z.y + z.h && z.m[(y - z.y) * z.w + x - z.x];
/* Réunion de deux zones ; les traits de moins de g pixels entre elles disparaissent */
function join(a, b, g) {
  const x = Math.min(a.x, b.x) - g, y = Math.min(a.y, b.y) - g, w = Math.max(a.x + a.w, b.x + b.w) + g - x, h = Math.max(a.y + a.h, b.y + b.h) + g - y, m = new Uint8Array(w * h);
  for (const z of [a, b]) for (let j = 0; j < z.h; j++) for (let i = 0, o = (j + z.y - y) * w + z.x - x; i < z.w; i++, o++) m[o] |= z.m[j * z.w + i]; return {x, y, w, h, m: fill(m, w, h, g, g)};
}
const count = m => { let n = 0; for (let i = 0; i < m.length; i++) n += m[i]; return n; };
/* Toutes les pièces fermées d'une lecture : du grand carré au petit, ce qui est trouvé (dehors compris) bloque la suite */
function scan(wall, w, h, cm) {
  const wal = wall.slice(), lab = new Int32Array(w * h), rooms = [null], skin = Math.max(2, Math.round(6 / cm));
  const each = (z, f) => { for (let y = 0, i = 0; y < z.h; y++) for (let x = 0; x < z.w; x++, i++) if (z.m[i]) f((y + z.y) * w + x + z.x, x + z.x, y + z.y); };
  /* pièce la plus en contact, à moins de g pixels, sur presque toute sa largeur (un passage de porte ne suffit pas) */
  const near = (z, k, g) => { const n = new Uint32Array(rooms.length); each(z, (i, x, y) => { for (const [d, e, ok] of [[1, 0, x + g < w], [-1, 0, x >= g], [0, 1, y + g < h], [0, -1, y >= g]]) { if (!ok || has(z, x + d, y + e)) continue; for (let j = 1; j <= g; j++) { const q = lab[i + (d + e * w) * j]; if (q && q !== k) { n[q]++; break; } } } }); let b = 0; n.forEach((v, q) => { if (v > n[b]) b = q; }); return n[b] * cm > Math.min(100, Math.max(45, .8 * cm * Math.min(z.w, z.h))) ? b : 0; };
  for (const half of HALF) {
    const s = sweep(wal, w, h, cm, half, 3500), add = [];
    for (const o of s.out) { const z = s.mask(o.k), k = rooms.length; rooms.push({z, edge: o.edge, slim: Math.min(z.w, z.h) * cm < 70}); add.push(k); each(z, i => { lab[i] = k; wal[i] = 1; }); }
    /* un recoin ouvert rejoint la pièce qui le touche ; une bande de moins de 70 cm derrière un trait (plan de travail) aussi */
    for (const k of add) { const r = rooms[k], to = near(r.z, k, 1) || r.slim && near(r.z, k, skin); if (!to || r.edge && !rooms[to].edge) continue; const q = rooms[to]; if (q.edge) { r.edge = true; continue; } each(r.z, i => { lab[i] = to; }); q.z = join(q.z, r.z, skin); rooms[k] = {...r, z: {x: 0, y: 0, w: 0, h: 0, m: []}, gone: 1}; }
  }
  return rooms.filter(r => r && !r.edge && !r.gone).map(r => ({z: r.z, a: count(r.z.m) * cm * cm / 1e4})).filter(r => r.a >= .8 && r.a <= 250);
}
/* gris (0-255), cm par pixel → lecture prête ; la meilleure façon de voir les murs passe en premier */
function read(src, w0, h0, cm) {
  const pad = Math.round(130 / cm), w = w0 + 2 * pad, h = h0 + 2 * pad, black = ink(src, w0, h0), dark = new Uint8Array(w * h); for (let y = 0; y < h0; y++) dark.set(black.subarray(y * w0, (y + 1) * w0), (y + pad) * w + pad);   // du vide autour : le dehors
  const L = walls(dark, w, h, cm).map((m, i) => { const rooms = scan(m, w, h, cm).filter(({z}) => z.x > pad - 6 && z.y > pad - 6 && z.x + z.w < w - pad + 6 && z.y + z.h < h - pad + 6); return {m, i, rooms, a: rooms.reduce((s, r) => s + r.a, 0)}; }), top = Math.max(...L.map(l => l.a));
  const [A, B] = L; let first = L.find(l => l.a >= .6 * top); if (first === A && B.rooms.length > A.rooms.length && B.a >= .9 * A.a) first = B;
  return {w, h, cm, pad, pale: () => { const m = ink(src, w0, h0, 238), o = new Uint8Array(w * h); for (let y = 0; y < h0; y++) o.set(m.subarray(y * w0, (y + 1) * w0), (y + pad) * w + pad); return o; }, L: [first, ...L.filter(l => l !== first)]};
}
const shift = (P, d) => P && P.map(p => p.map(v => Math.round(v - d)));
/* Pièce qui contient le point (en pixels), ou null */
function roomAt(R, x, y) {
  const {w, h, cm, pad} = R, X = Math.floor(x) + pad, Y = Math.floor(y) + pad, out = z => shift(outline(z, cm), pad * cm); if (!(X >= pad && Y >= pad && X < w - pad && Y < h - pad)) return null;
  for (const l of R.L) {
    const hit = l.rooms.find(r => has(r.z, X, Y)); if (hit) return out(hit.z);
    for (const half of [60, 80]) { const s = sweep(l.m, w, h, cm, half, 8000); for (const o of s.out) if (!o.edge) { const z = s.mask(o.k); if (has(z, X, Y)) return out(z); } }
  }
  return null;
}
/* Toutes les pièces : celles de la meilleure lecture, complétées par celles que seule une autre a vues */
/* Doublage isolant dessiné le long des murs : contour (cm) ramené à sa face intérieure */
function lining(R, P) {
  const pale = R.pale1 ??= R.pale(), n = P.length, sign = P.reduce((s, p, i) => { const q = P[(i + 1) % n]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) > 0 ? 1 : -1, move = P.map((p, i) => {
    const q = P[(i + 1) % n], k = Math.abs(p[0] - q[0]) < 1 ? 0 : Math.abs(p[1] - q[1]) < 1 ? 1 : -1; if (k < 0) return [k, 0]; const dir = (k ? Math.sign(q[0] - p[0]) : -Math.sign(q[1] - p[1])) * sign, a = Math.min(p[1 - k], q[1 - k]), b = Math.max(p[1 - k], q[1 - k]), cut = Math.min(25, (b - a) * .2); if (b - a < 60) return [k, 0, dir, true];
    const cov = d => { let on = 0, all = 0; for (let t = a + cut; t < b - cut; t += R.cm) { const u = p[k] + dir * d, x = Math.round((k ? t : u) / R.cm) + R.pad, y = Math.round((k ? u : t) / R.cm) + R.pad; all++; if (pale[y * R.w + x]) on++; } return all ? on / all : 0; };
    let best = 0; for (let d = 5; d <= 24; d += R.cm) { if (cov(d) > .45) best = d; else if (d - (best || 5) > 3) break; } best = Math.max(0, best - R.cm); if (best < 4) return [k, 0, dir]; let hatch = 0, m = 0; for (let d = 2; d < best; d += R.cm) { hatch += cov(d); m++; } return [k, m && hatch / m > .3 ? best : 0, dir];
  });
  if (!move.some(m => m[1])) return P; const mean = Math.max(...move.map(m => m[1])); for (const m of move) if (m[3]) m[1] = mean;      // petits retours : comme les grands murs
  return P.map((p, i) => { const o = p.slice(); for (const [k, d, dir] of [move[(i + n - 1) % n], move[i]]) if (k >= 0 && d) o[k] = p[k] + dir * d; return o; });
}
function rooms(R) {
  const seen = new Uint8Array(R.w * R.h), out = [];
  R.L.forEach((l, k) => l.rooms.forEach(({z, a}) => {
    if (k && a < 3) return; let n = 0, all = 0; const each = f => { for (let y = 0; y < z.h; y++) for (let x = 0; x < z.w; x++) if (z.m[y * z.w + x]) f((y + z.y) * R.w + x + z.x); };
    if (k) { each(i => { all++; n += seen[i]; }); if (n > .04 * all) return; } each(i => { seen[i] = 1; }); const P = shift(outline(z, R.cm), R.pad * R.cm); if (P) out.push(P);
  }));
  return out;
}

/* ---------- contour ---------- */
/* Bord extérieur d'une région, suivi entre les pixels, dans le sens horaire */
function border(m, w, h) {
  let s = m.indexOf(1); if (s < 0) return []; const at = (x, y) => x >= 0 && y >= 0 && x < w && y < h && m[y * w + x], D = [[1, 0], [0, 1], [-1, 0], [0, -1]], F = [[[0, 0], [0, -1]], [[-1, 0], [0, 0]], [[-1, -1], [-1, 0]], [[0, -1], [-1, -1]]];   // devant à droite, devant à gauche
  const X = s % w, Y = (s - X) / w, P = []; let x = X, y = Y, d = 0, n = 0;
  do { x += D[d][0]; y += D[d][1]; const [r, l] = F[d], R = at(x + r[0], y + r[1]), G = at(x + l[0], y + l[1]), e = !R ? 1 : G ? 3 : 0; if (e) { P.push([x, y]); d = (d + e) % 4; } } while ((x !== X || y !== Y) && ++n < 4e6);
  return P;
}
/* Simplification de Douglas-Peucker sur un contour fermé */
function simplify(P, eps) {
  if (P.length < 4) return P; const far = (a, b) => { let k = -1, d = eps; const A = P[a % P.length], B = P[b % P.length], ux = B[0] - A[0], uy = B[1] - A[1], n = Math.hypot(ux, uy) || 1; for (let i = a + 1; i < b; i++) { const p = P[i % P.length], x = p[0] - A[0], y = p[1] - A[1], v = ux || uy ? Math.abs(x * uy - y * ux) / n : Math.hypot(x, y); if (v > d) { d = v; k = i; } } return k; };
  let j = 0, best = -1; P.forEach((p, i) => { const d = Math.hypot(p[0] - P[0][0], p[1] - P[0][1]); if (d > best) { best = d; j = i; } });
  const go = (a, b) => { const k = far(a, b); return k < 0 ? [a] : [...go(a, k), ...go(k, b)]; }; return [...go(0, j), ...go(j, P.length)].map(i => P[i % P.length]);
}
/* Contour → angles en cm : les murs presque droits le deviennent, les décrochements de moins de 9 cm disparaissent */
function outline(z, cm) {
  let P = simplify(border(z.m, z.w, z.h), 6 / cm).map(p => [(p[0] + z.x) * cm, (p[1] + z.y) * cm]); if (P.length < 3) return null;
  const sides = () => P.map((a, i) => { const b = P[(i + 1) % P.length], x = b[0] - a[0], y = b[1] - a[1], l = Math.hypot(x, y), t = Math.min(.21, .05 + 6 / l); return {a, b, l, k: Math.abs(y) <= l * t ? 'h' : Math.abs(x) <= l * t ? 'v' : 'd'}; });
  let S = sides().map(s => ({...s, c: s.k === 'h' ? (s.a[1] + s.b[1]) / 2 : s.k === 'v' ? (s.a[0] + s.b[0]) / 2 : 0}));
  const len = (a, b, k) => Math.abs(k === 'h' ? b[0] - a[0] : b[1] - a[1]);
  for (let on = true; on && S.length > 3;) {
    on = false;
    for (let i = 0; i < S.length; i++) {
      const a = S[i], j = (i + 1) % S.length, b = S[j], c = S[(i + 2) % S.length], u = S.length;
      if (a.k !== 'd' && a.k === b.k && Math.abs(a.c - b.c) < 9) { S[i] = {...a, b: b.b, c: (a.c * a.l + b.c * b.l) / (a.l + b.l || 1), l: len(a.a, b.b, a.k)}; S.splice(j, 1); on = true; break; }
      if (u > 4 && a.k !== 'd' && a.k === c.k && b.l < 14 && Math.abs(a.c - c.c) < 9) { S[i] = {...a, b: c.b, c: (a.c * a.l + c.c * c.l) / (a.l + c.l || 1), l: len(a.a, c.b, a.k)}; S = S.filter(s => s !== b && s !== c); on = true; break; }
      const d = S[(i + 3) % u], turn = (p, q) => (p.b[0] - p.a[0]) * (q.b[1] - q.a[1]) - (p.b[1] - p.a[1]) * (q.b[0] - q.a[0]);       // battant de porte dans un angle : entaille étroite, effacée
      if (u > 5 && a.k !== 'd' && b.k !== 'd' && a.k === c.k && b.k === d.k && turn(a, b) > 0 && turn(b, c) < 0 && turn(c, d) > 0 && Math.min(b.l, c.l) <= 25 && Math.max(b.l, c.l) <= 110 && a.l > b.l && d.l > 30) { const q = a.k === 'h' ? [d.c, a.c] : [a.c, d.c]; S[i] = {...a, b: q, l: len(a.a, q, a.k)}; S[(i + 3) % u] = {...d, a: q, l: len(q, d.b, d.k)}; S = S.filter(s => s !== b && s !== c); on = true; break; }
      const e = S[(i + 4) % u];                                  // embrasure de fenêtre ou de porte : le mur reste droit
      if (u > 6 && a.k !== 'd' && b.k !== 'd' && a.k === c.k && b.k === d.k && e.k === a.k && turn(a, b) < 0 && turn(b, c) > 0 && turn(c, d) > 0 && turn(d, e) < 0 && Math.max(b.l, d.l) <= 40 && c.l <= 280 && Math.abs(a.c - e.c) < 9) { S[i] = {...a, b: e.b, c: (a.c * a.l + e.c * e.l) / (a.l + e.l || 1), l: len(a.a, e.b, a.k)}; S = S.filter(s => s !== b && s !== c && s !== d && s !== e); on = true; break; }
    }
  }
  const out = []; S.forEach((a, i) => {
    const b = S[(i + 1) % S.length], p = a.b; if (a.k === 'd' && b.k === 'd') return out.push(p);
    if (a.k !== 'd' && a.k === b.k) return out.push(a.k === 'h' ? [p[0], a.c] : [a.c, p[1]], a.k === 'h' ? [p[0], b.c] : [b.c, p[1]]);
    if (a.k !== 'd' && b.k !== 'd') return out.push(a.k === 'h' ? [b.c, a.c] : [a.c, b.c]);
    const d = a.k === 'd' ? a : b, s = d === a ? b : a, x = d.b[0] - d.a[0], y = d.b[1] - d.a[1]; if (s.k === 'h' ? Math.abs(y) < 1 : Math.abs(x) < 1) return out.push(p);
    out.push(s.k === 'h' ? [d.a[0] + x * (s.c - d.a[1]) / y, s.c] : [s.c, d.a[1] + y * (s.c - d.a[0]) / x]);
  });
  P = out.map(p => p.map(v => Math.round(v * 2) / 2)); P = P.filter((p, i) => { const q = P[(i + 1) % P.length]; return p[0] !== q[0] || p[1] !== q[1]; });
  P = P.filter((p, i) => { const a = P[(i + P.length - 1) % P.length], b = P[(i + 1) % P.length]; return (p[0] - a[0]) * (b[1] - p[1]) !== (p[1] - a[1]) * (b[0] - p[0]); });
  return P.length > 2 ? P : null;
}
const api = {homography, quadOk, ratio, warpSize, warp, ink, read, rooms, lining, roomAt, dilate, regions, border, simplify, outline};
if (typeof module !== 'undefined') module.exports = api; else root.TRACE = api;
})(this);
