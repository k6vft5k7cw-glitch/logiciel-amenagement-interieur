/* Géométrie, métrés, contrôles et chiffrage. Aucune dépendance au navigateur : testé par `npm test`. Unités : cm, degrés, euros. */
(function (root) {
const CAT = typeof module !== 'undefined' ? require('./catalog.js') : root.CAT;
const T = 12;                    // épaisseur de cloison
const BASE = 1.2;                // les prix produits sont stockés TTC à 20 %
const r2 = v => Math.round((v + Number.EPSILON) * 100) / 100;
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
function validRoom(pts) {
  const n = pts.length;
  if (n < 3 || signed(pts) < 5000) return false;
  for (let i = 0; i < n; i++) {
    if (Math.hypot(pts[i][0] - pts[(i + 1) % n][0], pts[i][1] - pts[(i + 1) % n][1]) < 10) return false;
    for (let j = i + 2; j < n; j++) if (!(i === 0 && j === n - 1) && segCross(pts[i], pts[(i + 1) % n], pts[j], pts[(j + 1) % n])) return false;
  }
  return true;
}
const centroid = pts => {
  const A = signed(pts) * 6; let x = 0, y = 0;
  pts.forEach(([a, b], i) => { const [c, d] = pts[(i + 1) % pts.length], k = a * d - c * b; x += (a + c) * k; y += (b + d) * k; });
  return A ? [x / A, y / A] : pts[0];
};
const roomAt = (st, x, y) => st.rooms.find(r => inside([x, y], r.pts));

/* ---------- ouvertures ---------- */
/* Ouvertures percées dans un mur, y compris celles posées depuis la pièce voisine (t = début, en cm depuis l'angle). */
function edgeOpenings(st, room, i) {
  const e = edge(room, i), out = [];
  for (const o of st.openings) {
    if (o.room === room.id) { if (o.edge === i) out.push({o, t: o.t, own: true}); continue; }
    const R = st.rooms.find(r => r.id === o.room); if (!R) continue;
    const f = edge(R, o.edge); if (f.u[0] * e.u[0] + f.u[1] * e.u[1] > -0.999) continue;
    const m = o.t + o.p.w / 2, x = f.a[0] + f.u[0] * m - e.a[0], y = f.a[1] + f.u[1] * m - e.a[1];
    const dist = -(x * e.n[0] + y * e.n[1]), t = x * e.u[0] + y * e.u[1];
    if (dist > -3 && dist < T + 6 && t > 0 && t < e.len) out.push({o, t: t - o.p.w / 2, own: false});
  }
  return out.sort((a, b) => a.t - b.t);
}
const isDoor = p => p.z === 0;
/* Zone à laisser libre devant une porte battante */
function doorZone(st, o) {
  const R = st.rooms.find(r => r.id === o.room); if (!R || o.p.k === 'window') return null;
  const e = edge(R, o.edge), dep = o.p.k === 'door' ? o.p.w : 60, s = o.p.k === 'door' && o.out ? -1 : 1, off = s < 0 ? T : 0;
  const P = (t, d) => [e.a[0] + e.u[0] * t + e.n[0] * s * (d + off), e.a[1] + e.u[1] * t + e.n[1] * s * (d + off)];
  return [P(o.t, 0), P(o.t + o.p.w, 0), P(o.t + o.p.w, dep), P(o.t, dep)];
}
function takeoff(st, room) {
  let holes = 0, doors = 0;
  room.pts.forEach((_, i) => edgeOpenings(st, room, i).forEach(({o}) => { holes += o.p.w * o.p.h; if (isDoor(o.p)) doors += o.p.w; }));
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
function clash(a, b) {
  if (SOFT.has(a.p.k) || SOFT.has(b.p.k)) return false;
  const tuck = (x, y) => (['chair', 'round', 'bench'].includes(x.p.k) || x.p.k === 'armchair' && x.p.c === 'Bureau') && ['table', 'roundtable', 'desk', 'island'].includes(y.p.k);
  if (tuck(a, b) || tuck(b, a)) return false;
  if (a.z + a.h <= b.z + 1 || b.z + b.h <= a.z + 1) return false;
  return overlap(poly(a, .75), poly(b, .75));
}
/* Un meuble tient dans la pièce si aucun de ses bords ne traverse un mur */
function fits(it, room) {
  const P = poly(it, .75);
  if (!P.every(p => inside(p, room.pts))) return false;
  return !P.some((p, i) => room.pts.some((q, j) => segCross(p, P[(i + 1) % 4], q, room.pts[(j + 1) % room.pts.length])));
}
function warnings(st) {
  const w = [];
  st.items.forEach((a, i) => {
    const R = roomAt(st, a.x, a.y);
    if (!R) w.push({ids: [a.id], t: `${a.p.n} : hors de toute pièce`});
    else {
      if (!SOFT.has(a.p.k) && !fits(a, R)) w.push({ids: [a.id], t: `${a.p.n} : traverse un mur (${R.name})`});
      if (a.z + a.h > R.h + 1) w.push({ids: [a.id], t: `${a.p.n} : plus haut que le plafond (${R.name})`});
    }
    for (let j = i + 1; j < st.items.length; j++) if (clash(a, st.items[j])) w.push({ids: [a.id, st.items[j].id], t: `${a.p.n} et ${st.items[j].p.n} se chevauchent`});
    if (!SOFT.has(a.p.k) && a.z < 200) for (const o of st.openings) {
      const z = o.p.k !== 'gap' && doorZone(st, o);
      if (z && overlap(poly(a, 1), z)) w.push({ids: [a.id, o.id], t: `${a.p.n} gêne « ${o.p.n} »`});
    }
  });
  return w;
}
const newItem = (p, x, y, r = 0) => ({id: uid(), p: snap(p), x, y, r, w: p.w, d: p.d, h: p.h, z: p.z || 0});
const snap = p => JSON.parse(JSON.stringify(p));
const isFree = p => CAT.FREE.has(p.k);

/* Aimantation : murs (avec orientation dos au mur) puis meubles voisins */
function magnet(st, it, tol = 14) {
  const R = roomAt(st, it.x, it.y); if (!R) return it;
  const o = {...it}, es = edges(R);
  const near = es.map(e => { const x = o.x - e.a[0], y = o.y - e.a[1]; return {e, d: x * e.n[0] + y * e.n[1], t: x * e.u[0] + y * e.u[1]}; }).filter(q => q.t > 0 && q.t < q.e.len && q.d > 0);
  if (!isFree(o.p) && o.p.k !== 'rug') {
    const b = near.filter(q => q.d < o.d / 2 + tol + 10).sort((a, b) => a.d - b.d)[0];
    if (b) o.r = Math.round((Math.atan2(b.e.u[1], b.e.u[0]) * 180 / Math.PI + 360) * 100) / 100 % 360;
  }
  const others = st.items.filter(k => k.id !== o.id && !SOFT.has(k.p.k) && !SOFT.has(o.p.k));
  if (o.r % 90 === 0) {
    const box = k => { const s = k.r % 180 !== 0; return [k.x, k.y, (s ? k.d : k.w) / 2, (s ? k.w : k.d) / 2]; };
    const [, , hw, hh] = box(o); let bx = 8, by = 8, dx = 0, dy = 0;
    for (const k of others) {
      if (k.r % 90 !== 0) continue; const [X, Y, W, H] = box(k);
      if (Math.abs(o.y - Y) < hh + H + 10) for (const v of [X - W - hw, X + W + hw, X - W + hw, X + W - hw]) if (Math.abs(v - o.x) < bx) { bx = Math.abs(v - o.x); dx = v - o.x; }
      if (Math.abs(o.x - X) < hw + W + 10) for (const v of [Y - H - hh, Y + H + hh, Y - H + hh, Y + H - hh]) if (Math.abs(v - o.y) < by) { by = Math.abs(v - o.y); dy = v - o.y; }
    }
    o.x += dx; o.y += dy;
  }
  const c = Math.cos(rad(o.r)), s = Math.sin(rad(o.r));
  if (o.p.k !== 'rug') for (let k = 0; k < 2; k++) for (const e of es) {
    const x = o.x - e.a[0], y = o.y - e.a[1], d = x * e.n[0] + y * e.n[1], t = x * e.u[0] + y * e.u[1];
    if (t < 0 || t > e.len || d < 0) continue;
    const ext = Math.abs(o.w / 2 * (c * e.n[0] + s * e.n[1])) + Math.abs(o.d / 2 * (-s * e.n[0] + c * e.n[1]));
    if (d - ext < tol) { o.x += e.n[0] * (ext - d); o.y += e.n[1] * (ext - d); }
  }
  return o;
}

/* Cherche une place libre et cohérente dans la pièce ; null si rien ne tient */
function findSpot(st, p, room, strict = false) {     // strict : renonce plutôt que de mal placer
  const zones = st.openings.map(o => o.p.k === 'gap' || o.p.k !== 'window' ? doorZone(st, o) : null).filter(Boolean);
  const mates = st.items.filter(i => inside([i.x, i.y], room.pts)), it = newItem(p, 0, 0);
  const ok = q => fits(q, room) && !mates.some(m => clash(q, m)) && !(q.z < 200 && zones.some(z => overlap(poly(q, 1), z)));
  const C = centroid(room.pts), dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const find = (...k) => mates.filter(m => k.includes(m.p.k));
  /* objets qui accompagnent un autre meuble ou une fenêtre */
  const on = (m, x = {}) => ({...it, x: m.x, y: m.y, r: m.r, ...x}), taken = k => m => !mates.some(o => o.p.k === k && Math.hypot(o.x - m.x, o.y - m.y) < 30);
  if (p.k === 'pendant') { const m = find('table', 'roundtable', 'island').filter(m => m.h > 60).find(taken('pendant')); if (m) return on(m); if (strict) return null; }
  if (p.id === 'lampe') { const m = mates.filter(m => m.p.id === 'chevet').find(taken('smalllamp')); if (m) return on(m, {z: m.h}); if (strict) return null; }
  if (p.k === 'curtain') for (const e of edges(room)) for (const {o, t} of edgeOpenings(st, room, e.i)) {
    if (!['window', 'bay'].includes(o.p.k) || o.p.w < 100) continue; const w = Math.min(o.p.w + 50, e.len), c = clamp(t + o.p.w / 2, w / 2, e.len - w / 2);
    const q = {...it, w, r: (Math.atan2(e.u[1], e.u[0]) * 180 / Math.PI + 360) % 360, x: e.a[0] + e.u[0] * c + e.n[0] * (p.d / 2 + 1), y: e.a[1] + e.u[1] * c + e.n[1] * (p.d / 2 + 1), h: Math.min(p.h, room.h - 4)}; if (taken('curtain')(q)) return q;
  }
  if (p.k === 'curtain' && strict) return null;
  if (p.k === 'rug') {
    const s = find('sofa', 'corner', 'bed')[0], q = {...it, x: C[0], y: C[1]};
    if (s) { const a = rad(s.r), d = s.p.k === 'bed' ? s.d / 2 - p.d / 2 + 45 : s.d / 2 + p.d / 2 - 20; q.x = s.x - Math.sin(a) * d; q.y = s.y + Math.cos(a) * d; q.r = s.r; }
    if (fits(q, room)) return q; if (strict) return null;
  }
  if (p.k === 'armchair' && p.c === 'Salon') {                                   // de part et d'autre de la table basse
    const s = find('sofa', 'corner')[0], l = find('table', 'roundtable').find(m => m.h < 60);
    if (s && l) for (const v of [1, -1]) { const a = rad(s.r), D = v * (l.w / 2 + 30 + p.d / 2), q = {...it, x: l.x + Math.cos(a) * D, y: l.y + Math.sin(a) * D, r: (s.r + v * 90 + 360) % 360}; if (ok(q)) return q; }
  }
  if (p.k === 'chair' || (p.k === 'armchair' && p.c === 'Bureau')) {            // autour d'une table ou d'un bureau
    for (const t of find('table', 'roundtable', 'desk').filter(m => m.h > 60)) {
      const a = rad(t.r), n = Math.max(1, Math.floor(t.w / 58)), S = [];
      for (const side of t.p.k === 'desk' ? [1] : [1, -1]) for (let i = 0; i < n; i++) S.push([(i - (n - 1) / 2) * (t.w / n), side * (t.d / 2 + p.d / 2 - 18), side > 0 ? 180 : 0]);
      for (const [x, y, r] of S) {
        const q = {...it, x: t.x + x * Math.cos(a) - y * Math.sin(a), y: t.y + x * Math.sin(a) + y * Math.cos(a), r: (t.r + r) % 360};
        if (fits(q, room) && !zones.some(z => overlap(poly(q, 1), z)) && !mates.some(m => m !== t && (clash(q, m) || overlap(poly(q, 1), poly(m, 1)) && m.p.k !== 'rug'))) return q;
      }
    }
  }
  if (strict && (p.k === 'chair' || p.k === 'armchair')) return null;
  const xs = room.pts.map(q => q[0]), ys = room.pts.map(q => q[1]), cand = [];
  if (isFree(p)) {
    const low = p.k === 'table' && p.h < 60 && find('sofa', 'corner')[0];
    let goal = {x: C[0], y: C[1]}, r0 = 0;
    if (low) { const a = rad(low.r), d = low.d / 2 + p.d / 2 + 35; goal = {x: low.x - Math.sin(a) * d, y: low.y + Math.cos(a) * d}; r0 = low.r; }
    const corner = ['lamp', 'plant'].includes(p.k);
    for (const r of [r0, r0 + 90]) for (let x = Math.min(...xs) + 10; x < Math.max(...xs); x += 10) for (let y = Math.min(...ys) + 10; y < Math.max(...ys); y += 10) {
      const q = {...it, x, y, r: r % 360}; if (!ok(q)) continue;
      const gap = {...q, w: q.w + 110, d: q.d + 110};                            // passage autour des tables
      const tight = !corner && !low && mates.some(m => m.p.k !== 'rug' && !SOFT.has(m.p.k) && overlap(poly(gap), poly(m)));
      cand.push([corner ? Math.min(...room.pts.map(([a, b]) => Math.hypot(a - x, b - y))) : dist(q, goal) + (tight ? 400 : 0) + (!corner && !low && !fits(gap, room) ? 300 : 0), q]);
    }
    if (low && ok({...it, ...goal, r: r0})) return {...it, ...goal, r: r0};
  } else for (const e of edges(room)) {
    const r = (Math.atan2(e.u[1], e.u[0]) * 180 / Math.PI + 360) % 360, ops = edgeOpenings(st, room, e.i);
    for (let t = p.w / 2; t <= e.len - p.w / 2 + .01; t += 5) {
      const q = {...it, r, x: e.a[0] + e.u[0] * t + e.n[0] * p.d / 2, y: e.a[1] + e.u[1] * t + e.n[1] * p.d / 2};
      if (ops.some(({o, t: s}) => t + p.w / 2 > s && t - p.w / 2 < s + o.p.w && q.z + q.h > o.p.z + 5 && p.k !== 'curtain')) continue;
      if (!ok(q)) continue;
      const front = {...q, z: 0, h: 60, w: q.w - 4, x: q.x + e.n[0] * (p.d / 2 + 30), y: q.y + e.n[1] * (p.d / 2 + 30), d: 58};
      let c = q.z < 40 && (mates.some(m => clash(front, m)) || !fits(front, room)) ? 500 : 0;   // garder l'accès devant
      const kit = m => ['Cuisine', 'Électroménager'].includes(m.p.c) && (m.z > 100) === (q.z > 100);
      const kits = mates.filter(kit).length ? mates.filter(kit) : mates.filter(m => ['Cuisine', 'Électroménager'].includes(m.p.c));
      const stand = p.k === 'tv' && mates.find(m => m.p.id === 'meubletv'), bed = find('bed')[0], sofa = find('sofa', 'corner')[0], bas = find('basin')[0];
      if (p.id === 'chevet' && bed) c += dist(q, bed);
      else if (p.id === 'tableau' && (sofa || bed)) c += dist(q, sofa || bed);
      else if (p.k === 'mirror' && bas) c += dist(q, bas);
      else if (stand) c += dist(q, stand);
      else if ((p.k === 'tv' || p.id === 'meubletv') && sofa) c += Math.abs((((q.r - sofa.r) % 360) + 360) % 360 - 180) * 3 + Math.abs((q.x - sofa.x) * Math.cos(rad(sofa.r)) + (q.y - sofa.y) * Math.sin(rad(sofa.r)));
      else if (['Cuisine', 'Électroménager'].includes(p.c) && kits.length) c += Math.min(...kits.map(m => dist(q, m)));
      else if (['bed', 'sofa'].includes(p.k)) c += Math.abs(t - e.len / 2) - e.len / 4;
      else c += Math.min(t - p.w / 2, e.len - p.w / 2 - t);
      cand.push([c, q]);
    }
  }
  cand.sort((a, b) => a[0] - b[0]);
  if (strict && p.k === 'table' && room.type === 'Cuisine' && cand[0]?.[0] >= 300) return null;
  return cand.length ? cand[0][1] : null;
}

/* ---------- chiffrage ---------- */
/* Prix unitaire TTC (base 20 %) : prix saisi, sinon gamme, sinon prix du catalogue */
const unitPrice = (st, it) => it.price ?? (it.p.g ? it.p.g[it.g ?? st.set.g] : it.p.p) ?? 0;
const finish = id => CAT.finishes.find(f => f.id === id);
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
    push([p.id, pu, it.disc || 0, gam].join('|'), {n: p.n, gam, c: p.c, s: p.s, ref: p.ref || '', url: p.url || '', pu, u: ml ? 'ml' : 'u', disc: it.disc || 0, lab: p.lab || 0, src: it.price != null ? 'man' : p.src, date: p.date}, ml ? (it.w ?? p.w) / 100 : 1, room).ids.push(it.id);
  }
  for (const R of st.rooms) {
    const q = takeoff(st, R);
    for (const [k, m] of [['floor', q.floor], ['wall', q.walls], ['ceil', q.floor], ['skirt', q.skirt]]) {
      const f = finish(R[k]); if (!f || !m) continue;
      push('f|' + f.id, {n: f.n, c: 'Revêtements', s: f.s, ref: '', url: '', pu: S.fp?.[f.id] ?? f.p, disc: 0, lab: f.lab, src: S.fp?.[f.id] != null ? 'man' : f.src, pack: f.pack, pn: f.pn, fid: f.id, u: k === 'skirt' ? 'ml' : 'm²'}, m, R.id);
    }
  }
  return [...L.values()].map(l => {
    l.buy = l.pack ? Math.ceil(l.qty * (1 + S.waste / 100) / l.pack - 1e-9) : l.qty;
    l.net = 1 - (1 - l.disc / 100) * (1 - (S.sd?.[l.s] || 0) / 100) * (1 - S.disc / 100);
    l.ht = r2(l.buy * l.pu / BASE * (1 - l.net));
    l.labHt = S.labour ? r2(l.qty * l.lab) : 0;
    return l;
  }).sort((a, b) => a.c.localeCompare(b.c) || a.n.localeCompare(b.n));
}
function totals(st) {
  const S = st.set, L = lines(st), sum = f => r2(L.reduce((s, l) => s + f(l), 0));
  const goods = sum(l => l.ht), work = sum(l => l.labHt), sub = goods + work;
  const fees = r2(sub * S.fees / 100), risk = r2(sub * S.risk / 100), ship = r2(S.ship / BASE);
  const ht = r2(sub + fees + risk + ship);
  const vat = {}; const add = (rate, base) => { if (base) vat[rate] = r2((vat[rate] || 0) + base); };
  add(S.vatF, goods + ship + risk); add(S.vatP, work); add(20, fees);
  const vats = Object.entries(vat).map(([rate, base]) => ({rate: +rate, base, amount: r2(base * rate / 100)})).sort((a, b) => a.rate - b.rate);
  const tva = r2(vats.reduce((s, v) => s + v.amount, 0));
  const ttcL = l => l.ht * (1 + S.vatF / 100) + l.labHt * (1 + S.vatP / 100);
  const rooms = {}, sup = {}, cats = {};
  for (const l of L) {
    const t = ttcL(l); l.ttc = r2(t);
    for (const [r, q] of Object.entries(l.rooms)) rooms[r] = (rooms[r] || 0) + t * q / l.qty;
    sup[l.s] = (sup[l.s] || 0) + l.ht * (1 + S.vatF / 100); cats[l.c] = (cats[l.c] || 0) + t;
  }
  return {L, goods, work, fees, risk, ship, ht, vats, tva, ttc: r2(ht + tva), rooms, sup, cats, ind: r2(L.filter(l => l.src === 'ind').reduce((s, l) => s + l.ttc, 0))};
}

/* ---------- projets ---------- */
const settings = () => ({g: 1, waste: 10, labour: true, vatF: 20, vatP: 10, disc: 0, sd: {}, fp: {}, fees: 0, risk: 5, ship: 0, budget: 25000});
const rect = (x, y, w, h) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
const newRoom = (name, type, pts) => { const wet = ['Salle de bain', 'WC', 'Cuisine'].includes(type); return {id: uid(), name, type, pts: orient(pts), h: 250, floor: wet ? 'carrb' : 'strat', wall: 'blanc', ceil: 'plafond', skirt: 'plinthe'}; };
const blank = (name = 'Nouveau projet') => ({v: 1, id: uid(), name, client: '', rooms: [], items: [], openings: [], set: settings()});
const get = id => CAT.items.find(p => p.id === id) || CAT.openings.find(p => p.id === id);
const newOpening = (p, room, edge, t) => ({id: uid(), p: snap(p), room, edge, t});
function furnish(st, room) {
  let missed = [];
  for (const id of CAT.sets[room.type] || []) { const p = get(id), q = findSpot(st, p, room, true); if (q) st.items.push(q); else missed.push(p.n); }
  return missed;
}
function template(k) {
  const st = blank({studio: 'Studio 25 m²', t2: 'Appartement T2', cuisine: 'Cuisine', sdb: 'Salle de bain', vide: 'Nouveau projet'}[k]);
  const add = (n, t, ...r) => { const R = newRoom(n, t, rect(...r)); st.rooms.push(R); return R; };
  const op = (id, R, e, t, x) => st.openings.push({...newOpening(get(id), R.id, e, t), ...x});
  st.set.budget = {t2: 40000, studio: 20000, cuisine: 15000, sdb: 12000}[k] || 25000;
  if (k === 't2') {
    const s = add('Séjour', 'Séjour', 0, 0, 560, 400), c = add('Cuisine', 'Cuisine', 0, 412, 330, 260), e = add('Entrée', 'Entrée', 342, 412, 218, 260);
    const b = add('Chambre', 'Chambre', 572, 0, 340, 400), d = add('Salle de bain', 'Salle de bain', 572, 412, 340, 260);
    b.wall = 'bleu'; b.floor = 'parquet'; s.wall = 'lin'; e.wall = 'terracotta'; e.floor = 'parquet'; s.floor = 'parquet'; c.floor = 'carrg'; d.wall = 'faience'; d.floor = 'carrb';
    op('baie', s, 0, 230); op('porte', s, 1, 300, {out: 1}); op('passage', s, 2, 60); op('passage', s, 2, 320);
    op('fenetre', c, 2, 100); op('entree', e, 2, 60); op('porte73', e, 1, 150, {out: 1}); op('fenetre', b, 0, 110); op('fenetre60', d, 1, 140);
    st.rooms.forEach(r => furnish(st, r));
  } else if (k === 'studio') {
    const s = add('Pièce de vie', 'Séjour', 0, 0, 520, 400), d = add('Salle d’eau', 'Salle de bain', 532, 0, 190, 230);
    d.wall = 'faience'; op('baie', s, 0, 140); op('entree', s, 2, 40); op('porte73', s, 1, 140);
    furnish(st, s); furnish(st, d);
  } else if (k === 'cuisine') { const r = add('Cuisine', 'Cuisine', 0, 0, 420, 320); r.floor = 'carrg'; op('fenetre', r, 1, 100); op('porte', r, 2, 40); furnish(st, r); }
  else if (k === 'sdb') { const r = add('Salle de bain', 'Salle de bain', 0, 0, 280, 220); r.wall = 'faience'; op('fenetre60', r, 0, 180); op('porte73', r, 2, 30); furnish(st, r); }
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
  const pts = room.pts.filter((_, j) => j !== i); if (!validRoom(pts)) return false;
  const prev = (i - 1 + n) % n, L = edge(room, prev).len;
  for (const o of st.openings) if (o.room === room.id) { if (o.edge === i) { o.edge = prev; o.t += L; } if (o.edge > i) o.edge--; if (i === 0 && o.edge === n - 1) o.edge = n - 2; }
  room.pts = pts; fixOpenings(st); return true;
}
function fixOpenings(st) {
  st.openings = st.openings.filter(o => { const R = st.rooms.find(r => r.id === o.room); return R && o.edge < R.pts.length && edge(R, o.edge).len >= o.p.w; });
  for (const o of st.openings) o.t = clamp(o.t, 0, edge(st.rooms.find(r => r.id === o.room), o.edge).len - o.p.w);
}
/* Déplace un mur parallèlement à lui-même (d > 0 : vers l'intérieur) */
function moveWall(room, i, d) {
  const e = edge(room, i), pts = room.pts.map(p => p.slice()), j = (i + 1) % pts.length;
  for (const k of [i, j]) { pts[k][0] += e.n[0] * d; pts[k][1] += e.n[1] * d; }
  return validRoom(pts) ? pts : null;
}
function setLength(room, i, len) {                              // pousse le reste du mur suivant
  const e = edge(room, i), n = room.pts.length, pts = room.pts.map(p => p.slice()), d = len - e.len;
  for (const k of n > 3 ? [(i + 1) % n, (i + 2) % n] : [(i + 1) % n]) { pts[k][0] += e.u[0] * d; pts[k][1] += e.u[1] * d; }
  return validRoom(pts) ? pts : null;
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
/* Change le contour ; chaque ouverture rejoint le mur le plus proche */
function reshape(st, room, pts) {
  if (!validRoom(pts)) return false;
  const mine = st.openings.filter(o => o.room === room.id).map(o => { const e = edge(room, o.edge), m = o.t + o.p.w / 2; return [o, e.a[0] + e.u[0] * m, e.a[1] + e.u[1] * m]; });
  room.pts = pts;
  for (const [o, x, y] of mine) {
    let best = null;
    for (const e of edges(room)) { if (e.len < o.p.w) continue; const t = clamp((x - e.a[0]) * e.u[0] + (y - e.a[1]) * e.u[1], o.p.w / 2, e.len - o.p.w / 2), d = Math.hypot(e.a[0] + e.u[0] * t - x, e.a[1] + e.u[1] * t - y); if (!best || d < best.d - .01) best = {d, i: e.i, t: t - o.p.w / 2}; }
    if (best) { o.edge = best.i; o.t = best.t; }
  }
  fixOpenings(st); return true;
}
/* Vérifie un fichier projet avant ouverture */
function sane(o) {
  if (!o || !Array.isArray(o.rooms) || !Array.isArray(o.items) || !Array.isArray(o.openings)) return null;
  const num = (...v) => v.every(Number.isFinite), st = {...blank(), ...o, set: {...settings(), ...o.set}};
  st.rooms = o.rooms.filter(r => r && Array.isArray(r.pts) && r.pts.every(p => Array.isArray(p) && num(p[0], p[1])) && num(r.h) && validRoom(r.pts = orient(r.pts)));
  st.items = o.items.filter(i => i && i.p && num(i.x, i.y, i.r, i.w, i.d, i.h, i.z));
  st.openings = o.openings.filter(i => i && i.p && num(i.t, i.edge, i.p.w, i.p.h, i.p.z));
  for (const k of ['g', 'waste', 'vatF', 'vatP', 'disc', 'fees', 'risk', 'ship', 'budget']) if (!Number.isFinite(st.set[k])) st.set[k] = settings()[k];
  /* contenu d'un fichier reçu : identifiants et nombres contrôlés avant tout affichage */
  const okId = o => typeof o.id === 'string' && /^[\w-]{1,40}$/.test(o.id), fin = (o, ...k) => k.forEach(x => { if (o[x] != null && !Number.isFinite(o[x])) delete o[x]; });
  const tier = v => [0, 1, 2].includes(v);
  st.rooms = st.rooms.filter(okId); st.items = st.items.filter(okId); st.openings = st.openings.filter(o => okId(o) && Number.isInteger(o.edge) && o.edge >= 0);
  if (!okId(st)) st.id = uid(); if (!tier(st.set.g)) st.set.g = 1;
  for (const i of [...st.items, ...st.openings]) {
    fin(i, 'price', 'disc'); fin(i.p, 'p', 'lab', 'w', 'd', 'h', 'z'); if (!tier(i.g)) delete i.g;
    if (i.p.g && !(Array.isArray(i.p.g) && i.p.g.length === 3 && num(...i.p.g))) delete i.p.g;
    for (const k of ['id', 'n', 's', 'c', 'k']) i.p[k] = String(i.p[k] ?? ''); i.p.n = i.p.n || 'Produit';
  }
  for (const k of ['sd', 'fp']) st.set[k] = Object.fromEntries(Object.entries(st.set[k] || {}).filter(([, v]) => Number.isFinite(v)));
  fixOpenings(st); return st;
}
const api = {T, r2, uid, rad, clamp, area, orient, edge, edges, perimeter, inside, validRoom, centroid, roomAt, edgeOpenings, doorZone, takeoff, poly, overlap, clash, fits, warnings, newItem, newOpening, snap, isFree, magnet, findSpot,
  unitPrice, finish, lines, totals, settings, rect, newRoom, blank, get, furnish, template, splitEdge, removeCorner, fixOpenings, moveWall, setLength, SHAPES, shape, reshape, sane};
if (typeof module !== 'undefined') module.exports = api; else root.M = api;
})(this);
