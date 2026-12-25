/* Recalcul indépendant du chiffrage : n'utilise ni lines(), ni totals(), ni takeoff(). */
const test = require('node:test'), A = require('node:assert/strict');
const M = require('../js/model.js'), C = require('../js/catalog.js');
const R = v => Math.floor(Number((v * 100).toFixed(5)) + .5) / 100;
const REDUIT = ['toilet', 'basin', 'bath', 'shower', 'radiator', 'stove', 'partition'];
function recalcul(st) {
  const S = st.set, G = {}, rooms = {};
  const poly = p => { let a = 0, l = 0; p.forEach(([x, y], i) => { const [X, Y] = p[(i + 1) % p.length]; a += x * Y - X * y; l += Math.sqrt((x - X) ** 2 + (y - Y) ** 2); }); return [Math.abs(a) / 20000, l]; };
  const add = (k, o, q, r) => { G[k] ??= {...o, q: 0, r: {}}; G[k].q += q; G[k].r[r] = (G[k].r[r] || 0) + q; };
  for (const i of [...st.items, ...st.openings]) {
    if (i.owned || i.p.k === 'gap' && !i.price) continue;
    const pu = i.price ?? (i.p.g ? i.p.g[i.g ?? S.g] : i.p.p), lab = i.lab ?? i.p.lab ?? 0, room = i.room || st.rooms.find(r => M.inside([i.x, i.y], r.pts))?.id || '-';
    add(['i', i.p.id, i.p.open && i.p.w, i.p.open && i.p.h, pu, i.disc || 0, i.price == null ? i.g ?? S.g : 'x', lab, i.lab == null].join(), {pu, s: i.p.s, d: i.disc || 0, lab, tf: i.p.open || REDUIT.includes(i.p.k) ? S.vatF : 20, tp: S.vatP}, i.p.u === 'ml' ? i.w / 100 : 1, room);
  }
  for (const r of st.rooms) {
    const [a, l] = poly(r.pts); let trous = 0, portes = 0;
    for (const o of st.openings) {
      let ici = o.room === r.id;
      if (!ici) { const e = M.edge(st.rooms.find(x => x.id === o.room), o.edge), m = o.t + o.p.w / 2; ici = M.inside([0, 1].map(k => e.a[k] + e.u[k] * m - e.n[k] * 13), r.pts); }
      if (ici) { trous += o.p.w * Math.max(0, Math.min(o.p.h, r.h - o.p.z)); if (!o.p.z) portes += o.p.w; }
    }
    for (const [k, q] of Object.entries({floor: a, ceil: a, wall: (l * r.h - trous) / 1e4, skirt: (l - portes) / 100})) {
      const f = C.finishes.find(f => f.id === r[k]); if (f && !r.own?.[k]) add('f' + f.id, {pu: S.fp[f.id] ?? f.p, s: f.s, d: 0, lab: S.fl?.[f.id] ?? f.lab, pack: f.pack, tf: S.vatF, tp: S.vatP}, q, r.id);
    }
  }
  for (const x of st.extras || []) add('x' + x.id, {pu: x.pu, net: 1, lab: x.lab, tf: x.vat ?? S.vatF, tp: x.vat ?? S.vatP}, x.qty, x.room || '-');
  let g = 0, w = 0; const B = {};
  for (const l of Object.values(G)) {
    const n = l.pack ? Math.ceil(l.q * (1 + S.waste / 100) / l.pack - 1e-9) : l.q;
    const ht = R(n * l.pu / 1.2 * (l.net ? 1 : (1 - l.d / 100) * (1 - (S.sd[l.s] || 0) / 100) * (1 - S.disc / 100))), p = S.labour ? R(l.q * l.lab) : 0;
    g += ht; w += p; B[l.tf] = (B[l.tf] || 0) + ht; B[l.tp] = (B[l.tp] || 0) + p;
    for (const r in l.r) rooms[r] = (rooms[r] || 0) + (ht * (1 + l.tf / 100) + p * (1 + l.tp / 100)) * l.r[r] / l.q;
  }
  const fees = R(R(g + w) * S.fees / 100), ship = R(S.ship / 1.2); let risk = 0;
  for (const t in B) { const a = R(R(B[t]) * S.risk / 100); risk += a; B[t] += a; }
  B[20] = (B[20] || 0) + fees + ship; const ht = R(g + w + fees + risk + ship);
  return {goods: R(g), work: R(w), fees, risk: R(risk), ship, ht, ttc: R(ht + Object.entries(B).reduce((s, [t, b]) => s + R(R(b) * t / 100), 0)), rooms};
}
function meme(st, nom) {
  const a = recalcul(st), b = M.totals(st);
  for (const k of ['goods', 'work', 'fees', 'risk', 'ship', 'ht', 'ttc']) A.ok(Math.abs(a[k] - b[k]) < .005, `${nom} ${k} : ${a[k]} attendu, ${b[k]} obtenu`);
  for (const r of new Set([...Object.keys(a.rooms), ...Object.keys(b.rooms)])) A.ok(Math.abs((a.rooms[r] || 0) - (b.rooms[r] || 0)) < .01, `${nom} pièce ${r}`);
}
const piece = (...r) => { const s = M.blank(); s.rooms.push(M.newRoom('A', 'Autre', M.rect(...r))); return s; };

test('recalcul indépendant : modèles, réglages, taux', () => {
  for (const k of ['studio', 't2', 'cuisine', 'sdb']) {
    const s = M.template(k); meme(s, k);
    Object.assign(s.set, {g: 2, disc: 7, sd: {'Générique': 12}, fees: 9, risk: 8, ship: 149, waste: 13, vatP: 5.5, fp: {blanc: 51.9}, fl: {blanc: 17.3, strat: 0}});
    s.items[0].disc = 15; s.items[1].price = 123.45; s.items[2].owned = true; s.items[3].g = 0; s.items[0].lab = 77.7; s.openings[0].lab = 0; s.rooms[0].own = {floor: 1};
    s.extras = [{id: 'a', n: 'Électricité', room: s.rooms[0].id, qty: 7, u: 'point', pu: 18, lab: 63.5, vat: 10}, {id: 'b', n: 'Ragréage', room: '', qty: 12.4, u: 'm²', pu: 0, lab: 21}];
    meme(s, k + ' réglé'); s.set.vatF = 10; s.set.vatP = 10; meme(s, k + ' 10 %'); s.set.labour = false; meme(s, k + ' sans pose');
  }
});
test('recalcul indépendant : toutes les formes, faïence et mètre linéaire', () => {
  for (const k of Object.keys(M.SHAPES)) for (const q of [0, 1]) {
    const s = piece(0, 0, 500, 400), r = s.rooms[0]; r.wall = 'faience'; A.ok(M.reshape(s, r, M.shape(r, k, q)));
    s.openings.push(M.newOpening(M.get('porte'), r.id, 0, 10)); s.items.push({...M.newItem(M.get('dressing'), 200, 200), w: 237}); meme(s, k + q);
  }
});
test('arrondi au centime exact', () => { A.equal(M.r2(299.025), 299.03); A.equal(M.r2(4.145), 4.15); A.equal(M.r2(1.005), 1.01); A.equal(M.r2(2), 2); });
test('TVA réduite réservée à ce qui est incorporé', () => {
  const s = piece(0, 0, 400, 300); s.set.vatF = 10; for (const id of ['canape3', 'frigo', 'wc']) s.items.push(M.newItem(M.get(id), 200, 150));
  const v = n => M.lines(s).find(l => l.ids.includes(s.items[n].id)).vat; A.deepEqual([v(0), v(1), v(2)], [20, 20, 10]);
});
test('ouvertures de tailles différentes : lignes séparées', () => {
  const s = piece(0, 0, 600, 300), a = M.newOpening(M.get('fenetre'), s.rooms[0].id, 0, 0), b = M.newOpening(M.get('fenetre'), s.rooms[0].id, 0, 200); b.p.w = 240; s.openings.push(a, b);
  A.deepEqual(M.lines(s).filter(l => l.c === 'Ouvertures').map(l => l.n).sort(), ['Fenêtre 120 × 125', 'Fenêtre 120 × 125 (240 × 125 cm)']);
});
test('revêtement existant, prix et pose modifiés', () => {
  const s = piece(0, 0, 400, 300), l = () => M.lines(s).find(l => l.fid === 'strat'); s.set.fl = {strat: 5}; s.set.fp = {strat: 10};
  A.equal(l().labHt, 60); A.equal(l().pu, 10); A.equal(l().labSrc, 'man'); s.rooms[0].own = {floor: 1}; A.equal(l(), undefined);
});
test('postes libres : suggestions sans prix, pièce supprimée, hors remise', () => {
  const s = piece(0, 0, 400, 300), i = M.WORKS.findIndex(w => w[2] === 'floor'), x = M.newExtra(s, i); A.equal(x.qty, 12); A.equal(x.pu + x.lab, 0); s.extras = [x];
  let t = M.totals(s); A.equal(t.todo, 1); A.ok(t.L.find(l => l.xid === x.id).todo);
  x.pu = 12; x.room = 'disparue'; s.set.disc = 50; t = M.totals(s); A.equal(t.todo, 0); A.equal(t.L.find(l => l.xid).ht, 120); A.ok(t.rooms['-'] > 0);
  x.qty = 0; A.ok(Number.isFinite(M.totals(s).rooms['-'])); M.WORKS.forEach((_, i) => A.ok(M.newExtra(s, i).qty > 0));
});
test('part indicative : la pose générique compte, fournisseur au nom piégé', () => {
  const s = M.template('sdb'); [...s.items, ...s.openings].forEach(i => i.price = 100); C.finishes.forEach(f => s.set.fp[f.id] = 30);
  const t = M.totals(s); A.ok(t.ind > 1000); A.equal(t.ind, t.indLab); s.items[0].p.s = 'constructor'; A.ok(M.totals(s).ttc > 0);
});
