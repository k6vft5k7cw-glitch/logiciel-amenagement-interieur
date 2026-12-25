const test = require('node:test'), assert = require('node:assert'), T = require('../js/trace.js'), M = require('../js/model.js');
/* Plan dessiné en gris : fond blanc, murs noirs ou creux. 1 pixel = 2 cm. */
const W = 460, H = 400, CM = 2;
function sheet(shade = () => 255) { const g = new Uint8Array(W * H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) g[y * W + x] = shade(x, y); return g; }
const rect = (g, x, y, X, Y, v) => { for (let j = y; j < Y; j++) for (let i = x; i < X; i++) g[j * W + i] = typeof v === 'function' ? v(g[j * W + i]) : v; };
/* maison 7,60 × 6 m : séjour à gauche, deux pièces à droite, porte de 80 cm, fenêtre de 1,60 m */
function house(g, hollow) {
  const k = v => v * .15, line = (x, y, X, Y) => { rect(g, x, y, X, Y, k); if (hollow) rect(g, x + 1, y + 1, X - 1, Y - 1, v => v / .15); };
  if (!hollow) { line(40, 40, 420, 50); line(40, 340, 420, 350); line(40, 50, 50, 340); line(410, 50, 420, 340); line(240, 50, 246, 340); line(246, 200, 410, 206); }
  else { rect(g, 40, 40, 420, 350, k); rect(g, 42, 42, 418, 348, v => v / .15); for (const [x, y, X, Y] of [[50, 50, 240, 340], [246, 50, 410, 200], [246, 206, 410, 340]]) { rect(g, x - 2, y - 2, X + 2, Y + 2, k); rect(g, x, y, X, Y, v => v / .15); } }
  const inv = v => v / .15; if (!hollow) { rect(g, 240, 100, 246, 140, inv); rect(g, 100, 40, 180, 50, inv); } else { rect(g, 238, 100, 248, 140, 255); rect(g, 238, 99, 248, 101, k); rect(g, 238, 139, 248, 141, k); }
  if (!hollow) { rect(g, 100, 40, 180, 41, k); rect(g, 100, 45, 180, 46, k); rect(g, 100, 49, 180, 50, k); }
  return g;
}
const box = P => [0, 1].flatMap(k => [Math.min(...P.map(p => p[k])), Math.max(...P.map(p => p[k]))]);
const near = (a, b, d) => a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) <= d, `${a} au lieu de ${b}`));
const three = R => { const L = T.rooms(R).map(box).sort((a, b) => a[0] - b[0] || a[2] - b[2]); assert.equal(L.length, 3); near(L[0], [100, 480, 100, 680], 4); near(L[1], [492, 820, 100, 400], 4); near(L[2], [492, 820, 412, 680], 4); };

test('murs pleins : trois pièces retrouvées, porte et fenêtre refermées', () => three(T.read(house(sheet()), W, H, CM)));
test('murs creux', () => three(T.read(house(sheet(), true), W, H, CM)));
test('photo ombrée : même résultat', () => three(T.read(house(sheet((x, y) => Math.round(250 - 170 * (x + y) / (W + H)))), W, H, CM)));
test('toucher une pièce, le dehors ou hors de l’image', () => {
  const R = T.read(house(sheet()), W, H, CM), P = T.roomAt(R, 100, 200); assert.equal(P.length, 4); near(box(P), [100, 480, 100, 680], 4); assert.ok(M.validRoom(M.orient(P)));
  assert.equal(T.roomAt(R, 10, 10), null); assert.equal(T.roomAt(R, -5, 9999), null);
});
test('page blanche ou noire : aucune pièce, sans erreur', () => { for (const v of [255, 0]) assert.deepEqual(T.rooms(T.read(sheet(() => v), W, H, CM)), []); });
test('redressement : les proportions d’une feuille photographiée de biais sont retrouvées', () => {
  /* feuille 210 × 297 vue par un téléphone (focale 0,6 × diagonale), inclinée de 25° */
  const w = 3000, h = 4000, f = .6 * 5000, a = 25 * Math.PI / 180, Q = [[-105, -148.5], [105, -148.5], [105, 148.5], [-105, 148.5]].map(([x, y]) => { const Y = y * Math.cos(a), Z = 420 + y * Math.sin(a); return [w / 2 + f * x / Z, h / 2 + f * Y / Z]; });
  assert.ok(Math.abs(T.ratio(Q, w, h) - 210 / 297) < .002); const [X, Y] = T.warpSize(Q, w, h); assert.ok(Math.max(X, Y) <= 2200 && Math.abs(X / Y - 210 / 297) < .005);
  const m = T.homography(Q), at = (u, v) => { const q = m[6] * u + m[7] * v + 1; return [(m[0] * u + m[1] * v + m[2]) / q, (m[3] * u + m[4] * v + m[5]) / q]; }; near([...at(0, 0), ...at(1, 1)], [...Q[0], ...Q[2]], .01);
});
test('quatre coins : refuse les croisés, aplatis ou inversés', () => {
  assert.ok(T.quadOk([[0, 0], [100, 0], [100, 100], [0, 100]], 100, 100)); assert.ok(!T.quadOk([[0, 0], [100, 100], [100, 0], [0, 100]], 100, 100)); assert.ok(!T.quadOk([[0, 0], [100, 0], [100, 2], [0, 2]], 100, 100)); assert.ok(!T.quadOk([[0, 0], [0, 100], [100, 100], [100, 0]], 100, 100));
});
test('plan importé dans un projet : seules des valeurs saines passent', () => {
  const st = M.blank(), ok = {id: 'abc', x: 1, y: 2, W: 900, H: 700, o: .5}; assert.deepEqual(M.sane({...st, bg: {...ok, z: '<b>'}}).bg, ok); assert.equal(M.sane({...st, bg: {...ok, o: 9}}).bg.o, 1);
  for (const bad of [null, 'x', [], {...ok, id: '"><img>'}, {...ok, id: '__proto__'}, {...ok, W: 0}, {...ok, x: Infinity}, {...ok, H: '7'}]) assert.equal('bg' in M.sane({...st, bg: bad}), false);
  assert.equal('image' in M.sane({...st, image: 'data:image/png;base64,' + 'A'.repeat(500)}), false);
});
test('isolant dessiné le long des murs : retiré de la pièce', () => {
  const T = require('../js/trace.js'), w = 500, h = 400, m = new Uint8Array(w * h), box = (x, y, a, b) => { for (let j = y; j < y + b; j++) m.fill(1, j * w + x, j * w + x + a); }; box(50, 50, 400, 12); box(50, 50, 12, 300); const Q = T.lining({w, h, cm: 1, pad: 0, pale: () => m}, [[50, 50], [450, 50], [450, 350], [50, 350]]);
  assert.ok(Math.abs(Q[0][0] - 61) <= 1.5 && Math.abs(Q[0][1] - 61) <= 1.5); assert.deepEqual(Q[2], [450, 350]);
});
