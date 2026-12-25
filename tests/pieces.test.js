const {test} = require('node:test'), A = require('node:assert/strict'), M = require('../js/model.js');
const plan = (...r) => { const st = M.blank(); r.forEach((q, i) => st.rooms.push(M.newRoom('Pièce ' + (i + 1), 'Autre', M.rect(...q)))); return st; };

test('déplacer un mur ou saisir sa longueur garde tous les angles', () => {
  for (const k in M.SHAPES) for (let turn = 0; turn < 4; turn++) {
    const o = {pts: M.rect(0, 0, 500, 400)}; o.pts = M.shape(o, k, turn); const E = M.edges(o);
    E.forEach((e, i) => {
      for (const pts of [M.moveWall(o, i, 20), M.setLength(o, i, e.len + 20)]) { A.ok(pts, k + turn + i); M.edges({pts}).forEach((g, x) => A.ok(Math.abs(g.u[0] * E[x].u[1] - g.u[1] * E[x].u[0]) < 1e-6 && g.u[0] * E[x].u[0] + g.u[1] * E[x].u[1] > 0, k + turn + i)); }
      A.ok(Math.abs(M.edge({pts: M.setLength(o, i, e.len + 20)}, i).len - e.len - 20) < 1e-6);
    });
  }
});
test('un angle ne se pose pas contre un autre mur', () => {
  const p = [[0, 0], [500, 0], [500, 220], [0, 300], [275, 400], [0, 400]]; A.equal(M.validRoom(p, true), false); A.equal(M.validRoom(p), true);
});
test('diviser une pièce', () => {
  const st = plan([0, 0, 500, 400]), R = st.rooms[0]; st.openings.push(M.newOpening(M.get('porte'), R.id, 0, 20), M.newOpening(M.get('porte'), R.id, 0, 380));
  const N = M.split(st, M.cut(st, [300, 150], [300, 250])); A.equal(st.rooms.length, 2); A.equal(R.name, 'Pièce 1'); A.equal(N.name, 'Pièce 2');
  A.ok(Math.abs(M.area(R.pts) + M.area(N.pts) - (500 - M.T) * 400 / 1e4) < 1e-9); A.equal(M.overlapArea(R.pts, N.pts), 0);
  A.equal(st.openings[0].room, R.id); A.equal(st.openings[1].room, N.id);
  st.openings.forEach((o, i) => { const e = M.edge(st.rooms.find(r => r.id === o.room), o.edge); A.ok(Math.abs(e.a[0] + e.u[0] * o.t - [20, 380][i]) < 1); });
});
test('diviser un L dans le prolongement de son mur rentrant', () => {
  const st = plan([0, 0, 500, 400]), R = st.rooms[0]; R.pts = M.shape(R, 'L'); A.ok(M.split(st, M.cut(st, [275, 60], [275, 160])));
  A.deepEqual(st.rooms.map(r => r.pts.length), [4, 4]); A.equal(M.cut(st, [900, 0], [900, 50]), null);
  A.equal(M.split(st, M.cut(st, [4, 60], [4, 160])), null); A.equal(st.rooms.length, 2);
});
test('pièces superposées signalées, pièces accolées non', () => {
  A.equal(M.roomWarnings(plan([0, 0, 300, 300], [312, 0, 300, 300])).length, 0); A.equal(M.roomWarnings(plan([0, 0, 300, 300], [250, 0, 300, 300])).length, 1);
  A.equal(M.overlapArea(M.rect(0, 0, 300, 300), M.rect(250, 0, 300, 300)), 15000); A.equal(M.roomWarnings(M.template('t2')).length, 0);
});
test('murs mitoyens solidaires de proche en proche', () => {
  const st = M.template('t2'), [s, c, e] = st.rooms, g = M.facing(st, c, 0); A.deepEqual(new Set(g.map(w => w.room.id)), new Set([c.id, s.id, e.id]));
});
