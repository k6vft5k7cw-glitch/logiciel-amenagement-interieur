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
/* Plan meublé en couleur : lits, canapés, tables et tapis sont de grands aplats teintés, plus larges qu'un mur. Image grise sans eux, ou null s'il n'y en a pas. */
function clear(px, w, h, cm) {
  const n = w * h, g = new Uint8Array(n), soft = new Uint8Array(n), solid = new Uint8Array(n), r = v => Math.max(1, Math.round(v / cm)), hist = new Uint32Array(256);
  for (let i = 0; i < n; i++) hist[g[i] = (px[i * 4] * 299 + px[i * 4 + 1] * 587 + px[i * 4 + 2] * 114) / 1000]++;
  let paper = 255; for (let v = 254; v > 150; v--) if (hist[v] > hist[paper]) paper = v;
  for (let i = 0; i < n; i++) {
    const a = px[i * 4], b = px[i * 4 + 1], c = px[i * 4 + 2], tint = Math.max(a, b, c) - Math.min(a, b, c) > 34, v = g[i]; if (v >= paper - 14) continue; if (v <= 88 && !tint) { solid[i] = 1; continue; }
    /* un gris n'est un aplat que s'il est uni : les bords flous des traits et des hachures n'en sont pas */
    soft[i] = tint || [1, -1, w, -w].every(d => Math.abs((g[i + d] ?? v) - v) < 44) ? 1 : 0;
  }
  /* aplat : ce qui dépasse la largeur d'un mur, petits traits du dessin du meuble compris */
  const wide = (m, join, size, more) => { const f = join ? fill(m, w, h, join, join) : m, c = erode(f, w, h, size, size), o = dilate(c, w, h, size + more, size + more); for (let i = 0; i < n; i++) o[i] &= f[i]; return o; };
  const zone = or(wide(soft, r(4), r(19), r(8)), wide(solid, 0, r(27), 0)), edge = dilate(zone, w, h, r(4), r(4)), out = g.slice(); let gone = 0;
  for (let i = 0; i < n; i++) { if (zone[i]) gone++; if (zone[i] || edge[i] && g[i] > 88) out[i] = paper; }
  /* restes de contours de meubles : les petits traits qui ne touchent rien d'autre */
  const {id, L} = regions(out.map(v => v < paper - 40 ? 1 : 0), w, h), hold = new Uint32Array(L.length), room = dilate(edge, w, h, r(4), r(4)); for (let i = 0; i < n; i++) if (id[i] && room[i]) hold[id[i]]++;
  for (let i = 0; i < n; i++) if (id[i] && hold[id[i]] > .9 * L[id[i]].n) { out[i] = paper; for (const d of [1, -1, w, -w]) if (out[i + d] !== undefined && !id[i + d]) out[i + d] = paper; }
  out.part = gone / n; return out.part > .01 ? out : null;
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
function read(src, w0, h0, cm, exact) {
  const pad = Math.round(130 / cm), w = w0 + 2 * pad, h = h0 + 2 * pad, black = ink(src, w0, h0), dark = new Uint8Array(w * h); for (let y = 0; y < h0; y++) dark.set(black.subarray(y * w0, (y + 1) * w0), (y + pad) * w + pad);   // du vide autour : le dehors
  /* dessin exact (PDF) : tout trait est un mur ou une porte ; les portes sont retirées d'emblée */
  let L, first; const look = black => { L = walls(black, w, h, cm).map((m, i) => { const rooms = scan(m, w, h, cm).filter(({z}) => z.x > pad - 6 && z.y > pad - 6 && z.x + z.w < w - pad + 6 && z.y + z.h < h - pad + 6); return {m, i, rooms, a: rooms.reduce((s, r) => s + r.a, 0)}; }); const top = Math.max(...L.map(l => l.a)), [A, B] = L; first = L.find(l => l.a >= .6 * top); if (first === A && B.rooms.length > A.rooms.length && B.a >= .9 * A.a) first = B; };
  const doors = swings(dark, w, h, cm); look(exact ? shut(dark, w, h, cm, doors, true) : dark);
  /* sans les battants de porte ; sur des murs épais, seulement si les pièces y gagnent des contours plus simples */
  const thin = first.i > 2, q = !exact && doors.length && shut(dark, w, h, cm, doors, thin); if (q) { const was = [L, first], tidy = l => l.rooms.reduce((s, r) => s + (outline(r.z, cm)?.length || 99), 0); look(q); if (!thin && !(first.rooms.length >= was[1].rooms.length && first.a >= was[1].a && tidy(first) < tidy(was[1]))) [L, first] = was; }
  return {w, h, cm, pad, dark, doors, exact, pale: () => { const m = ink(src, w0, h0, 238), o = new Uint8Array(w * h); for (let y = 0; y < h0; y++) o.set(m.subarray(y * w0, (y + 1) * w0), (y + pad) * w + pad); return o; }, L: [first, ...L.filter(l => l !== first)]};
}
const shift = (P, d) => P && P.map(p => p.map(v => Math.round(v - d)));
/* Pièce qui contient le point (en pixels), ou null */
function roomAt(R, x, y) {
  const {w, h, cm, pad} = R, X = Math.floor(x) + pad, Y = Math.floor(y) + pad, out = z => shift(outline(z, cm, R.exact), pad * cm); if (!(X >= pad && Y >= pad && X < w - pad && Y < h - pad)) return null;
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
    if (k) { each(i => { all++; n += seen[i]; }); if (n > .04 * all) return; } each(i => { seen[i] = 1; }); const P = shift(outline(z, R.cm, R.exact), R.pad * R.cm); if (P) out.push(P);
  }));
  return out;
}

/* ---------- portes et fenêtres ---------- */
/* Battant de porte partant de la charnière H (pixels), fermé dans le sens u, ouvert vers v, largeur L (cm) : {s: netteté 0-1, th: angle, r: rayon}. L'arc et le vantail doivent être des traits, pas une zone noircie. */
function leaf(masks, w, h, cm, H, u, v, L, min = .4) {
  const near = [0, -1, 1, -2, 2], far = 7 / cm; let best = {s: 0};
  const hit = (m, x, y) => { x = Math.round(x); y = Math.round(y); return x >= 0 && y >= 0 && x < w && y < h ? m[y * w + x] : 0; };
  /* part encrée d'un trait de n points ; at(i) donne le point et sa normale ; abandon dès que le compte n'y est plus */
  const P = [0, 0, 0, 0], line = (n, at, need) => { let top = 0; for (const m of masks) { let on = 0, i = 0; for (; i < n; i++) { at(i); const [x, y, a, b] = P; for (const j of near) if (hit(m, x + a * j, y + b * j)) { on++; break; } if (hit(m, x + a * far, y + b * far) && hit(m, x - a * far, y - b * far)) on--; if (on + n - i - 1 < need * n) break; } if (i === n && n) top = Math.max(top, on / n); } return top; };
  for (const r of [L, L * .95, L * .9, L * 1.05]) for (const th of [90, 75, 60, 45, 32]) {
    const T = th * Math.PI / 180, R = r / cm, k = (th - 90) * .001, c = Math.cos(T), s = Math.sin(T), step = 2.2 / r, dx = u[0] * c + v[0] * s, dy = u[1] * c + v[1] * s;
    const arc = line(Math.ceil((T - .14) / step), i => { const g = .1 + i * step, a = Math.cos(g), b = Math.sin(g); P[2] = u[0] * a + v[0] * b; P[3] = u[1] * a + v[1] * b; P[0] = H[0] + P[2] * R; P[1] = H[1] + P[3] * R; }, Math.max(best.s, min)); if (!arc || arc + k <= best.s) continue;
    const bar = line(Math.ceil(.85 / step), i => { const q = (.12 + i * step) * R; P[0] = H[0] + dx * q; P[1] = H[1] + dy * q; P[2] = v[0] * c - u[0] * s; P[3] = v[1] * c - u[1] * s; }, Math.max(best.s, min)), z = Math.min(arc, bar) + k; if (z > best.s) best = {s: z, th, r};
  }
  return best;
}
/* Portes et fenêtres battantes, d'un ou deux vantaux, repérées à leur quart de cercle : [{v, a, f, b, s, L}], sur la ligne a (rangée, ou colonne si v), de f à b, L : vantaux */
function swings(ink, w, h, cm) {
  const px = v => Math.max(1, Math.round(v / cm)), long = px(12), found = [];
  for (const v of [0, 1]) {
    const [N, S, dn, dl] = v ? [w, h, 1, w] : [h, w, w, 1], u = v ? [0, 1] : [1, 0], q = v ? [1, 0] : [0, 1], thick = (i, a) => { let k = 0; for (const s of [-1, 1]) for (let j = 1; a + s * j >= 0 && a + s * j < N && ink[i + s * j * dn] && j < long; j++) k++; return k + 1; };
    for (let a = 0; a < N; a++) for (let b = 1, last = -1; b < S; b++) {
      const i = a * dn + b * dl; if (!ink[i]) continue; const f = last, g = b - last - 1; last = b; if (f < 0 || g * cm < 52 || g * cm > 250) continue;
      /* de part et d'autre : un trait dans l'alignement, ou un mur en travers */
      const side = (k, s) => { let j = 0; while (j < long && k + s * j >= 0 && k + s * j < S && ink[a * dn + (k + s * j) * dl]) j++; return j >= long || thick(a * dn + k * dl, a) >= Math.min(long, 5); }; if (!side(f, -1) || !side(b, 1)) continue;
      let top = {s: 0}; const swing = (H, dir, sg, l) => { let o = {s: 0}; for (const t of [0, .045, -.045]) { const U = u.map(x => x * dir), V = q.map(x => x * sg), z = leaf([ink], w, h, cm, v ? [a, H] : [H, a], U.map((x, i) => x + V[i] * t), V.map((x, i) => x - U[i] * t), l, .78); if (z.s > o.s) o = {...z, t}; if (!z.s || z.s > .9) break; } return {...o, H, dir, sg}; }; /* t : mur un peu en biais, le battant l'est aussi */ for (const sg of [-1, 1]) {
        if (g * cm <= 125) for (const [H, dir] of [[f, 1], [b, -1]]) { const o = swing(H, dir, sg, (g + 1) * cm); if (o.s > top.s) top = {s: o.s, L: [o]}; }
        if (g * cm > 75) { const L = [swing(f, 1, sg, (g + 1) * cm / 2), swing(b, -1, sg, (g + 1) * cm / 2)], z = Math.min(L[0].s, L[1].s); if (z > top.s) top = {s: z, L}; }
      }
      if (top.s < .8) continue; const o = {v, a, f, b, ...top}, twin = found.findIndex(d => d.v === v && Math.abs(d.a - a) < px(14) && Math.abs(d.f + d.b - f - b) < px(50)); if (twin < 0) found.push(o); else if (o.s > found[twin].s) found[twin] = o;
    }
  }
  /* un quart de cercle a deux côtés droits : le bon est celui qui bute sur un mur, l'autre est le vantail ouvert */
  const pin = (d, o = d.L[0]) => d.v ? [o.a ?? d.a, o.H] : [o.H, o.a ?? d.a], stop = d => { const o = d.L[0], e = o.dir > 0 ? d.b : d.f; let n = 0, all = 0; for (let j = 0; j <= px(9); j++) for (let k = -px(5); k <= px(5); k++) { const p = e + o.dir * j, q = d.a + k, [x, y] = d.v ? [q, p] : [p, q]; all++; if (x >= 0 && y >= 0 && x < w && y < h && ink[y * w + x]) n++; } return n / all; };
  const swap = d => { const o = d.L[0], l = d.b - d.f, H = d.a; return {v: 1 - d.v, a: o.H, f: o.sg > 0 ? H : H - l, b: o.sg > 0 ? H + l : H, s: d.s, L: [{...o, H, dir: o.sg, sg: o.dir, t: -(o.t || 0)}]}; }, same = (d, e, o) => { const [p, q] = [pin(d), pin(e, o)]; return e.v !== d.v && Math.hypot(p[0] - q[0], p[1] - q[1]) * cm < 22 && d.L[0].dir === o.sg && d.L[0].sg === o.dir; };
  const two = found.filter(d => d.L.length > 1), one = [], near = (d, e) => e.v === d.v && Math.hypot(pin(d)[0] - pin(e)[0], pin(d)[1] - pin(e)[1]) * cm < 16 && e.L[0].dir === d.L[0].dir && e.L[0].sg === d.L[0].sg, leafs = d => two.some(e => e.L.some(o => same(d, e, o)));
  for (let d of found) { if (d.L.length > 1 || leafs(d)) continue; const e = swap(d); if (stop(e) > stop(d) + .05) d = e; if (!one.some(e => near(d, e))) one.push(d); }
  /* deux vantaux face à face, lus séparément sur un mur un peu en biais : une seule ouverture */
  for (const d of one) { if (d.gone || d.L[0].dir < 0) continue; const e = one.find(e => e.v === d.v && !e.gone && e.L[0].dir < 0 && e.L[0].sg === d.L[0].sg && Math.abs(e.f - d.b) * cm < 20 && Math.abs(e.a - d.a) * cm < 16 && Math.abs((e.b - e.f) / (d.b - d.f) - 1) < .25); if (!e) continue; d.gone = e.gone = 1; two.push({...d, b: e.b, a: Math.round((d.a + e.a) / 2), s: Math.min(d.s, e.s), L: [{...d.L[0], a: d.a}, {...e.L[0], a: e.a}]}); }
  return [...two, ...one.filter(d => !d.gone && !leafs(d))];
}
/* Les battants brouillent la forme des pièces : ils sont effacés et, sur un plan au trait, leur passage est refermé (close) s'il ne l'est pas déjà */
function shut(ink, w, h, cm, D, close) {
  const out = ink.slice(), at = (d, p, q) => d.v ? p * w + q : q * w + p, edge = d => d.v ? w : h;
  for (const d of D) for (const o of d.L) {
    const R = o.r / cm, T = o.th * Math.PI / 180 + (o.t || 0), base = o.a ?? d.a, dot = (c, e) => { const p = Math.round(o.H + o.dir * c), q = Math.round(base + o.sg * e); return p >= 0 && q >= 0 && p < (d.v ? h : w) && q < (d.v ? w : h) ? at(d, p, q) : -1; };
    /* le trait est suivi à quelques points près ; un trait épais est un mur, il reste */
    const put = (c, e, nx, ny, far) => { for (let j = -far; j <= far; j++) { let k = dot(c + nx * j, e + ny * j); if (k < 0 || !ink[k]) continue; let i = j; while (i < j + 7) { const z = dot(c + nx * (i + 1), e + ny * (i + 1)); if (z < 0 || !ink[z]) break; i++; } if (i - j < 6) for (let z = j - 1; z <= i + 1; z++) { const q = dot(c + nx * z, e + ny * z); if (q >= 0) out[q] = 0; } j = i; } };
    for (let t = 5 / R; t < T; t += .4 / R) put(R * Math.cos(t), R * Math.sin(t), Math.cos(t), Math.sin(t), 3); 
    /* le vantail : la droite la plus encrée au voisinage de sa position théorique */
    const nx = -Math.sin(T), ny = Math.cos(T), run = (f, end = R + 4) => { for (let r = 4; r < end; r += .7) f(r, r / R); }; let bar = [0, 0], most = 0; for (let p = -6; p <= 6; p++) for (let q = -7; q <= 7; q++) { let n = 0; run((r, z) => { const g = p + (q - p) * z; for (const e of [0, 1, -1]) { const k = dot(r * Math.cos(T) + nx * (g + e), r * Math.sin(T) + ny * (g + e)); if (k >= 0 && ink[k]) { n += e ? .9 : 1; break; } } }, R - 2); n -= Math.abs(p) * 3 + Math.abs(q); if (n > most) { most = n; bar = [p, q]; } }
    run((r, z) => { const g = bar[0] + (bar[1] - bar[0]) * z; put(r * Math.cos(T) + nx * g, r * Math.sin(T) + ny * g, nx, ny, 2); });
  }
  if (close) for (const d of D) {
    let ok = false; for (let q = d.a - Math.round(12 / cm); q <= d.a + 12 / cm && !ok; q++) { if (q < 1 || q >= edge(d) - 1) continue; let n = 0; for (let p = d.f; p <= d.b; p++) if (ink[at(d, p, q)] || ink[at(d, p, q - 1)] || ink[at(d, p, q + 1)]) n++; ok = n >= .92 * (d.b - d.f + 1); }
    if (!ok) for (let p = d.f; p <= d.b; p++) for (const k of [0, 1]) out[at(d, p, Math.min(edge(d) - 1, d.a + k))] = 1;
  }
  return out;
}
/* Pièces (contours en cm de l'image, sens horaire) → ouvertures {room, edge, t, w, k, flip, out}, k : door, entry, window, bay, gap.
   Le long de chaque mur, on repère les lignes qui le dessinent : là où elles s'interrompent il y a un vide, là où un trait fin court au milieu il y a un vitrage. */
function openings(R, rooms) {
  const {cm, pad, w, h, dark} = R, pale = R.pale1 ??= R.pale(), out = [], ext = [], bit = (m, x, y) => { const i = Math.round(x / cm) + pad, j = Math.round(y / cm) + pad; return i >= 0 && j >= 0 && i < w && j < h ? m[j * w + i] : 0; };
  const sides = rooms.map(P => P.map((a, i) => { const b = P[(i + 1) % P.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-6, u = [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; return {a, l, u, n: [u[1], -u[0]]}; }));   // n : vers l'extérieur de la pièce
  /* distance à la pièce d'en face, au milieu d'un vide ; Infinity si le mur donne dehors */
  const facing = (r, e, t) => { let best = Infinity; const x = e.a[0] + e.u[0] * t, y = e.a[1] + e.u[1] * t; sides.forEach((S, k) => { if (k !== r) for (const f of S) { if (f.u[0] * e.u[0] + f.u[1] * e.u[1] > -.98) continue; const d = (f.a[0] - x) * e.n[0] + (f.a[1] - y) * e.n[1], q = (x - f.a[0]) * f.u[0] + (y - f.a[1]) * f.u[1]; if (d > 2 && d < best && q > 0 && q < f.l) best = d; } }); return best; };
  sides.forEach((S, room) => S.forEach((e, edge) => {
    if (e.l < 55) return; const N = Math.floor(e.l / cm), at = (m, t, d) => bit(m, e.a[0] + e.u[0] * t + e.n[0] * d, e.a[1] + e.u[1] * t + e.n[1] * d), col = i => (i + .5) * cm;
    /* fond du mur : pièce d'en face, sinon épaisseur lue */
    const deep = []; for (let i = 0; i < N; i += 3) { const f = facing(room, e, col(i)); if (f <= 60) { deep.push(f); continue; } let d = -8, end = 0; for (; d < 60; d += cm) { if (at(R.L[0].m, col(i), d)) end = d; else if (end ? d - end > 4 : d > 30) break; } if (end) { deep.push(end + cm); if (f > 200) ext.push(end + cm); } }
    if (!deep.length) return; deep.sort((a, b) => a - b); const D = Math.min(60, deep[Math.floor(deep.length * .6)]), d0 = -8, K = Math.ceil((D + 5 - d0) / cm), dep = k => d0 + k * cm;
    const G = Array.from({length: K}, (_, k) => { const r = new Uint8Array(N); for (let i = 0; i < N; i++) r[i] = at(dark, col(i), dep(k)); return r; }), cov = G.map(r => r.reduce((s, v) => s + v, 0) / N), top = Math.max(...cov); if (top < .25) return;
    const rows = cov.map((c, k) => k).filter(k => cov[k] >= top * .62), gap = new Uint8Array(N); for (let i = 0; i < N; i++) { let n = 0; for (const k of rows) n += G[k][i]; gap[i] = n <= rows.length * .4 ? 1 : 0; }
    const spans = (m, hole) => { const L = []; for (let i = 0; i < N;) { if (!m[i]) { i++; continue; } let j = i; while (j < N && m[j]) j++; const p = L.at(-1); if (p && (i - p[1]) * cm < hole) p[1] = j; else L.push([i, j]); i = j; } return L; };
    const found = spans(gap, 3.5).map(([a, b]) => ({a: a * cm, b: b * cm, open: 1})).filter(g => g.b - g.a >= 45 && g.b - g.a <= 420);
    /* vitrage d'un mur creux : trait continu, blanc de part et d'autre, à l'intérieur du mur */
    const lo = Math.min(...rows), hi = Math.max(...rows), s = Math.max(2, Math.round(2.5 / cm)), post = i => { for (let j = i - 3; j <= i + 3; j++) { if (j < 0 || j >= N) continue; let n = 0; for (let q = lo; q <= hi; q++) n += G[q][j]; if (n >= .7 * (hi - lo + 1)) return true; } return false; }; if ((hi - lo) * cm > 7) for (let k = lo + s + 1; k < hi - s; k++) { const m = new Uint8Array(N); for (let i = 0; i < N; i++) m[i] = G[k][i] && !G[k - s][i] && !G[k + s][i] ? 1 : 0; for (const [a, b] of spans(m, 6)) { const A = a * cm, B = b * cm; let n = 0; for (let i = a; i < b; i++) n += m[i]; if (B - A < 38 || B - A > 420 || n < .85 * (b - a) || B - A > .97 * e.l) continue; if (!post(a) || !post(b - 1)) continue;      // un vitrage tient entre deux montants
        const o = found.find(o => Math.min(o.b, B) - Math.max(o.a, A) > .4 * Math.min(o.b - o.a, B - A)); if (!o) found.push({a: A, b: B}); else if (!o.open) { o.a = Math.min(o.a, A); o.b = Math.max(o.b, B); } } }
    /* mur hachuré : une fenêtre est un tronçon resté blanc */
    if (hi - lo > 2) { const deepRows = []; for (let k = lo + 2; k <= hi - 2; k++) deepRows.push(k); if (!deepRows.length) deepRows.push((lo + hi) >> 1); const full = deepRows.reduce((s, k) => s + cov[k], 0) / deepRows.length; if (full > .1 && full < .7) { const m = new Uint8Array(N); for (let i = 0; i < N; i++) m[i] = deepRows.every(k => !G[k][i]) ? 1 : 0; for (const [a, b] of spans(m, 0)) { const A = a * cm, B = b * cm; if (B - A >= 45 && B - A <= 320 && A > 6 && B < e.l - 6 && post(a) && post(b - 1) && !found.some(o => Math.min(o.b, B) > Math.max(o.a, A))) found.push({a: A, b: B, glass: 1}); } } }
    /* mur au trait simple : la fenêtre est un rectangle fermé qui dépasse vers le dehors */
    if ((hi - lo) * cm < 7 && facing(room, e, e.l / 2) > 200) { const K2 = Math.ceil(32 / cm), row = Array.from({length: K2 + s}, (_, k) => Uint8Array.from({length: N}, (_, i) => at(dark, col(i), (k + 1) * cm + dep(hi)))); for (let k = K2 - 1; k * cm > 5; k--) { for (const [a, b] of spans(row[k], 3)) { const A = a * cm, B = b * cm; if (B - A < 40 || B - A > 320 || B - A > .97 * e.l || found.some(o => Math.min(o.b, B) > Math.max(o.a, A))) continue; const cap = i => { let n = 0; for (let j = 1; j < k; j++) if ([-2, -1, 0, 1, 2].some(d => row[j][i + d])) n++; return n > .8 * (k - 1); }; if (cap(a + 1) && cap(b - 2)) { found.push({a: A, b: B, glass: 1}); } } } }
    for (const o of found) {
      const W = o.b - o.a, mid = (o.a + o.b) / 2, f = facing(room, e, mid), outside = f > 200, back = f <= 60 ? f : D;
      const swing = (a, b, face, sg) => face.reduce((best, d) => { const q = leaf([dark, pale], w, h, cm, [(e.a[0] + e.u[0] * a + e.n[0] * d) / cm + pad, (e.a[1] + e.u[1] * a + e.n[1] * d) / cm + pad], e.u.map(v => v * Math.sign(b - a)), e.n.map(v => v * sg), Math.abs(b - a)); return q.s > best.s ? q : best; }, {s: 0});
      let door = {s: 0}; for (const sg of [-1, 1]) for (const [a, b, flip] of [[o.a, o.b, 0], [o.b, o.a, 1]]) { const q = swing(a, b, sg < 0 ? [0, 3, -3, back / 2, Math.max(0, back - 6)] : [back, back - 3, back + 3, back / 2, 6], sg); if (q.s > door.s) door = {...q, flip, out: sg > 0 ? 1 : 0}; }
      let glass = o.glass || 0; for (let k = 0; k < K; k++) { let n = 0; for (let i = Math.ceil(o.a / cm) + 2; i < o.b / cm - 2; i++) n += at(pale, col(i), dep(k)); glass = Math.max(glass, n / (W / cm - 4)); }
      const swings = door.s > .62 && W >= 55 && W <= 135; let k;
      /* dessin exact : une ouverture sans battant tient entre deux montants, loin des angles */
      const seen = R.exact && R.doors.some(d => d.L.some(l => { const q = d.v ? [l.a ?? d.a, l.H] : [l.H, l.a ?? d.a]; return [o.a, o.b].some(t => Math.hypot(e.a[0] + e.u[0] * t - (q[0] - pad) * cm, e.a[1] + e.u[1] * t - (q[1] - pad) * cm) < 25); }));
      if (R.exact && outside && (!swings || seen) && (W < 55 && R.doors.length > 3 || o.a < 6 || o.b > e.l - 6 || !post(Math.round(o.a / cm)) || !post(Math.round(o.b / cm) - 1))) continue;
      /* un mur plein juste derrière : ce n'est pas une ouverture sur le dehors */
      if (outside) { let n = 0, all = 0; for (let i = Math.ceil(o.a / cm); i < o.b / cm; i++, all++) { let run = 0; for (let d = back + 6; d < back + 50 && run * cm < 9; d += cm) run = at(dark, col(i), d) ? run + 1 : 0; if (run * cm >= 9) n++; } if (n > .5 * all) continue; }
      if (outside) k = (swings || door.s > .42) && W >= 72 && W <= 135 && o.open ? 'entry' : W >= 180 ? 'bay' : glass > .6 || swings ? 'window' : W >= 72 && W <= 110 ? 'entry' : W <= 300 && o.open && glass > .3 ? 'window' : null; else k = !o.open ? null : swings ? 'door' : W >= 60 && W <= 300 ? 'gap' : null;
      if (k) out.push({room, edge, t: o.a, w: W, k, flip: swings || k === 'entry' ? door.flip || 0 : 0, out: swings || k === 'entry' ? door.out || 0 : 0, s: +door.s.toFixed(2), glass: +glass.toFixed(2)});
    }
  }));
  /* battants reconnus à leur arc : plus sûrs que la lecture du mur, qu'ils remplacent au même endroit */
  for (const d of R.doors) {
    const W = (d.b - d.f + 1) * cm, m = (d.f + d.b) / 2, c = (d.v ? [d.a, m] : [m, d.a]).map(p => (p - pad) * cm), hinge = d.L.length > 1 ? c : (d.v ? [d.a, d.L[0].H] : [d.L[0].H, d.a]).map(p => (p - pad) * cm), side = d.v ? [d.L[0].sg, 0] : [0, d.L[0].sg]; let mine = [];
    sides.forEach((S, room) => S.forEach((e, edge) => { if (Math.abs(e.u[d.v ? 1 : 0]) < .985 || e.l < W * .8) return; const x = c[0] - e.a[0], y = c[1] - e.a[1], q = x * e.n[0] + y * e.n[1], t = x * e.u[0] + y * e.u[1]; if (t < W * .35 || t > e.l - W * .35) return; const f = facing(room, e, t); if (q < -14 || q > (f <= 60 ? f + 14 : 45)) return; mine.push({room, edge, q: Math.abs(q), t: Math.max(0, Math.min(e.l - W, t - W / 2)), f, e}); }));
    if (!mine.length) continue; const inner = mine.some(o => o.f <= 60); if (!inner) mine = [mine.sort((a, b) => a.q - b.q)[0]];
    for (const {room, edge, t, f, e} of mine) {
      for (let i = out.length - 1; i >= 0; i--) { const o = out[i]; if (o.room === room && o.edge === edge && Math.min(o.t + o.w, t + W) - Math.max(o.t, t) > .3 * Math.min(o.w, W)) out.splice(i, 1); }
      const outside = f > 200, two = d.L.length > 1, k = outside ? two || W < 72 ? 'window' : 'entry' : 'door', h = (hinge[0] - e.a[0]) * e.u[0] + (hinge[1] - e.a[1]) * e.u[1];
      out.push({room, edge, t, w: W, k, two: two ? 1 : 0, flip: !two && h > t + W / 2 ? 1 : 0, out: side[0] * e.n[0] + side[1] * e.n[1] > 0 ? 1 : 0, s: 1 + d.s, glass: 0});
    }
  }
  ext.sort((a, b) => a - b); out.ext = ext[ext.length >> 1] || 0; return out;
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
/* Long mur en biais : les petites cassures de moins de 8 cm sont tendues d'un angle à l'autre */
function taut(P) {
  for (let on = true; on && P.length > 4;) { on = false;
    for (let m = 3; m > 0 && !on; m--) for (let i = 0; i < P.length && !on; i++) {
      const n = P.length; if (n - m < 3) break; const a = P[i], b = P[(i + m + 1) % n], x = b[0] - a[0], y = b[1] - a[1], l = Math.hypot(x, y); if (l < 120 || Math.min(Math.abs(x), Math.abs(y)) < 4) continue; let ok = true, p = a;
      for (let k = 1; k <= m + 1 && ok; k++) { const q = P[(i + k) % n], u = q[0] - p[0], v = q[1] - p[1], d = Math.hypot(u, v); if (k <= m && Math.abs((q[0] - a[0]) * y - (q[1] - a[1]) * x) / l > 8) ok = false; if (u * x + v * y < -4 * l || d > 14 && Math.abs(u * y - v * x) > .1 * d * l) ok = false; p = q; }
      if (ok) { const drop = new Set(Array.from({length: m}, (_, k) => (i + 1 + k) % n)); P = P.filter((_, k) => !drop.has(k)); on = true; }
    } }
  return P;
}
/* Contour → angles en cm : les murs presque droits le deviennent (sauf dessin exact : un mur en biais l'est vraiment), les décrochements de moins de 9 cm disparaissent */
function outline(z, cm, exact) {
  let P = simplify(border(z.m, z.w, z.h), (exact ? 3.5 : 6) / cm).map(p => [(p[0] + z.x) * cm, (p[1] + z.y) * cm]); if (P.length < 3) return null; if (exact) P = taut(P);
  const sides = () => P.map((a, i) => { const b = P[(i + 1) % P.length], x = b[0] - a[0], y = b[1] - a[1], l = Math.hypot(x, y), t = exact ? 4 / l : Math.min(.21, .05 + 6 / l); return {a, b, l, k: Math.abs(y) <= l * t ? 'h' : Math.abs(x) <= l * t ? 'v' : 'd'}; });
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
const api = {homography, quadOk, ratio, warpSize, warp, ink, clear, read, rooms, openings, lining, roomAt, dilate, regions, border, simplify, outline};
if (typeof module !== 'undefined') module.exports = api; else root.TRACE = api;
})(this);
