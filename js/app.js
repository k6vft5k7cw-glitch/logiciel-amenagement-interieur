/* État, historique, enregistrement local et commandes. */
const App = (() => {
  const {$, eur, esc} = UI, main = $('main'), KEY = 'atelier.p.';
  const A = {st: null, sel: null, lib: [], tot: null, warns: [], space: false};
  let hist = [], pos = 0, tab = 'v3d', raf = 0, tt;
  /* mem : valeurs que le navigateur a refusé d'écrire (stockage plein ou interdit), prioritaires sur l'ancienne version enregistrée */
  const mem = {}, LS = {
    get(k) { if (k in mem) return mem[k]; try { return localStorage.getItem(k); } catch { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); delete mem[k]; return true; } catch { mem[k] = v; return false; } },
    del(k) { delete mem[k]; try { localStorage.removeItem(k); } catch {} },
    keys() { let l = []; try { l = Object.keys(localStorage); } catch {} return [...new Set([...l, ...Object.keys(mem)])]; }};
  /* La bibliothèque importée peut dépasser la limite de localStorage : IndexedDB */
  const DB = {o: null, open() { return this.o ??= new Promise((ok, ko) => { const r = indexedDB.open('atelier', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error); }); },
    async run(mode, f) { const d = await this.open(); return new Promise((ok, ko) => { const t = d.transaction('kv', mode), q = f(t.objectStore('kv')); t.oncomplete = () => ok(q.result); t.onerror = t.onabort = () => ko(t.error); }); }};
  /* Change la bibliothèque : tout de suite à l'écran, puis dans la base en repartant de sa dernière version (un autre onglet a pu y ajouter des produits) */
  const showLib = () => { UI.filters(); UI.cards(); draw(); };
  const readLib = async () => { try { const l = await DB.run('readonly', q => q.get('lib')); if (Array.isArray(l) && (l.length || A.lib.length)) { A.lib = l; showLib(); } } catch {} };
  A.editLib = async fn => {
    A.lib = fn(A.lib); showLib();
    try {
      const d = await DB.open(), all = await new Promise((ok, ko) => { const t = d.transaction('kv', 'readwrite'), s = t.objectStore('kv'), q = s.get('lib'); let L; q.onsuccess = () => { try { L = fn(Array.isArray(q.result) ? q.result : []); s.put(L, 'lib'); } catch (e) { t.abort(); ko(e); } }; t.oncomplete = () => ok(L); t.onerror = t.onabort = () => ko(t.error); });
      if (all.length !== A.lib.length) { A.lib = all; showLib(); } LS.set('atelier.lib', String(Date.now()));
    } catch { A.toast('La bibliothèque n’a pas pu être enregistrée dans ce navigateur : elle sera perdue à la fermeture.'); }
  };
  addEventListener('storage', e => { if (e.key === 'atelier.lib') readLib(); });
  /* Images des plans importés, une par import, jamais modifiées ensuite : {d: adresse de données, t: date} sous « img:<id> » */
  const pics = new Map(), IMG = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;
  A.images = {
    async put(id, d) { pics.set(id, d); try { await DB.run('readwrite', q => q.put({d, t: Date.now()}, 'img:' + id)); return true; } catch { return false; } },
    async get(id) { if (pics.has(id)) return pics.get(id); try { const v = await DB.run('readonly', q => q.get('img:' + id)); if (IMG.test(v?.d)) { pics.set(id, v.d); return v.d; } } catch {} return null; },
    /* Efface celles qu'aucun projet ne cite plus depuis une semaine */
    async sweep() { try { const K = await DB.run('readonly', q => q.getAllKeys()), all = A.projects().map(p => p.text || '').join(); for (const k of K) if (/^img:/.test(k) && !all.includes(`"${k.slice(4)}"`)) { const v = await DB.run('readonly', q => q.get(k)); if (!(Date.now() - v?.t < 7 * 864e5)) await DB.run('readwrite', q => q.delete(k)); } } catch {} },
  };
  /* Projet prêt à exporter : l'image du plan voyage avec lui */
  const pack = async o => { const d = o?.bg?.id && await A.images.get(o.bg.id); return d ? {...o, image: d} : o; };
  /* Projet reçu : l'image prend un nouvel identifiant, pour ne jamais en remplacer une autre */
  const unpack = async (o, s) => { if (!s?.bg) return; const has = await A.images.get(s.bg.id); if (typeof o.image === 'string' && o.image.length < 3e7 && IMG.test(o.image)) { if (has !== o.image) { s.bg.id = M.uid(); await A.images.put(s.bg.id, o.image); } } else if (!has) delete s.bg; };
  const today = () => new Date().toLocaleDateString('fr-FR');

  A.today = today;
  /* {undo: true} ajoute un bouton « Annuler », retiré dès que le projet change encore */
  let undoAt = null, undoFn = null; const hush = () => { undoAt = undoFn = null; $('toast').classList.remove('on'); };
  A.toast = (t, o = {}) => { const e = $('toast'); e.innerHTML = `<span>${esc(t)}</span>${o.undo ? '<button id="tundo">Annuler</button>' : ''}`; e.classList.add('on'); undoAt = null; undoFn = typeof o.undo === 'function' ? o.undo : null; if (o.undo) queueMicrotask(() => { undoAt = hist[pos]; }); clearTimeout(tt); tt = setTimeout(hush, o.undo ? 8000 : Math.max(3800, String(t).length * 65)); };
  A.obj = () => { const s = A.sel; return s ? {room: A.st.rooms, item: A.st.items, opening: A.st.openings}[s.t].find(o => o.id === s.id) : null; };
  /* Sélection multiple : sel.ids liste au moins deux meubles, sel.id reste le principal */
  A.objs = () => { const s = A.sel; return s?.t !== 'item' ? [] : A.st.items.filter(i => s.ids ? s.ids.includes(i.id) : i.id === s.id); };
  A.selectMany = (ids, main) => { ids = [...new Set(ids)]; if (!ids.length) return A.select(null); A.select('item', ids.includes(main) ? main : ids.at(-1), true); if (ids.length < 2) return; A.sel.ids = ids; tab === 'plan' ? Plan.render() : View3D.outline(); UI.inspector(); A.quick(true); };
  let warnedSave = false, raw = null, savedAt = 0;             // raw : dernière version connue du projet dans le stockage
  const parse = v => { try { return JSON.parse(v); } catch { return null; } }, same = (a, b) => { const f = v => JSON.stringify({...parse(v), at: 0}); return a === b || !!a && !!b && f(a) === f(b); };
  function save() {
    const k = KEY + A.st.id, seen = LS.get(k); if (raw != null && seen != null && !same(seen, raw)) keepOther(seen);
    raw = JSON.stringify({...A.st, at: Date.now()}); const ok = LS.set(k, raw); LS.set('atelier.last', A.st.id); savedAt = ok ? Date.now() : 0;
    if (!ok && !warnedSave) { warnedSave = true; A.toast('Enregistrement automatique impossible (stockage plein ou bloqué). Exportez le projet depuis le menu pour ne rien perdre.'); } if (ok) warnedSave = false;
  }
  /* Même projet modifié au même moment dans deux onglets : l'autre version est gardée comme projet séparé */
  function keepOther(v) { const s = M.sane(parse(v)); if (!s) return; s.id = M.uid(); s.name += ' (autre onglet)'; LS.set(KEY + s.id, JSON.stringify({...s, at: Date.now()})); A.toast(`Projet modifié aussi dans un autre onglet : cette version est gardée sous « ${s.name} ».`); }
  /* Sinon, les onglets se suivent en direct */
  let stale = false, held = false, told = false;
  function adopt() {
    if (!stale || held || document.hidden) return; stale = false; const v = LS.get(KEY + A.st.id); if (v === raw) return;
    if (v == null) { const n = A.st.name; if (A.openNext()) A.toast(`« ${n} » a été supprimé dans un autre onglet.`); return; }
    if (same(v, raw)) { raw = v; return; } const s = M.sane(parse(v)); if (!s) return; raw = v; savedAt = Date.now(); A.st = s;
    hist = hist.slice(Math.max(0, pos - 79), pos + 1); hist.push(JSON.stringify(s)); pos = hist.length - 1; draw(); UI.cards(); if (!told) { told = true; A.toast('Projet mis à jour depuis un autre onglet.'); }
  }
  addEventListener('storage', e => { if (A.st && e.key === KEY + A.st.id) { stale = true; adopt(); } });
  addEventListener('pointerdown', () => { held = true; }, true); for (const t of ['pointerup', 'pointercancel']) addEventListener(t, () => { held = false; setTimeout(adopt); }, true);
  /* Une saisie en cours n'est pas perdue si l'onglet se ferme */
  let dirty = null; const flush = () => { const f = dirty; dirty = null; if (f?.isConnected && !f.closest('dialog')) f.dispatchEvent(new Event('change', {bubbles: true})); };
  document.addEventListener('input', e => { dirty = e.target; }, true); document.addEventListener('change', () => { dirty = null; }, true);
  addEventListener('pagehide', flush); document.addEventListener('visibilitychange', () => document.hidden ? flush() : adopt());
  function compute() { A.tot = M.totals(A.st); A.warns = M.warnings(A.st); if (A.sel && !A.obj()) A.sel = null; }
  function head() {
    const t = A.tot, b = A.st.set.budget; $('pname').textContent = A.st.name; $('tval').textContent = eur(t.ttc); $('tbar').style.width = (b ? Math.min(100, t.ttc / b * 100) : 0) + '%'; $('total').classList.toggle('over', b > 0 && t.ttc > b); $('tsub').textContent = b ? `sur ${eur(b)}` : 'TTC';
    $('undo').disabled = pos < 1; $('redo').disabled = pos >= hist.length - 1;
    const n = A.warns.length; $('warn').hidden = !n; $('warn').textContent = n > 1 ? `${n} points à vérifier` : '1 point à vérifier';
  }
  function draw() { if (undoAt != null && hist[pos] !== undoAt) hush(); compute(); head(); if (tab === 'plan') Plan.render(); if (tab === 'v3d') View3D.refresh(); if (tab === 'budget') keep('budget', UI.budget); if (tab === 'four') keep('four', UI.suppliers); UI.inspector(); A.quick(); $('empty').hidden = tab !== 'plan' || A.st.rooms.length > 0 || !!A.st.bg; Scan.panel(); }
  A.redraw = () => draw();
  function keep(id, f) { const s = $(id).scrollTop, a = document.activeElement?.id; f(); $(id).scrollTop = s; if (a && $(id).contains($(a))) $(a).focus({preventScroll: true}); }
  A.commit = () => { const s = JSON.stringify(A.st); if (s !== hist[pos]) { hist = hist.slice(Math.max(0, pos - 79), pos + 1); hist.push(s); pos = hist.length - 1; } save(); draw(); };
  A.live = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => { compute(); head(); Plan.render(); }); };
  function travel(d) { if (hist[pos + d] == null) return; const g = A.st.set.g; pos += d; A.st = JSON.parse(hist[pos]); save(); draw(); if (g !== A.st.set.g) UI.cards(); }
  A.select = (t, id, quiet) => { A.sel = t ? {t, id} : null; if (tab === 'plan') Plan.render(); else View3D.outline(); UI.inspector(); if (!quiet && t) A.openInsp(); if (!t) A.sheet(null); A.quick(quiet); };
  A.openInsp = () => { $('lib').classList.remove('open'); A.quick(); };

  /* Fiche (feuille du bas sur téléphone) et barre d'actions de la sélection */
  const small = matchMedia('(max-width:900px),(max-height:500px)'), flat = matchMedia('(max-height:500px) and (min-width:560px)'), stage = $('stage'), quickEl = $('quick'); let shown = '', qhtml = '';
  A.sheet = v => { const s = $('insp'), on = !!v; if (on) $('lib').classList.remove('open'); s.style.height = ''; s.classList.toggle('max', v === 'max'); s.classList.toggle('open', on); stage.classList.toggle('fiche', on); above(); if (v === 'mid' && small.matches) reveal(); };
  const reveal = () => requestAnimationFrame(() => { if (A.sel && tab === 'plan') { Plan.reveal?.(A.sel); place(); } });
  const above = () => { const s = $('insp'), h = small.matches && s.classList.contains('open') && !flat.matches ? s.offsetHeight : quickEl.hidden || quickEl.classList.contains('up') ? 0 : quickEl.offsetHeight; document.body.style.setProperty('--above', h + 'px'); };
  /* Partie du plan qu'aucun panneau ne recouvre, en pixels depuis son coin */
  A.sheetBox = () => { const w = stage.clientWidth, h = stage.clientHeight, o = {l: 0, t: 64, r: w, b: h - (quickEl.hidden ? 0 : quickEl.offsetHeight + 16)}; const g = $('bgp'); if (tab === 'plan' && !g.hidden && g.offsetWidth) small.matches ? o.b = Math.min(o.b, g.offsetTop) : w > 620 && (o.l = g.offsetWidth + 8); if (small.matches) for (const id of ['insp', 'lib']) if ($(id).classList.contains('open')) flat.matches ? o.r = w - $(id).offsetWidth : o.b = Math.min(o.b, h - $(id).offsetHeight); return o; };
  const IC = {rot: 'M15.5 6.5A7 7 0 1017 11M16.5 2.5v4.5H12', dup: 'M7 7h9.5v9.5H7zM13 4V3.5H3.5V13H4', del: 'M3.5 5.5h13M8 5.5v-2h4v2M5.5 5.5l.8 11h7.4l.8-11M8.5 9v4.5M11.5 9v4.5', more: 'M3 5.5h14M3 10h14M3 14.5h9', furnish: 'M4 9V6a2 2 0 012-2h8a2 2 0 012 2v3M2.5 9.5v5.5h15V9.5h-3V12h-9V9.5zM4.5 15v2M15.5 15v2', shape: 'M3 3h7v6h7v8H3z', flip: 'M10 3v14M7 6L3 10l4 4M13 6l4 4-4 4', out: 'M4 17V3h2v14zM6 3a11 11 0 0110 11M13 11.5l3 3 2-3.5'};
  A.quick = quiet => {
    const s = A.sel, o = A.obj(), q = quickEl; q.hidden = !o; stage.classList.toggle('sel', !!o); if (!o) { shown = ''; return above(); }
    const many = s.ids?.length > 1, B = (act, l, c = '') => `<button data-act="${act}" class="${c}"><svg viewBox="0 0 20 20"><path d="${IC[act === 'qshape' ? 'shape' : act === 'sheet' ? 'more' : act]}"/></svg>${l}</button>`;
    const n = many ? `${s.ids.length} meubles` : o.name ?? o.p.n, p = many ? '' : s.t === 'room' ? eur(A.tot.rooms[o.id]) : o.owned ? 'Déjà possédé' : (o.price == null && o.p.src === 'ind' ? '≈ ' : '') + eur(M.unitPrice(A.st, o) * (o.p.u === 'ml' ? o.w / 100 : 1));
    const h = `<p><b>${esc(n)}</b><span>${p}</span></p><div>${s.t === 'room' ? B('furnish', 'Meubler', 'pri') + B('qshape', 'Forme') : s.t === 'item' ? B('rot', 'Pivoter') + B('dup', 'Dupliquer') : o.p.k === 'door' ? B('flip', 'Gonds') + B('out', 'Sens') : ''}${B('del', 'Supprimer', 'del')}${B('sheet', 'Détails', 'det')}</div>`;
    if (h !== qhtml) UI.morph(q, qhtml = h); above();
    const k = s.ids?.join() || s.id; if (k !== shown) { shown = k; if (!quiet) reveal(); } place();
  };
  /* La barre passe en haut quand le meuble sélectionné est dessous */
  function place() {
    const q = quickEl; q.classList.remove('up'); if (q.hidden || tab !== 'plan') return stage.classList.remove('qup'); const hit = () => { const a = q.getBoundingClientRect(); return A.sel?.t !== 'room' && [...document.querySelectorAll('#plan .sel .hit,#plan [data-h=rot]')].some(e => { const b = e.getBoundingClientRect(); return b.width && b.left < a.right && b.right > a.left && b.top < a.bottom + 4 && b.bottom > a.top - 4; }); };
    let up = hit(); if (up) { q.classList.add('up'); if (hit()) { q.classList.remove('up'); up = false; } } stage.classList.toggle('qup', up); above();
  }
  stage.addEventListener('pointermove', e => { if (e.buttons && !quickEl.hidden && !quickEl.contains(e.target)) stage.classList.add('drag'); });
  for (const t of ['pointerup', 'pointercancel']) addEventListener(t, () => { if (stage.classList.contains('drag')) requestAnimationFrame(() => { stage.classList.remove('drag'); place(); }); });
  let wt; stage.addEventListener('wheel', () => { clearTimeout(wt); wt = setTimeout(place, 120); }, {passive: true});
  /* Poignée de la fiche : glisser pour régler la hauteur, toucher pour agrandir ou réduire */
  let pull = null, pulled = false; $('insp').addEventListener('pointerdown', e => { if (!e.target.closest('.grab')) return; pulled = false; pull = {y: e.clientY, h: $('insp').offsetHeight, id: e.pointerId}; });
  addEventListener('pointermove', e => { if (!pull || e.pointerId !== pull.id) return; const d = pull.y - e.clientY, s = $('insp'); if (!pulled && Math.abs(d) < 6) return; pulled = true; s.classList.add('pull'); s.style.height = Math.max(60, pull.h + d) + 'px'; });
  for (const t of ['pointerup', 'pointercancel']) addEventListener(t, e => { if (!pull || e.pointerId !== pull.id) return; const s = $('insp'), r = s.offsetHeight / main.clientHeight; pull = null; s.classList.remove('pull'); if (pulled) { A.sheet(r < .3 ? null : r > .7 ? 'max' : 'mid'); setTimeout(() => { pulled = false; }, 60); } });
  /* Clavier du téléphone : la fiche se cale au-dessus et le champ reste visible */
  const vv = window.visualViewport, typing = () => { const f = document.activeElement, s = $('insp'); if (!small.matches || !s.contains(f) || !f.matches('input:not([type=checkbox]),textarea')) return; const a = f.getBoundingClientRect(), b = s.getBoundingClientRect(); if (a.top < b.top + 50 || a.bottom > b.bottom - 16) s.scrollTop += a.top - b.top - b.height / 3; };
  $('insp').addEventListener('focusin', e => { if (small.matches && e.target.matches('input:not([type=checkbox]),textarea') && matchMedia('(pointer:coarse)').matches) { A.sheet('max'); setTimeout(typing, 260); } });
  vv?.addEventListener('resize', () => { const k = Math.abs(vv.scale - 1) < .05 ? Math.max(0, innerHeight - vv.height - vv.offsetTop) : 0; document.body.style.setProperty('--kb', (k > 80 ? k : 0) + 'px'); setTimeout(typing, 60); });
  /* Rotation de l'écran ou fenêtre nettement élargie : on recadre */
  let wide = innerWidth; addEventListener('resize', () => { if (Math.abs(innerWidth - wide) < 80) return; wide = innerWidth; setTimeout(() => { if (tab === 'plan') Plan.fit(); else fitted = 0; above(); if (A.sel) reveal(); }, 80); });
  A.closeMenus = back => { if ($('menu').hidden) return; $('menu').hidden = true; $('proj').setAttribute('aria-expanded', 'false'); if (back === true) $('proj').focus(); };
  const sound = st => { try { M.totals(st); M.warnings(st); return true; } catch { return false; } };             // calculs possibles, vérifié avant tout enregistrement
  A.open = st => { if (!sound(st)) { A.toast('Ce projet est illisible.'); return false; } flush(); raw = LS.get(KEY + st.id); stale = false; A.st = st; A.sel = null; hist = []; pos = 0; hist.push(JSON.stringify(st)); save(); draw(); UI.cards(); A.sheet(null); fitted = tab === 'plan'; Plan.fit(); View3D.refit(); return true; };
  A.addRoom = pts => { let n = A.st.rooms.length + 1; while (A.st.rooms.some(r => r.name === `Pièce ${n}`)) n++; const r = M.newRoom(`Pièce ${n}`, 'Autre', pts); A.st.rooms.push(r); A.sel = {t: 'room', id: r.id}; A.commit(); A.openInsp(); };
  A.addProduct = (id, at) => {
    const p = UI.all().find(q => q.id === id), st = A.st; if (!p) return; if (!st.rooms.length) return A.toast('Dessinez d’abord une pièce avec l’outil « Pièce ».');
    if (p.use) return A.useFinish(p, at && M.roomAt(st, ...at));
    const o = A.obj(), R = A.sel?.t === 'room' ? o : A.sel?.t === 'item' ? M.roomAt(st, o.x, o.y) : A.sel?.t === 'opening' ? st.rooms.find(r => r.id === o.room) : null;
    const c = tab === 'plan' && Plan.mid(), far = r => { const q = M.centroid(r.pts); return Math.hypot(q[0] - c[0], q[1] - c[1]); }, room = R || c && (M.roomAt(st, ...c) || st.rooms.slice().sort((a, b) => far(a) - far(b))[0]) || st.rooms[0];   // sans sélection : la pièce au centre de l'écran
    if (p.open) {
      const q = at ? Plan.dropOpening(p, ...at) : M.openSpot(st, room, p); if (!q) return A.toast(at ? 'Pas de mur libre assez long à cet endroit.' : `Aucun mur libre dans « ${room.name} ».`);
      const n = M.newOpening(p, q.room, q.edge, q.t); st.openings.push(n); A.sel = {t: 'opening', id: n.id};
    } else {
      let q = at ? M.magnet(st, M.newItem(p, Math.round(at[0]), Math.round(at[1]))) : M.findSpot(st, p, room);
      if (!q) { const c = M.centroid(room.pts); q = M.newItem(p, Math.round(c[0]), Math.round(c[1])); A.toast(`Pas de place libre évidente dans « ${room.name} » : posé au centre.`); }
      else if (at && !M.roomAt(st, q.x, q.y)) A.toast('Meuble posé hors de toute pièce : faites-le glisser dans une pièce.');
      q.z = M.support(st, q) ?? q.z; st.items.push(q); A.sel = {t: 'item', id: q.id};
    }
    $('lib').classList.remove('open'); A.commit();
  };
  A.addLib = L => { const r = IMP.merge(A.lib, L); A.editLib(lib => IMP.merge(lib, L).lib); return r; };
  /* Revêtements importés : copiés dans le projet dès qu'une pièce les utilise */
  A.takeFinish = id => {
    const st = A.st, p = A.lib.find(q => q.id === id && q.use); if (M.finish(id, st) || !p) return id;
    const used = new Set(st.rooms.flatMap(r => [r.floor, r.wall, r.ceil, r.skirt])), {n, s, ref, url, date, use, pack, pn, lab, tex, col} = p; for (const k in st.fins ??= {}) if (!used.has(k)) delete st.fins[k];
    st.fins[id] = {id, n, s, ref, url, date, use, p: p.p, pack, pn, lab, tex, col, src: 'imp'}; return id;
  };
  A.useFinish = (p, room) => {
    const st = A.st, o = A.obj(), r = room || (A.sel?.t === 'room' ? o : A.sel?.t === 'item' ? M.roomAt(st, o.x, o.y) : A.sel?.t === 'opening' ? st.rooms.find(q => q.id === o.room) : null) || st.rooms[0]; if (!r) return A.toast('Dessinez d’abord une pièce avec l’outil « Pièce ».');
    r[p.use] = A.takeFinish(p.id); if (r.own) delete r.own[p.use]; A.sel = {t: 'room', id: r.id}; $('lib').classList.remove('open'); A.commit(); A.toast(`« ${p.n} » appliqué : ${{floor: 'sol', wall: 'murs', ceil: 'plafond', skirt: 'plinthes'}[p.use]} de « ${r.name} »`, {undo: true});
  };
  /* Remplace un produit : le dos reste contre le mur, la pose et l'altitude sont reprises si le nouveau n'en donne pas. Renvoie false si une ouverture ne tient pas. */
  A.swap = (i, p) => {
    const st = A.st, was = i.p, old = {...i};
    if (p.open) { const R = st.rooms.find(r => r.id === i.room), t = p.w <= M.edge(R, i.edge).len ? M.freeT(st, R, i.edge, p.w, i.t + (was.w - p.w) / 2, i.id) : null; if (t == null) { A.toast('Ce modèle est trop large pour ce mur.'); return false; } i.p = M.snap(p); M.moveOpening(st, i, {t}); }
    else { const on = M.riders(st, i); i.p = M.snap(p); Object.assign(i, {w: p.w, d: p.d, h: p.h, z: p.z || i.z || 0}); M.refit(st, i, old); follow(on, i, old); }
    if (!i.p.lab && was.lab) i.p.lab = was.lab; for (const k of ['price', 'g', 'owned', 'disc']) delete i[k];
  };
  /* Les objets posés sur un meuble (lampe, téléviseur) suivent son déplacement, sa rotation et sa hauteur */
  const follow = A.follow = (on, i, old) => { const a = M.rad(i.r - old.r), c = Math.cos(a), s = Math.sin(a); for (const k of on) { const x = k.x - old.x, y = k.y - old.y; k.x = M.r2(i.x + x * c - y * s); k.y = M.r2(i.y + x * s + y * c); k.r = ((k.r + i.r - old.r) % 360 + 360) % 360; k.z = M.support(A.st, k) ?? k.z; } };

  let fitted; function setTab(t) { tab = t; if (t === 'plan' && !fitted) { fitted = 1; setTimeout(Plan.fit); } main.dataset.tab = t; document.querySelectorAll('[data-tab]').forEach(b => { if (b !== main) b.dataset.tab === t ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'); }); $('lib').classList.remove('open'); LS.set('atelier.tab', t); t === 'v3d' ? View3D.show() : View3D.hide(); draw(); }
  const box = L => { const P = L.flatMap(i => M.poly(i)), x = P.map(p => p[0]), y = P.map(p => p[1]); return [Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)]; };
  function rotate() {
    const L = A.objs(); if (!L.length) return;
    if (L.length === 1) { const o = L[0], old = {...o}, on = M.riders(A.st, o); o.r = (Math.round(o.r / 90) * 90 + 90) % 360; M.refit(A.st, o, old); follow(on, o, old); }
    else { const b = box(L), X = (b[0] + b[2]) / 2, Y = (b[1] + b[3]) / 2; for (const o of L) { const x = o.x - X, y = o.y - Y; o.x = M.r2(X - y); o.y = M.r2(Y + x); o.r = (o.r + 90) % 360; } }
    A.commit();
  }
  /* Ajoute une copie des meubles, décalée ; la copie devient la sélection */
  function clone(L, dx, dy) { const N = L.map(o => ({...M.snap(o), id: M.uid(), x: M.r2(o.x + dx), y: M.r2(o.y + dy)})); A.st.items.push(...N); A.sel = {t: 'item', id: N[0].id}; if (N.length > 1) A.sel.ids = N.map(n => n.id); A.commit(); return N; }
  const spot = (L, D) => D.find(([x, y]) => L.every(o => { const q = {...o, x: o.x + x, y: o.y + y}, R = M.roomAt(A.st, q.x, q.y); return R && M.fits(q, R) && !A.st.items.some(k => M.clash(q, k)); })) || D.find(([x, y]) => L.every(o => M.roomAt(A.st, o.x + x, o.y + y))) || D[0];
  function dup() {
    const o = A.obj(), L = A.objs(); if (A.sel?.t === 'opening') { const n = M.dupOpening(A.st, o); if (!n) return A.toast('Pas de place sur ce mur pour une copie.'); A.sel = {t: 'opening', id: n.id}; return A.commit(); }
    if (L.length > 1) { const b = box(L), w = b[2] - b[0], h = b[3] - b[1]; return clone(L, ...spot(L, [[w, 0], [-w, 0], [0, h], [0, -h], [30, 30]])); }
    if (o && L.length) { const q = M.copySpot(A.st, o), N = {...M.snap(o), id: M.uid(), ...q}; N.z = M.support(A.st, N) ?? N.z; A.st.items.push(N); A.sel = {t: 'item', id: N.id}; A.commit(); }
  }
  let clip = [];
  function copyItems() { const L = A.objs(); if (!L.length) return; clip = M.snap(L); A.toast(L.length > 1 ? `${L.length} meubles copiés. Ctrl+V pour les coller.` : 'Meuble copié. Ctrl+V pour le coller.'); }
  function paste() {
    if (!clip.length) return A.toast('Rien à coller : sélectionnez un meuble puis Ctrl+C.');
    const b = box(clip), at = tab === 'plan' && Plan.pointer(), x = (b[0] + b[2]) / 2, y = (b[1] + b[3]) / 2, D = [[30, 30], [-30, 30], [30, -30], [60, 60], [90, 90]]; clone(clip, ...at && M.roomAt(A.st, ...at) ? [Math.round(at[0] - x), Math.round(at[1] - y)] : spot(clip, D));
  }
  function del() {
    const s = A.sel, o = A.obj(), st = A.st; if (!o) return; let t = '';
    if (s.t === 'room') { M.removeRoom(st, o); t = 'Pièce et contenu supprimés.'; }
    else if (s.t === 'opening') st.openings = st.openings.filter(i => i !== o);
    else { const L = A.objs(), on = L.flatMap(i => M.riders(st, i)); st.items = st.items.filter(i => !L.includes(i)); for (const k of on) k.z = M.support(st, k) ?? k.z; t = L.length > 1 ? `${L.length} meubles supprimés.` : `${o.p.n} : supprimé.`; }
    A.sel = null; A.sheet(null); A.commit(); if (t) A.toast(t, {undo: true});
  }
  /* Flèches : appuis rapprochés regroupés en une seule étape d'historique */
  let nudged = 0; const settle = A.settle = () => { if (nudged) { clearTimeout(nudged); nudged = 0; A.commit(); } };
  function arrow(dx, dy) {
    if (tab === 'v3d') [dx, dy] = View3D.arrow(dx, dy);
    if (A.sel.t === 'opening') { if (!M.nudgeOpening(A.st, A.obj(), dx, dy)) return; }
    else { const L = A.objs(); for (const i of new Set([...L, ...L.flatMap(i => M.riders(A.st, i))])) { i.x = M.r2(i.x + dx); i.y = M.r2(i.y + dy); } }
    clearTimeout(nudged); nudged = setTimeout(settle, 600); tab === 'v3d' ? View3D.refresh() : A.live();
  }
  addEventListener('pointerdown', settle, true); addEventListener('pagehide', settle);

  /* Dans un artefact claude.ai, l'enregistrement passe par la capacité « downloads » ; ailleurs, téléchargement classique.
     Dans une autre page en bac à sable, impression et téléchargement sont muets : on montre le contenu. */
  const boxed = () => !!window.claude?.use || self !== top && origin === 'null', wait = ms => new Promise(ok => setTimeout(ok, ms)); let dl = null;
  const downloads = () => dl ??= window.claude?.use ? Promise.resolve(window.claude.use('downloads')).catch(() => null) : null;
  A.boxed = boxed;
  async function saveFile(filename, data, type) {
    if (!boxed()) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([data], {type})); a.download = filename; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); return; }
    const slow = setTimeout(() => A.toast('Préparation du fichier…'), 400), d = await Promise.race([downloads(), wait(8000)]); clearTimeout(slow);
    if (d) try { await d.save({filename, data}); return A.toast('Fichier enregistré'); } catch (e) {
      if (e?.code === 'declined' || /declin|cancel|denied/i.test(`${e?.code} ${e?.message}`)) return;
      if (e?.code === 'rate_limited') return A.toast('Une demande d’enregistrement est déjà ouverte. Répondez-y ou réessayez dans un instant.');
    }
    const html = type === 'text/html';
    UI.open(`<h2>${esc(filename)}</h2><p>${html ? 'L’enregistrement n’est pas possible ici. Voici l’estimation, à consulter ou à capturer ; pour l’imprimer, ouvrez l’atelier dans un navigateur.' : 'L’enregistrement n’est pas possible ici. Copiez le contenu et collez-le dans un fichier du même nom.'}</p>${html ? '<iframe class="pjdoc" sandbox="" id="cpdoc" title="Estimation"></iframe>' : `<textarea rows="10" readonly id="cp">${esc(data)}</textarea>`}<div class="acts"><button class="btn${html ? ' pri' : ''}" id="dno">Fermer</button>${html ? '' : '<button class="btn pri" id="dok">Copier</button>'}</div>`);
    $('dno').onclick = UI.close; if (html) return void ($('cpdoc').srcdoc = data);
    $('dok').onclick = async () => { let ok = true; try { await navigator.clipboard.writeText(data); } catch { $('cp').select(); ok = document.execCommand('copy'); } $('dok').textContent = ok ? 'Copié' : 'Sélectionné : Ctrl+C'; };
  }
  const slug = (n = A.st.name) => IMP.norm(n).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'projet';
  const pick = A.pick = (accept, fn, camera) => { const f = $('file'); f.value = ''; f.accept = accept; camera ? f.setAttribute('capture', 'environment') : f.removeAttribute('capture'); f.onchange = () => f.files[0] && fn(f.files[0]); f.click(); };
  function readText(b) {                                         // UTF-8, UTF-16 (« Texte Unicode » d'Excel) ou Windows
    const u = new Uint8Array(b), z = u.slice(0, 200).reduce((n, x, i) => n + (!x ? (i % 2 ? 1 : -1) : 0), 0); if (u[0] === 255 && u[1] === 254 || z > 20) return new TextDecoder('utf-16le').decode(b); if (u[0] === 254 && u[1] === 255 || z < -20) return new TextDecoder('utf-16be').decode(b);
    try { return new TextDecoder('utf-8', {fatal: true}).decode(b); } catch { return new TextDecoder('windows-1252').decode(b); }
  }
  async function importFile(f) {
    if (Scan.isPlan(f)) return Scan.take(f);
    try {
      const b = await f.arrayBuffer(), u = new Uint8Array(b, 0, Math.min(4, b.byteLength)); if (u[0] === 0x50 && u[1] === 0x4b && !/\.ods$/i.test(f.name)) return UI.importer(f.name, await XLSX.parse(b));
      if (u[0] === 0xd0 && u[1] === 0xcf || /\.(xls|ods|pdf|numbers|docx?|png|jpe?g|webp|gif)$/i.test(f.name)) return A.toast('Format non lu. Dans Excel : Fichier, Enregistrer sous, puis Classeur Excel (.xlsx) ou CSV.');
      UI.importer(f.name, readText(b));
    } catch (e) { A.toast(`Fichier illisible${e?.message ? ` (${e.message})` : ''}. Enregistrez-le en CSV et réessayez.`); }
  }
  /* ---------- projets ---------- */
  /* bad : enregistrement abîmé, gardé pour être récupéré ou supprimé par l'utilisateur */
  A.projects = () => LS.keys().filter(k => k.startsWith(KEY)).map(k => { const text = LS.get(k), o = parse(text), st = M.sane(o); return {id: k.slice(KEY.length), text, st, bad: !st, name: st ? st.name : 'Projet illisible', at: Number.isFinite(o?.at) ? o.at : 0}; }).sort((a, b) => b.at - a.at);
  const load = id => { const s = M.sane(parse(LS.get(KEY + id))); if (s) s.id = id; return s; }, put = (s, at = Date.now()) => LS.set(KEY + s.id, JSON.stringify({...s, at}));
  A.openProject = id => { if (id === A.st.id) return true; const s = load(id); if (s) return A.open(s); A.toast('Ce projet est illisible.'); return false; };
  A.openNext = () => { for (const p of A.projects()) if (p.st && p.id !== A.st.id && (p.st.id = p.id, A.open(p.st))) return true; return A.open(M.blank()); };
  A.renameProject = (id, n) => { n = n.trim() || 'Sans nom'; if (id === A.st.id) { A.st.name = n; return A.commit(); } const s = load(id), at = parse(LS.get(KEY + id))?.at; if (s) { s.name = n; put(s, at); } };
  const copyName = n => { const b = n.replace(/ \(copie(?: \d+)?\)$/, ''), all = new Set(A.projects().map(p => p.name)); let k = 1, t; do t = `${b} (copie${k > 1 ? ' ' + k : ''})`; while (all.has(t) && ++k); return t; };
  A.copyProject = id => { const s = id === A.st.id ? M.snap(A.st) : load(id); if (!s) return null; s.id = M.uid(); s.name = copyName(s.name); put(s); return s; };
  /* Supprime et renvoie de quoi revenir en arrière */
  A.dropProject = id => { flush(); const k = KEY + id, text = LS.get(k), cur = id === A.st.id; LS.del(k); if (cur) { raw = null; A.openNext(); } const st = A.st, empty = cur && !st.rooms.length && !st.items.length ? st.id : null; return () => { LS.set(k, text); if (!cur) return; A.openProject(id); const e = empty && load(empty); if (e && !e.rooms.length && !e.items.length && e.name === 'Nouveau projet') LS.del(KEY + empty); }; };
  A.savedText = () => savedAt ? `Enregistré à ${new Date(savedAt).toLocaleTimeString('fr-FR', {hour: '2-digit', minute: '2-digit'})} sur cet appareil` : 'Non enregistré : exportez le projet';
  A.exportProject = async p => saveFile(`${p.bad ? 'projet-illisible' : slug(p.name)}.json`, p.bad ? p.text : JSON.stringify(await pack(parse(p.text))), 'application/json');
  A.backup = async () => { const L = A.projects().filter(p => p.st), all = []; for (const p of L) all.push(await pack(parse(p.text))); return saveFile(`sauvegarde-atelier-${new Date().toLocaleDateString('sv')}.json`, JSON.stringify({type: 'atelier-sauvegarde', v: 1, date: today(), projets: all, biblio: A.lib}), 'application/json'); };
  async function openFile(f) {
    if (Scan.isPlan(f)) return Scan.take(f);
    let o = null; try { if (f.size < 1.5e8) o = JSON.parse(await f.text()); } catch {}
    if (o && Array.isArray(o.projets)) return restore(o);
    const s = M.sane(o); if (!s || o.rooms.length + o.items.length && !s.rooms.length && !s.items.length) return A.toast('Ce fichier n’est pas un projet valide.');
    await unpack(o, s); if (LS.get(KEY + s.id) != null) { s.id = M.uid(); if (A.projects().some(p => p.name === s.name)) s.name += ' (importé)'; }
    const lost = o.rooms.length - s.rooms.length + o.items.length - s.items.length; UI.close(); if (A.open(s)) A.toast(lost ? `Projet ouvert. ${lost} élément(s) illisible(s) ont été ignorés.` : `« ${s.name} » ouvert`);
  }
  async function restore(o) {
    let add = 0, had = 0, bad = 0, full = 0;
    for (const q of o.projets.slice(0, 2000)) { const s = M.sane(q); if (!s || !sound(s)) { bad++; continue; } await unpack(q, s); const old = LS.get(KEY + s.id); if (old != null) { const p = M.sane(parse(old)); if (p && JSON.stringify(p) === JSON.stringify(s)) { had++; continue; } s.id = M.uid(); s.name += ' (sauvegarde)'; } put(s, Number.isFinite(q.at) ? q.at : Date.now()) ? add++ : full++; }
    const has = new Set(A.lib.map(p => p.id)), L = (Array.isArray(o.biblio) ? o.biblio : []).map(p => p?.use ? M.saneFinish(p, p.id) : M.saneProduct(p)).filter(p => p?.id && !has.has(p.id)); if (L.length) A.addLib(L);
    UI.projects(); UI.note([`${add} projet(s) restauré(s)`, had && `${had} déjà à jour`, L.length && `${L.length} produit(s) de bibliothèque ajouté(s)`, bad && `${bad} illisible(s)`, full && `${full} non enregistré(s), stockage plein`].filter(Boolean).join(', ') + '.');
  }
  const openPicker = () => pick('.json,application/json,image/*,application/pdf', openFile); A.openPicker = openPicker;
  function menu() {
    const m = $('menu'); if (!m.hidden) return A.closeMenus(true); flush(); const L = A.projects().filter(p => p.st), B = (a, t) => `<button role="menuitem" data-act="${a}">${t}</button>`;
    m.innerHTML = `<p class="pjs">${A.savedText()}</p>${B('info', 'Réglages du projet')}${B('new', 'Nouveau projet')}${B('copy', 'Dupliquer ce projet')}${B('export', 'Exporter ce projet (fichier)')}${B('load', 'Ouvrir un fichier')}${B('rm', 'Supprimer ce projet')}<hr>` + L.slice(0, 5).map(p => `<button role="menuitem" data-proj="${esc(p.id)}"${p.id === A.st.id ? ' aria-current="true"' : ''}>${p.id === A.st.id ? '<b>' : ''}${esc(p.name)}${p.id === A.st.id ? '</b>' : ''}</button>`).join('') + B('projects', `Tous mes projets (${L.length}) et sauvegarde…`);
    m.hidden = false; $('proj').setAttribute('aria-expanded', 'true'); m.querySelector('button').focus({preventScroll: true});
  }
  document.addEventListener('keydown', e => {
    if ($('menu').hidden) return; const L = [...$('menu').querySelectorAll('button')], i = L.indexOf(document.activeElement);
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); A.closeMenus(true); } else if (e.key === 'Tab') A.closeMenus();
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); e.stopPropagation(); L[(i + (e.key === 'ArrowDown' ? 1 : L.length - 1)) % L.length].focus(); }
  }, true);

  /* ---------- estimation ---------- */
  /* Le document est refait à chaque impression, y compris par Ctrl+P : jamais de page blanche ni de version périmée */
  let ready = false; const paper = () => { let d = $('print'); if (!d) { d = document.createElement('div'); d.id = 'print'; d.style.display = 'none'; document.body.append(d); } d.innerHTML = UI.quote(); return d; };
  addEventListener('beforeprint', () => { if (!ready) paper(); });
  A.printQuote = async () => {
    await UI.freshShot(); if (boxed()) return saveFile(`estimation-${slug()}.html`, `<!DOCTYPE html><html lang="fr"><meta charset="utf-8"><title>${esc(A.st.name)}</title><body>${UI.quote()}</body></html>`, 'text/html');
    await Promise.all([...paper().querySelectorAll('img')].map(i => i.decode().catch(() => {}))); ready = true; try { window.print(); } finally { ready = false; }
  };
  A.pref = v => { if (v) LS.set('atelier.pro', JSON.stringify(v)); const o = parse(LS.get('atelier.pro')); return {by: typeof o?.by === 'string' ? o.by.slice(0, 600) : '', photo: o?.photo !== false, plan: o?.plan !== false}; };

  const ACT = {
    resetline(b) { const v = b.dataset.v; setLine(v, 'price', null); setLine(v, 'lab', null); A.commit(); },
    extra(b) { const x = M.newExtra(A.st, +b.dataset.v); (A.st.extras ??= []).push(x); A.commit(); $(`x-${x.id}-${x.n ? 'pu' : 'n'}`)?.focus(); },
    rmextra(b) { A.st.extras = A.st.extras.filter(x => x.id !== b.dataset.v); A.commit(); A.toast('Poste retiré', {undo: true}); },
    openlib() { A.sheet(null); $('lib').classList.add('open'); }, closelib() { $('lib').classList.remove('open'); }, closeinsp() { A.sheet(null); }, more: UI.more,
    sheet() { if (pulled) return; const c = $('insp').classList; A.sheet(!c.contains('open') || c.contains('max') ? 'mid' : 'max'); }, qshape() { A.sheet('mid'); const s = $('insp'), f = s.querySelector('.shapes'); if (f) s.scrollTo({top: s.scrollTop + f.getBoundingClientRect().top - s.getBoundingClientRect().top - 70, behavior: 'smooth'}); }, info() { if (tab !== 'plan' && tab !== 'v3d') setTab('plan'); A.select(null); A.sheet('max'); $('insp').scrollTop = 0; },
    zin: () => tab === 'plan' ? Plan.zoom(1.25) : View3D.zoom(1.25), zout: () => tab === 'plan' ? Plan.zoom(.8) : View3D.zoom(.8), fit: () => tab === 'plan' ? Plan.fit() : View3D.fit(),
    visit() { if (!View3D.visit() && !A.st.rooms.length) A.toast('Dessinez d’abord une pièce à visiter.'); }, night(b) { b.lastElementChild.textContent = View3D.night() ? 'Jour' : 'Soir'; },
    cam(b) { b.lastElementChild.textContent = View3D.toggleTop() ? 'Vue en perspective' : 'Vue de dessus'; },
    gamme(b) { A.st.set.g = +b.dataset.v; A.commit(); UI.cards(); }, tier(b) { const o = A.obj(); o.g = +b.dataset.v; delete o.price; A.commit(); }, col(b) { for (const o of A.objs()) b.dataset.v ? o.col = b.dataset.v : delete o.col; A.commit(); }, cpy: copyItems,
    help: UI.help, clearq() { $('q').value = ''; UI.cards(); $('q').focus(); }, dims: UI.templates, fin(b) { A.obj()[b.dataset.use] = A.takeFinish(b.dataset.v); A.commit(); },
    rot: rotate, dup, del, flip() { const o = A.obj(); o.flip = o.flip ? 0 : 1; A.commit(); }, out() { const o = A.obj(); o.out = o.out ? 0 : 1; A.commit(); },
    /* toutes les pièces d'un coup : choix des pièces et de leur type */
    furnall() {
      const R = A.st.rooms, {esc, nb, $} = UI; if (!R.length) return A.toast('Tracez d’abord une pièce, ou importez un plan avec « Photo, PDF ».');
      const full = r => A.st.items.some(i => M.inside([i.x, i.y], r.pts)), one = A.sel?.t === 'room' && A.sel.id;
      UI.open(`<h2>Meubler les pièces</h2><p class="mute">Vérifiez l’usage de chaque pièce. Vous pourrez ensuite déplacer, changer ou retirer chaque meuble.</p><form id="ff"><div class="flist">${R.map((r, i) => { const on = one ? r.id === one : CAT.sets[r.type].length && !full(r); return `<div><label><input type="checkbox" data-r="${i}"${on ? ' checked' : ''}><span>${esc(r.name)}<br><span class="mute">${nb(M.area(r.pts), 1)} m²${full(r) ? ', déjà meublée' : ''}</span></span></label><select data-t="${i}" aria-label="Usage de ${esc(r.name)}">${CAT.types.map(t => `<option${t === r.type ? ' selected' : ''}>${t}</option>`).join('')}</select></div>`; }).join('')}</div>${A.st.openings.length ? '' : '<p class="note">Ce plan n’a pas encore de porte ni de fenêtre. Placez-les avant de meubler, pour que rien ne les bloque.</p>'}<p class="err" role="alert" id="fe"></p><div class="acts"><button type="button" class="btn" id="dno">Annuler</button><button class="btn pri" id="dok">Meubler</button></div></form>`);
      const box = i => $('ff').querySelector(`[data-r="${i}"]`), sel = i => $('ff').querySelector(`[data-t="${i}"]`); $('ff').onchange = e => { const i = e.target.dataset.t; if (i != null) box(i).checked = CAT.sets[e.target.value].length > 0; $('fe').textContent = ''; }; $('dno').onclick = UI.close;
      $('ff').onsubmit = async e => {
        e.preventDefault(); const L = R.map((r, i) => [r, box(i).checked, sel(i).value]).filter(x => x[1]); if (!L.length) { $('fe').textContent = 'Cochez au moins une pièce.'; return; } const bad = L.find(x => !CAT.sets[x[2]].length); if (bad) { $('fe').textContent = `Choisissez l’usage de « ${bad[0].name} ».`; return; }
        const st = A.st, n = st.items.length, miss = []; $('dok').disabled = $('dno').disabled = true; for (const [k, [r, , t]] of L.entries()) { $('dok').textContent = `${k + 1} sur ${L.length}…`; await new Promise(ok => setTimeout(ok, 20)); if (A.st !== st) return; r.type = t; if (M.furnish(st, r).length) miss.push(r.name); }
        UI.close(); A.select(null); A.commit(); const add = st.items.length - n; A.toast(`${add} ${add > 1 ? 'meubles placés' : 'meuble placé'}.${miss.length ? ` Tout n’a pas tenu dans : ${miss.slice(0, 3).join(', ')}.` : ''} Touchez un meuble pour le changer.`, {undo: true});
      };
    },
    furnish() { const r = A.obj(); if (!CAT.sets[r.type].length) return A.toast('Choisissez d’abord le type de la pièce (séjour, chambre, cuisine…).'); const n = A.st.items.length, miss = [...new Set(M.furnish(A.st, r))], add = A.st.items.length - n; if (!add) return A.toast(miss.length ? `Plus de place pour : ${miss.join(', ')}.` : 'Cette pièce est déjà meublée.'); A.commit(); A.toast(`${add} ${add > 1 ? 'éléments placés' : 'élément placé'}${miss.length ? `. Sans place : ${miss.join(', ')}` : ''}`, {undo: true}); },
    redo() { const r = A.obj(); if (!CAT.sets[r.type].length) return A.toast('Choisissez d’abord le type de la pièce (séjour, chambre, cuisine…).'); M.furnish(A.st, r, {redo: true}); A.commit(); A.toast('Implantation refaite', {undo: true}); },
    shape(b) { const o = A.obj(), k = b.dataset.v, turn = o.shape === k ? ((o.turn || 0) + 1) % 4 : 0; if (M.reshape(A.st, o, M.shape(o, k, turn))) { o.shape = k; o.turn = turn; A.commit(); } else A.toast('La pièce est trop petite pour cette forme.'); },
    empty() { const r = A.obj(), n = A.st.items.length; A.st.items = A.st.items.filter(i => !M.inside([i.x, i.y], r.pts)); A.commit(); A.toast(`Pièce vidée : ${n - A.st.items.length} meubles retirés`, {undo: true}); },
    real: () => UI.product(A.obj()), newprod: () => UI.product(), import: () => pick('.csv,.tsv,.txt,.xlsx,.xlsm,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', importFile),
    editprod(b) { const o = A.obj(), id = b.dataset.id || o?.p?.id, p = A.lib.find(q => q.id === id) || o?.p; if (p) UI.product({p}, true); }, tocheck: b => UI.toCheck(b.dataset.s),
    model: () => saveFile('modele-catalogue.csv', IMP.toCSV([['Référence', 'Nom', 'Fournisseur', 'Catégorie', 'Prix TTC', 'Largeur (cm)', 'Profondeur (cm)', 'Hauteur (cm)', 'Lien'], ['EX-001', 'Exemple : canapé 3 places', 'Mon fournisseur', 'Salon', 899.9, 215, 92, 85, 'https://']]), 'text/csv'),
    csv: () => saveFile(`achats-${slug()}.csv`, UI.shopping(), 'text/csv'),
    quote: () => UI.quoteDialog(), projects: () => UI.projects(),
    reprice() { const m = new Map(A.lib.map(p => [p.id, p])); for (const i of UI.stale()) { const {p, date, pack, pn} = m.get(i.p.id); Object.assign(i.p, {p, date}, i.p.use ? {pack, pn} : {}); } A.commit(); A.toast('Prix mis à jour'); },
    new: UI.templates, copy() { const s = A.copyProject(A.st.id); if (A.open(s)) A.toast(`« ${s.name} » créé et ouvert`); }, export: async () => saveFile(`${slug()}.json`, JSON.stringify(await pack(A.st)), 'application/json'), ...Scan.act, ...Feeds.act,
    load: openPicker,
    rm() { const n = A.st.name; UI.ask('Supprimer le projet ?', `« ${n} » sera effacé de ce navigateur.`, 'Supprimer', () => { const back = A.dropProject(A.st.id); A.toast(`« ${n} » supprimé`, {undo: back}); }); },
  };
  document.addEventListener('click', e => {
    const b = e.target.closest('button,[data-add]'); if (!e.target.closest('#menu,#proj')) A.closeMenus(); if (!b) return; const D = b.dataset;
    if (b.id === 'proj') return menu(); if (b.id === 'tundo' && undoFn) { const f = undoFn; hush(); return f(); } if (b.id === 'undo' || b.id === 'tundo') return travel(-1); if (b.id === 'redo') return travel(1); if (b.id === 'total') return setTab('budget');
    if (b.id === 'warn') { const w = A.warns[0], id = w.ids[0]; if (A.warns.length > 1) { A.select(null); A.sheet('mid'); const s = $('insp'), al = $('alerts'); if (al) { s.scrollTo({top: s.scrollTop + al.getBoundingClientRect().top - s.getBoundingClientRect().top - 12}); al.classList.remove('hey'); al.offsetWidth; al.classList.add('hey'); } return; } A.select(id == null ? 'room' : A.st.openings.some(q => q.id === id) ? 'opening' : 'item', id ?? w.room); return A.toast(w.t); }
    if (D.cat != null) { $('fcat').value = D.cat; $('q').value = ''; UI.filters(); UI.cards(); $('cards').scrollTop = 0; return; }
    if (D.act) { A.closeMenus(); return ACT[D.act]?.(b); } if (D.tab && b.closest('nav')) return setTab(D.tab); if (D.tool) return Plan.setTool(D.tool); if (D.add) return A.addProduct(D.add);
    if (D.room || D.item || D.op) { A.sheet(null); return D.room ? A.select('room', D.room) : D.op ? A.select('opening', D.op) : A.select('item', D.item); }
    if (D.swap) return A.swap(A.obj(), UI.all().find(p => p.id === D.swap)) === false ? undefined : A.commit();
    if (D.delsup != null) return UI.ask('Retirer ce catalogue ?', `Les produits « ${D.delsup} » quittent la bibliothèque. Ceux déjà placés dans vos projets restent.`, 'Retirer', () => {
      const s = D.delsup, out = A.lib.filter(p => p.s === s); Feeds.stop(s); A.editLib(L => L.filter(p => p.s !== s));
      A.toast(`Catalogue « ${s} » retiré`, {undo: () => A.addLib(out)}); });
    if (D.proj) { A.closeMenus(); return A.openProject(D.proj); }
  });
  /* Prix ou pose d'une ligne du budget ; null = valeur d'origine */
  function setLine(lid, k, v) {
    const l = A.tot.L.find(l => l.lid === lid), S = A.st.set; if (!l) return;
    if (l.fid) { const o = S[k === 'lab' ? 'fl' : 'fp'] ??= {}; v == null ? delete o[l.fid] : o[l.fid] = v; }
    else for (const i of [...A.st.items, ...A.st.openings]) if (l.ids.includes(i.id)) v == null ? delete i[k] : i[k] = v;
  }
  document.addEventListener('change', e => {
    const f = e.target, id = f.id, o = A.obj(), S = A.st.set, v = f.value; if (f.closest('dialog') || ['q', 'fcat', 'fsup', 'file', 'bgo'].includes(id)) return;
    const n = parseFloat(v), pos0 = Math.max(0, n || 0), pc = M.clamp(n || 0, 0, 100), size = Number.isFinite(n) && n >= 1 && n <= 2000; let m;
    const cash = M.clamp(n || 0, 0, 1e7);
    if (f.dataset.line) { if (v === '' && f.validity.badInput || n < 0) return draw(); setLine(f.dataset.line, f.dataset.f === 'lab' ? 'lab' : 'price', v === '' ? null : cash); return A.commit(); }
    if (f.dataset.x) { const x = (A.st.extras || []).find(x => x.id === f.dataset.x), k = f.dataset.f; if (!x) return; if (k === 'vat') v === '' ? delete x.vat : x.vat = n; else if (['n', 'u', 'room'].includes(k)) x[k] = v.trim(); else x[k] = k === 'pu' ? cash * 1.2 : cash; return A.commit(); }
    if (f.dataset.sup) { pc ? S.sd[f.dataset.sup] = pc : delete S.sd[f.dataset.sup]; return A.commit(); }
    if (id === 'f-name') A.st.name = v.trim() || 'Sans nom'; else if (id === 'f-client') A.st.client = v.trim();
    else if ((m = id.match(/^[sb]-(\w+)$/))) S[m[1]] = m[1] === 'labour' ? f.checked : ['budget', 'ship'].includes(m[1]) ? Math.min(pos0, 1e9) : pc;
    else if (!o) return;
    else if (!size && /^(r-(len\d+|h)|i-[wdh])$/.test(id)) { A.toast('Entrez une valeur entre 1 et 2 000 cm.'); return draw(); }
    else if ((m = id.match(/^r-own-(\w+)$/))) { if (f.checked) (o.own ??= {})[m[1]] = 1; else if (o.own) delete o.own[m[1]]; } else if (id === 'i-lab') v === '' ? delete o.lab : o.lab = cash;
    else if ((m = id.match(/^r-len(\d+)$/))) { const p = size && M.setLength(o, +m[1], n); if (p) { const at = M.marks(A.st, o); o.pts = p.map(q => q.map(Math.round)); delete o.shape; M.hold(A.st, o, at); const t = M.lostText(M.fixOpenings(A.st)); if (t) A.toast(t, {undo: true}); } else A.toast('Cette longueur ferait se croiser les murs.'); }
    else if (id === 'r-h') { if (size) o.h = n; } else if (id === 'r-name') o.name = v.trim() || 'Pièce';
    else if (id === 'r-type') { if (/^Pièce \d+$/.test(o.name) && v !== 'Autre') o.name = v; o.type = v; } else if ((m = id.match(/^r-(floor|wall|ceil|skirt)$/))) o[m[1]] = v && A.takeFinish(v);
    else if (id === 'i-price') v === '' ? delete o.price : o.price = cash; else if (id === 'i-disc') o.disc = pc; else if (id === 'i-owned') o.owned = f.checked;
    else if (id === 'i-z') o.z = pos0; else if (id === 'i-r' || (m = id.match(/^i-([wdh])$/))) { const old = {...o}, on = M.riders(A.st, o); if (!m) o.r = ((n || 0) % 360 + 360) % 360; else if (size) o[m[1]] = n; M.refit(A.st, o, old); A.follow(on, o, old); }
    else if ((m = id.match(/^o-([whzt])$/))) { const err = M.setOpening(A.st, o, m[1], n); if (err) A.toast(err); }
    else return; A.commit();
  });
  $('q').addEventListener('input', () => UI.cards()); $('fcat').onchange = $('fsup').onchange = () => UI.cards();
  document.addEventListener('dragstart', e => { const c = e.target.closest?.('[data-add]'); if (c) { e.dataTransfer.setData('text/plain', c.dataset.add); e.dataTransfer.effectAllowed = 'copy'; } });
  document.addEventListener('dragover', e => { const d = e.target.closest?.('#drop'); $('drop')?.classList.toggle('over', !!d); if (d || e.dataTransfer?.types.includes('Files')) e.preventDefault(); });
  document.addEventListener('drop', e => { const f = e.dataTransfer?.files[0]; if (!f) return; e.preventDefault(); $('drop')?.classList.remove('over'); if (/\.json$/i.test(f.name)) return openFile(f); importFile(f); });
  document.addEventListener('keydown', e => {
    if (document.querySelector('dialog[open]')) return; const c = e.ctrlKey || e.metaKey, k = e.key.toLowerCase(), f = e.target.closest?.('input:not([type=checkbox]),select,textarea'), plan = tab === 'plan';
    if (f && !(c && k === 'z' && f.closest('#insp') && (f.matches('select') || f.value === f.defaultValue))) return;                      // saisie en cours
    if (plan && Plan.busy && k !== 'escape' && !(c && k === 'z')) { if (c || k.length > 1 && k !== 'alt' && k !== 'shift') e.preventDefault(); return; }   // rien d'autre pendant un glisser
    if (c && k === 'z') { e.preventDefault(); if (plan && !e.shiftKey && Plan.undoPoint?.()) return; settle(); return travel(e.shiftKey ? 1 : -1); } if (c && k === 'y') { e.preventDefault(); settle(); return travel(1); } if (!plan && tab !== 'v3d') return;
    if (c && k === 'c') { if (!A.objs().length || getSelection().toString()) return; e.preventDefault(); return copyItems(); }
    if (c && 'dva'.includes(k)) { e.preventDefault(); settle(); return k === 'd' ? dup() : k === 'v' ? paste() : A.selectMany(A.st.items.map(i => i.id)); } if (c) return;
    if (k === ' ' && !e.target.closest?.('button')) { A.space = true; e.preventDefault(); } if (k === 'escape') { settle(); if (!Plan.cancel()) A.select(null); }
    if (k === 'delete' || k === 'backspace') { e.preventDefault(); if (plan && Plan.undoPoint?.(true)) return; if (k === 'delete' || !$('insp').contains(document.activeElement)) { settle(); del(); } } if (k === 'r') { settle(); rotate(); }
    if (k === '+' || k === '=') ACT.zin(); if (k === '-') ACT.zout();
    if (k.startsWith('arrow') && A.sel && A.sel.t !== 'room') { e.preventDefault(); const d = e.shiftKey ? 10 : 1; arrow(k === 'arrowleft' ? -d : k === 'arrowright' ? d : 0, k === 'arrowup' ? -d : k === 'arrowdown' ? d : 0); }
  });
  document.addEventListener('keyup', e => { if (e.key === ' ') A.space = false; });

  A.start = async () => {
    /* Dernier projet ouvert, sinon le plus récent qui se lit : un enregistrement abîmé ne bloque jamais l'ouverture */
    const last = LS.get('atelier.last'), P = A.projects().filter(p => p.st).sort((a, b) => (b.id === last) - (a.id === last)), hit = P.find(p => sound(p.st)); let s = null;
    if (hit) { s = hit.st; s.id = hit.id; raw = hit.text; } const broken = last && LS.get(KEY + last) != null && hit?.id !== last;
    A.st = s || M.template('t2'); compute(); hist = [JSON.stringify(A.st)]; UI.filters(); setTab(['plan', 'v3d', 'budget', 'four'].includes(LS.get('atelier.tab')) ? LS.get('atelier.tab') : 'v3d'); UI.cards(); Plan.fit(); save();
    new ResizeObserver(() => { if (tab === 'plan') Plan.render(); }).observe($('stage'));
    if (broken) A.toast('Le dernier projet est abîmé et n’a pas pu être ouvert. Il reste récupérable dans « Tous mes projets ».'); downloads();
    await readLib(); A.images.sweep();
    if (!s && !broken) UI.welcome(); Feeds.check();
  };
  return A;
})();
App.start();
