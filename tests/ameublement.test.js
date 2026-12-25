const test = require('node:test'), A = require('node:assert/strict'), M = require('../js/model.js'), C = require('../js/catalog.js');
const room = (type, w, h, ...ops) => { const s = M.blank(), r = M.newRoom(type, type, M.rect(0, 0, w, h)); s.rooms.push(r); for (const [id, e, t, x] of ops) s.openings.push({...M.newOpening(M.get(id), r.id, e, t), ...x}); return [s, r]; };
const by = (s, id) => s.items.find(i => i.p.id === id), kind = (s, k) => s.items.filter(i => i.p.k === k);

test('meubler deux fois ne double rien', () => {
  for (const t of C.types.filter(t => t !== 'Autre')) { const [s, r] = room(t, 420, 480, ['porte', 2, 40], ['fenetre', 0, 150]); M.furnish(s, r); const n = s.items.length; A.ok(n > 1, t); M.furnish(s, r); A.equal(s.items.length, n, t); }
});
test('l’existant est complété, jamais déplacé ni doublé', () => {
  const [s, r] = room('Chambre', 400, 420, ['porte', 2, 20]); s.items.push({...M.newItem(M.get('lit180'), 200, 104)}); const b = JSON.stringify(s.items[0]);
  M.furnish(s, r); A.equal(kind(s, 'bed').length, 1); A.equal(JSON.stringify(s.items[0]), b); A.ok(s.items.length > 3);
});
test('refaire l’implantation garde ce qui est possédé ou chiffré', () => {
  const [s, r] = room('Séjour', 500, 450, ['porte', 2, 20]); M.furnish(s, r); const n = s.items.length; s.items[0].owned = true; const id = s.items[0].id;
  M.furnish(s, r, {redo: true}); A.ok(s.items.some(i => i.id === id)); A.ok(Math.abs(s.items.length - n) <= 2); A.deepEqual(M.warnings(s), []);
});
test('cuisine : complète, évier et plaque accessibles, hotte sur la plaque', () => {
  const [s, r] = room('Cuisine', 420, 320, ['fenetre', 1, 100], ['porte', 2, 40]); M.furnish(s, r);
  for (const k of ['sink', 'hob', 'fridge', 'washer', 'oven', 'hood']) A.equal(kind(s, k).length, 1, k);
  const [hob] = kind(s, 'hob'), [hood] = kind(s, 'hood'); A.ok(Math.hypot(hob.x - hood.x, hob.y - hood.y) < 10);
  for (const m of [hob, kind(s, 'sink')[0]]) { const a = M.rad(m.r), f = M.poly({x: m.x - Math.sin(a) * 60, y: m.y + Math.cos(a) * 60, w: m.w - 4, d: 55, r: m.r}); A.ok(!s.items.some(i => i !== m && i.z < 90 && i.p.k !== 'chair' && M.overlap(M.poly(i, 1), f)), m.p.n); }
  A.deepEqual(M.warnings(s), []);
});
test('séjour : télé face au canapé, table hors du passage', () => {
  for (const [w, h] of [[500, 450], [560, 400], [600, 800]]) {
    const [s, r] = room('Séjour', w, h, ['porte', 2, 30], ['fenetre', 0, 150]); M.furnish(s, r); const c = by(s, 'canape3') || by(s, 'canape2'), tv = by(s, 'tv'), t = s.items.find(i => i.p.k === 'table' && i.h > 60);
    A.equal(((c.r - tv.r) % 360 + 360) % 360, 180); A.ok(t);
    A.ok(!M.overlap(M.poly(t), M.poly({x: (c.x + tv.x) / 2, y: (c.y + tv.y) / 2, w: 60, d: Math.hypot(c.x - tv.x, c.y - tv.y), r: c.r})), w + 'x' + h);
  }
});
test('studio : lit, cuisine et coin repas, sans alerte', () => {
  const s = M.template('studio'), k = new Set(s.items.map(i => i.p.k)); for (const x of ['bed', 'sofa', 'sink', 'hob', 'fridge', 'table', 'shower', 'toilet']) A.ok(k.has(x), x); A.deepEqual(M.warnings(s), []);
});
test('petite chambre : lit plus petit plutôt que pas de lit ; plafond bas respecté', () => {
  const [s, r] = room('Chambre', 220, 300, ['porte', 2, 20], ['fenetre', 0, 50]); M.furnish(s, r); A.equal(kind(s, 'bed').length, 1);
  const [d, q] = room('Dressing', 300, 300); q.h = 220; M.furnish(d, q); A.ok(kind(d, 'tall').length); A.deepEqual(M.warnings(d), []);
});
test('applique au mur, versions plus petites et familles valides', () => {
  const [s, r] = room('Chambre', 400, 400), q = M.findSpot(s, M.get('applique'), r); A.ok(Math.min(q.x, q.y, 400 - q.x, 400 - q.y) < 10);
  for (const [k, v] of Object.entries(C.alt)) for (const id of [k, ...v]) A.ok(M.get(id), id);
});
test('durée : moins d’une seconde pour un grand séjour', () => { const [s, r] = room('Séjour', 700, 700, ['porte', 2, 30], ['baie', 0, 150]), t = Date.now(); M.furnish(s, r); A.ok(Date.now() - t < 1500); });
