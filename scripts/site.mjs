/* Construit le site public (docs/) : version en un seul fichier et archive à télécharger. Usage : npm run site */
import {readFileSync as read, writeFileSync as write, mkdtempSync, copyFileSync, mkdirSync, rmSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';

const root = resolve(import.meta.dirname, '..'), at = p => join(root, p), text = p => read(at(p), 'utf8');
const js = p => `<script>${text(p).replace(/<\/(script)/gi, '<\\/$1').replace(/<!--/g, '<\\!--')}</script>`;
let html = text('index.html');
html = html.replace(/<link rel="stylesheet" href="css\/style\.css">/, () => `<style>${text('css/style.css')}</style>`);
html = html.replace(/<script src="(js\/[\w.]+)"><\/script>/g, (_, p) => (p === 'js/catalog.js' ? js('vendor/three.min.js') : '') + js(p));
html = html.replace(/\s*<claude-share><\/claude-share>/, '').replace(/<meta name="claude:search"[^>]*>\n/, '');
if (/(src|href)="(js|css|vendor)\//.test(html)) throw Error('fichier non intégré');
write(at('docs/app.html'), html);

/* Lecteurs de PDF et de cotes : à part, chargés seulement quand on importe un plan */
const PDF = ['pdf.min.js', 'pdf.worker.min.js', 'pdf.LICENSE', 'ocr.js', 'ocr-fra.js', 'ocr.LICENSE'], put = to => { mkdirSync(to, {recursive: true}); for (const f of PDF) copyFileSync(at('vendor/' + f), join(to, f)); };
put(at('docs/vendor'));

const dir = mkdtempSync(join(tmpdir(), 'atelier-')), zip = at('docs/Atelier-amenagement.zip');
write(join(dir, 'Atelier-amenagement.html'), html); copyFileSync(at('vendor/three.LICENSE'), join(dir, 'LICENCE-three.txt')); put(join(dir, 'vendor'));
write(join(dir, 'LISEZ-MOI.txt'), 'Atelier d’aménagement\r\n\r\nDouble-cliquez sur Atelier-amenagement.html : il s’ouvre dans votre navigateur (Chrome, Edge, Firefox ou Safari).\r\nGardez le dossier vendor à côté : il sert à lire les plans en PDF et leurs cotes.\r\nRien à installer, tout fonctionne hors ligne. Vos projets restent sur votre appareil.\r\nPour les garder ou les changer d’appareil : menu du projet, puis exporter.\r\n');
rmSync(zip, {force: true}); execFileSync('zip', ['-qrX9', zip, '.'], {cwd: dir}); rmSync(dir, {recursive: true});
console.log('docs/app.html et docs/Atelier-amenagement.zip construits');
