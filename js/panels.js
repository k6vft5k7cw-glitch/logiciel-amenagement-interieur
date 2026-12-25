/* Panneaux : bibliothèque, propriétés, budget, fournisseurs, boîtes de dialogue. Tout texte externe passe par esc(). */
const UI = (() => {
  const $ = id => document.getElementById(id), esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  const eur = (v, d = 0) => (+v || 0).toLocaleString('fr-FR', {style: 'currency', currency: 'EUR', minimumFractionDigits: d, maximumFractionDigits: d});
  const nb = (v, d = 1) => (+v || 0).toLocaleString('fr-FR', {maximumFractionDigits: d});
  const TIERS = ['Éco', 'Standard', 'Premium'];
  const opt = (v, t, cur) => `<option value="${esc(v)}"${String(v) === String(cur) ? ' selected' : ''}>${esc(t)}</option>`;
  const sketch = p => { const s = Math.max(p.w, p.d) / 2 + 8; return `<svg viewBox="${-s} ${-Math.min(s, Math.max(p.d / 2 + 8, s * .45))} ${2 * s} ${2 * Math.min(s, Math.max(p.d / 2 + 8, s * .45))}" style="stroke-width:${s / 38}"><style>.dk{fill:currentColor}</style>${SYM(p.k, p.w, p.d)}</svg>`; };
  /* Vignettes rendues en 3D, préparées seulement quand elles deviennent visibles */
  const eye = new IntersectionObserver(L => L.forEach(e => { if (e.isIntersecting) { eye.unobserve(e.target); fill(e.target); } }), {rootMargin: '200px'});
  const src = new WeakMap(); function fill(el) { const [it, mode] = src.get(el), v = Kit.pic(it, mode, () => refill(), () => el.isConnected); if (v) { if (el.firstElementChild?.getAttribute('src') !== v.url) el.innerHTML = `<img alt="" src="${v.url}">`; wait.delete(el); } else wait.add(el); }
  const wait = new Set(), refill = () => { for (const el of [...wait]) el.isConnected ? fill(el) : wait.delete(el); };
  function pics(root, find) { root.querySelectorAll('.th').forEach(el => { const it = find(el.dataset.t); if (!it) return; src.set(el, [it, el.dataset.m || 'small']); eye.observe(el); }); }
  const thumb = p => `<span class="th" data-t="${esc(p.id)}">${sketch(p)}</span>`;
  const pPrice = p => (p.g ? p.g[App.st.set.g] : p.p) ?? 0;
  const field = (id, l, v, x = 'type="number" step="any"') => `<label for="${id}">${l}<input id="${id}" ${x} value="${esc(v)}"></label>`;
  const FINS = CAT.finishes.map(f => ({...f, c: 'Revêtements', s: CAT.GEN, src: 'ind'}));
  const all = () => [...App.lib, ...CAT.items, ...CAT.openings, ...FINS];
  const memo = {}, keepOpen = (k, v) => { if (v != null) memo[k] = v; try { v == null || localStorage.setItem('atelier.sec.' + k, v); return localStorage.getItem('atelier.sec.' + k) ?? memo[k]; } catch { return memo[k]; } };
  /* Section repliable ; l'état choisi est retenu d'une fiche à l'autre */
  const sec = (k, title, body, on = 1, note = '') => `<details class="sec" data-sec="${k}"${(keepOpen(k) ?? String(+on)) === '1' ? ' open' : ''}><summary><h3>${title}</h3>${note ? `<span class="mute">${note}</span>` : ''}</summary><div class="secin">${body}</div></details>`;
  document.addEventListener('click', e => { const d = e.target.closest?.('summary')?.parentElement; if (d?.dataset.sec) keepOpen(d.dataset.sec, d.open ? '0' : '1'); });
  let shown = 60;

  /* Mise à jour d'un panneau sans recréer ses éléments : un clic, un focus ou une saisie en cours survivent.
     data-keep : contenu géré ailleurs, jamais touché. <details> garde son état ouvert ou fermé. */
  let typing = null;
  document.addEventListener('input', e => { typing = e.target; }, true); document.addEventListener('change', () => { typing = null; }, true);
  const key = n => n.nodeType !== 1 ? '#' + n.nodeType : [n.nodeName, n.id, ...Object.values(n.dataset || {})].join('|');
  function merge(el, from) {
    const want = new Map(); for (const c of from.childNodes) want.set(key(c), (want.get(key(c)) || 0) + 1);
    for (const c of [...el.childNodes]) { const k = key(c), n = want.get(k) || 0; n ? want.set(k, n - 1) : c.remove(); }
    let at = el.firstChild;
    for (const c of [...from.childNodes]) {
      const k = key(c); let o = at; while (o && key(o) !== k) o = o.nextSibling;
      if (!o) { el.insertBefore(c, at); continue; }
      if (o === at) at = at.nextSibling; else el.insertBefore(o, at);
      if (o.nodeType !== 1) { if (o.data !== c.data) o.data = c.data; continue; }
      const own = a => a === 'open' && o.nodeName === 'DETAILS';
      for (const a of [...o.attributes]) if (!c.hasAttribute(a.name) && !own(a.name)) o.removeAttribute(a.name);
      for (const a of c.attributes) if (o.getAttribute(a.name) !== a.value && !own(a.name)) o.setAttribute(a.name, a.value);
      if (o.dataset.keep == null && !o.classList.contains('th')) merge(o, c);
      if (o === typing) continue;
      if (o.nodeName === 'INPUT') { if (o.type === 'checkbox') o.checked = c.hasAttribute('checked'); else if (o.value !== c.value) o.value = c.value; }
      if ((o.nodeName === 'SELECT' || o.nodeName === 'TEXTAREA') && o.value !== c.value) o.value = c.value;
    }
  }
  function morph(el, html) { const t = document.createElement('template'); t.innerHTML = html; merge(el, t.content); }

  /* ---------- bibliothèque ---------- */
  const catsNow = () => { const h = new Set(App.lib.map(p => p.c)), L = CAT.cats.filter(c => c !== 'Autre' && c !== 'Revêtements'); return [...L, 'Revêtements', ...[...h].filter(c => !L.includes(c) && c !== 'Revêtements')]; };
  function filters() {
    const c = $('fcat').value, s = $('fsup').value, sup = [...new Set(App.lib.map(p => p.s))].sort((a, b) => a.localeCompare(b)), cats = catsNow(), ch = $('chips');
    morph(ch, ['', ...cats].map(x => `<button data-cat="${esc(x)}" class="${x === c ? 'on' : ''}" aria-pressed="${x === c}">${esc(x || 'Tout')}</button>`).join('')); $('fsup').hidden = !sup.length;
    const on = ch.querySelector('.on'); if (on) ch.scrollLeft = on.offsetLeft - ch.offsetLeft - 60;
    $('fcat').innerHTML = opt('', 'Catégories', c) + cats.map(x => opt(x, x, c)).join('');
    $('fsup').innerHTML = opt('', 'Tous les fournisseurs', s) + [CAT.GEN, ...sup].map(x => opt(x, x, s)).join('');
  }
  $('chips').addEventListener('wheel', e => { const c = $('chips'); if (!e.deltaX && c.scrollWidth > c.clientWidth) { c.scrollLeft += e.deltaY; e.preventDefault(); } }, {passive: false});
  /* Recherche : accents, pluriels et mots courants (« frigo », « penderie ») */
  const SYN = {frigo: 'refrigerateur', frigidaire: 'refrigerateur', congelateur: 'refrigerateur', sofa: 'canape', divan: 'canape', clicclac: 'convertible', bz: 'convertible', meridienne: 'canape d angle', toilette: 'wc', penderie: 'armoire|dressing', placard: 'armoire|dressing|colonne', garderobe: 'armoire|dressing', tele: 'televiseur|meuble tv', television: 'televiseur|meuble tv', ecran: 'televiseur', lampe: 'luminaires', luminaire: 'luminaires', lustre: 'suspension', plafonnier: 'suspension', eclairage: 'luminaires', lavabo: 'vasque|lave-mains', cuisiniere: 'plaque|four', gaziniere: 'plaque', machine: 'lave-linge|lave-vaisselle|seche-linge', microonde: 'four', matelas: 'lit', sommier: 'lit', berceau: 'lit bebe', poster: 'cadre', livre: 'bibliotheque', etagere: 'bibliotheque', rayonnage: 'etagere|bibliotheque', cheminee: 'poele', robinet: 'evier|vasque', siege: 'chaise|fauteuil|tabouret', dalle: 'carrelage', lino: 'vinyle', linoleum: 'vinyle', plancher: 'parquet|stratifie', sol: 'parquet|stratifie|carrelage|vinyle|moquette|tomette|beton', store: 'rideaux', voilage: 'rideaux', pot: 'plante', fleur: 'plante', arbre: 'plante', mur: 'cloison|peinture|papier peint'};
  const stem = w => w.length > 3 ? w.replace(/(au|eu)x$|s$/, '$1') : w;
  const words = q => { const t = ' ' + IMP.norm(q).replace(/[’']/g, ' ').replace(/clic[- ]?clac/, 'clicclac').replace(/micro[- ]?ondes?/, 'microonde').replace(/garde[- ]?robes?/, 'garderobe') + ' '; return t.replace(/ (chaise|siege)s?( de)? bureau /, ' fauteuil bureau ').replace(/ bureau (chaise|siege)s? /, ' fauteuil bureau ').split(/\s+/).filter(w => w && !/^(de|du|des|la|le|les|d|l|un|une|a|au|pour|avec|et|en|cm)$/.test(w)).map(stem); };
  const hay = new WeakMap(), text = p => { let t = hay.get(p); if (!t) hay.set(p, t = IMP.norm(`${p.n} ${p.c} ${p.s} ${p.ref || ''}`).replace(/[’']/g, ' ')); return t; };
  const hit = (t, w) => t.includes(w) || Object.hasOwn(SYN, w) && SYN[w].split('|').some(x => t.includes(x));
  const COVER = {Chambre: 'lit160', Rangement: 'armoire2', Bureau: 'fauteuilb', Cuisine: 'bastiroir', 'Salle à manger': 'table6', 'Salle de bain': 'baignoire', Luminaires: 'lampadaire', Déco: 'plante', Ouvertures: 'fenetre'};
  const cover = c => c === 'Revêtements' ? FINS[2] : [...CAT.items, ...CAT.openings].find(p => p.id === COVER[c]) || all().find(p => p.c === c);
  const skin = p => p.use ? `<span class="th fin" style="background-image:url(${Kit.floorCanvas(p).url})"></span>` : thumb(p);
  function cards(reset = true) {
    if (reset) shown = 60;
    const q = words($('q').value), c = $('fcat').value, s = $('fsup').value, match = p => q.every(w => hit(text(p), w)), pool = all();
    let L = pool.filter(p => (!c || p.c === c) && (!s || p.s === s) && match(p)), note = '', last = '';
    if (!L.length && q.length && (c || s)) { L = pool.filter(match); if (L.length) note = `<p class="none">Rien ${c ? `dans « ${esc(c)} »` : `chez « ${esc(s)} »`}. Voici les résultats dans toute la bibliothèque.</p>`; }
    if (q.length) { const r = p => { const t = IMP.norm(p.n); return t.startsWith(q[0]) ? 0 : t.includes(q[0]) ? 1 : 2; }; L.sort((a, b) => r(a) - r(b)); }
    const cats = catsNow(), group = !q.length && !c, more = {};
    if (group) {                                                  // génériques d'abord, puis 12 produits importés par catégorie
      const o = Object.fromEntries(cats.map((x, i) => [x, i])), n = {}; L.sort((a, b) => (o[a.c] ?? 99) - (o[b.c] ?? 99) || (a.src === 'imp') - (b.src === 'imp'));
      if (!s) L = L.filter(p => { if (p.src !== 'imp' || (n[p.c] = (n[p.c] || 0) + 1) <= 12) return true; more[p.c] = (more[p.c] || 0) + 1; return false; });
    }
    const home = group && !s, n = home ? L.length : shown, cost = p => p.use ? p.p / (p.pack || 1) : pPrice(p), unit = p => p.use ? (p.use === 'skirt' ? ' / m' : ' / m²') : p.u === 'ml' ? ' / m' : '';
    const rest = x => more[x] ? `<button class="btn full" data-cat="${esc(x)}">Voir ${nb(more[x], 0)} autres produits</button>` : '';
    const size = p => p.use ? {floor: 'Sol', wall: 'Mur', ceil: 'Plafond', skirt: 'Plinthe'}[p.use] + (p.pn ? ', par ' + esc(p.pn) : '') : `${nb(p.w, 0)} × ${nb(p.open ? p.h : p.d, 0)} cm${p.est ? ' (à vérifier)' : ''}`;
    $('cards').innerHTML = note + (home ? `<div class="cats full">${cats.map(x => [x, cover(x)]).filter(x => x[1]).map(([x, p]) => `<button data-cat="${esc(x)}">${skin(p)}<b>${esc(x).replace('oménager', 'o&shy;ménager')}</b></button>`).join('')}</div>` : '')
      + L.slice(0, n).map(p => { const h = group && p.c !== last ? rest(last) + `<h3>${esc(last = p.c)}</h3>` : ''; return h + `<button class="pc" draggable="true" data-add="${esc(p.id)}" title="${p.use ? 'Cliquer pour l’appliquer à la pièce sélectionnée, ou glisser sur une pièce' : 'Cliquer pour placer, ou glisser sur le plan'}">${skin(p)}<b>${esc(p.n)}</b><span>${size(p)}</span>${p.src !== 'ind' ? `<span>${esc(p.s)}</span>` : ''}<strong>${p.src === 'ind' ? '≈ ' : ''}${eur(cost(p), cost(p) % 1 ? 2 : 0)}${unit(p)}</strong></button>`; }).join('') + rest(last)
      + (L.length > n ? `<button class="btn full" data-act="more">Afficher plus (${nb(L.length - n, 0)} restants)</button>` : '')
      + (L.length ? '' : `<p class="none">Aucun produit pour « ${esc($('q').value.trim() || c || s)} ». Essayez un mot plus court, ou ajoutez le produit vous-même.</p>${q.length ? '<button class="btn full" data-act="clearq">Effacer la recherche</button>' : ''}`)
      + `<button class="btn full" data-act="newprod">Ajouter un produit</button>`;
    const by = new Map([...L.slice(0, n), ...(home ? cats.map(cover) : [])].filter(p => p && !p.use).map(p => [p.id, p])); pics($('cards'), id => by.has(id) && Kit.asItem(by.get(id)));
  }

  /* ---------- propriétés ---------- */
  const seg = (cur, prices, act) => `<div class="seg">${TIERS.map((t, i) => `<button data-act="${act}" data-v="${i}" class="${cur === i ? 'on' : ''}" aria-pressed="${cur === i}">${t}${prices ? `<small>${eur(prices[i])}</small>` : ''}</button>`).join('')}</div>`;
  const COLS = [['', 'Couleur d’origine'], ['#ffffff', 'Blanc'], ['#d6bd9b', 'Chêne clair'], ['#8a5a3c', 'Noyer'], ['#4a3a35', 'Wengé'], ['#c96f55', 'Terracotta'], ['#d9a441', 'Moutarde'], ['#6f8f78', 'Sauge'], ['#55708a', 'Bleu gris'], ['#6d4257', 'Prune'], ['#9b9b9b', 'Gris'], ['#2b2b2f', 'Noir']];
  function shopsFor(n) { return `<div class="shops">${CAT.shops.map(([s, d]) => `<a target="_blank" rel="noopener" href="https://www.google.com/search?q=${encodeURIComponent(`site:${d} ${n}`)}">${s}</a>`).join('')}</div>`; }
  function similar(it) {
    const p = it.p, size = q => Math.abs(q.w - (it.w ?? p.w)) + (p.open ? 0 : Math.abs(q.d - it.d));
    return all().filter(q => q.id !== p.id && !!q.open === !!p.open && (p.open ? (q.z === 0) === (p.z === 0) : q.k === p.k && q.c === p.c)).sort((a, b) => size(a) - size(b)).slice(0, 8).sort((a, b) => pPrice(a) - pPrice(b));
  }
  function inspector() {
    const st = App.st, o = App.obj(), el = $('insp'), x = '<div class="sheet"><button class="grab" data-act="sheet" aria-label="Agrandir ou réduire la fiche"></button><button class="close" data-act="closeinsp" aria-label="Fermer">×</button></div>'; let h = x;
    const alerts = () => { const L = App.warns; return L.length ? `<section id="alerts"><h3>À vérifier</h3>${L.slice(0, 12).map(w => { const id = w.ids[0]; return `<button class="alt al" ${id == null ? `data-room="${esc(w.room)}"` : st.openings.some(q => q.id === id) ? `data-op="${esc(id)}"` : `data-item="${esc(id)}"`}>${esc(w.t)}</button>`; }).join('')}${L.length > 12 ? `<p class="mute">Et ${L.length - 12} autres.</p>` : ''}</section>` : ''; };
    const swatch = cur => `<div class="sw">${COLS.map(([c, n]) => `<button data-act="col" data-v="${c}" class="${cur === c ? 'on' : ''}" aria-pressed="${cur === c}" aria-label="${n}" title="${n}" style="background:${c || 'linear-gradient(135deg,var(--card) 45%,var(--acc) 46% 54%,var(--card) 55%)'}"></button>`).join('')}</div>`;
    const many = App.sel?.ids?.length > 1 ? st.items.filter(i => App.sel.ids.includes(i.id)) : [];
    if (many.length > 1) {
      h += `<h2>${many.length} meubles sélectionnés</h2><p class="price">${eur(many.reduce((a, i) => a + (i.owned ? 0 : M.unitPrice(st, i) * (i.p.u === 'ml' ? i.w / 100 : 1)), 0))}</p><p class="mute">Prix TTC des meubles, hors pose et remises</p>
      <div class="acts"><button class="btn" data-act="rot">Pivoter</button><button class="btn" data-act="dup">Dupliquer</button><button class="btn" data-act="cpy">Copier</button><button class="btn del" data-act="del">Supprimer</button></div>
      ${sec('couleur', 'Couleur', swatch(null))}
      <h3>Dans la sélection</h3>${many.map(i => `<button class="alt" data-item="${esc(i.id)}"><span>${esc(i.p.n)}</span></button>`).join('')}<p class="mute" style="margin-top:12px">Faites glisser l’un des meubles pour déplacer tout le groupe.</p>`;
    } else if (!o) {
      const t = App.tot;
      h += `<h2>${esc(st.name)}</h2>${alerts()}
      <h3>Pièces</h3>${st.rooms.map(r => `<button class="alt" data-room="${esc(r.id)}"><span>${esc(r.name)}<br><span class="mute">${nb(M.area(r.pts))} m²</span></span><b>${eur(t.rooms[r.id])}</b></button>`).join('') || '<p class="mute">Aucune pièce pour l’instant.</p>'}
      ${sec('projet', 'Projet', `${field('f-name', 'Nom du projet', st.name, 'type="text"')}${field('f-client', 'Client (facultatif)', st.client || '', 'type="text"')}${field('s-budget', 'Budget visé (€ TTC)', st.set.budget)}`)}
      ${sec('gamme', 'Gamme de prix', `<p class="mute">S’applique à tout le mobilier générique.</p>${seg(st.set.g, null, 'gamme')}`)}
      <div class="acts"><button class="btn" data-act="help">Aide et raccourcis</button></div>`;
    } else if (App.sel.t === 'room') {
      const q = M.takeoff(st, o), per = u => u === 'skirt' ? 'm' : 'm²', inside = st.items.filter(i => M.roomAt(st, i.x, i.y) === o);
      const F = (use, l) => { const L = [...new Map([...CAT.finishes, ...Object.values(st.fins || {}), ...App.lib.filter(p => p.use === use).slice(0, 200)].filter(f => f.use === use).map(f => [f.id, f])).values()], own = o.own?.[use];
        return `<div class="fi"><div class="row"><label for="r-${use}">${l}</label><label class="chk own"><input type="checkbox" id="r-own-${use}"${own ? ' checked' : ''}>Existant</label></div>${L.length > 2 ? `<div class="fins">${L.slice(0, 12).map(f => `<button data-act="fin" data-use="${use}" data-v="${esc(f.id)}" class="${o[use] === f.id ? 'on' : ''}" aria-pressed="${o[use] === f.id}" aria-label="${esc(f.n)}" title="${esc(f.n)}" style="background-image:url(${Kit.floorCanvas(f).url})"></button>`).join('')}</div>` : ''}<select id="r-${use}">${opt('', 'Aucun', o[use])}${L.map(f => opt(f.id, `${f.n} (${f.src === 'imp' ? '' : '≈ '}${nb((st.set.fp?.[f.id] ?? f.p) / f.pack)} €/${per(use)})`, o[use])).join('')}</select></div>`; };
      h += `<h2>${esc(o.name)}</h2><p class="price">${eur(App.tot.rooms[o.id])}</p><p class="mute">${nb(q.floor, 2)} m² au sol, ${nb(q.walls)} m² de murs, ${nb(q.skirt)} m de plinthes, ${nb(q.volume)} m³</p>
      <div class="g2">${field('r-name', 'Nom', o.name, 'type="text"')}<label for="r-type">Type de pièce<select id="r-type">${CAT.types.map(t => opt(t, t, o.type)).join('')}</select></label></div>
      <div class="acts"><button class="btn pri" data-act="furnish">${inside.length ? 'Compléter le mobilier' : 'Meubler automatiquement'}</button>${inside.length ? '<button class="btn" data-act="redo" title="Remplace le mobilier générique ; garde les meubles possédés, importés ou à prix saisi">Refaire l’implantation</button>' : ''}</div>
      ${sec('dim', 'Dimensions (cm)', `<div class="wl">${field('r-h', 'Sous plafond', o.h)}${M.edges(o).map(e => field('r-len' + e.i, `Mur ${e.i + 1}`, Math.round(e.len))).join('')}</div>`)}
      ${sec('forme', 'Forme', `<div class="shapes">${Object.entries(M.SHAPES).map(([k, [n, u]]) => `<button data-act="shape" data-v="${k}" class="${o.shape === k ? 'on' : ''}" aria-pressed="${o.shape === k}"><svg viewBox="-2 -2 40 32"><path d="M${u.map(([a, b]) => a * 36 + ' ' + b * 28).join('L')}Z"/></svg>${n}</button>`).join('')}</div><p class="mute" style="margin-top:8px">Recliquez sur une forme pour la faire tourner. Sur le plan, le « + » d’un mur ajoute un angle, autant de fois que vous voulez.</p>`)}
      ${sec('revet', 'Revêtements', F('floor', 'Sol') + F('wall', 'Murs') + F('ceil', 'Plafond') + F('skirt', 'Plinthes'))}
      ${inside.length ? sec('contenu', 'Meubles', inside.map(i => `<button class="alt" data-item="${esc(i.id)}"><span>${esc(i.p.n)}</span></button>`).join('') + '<div class="acts"><button class="btn" data-act="empty">Vider la pièce</button></div>', 0, String(inside.length)) : ''}
      <div class="acts"><button class="btn del" data-act="del">Supprimer la pièce</button></div>`;
    } else {
      const p = o.p, open = App.sel.t === 'opening', pu = M.unitPrice(st, o), ind = o.price == null && p.src === 'ind', url = IMP.link(p.url), sim = similar(o), mine = App.warns.filter(w => w.ids.includes(o.id));
      h += `<div class="th hero" data-t="sel" data-m="big" data-of="${esc(o.id + p.id)}"></div><h2>${esc(p.n)}</h2><p class="mute">${esc(p.s)}${p.ref ? `, réf. ${esc(p.ref)}` : ''}${url ? ` <a href="${esc(url)}" target="_blank" rel="noopener">Voir la fiche</a>` : ''}</p>
      <p class="price">${ind ? '≈ ' : ''}${eur(p.u === 'ml' ? pu * o.w / 100 : pu, pu % 1 ? 2 : 0)}</p><p class="mute">${ind ? 'Prix indicatif TTC, à remplacer par un prix réel' : o.price != null ? 'Prix saisi, TTC' : 'Prix catalogue TTC' + (p.date ? ' du ' + esc(p.date) : '')}</p>
      ${mine.map(w => `<p class="note sm">${esc(w.t)}</p>`).join('')}
      <div class="acts">${open ? `${['door', 'slide'].includes(p.k) ? `<button class="btn" data-act="flip">${p.k === 'slide' ? 'Changer de côté' : 'Inverser les gonds'}</button>` : ''}${p.k === 'door' ? '<button class="btn" data-act="out">Ouvrir de l’autre côté</button>' : ''}` : '<button class="btn onq" data-act="rot">Pivoter</button>'}<button class="btn onq" data-act="dup">Dupliquer</button><button class="btn del onq" data-act="del">Supprimer</button></div>
      ${sec('prix', 'Prix', `${p.g ? seg(o.price != null ? -1 : o.g ?? st.set.g, p.g, 'tier') : ''}<div class="g3">${field('i-price', p.u === 'ml' ? 'Prix TTC / m' : 'Prix TTC (€)', o.price ?? '', `type="number" min="0" step="any" placeholder="${pu}"`)}${field('i-lab', 'Pose HT (€)', o.lab ?? '', `type="number" min="0" step="any" placeholder="${p.lab || 0}"`)}${field('i-disc', 'Remise (%)', o.disc || 0, 'type="number" min="0" max="100" step="any"')}</div>
      <label class="chk"><input type="checkbox" id="i-owned"${o.owned ? ' checked' : ''}>${open ? 'Existant, ne pas chiffrer' : 'Déjà possédé, ne pas chiffrer'}</label>`)}
      ${open ? sec('dim', 'Dimensions (cm)', `<div class="${p.k === 'window' ? 'g3' : 'g2'}">${field('o-w', 'Largeur', p.w)}${field('o-h', 'Hauteur', p.h)}${p.k === 'window' ? field('o-z', 'Allège', p.z) : ''}</div>${field('o-t', 'Distance depuis l’angle', Math.round(o.t))}`)
      : sec('dim', 'Dimensions (cm)', `<div class="g3">${field('i-w', 'Largeur', o.w)}${field('i-d', 'Profondeur', o.d)}${field('i-h', 'Hauteur', o.h)}</div><div class="g2">${field('i-z', 'Hauteur du sol', o.z)}${field('i-r', 'Rotation (°)', Math.round(o.r))}</div>`) + sec('couleur', 'Couleur', swatch(o.col || ''))}
      ${sim.length ? sec('sim', 'Remplacer par', sim.map(q => `<button class="alt" data-swap="${esc(q.id)}"><span>${esc(q.n)}<br><span class="mute">${q.src === 'ind' ? '' : esc(q.s) + ', '}${nb(q.w, 0)} × ${nb(q.open ? q.h : q.d, 0)} cm</span></span><b>${q.src === 'ind' ? '≈ ' : ''}${eur(pPrice(q))}</b></button>`).join(''), 0, String(sim.length)) : ''}
      ${sec('reel', 'Produit réel', `<p class="mute">Cherchez ce meuble chez une enseigne, puis saisissez son prix et ses dimensions.</p>${shopsFor(p.n)}<div class="acts"><button class="btn" data-act="real">Saisir le produit trouvé</button>${p.src === 'imp' ? '<button class="btn" data-act="editprod">Modifier la fiche catalogue</button>' : ''}</div>`, 0)}`;
    }
    const k = App.sel?.id || ''; if (el.dataset.k === k) morph(el, h); else { el.innerHTML = h; el.scrollTop = 0; el.dataset.k = k; } if (o?.p) { pics(el, t => t === 'sel' ? {...o, w: o.w ?? o.p.w, d: o.d ?? o.p.d, h: o.h ?? o.p.h, z: o.z ?? o.p.z} : null); const f0 = el.querySelector('.hero'); if (f0) { eye.unobserve(f0); fill(f0); } }
  }

  /* ---------- budget ---------- */
  /* Photo 3D du projet, refaite quand il change ; shot.key dit de quel état du projet elle vient */
  const shot = {key: '', url: '', id: '', job: null, jobKey: ''}, shotKey = () => JSON.stringify([App.st.id, App.st.rooms, App.st.items, App.st.openings]);
  function snap() {
    const k = shotKey(), id = App.st.id; if (shot.key === k) return Promise.resolve(shot.url); if (!App.st.rooms.length) return Promise.resolve('');
    if (shot.jobKey !== k) { shot.jobKey = k; const j = shot.job = new Promise(ok => setTimeout(ok, 60)).then(() => shot.jobKey === k ? View3D.snapshot(1240, 860) : '').then(u => { if (u && shotKey() === k) Object.assign(shot, {key: k, url: u, id}); return u; }).catch(() => '').finally(() => { if (shot.job === j) shot.jobKey = ''; }); }
    return shot.job;
  }
  function photo() {
    const e = $('shot'); if (!e) return; const img = u => { const i = e.querySelector('img'); if (!u) i?.remove(); else if (i) { if (i.src !== u) i.src = u; } else e.innerHTML = `<img alt="Vue 3D du projet" src="${u}">`; };
    img(shot.id === App.st.id && App.st.rooms.length ? shot.url : ''); e.hidden = !App.st.rooms.length; snap().then(() => { if (shot.id === App.st.id && App.st.rooms.length) img(shot.url); });
  }
  const freshShot = () => Promise.race([snap(), new Promise(ok => setTimeout(ok, 12000))]);
  const stale = () => { const m = new Map(App.lib.map(p => [p.id, p])), st = App.st, on = new Set(st.rooms.flatMap(r => [r.floor, r.wall, r.ceil, r.skirt])); return [...st.items, ...st.openings, ...Object.values(st.fins || {}).filter(p => on.has(p.id)).map(p => ({p}))].filter(i => { const p = m.get(i.p.id); return p && p.p !== i.p.p; }); };
  const rows = o => { const max = Math.max(1, ...o.map(x => x[1])); return o.map(([n, v]) => `<div class="bar"><span>${esc(n)}</span><i style="width:${v / max * 100}%"></i><b>${eur(v)}</b></div>`).join(''); };
  const byRoom = t => { const r = App.st.rooms.map(r => [r.name, t.rooms[r.id] || 0]); if (t.rooms['-']) r.push(['Général', t.rooms['-']]); const rest = t.ttc - r.reduce((s, x) => s + x[1], 0); if (rest > .5) r.push(['Frais et aléas', rest]); return r.sort((a, b) => b[1] - a[1]); };
  const qty = l => l.pack ? `${nb(l.buy, 0)} ${esc(l.pn)}${l.buy > 1 && /^(paquet|carton|rouleau)$/.test(l.pn) ? (l.pn === 'rouleau' ? 'x' : 's') : ''}<br><span class="mute">pour ${nb(l.qty)} ${l.u}</span>` : `${nb(l.qty, 2)}${l.u === 'ml' ? ' m' : l.u === 'u' ? '' : ' ' + esc(l.u)}`;
  const per = l => l.pack ? 'par ' + esc(l.pn) : l.u === 'ml' ? 'le mètre' : l.qty !== 1 ? 'l’unité' : '';
  const UNITS = ['forfait', 'u', 'm²', 'm', 'point', 'h', 'jour'];
  /* Postes libres : travaux et frais que le plan ne peut pas deviner */
  function extras(st, t) {
    const X = st.extras || [], N = (x, f, l, v) => field(`x-${x.id}-${f}`, l, v || '', `type="number" min="0" step="any" placeholder="0" data-x="${esc(x.id)}" data-f="${f}"`), sel = (x, f, l, o) => `<label for="x-${x.id}-${f}">${l}<select id="x-${x.id}-${f}" data-x="${esc(x.id)}" data-f="${f}">${o}</select></label>`;
    const left = M.WORKS.map((w, i) => [w[0], i]).filter(([n]) => !X.some(x => x.n === n));
    return `<div id="extras"><h2>Travaux et frais à ajouter</h2><p class="mute">Le plan ne peut pas deviner ces postes. Reprenez les montants de vos devis : aucun prix n’est supposé.</p>${X.map(x => { const l = t.L.find(l => l.xid === x.id); return `<div class="xt" data-k="${esc(x.id)}"><div class="xh">${field(`x-${x.id}-n`, 'Libellé', x.n, `type="text" maxlength="120" data-x="${esc(x.id)}" data-f="n"`)}<b>${l.todo ? 'À chiffrer' : eur(l.ttc, 2)}</b><button class="btn" data-act="rmextra" data-v="${esc(x.id)}" aria-label="Retirer ${esc(x.n || 'ce poste')}">Retirer</button></div>
      <div class="xg">${N(x, 'qty', 'Quantité', x.qty)}${sel(x, 'u', 'Unité', [...new Set([...UNITS, x.u])].filter(Boolean).map(u => opt(u, u === 'u' ? 'unité' : u, x.u)).join(''))}${N(x, 'pu', 'Fourniture HT', M.r2(x.pu / 1.2))}${N(x, 'lab', 'Pose HT', x.lab)}${sel(x, 'vat', 'TVA', opt('', 'Réglages', x.vat ?? '') + [20, 10, 5.5, 0].map(v => opt(v, nb(v) + ' %', x.vat ?? '')).join(''))}${sel(x, 'room', 'Pièce', opt('', 'Général', x.room) + st.rooms.map(r => opt(r.id, r.name, x.room)).join(''))}</div></div>`; }).join('')}
      <div class="shops">${left.map(([n, i]) => `<button class="sug" data-act="extra" data-v="${i}">${n}</button>`).join('')}<button class="sug" data-act="extra" data-v="-1">Autre poste</button></div></div>`;
  }
  function sums(t, S) {
    const L = [['Fournitures HT', t.goods]]; if (t.work) L.push(['Pose HT', t.work]); if (t.fees) L.push([`Honoraires HT (${nb(S.fees)} %)`, t.fees]); if (t.risk) L.push([`Aléas HT (${nb(S.risk)} %)`, t.risk]); if (t.ship) L.push(['Livraison HT', t.ship]);
    L.push(['Total HT', t.ht], ...t.vats.map(v => [`TVA ${nb(v.rate)} % sur ${eur(v.base, 2)}`, v.amount])); return L;
  }
  function budget() {
    const st = App.st, S = st.set, t = App.tot, gap = S.budget - t.ttc, old = stale(), lost = Feeds.gone().length; let c = '';
    const share = t.ttc ? Math.round(t.ind / t.ttc * 100) : 0, D = t.L.filter(l => !l.xid), b20 = S.vatF === 20 ? 'Prix TTC' : 'Prix TTC base 20 %';
    const vat = (id, l, v) => `<label for="${id}">${l}<select id="${id}">${[20, 10, 5.5, 0].map(x => opt(x, nb(x) + ' %', v)).join('')}</select></label>`;
    morph($('budget'), `<div class="band top bud"><div><h1>${eur(t.ttc)}</h1><p class="lead">toutes taxes comprises</p><p>${S.budget ? (gap >= 0 ? `Il reste ${eur(gap)} sur un budget de ${eur(S.budget)}.` : `Dépassement de ${eur(-gap)} sur un budget de ${eur(S.budget)}.`) : 'Aucun budget visé.'}${share ? ` ${share} % du montant repose encore sur des prix indicatifs${t.indLab ? `, dont ${eur(t.indLab)} de pose` : ''}.` : ''}${t.todo ? ` ${t.todo} poste${t.todo > 1 ? 's' : ''} de travaux reste${t.todo > 1 ? 'nt' : ''} à chiffrer.` : ''}</p>
      <div class="acts" style="max-width:460px"><button class="btn pri" data-act="quote">Estimation à imprimer</button><button class="btn" data-act="csv">Liste d’achats CSV</button></div></div><div class="shot" id="shot" data-keep></div></div><div class="band rooms"><h2>Coût par pièce</h2>${rows(byRoom(t))}</div>
      <div class="band cols"><div>${old.length ? `<p class="note">${old.length} article(s) du projet ont un nouveau prix catalogue. <button class="btn" data-act="reprice">Mettre à jour les prix</button></p>` : ''}
      ${lost ? `<p class="note">${lost} article${lost > 1 ? 's' : ''} du projet ne se vend${lost > 1 ? 'ent' : ''} plus. <button class="btn" data-act="autogone">Voir des équivalents</button></p>` : ''}<h2>Détail</h2><table class="stack"><thead><tr><th>Article</th><th class="n">Quantité</th><th class="n">${b20}</th><th class="n">Pose HT</th><th class="n">Total TTC</th></tr></thead><tbody>${D.map(l => (l.c !== c ? `<tr class="cat" data-k="${esc(l.c)}"><td colspan="5">${esc(c = l.c)} <span class="mute">${eur(t.cats[c])}</span></td></tr>` : '') +
        `<tr data-k="${esc(l.lid)}"><td><div class="art">${l.fid ? `<span class="tm" style="background-image:url(${Kit.floorCanvas(M.finish(l.fid, st)).url})"></span>` : `<span class="th tm" data-t="${esc(l.lid + '|' + l.n)}"></span>`}<div>${esc(l.n)}${l.gam ? ` <span class="mute">(${l.gam})</span>` : ''}<br><span class="tag ${l.src}">${l.src === 'ind' ? 'Prix indicatif' : l.src === 'imp' ? esc(l.s) + (l.date ? ', prix du ' + esc(l.date) : '') : 'Prix saisi' + (l.s !== CAT.GEN ? ', ' + esc(l.s) : '')}</span>${IMP.link(l.url) ? ` <a href="${esc(l.url)}" target="_blank" rel="noopener">Fiche</a>` : ''}${l.src === 'man' || l.labSrc === 'man' ? ` <button class="lk" data-act="resetline" data-v="${esc(l.lid)}">Rétablir</button>` : ''}</div></div></td><td class="n" data-l="Quantité"><span>${qty(l)}</span></td>
        <td class="n" data-l="${b20}"><span><input type="number" min="0" step="any" id="l-${esc(l.lid)}" data-line="${esc(l.lid)}" value="${l.pu}" aria-label="${b20} de ${esc(l.n)}"><small class="per">${per(l)}</small></span></td><td class="n" data-l="Pose HT">${S.labour ? `<span><input type="number" min="0" step="any" id="w-${esc(l.lid)}" data-line="${esc(l.lid)}" data-f="lab" value="${l.lab}" aria-label="Pose HT de ${esc(l.n)}"><small class="per">${l.u === 'u' ? (l.qty !== 1 ? 'l’unité' : '') : 'par ' + (l.u === 'ml' ? 'm' : l.u)}${l.labHt && l.qty !== 1 ? ', soit ' + eur(l.labHt) : ''}</small></span>` : '–'}</td><td class="n" data-l="Total TTC"><span><b>${eur(l.ttc, 2)}</b>${l.net ? `<br><span class="mute">−${nb(l.net * 100)} %</span>` : ''}</span></td></tr>`).join('') || '<tr><td colspan="5">Placez des meubles pour commencer le chiffrage.</td></tr>'}</tbody></table>
      <p class="mute">Videz un prix ou une pose pour revenir à la valeur d’origine.</p>${extras(st, t)}</div>
      <div><h2>Récapitulatif</h2><table>${sums(t, S).map(([n, v]) => `<tr class="sum"><td>${n}</td><td class="n">${eur(v, 2)}</td></tr>`).join('')}<tr class="big"><td>TTC</td><td class="n">${eur(t.ttc, 2)}</td></tr></table>
      <h2 style="margin-top:26px">Fournitures par fournisseur</h2>${rows(Object.entries(t.sup).sort((a, b) => b[1] - a[1])).replaceAll('class="bar"', 'class="bar" style="grid-template-columns:90px minmax(0,1fr) 84px"')}
      <div class="set"><h2 style="margin-top:26px">Réglages</h2><label class="chk"><input type="checkbox" id="s-labour"${S.labour ? ' checked' : ''}>Inclure la pose</label>
      ${field('b-budget', 'Budget visé (€ TTC)', S.budget)}<div class="g2">${vat('s-vatF', 'TVA fournitures', S.vatF)}${vat('s-vatP', 'TVA pose', S.vatP)}${field('s-waste', 'Chutes revêtements (%)', S.waste)}${field('s-disc', 'Remise sur fournitures (%)', S.disc)}${field('s-risk', 'Aléas (%)', S.risk)}${field('s-fees', 'Honoraires (%)', S.fees)}</div>${field('s-ship', 'Livraison (€ TTC)', S.ship)}
      <p class="mute" style="margin-top:10px">Les taux réduits (10 % et 5,5 %) dépendent du logement et des travaux : vérifiez votre cas avant de les appliquer. Ici, ils portent sur les revêtements, ouvertures, sanitaires et chauffages ; mobilier et électroménager restent à 20 %.</p></div></div></div>`);
    pics($('budget'), k => { const id = k.split('|')[0], o = [...st.items, ...st.openings].find(x => x.id === id); return o && {...o, w: o.w ?? o.p.w, d: o.d ?? o.p.d, h: o.h ?? o.p.h, z: o.z ?? o.p.z}; });
    photo();
  }

  /* ---------- fournisseurs ---------- */
  function suppliers() {
    const G = new Map(), of = s => G.get(s) || G.set(s, {n: 0, d: '', e: 0}).get(s), st = App.st, S = st.set; for (const p of App.lib) { const g = of(p.s); g.n++; if (p.est) g.e++; g.d = p.date || g.d; }
    for (const p of [...st.items.map(i => i.p), ...st.openings.map(i => i.p), ...Object.values(st.fins || {})]) if (p.src === 'imp') of(p.s);        // retirés de la bibliothèque mais présents dans le projet
    const L = [...G].sort((a, b) => a[0].localeCompare(b[0]));
    morph($('four'), `<div class="band top"><div><h1>Vos catalogues fournisseurs</h1><p>Importez le tarif d’un fournisseur : ses produits rejoignent la bibliothèque avec leurs prix et leurs dimensions. Réimportez le fichier plus tard, les prix se mettent à jour.</p></div>
      <div class="drop" id="drop"><p style="margin-top:0"><b>Déposez un fichier Excel ou CSV ici</b></p><button class="btn pri" data-act="import">Choisir un fichier</button><p class="mute" style="margin:12px 0 0">Tarif revendeur, classeur .xlsx ou flux d’affiliation. Mobilier, sols, peintures, portes et fenêtres : colonnes, unités et type reconnus automatiquement.</p></div></div>
      <div class="band cols"><div><h2>Catalogues chargés</h2><table class="stack"><thead><tr><th>Fournisseur</th><th class="n">Produits</th><th class="n">Prix du</th><th class="n">Ma remise (%)</th><th></th></tr></thead><tbody>
      <tr><td><b>Générique</b><br><span class="mute">Ordres de grandeur, sans lien avec une enseigne</span></td><td class="n" data-l="Produits">${CAT.items.length + CAT.openings.length + CAT.finishes.length}</td><td class="n" data-l="Prix du">indicatif</td><td class="n" data-l="Ma remise (%)"><input type="number" min="0" max="100" id="d-gen" data-sup="${CAT.GEN}" value="${S.sd[CAT.GEN] || 0}" aria-label="Remise Générique"></td><td></td></tr>
      ${L.map(([s, g]) => `<tr data-s="${esc(s)}"><td><b>${esc(s)}</b>${g.n ? Feeds.of(s) && !Feeds.off(Feeds.of(s).id) ? '<br><span class="mute">Mis à jour chaque semaine</span>' : '' : '<br><span class="mute">Présent dans ce projet seulement</span>'}${g.e ? `<br><button class="btn" data-act="tocheck" data-s="${esc(s)}">${nb(g.e, 0)} à compléter</button>` : ''}</td><td class="n" data-l="Produits">${nb(g.n, 0)}</td><td class="n" data-l="Prix du">${esc(g.d || '–')}</td><td class="n" data-l="Ma remise (%)"><input type="number" min="0" max="100" id="d-${esc(IMP.hash(s))}" data-sup="${esc(s)}" value="${Object.hasOwn(S.sd, s) ? S.sd[s] : 0}" aria-label="Remise ${esc(s)}"></td><td class="n">${g.n ? `<button class="btn del" data-delsup="${esc(s)}">Retirer</button>` : ''}</td></tr>`).join('')}</tbody></table>
      ${Feeds.list.filter(x => Feeds.off(x.id)).map(x => `<p>${esc(x.s)}, ${nb(x.n, 0)} produits. <button class="btn" data-act="autoon" data-id="${esc(x.id)}">Ajouter ce catalogue</button></p>`).join('')}${Feeds.list.length ? '<p class="mute">Les catalogues mis à jour chaque semaine viennent des flux d’affiliation des enseignes : un achat fait depuis leurs liens peut nous rapporter une commission, sans changer votre prix.</p>' : ''}
      <div class="acts"><button class="btn" data-act="newprod">Ajouter un produit à la main</button><button class="btn" data-act="model">Modèle CSV à remplir</button></div></div>
      <div><h2>Où obtenir les fichiers</h2><p><b>Fournisseurs professionnels.</b> Demandez votre tarif revendeur en Excel ou CSV à votre contact commercial.</p><p><b>Grandes enseignes.</b> Leurs prix ne sont pas en accès libre. Celles qui ont un programme d’affiliation y fournissent un flux de produits, après inscription.</p><p><b>Quelques articles.</b> Cherchez-les sur le site de l’enseigne et saisissez prix et dimensions.</p>
      <div class="shops">${CAT.shops.map(([n, d]) => `<a href="https://www.${d}" target="_blank" rel="noopener">${n}</a>`).join('')}</div></div></div>`);
  }

  /* ---------- dialogues ---------- */
  const dlg = $('dlg'), close = () => dlg.close();
  function open(html) { dlg.innerHTML = html; if (!dlg.open) dlg.showModal(); }
  const ask = (title, body, ok, fn) => { open(`<h2>${esc(title)}</h2><p>${esc(body)}</p><div class="acts"><button class="btn" id="dno">Annuler</button><button class="btn pri" id="dok">${esc(ok)}</button></div>`); $('dno').onclick = close; $('dok').onclick = () => { close(); fn(); }; };
  /* Vignette d'un modèle : son plan, dessiné avec les symboles */
  const mini = k => { const st = M.template(k), P = st.rooms.flatMap(r => r.pts); if (!P.length) return '<svg viewBox="0 0 120 80"><path d="M20 16h80v48H20z" stroke-dasharray="6 6"/><path d="M60 30v20M50 40h20"/></svg>'; const x = P.map(q => q[0]), y = P.map(q => q[1]), a = Math.min(...x) - 14, b = Math.min(...y) - 14; return `<svg viewBox="${a} ${b} ${Math.max(...x) - a + 14} ${Math.max(...y) - b + 14}">${st.rooms.map(r => `<path d="M${r.pts.map(q => q.join(' ')).join('L')}Z" class="mw" style="fill:${M.finish(r.floor)?.col || '#ddd'}"/>`).join('')}${st.items.slice().sort((m, n) => m.z + m.h - n.z - n.h).map(i => `<g class="sy" transform="translate(${i.x} ${i.y}) rotate(${i.r})">${SYM(i.p.k, i.w, i.d)}</g>`).join('')}</svg>`; };
  const TPL = [['t2', 'Appartement T2', '5 pièces meublées'], ['studio', 'Studio 25 m²', 'Lit, cuisine, salle d’eau'], ['cuisine', 'Cuisine', 'Équipée, 13 m²'], ['sdb', 'Salle de bain', '6 m²'], ['vide', 'Plan vierge', 'Dessinez vos pièces']];
  const starter = () => `<button type="button" class="scanb" data-act="scan0"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 8.5V6a2 2 0 012-2h2.5M16.5 4H19a2 2 0 012 2v2.5M21 15.5V18a2 2 0 01-2 2h-2.5M7.5 20H5a2 2 0 01-2-2v-2.5M7.5 8h9v8h-9zM12 8v4H7.5"/></svg><span><b>Partir d’une photo ou d’un PDF</b><small>Votre plan existant, à retracer automatiquement</small></span></button><form class="mydim"><h3>Une pièce à mes dimensions</h3><div class="g3"><label>Pièce<select name="t">${CAT.types.filter(t => t !== 'Autre').map(t => opt(t, t, 'Séjour')).join('')}</select></label><label>Longueur (m)<input name="a" inputmode="decimal" value="5" required></label><label>Largeur (m)<input name="b" inputmode="decimal" value="4" required></label></div><label class="chk"><input type="checkbox" name="m" checked>Meubler automatiquement</label><p class="err" role="alert"></p><button class="btn pri">Créer cette pièce</button></form><h3>Ou partir d’un modèle</h3><div class="tpl">${TPL.map(t => `<button type="button" data-tpl="${t[0]}">${mini(t[0])}${t[1]}<small>${t[2]}</small></button>`).join('')}</div>`;
  const toPlan = () => document.querySelector('nav [data-tab=plan]').click();
  function wire(el, done) {
    el.querySelectorAll('[data-tpl]').forEach(b => b.onclick = () => { done(); $('toast').classList.remove('on'); App.open(M.template(b.dataset.tpl)); if (b.dataset.tpl === 'vide') toPlan(); });
    el.querySelector('.mydim').onsubmit = e => {
      e.preventDefault(); const d = e.target.elements, m = v => { v = parseFloat(String(v).replace(',', '.')); return Math.round(v > 30 ? v : v * 100); }, a = m(d.a.value), b = m(d.b.value);
      if (!(a >= 80 && b >= 80 && a <= 2000 && b <= 2000)) { el.querySelector('.err').textContent = 'Indiquez des dimensions entre 0,80 et 20 mètres, par exemple 4,50.'; return; }
      const t = d.t.value, st = M.blank(t), r = M.newRoom(t, t, M.rect(0, 0, a, b)); st.rooms.push(r);
      const add = (id, e) => { const p = M.get(id), l = M.edge(r, e).len; if (p && l > p.w + 20) st.openings.push(M.newOpening(p, r.id, e, Math.round(e ? 10 : (l - p.w) / 2))); }; add('porte', 2); if (!['WC', 'Dressing', 'Entrée'].includes(t)) add('fenetre', 0);
      if (d.m.checked) M.furnish(st, r); done(); App.open(st); toPlan(); App.toast('Votre pièce est prête. Cliquez dessus pour changer sa forme, ses murs ou son sol.');
    };
  }
  function templates() { open(`<h2>Nouveau projet</h2><p class="mute">Le projet en cours reste enregistré.</p>${starter()}<div class="acts"><button class="btn" id="dno">Annuler</button></div>`); $('dno').onclick = close; wire(dlg, close); }
  /* Accueil de la première ouverture : carte posée sur la scène, sans bloquer le reste */
  function welcome() {
    const w = document.createElement('div'); w.id = 'welcome'; w.setAttribute('role', 'region'); w.setAttribute('aria-label', 'Accueil');
    w.innerHTML = `<h2>Que voulez-vous aménager ?</h2><p class="mute">Dessinez, meublez et suivez le prix en direct. Tout reste sur votre appareil.</p>${starter()}<div class="acts"><button class="btn" id="wno">Découvrir l’exemple</button></div>`;
    $('stage').append(w); const off = () => { w.remove(); document.removeEventListener('click', away, true); }, away = e => { if (e.target.closest('header,#lib,#insp')) off(); }; document.addEventListener('click', away, true); $('wno').onclick = off; w.onkeydown = e => { if (e.key === 'Escape') { e.stopPropagation(); off(); } }; wire(w, off);
  }
  function help() {
    const K = [['Glisser', 'Déplacer un objet ; dans le vide, déplacer la vue'], ['Molette', 'Zoomer'], ['Flèches', 'Déplacer de 1 cm (avec Maj : 10 cm)'], ['Alt + glisser', 'Déplacer sans aimantation'], ['R', 'Pivoter'], ['Maj + clic', 'Sélectionner plusieurs meubles'], ['Ctrl + A', 'Tout sélectionner'], ['Ctrl + D', 'Dupliquer'], ['Ctrl + C', 'Copier (Ctrl + V pour coller)'], ['Suppr', 'Supprimer'], ['Ctrl + Z', 'Annuler (avec Maj : rétablir)'], ['Échap', 'Quitter l’outil ou désélectionner']];
    open(`<h2>Aide</h2><ol class="steps"><li><b>Créez vos pièces</b> avec « Pièce », puis réglez leurs cotes dans la fiche.</li><li><b>Ajoutez portes, fenêtres et meubles</b> depuis la bibliothèque, ou laissez le mobilier se placer seul.</li><li><b>Visitez en 3D</b> et suivez le total dans « Budget ».</li><li><b>Passez aux vrais prix</b> dans « Fournisseurs » en important un tarif.</li></ol><p class="mute">Recliquez au même endroit pour atteindre l’objet du dessous.</p><h3>Raccourcis</h3><dl class="keys">${K.map(([k, t]) => `<dt>${k.split(' + ').map(x => `<kbd>${x}</kbd>`).join(' ')}</dt><dd>${t}</dd>`).join('')}</dl><div class="acts"><button class="btn pri" id="dno">Compris</button></div>`); $('dno').onclick = close;
  }
  /* from : meuble à remplacer par un produit réel, ou {p} avec edit pour corriger une fiche de la bibliothèque */
  function product(from, edit) {
    const p = from?.p, sup = [...new Set(App.lib.map(x => x.s))], near = (L, k) => L.filter(i => i.k === k).sort((a, b) => Math.abs(a.w - p.w) - Math.abs(b.w - p.w))[0]?.id;
    const placed = p ? [...App.st.items, ...App.st.openings].filter(i => i.p.id === p.id) : [], fins = edit && p.use && App.st.fins?.[p.id] ? 1 : 0, same = placed.length + fins, real = !!edit;
    const cur = !p ? '' : p.use ? CAT.finishes.find(f => f.use === p.use && f.tex === p.tex)?.id : [...CAT.openings, ...CAT.items].some(i => i.id === p.id) ? p.id : near(p.open ? CAT.openings : CAT.items, p.k) || '', G = (l, L) => `<optgroup label="${l}">${L.map(i => opt(i.id, i.n, cur)).join('')}</optgroup>`;
    const kinds = p?.use ? G('Revêtements', CAT.finishes) : p?.open ? G('Portes et fenêtres', CAT.openings.filter(o => o.k !== 'gap' && (o.z > 0) === (p.z > 0))) : G('Mobilier', CAT.items) + (p ? '' : G('Portes et fenêtres', CAT.openings.filter(o => o.k !== 'gap')) + G('Revêtements', CAT.finishes));
    open(`<form id="pf"><h2>${edit ? 'Modifier la fiche' : p ? 'Produit réel' : 'Nouveau produit'}</h2><p class="mute">${edit ? 'Vos corrections restent quand vous réimportez le catalogue ; seul le prix est mis à jour.' : 'Reprenez les informations de la fiche du fournisseur.'}</p>${field('p-n', 'Nom', p?.n || '', 'type="text" required maxlength="160"')}<div class="g2">${field('p-s', 'Fournisseur', real ? p.s : '', 'type="text" list="supl" required maxlength="80"')}${field('p-ref', 'Référence', real ? p.ref || '' : '', 'type="text"')}<label for="p-k">Type<select id="p-k">${p?.use || p?.open ? '' : opt('', 'Autre objet, d’après le nom', cur)}${kinds}</select></label>${field('p-p', 'Prix TTC (€)', real ? p.p : '', 'type="number" min="0" step="any" required')}</div><datalist id="supl">${sup.map(s => `<option value="${esc(s)}">`).join('')}</datalist>
      <div class="g3" id="p-size" style="align-items:end">${field('p-w', 'Largeur (cm)', from?.w ?? p?.w ?? '', 'type="number" min="1" max="1500" step="any"')}${field('p-d', 'Profondeur (cm)', from?.d ?? p?.d ?? '', 'type="number" min="1" max="1500" step="any"')}${field('p-h', 'Hauteur (cm)', from?.h ?? p?.h ?? '', 'type="number" min="1" max="1500" step="any"')}</div>
      <div class="g3" id="p-cover" style="align-items:end">${field('p-pack', 'Surface couverte', p?.pack ?? 1, 'type="number" min="0.01" step="any"')}${field('p-pn', 'Vendu par', p?.pn ?? 'paquet', 'type="text" maxlength="30"')}${field('p-col', 'Couleur', p?.col || '#d9d6d2', 'type="color"')}</div>${field('p-url', 'Lien de la fiche', real ? p.url || '' : '', 'type="url" placeholder="https://"')}
      ${same > (edit ? 0 : 1) ? `<label class="chk"><input type="checkbox" id="p-all" checked>${edit ? `Appliquer aussi au projet en cours${placed.length ? ` (${placed.length} exemplaire${placed.length > 1 ? 's' : ''})` : ''}` : `Remplacer les ${same} exemplaires du projet`}</label>` : ''}<div class="acts">${edit && App.lib.some(q => q.id === p.id) ? '<button type="button" class="btn del" id="p-del">Supprimer la fiche</button>' : ''}<button type="button" class="btn" id="dno">Annuler</button><button class="btn pri">Enregistrer</button></div></form>`);
    const base = () => { const v = $('p-k').value; return CAT.finishes.find(f => f.id === v) || CAT.openings.find(f => f.id === v) || CAT.items.find(f => f.id === v); };
    const show = () => { const b = base(), fin = !!b?.use; $('p-size').hidden = fin; $('p-cover').hidden = !fin; $('p-size').style.display = fin ? 'none' : ''; $('p-cover').style.display = fin ? '' : 'none'; $('p-d').parentNode.style.display = b?.open ? 'none' : ''; for (const k of ['w', 'd', 'h']) $('p-' + k).required = !fin && !(k === 'd' && b?.open); $('p-pack').previousSibling.textContent = b?.use === 'skirt' ? 'Longueur (m)' : 'Surface couverte (m²)'; };
    $('p-k').onchange = () => { const b = base(); if (b && !p) { if (b.use) { $('p-pack').value = b.pack; $('p-pn').value = b.pn; $('p-col').value = b.col; } else for (const k of ['w', 'd', 'h']) if (!$('p-' + k).value) $('p-' + k).value = b[k]; } show(); }; show();
    $('dno').onclick = close; if ($('p-del')) $('p-del').onclick = () => { const o = App.lib.find(q => q.id === p.id); close(); App.editLib(L => L.filter(q => q.id !== p.id)); App.toast('Fiche supprimée de la bibliothèque', {undo: () => App.addLib([o])}); };
    $('pf').onsubmit = e => {
      e.preventDefault(); const v = id => $(id)?.value.trim() ?? '', b = base() || IMP.kind(v('p-n')), size = {w: +v('p-w'), d: +v('p-d'), h: +v('p-h')};
      const q = {n: v('p-n'), s: v('p-s'), ref: v('p-ref'), ...(b.use ? {c: 'Revêtements', use: b.use, k: 'rug', w: 60, d: 60, h: 1, z: 0, pack: +v('p-pack') || 1, pn: v('p-pn') || 'paquet', tex: b.tex, col: v('p-col'), lab: edit ? p.lab : b.lab} : {c: b.c, k: b.k, ...size, z: b.z || 0, ...(b.open ? {open: 1, d: p?.d ?? 12} : {})}), p: +v('p-p'), u: 'u', url: IMP.link(v('p-url')), src: 'imp', date: App.today(), ed: 1};
      if (edit && !q.use) { if (q.k === p.k) q.c = p.c, q.z = p.z || 0; q.lab = q.k === p.k ? p.lab || 0 : IMP.labOf(q); } else if (!q.use) q.lab = b.u === 'u' ? b.lab : IMP.labOf(q);
      const key = x => IMP.norm(x.s) + ':' + IMP.norm(x.ref || x.n) + !!x.use; q.id = edit && key(q) === key(p) ? p.id : IMP.idOf(q); const every = $('p-all')?.checked; close();
      if (edit && q.id !== p.id) App.editLib(L => IMP.merge(L.filter(x => x.id !== p.id), [q]).lib); else App.addLib([q]);
      if (edit && every) {
        for (const i of placed) { const keep = {price: i.price, disc: i.disc, owned: i.owned}, moved = ['w', 'd', 'h', 'k'].some(k => q[k] !== i.p[k]); if (moved) App.swap(i, q); else i.p = M.snap(q); for (const k in keep) if (keep[k] != null) i[k] = keep[k]; }
        if (fins) { delete App.st.fins[p.id]; App.takeFinish(q.id); for (const r of App.st.rooms) for (const k of ['floor', 'wall', 'ceil', 'skirt']) if (r[k] === p.id) r[k] = q.id; } App.commit();
      } else if (from && !edit) { for (const i of [...App.st.items, ...App.st.openings]) if (i === from || every && i.p.id === p.id) App.swap(i, q); App.commit(); }
      App.toast(edit ? 'Fiche modifiée' : 'Produit ajouté à la bibliothèque');
    };
  }
  /* Produits importés dont les dimensions ou le conditionnement ont été estimés */
  function toCheck(s) {
    const L = App.lib.filter(p => p.s === s && p.est); if (!L.length) return;
    open(`<h2>${nb(L.length, 0)} produit${L.length > 1 ? 's' : ''} à compléter</h2><p class="mute">Le fichier de « ${esc(s)} » ne donnait pas toutes leurs dimensions : elles ont été estimées. Touchez un produit pour les corriger.</p>${L.slice(0, 100).map(p => `<button class="alt" data-act="editprod" data-id="${esc(p.id)}"><span>${esc(p.n)}<br><span class="mute">${p.use ? `${nb(p.pack, 2)} ${p.use === 'skirt' ? 'm' : 'm²'} par ${esc(p.pn)}` : `${nb(p.w)} × ${nb(p.open ? p.h : p.d)} cm`}</span></span><b>${eur(p.p, 2)}</b></button>`).join('')}${L.length > 100 ? `<p class="mute">Les 100 premiers sont affichés.</p>` : ''}<div class="acts"><button class="btn" id="dno">Fermer</button></div>`); $('dno').onclick = close;
  }
  /* src : texte CSV ou feuilles d'un classeur [{name, rows}] */
  function importer(file, src) {
    const T = (typeof src === 'string' ? [{name: '', ...IMP.parseCSV(src)}] : src.map(s => ({name: s.name, ...IMP.table(s.rows)}))).filter(t => t.rows.length); if (!T.length) return App.toast('Ce fichier ne contient aucune ligne lisible.');
    let memo = {}; try { memo = JSON.parse(localStorage.getItem('atelier.imp')) || {}; } catch {}
    const title = file.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').slice(0, 40); let csv, R, seen;
    const start = t => {
      csv = t; seen = 'h' + IMP.hash(csv.head.join('|')); const old = Object.hasOwn(memo, seen) ? memo[seen] : null, map = old?.map || IMP.guess(csv.head), ht = old ? old.ht : +IMP.isHT(csv.head[map.p] || ''), unit = old?.unit || IMP.unitOf(csv, map), miss = map.n == null || map.p == null;
      open(`<h2>Importer ${esc(file)}</h2><div id="prev"></div><h3>Réglages</h3><div class="g2">${T.length > 1 ? `<label for="m-sheet">Feuille du classeur<select id="m-sheet">${T.map((t, i) => opt(i, `${t.name} (${nb(t.rows.length, 0)} lignes)`, T.indexOf(csv))).join('')}</select></label>` : ''}${field('m-sup', map.s != null ? 'Fournisseur si la colonne est vide' : 'Fournisseur', old?.sup ?? title, 'type="text" maxlength="80"')}<label for="m-ht">Prix du fichier<select id="m-ht">${opt(0, 'TTC (TVA 20 %)', ht)}${opt(1, 'HT', ht)}</select></label><label for="m-type">Type de produits<select id="m-type">${Object.entries(IMP.TYPES).map(([k, l]) => opt(k, l, old?.type || 'auto')).join('')}</select></label>
        <label for="m-unit">Unité des dimensions<select id="m-unit">${opt('cm', 'Centimètres', unit)}${opt('mm', 'Millimètres', unit)}${opt('m', 'Mètres', unit)}</select></label><label for="m-per" id="m-perl">Prix des revêtements<select id="m-per">${opt(0, 'Par paquet, pot ou rouleau', old ? old.per : +IMP.perM2(csv.head[map.p] || ''))}${opt(1, 'Au m²', old ? old.per : +IMP.perM2(csv.head[map.p] || ''))}</select></label></div>
        <details${miss ? ' open' : ''} style="margin-top:14px"><summary style="cursor:pointer;padding:9px 0"><b>Colonnes du fichier</b>&nbsp;<span class="mute">${Object.keys(map).length} reconnues</span></summary><div class="g2">${Object.entries(IMP.FIELDS).map(([k, [l]]) => `<label for="m-${k}">${l}<select id="m-${k}" data-map="${k}">${opt('', 'Aucune colonne', map[k] ?? '')}${csv.head.map((h, i) => opt(i, h || `Colonne ${i + 1}`, map[k] ?? '')).join('')}</select></label>`).join('')}</div></details>
        <div class="acts" style="position:sticky;z-index:1;bottom:-26px;background:var(--card);padding:12px 0 14px;margin-bottom:-14px"><button class="btn" id="dno">Annuler</button><button class="btn pri" id="dok">Importer</button></div>`);
      dlg.querySelectorAll('select,input').forEach(s => s.onchange = calc); if ($('m-sheet')) $('m-sheet').onchange = e => start(T[+e.target.value]); calc(); $('dno').onclick = close; $('dok').onclick = done; dlg.scrollTop = 0;
    };
    const conf = () => { const map = {}; dlg.querySelectorAll('[data-map]').forEach(s => { if (s.value !== '') map[s.dataset.map] = +s.value; }); return {map, sup: $('m-sup').value.trim(), unit: $('m-unit').value, ht: +$('m-ht').value, type: $('m-type').value, per: +$('m-per').value}; };
    const line = p => `<tr><td>${esc(p.n)}<br><span class="mute">${esc(p.s)}, ${esc(p.use ? IMP.TYPES[p.use] : p.c)}</span></td><td class="n">${p.use ? p.pn === 'm²' || p.pn === 'm' ? `au ${p.pn}` : `${nb(p.pack, 2)} ${p.use === 'skirt' ? 'm' : 'm²'} / ${esc(p.pn)}` : p.open ? `${nb(p.w)} × ${nb(p.h)} cm` : `${nb(p.w)} × ${nb(p.d)} × ${nb(p.h)} cm`}${p.est ? '<br><span class="mute">estimé</span>' : ''}</td><td class="n">${eur(p.p, 2)}${p.use && p.pack !== 1 ? `<br><span class="mute">${eur(p.p / p.pack, 2)}/${p.use === 'skirt' ? 'm' : 'm²'}</span>` : ''}</td></tr>`;
    function calc() {
      const c = conf(); R = IMP.toProducts(csv, c.map, {supplier: c.sup, unit: c.unit, ht: !!c.ht, type: c.type, per: !!c.per, date: App.today()}); $('m-perl').hidden = !R.out.some(p => p.use); $('m-perl').style.display = $('m-perl').hidden ? 'none' : '';
      const was = new Map(App.lib.map(p => [p.id, p])), flagged = new Set(R.sus.map(x => x.p)); let up = 0; for (const p of R.out) { const o = was.get(p.id); if (!o) continue; if (o.p !== p.p) up++; if (o.p > 0 && p.p > 0 && (p.p / o.p > 3 || o.p / p.p > 3) && !flagged.has(p)) R.sus.push({p, t: `prix passé de ${eur(o.p, 2)} à ${eur(p.p, 2)}`}); }
      const est = R.out.filter(p => p.est).length, pick = [], fam = new Set(); for (const p of R.out) if (pick.length < 4 && !fam.has(p.use || p.k)) { fam.add(p.use || p.k); pick.push(p); } for (const p of R.out) { if (pick.length >= 4) break; if (!pick.includes(p)) pick.push(p); }
      const some = (n, a, b = a + 's') => `${nb(n, 0)} ${n > 1 ? b : a}`, notes = [up && some(up, 'prix sera mis à jour', 'prix seront mis à jour'), R.bad.length && `${some(R.bad.length, 'ligne ignorée', 'lignes ignorées')}, sans nom ou sans prix (${R.bad.slice(0, 5).join(', ')}${R.bad.length > 5 ? '…' : ''})`, R.dup && some(R.dup, 'doublon ignoré', 'doublons ignorés'), est && `${some(est, 'produit')} avec des dimensions ou un conditionnement estimés`].filter(Boolean);
      $('prev').innerHTML = R.out.length ? `<p><b>${some(R.out.length, 'produit prêt', 'produits prêts')}.</b> Vérifiez les prix et les dimensions de ces exemples.</p><div class="scroll"><table><tbody>${pick.map(line).join('')}</tbody></table></div>${notes.length ? `<p class="mute">${notes.join('. ')}.</p>` : ''}${R.sus.length ? `<details class="note" style="margin-top:12px"><summary style="cursor:pointer"><b>${some(R.sus.length, 'valeur douteuse', 'valeurs douteuses')}</b></summary>${R.sus.slice(0, 30).map(x => `<p style="margin:8px 0 0">${esc(x.p.n)}${x.line ? `, ligne ${x.line}` : ''} : ${esc(x.t)}</p>`).join('')}${R.sus.length > 30 ? '<p>…</p>' : ''}</details><label class="chk"><input type="checkbox" id="m-skip">Ne pas importer ces lignes douteuses</label>` : ''}` : '<p class="note">Indiquez au moins les colonnes Nom et Prix.</p>'; $('dok').disabled = !R.out.length;
    }
    function done() {
      const skip = $('m-skip')?.checked, c = conf(); calc(); const no = new Set(skip ? R.sus.map(x => x.p) : []), L = R.out.filter(p => !no.has(p)); if (!L.length) return; close();
      try { delete memo[seen]; memo[seen] = c; localStorage.setItem('atelier.imp', JSON.stringify(Object.fromEntries(Object.entries(memo).slice(-20)))); } catch {}
      const r = App.addLib(L), old = stale().length; App.toast(`${nb(r.added, 0)} produit${r.added > 1 ? 's' : ''} ajouté${r.added > 1 ? 's' : ''}, ${nb(r.changed, 0)} prix mis à jour, ${nb(r.same, 0)} inchangé${r.same > 1 ? 's' : ''}.${old ? ` ${old} article${old > 1 ? 's' : ''} du projet à actualiser dans l’onglet Budget.` : ''}`);
    }
    start(T.slice().sort((a, b) => b.score - a.score || b.rows.length - a.rows.length)[0]);
  }
  function planSvg(st, big = 0) {                                // plan au trait, autonome ; big : avec les noms de pièces
    const p = st.rooms.flatMap(r => r.pts); if (!p.length) return ''; const x = p.map(q => q[0]), y = p.map(q => q[1]), X = Math.min(...x) - 20, Y = Math.min(...y) - 20, W = Math.max(...x) + 20 - X, H = Math.max(...y) + 20 - Y, path = r => `M${r.pts.map(q => q.join(' ')).join('L')}Z`, fs = Math.max(W, H * 1.6) / 44;
    const label = r => { const c = M.centroid(r.pts), n = esc(r.name), a = nb(M.area(r.pts)) + ' m²', w = Math.max(r.name.length, a.length) * fs * .58 + fs; return `<g transform="translate(${c[0]} ${c[1]})"><rect x="${-w / 2}" y="${-fs * 1.45}" width="${w}" height="${fs * 2.9}" rx="${fs * .5}" fill="#fff" stroke="#999" stroke-width="1"/><text text-anchor="middle" font-family="sans-serif" font-size="${fs}" fill="#111" stroke="none"><tspan x="0" y="${-fs * .2}" font-weight="700">${n}</tspan><tspan x="0" y="${fs}">${a}</tspan></text></g>`; };
    return `<svg class="qp" viewBox="${X} ${Y} ${W} ${H}">${st.rooms.map(r => `<path d="${path(r)}" stroke="#222" stroke-width="${M.T * 2}"/>`).join('')}${st.rooms.map(r => `<path d="${path(r)}" stroke="none"/>`).join('')}${st.openings.map(o => { const R = st.rooms.find(r => r.id === o.room); if (!R) return ''; const e = M.edge(R, o.edge); return `<rect x="0" y="${-M.T}" width="${o.p.w}" height="${M.T}" transform="translate(${e.a[0] + e.u[0] * o.t} ${e.a[1] + e.u[1] * o.t}) rotate(${Math.atan2(e.u[1], e.u[0]) * 180 / Math.PI})"/>`; }).join('')}${st.items.slice().sort((a, b) => (a.z + a.h) - (b.z + b.h)).map(i => `<g transform="translate(${i.x} ${i.y}) rotate(${i.r})">${SYM(i.p.k, i.w, i.d)}</g>`).join('')}${big ? st.rooms.map(label).join('') : ''}</svg>`;
  }
  const QCSS = `.q{font:12px/1.45 "Instrument Sans",system-ui,sans-serif;color:#222;background:#fff;max-width:190mm;margin:auto;padding:4px}.q h1{font-size:28px;line-height:1.15;margin:0;color:#222}.q h2{font-size:15px;margin:20px 0 4px;color:#222;break-after:avoid}.q header{display:flex;justify-content:space-between;gap:24px;margin-bottom:10px}.q header p{margin:4px 0 0}.q .by{white-space:pre-line;text-align:right}.q .key{display:flex;gap:28px;border:solid #222;border-width:1px 0;padding:9px 0;margin:12px 0}.q .key b{display:block;font-size:17px}.q table{width:100%;border-collapse:collapse;margin:6px 0 14px}.q td,.q th{border-bottom:1px solid #ddd;padding:4px 7px 4px 0;text-align:left;color:#222;font-size:11.5px;vertical-align:top}.q th{font-weight:600}.q .n{text-align:right;white-space:nowrap}.q tr,.q .end,.q .qp,.q img{break-inside:avoid}.q .c td{background:#f3f1f4;font-weight:700;padding-left:6px;break-after:avoid;-webkit-print-color-adjust:exact;print-color-adjust:exact}.q small,.q .mute{color:#666;font-size:10.5px}.q .end{display:grid;grid-template-columns:1fr 1fr;gap:28px;align-items:start}.q .g td{font-size:17px;font-weight:700;border-bottom:0}.q img{display:block;width:100%;max-height:95mm;object-fit:contain;margin:6px auto}.q .qp{display:block;width:100%;max-height:105mm;margin:10px auto;fill:#fff;stroke:#555;stroke-width:1.5}.q .dk{fill:#555}.q .rug{fill:#f3e6e2}.q .leaf{fill:#9db894}@page{margin:14mm;@bottom-right{content:counter(page) " / " counter(pages);font:10px sans-serif;color:#666}}`;
  function quote() {                                             // document imprimable autonome
    const st = App.st, t = App.tot, P = App.pref(), url = P.photo && shot.key === shotKey() && st.rooms.length ? shot.url : ''; let c = '';
    const tr = l => (l.c !== c ? `<tr class="c"><td colspan="7">${esc(c = l.c)}</td><td class="n">${eur(t.cats[c], 2)}</td></tr>` : '') + `<tr><td>${esc(l.n)}${l.src === 'ind' ? ' *' : ''}${l.gam || l.ref ? ` <small>${esc([l.gam, l.ref && 'réf. ' + l.ref].filter(Boolean).join(', '))}</small>` : ''}</td><td>${esc(l.s)}</td><td class="n">${qty(l)}</td>${l.todo ? '<td class="n" colspan="5">À chiffrer</td>' : `<td class="n">${eur(l.pu, 2)}</td><td class="n">${l.net ? nb(l.net * 100) + ' %' : ''}</td><td class="n">${eur(l.ht, 2)}</td><td class="n">${l.labHt ? eur(l.labHt, 2) : ''}</td><td class="n">${eur(l.ttc, 2)}</td>`}</tr>`;
    return `<style>${QCSS}</style><div class="q"><header><div><h1>${esc(st.name)}</h1><p>Estimation établie le ${App.today()}${st.client ? `<br>Client : <b>${esc(st.client)}</b>` : ''}</p></div>${P.by ? `<p class="by">${esc(P.by)}</p>` : ''}</header>
      <div class="key"><span>Total TTC<b>${eur(t.ttc, 2)}</b></span><span>Total HT<b>${eur(t.ht, 2)}</b></span><span>Surface<b>${nb(st.rooms.reduce((s, r) => s + M.area(r.pts), 0))} m²</b></span><span>Pièces<b>${st.rooms.length}</b></span></div>
      ${url ? `<img src="${url}" alt="">` : ''}${P.plan ? planSvg(st, 1) : ''}<h2>Détail</h2><table><thead><tr><th>Article</th><th>Fournisseur</th><th class="n">Quantité</th><th class="n">Prix TTC<br><small>base 20 %</small></th><th class="n">Remise</th><th class="n">Fourniture HT</th><th class="n">Pose HT</th><th class="n">Total TTC</th></tr></thead><tbody>${t.L.map(tr).join('') || '<tr><td colspan="8">Aucun article.</td></tr>'}</tbody></table>
      <div class="end"><div><h2>Par pièce, TTC</h2><table>${byRoom(t).map(([n, v]) => `<tr><td>${esc(n)}</td><td class="n">${eur(v, 2)}</td></tr>`).join('')}</table></div><div><h2>Récapitulatif</h2><table>${sums(t, st.set).map(([n, v]) => `<tr><td>${n}</td><td class="n">${eur(v, 2)}</td></tr>`).join('')}<tr class="g"><td>Total TTC</td><td class="n">${eur(t.ttc, 2)}</td></tr></table></div></div>
      <p class="mute">${t.ind ? '* Prix indicatif, à confirmer auprès du fournisseur. ' : ''}${t.todo ? `${t.todo} poste(s) restent à chiffrer et ne sont pas comptés. ` : ''}Estimation établie à partir du plan, sans valeur de devis.</p></div>`;
  }
  function quoteDialog() {
    const P = App.pref(), chk = (id, l, on) => `<label class="chk"><input type="checkbox" id="${id}"${on ? ' checked' : ''}>${l}</label>`; freshShot();
    open(`<h2>Estimation à imprimer</h2><p class="mute">${App.boxed() ? 'Un fichier à ouvrir puis à imprimer depuis votre navigateur.' : 'Dans la fenêtre d’impression, choisissez « Enregistrer en PDF » pour l’envoyer.'}</p>${field('q-client', 'Client', App.st.client || '', 'type="text"')}<label for="q-by">Vos coordonnées (facultatif)<textarea id="q-by" rows="3" placeholder="Nom, adresse, téléphone…">${esc(P.by)}</textarea></label>${chk('q-photo', 'Vue 3D', P.photo)}${chk('q-plan', 'Plan', P.plan)}<div class="acts"><button class="btn" id="dno">Annuler</button><button class="btn pri" id="dok">${App.boxed() ? 'Enregistrer' : 'Imprimer'}</button></div>`);
    $('dno').onclick = close; $('dok').onclick = async () => {
      App.pref({by: $('q-by').value.trim(), photo: $('q-photo').checked, plan: $('q-plan').checked}); const c = $('q-client').value.trim(); if (c !== App.st.client) { App.st.client = c; App.commit(); }
      $('dok').disabled = true; $('dok').textContent = 'Préparation…'; await freshShot(); close(); App.printQuote();
    };
  }

  /* ---------- tous les projets ---------- */
  const gone = new Map(); let editing = '';                       // projets supprimés tant que la fenêtre est ouverte
  function note(t) { const e = $('pjnote'); if (e) e.textContent = t; }
  function projects() {
    if (!dlg.open || !$('pjl')) { gone.clear(); editing = ''; }
    const L = App.projects(), when = t => t ? new Date(t).toLocaleString('fr-FR', {day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit'}) : '', cur = App.st.id, sc = dlg.scrollTop;
    const row = p => {
      if (p.bad) return `<li class="pj bad"><span class="pjp"></span><div><b>Projet illisible</b><br><span class="mute">${nb(p.text.length / 1024, 0)} Ko, ${when(p.at) || 'date inconnue'}</span></div><div class="pja"><button data-pj="export" data-id="${esc(p.id)}">Récupérer</button><button data-pj="drop" data-id="${esc(p.id)}">Supprimer</button></div></li>`;
      const s = p.st, id = esc(p.id); let ttc = null; try { ttc = M.totals(s).ttc; } catch {}
      return `<li class="pj${p.id === cur ? ' on' : ''}"><button class="pjp" data-pj="open" data-id="${id}" aria-label="Ouvrir ${esc(p.name)}">${planSvg(s) || '<i>Plan vide</i>'}</button><div>${editing === p.id ? `<input type="text" id="pjn" aria-label="Nom du projet" maxlength="200" value="${esc(p.name)}">` : `<button class="pjo" data-pj="open" data-id="${id}">${esc(p.name)}</button>`}<span class="mute">${s.client ? esc(s.client) + ', ' : ''}${s.rooms.length} pièce${s.rooms.length > 1 ? 's' : ''}, ${nb(s.rooms.reduce((a, r) => a + M.area(r.pts), 0))} m²${ttc == null ? '' : `, <b>${eur(ttc)}</b>`}<br>${p.id === cur ? 'Ouvert, ' : ''}modifié le ${when(p.at)}</span></div>
        <div class="pja"><button data-pj="name" data-id="${id}">${editing === p.id ? 'Valider' : 'Renommer'}</button><button data-pj="copy" data-id="${id}">Dupliquer</button><button data-pj="export" data-id="${id}">Exporter</button><button data-pj="drop" data-id="${id}">Supprimer</button></div></li>`;
    };
    open(`<h2>Mes projets</h2><p class="mute" id="pjnote" role="status">${App.savedText()}. Les projets restent dans ce navigateur : gardez une sauvegarde ailleurs.</p><div class="acts"><button class="btn pri" data-pj="backup">Tout sauvegarder</button><button class="btn" data-pj="load">Ouvrir ou restaurer</button><button class="btn" data-pj="new">Nouveau projet</button></div>
      <ul id="pjl">${[...gone].map(([id, g]) => `<li class="pj del"><span>« ${esc(g.name)} » supprimé</span><button class="btn" data-pj="undo" data-id="${esc(id)}">Annuler</button></li>`).join('')}${L.map(row).join('')}</ul><div class="acts"><button class="btn" id="dno">Fermer</button></div>`);
    dlg.scrollTop = sc; $('dno').onclick = close; const f = $('pjn'); if (f) { f.focus(); f.select(); f.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); done(); } if (e.key === 'Escape') { e.preventDefault(); editing = ''; projects(); } }; }
    const done = () => { const v = $('pjn').value, id = editing; editing = ''; App.renameProject(id, v); projects(); };
    dlg.querySelectorAll('[data-pj]').forEach(b => b.onclick = () => {
      const id = b.dataset.id, p = L.find(q => q.id === id), a = b.dataset.pj; if (editing && $('pjn') && !['name', 'drop'].includes(a)) { App.renameProject(editing, $('pjn').value); editing = ''; }
      if (a === 'open') { close(); App.openProject(id); } else if (a === 'name') { if (editing === id) return done(); if (editing) App.renameProject(editing, $('pjn').value); editing = id; projects(); }
      else if (a === 'copy') { App.copyProject(id); projects(); } else if (a === 'export') App.exportProject(p); else if (a === 'backup') App.backup(); else if (a === 'load') App.openPicker(); else if (a === 'new') templates();
      else if (a === 'drop') { if (editing === id) editing = ''; gone.set(id, {name: p.name, back: App.dropProject(id)}); projects(); } else if (a === 'undo') { gone.get(id).back(); gone.delete(id); projects(); }
    });
  }
  function shopping() {
    const t = App.tot, room = id => App.st.rooms.find(r => r.id === id)?.name || 'Général', L = [['Fournisseur', 'Référence', 'Article', 'Gamme', 'Catégorie', 'Pièces', 'Quantité', 'Unité', 'Prix unitaire TTC (base 20 %)', 'Remise %', 'Fourniture HT', 'Pose HT', 'Total TTC', 'Nature du prix', 'Lien']];
    for (const l of t.L.slice().sort((a, b) => a.s.localeCompare(b.s))) L.push([l.s, l.ref, l.n, l.gam, l.c, Object.keys(l.rooms).map(room).join(', '), M.r2(l.buy), l.pn || (l.u === 'ml' ? 'm' : l.u), ...l.todo ? ['', '', '', '', ''] : [M.r2(l.pu), M.r2(l.net * 100), l.ht, l.labHt, l.ttc], l.todo ? 'à chiffrer' : {ind: 'indicatif', imp: 'catalogue ' + (l.date || ''), man: 'saisi'}[l.src], IMP.link(l.url)]);
    const end = (n, v) => [n, ...Array(11).fill(''), v]; L.push([], ...sums(t, App.st.set).map(([n, v]) => end(n, v)), end('Total TTC', t.ttc)); return IMP.toCSV(L);
  }
  return {$, esc, eur, nb, morph, filters, cards, more() { shown += 120; cards(false); }, inspector, budget, suppliers, templates, welcome, help, product, toCheck, importer, quote, quoteDialog, projects, note, freshShot, shopping, open, close, ask, stale, all};
})();
