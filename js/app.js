/* État, historique, enregistrement local et commandes. */
const App = (() => {
  const {$, eur, esc} = UI, main = $('main'), KEY = 'atelier.p.';
  const A = {st: null, sel: null, lib: [], tot: null, warns: [], space: false};
  let hist = [], pos = 0, tab = 'v3d', raf = 0, tt;
  const mem = {}, LS = {get(k) { try { return localStorage.getItem(k) ?? mem[k] ?? null; } catch { return mem[k] ?? null; } }, set(k, v) { mem[k] = v; try { localStorage.setItem(k, v); return true; } catch { return false; } }, del(k) { delete mem[k]; try { localStorage.removeItem(k); } catch {} }, keys() { try { return [...new Set([...Object.keys(localStorage), ...Object.keys(mem)])]; } catch { return Object.keys(mem); } }};
  /* La bibliothèque importée peut dépasser la limite de localStorage : IndexedDB */
  const DB = {o: null, open() { return this.o ??= new Promise((ok, ko) => { const r = indexedDB.open('atelier', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error); }); },
    async run(mode, f) { const d = await this.open(); return new Promise((ok, ko) => { const t = d.transaction('kv', mode), q = f(t.objectStore('kv')); t.oncomplete = () => ok(q.result); t.onerror = t.onabort = () => ko(t.error); }); }};
  const saveLib = () => DB.run('readwrite', s => s.put(A.lib, 'lib')).catch(() => A.toast('La bibliothèque n’a pas pu être enregistrée dans ce navigateur : elle sera perdue à la fermeture.'));
  const today = () => new Date().toLocaleDateString('fr-FR');

  A.today = today;
  A.toast = t => { const e = $('toast'); e.textContent = t; e.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => e.classList.remove('on'), 3800); };
  A.obj = () => { const s = A.sel; return s ? {room: A.st.rooms, item: A.st.items, opening: A.st.openings}[s.t].find(o => o.id === s.id) : null; };
  let warnedSave = false;
  function save() { const ok = LS.set(KEY + A.st.id, JSON.stringify({...A.st, at: Date.now()})); LS.set('atelier.last', A.st.id); if (!ok && !warnedSave) { warnedSave = true; A.toast('Enregistrement automatique indisponible ici. Pensez à exporter le projet.'); } }
  function compute() { A.tot = M.totals(A.st); A.warns = M.warnings(A.st); if (A.sel && !A.obj()) A.sel = null; }
  function head() {
    const t = A.tot, b = A.st.set.budget; $('pname').textContent = A.st.name; $('tval').textContent = eur(t.ttc); $('tbar').style.width = (b ? Math.min(100, t.ttc / b * 100) : 0) + '%'; $('total').classList.toggle('over', b > 0 && t.ttc > b); $('tsub').textContent = b ? `sur ${eur(b)}` : 'TTC';
    $('undo').disabled = pos < 1; $('redo').disabled = pos >= hist.length - 1;
    const n = A.warns.length; $('warn').hidden = !n; $('warn').textContent = n > 1 ? `${n} points à vérifier` : '1 point à vérifier';
  }
  function draw() { compute(); head(); if (tab === 'plan') Plan.render(); if (tab === 'v3d') View3D.refresh(); if (tab === 'budget') keep('budget', UI.budget); if (tab === 'four') keep('four', UI.suppliers); UI.inspector(); }
  function keep(id, f) { const s = $(id).scrollTop, a = document.activeElement?.id; f(); $(id).scrollTop = s; if (a && $(id).contains($(a))) $(a).focus({preventScroll: true}); }
  A.commit = () => { const s = JSON.stringify(A.st); if (s !== hist[pos]) { hist = hist.slice(Math.max(0, pos - 79), pos + 1); hist.push(s); pos = hist.length - 1; } save(); draw(); };
  A.live = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => { compute(); head(); Plan.render(); }); };
  function travel(d) { if (hist[pos + d] == null) return; pos += d; A.st = JSON.parse(hist[pos]); save(); draw(); }
  A.select = (t, id, quiet) => { A.sel = t ? {t, id} : null; if (tab === 'plan') Plan.render(); else View3D.outline(); UI.inspector(); if (!quiet && t) A.openInsp(); if (!t) $('insp').classList.remove('open'); };
  A.openInsp = () => { $('lib').classList.remove('open'); if (A.sel) $('insp').classList.add('open'); };
  A.closeMenus = () => { $('menu').hidden = true; };
  A.open = st => { A.st = st; A.sel = null; hist = []; pos = 0; hist.push(JSON.stringify(st)); save(); draw(); UI.cards(); $('insp').classList.remove('open'); fitted = tab === 'plan'; Plan.fit(); View3D.refit(); };
  A.addRoom = pts => { const n = A.st.rooms.length + 1, r = M.newRoom(`Pièce ${n}`, 'Autre', pts); A.st.rooms.push(r); A.sel = {t: 'room', id: r.id}; A.commit(); A.openInsp(); };
  A.addProduct = (id, at) => {
    const p = UI.all().find(q => q.id === id), st = A.st; if (!p) return; if (!st.rooms.length) return A.toast('Dessinez d’abord une pièce avec l’outil « Pièce ».');
    const o = A.obj(), R = A.sel?.t === 'room' ? o : A.sel?.t === 'item' ? M.roomAt(st, o.x, o.y) : A.sel?.t === 'opening' ? st.rooms.find(r => r.id === o.room) : null, room = R || st.rooms[0];
    if (p.open) {
      let q = at && Plan.dropOpening(p, ...at); if (at && !q) return A.toast('Aucun mur assez long à cet endroit.');
      if (!q) for (const e of M.edges(room).sort((a, b) => b.len - a.len)) { for (let t = Math.max(0, Math.round((e.len - p.w) / 2)), k = 0; k < e.len && !q; k += 10) for (const s of [t + k, t - k]) if (s >= 0 && s + p.w <= e.len && !q && !M.edgeOpenings(st, room, e.i).some(x => s < x.t + x.o.p.w + 5 && s + p.w + 5 > x.t)) q = {room: room.id, edge: e.i, t: s}; if (q) break; }
      if (!q) return A.toast(`Aucun mur libre dans « ${room.name} ».`);
      const n = M.newOpening(p, q.room, q.edge, q.t); st.openings.push(n); A.sel = {t: 'opening', id: n.id};
    } else {
      let q = at ? M.magnet(st, M.newItem(p, Math.round(at[0]), Math.round(at[1]))) : M.findSpot(st, p, room);
      if (!q) { const c = M.centroid(room.pts); q = M.newItem(p, Math.round(c[0]), Math.round(c[1])); A.toast(`Pas de place libre évidente dans « ${room.name} » : posé au centre.`); }
      st.items.push(q); A.sel = {t: 'item', id: q.id};
    }
    $('lib').classList.remove('open'); A.commit();
  };
  A.addLib = L => { const r = IMP.merge(A.lib, L); A.lib = r.lib; saveLib(); UI.filters(); UI.cards(); draw(); return r; };
  A.swap = (i, p) => { const open = !!p.open; i.p = M.snap(p); delete i.price; delete i.g; if (open) M.fixOpenings(A.st); else Object.assign(i, {w: p.w, d: p.d, h: p.h, z: p.z || 0}, M.fits({...i, w: p.w, d: p.d}, M.roomAt(A.st, i.x, i.y) || {pts: []}) ? {} : (q => ({x: q.x, y: q.y, r: q.r}))(M.magnet(A.st, {...i, w: p.w, d: p.d}, 40))); };

  let fitted; function setTab(t) { tab = t; if (t === 'plan' && !fitted) { fitted = 1; setTimeout(Plan.fit); } main.dataset.tab = t; document.querySelectorAll('[data-tab]').forEach(b => { if (b !== main) b.dataset.tab === t ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'); }); $('lib').classList.remove('open'); LS.set('atelier.tab', t); t === 'v3d' ? View3D.show() : View3D.hide(); draw(); }
  function rotate() { const o = A.obj(); if (A.sel?.t !== 'item') return; o.r = (Math.round(o.r / 90) * 90 + 90) % 360; A.commit(); }
  function dup() { const o = A.obj(); if (A.sel?.t !== 'item') return; const r = M.rad(o.r), n = {...M.snap(o), id: M.uid(), x: Math.round(o.x + Math.cos(r) * o.w), y: Math.round(o.y + Math.sin(r) * o.w)}; if (!M.roomAt(A.st, n.x, n.y)) { n.x = Math.round(o.x - Math.cos(r) * o.w); n.y = Math.round(o.y - Math.sin(r) * o.w); } A.st.items.push(n); A.sel = {t: 'item', id: n.id}; A.commit(); }
  function del() {
    const s = A.sel, o = A.obj(), st = A.st; if (!o) return;
    if (s.t === 'room') { st.items = st.items.filter(i => !M.inside([i.x, i.y], o.pts)); st.openings = st.openings.filter(q => q.room !== o.id); st.rooms = st.rooms.filter(r => r !== o); A.toast('Pièce et contenu supprimés. Ctrl+Z pour annuler.'); }
    else st[s.t === 'item' ? 'items' : 'openings'] = st[s.t === 'item' ? 'items' : 'openings'].filter(i => i !== o);
    A.sel = null; $('insp').classList.remove('open'); A.commit();
  }

  /* Dans un artefact claude.ai, l'enregistrement passe par la capacité « downloads » ; ailleurs, téléchargement classique. */
  async function saveFile(filename, data, type) {
    const dl = window.claude?.use ? await window.claude.use('downloads').catch(() => null) : null;
    if (dl) { try { await dl.save({filename, data}); return; } catch (e) { if (/declin|cancel|denied/i.test(`${e?.code} ${e?.message}`)) return; } }
    if (window.claude?.use) { UI.open(`<h2>${esc(filename)}</h2><p>Le téléchargement n’est pas possible ici. Copiez le contenu et collez-le dans un fichier.</p><textarea rows="10" readonly id="cp">${esc(data)}</textarea><div class="acts"><button class="btn" id="dno">Fermer</button><button class="btn pri" id="dok">Copier</button></div>`); $('dno').onclick = UI.close; $('dok').onclick = () => navigator.clipboard.writeText(data).then(() => A.toast('Copié'), () => $('cp').select()); return; }
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([data], {type})); a.download = filename; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }
  const slug = () => IMP.norm(A.st.name).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'projet';
  function pick(accept, fn) { const f = $('file'); f.value = ''; f.accept = accept; f.onchange = () => f.files[0] && fn(f.files[0]); f.click(); }
  async function readText(f) { const b = await f.arrayBuffer(); try { return new TextDecoder('utf-8', {fatal: true}).decode(b); } catch { return new TextDecoder('windows-1252').decode(b); } }
  async function importFile(f) { if (/\.(xlsx?|ods|pdf)$/i.test(f.name)) return A.toast('Format non lu. Dans Excel : Fichier, Enregistrer sous, CSV UTF-8.'); UI.importer(f.name, await readText(f)); }
  const projects = () => LS.keys().filter(k => k.startsWith(KEY)).map(k => { try { return JSON.parse(LS.get(k)); } catch { return null; } }).filter(Boolean).sort((a, b) => (b.at || 0) - (a.at || 0));
  function menu() {
    const m = $('menu'); if (!m.hidden) return m.hidden = true;
    m.innerHTML = `<button data-act="new">Nouveau projet</button><button data-act="copy">Dupliquer ce projet</button><button data-act="export">Exporter le projet (fichier)</button><button data-act="load">Ouvrir un fichier projet</button><button data-act="rm">Supprimer ce projet</button><hr>` + projects().map(p => `<button data-proj="${esc(p.id)}">${p.id === A.st.id ? '<b>' : ''}${esc(p.name)}${p.id === A.st.id ? '</b>' : ''}</button>`).join(''); m.hidden = false;
  }

  const ACT = {
    openlib() { $('insp').classList.remove('open'); $('lib').classList.add('open'); }, closelib() { $('lib').classList.remove('open'); }, closeinsp() { $('insp').classList.remove('open'); }, more: UI.more,
    zin: () => tab === 'plan' ? Plan.zoom(1.25) : View3D.zoom(1.25), zout: () => tab === 'plan' ? Plan.zoom(.8) : View3D.zoom(.8), fit: () => tab === 'plan' ? Plan.fit() : View3D.fit(),
    cam(b) { b.textContent = View3D.toggleTop() ? 'Vue en perspective' : 'Vue de dessus'; },
    gamme(b) { A.st.set.g = +b.dataset.v; A.commit(); UI.cards(); }, tier(b) { const o = A.obj(); o.g = +b.dataset.v; delete o.price; A.commit(); }, col(b) { const o = A.obj(); b.dataset.v ? o.col = b.dataset.v : delete o.col; A.commit(); },
    rot: rotate, dup, del, flip() { const o = A.obj(); o.flip = o.flip ? 0 : 1; A.commit(); }, out() { const o = A.obj(); o.out = o.out ? 0 : 1; A.commit(); },
    furnish() { const r = A.obj(); if (!CAT.sets[r.type].length) return A.toast('Choisissez d’abord le type de la pièce (séjour, chambre, cuisine…).'); const n = A.st.items.length, miss = M.furnish(A.st, r); A.commit(); A.toast(`${A.st.items.length - n} éléments placés${miss.length ? `. Sans place : ${[...new Set(miss)].join(', ')}` : ''}`); },
    shape(b) { const o = A.obj(), k = b.dataset.v, turn = o.shape === k ? ((o.turn || 0) + 1) % 4 : 0; if (M.reshape(A.st, o, M.shape(o, k, turn))) { o.shape = k; o.turn = turn; A.commit(); } else A.toast('La pièce est trop petite pour cette forme.'); },
    empty() { const r = A.obj(); A.st.items = A.st.items.filter(i => !M.inside([i.x, i.y], r.pts)); A.commit(); },
    real: () => UI.product(A.obj()), newprod: () => UI.product(), import: () => pick('.csv,.tsv,.txt', importFile),
    model: () => saveFile('modele-catalogue.csv', IMP.toCSV([['Référence', 'Nom', 'Fournisseur', 'Catégorie', 'Prix TTC', 'Largeur (cm)', 'Profondeur (cm)', 'Hauteur (cm)', 'Lien'], ['EX-001', 'Exemple : canapé 3 places', 'Mon fournisseur', 'Salon', 899.9, 215, 92, 85, 'https://']]), 'text/csv'),
    csv: () => saveFile(`achats-${slug()}.csv`, UI.shopping(), 'text/csv'),
    quote() { const h = UI.quote(); if (window.claude?.use) return saveFile(`estimation-${slug()}.html`, `<!DOCTYPE html><html lang="fr"><meta charset="utf-8"><title>Estimation</title><body>${h}</body></html>`, 'text/html'); $('print')?.remove(); const d = document.createElement('div'); d.id = 'print'; d.style.display = 'none'; d.innerHTML = h; document.body.append(d); window.print(); },
    reprice() { const m = new Map(A.lib.map(p => [p.id, p])); for (const i of UI.stale()) { const {p, date} = m.get(i.p.id); i.p.p = p; i.p.date = date; } A.commit(); A.toast('Prix mis à jour'); },
    new: UI.templates, copy() { const s = M.snap(A.st); s.id = M.uid(); s.name += ' (copie)'; A.open(s); }, export: () => saveFile(`${slug()}.json`, JSON.stringify(A.st), 'application/json'),
    load: () => pick('.json,application/json', async f => { try { const s = M.sane(JSON.parse(await f.text())); if (!s) throw 0; if (s.id !== A.st.id && LS.get(KEY + s.id) || s.id === A.st.id) s.id = M.uid(); A.open(s); } catch { A.toast('Ce fichier n’est pas un projet valide.'); } }),
    rm() { UI.ask('Supprimer le projet ?', `« ${A.st.name} » sera définitivement effacé de ce navigateur.`, 'Supprimer', () => { LS.del(KEY + A.st.id); const p = projects().map(M.sane).find(Boolean); A.open(p || M.template('t2')); }); },
  };
  document.addEventListener('click', e => {
    const b = e.target.closest('button,[data-add]'); if (!e.target.closest('#menu,#proj')) A.closeMenus(); if (!b) return; const D = b.dataset;
    if (b.id === 'proj') return menu(); if (b.id === 'undo') return travel(-1); if (b.id === 'redo') return travel(1); if (b.id === 'total') return setTab('budget');
    if (b.id === 'warn') { const w = A.warns[0], id = w.ids[0]; if (A.warns.length > 1) { A.select(null); $('insp').classList.add('open'); return; } A.select('item', id); return A.toast(w.t); }
    if (D.cat != null) { $('fcat').value = D.cat; $('q').value = ''; UI.filters(); UI.cards(); $('cards').scrollTop = 0; return; }
    if (D.act) { A.closeMenus(); return ACT[D.act]?.(b); } if (D.tab && b.closest('nav')) return setTab(D.tab); if (D.tool) return Plan.setTool(D.tool); if (D.add) return A.addProduct(D.add);
    if (D.room) return A.select('room', D.room); if (D.item) return A.select('item', D.item);
    if (D.swap) { A.swap(A.obj(), UI.all().find(p => p.id === D.swap)); return A.commit(); }
    if (D.delsup != null) return UI.ask('Retirer ce catalogue ?', `Les produits « ${D.delsup} » quittent la bibliothèque. Ceux déjà placés dans vos projets restent.`, 'Retirer', () => { A.lib = A.lib.filter(p => p.s !== D.delsup); saveLib(); UI.filters(); UI.cards(); draw(); });
    if (D.proj) { A.closeMenus(); try { const s = M.sane(JSON.parse(LS.get(KEY + D.proj))); if (s) A.open(s); } catch { A.toast('Projet illisible.'); } }
  });
  document.addEventListener('change', e => {
    const f = e.target, id = f.id, o = A.obj(), S = A.st.set, v = f.value; if (f.closest('dialog') || ['q', 'fcat', 'fsup', 'file'].includes(id)) return;
    const n = parseFloat(v), pos0 = Math.max(0, n || 0), pc = M.clamp(n || 0, 0, 100), size = Number.isFinite(n) && n >= 1 && n <= 2000; let m;
    if (f.dataset.line) { const l = A.tot.L[+f.dataset.line]; if (Number.isFinite(n) && n >= 0) { if (l.fid) S.fp[l.fid] = n; else for (const i of [...A.st.items, ...A.st.openings]) if (l.ids.includes(i.id)) i.price = n; } return A.commit(); }
    if (f.dataset.sup) { pc ? S.sd[f.dataset.sup] = pc : delete S.sd[f.dataset.sup]; return A.commit(); }
    if (id === 'f-name') A.st.name = v.trim() || 'Sans nom'; else if (id === 'f-client') A.st.client = v.trim();
    else if ((m = id.match(/^s-(\w+)$/))) S[m[1]] = m[1] === 'labour' ? f.checked : ['budget', 'ship'].includes(m[1]) ? pos0 : pc;
    else if (!o) return;
    else if ((m = id.match(/^r-len(\d+)$/))) { const p = size && M.setLength(o, +m[1], n); if (p) { o.pts = p.map(q => q.map(Math.round)); M.fixOpenings(A.st); } else A.toast('Cette longueur ferait se croiser les murs.'); }
    else if (id === 'r-h') { if (size) o.h = n; } else if (id === 'r-name') o.name = v.trim() || 'Pièce';
    else if (id === 'r-type') { if (/^Pièce \d+$/.test(o.name) && v !== 'Autre') o.name = v; o.type = v; } else if ((m = id.match(/^r-(floor|wall|ceil|skirt)$/))) o[m[1]] = v;
    else if (id === 'i-price') v === '' ? delete o.price : o.price = pos0; else if (id === 'i-disc') o.disc = pc; else if (id === 'i-owned') o.owned = f.checked;
    else if (id === 'i-z') o.z = pos0; else if (id === 'i-r') o.r = ((n || 0) % 360 + 360) % 360; else if ((m = id.match(/^i-([wdh])$/))) { if (size) o[m[1]] = n; }
    else if ((m = id.match(/^o-([wh])$/))) { const R = A.st.rooms.find(r => r.id === o.room); if (size && (m[1] === 'h' || n <= M.edge(R, o.edge).len)) o.p[m[1]] = n; else A.toast('Trop large pour ce mur.'); M.fixOpenings(A.st); } else if (id === 'o-z') { if (o.p.k === 'window' || !pos0) o.p.z = pos0; } else if (id === 'o-t') { o.t = pos0; M.fixOpenings(A.st); }
    else return; A.commit();
  });
  $('q').addEventListener('input', () => UI.cards()); $('fcat').onchange = $('fsup').onchange = () => UI.cards();
  document.addEventListener('dragstart', e => { const c = e.target.closest?.('[data-add]'); if (c) { e.dataTransfer.setData('text/plain', c.dataset.add); e.dataTransfer.effectAllowed = 'copy'; } });
  document.addEventListener('dragover', e => { const d = e.target.closest?.('#drop'); $('drop')?.classList.toggle('over', !!d); if (d || e.dataTransfer?.types.includes('Files')) e.preventDefault(); });
  document.addEventListener('drop', e => { const f = e.dataTransfer?.files[0]; if (!f) return; e.preventDefault(); $('drop')?.classList.remove('over'); if (tab === 'four') importFile(f); });
  document.addEventListener('keydown', e => {
    if (e.target.closest?.('input,select,textarea,dialog')) return; const c = e.ctrlKey || e.metaKey, k = e.key.toLowerCase(), o = A.obj();
    if (c && k === 'z') { e.preventDefault(); return travel(e.shiftKey ? 1 : -1); } if (c && k === 'y') { e.preventDefault(); return travel(1); } if (tab !== 'plan' && tab !== 'v3d') return;
    if (c && k === 'd') { e.preventDefault(); return dup(); } if (c) return;
    if (k === ' ' && !e.target.closest?.('button')) { A.space = true; e.preventDefault(); } if (k === 'escape') { if (!Plan.cancel()) A.select(null); } if (k === 'delete' || k === 'backspace') { e.preventDefault(); del(); } if (k === 'r') rotate();
    if (k === '+' || k === '=') ACT.zin(); if (k === '-') ACT.zout();
    if (k.startsWith('arrow') && A.sel?.t === 'item') { e.preventDefault(); const d = e.shiftKey ? 10 : 1; o.x += k === 'arrowleft' ? -d : k === 'arrowright' ? d : 0; o.y += k === 'arrowup' ? -d : k === 'arrowdown' ? d : 0; A.commit(); }
  });
  document.addEventListener('keyup', e => { if (e.key === ' ') A.space = false; });

  A.start = async () => {
    let s = null; try { s = M.sane(JSON.parse(LS.get(KEY + LS.get('atelier.last')))); } catch {}
    A.st = s || M.template('t2'); compute(); hist = [JSON.stringify(A.st)]; UI.filters(); setTab(['plan', 'v3d', 'budget', 'four'].includes(LS.get('atelier.tab')) ? LS.get('atelier.tab') : 'v3d'); UI.cards(); Plan.fit(); save();
    new ResizeObserver(() => { if (tab === 'plan') Plan.render(); }).observe($('stage'));
    try { const l = await DB.run('readonly', q => q.get('lib')); if (Array.isArray(l) && l.length) { A.lib = l; UI.filters(); UI.cards(); draw(); } } catch {}
  };
  return A;
})();
App.start();
