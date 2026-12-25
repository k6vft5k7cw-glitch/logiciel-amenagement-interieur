const test = require('node:test'), A = require('node:assert/strict');
const M = require('../js/model.js'), I = require('../js/import.js'), C = require('../js/catalog.js');
const one = () => { const s = M.blank(); s.rooms.push(M.newRoom('A', 'Séjour', M.rect(0, 0, 400, 300))); s.set.risk = 0; return s; };

test('métrés : sol, murs nets, plinthes', () => {
  const s = one(), r = s.rooms[0]; s.openings.push(M.newOpening(M.get('porte'), r.id, 0, 50));
  const q = M.takeoff(s, r);
  A.equal(q.floor, 12); A.ok(Math.abs(q.walls - (35 - .83 * 2.04)) < 1e-9); A.ok(Math.abs(q.skirt - 13.17) < 1e-9);
});
test('une porte mitoyenne est déduite des deux pièces', () => {
  const s = one(); s.rooms.push(M.newRoom('B', 'Chambre', M.rect(412, 0, 300, 300)));
  s.openings.push(M.newOpening(M.get('porte'), s.rooms[0].id, 1, 100));
  const [o] = M.edgeOpenings(s, s.rooms[1], 3);
  A.ok(o && !o.own); A.ok(Math.abs(o.t - (300 - 100 - 83)) < 1e-9);
  A.ok(Math.abs(M.takeoff(s, s.rooms[1]).skirt - (12 - .83)) < 1e-9);
});
test('conditionnements arrondis sur le total, avec chutes', () => {
  const s = one(); s.rooms.push(M.newRoom('B', 'Chambre', M.rect(412, 0, 400, 300)));
  const l = M.lines(s).find(l => l.fid === 'strat');
  A.equal(l.buy, Math.ceil(24 * 1.1 / 2.2)); A.equal(l.ht, M.r2(12 * 39 / 1.2));
});
test('total calculé à la main : remises, TVA, pose, honoraires', () => {
  const s = one(), r = s.rooms[0]; for (const k of ['floor', 'wall', 'ceil', 'skirt']) r[k] = '';
  s.items.push({...M.newItem(M.get('meubletv'), 200, 150), disc: 10});       // 349 TTC, pose 25 HT
  s.set.sd = {'Générique': 20}; s.set.fees = 10; s.set.ship = 60;
  const t = M.totals(s), g = M.r2(349 / 1.2 * .9 * .8);                       // 209,40
  A.equal(t.goods, g); A.equal(t.work, 25); A.equal(t.fees, M.r2((g + 25) * .1));
  A.equal(t.ht, M.r2(209.4 + 25 + 23.44 + 50));
  A.equal(t.tva, M.r2(M.r2(259.4 * .2) + 2.5 + M.r2(23.44 * .2))); A.equal(t.ttc, M.r2(t.ht + t.tva));
});
test('au mètre linéaire, gamme, prix saisi, déjà possédé', () => {
  const s = one(), d = M.newItem(M.get('dressing'), 200, 150); s.items.push(d);
  const f = () => M.lines(s).find(l => l.n.startsWith('Dressing'));
  A.equal(f().ht, M.r2(2 * 590 / 1.2)); s.set.g = 0; A.equal(f().pu, 260); d.price = 100; A.equal(f().pu, 100); d.owned = true; A.equal(f(), undefined);
});
test('la ventilation par pièce retombe sur le total des lignes', () => {
  const t = M.totals(M.template('t2')), S = o => Object.values(o).reduce((a, b) => a + b, 0);
  A.ok(Math.abs(S(t.rooms) - S(t.cats)) < .01); A.ok(t.ttc > 5000);
});
test('modèles et ameublement automatique sans conflit', () => {
  for (const k of ['t2', 'studio', 'cuisine', 'sdb']) { const s = M.template(k); A.ok(s.items.length > 3, k); A.deepEqual(M.warnings(s).map(w => w.t), [], k); }
});
test('chevauchements et altitude', () => {
  const s = one(); s.items.push(M.newItem(M.get('bas60'), 100, 100), M.newItem(M.get('haut60'), 100, 100)); A.equal(M.warnings(s).length, 0);
  s.items.push(M.newItem(M.get('bas60'), 120, 100)); A.equal(M.warnings(s).length, 1);
});
test('aimantation : dos au mur de droite', () => {
  const s = one(), i = M.newItem(M.get('commode'), 370, 150), o = M.magnet(s, i); A.equal(o.r, 90); A.equal(o.x, 400 - 45 / 2);
});
test('angles : ouvertures conservées, contour croisé refusé', () => {
  const s = one(), r = s.rooms[0]; s.openings.push(M.newOpening(M.get('porte'), r.id, 0, 250), M.newOpening(M.get('fenetre'), r.id, 2, 50));
  M.splitEdge(s, r, 0, 200); A.deepEqual(s.openings.map(o => [o.edge, o.t]), [[1, 50], [3, 50]]);
  A.ok(M.removeCorner(s, r, 1)); A.deepEqual(s.openings.map(o => [o.edge, o.t]), [[0, 250], [2, 50]]);
  A.equal(M.validRoom([[0, 0], [300, 300], [300, 0], [0, 300]]), false); A.equal(M.setLength(r, 0, 500)[1][0], 500);
});
test('import : séparateur, guillemets, prix français', () => {
  const c = I.parseCSV('\ufeffRéférence;Désignation;Prix TTC;Largeur (cm);Profondeur (cm);Hauteur (cm)\r\nA1;"Canapé ""Oslo""; gris";1 299,90 €;210;95;80\r\nA2;Sans prix;;1;1;1\r\n');
  const m = I.guess(c.head), {out, bad} = I.toProducts(c, m, {supplier: 'Test'});
  A.equal(out.length, 1); A.deepEqual(bad, [3]); A.equal(out[0].p, 1299.9); A.equal(out[0].k, 'sofa'); A.equal(out[0].w, 210); A.equal(out[0].n, 'Canapé "Oslo"; gris'); A.ok(!out[0].est);
});
test('import : nombres, dimensions en texte, mm, HT', () => {
  A.equal(I.num('1,299.50'), 1299.5); A.equal(I.num('1.299,50 €'), 1299.5); A.equal(I.num('49.9'), 49.9); A.equal(I.num('gratuit'), null);
  A.deepEqual(I.dims('L160 x P90 x H75 cm'), {w: 160, d: 90, h: 75}); A.deepEqual(I.dims('1600 x 900 x 750 mm'), {w: 160, d: 90, h: 75}); A.deepEqual(I.dims('Table ronde'), {});
  const {out} = I.toProducts({rows: [['Commode', '100', 'javascript:alert(1)']]}, {n: 0, p: 1, url: 2}, {ht: true}); A.equal(out[0].p, 120); A.equal(out[0].url, ''); A.equal(out[0].est, 1);
});
test('réimport : le prix est mis à jour, pas dupliqué', () => {
  const p = {id: 'x', p: 10}, r = I.merge([p], [{id: 'x', p: 12}, {id: 'y', p: 1}]); A.equal(r.lib.length, 2); A.equal(r.changed, 1); A.equal(r.added, 1);
});
test('catalogue : identifiants uniques', () => { const a = [...C.items, ...C.openings].map(i => i.id); A.equal(new Set(a).size, a.length); for (const s of Object.values(C.sets)) s.forEach(i => A.ok(M.get(i), i)); });
test('fichier projet : aller-retour et rejet', () => { const s = M.template('sdb'); A.deepEqual(M.sane(JSON.parse(JSON.stringify(s))), s); A.equal(M.sane({}), null); });
test('fichier projet : identifiants et prix douteux écartés', () => {
  const s = M.template('sdb'); s.items[0].id = '"><img>'; s.items[1].price = 'x'; const n = s.items.length, o = M.sane(JSON.parse(JSON.stringify(s)));
  A.equal(o.items.length, n - 1); A.ok(!('price' in o.items[0]));
});
test('formes : valides dans les 4 sens, ouvertures conservées', () => {
  for (const k of Object.keys(M.SHAPES)) for (let q = 0; q < 4; q++) {
    const s = one(), r = s.rooms[0]; s.openings.push(M.newOpening(M.get('porte'), r.id, 2, 40), M.newOpening(M.get('fenetre60'), r.id, 0, 150));
    A.ok(M.reshape(s, r, M.shape(r, k, q)), k + q); A.equal(r.pts.length, M.SHAPES[k][1].length); A.equal(s.openings.length, 2, k + q);
  }
  const s = one(), r = s.rooms[0]; M.reshape(s, r, M.shape(r, 'L')); A.ok(Math.abs(M.area(r.pts) - 12 * (1 - .45 * .45)) < .1);
});
