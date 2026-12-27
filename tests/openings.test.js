const test = require('node:test'), assert = require('node:assert'), T = require('../js/trace.js'), M = require('../js/model.js'), CAT = require('../js/catalog.js');
/* Deux pièces de 4 × 3 m et 3 × 3 m côte à côte, murs extérieurs de 20 cm, cloison de 10. 1 pixel = 1 cm. */
const W = 900, H = 520;
function plan(hollow) {
  const g = new Uint8Array(W * H).fill(255), rect = (x, y, X, Y, v) => { for (let j = y; j < Y; j++) for (let i = x; i < X; i++) g[j * W + i] = v; }, ring = (x, y, X, Y, s = 2) => { rect(x, y, X, y + s, 20); rect(x, Y - s, X, Y, 20); rect(x, y, x + s, Y, 20); rect(X - s, y, X, Y, 20); };
  const arc = (cx, cy, r, a, b) => { for (let t = a; t <= b; t += .002) for (const d of [0, .7]) g[Math.round(cy + Math.sin(t) * (r + d)) * W + Math.round(cx + Math.cos(t) * (r + d))] = 40; };
  if (hollow) { ring(80, 80, 830, 420); ring(98, 98, 502, 402); ring(508, 98, 812, 402); } else { rect(80, 80, 830, 420, 20); rect(100, 100, 500, 400, 255); rect(510, 100, 810, 400, 255); }
  rect(498, 200, 512, 280, 255); if (hollow) { rect(498, 198, 512, 200, 20); rect(498, 280, 512, 282, 20); } rect(420, 200, 500, 202, 40); arc(500, 200, 80, Math.PI / 2, Math.PI);          // porte, gonds en haut, ouvre à gauche
  rect(200, 80, 320, 100, 255); ring(200, 80, 320, 100); rect(200, 89, 320, 91, 20);              // fenêtre de 120 en haut à gauche
  rect(600, 398, 690, 422, 255); if (hollow) { rect(598, 398, 600, 420, 20); rect(690, 398, 692, 420, 20); } rect(600, 310, 602, 400, 40); arc(600, 400, 90, -Math.PI / 2, 0);   // entrée en bas à droite
  return g;
}
const P = [[[100, 100], [500, 100], [500, 400], [100, 400]], [[510, 100], [810, 100], [810, 400], [510, 400]]], near = (a, b, d) => assert.ok(Math.abs(a - b) <= d, `${a} au lieu de ${b}`);
for (const hollow of [false, true]) test(`portes et fenêtres lues, murs ${hollow ? 'creux' : 'pleins'}`, () => {
  const F = T.openings(T.read(plan(hollow), W, H, 1), P), of = (r, e) => F.filter(f => f.room === r && f.edge === e); assert.equal(F.length, 4, JSON.stringify(F));
  const [d] = of(0, 1); assert.equal(d.k, 'door'); near(d.t, 100, 4); near(d.w, 80, 5); assert.deepEqual([d.flip, d.out], [0, 0]);
  const [o] = of(1, 3); assert.equal(o.k, 'door'); near(o.t, 120, 4); assert.deepEqual([o.flip, o.out], [1, 1]);                // la même, vue de l'autre pièce
  const [f] = of(0, 0); assert.equal(f.k, 'window'); near(f.t, 100, 4); near(f.w, 120, 5);
  const [e] = of(1, 2); assert.equal(e.k, 'entry'); near(e.t, 120, 4); near(e.w, 90, 5); assert.deepEqual([e.flip, e.out], [1, 0]); near(F.ext, 20, 3);
});
const flat = (ext, gap = 30) => { const st = M.blank(); st.rooms = [M.newRoom('A', 'Autre', [[0, 0], [400, 0], [400, 300], [0, 300]]), M.newRoom('B', 'Autre', [[400 + gap, 0], [700, 0], [700, 300], [400 + gap, 300]])]; st.openings = []; st.items = []; if (ext) st.ext = ext; return st; };
const total = L => L.reduce((s, r) => s + r[2] * r[3], 0);
test('mur épais entre deux pièces : plein, percé par la porte, commun aux deux pièces', () => {
  const st = flat(), p = CAT.openings.find(o => o.id === 'porte'); assert.equal(total(M.infill(st).mass), 30 * 300);
  const o = M.newOpening(p, st.rooms[0].id, 1, 100); st.openings.push(o); assert.equal(M.openDepth(st, o), 30); near(total(M.infill(st).mass), 30 * (300 - p.w), .5); assert.equal(M.infill(st).holes.length, 1);
  const other = M.edgeOpenings(st, st.rooms[1], 3); assert.equal(other.length, 1); near(other[0].t, 200 - p.w, .5);
});
test('murs extérieurs épais : tout le tour ; pièces éloignées ou projet dessiné à la main : rien d’ajouté', () => {
  near(total(M.infill(flat(20)).mass), 740 * 340 - 400 * 300 - 270 * 300, 1); assert.deepEqual(M.infill(flat(0, 12)).mass, [[400, 0, 12, 300]]); assert.equal(M.infill(flat(0, 100)).mass.length, 0);
  assert.equal(M.sane(flat(20)).ext, 20); for (const ext of ['20', -5, 900, NaN]) assert.equal('ext' in M.sane({...flat(), ext}), false);
});
/* Dessin au trait d'un PDF : murs hachurés de 20 cm, fenêtre à deux battants, porte battante */
function line2() {
  const g = new Uint8Array(W * H).fill(255), dot = (x, y) => { g[Math.round(y) * W + Math.round(x)] = 0; }, seg = (x, y, X, Y) => { const n = Math.ceil(Math.hypot(X - x, Y - y) * 2); for (let i = 0; i <= n; i++) { const u = x + (X - x) * i / n, v = y + (Y - y) * i / n; dot(u, v); dot(u + 1, v); dot(u, v + 1); } }, box = (x, y, X, Y) => { seg(x, y, X, y); seg(X, y, X, Y); seg(X, Y, x, Y); seg(x, Y, x, y); }, arc = (cx, cy, r, a, b) => { for (let t = a; t <= b; t += .002) { dot(cx + Math.cos(t) * r, cy + Math.sin(t) * r); dot(cx + Math.cos(t) * (r + .7), cy + Math.sin(t) * (r + .7)); } };
  const wall = (x, y, X, Y) => { box(x, y, X, Y); for (let c = x + y; c < X + Y; c += 12) { const a = Math.max(x, c - Y), b = Math.min(X, c - y); if (b > a) seg(a, c - a, b, c - b); } }, hole = (x, y, X, Y) => { for (let j = y; j <= Y; j++) for (let i = x; i <= X; i++) g[j * W + i] = 255; box(x, y, X, Y); };
  wall(80, 80, 830, 100); wall(80, 400, 830, 420); wall(80, 100, 100, 400); wall(810, 100, 830, 400); wall(500, 100, 510, 400);
  hole(200, 80, 320, 100); seg(200, 100, 200, 160); seg(320, 100, 320, 160); arc(200, 100, 60, 0, Math.PI / 2); arc(320, 100, 60, Math.PI / 2, Math.PI); hole(500, 200, 510, 280); seg(420, 200, 500, 200); arc(500, 200, 80, Math.PI / 2, Math.PI);
  return g;
}
test('dessin exact : murs hachurés, deux battants = une fenêtre, un battant = une porte', () => {
  const R = T.read(line2(), W, H, 1, true), Z = T.rooms(R).map(p => M.orient(p)).sort((a, b) => M.area(b) - M.area(a)); assert.deepEqual(Z.map(p => p.length), [4, 4]); near(M.area(Z[0]), 12, .4); near(M.area(Z[1]), 9, .4);
  const F = T.openings(R, Z), w = F.filter(f => f.k === 'window'), d = F.filter(f => f.k === 'door'); assert.equal(F.length, 3, JSON.stringify(F)); assert.equal(w.length, 1); near(w[0].w, 120, 6); assert.equal(d.length, 2); for (const o of d) near(o.w, 80, 6);
});
test('image meublée en couleur : les aplats disparaissent, les murs restent', () => {
  const g = plan(false), px = new Uint8Array(W * H * 4); for (let i = 0; i < W * H; i++) { px[i * 4] = px[i * 4 + 1] = px[i * 4 + 2] = g[i]; px[i * 4 + 3] = 255; } assert.equal(T.clear(px, W, H, 1), null);
  const put = (x, y, X, Y, c) => { for (let j = y; j < Y; j++) for (let i = x; i < X; i++) for (let k = 0; k < 3; k++) px[(j * W + i) * 4 + k] = c[k]; }; put(100, 110, 300, 260, [40, 60, 150]); put(560, 110, 700, 250, [170, 170, 175]); put(320, 330, 420, 395, [40, 40, 40]);
  const c = T.clear(px, W, H, 1), Z = T.rooms(T.read(c, W, H, 1)); assert.ok(c.part > .1); for (const [x, y] of [[200, 180], [630, 180], [370, 360]]) assert.ok(c[y * W + x] > 240); for (const [x, y] of [[90, 180], [505, 150], [630, 90]]) assert.ok(c[y * W + x] < 60); assert.equal(Z.length, 2); near(M.area(Z[0]) + M.area(Z[1]), 21, .6);
});
