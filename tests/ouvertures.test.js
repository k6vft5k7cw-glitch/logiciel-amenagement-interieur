const test = require('node:test'), assert = require('node:assert'), M = require('../js/model.js');
const mk = (...rooms) => { const s = M.blank('t'); for (const [n, ...r] of rooms) { const R = M.newRoom(n, 'Autre', M.rect(...r)); R.id = n; s.rooms.push(R); } return s; };
const op = (s, id, R, e, t, x) => { const o = {...M.newOpening(M.get(id), R, e, t), ...x}; s.openings.push(o); return o; };
const near = (a, b, e = .01) => assert.ok(Math.abs(a - b) < e, `${a} ≠ ${b}`);
const TWO = [['A', 0, 0, 400, 300], ['B', 412, 0, 400, 300]];

test('métrés : trous superposés comptés une fois et bornés au plafond', () => {
  const s = mk(['A', 0, 0, 400, 300]); op(s, 'fenetre', 'A', 0, 10); op(s, 'fenetre', 'A', 0, 20);
  near(M.takeoff(s, s.rooms[0]).walls, 35 - 1.3 * 1.25); assert.equal(M.openingWarnings(s).length, 1);
  const q = mk(['A', 0, 0, 400, 300]), o = op(q, 'fenetre', 'A', 0, 10); o.p.z = 300; near(M.takeoff(q, q.rooms[0]).walls, 35); assert.match(M.openingWarnings(q)[0].t, /plafond/);
  o.p.z = 90; o.p.h = 400; near(M.takeoff(q, q.rooms[0]).walls, 35 - 1.2 * 1.6);
});
test('métrés : baie à cheval sur deux pièces voisines', () => {
  const s = mk(['A', 0, 0, 600, 300], ['B', 0, 312, 294, 300], ['C', 306, 312, 294, 300]); op(s, 'baie', 'A', 2, 180);
  const [, b, c] = s.rooms.map(r => M.takeoff(s, r)); near(b.walls, c.walls); near(b.walls, 29.7 - 1.14 * 2.15);
});
test('fixOpenings signale les ouvertures perdues', () => {
  const s = mk(['A', 0, 0, 300, 300]); op(s, 'baie', 'A', 0, 30); s.rooms[0].pts = M.rect(0, 0, 200, 300);
  const l = M.fixOpenings(s); assert.equal(l.length, 1); assert.equal(s.openings.length, 0); assert.match(M.lostText(l), /Baie/); assert.equal(M.lostText([]), '');
});
test('supprimer une pièce garde la porte mitoyenne, au même endroit et du même sens', () => {
  const s = mk(...TWO), o = op(s, 'porte', 'A', 1, 100, {flip: 1}), z = M.doorZones(s, o)[0].map(p => p.map(Math.round));
  const i = M.newItem(M.get('pouf') || M.get('chaise'), 600, 100); s.items.push(i, {...i, id: 'x', x: 100});
  assert.equal(M.removeRoom(s, s.rooms[0]).length, 0); assert.equal(o.room, 'B'); assert.equal(o.t, 117); assert.equal(o.flip, 0); assert.equal(o.out, 1); assert.deepEqual(s.items.map(q => q.id), [i.id]);
  const xs = M.doorZones(s, o)[0].map(p => p[0]); assert.ok(Math.max(...xs) <= 400); assert.ok(z.length === 4);
  near(M.takeoff(s, s.rooms[0]).skirt, 13.17);
});
test('zones à libérer : les deux côtés du passage, rien pour une fenêtre', () => {
  const s = mk(...TWO), o = op(s, 'porte', 'A', 1, 100), z = M.doorZones(s, o); assert.equal(z.length, 2);
  assert.deepEqual([Math.min(...z[0].map(p => p[0])), Math.max(...z[1].map(p => p[0]))], [317, 472]); assert.deepEqual(M.doorZone(s, o), z[0]);
  const f = op(s, 'fenetre', 'A', 0, 100); assert.deepEqual(M.doorZones(s, f), []); assert.equal(M.windowZones(s, f).length, 2); near(M.windowZones(s, f)[0][2][1], 25);
});
test('place libre, modification et refus', () => {
  const s = mk(['A', 0, 0, 400, 300]), a = op(s, 'fenetre', 'A', 0, 0), b = op(s, 'fenetre', 'A', 0, 280), R = s.rooms[0];
  assert.equal(M.freeT(s, R, 0, 120, 100), 120); assert.equal(M.freeT(s, R, 0, 170, 100), null);
  assert.match(M.setOpening(s, a, 'w', 200), /autre ouverture|^$/); assert.match(M.setOpening(s, b, 'w', 300), /place/); assert.match(M.setOpening(s, b, 'z', 200), /plafond/); assert.match(M.setOpening(s, b, 'w', 500), /mur mesure/);
  assert.equal(M.setOpening(s, b, 'z', 100), ''); assert.equal(b.p.z, 100);
  const c = M.freeCut(s, R, 0); assert.ok(!s.openings.some(o => c > o.t && c < o.t + o.p.w));
});
test('déformer une pièce garde la position des ouvertures et leurs rideaux', () => {
  const s = mk(['A', 0, 0, 500, 300]), R = s.rooms[0], o = op(s, 'fenetre', 'A', 0, 300), i = M.newItem(M.get('rideaux'), 360, 6); s.items.push(i);
  const m = M.marks(s, R); R.pts = M.moveWall(R, 3, 100); M.hold(s, R, m); assert.equal(R.pts[0][0] + o.t, 300); assert.equal(i.x, 360 > 500 - i.w / 2 ? 500 - i.w / 2 : 360);
  M.moveOpening(s, o, {t: 50}); near(i.x, 100 + Math.max(110, i.w / 2));
});
test('reshape ne superpose pas les ouvertures', () => {
  const s = mk(['A', 0, 0, 500, 400]), R = s.rooms[0]; op(s, 'fenetre', 'A', 0, 20); op(s, 'fenetre', 'A', 0, 360); op(s, 'porte', 'A', 1, 300); op(s, 'porte73', 'A', 2, 20);
  for (const k of ['L', 'T', 'U', 'cut', 'bay', 'rect']) { assert.deepEqual(M.reshape(s, R, M.shape(R, k)), []); assert.equal(s.openings.length, 4); assert.deepEqual(M.openingWarnings(s), []); }
});
test('une nouvelle fenêtre va sur l’extérieur, une porte vers la pièce voisine', () => {
  const s = mk(['A', 0, 0, 300, 400], ['B', 312, 0, 300, 400]), R = s.rooms[0];
  assert.equal(M.openSpot(s, R, M.get('fenetre')).edge, 3); assert.equal(M.openSpot(s, R, M.get('porte')).edge, 1);
  op(s, 'porte', 'A', 1, 100); assert.ok(M.openSpot(s, R, M.get('porte')));
});
test('dupliquer et déplacer au clavier sans chevauchement ; côté du coulissant', () => {
  const s = mk(['A', 0, 0, 400, 300]), o = op(s, 'fenetre', 'A', 0, 100), n = M.dupOpening(s, o); assert.deepEqual(M.openingWarnings(s), []); assert.ok(n);
  assert.ok(M.nudgeOpening(s, o, -10, 0)); assert.equal(o.t, 90); assert.ok(!M.nudgeOpening(s, o, 0, 10)); assert.ok(!M.nudgeOpening(s, o, 100, 0));
  const c = op(s, 'coulissante', 'A', 2, 0); assert.equal(M.slideEnd(s, c), true); c.t = 317; assert.equal(M.slideEnd(s, c), false);
});
