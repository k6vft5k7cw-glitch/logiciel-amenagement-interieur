const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), os = require('node:os'), path = require('node:path'), zlib = require('node:zlib');
const lib = import('../scripts/catalogues.mjs');
/* Flux fictif, dans la forme de ceux d'Awin */
const HEAD = 'aw_deep_link,product_name,merchant_product_id,merchant_category,search_price,currency,in_stock,merchant_name,dimensions';
const row = (ref, n, p, o = {}) => `https://www.awin1.com/pclick.php?p=${ref},"${n}",${ref},${o.c || 'Mobilier'},${p},${o.cur || 'EUR'},${o.st ?? 1},Enseigne test,"${o.d ?? 'L210 x P90 x H85 cm'}"`;
const feed = (n, k = 1) => [HEAD, ...Array.from({length: n}, (_, i) => row('C' + i, `Canapé modèle ${i}`, (500 + i) * k))].join('\n');
const D = '01/01/2027', cat = async (old, text, now) => { const {products, update} = await lib; return update(old, products(text, 'Enseigne test', D).out, {id: 'enseigne-test', s: 'Enseigne test', date: D, now}); };

test('liste des flux : noms, doublons, lignes mal écrites', async () => {
  const {sources} = await lib, {out, bad} = sources('Ma Déco = https://a.fr/x?k=1&b=2\n\n# note\nMa deco=https://b.fr\nsans adresse\nBrico = http://pas-sur.fr\nBrico=https://c.fr/f.csv');
  assert.deepEqual(out.map(s => [s.id, s.s, s.url]), [['ma-deco', 'Ma Déco', 'https://a.fr/x?k=1&b=2'], ['brico', 'Brico', 'https://c.fr/f.csv']]); assert.equal(bad, 3);
});
test('contenu brut, gzip et zip', async () => {
  const {unpack} = await lib, t = 'nom;prix\nCanapé;10', raw = Buffer.from(t); assert.equal(unpack(raw), t); assert.equal(unpack(zlib.gzipSync(raw)), t); assert.equal(unpack(Buffer.from(t, 'latin1')), t);
  const d = zlib.deflateRawSync(raw), h = Buffer.alloc(30), c = Buffer.alloc(46), e = Buffer.alloc(22); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(8, 8); h.writeUInt16LE(1, 26);
  c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(8, 10); c.writeUInt32LE(d.length, 20); c.writeUInt32LE(raw.length, 24); c.writeUInt16LE(1, 28); e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(1, 10); e.writeUInt32LE(31 + d.length, 16);
  assert.equal(unpack(Buffer.concat([h, Buffer.from('a'), d, c, Buffer.from('a'), e])), t);
});
test('tri du flux : hors stock, autre devise, prix nul et hors sujet écartés', async () => {
  const {products} = await lib, r = products([HEAD, row('1', 'Canapé 3 places', 599), row('2', 'Fauteuil', 199, {st: 0}), row('3', 'Table basse', 99, {cur: 'GBP'}), row('4', 'Lit 160', 0), row('5', 'Tee-shirt coton', 12, {c: 'Mode', d: ''}), row('6', 'Parquet chêne massif', 45, {d: ''})].join('\n'), 'Enseigne test', D);
  assert.deepEqual(r.out.map(p => p.ref), ['1', '6']); assert.equal(r.out[0].w, 210); assert.match(r.out[0].url, /^https:\/\/www\.awin1/); assert.throws(() => products('a,b\n1,2', 'x', D), /introuvables/);
});
test('semaine suivante : prix, nouveautés et disparitions suivis', async () => {
  const a = await cat(null, feed(30), 1e12); assert.equal(a.cat.items.length, 30); assert.equal(a.added, 30);
  const b = await cat(a.cat, feed(30).replace(',500,', ',520,').replace(row('C1', 'Canapé modèle 1', 501), row('N1', 'Canapé neuf', 700)), 1e12 + 6e8);
  assert.deepEqual([b.up, b.added, b.lost, b.ok], [1, 1, 1, true]); assert.equal(b.cat.items.find(p => p.ref === 'C0').p, 520); assert.deepEqual(Object.keys(b.cat.gone), ['imp:enseigne test:c1']);
  const c = await cat(b.cat, feed(30), 1e12 + 12e8); assert.equal('imp:enseigne test:c1' in c.cat.gone, false);
});
test('saut de prix : gardé en attente, accepté s’il se confirme', async () => {
  const a = await cat(null, feed(30)), jump = feed(30).replace(',510,', ',51,'), b = await cat(a.cat, jump), p = x => x.cat.items.find(q => q.ref === 'C10').p; assert.equal(p(b), 510); assert.match(b.notes.join(), /1 prix en attente/); assert.equal(p(await cat(b.cat, jump)), 51); assert.equal(p(await cat(b.cat, feed(30))), 510);
});
test('flux presque vide : ancien catalogue gardé jusqu’à confirmation', async () => {
  const a = await cat(null, feed(40)), b = await cat(a.cat, feed(5)); assert.equal(b.ok, false); assert.equal(b.cat.items.length, 40); const c = await cat(b.cat, feed(5)); assert.equal(c.ok, true); assert.equal(c.cat.items.length, 5);
});
test('choix borné, varié et stable', async () => {
  const {choose, products} = await lib, L = products([feed(80), ...Array.from({length: 20}, (_, i) => row('T' + i, `Chaise ${i}`, 50 + i, {d: 'L45 x P50 x H80 cm'}))].join('\n'), 'x', D).out, a = choose(L, new Set(), 30);
  assert.equal(a.length, 30); assert.equal(a.filter(p => p.k === 'chair').length, 15); const b = choose(L.slice().reverse(), new Map(a.map(p => [p.id, p])), 30); assert.deepEqual(new Set(b.map(p => p.id)), new Set(a.map(p => p.id)));
});
test('passage complet : une panne n’efface rien et aucune clé ne fuit', async () => {
  const {run} = await lib, dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cat-')), KEY = 'cle-secrete-123', list = `A = https://a.fr/${KEY}\nB = https://b.fr/${KEY}`;
  try {
    await run(dir, list, async () => Buffer.from(feed(25))); const r = await run(dir, list, async u => { if (u.includes('b.fr')) throw Error('échec sur ' + u); return zlib.gzipSync(Buffer.from(feed(26))); });
    assert.deepEqual(r.list.map(x => [x.id, x.n, x.ok]), [['a', 26, true], ['b', 25, false]]); for (const f of fs.readdirSync(dir)) assert.equal(fs.readFileSync(path.join(dir, f), 'utf8').includes(KEY), false); assert.equal(r.log.join().includes(KEY), false);
    await run(dir, 'A = https://a.fr/x', async () => Buffer.from(feed(25))); assert.deepEqual(fs.readdirSync(dir).sort(), ['a.json', 'index.json']);
  } finally { fs.rmSync(dir, {recursive: true}); }
});
