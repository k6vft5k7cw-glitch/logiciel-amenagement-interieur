const test = require('node:test'), assert = require('node:assert'), M = require('../js/model.js');
const plan = (items = [], pts = M.rect(0, 0, 600, 500)) => { const st = M.blank(); st.rooms.push(M.newRoom('A', 'Séjour', pts)); for (const [id, x, y, r = 0] of items) st.items.push(M.newItem(M.get(id), x, y, r)); return st; };
const warns = st => M.warnings(st).map(w => w.t);

test('contours réels : creux du canapé d’angle, tables rondes, caisson sous bureau', () => {
  assert.deepEqual(warns(plan([['angle', 300, 250], ['tablebasser', 240, 310]])), []);
  assert.equal(warns(plan([['angle', 300, 250], ['tablebasser', 380, 310]])).length, 1);
  assert.deepEqual(warns(plan([['tabler', 200, 200], ['tabler', 285, 285]])), []);
  assert.equal(warns(plan([['tabler', 200, 200], ['tabler', 270, 270]])).length, 1);
  assert.deepEqual(warns(plan([['bureau', 300, 35], ['caisson', 340, 28]])), []);
});
test('alertes : passage bouché, porte côté voisin, fenêtre cachée', () => {
  const at = (id, items) => { const st = plan(items); st.rooms.push(M.newRoom('B', 'Chambre', M.rect(0, -412, 600, 400))); st.openings.push(M.newOpening(M.get(id), st.rooms[0].id, 0, 200)); return warns(st); };
  assert.match(at('passage', [['buffet', 240, 23]])[0], /gêne/);
  assert.match(at('porte', [['buffet', 240, -35, 180]])[0], /gêne/);
  const st = plan([['armoire2', 260, 30]]); st.openings.push(M.newOpening(M.get('fenetre'), st.rooms[0].id, 0, 200)); assert.match(warns(st)[0], /Fenêtre/);
  st.items = [M.newItem(M.get('radiateur'), 260, 6)]; assert.deepEqual(warns(st), []);
});
test('un meuble adossé reste adossé quand il change de taille, d’angle ou de modèle', () => {
  const st = plan([['buffet', 300, 22.5]]), i = st.items[0]; let old = {...i};
  i.d = 60; M.refit(st, i, old); assert.equal(i.y, 30); old = {...i}; i.d = 35; M.refit(st, i, old); assert.equal(i.y, 17.5);
  old = {...i}; i.r = 90; M.refit(st, i, old); assert.equal(i.y, 80); assert.deepEqual(warns(st), []);
  const libre = plan([['buffet', 300, 250]]), k = libre.items[0], was = {...k}; k.d = 60; M.refit(libre, k, was); assert.deepEqual([k.x, k.y], [300, 250]);
});
test('aimantation : modules jointifs sur un mur incliné, angle rentrant respecté, angle choisi conservé', () => {
  const st = plan([], [[0, 0], [400, 300], [400, 700], [0, 700]]), p = M.get('bas60'), at = (t, d) => [.8 * t - .6 * d, .6 * t + .8 * d];
  const a = M.magnet(st, M.newItem(p, ...at(150, 33))); st.items.push(a); const b = M.magnet(st, M.newItem(p, ...at(216, 36)));
  assert.ok(Math.abs(Math.hypot(a.x - b.x, a.y - b.y) - 60) < .01); st.items.push(b); assert.deepEqual(warns(st), []);
  const L = plan([], [[0, 0], [300, 0], [300, 200], [600, 200], [600, 500], [0, 500]]);
  for (let x = 15; x < 590; x += 13) for (let y = 15; y < 490; y += 13) { if (!M.inside([x, y], L.rooms[0].pts)) continue; L.items = [M.magnet(L, M.newItem(M.get('buffet'), x, y))]; assert.deepEqual(warns(L), [], `${x},${y}`); }
  const s = plan([['buffet', 300, 80, 90]]); assert.ok(M.turned(s, s.items[0])); assert.equal(M.magnet(s, {...s.items[0], x: 330}, 14, true).r, 90);
});
test('copie : évite les voisins ; lampe et téléviseur posés sur leur support', () => {
  const st = plan([['buffet', 200, 22.5], ['commode', 330, 22.5]]), q = M.copySpot(st, st.items[0]); st.items.push({...M.snap(st.items[0]), id: 'copie', ...q}); assert.deepEqual(warns(st), []);
  const b = plan([['bureau', 300, 35], ['buffet', 100, 250]]), put = (id, x, y) => { const i = M.newItem(M.get(id), x, y); i.z = M.support(b, i); b.items.push(i); return i; };
  assert.equal(put('lampe', 300, 40).z, 75); assert.equal(put('tv', 100, 250).z, 80); assert.equal(put('lampe', 500, 400).z, 0); assert.deepEqual(warns(b), []);
  assert.equal(M.riders(b, b.items[0]).length, 1); assert.equal(M.support(b, b.items[0]), null);
});
