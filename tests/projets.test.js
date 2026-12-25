const {test} = require('node:test'), A = require('node:assert'), M = require('../js/model.js');
const X = '"><img src=x onerror=alert(1)>', open = f => { const o = JSON.parse(JSON.stringify(M.template('t2'))); f(o); const s = M.sane(JSON.parse(JSON.stringify(o))); if (s) { M.totals(s); M.warnings(s); } return s; };

test('projet : aller-retour identique pour chaque modèle', () => { for (const k of ['t2', 'studio', 'cuisine', 'sdb', 'vide']) { const s = JSON.parse(JSON.stringify(M.template(k))); A.deepEqual(JSON.parse(JSON.stringify(M.sane(s))), s); } });
test('projet : aucun balisage hors des champs de texte', () => {
  const s = open(o => { o.rooms[0].pts[0][2] = X; o.rooms[0].floor = X; o.rooms[0].type = X; o.rooms[0].shape = X; for (const i of o.items) Object.assign(i, {col: X, autre: X, p: {...i.p, src: X, k: X, u: X, date: X}}); o.set.g = X; o.set.neuf = X; });
  const walk = (v, k) => { if (typeof v === 'string') A.ok(k === 'date' || !v.includes('<'), k); else if (v && typeof v === 'object') Object.entries(v).forEach(([k, x]) => walk(x, k)); }; walk(s);
  A.equal(s.rooms[0].pts[0].length, 2); A.equal(s.items[0].p.src, 'man'); A.ok(s.items.length);
});
test('projet : produits invalides écartés sans bloquer', () => { A.equal(open(o => o.items.forEach(i => { i.p = 'abc'; })).items.length, 0); A.equal(open(o => { o.items = [null, 4, {}]; }).items.length, 0); A.equal(M.sane([]), null); A.equal(M.sane(null), null); });
test('projet : valeurs bornées', () => {
  let n; const s = open(o => { n = o.items.length; o.items[0].w = 1e12; o.items[1].price = -5000; o.items[2].x = 1e300; Object.assign(o.set, {vatF: -900, risk: 1e9, waste: -500, budget: 'x'}); o.items[3].id = o.items[4].id; o.items[5].p.s = 'constructor'; o.items[6].p.c = '__proto__'; });
  A.equal(s.items[0].w, 2000); A.equal(s.items[1].price, 0); A.equal(s.items.length, n - 1); A.equal(s.set.vatF, 0); A.equal(s.set.risk, 100); A.equal(s.set.budget, 25000); A.equal(new Set(s.items.map(i => i.id)).size, n - 1);
  const t = M.totals(s); A.ok(t.ttc > 0 && Number.isFinite(t.ttc)); for (const v of [...Object.values(t.sup), ...Object.values(t.cats)]) A.ok(Number.isFinite(v));
});
test('projet : revêtements importés et postes libres contrôlés', () => {
  const f = {id: 'imp-a', n: 'Chêne', s: 'Moi', use: 'floor', p: 30, pack: 2, pn: 'paquet', lab: 10, tex: 'wood', col: '#aabbcc', src: 'imp'};
  const s = open(o => { o.fins = {'imp-a': f, x: {...f, id: 'y'}, z: {...f, id: 'z', col: X, tex: X}}; o.rooms[0].floor = 'imp-a'; o.rooms[1].own = {floor: 1, x: X}; o.extras = [{id: 'e1', n: 'Électricité', room: 'nope', qty: 2, u: 'u', pu: 100, lab: 50, vat: 7}, 3]; });
  A.deepEqual(s.fins['imp-a'], f); A.equal(s.fins.x, undefined); A.equal(s.fins.z.col, '#d9d6d2'); A.equal(s.rooms[0].floor, 'imp-a'); A.deepEqual(s.rooms[1].own, {floor: 1}); A.equal(s.extras.length, 1); A.equal(s.extras[0].vat, undefined);
});
