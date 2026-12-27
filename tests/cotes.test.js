const test = require('node:test'), assert = require('node:assert'), C = require('../js/cotes.js'), T = require('../js/trace.js');
test('cotes : toutes les écritures courantes', () => {
  const len = (s, v) => assert.ok(Math.abs(C.parse(s).len[0] - v) < .01, s); len('5,20', 520); len('5.20 m', 520); len('5m20', 520); len('520', 520); len('5200', 520); len('0,90', 90); len('83 cm', 83); len('3600 mm', 360); len('|3,60', 360);
  assert.equal(C.parse('21,84 m²').area, 21.84); assert.equal(C.parse('12 m2').area, 12); assert.deepEqual(C.parse('3,60 x 4,20').pair, [360, 420]); for (const s of ['CUISINE', '', 'WC', 'T3']) assert.equal(C.parse(s), null, s);
});
test('noms de pièces', () => {
  const n = s => { const r = C.name(s); return r && [r.type, r.name]; };
  assert.deepEqual(n('CHAMBRE 1'), ['Chambre', 'Chambre 1']); assert.deepEqual(n('SdB'), ['Salle de bain', 'Salle de bain']); assert.deepEqual(n('SÉJOUR / CUISINE'), ['Séjour', 'Séjour cuisine']); assert.deepEqual(n('Salle d’eau'), ['Salle de bain', 'Salle d’eau']); assert.deepEqual(n('Dégagement'), ['Entrée', 'Dégagement']); assert.deepEqual(n('W.C.'), ['WC', 'WC']); assert.deepEqual(n('Garage'), ['Autre', 'Garage']); assert.equal(n('5,20'), null); assert.equal(n('Nord'), null);
});
/* Plan dessiné : lignes de cotes terminées par des tirets, 1 point = 0,8 cm */
const W = 900, H = 800, K = .8;
function sheet() {
  const m = new Uint8Array(W * H), box = (x, y, w, h) => { for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) m[j * W + i] = 1; }, texts = [];
  const hor = (y, a, b, cm = (b - a) * K) => { box(a, y, b - a + 1, 2); box(a, y - 8, 2, 18); box(b, y - 8, 2, 18); texts.push({x: (a + b) / 2 - 25, y: y - 26, w: 50, h: 18, t: 18, v: 0, c: 95, s: String(cm), p: {len: [cm]}}); };
  const ver = (x, a, b, cm = (b - a) * K) => { box(x, a, 2, b - a + 1); box(x - 8, a, 18, 2); box(x - 8, b, 18, 2); texts.push({x: x - 26, y: (a + b) / 2 - 25, w: 18, h: 50, t: 18, v: 1, c: 95, s: String(cm), p: {len: [cm]}}); };
  return {m, box, texts, hor, ver};
}
test('échelle déduite des cotes, une valeur fausse ignorée', () => {
  const s = sheet(); s.hor(700, 100, 500); s.hor(740, 100, 800); s.ver(60, 100, 600); s.ver(850, 100, 350); s.hor(400, 520, 800, 999); const f = C.scale(s.m, W, H, s.texts); assert.ok(Math.abs(f.kx / K - 1) < .006 && Math.abs(f.ky / K - 1) < .006); assert.equal(f.n, 4); assert.equal(f.total, 5);
  assert.equal(C.scale(new Uint8Array(W * H), W, H, s.texts), null); assert.equal(C.scale(s.m, W, H, []), null);
});
test('photo un peu écrasée : une échelle par sens', () => { const s = sheet(); s.hor(700, 100, 500); s.hor(740, 100, 800); s.ver(60, 100, 600, 420); s.ver(850, 100, 400, 252); const f = C.scale(s.m, W, H, s.texts); assert.ok(Math.abs(f.kx - .8) < .01 && Math.abs(f.ky - .84) < .01); });
test('sans cote : échelle déduite des surfaces', () => {
  const r = (x, y, w, h) => ({px2: w * h, has: (a, b) => a > x && a < x + w && b > y && b < y + h}), t = (x, y, area) => ({x, y, w: 10, h: 5, p: {area}}), f = C.scale(new Uint8Array(W * H), W, H, [t(100, 100, 16), t(500, 100, 12)], [r(0, 0, 400, 400), r(400, 0, 300, 400)]); assert.equal(f.by, 'surfaces'); assert.ok(Math.abs(f.kx - 1) < .001);
});
test('effacement : la ligne de cote part, le mur traversé reste', () => {
  const s = sheet(); s.hor(400, 100, 700); s.box(400, 200, 14, 400); s.hor(700, 100, 700); const f = C.scale(s.m, W, H, s.texts), {D} = C.wipe(s.m, W, H, s.texts, f.dims); for (const [x, y, w, h] of D) for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) s.m[j * W + i] = 0;
  assert.equal(s.m[400 * W + 250], 0); assert.equal(s.m[400 * W + 405], 1); assert.equal(s.m[300 * W + 405], 1);
});
test('pièce ajustée à la cote exacte', () => {
  const P = [[2, 1], [517, 1], [517, 418], [2, 418]], {pts, n} = C.snap(P, [{v: 0, a: 0, b: 520, cm: 520}, {v: 1, a: 0, b: 900, cm: 900}]); assert.equal(n, 1); assert.equal(pts[1][0] - pts[0][0], 520); assert.equal(pts[2][1], 418);
});
test('groupes de caractères trouvés, horizontaux et verticaux', () => {
  const m = new Uint8Array(W * H).fill(0), box = (x, y, w, h) => { for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) m[j * W + i] = 1; }; for (let i = 0; i < 4; i++) box(100 + i * 16, 100, 11, 18), box(600, 300 + i * 16, 18, 11); box(50, 500, 700, 10); const {list} = C.words(m, W, H); assert.deepEqual(list.map(z => [z.v, z.n]).sort(), [[0, 4], [1, 4]]);
});
test('petit texte flou : lectures approchées comprises', () => {
  for (const [s, a] of [['23.87 m°*', 23.87], ['11.45 m7', 11.45], ['1147 m°', 11.47], ['182 m²', 1.82], ['11 45 m°', 11.45]]) assert.equal(C.parse(s).area, a, s); for (const s of ['14 00m', '14 DOm', '14.00m']) assert.equal(C.parse(s).len[0], 1400, s); assert.equal(C.name('Sd£').name, 'Salle d’eau'); assert.equal(C.name('Pièce de vie').type, 'Séjour');
});
test('dimensions hors tout écrites aux angles, sans trait', () => {
  const z = (cm, v) => ({v, p: {len: [cm]}}), f = C.overall({kx: 1.4, ky: 1.4, by: 'surfaces'}, [z(1400, 0), z(460, 0), z(960, 1), z(710, 1)], {x: 50, y: 90, X: 1020, Y: 756}); assert.ok(Math.abs(f.kx - 1400 / 970) < 1e-9 && Math.abs(f.ky - 960 / 666) < 1e-9); assert.equal(f.used.length, 2); assert.equal(C.overall({kx: 1, ky: 1}, [], {x: 0, y: 0, X: 9, Y: 9}).kx, 1);
});
test('textes d’un PDF : exacts, morceaux recollés, sens de lecture gardé', () => {
  const t = (str, x, y, width, up) => ({str, width, transform: up ? [0, 10, -10, 0, x, y] : [10, 0, 0, 10, x, y]}), Z = C.typed([t('CHAM', 100, 700, 24), t('BRE 1', 124, 700, 28), t('560,1', 40, 300, 25, true), t('12,06 m²', 100, 680, 40), t(' ', 0, 0, 3)], [2, 0, 0, -2, 0, 1600]);
  assert.deepEqual(Z.map(z => z.s), ['CHAMBRE 1', '560,1', '12,06 m²']); assert.equal(Z[0].name.type, 'Chambre'); assert.deepEqual([Z[0].v, Z[1].v], [0, 1]); assert.deepEqual(Z[1].p.len, [560.1]); assert.equal(Z[2].p.area, 12.06); assert.ok(Math.abs(Z[0].x - 200) < 1 && Math.abs(Z[0].y + Z[0].h - 200) < 1 && Math.abs(Z[0].w - 104) < 2);
});
