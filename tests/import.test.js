const test = require('node:test'), A = require('node:assert/strict'), Z = require('node:zlib');
const I = require('../js/import.js'), X = require('../js/xlsx.js');
const imp = (t, o = {}) => { const c = I.parseCSV(t), m = I.guess(c.head); return I.toProducts(c, m, {supplier: 'Test', unit: I.unitOf(c, m), ht: I.isHT(c.head[m.p] || ''), ...o}); };
const first = (t, o) => imp(t, o).out[0];

test('prix : milliers, décimales, euros suivis des centimes, premier de deux prix', () => {
  const T = {'1 299,00 €': 1299, '1\u202f299,50': 1299.5, '1,299.00': 1299, '1.299,00': 1299, '1,299': 1299, '1.299 €': 1299, '49€90': 49.9, '49 € 90': 49.9, '1 299,00 € / 1 499,00 €': 1299, '99,90 € (dont 2,10 €)': 99.9, '3 pour 100': 3, '-5': -5, '0,125': .125, '1 234 567': 1234567, 'sur devis': null};
  for (const k in T) A.equal(I.num(k), T[k], k); A.equal(I.num(1299.125), 1299.125);
  A.deepEqual(imp('Nom;Prix\nVis;12,125\nTable;99,90').out.map(p => p.p), [12.13, 99.9]);           // la colonne utilise la virgule décimale
  A.deepEqual(imp('Nom\tPrix\nA\t1,299\nB\t99.90').out.map(p => p.p), [1299, 99.9]);
});
test('colonnes : HT et mm collés par un souligné, longueur et largeur, prix barré, référence abrégée', () => {
  const p = first('Réf.;designation;prix_ht;largeur_mm;profondeur_mm;hauteur_mm\nA1;Table;100;1600;900;750'); A.deepEqual([p.ref, p.p, p.w, p.d, p.h], ['A1', 120, 160, 90, 75]);
  const q = first('Nom;Prix barré;Prix promo;Longueur;Largeur;Hauteur\nTable;200;150;180;90;75'); A.deepEqual([q.p, q.w, q.d], [150, 180, 90]);
  A.equal(first('Nom;Prix HT;Prix TTC\nTable;100;120').p, 120);
  A.equal(first('Nom;Prix;Largeur;Profondeur;Hauteur\nTable;10;1600;900;750').w, 160);                 // mm déduits de l'ordre de grandeur
});
test('dimensions en texte et unités écrites dans la cellule', () => {
  for (const t of ['L160 x P90 x H75 cm', '160L x 90P x 75H', '(L)160 x (P)90 x (H)75 cm', 'L.160 x l.90 x H.75', 'Longueur 160 x Largeur 90 x Hauteur 75 cm', '1600x900x750 mm', 'L 1 600 x P 900 x H 750 mm']) A.deepEqual({...I.dims(t)}, {...{w: 160, d: 90, h: 75}}, t);
  A.deepEqual(I.dims('Ø 80 x H 45 cm'), {w: 80, d: 80, h: 45});
  A.deepEqual(['1200 mm', '1,2 m', '120', '120/160 cm'].map(w => first(`Nom;Prix;Largeur;Profondeur;Hauteur\nArmoire;10;${w};60;200`).w), [120, 120, 120, 120]);
  const l = first('Nom;Prix\nLit 200x160;10'); A.deepEqual([l.w, l.d], [160, 200]);
});
test('fichiers difficiles : sep=, titre, sans en-tête, guillemet non fermé, retours chariot seuls', () => {
  const n = t => imp(t).out.map(p => [p.n, p.p]);
  A.deepEqual(n('sep=;\nNom;Prix\nTable;10'), [['Table', 10]]); A.deepEqual(n('TARIF 2026;;\n\nRéférence;Désignation;Prix TTC\nA1;Table;100'), [['Table', 100]]);
  A.deepEqual(n('Nom;Prix\rTable;10\rChaise;20'), [['Table', 10], ['Chaise', 20]]); A.deepEqual(n('Nom;Prix\n"Table;10\nChaise "Zen";5\n"Lit ""Duo""";9'), [['"Table', 10], ['Chaise "Zen"', 5], ['Lit "Duo"', 9]]);
  A.deepEqual(I.parseCSV('Table;10,50\nChaise;20').head, ['Colonne 1', 'Colonne 2']); A.deepEqual(imp('Titre;;\nNom;Prix\nA;\nB;5').bad, [3]);
});
test('doublons : EAN abîmés, variantes sans référence, ligne répétée', () => {
  const r = imp('EAN;Nom;Couleur;Prix\n3,60E+12;Table;;10\n3,60E+12;Chaise;;20\n;Lit;gris;5\n;Lit;bleu;7\n;Lit;bleu;7'); A.equal(I.merge([], r.out).lib.length, 4); A.equal(r.dup, 1); A.equal(r.sus.length, 2); A.deepEqual(r.out.slice(2).map(p => p.n), ['Lit, gris', 'Lit, bleu']);
});
test('revêtements et ouvertures', () => {
  const r = imp('Réf;Désignation;Prix TTC;m2 par paquet\nS1;Parquet chêne;60;2,2\nS2;Peinture murale blanc mat 10 L;59;\nS3;Plinthe MDF 2,40 m;9;\nS4;Porte intérieure 83 cm;149;\nS5;Fenêtre PVC H.135 x l.120 cm;300;\nS6;Porte-manteau;20;\nS7;Colle carrelage;12;').out;
  A.deepEqual(r.map(p => p.use || p.k), ['floor', 'wall', 'skirt', 'door', 'window', 'box', 'box']);
  A.deepEqual(r.slice(0, 3).map(p => [p.p, p.pack]), [[60, 2.2], [59, 50], [9, 2.4]]); for (const p of r.slice(0, 3)) A.match(p.id, /^[\w-]+$/), A.match(p.col, /^#[\da-f]{6}$/);
  A.ok(r[3].open && r[3].w === 83 && r[3].lab > 0); A.deepEqual([r[4].w, r[4].h, r[4].open], [120, 135, 1]);
  const m = first('Nom;Prix TTC le m²;Conditionnement\nCarrelage beige;25;1,44'); A.deepEqual([m.p, m.pack], [36, 1.44]);
  A.equal(first('Nom;Prix TTC le m²\nPeinture murale 10 L;59').pack, 50);
  A.equal(first('Nom;Prix\nRéf inconnue Milano;30', {type: 'floor'}).use, 'floor');
});
test('réimport : corrections et fournisseur conservés, prix mis à jour', () => {
  const v1 = imp('Réf;Nom;Prix\nL1;Lit;300').out, fix = {...v1[0], w: 180, d: 210, ed: 1}; delete fix.est;
  const r = I.merge([fix], imp('Réf;Nom;Prix\nL1;Lit;320', {supplier: 'TEST'}).out); A.equal(r.lib.length, 1); A.deepEqual([r.lib[0].w, r.lib[0].p, r.lib[0].s, r.lib[0].est, r.changed], [180, 320, 'Test', undefined, 1]);
});
test('valeurs douteuses signalées', () => { A.equal(imp('Nom;Prix;Largeur;Profondeur;Hauteur\nTable;0;160;90;75\nBuffet;99000;100;45;80\nCommode;10;900;90;75\nChaise;50;45;50;80').sus.length, 3); });
/* petit classeur fabriqué à la main : ZIP + XML */
function zip(files) {
  const L = [], C = []; let at = 0;
  for (const [n, t] of Object.entries(files)) { const d = Z.deflateRawSync(t), h = Buffer.alloc(30), c = Buffer.alloc(46), N = Buffer.from(n), T = Buffer.byteLength(t); h.writeUInt32LE(0x04034b50); h.writeUInt16LE(8, 8); h.writeUInt32LE(d.length, 18); h.writeUInt32LE(T, 22); h.writeUInt16LE(N.length, 26); c.writeUInt32LE(0x02014b50); c.writeUInt16LE(8, 10); c.writeUInt32LE(d.length, 20); c.writeUInt32LE(T, 24); c.writeUInt16LE(N.length, 28); c.writeUInt32LE(at, 42); L.push(h, N, d); C.push(c, N); at += 30 + N.length + d.length; }
  const D = Buffer.concat(C), e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50); e.writeUInt16LE(C.length / 2, 10); e.writeUInt32LE(D.length, 12); e.writeUInt32LE(at, 16); const b = Buffer.concat([...L, D, e]); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length);
}
test('classeur Excel', async () => {
  const [s] = await X.parse(zip({'xl/workbook.xml': '<workbook><sheets><sheet name="Tarif &amp; co" sheetId="1" r:id="rId1"/><sheet name="x" state="hidden" r:id="rId2"/></sheets></workbook>', 'xl/_rels/workbook.xml.rels': '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>', 'xl/sharedStrings.xml': '<sst><si><t>Nom</t></si><si><t>Prix HT</t></si><si><r><t>Table </t></r><r><t xml:space="preserve">&lt;été&gt;</t></r></si></sst>',
    'xl/worksheets/sheet1.xml': '<worksheet><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>TARIF</t></is></c></row><row r="3"><c r="A3" t="s"><v>0</v></c><c r="C3" t="s"><v>1</v></c></row><row r="4"><c r="A4" t="s"><v>2</v></c><c r="B4"/><c r="C4"><f>1+1</f><v>1299.125</v></c></row></sheetData></worksheet>'}));
  A.equal(s.name, 'Tarif & co'); const t = I.table(s.rows); A.deepEqual(t.lines, [4]); const p = I.toProducts(t, I.guess(t.head), {ht: true}).out[0]; A.deepEqual([p.n, p.p], ['Table <été>', 1558.95]);
  await A.rejects(X.parse(new ArrayBuffer(50)));
});
