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
  const src = new WeakMap(); function fill(el) { const [it, mode] = src.get(el), v = Kit.pic(it, mode, () => refill(), () => el.isConnected); if (v) { el.innerHTML = `<img alt="" src="${v.url}">`; wait.delete(el); } else wait.add(el); }
  const wait = new Set(), refill = () => { for (const el of [...wait]) el.isConnected ? fill(el) : wait.delete(el); };
  function pics(root, find) { root.querySelectorAll('.th').forEach(el => { const it = find(el.dataset.t); if (!it) return; src.set(el, [it, el.dataset.m || 'small']); eye.observe(el); }); }
  const thumb = p => `<span class="th" data-t="${esc(p.id)}">${sketch(p)}</span>`;
  const pPrice = p => (p.g ? p.g[App.st.set.g] : p.p) ?? 0;
  const field = (id, l, v, x = 'type="number" step="any"') => `<label for="${id}">${l}<input id="${id}" ${x} value="${esc(v)}"></label>`;
  const all = () => [...App.lib, ...CAT.items, ...CAT.openings];
  let shown = 60;

  /* ---------- bibliothèque ---------- */
  function filters() {
    const c = $('fcat').value, s = $('fsup').value, sup = [...new Set(App.lib.map(p => p.s))].sort((a, b) => a.localeCompare(b));
    $('chips').innerHTML = ['', ...CAT.cats].map(x => `<button data-cat="${esc(x)}" class="${x === c ? 'on' : ''}">${esc(x || 'Tout')}</button>`).join(''); $('fsup').hidden = !sup.length;
    $('fcat').innerHTML = opt('', 'Catégories', c) + CAT.cats.map(x => opt(x, x, c)).join('');
    $('fsup').innerHTML = opt('', 'Fournisseurs', s) + [CAT.GEN, ...sup].map(x => opt(x, x, s)).join('');
  }
  function cards(reset = true) {
    if (reset) shown = 60;
    const q = IMP.norm($('q').value).split(/\s+/).filter(Boolean), c = $('fcat').value, s = $('fsup').value;
    const L = all().filter(p => (!c || p.c === c) && (!s || p.s === s) && q.every(w => IMP.norm(`${p.n} ${p.c} ${p.s} ${p.ref || ''}`).includes(w)));
    let last = ''; const group = !q.length && !c;
    if (group) { const o = Object.fromEntries(CAT.cats.map((x, i) => [x, i])); L.sort((a, b) => (o[a.c] ?? 99) - (o[b.c] ?? 99)); }
    const n = group && !App.lib.length ? L.length : shown;
    $('cards').innerHTML = L.slice(0, n).map(p => (group && p.c !== last ? `<h3>${esc(last = p.c)}</h3>` : '') +
      `<button class="pc" draggable="true" data-add="${esc(p.id)}" title="Cliquer pour placer, ou glisser sur le plan">${thumb(p)}<b>${esc(p.n)}</b><span>${nb(p.w, 0)} × ${nb(p.open ? p.h : p.d, 0)} cm${p.est ? ' (à vérifier)' : ''}</span>${p.src !== 'ind' ? `<span>${esc(p.s)}</span>` : ''}<strong>${p.src === 'ind' ? '≈ ' : ''}${eur(pPrice(p), pPrice(p) % 1 ? 2 : 0)}${p.u === 'ml' ? ' / m' : ''}</strong></button>`).join('')
      + (L.length > n ? `<button class="btn full" data-act="more">Afficher plus (${nb(L.length - n, 0)} restants)</button>` : '')
      + (L.length ? '' : `<p class="none">Aucun produit ne correspond. Vous pouvez l’ajouter vous-même ou importer le catalogue du fournisseur.</p>`)
      + `<button class="btn full" data-act="newprod">Ajouter un produit</button>`;
    const by = new Map(L.slice(0, n).map(p => [p.id, p])); pics($('cards'), id => by.has(id) && Kit.asItem(by.get(id)));
  }

  /* ---------- propriétés ---------- */
  const seg = (cur, prices, act) => `<div class="seg">${TIERS.map((t, i) => `<button data-act="${act}" data-v="${i}" class="${cur === i ? 'on' : ''}" aria-pressed="${cur === i}">${t}${prices ? `<small>${eur(prices[i])}</small>` : ''}</button>`).join('')}</div>`;
  const COLS = ['', '#ffffff', '#d6bd9b', '#8a5a3c', '#4a3a35', '#c96f55', '#d9a441', '#6f8f78', '#55708a', '#6d4257', '#9b9b9b', '#2b2b2f'];
  function shopsFor(n) { return `<div class="shops">${CAT.shops.map(([s, d]) => `<a target="_blank" rel="noopener" href="https://www.google.com/search?q=${encodeURIComponent(`site:${d} ${n}`)}">${s}</a>`).join('')}</div>`; }
  function similar(it) {
    const p = it.p, size = q => Math.abs(q.w - (it.w ?? p.w)) + (p.open ? 0 : Math.abs(q.d - it.d));
    return all().filter(q => q.id !== p.id && !!q.open === !!p.open && (p.open ? (q.z === 0) === (p.z === 0) : q.k === p.k && q.c === p.c)).sort((a, b) => size(a) - size(b)).slice(0, 8).sort((a, b) => pPrice(a) - pPrice(b));
  }
  function inspector() {
    const st = App.st, o = App.obj(), el = $('insp'), x = '<button class="close" data-act="closeinsp" aria-label="Fermer">×</button>'; let h = x;
    if (!o) {
      const t = App.tot;
      h += `<h2>${esc(st.name)}</h2>${field('f-name', 'Nom du projet', st.name, 'type="text"')}${field('f-client', 'Client', st.client || '', 'type="text"')}
      <h3>Gamme de prix par défaut</h3><p class="mute">S’applique à tout le mobilier générique.</p>${seg(st.set.g, null, 'gamme')}
      ${field('s-budget', 'Budget visé (€ TTC)', st.set.budget)}
      <h3>Pièces</h3>${st.rooms.map(r => `<button class="alt" data-room="${r.id}"><span>${esc(r.name)}<br><span class="mute">${nb(M.area(r.pts))} m²</span></span><b>${eur(t.rooms[r.id])}</b></button>`).join('') || '<p class="mute">Aucune pièce pour l’instant.</p>'}
      ${App.warns.length ? `<h3>À vérifier</h3>${App.warns.slice(0, 12).map(w => `<button class="alt" data-item="${esc(w.ids[0])}">${esc(w.t)}</button>`).join('')}` : ''}
      <h3>Raccourcis</h3><p class="mute">R pivote, Suppr efface, Ctrl+D duplique, Ctrl+Z annule, les flèches déplacent de 1 cm (Maj : 10 cm). Alt désactive l’aimantation.</p>`;
    } else if (App.sel.t === 'room') {
      const q = M.takeoff(st, o), F = (use, k, l) => `<label for="r-${k}">${l}<select id="r-${k}">${opt('', 'Ne pas chiffrer', o[k])}${CAT.finishes.filter(f => f.use === use).map(f => opt(f.id, `${f.n} (≈ ${nb((st.set.fp[f.id] ?? f.p) / f.pack)} €/${use === 'skirt' ? 'm' : 'm²'})`, o[k])).join('')}</select></label>`;
      h += `<h2>${esc(o.name)}</h2><p class="price">${eur(App.tot.rooms[o.id])}</p><p class="mute">${nb(q.floor, 2)} m² au sol, ${nb(q.walls)} m² de murs, ${nb(q.skirt)} m de plinthes, ${nb(q.volume)} m³</p>
      <div class="acts"><button class="btn pri" data-act="furnish">Meubler automatiquement</button></div>
      <div class="g2">${field('r-name', 'Nom', o.name, 'type="text"')}<label for="r-type">Type<select id="r-type">${CAT.types.map(t => opt(t, t, o.type)).join('')}</select></label></div>
      <h3>Forme de la pièce</h3><div class="shapes">${Object.entries(M.SHAPES).map(([k, [n, u]]) => `<button data-act="shape" data-v="${k}" class="${o.shape === k ? 'on' : ''}"><svg viewBox="-2 -2 40 32"><path d="M${u.map(([a, b]) => a * 36 + ' ' + b * 28).join('L')}Z"/></svg>${n}</button>`).join('')}</div>
      <p class="mute" style="margin-top:8px">Appuyez de nouveau sur une forme pour la faire tourner. Sur le plan, le « + » d’un mur ajoute un angle, autant de fois que vous voulez.</p>
      <h3>Revêtements</h3>${F('floor', 'floor', 'Sol')}${F('wall', 'wall', 'Murs')}${F('ceil', 'ceil', 'Plafond')}${F('skirt', 'skirt', 'Plinthes')}
      <h3>Dimensions (cm)</h3><div class="wl">${field('r-h', 'Hauteur', o.h)}${M.edges(o).map(e => field('r-len' + e.i, `Mur ${e.i + 1}`, Math.round(e.len))).join('')}</div>
      <p class="mute" style="margin-top:8px">Touchez un angle sur le plan pour le déplacer ou le retirer.</p>
      <div class="acts"><button class="btn" data-act="empty">Vider la pièce</button><button class="btn del" data-act="del">Supprimer</button></div>`;
    } else {
      const p = o.p, open = App.sel.t === 'opening', pu = M.unitPrice(st, o), ind = o.price == null && p.src === 'ind', url = IMP.link(p.url), sim = similar(o);
      h += `<div class="th hero" data-t="sel" data-m="big"></div><h2>${esc(p.n)}</h2><p class="mute">${esc(p.s)}${p.ref ? `, réf. ${esc(p.ref)}` : ''}${url ? ` <a href="${esc(url)}" target="_blank" rel="noopener">Voir la fiche</a>` : ''}</p>
      <p class="price">${ind ? '≈ ' : ''}${eur(p.u === 'ml' ? pu * o.w / 100 : pu, pu % 1 ? 2 : 0)}</p><p class="mute">${ind ? 'Prix indicatif TTC, à remplacer par un prix réel' : o.price != null ? 'Prix saisi, TTC' : 'Prix catalogue TTC' + (p.date ? ' du ' + esc(p.date) : '')}</p>
      ${p.g ? seg(o.price != null ? -1 : o.g ?? st.set.g, p.g, 'tier') : ''}
      <div class="g2">${field('i-price', p.u === 'ml' ? 'Prix TTC au mètre' : 'Prix TTC unitaire', o.price ?? '', `type="number" min="0" step="any" placeholder="${pu}"`)}${field('i-disc', 'Remise (%)', o.disc || 0, 'type="number" min="0" max="100" step="any"')}</div>
      <label class="chk"><input type="checkbox" id="i-owned"${o.owned ? ' checked' : ''}>${open ? 'Existant, ne pas chiffrer' : 'Déjà possédé, ne pas chiffrer'}</label>
      ${open ? `<div class="g3">${field('o-w', 'Largeur', p.w)}${field('o-h', 'Hauteur', p.h)}${field('o-z', 'Allège', p.z)}</div>${field('o-t', 'Distance depuis l’angle (cm)', Math.round(o.t))}${p.k === 'door' ? '<div class="acts"><button class="btn" data-act="flip">Inverser les gonds</button><button class="btn" data-act="out">Changer le sens</button></div>' : ''}`
      : `<div class="g3">${field('i-w', 'Largeur', o.w)}${field('i-d', 'Profondeur', o.d)}${field('i-h', 'Hauteur', o.h)}</div><div class="g2">${field('i-z', 'Hauteur de pose', o.z)}${field('i-r', 'Rotation (°)', Math.round(o.r))}</div>
      <h3>Couleur</h3><div class="sw">${COLS.map(c => `<button data-act="col" data-v="${c}" class="${(o.col || '') === c ? 'on' : ''}" aria-label="${c || 'Couleur par défaut'}" title="${c || 'Par défaut'}" style="background:${c || 'linear-gradient(135deg,var(--card) 45%,var(--acc) 46% 54%,var(--card) 55%)'}"></button>`).join('')}</div>`}
      <div class="acts">${open ? '' : '<button class="btn" data-act="rot">Pivoter</button><button class="btn" data-act="dup">Dupliquer</button>'}<button class="btn del" data-act="del">Supprimer</button></div>
      <h3>Passer à un produit réel</h3>${shopsFor(p.n)}<div class="acts"><button class="btn" data-act="real">Saisir le produit trouvé</button></div>
      ${sim.length ? `<h3>Remplacer par</h3>${sim.map(q => `<button class="alt" data-swap="${esc(q.id)}"><span>${esc(q.n)}<br><span class="mute">${q.src === 'ind' ? '' : esc(q.s) + ', '}${nb(q.w, 0)} × ${nb(q.open ? q.h : q.d, 0)} cm</span></span><b>${q.src === 'ind' ? '≈ ' : ''}${eur(pPrice(q))}</b></button>`).join('')}` : ''}`;
    }
    const f = document.activeElement?.id, sc = el.scrollTop, k = App.sel?.id || ''; el.innerHTML = h; if (o?.p) { pics(el, t => t === 'sel' ? {...o, w: o.w ?? o.p.w, d: o.d ?? o.p.d, h: o.h ?? o.p.h, z: o.z ?? o.p.z} : null); const f0 = el.querySelector('.hero'); if (f0) { eye.unobserve(f0); fill(f0); } } if (el.dataset.k === k) { el.scrollTop = sc; if (f && el.contains($(f))) $(f).focus({preventScroll: true}); } else el.scrollTop = 0; el.dataset.k = k;
  }

  /* ---------- budget ---------- */
  let shotKey = '', shotUrl = ''; function photo() {              // photo 3D du projet, refaite quand il change
    const k = JSON.stringify([App.st.rooms, App.st.items, App.st.openings]), draw = () => { const e = $('shot'); if (e && shotUrl) e.innerHTML = `<img alt="Vue 3D du projet" src="${shotUrl}">`; }; draw();
    if (k === shotKey || !App.st.rooms.length) return; shotKey = k; setTimeout(() => View3D.snapshot(1240, 860).then(u => { shotUrl = u; draw(); }).catch(() => $('shot')?.remove()), 60);
  }
  const stale = () => { const m = new Map(App.lib.map(p => [p.id, p])); return [...App.st.items, ...App.st.openings].filter(i => { const p = m.get(i.p.id); return p && p.p !== i.p.p; }); };
  const rows = o => { const max = Math.max(1, ...o.map(x => x[1])); return o.map(([n, v]) => `<div class="bar"><span>${esc(n)}</span><i style="width:${v / max * 100}%"></i><b>${eur(v)}</b></div>`).join(''); };
  const byRoom = t => { const r = App.st.rooms.map(r => [r.name, t.rooms[r.id] || 0]); if (t.rooms['-']) r.push(['Hors pièce', t.rooms['-']]); const rest = t.ttc - r.reduce((s, x) => s + x[1], 0); if (rest > .5) r.push(['Frais et aléas', rest]); return r.sort((a, b) => b[1] - a[1]); };
  const qty = l => l.pack ? `${nb(l.buy, 0)} ${esc(l.pn)}${l.buy > 1 && /^(paquet|carton|rouleau)$/.test(l.pn) ? (l.pn === 'rouleau' ? 'x' : 's') : ''}<br><span class="mute">pour ${nb(l.qty)} ${l.u}</span>` : `${nb(l.qty, 2)}${l.u === 'ml' ? ' m' : ''}`;
  function sums(t, S) {
    const L = [['Fournitures HT', t.goods]]; if (t.work) L.push(['Pose HT', t.work]); if (t.fees) L.push([`Honoraires HT (${nb(S.fees)} %)`, t.fees]); if (t.risk) L.push([`Aléas HT (${nb(S.risk)} %)`, t.risk]); if (t.ship) L.push(['Livraison HT', t.ship]);
    L.push(['Total HT', t.ht], ...t.vats.map(v => [`TVA ${nb(v.rate)} % sur ${eur(v.base, 2)}`, v.amount])); return L;
  }
  function budget() {
    const st = App.st, S = st.set, t = App.tot, gap = S.budget - t.ttc, old = stale(); let c = '';
    const share = t.ttc ? Math.round(t.ind / t.ttc * 100) : 0;
    const vat = (id, l, v) => `<label for="${id}">${l}<select id="${id}">${[20, 10, 5.5, 0].map(x => opt(x, nb(x) + ' %', v)).join('')}</select></label>`;
    $('budget').innerHTML = `<div class="band top bud"><div><h1>${eur(t.ttc)}</h1><p class="lead">toutes taxes comprises</p><p>${S.budget ? (gap >= 0 ? `Il reste ${eur(gap)} sur un budget de ${eur(S.budget)}.` : `Dépassement de ${eur(-gap)} sur un budget de ${eur(S.budget)}.`) : 'Aucun budget visé.'}${share ? ` ${share} % du montant repose encore sur des prix indicatifs.` : ''}</p>
      <div class="acts" style="max-width:460px"><button class="btn pri" data-act="quote">Estimation à imprimer</button><button class="btn" data-act="csv">Liste d’achats CSV</button></div></div><div class="shot" id="shot"></div></div><div class="band rooms"><h2>Coût par pièce</h2>${rows(byRoom(t))}</div>
      <div class="band cols"><div>${old.length ? `<p class="note">${old.length} article(s) du projet ont un nouveau prix catalogue. <button class="btn" data-act="reprice">Mettre à jour les prix</button></p>` : ''}
      <h2>Détail</h2><table class="stack"><thead><tr><th>Article</th><th class="n">Quantité</th><th class="n">Prix TTC</th><th class="n">Pose HT</th><th class="n">Total TTC</th></tr></thead><tbody>${t.L.map((l, i) => (l.c !== c ? `<tr class="cat"><td colspan="5">${esc(c = l.c)} <span class="mute">${eur(t.cats[c])}</span></td></tr>` : '') +
        `<tr><td class="art">${l.fid ? `<span class="tm" style="background-image:url(${Kit.floorCanvas(M.finish(l.fid)).url})"></span>` : `<span class="th tm" data-t="${i}"></span>`}<div>${esc(l.n)}${l.gam ? ` <span class="mute">(${l.gam})</span>` : ''}<br><span class="tag ${l.src}">${l.src === 'ind' ? 'Prix indicatif' : l.src === 'imp' ? esc(l.s) + (l.date ? ', prix du ' + esc(l.date) : '') : 'Prix saisi' + (l.s !== CAT.GEN ? ', ' + esc(l.s) : '')}</span>${IMP.link(l.url) ? ` <a href="${esc(l.url)}" target="_blank" rel="noopener">Fiche</a>` : ''}</div></td><td class="n" data-l="Quantité"><span>${qty(l)}</span></td><td class="n" data-l="Prix TTC"><input type="number" min="0" step="any" id="l-${i}" data-line="${i}" value="${l.pu}" aria-label="Prix TTC de ${esc(l.n)}"></td><td class="n" data-l="Pose HT">${l.labHt ? eur(l.labHt, 2) : '–'}</td><td class="n" data-l="Total TTC"><b>${eur(l.ttc, 2)}</b>${l.net ? `<br><span class="mute">−${nb(l.net * 100)} %</span>` : ''}</td></tr>`).join('') || '<tr><td colspan="5">Placez des meubles pour commencer le chiffrage.</td></tr>'}</tbody></table></div>
      <div><h2>Récapitulatif</h2><table>${sums(t, S).map(([n, v]) => `<tr class="sum"><td>${n}</td><td class="n">${eur(v, 2)}</td></tr>`).join('')}<tr class="big"><td>TTC</td><td class="n">${eur(t.ttc, 2)}</td></tr></table>
      <h2 style="margin-top:26px">Fournitures par fournisseur</h2>${rows(Object.entries(t.sup).sort((a, b) => b[1] - a[1])).replaceAll('class="bar"', 'class="bar" style="grid-template-columns:90px minmax(0,1fr) 84px"')}
      <div class="set"><h2 style="margin-top:26px">Réglages</h2><label class="chk"><input type="checkbox" id="s-labour"${S.labour ? ' checked' : ''}>Inclure la pose</label>
      ${field('s-budget', 'Budget visé (€ TTC)', S.budget)}<div class="g2">${vat('s-vatF', 'TVA fournitures', S.vatF)}${vat('s-vatP', 'TVA pose', S.vatP)}${field('s-waste', 'Chutes revêtements (%)', S.waste)}${field('s-disc', 'Remise globale (%)', S.disc)}${field('s-risk', 'Aléas (%)', S.risk)}${field('s-fees', 'Honoraires (%)', S.fees)}</div>${field('s-ship', 'Livraison (€ TTC)', S.ship)}
      <p class="mute" style="margin-top:10px">Les taux réduits (10 % et 5,5 %) dépendent du logement et des travaux : vérifiez votre cas avant de les appliquer.</p></div></div></div>`;
    pics($('budget'), i => { const id = t.L[+i]?.ids[0], o = [...st.items, ...st.openings].find(x => x.id === id); return o && {...o, w: o.w ?? o.p.w, d: o.d ?? o.p.d, h: o.h ?? o.p.h, z: o.z ?? o.p.z}; });
    photo();
  }

  /* ---------- fournisseurs ---------- */
  function suppliers() {
    const G = {}; for (const p of App.lib) { const g = G[p.s] ??= {n: 0, d: '', e: 0}; g.n++; if (p.est) g.e++; g.d = p.date || g.d; }
    const L = Object.entries(G).sort((a, b) => a[0].localeCompare(b[0])), S = App.st.set;
    $('four').innerHTML = `<div class="band top"><div><h1>Vos catalogues fournisseurs</h1><p>Importez le tarif d’un fournisseur : ses produits rejoignent la bibliothèque avec leurs prix et leurs dimensions. Réimportez le fichier plus tard, les prix se mettent à jour.</p></div>
      <div class="drop" id="drop"><p style="margin-top:0"><b>Déposez un fichier CSV ici</b></p><button class="btn pri" data-act="import">Choisir un fichier</button><p class="mute" style="margin:12px 0 0">Export Excel en CSV, tarif revendeur ou flux d’affiliation. Colonnes reconnues automatiquement.</p></div></div>
      <div class="band cols"><div><h2>Catalogues chargés</h2><table class="stack"><thead><tr><th>Fournisseur</th><th class="n">Produits</th><th class="n">Prix du</th><th class="n">Ma remise (%)</th><th></th></tr></thead><tbody>
      <tr><td><b>Générique</b><br><span class="mute">Ordres de grandeur, sans lien avec une enseigne</span></td><td class="n" data-l="Produits">${CAT.items.length + CAT.openings.length + CAT.finishes.length}</td><td class="n" data-l="Prix du">indicatif</td><td class="n" data-l="Ma remise (%)"><input type="number" min="0" max="100" id="d-gen" data-sup="${CAT.GEN}" value="${S.sd[CAT.GEN] || 0}" aria-label="Remise Générique"></td><td></td></tr>
      ${L.map(([s, g], i) => `<tr><td><b>${esc(s)}</b>${g.e ? `<br><span class="mute">${g.e} sans dimensions complètes</span>` : ''}</td><td class="n" data-l="Produits">${nb(g.n, 0)}</td><td class="n" data-l="Prix du">${esc(g.d || '–')}</td><td class="n" data-l="Ma remise (%)"><input type="number" min="0" max="100" id="d-${i}" data-sup="${esc(s)}" value="${S.sd[s] || 0}" aria-label="Remise ${esc(s)}"></td><td class="n"><button class="btn del" data-delsup="${esc(s)}">Retirer</button></td></tr>`).join('')}</tbody></table>
      <div class="acts"><button class="btn" data-act="newprod">Ajouter un produit à la main</button><button class="btn" data-act="model">Modèle CSV à remplir</button></div></div>
      <div><h2>Où obtenir les fichiers</h2><p><b>Fournisseurs professionnels.</b> Demandez votre tarif revendeur en CSV ou Excel à votre contact commercial.</p><p><b>Grandes enseignes.</b> Leurs prix ne sont pas en accès libre. Celles qui ont un programme d’affiliation y fournissent un flux de produits, après inscription.</p><p><b>Quelques articles.</b> Cherchez-les sur le site de l’enseigne et saisissez prix et dimensions.</p>
      <div class="shops">${CAT.shops.map(([n, d]) => `<a href="https://www.${d}" target="_blank" rel="noopener">${n}</a>`).join('')}</div></div></div>`;
  }

  /* ---------- dialogues ---------- */
  const dlg = $('dlg'), close = () => dlg.close();
  function open(html) { dlg.innerHTML = html; if (!dlg.open) dlg.showModal(); }
  const ask = (title, body, ok, fn) => { open(`<h2>${esc(title)}</h2><p>${esc(body)}</p><div class="acts"><button class="btn" id="dno">Annuler</button><button class="btn pri" id="dok">${esc(ok)}</button></div>`); $('dno').onclick = close; $('dok').onclick = () => { close(); fn(); }; };
  function templates() {
    const T = [['t2', 'Appartement T2', '5 pièces meublées'], ['studio', 'Studio 25 m²', 'Pièce de vie et salle d’eau'], ['cuisine', 'Cuisine', 'Équipée, 13 m²'], ['sdb', 'Salle de bain', '6 m²'], ['vide', 'Plan vierge', 'Dessinez vos pièces']];
    open(`<h2>Nouveau projet</h2><p class="mute">Le projet en cours reste enregistré.</p><div class="tpl">${T.map(t => `<button data-tpl="${t[0]}">${t[1]}<small>${t[2]}</small></button>`).join('')}</div><div class="acts"><button class="btn" id="dno">Annuler</button></div>`);
    $('dno').onclick = close; dlg.querySelectorAll('[data-tpl]').forEach(b => b.onclick = () => { close(); App.open(M.template(b.dataset.tpl)); });
  }
  function product(from) {                                       // from : meuble à remplacer
    const p = from?.p, sup = [...new Set(App.lib.map(x => x.s))], same = p ? [...App.st.items, ...App.st.openings].filter(i => i.p.id === p.id).length : 0;
    open(`<form id="pf"><h2>${p ? 'Produit réel' : 'Nouveau produit'}</h2><p class="mute">Reprenez les informations de la fiche du fournisseur.</p>${field('p-n', 'Nom', p?.n || '', 'type="text" required')}<div class="g2">${field('p-s', 'Fournisseur', '', 'type="text" list="supl" required')}${field('p-ref', 'Référence', '', 'type="text"')}${field('p-p', 'Prix TTC (€)', '', 'type="number" min="0" step="any" required')}${p?.open ? '' : `<label for="p-k">Type<select id="p-k">${CAT.items.map(i => opt(i.id, i.n, p?.id)).join('')}${opt('', 'Autre objet', p ? null : '')}</select></label>`}</div><datalist id="supl">${sup.map(s => `<option value="${esc(s)}">`).join('')}</datalist>
      <div class="g3">${field('p-w', 'Largeur (cm)', from?.w ?? p?.w ?? '', 'type="number" min="1" max="1500" step="any" required')}${field('p-d', p?.open ? 'Épaisseur (cm)' : 'Profondeur (cm)', from?.d ?? p?.d ?? '', 'type="number" min="1" max="1500" step="any" required')}${field('p-h', 'Hauteur (cm)', from?.h ?? p?.h ?? '', 'type="number" min="1" max="1500" step="any" required')}</div>${field('p-url', 'Lien de la fiche', '', 'type="url" placeholder="https://"')}
      ${same > 1 ? `<label class="chk"><input type="checkbox" id="p-all" checked>Remplacer les ${same} exemplaires du projet</label>` : ''}<div class="acts"><button type="button" class="btn" id="dno">Annuler</button><button class="btn pri">Enregistrer</button></div></form>`);
    $('dno').onclick = close;
    $('pf').onsubmit = e => {
      e.preventDefault(); const v = id => $(id)?.value.trim() ?? '', b = p?.open ? p : CAT.items.find(i => i.id === v('p-k')) || IMP.kind(v('p-n'));
      const q = {id: 'imp:' + IMP.norm(v('p-s')) + ':' + IMP.norm(v('p-ref') || v('p-n')), n: v('p-n'), s: v('p-s'), ref: v('p-ref'), c: b.c, k: b.k, w: +v('p-w'), d: +v('p-d'), h: +v('p-h'), z: b.z || 0, p: +v('p-p'), u: 'u', lab: b.lab || 0, url: IMP.link(v('p-url')), src: 'imp', date: App.today(), ...(p?.open ? {open: 1} : {})};
      const every = $('p-all')?.checked; close(); App.addLib([q]);
      if (from) { for (const i of [...App.st.items, ...App.st.openings]) if (i === from || every && i.p.id === p.id) App.swap(i, q); App.commit(); } App.toast('Produit ajouté à la bibliothèque');
    };
  }
  function importer(file, text) {
    const csv = IMP.parseCSV(text), map = IMP.guess(csv.head); if (!csv.rows.length) return App.toast('Ce fichier ne contient aucune ligne lisible. Exportez-le en CSV.');
    const sup = file.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').slice(0, 40), mm = csv.head.some(h => /\bmm\b/i.test(h)), ht = map.p != null && /\bht\b|hors taxe/i.test(csv.head[map.p]);
    open(`<h2>Importer ${esc(file)}</h2><p class="mute">${nb(csv.rows.length, 0)} lignes. Vérifiez la correspondance des colonnes.</p><div class="g2">${field('m-sup', map.s != null ? 'Fournisseur si la colonne est vide' : 'Fournisseur', sup, 'type="text"')}<label for="m-unit">Unité des dimensions<select id="m-unit">${opt('cm', 'Centimètres', mm ? 'mm' : 'cm')}${opt('mm', 'Millimètres', mm ? 'mm' : 'cm')}${opt('m', 'Mètres', '')}</select></label>
      <label for="m-ht">Prix du fichier<select id="m-ht">${opt(0, 'TTC (TVA 20 %)', +ht)}${opt(1, 'HT', +ht)}</select></label>${Object.entries(IMP.FIELDS).map(([k, [l]]) => `<label for="m-${k}">${l}<select id="m-${k}" data-map="${k}">${opt('', 'Aucune colonne', map[k] ?? '')}${csv.head.map((h, i) => opt(i, h || `Colonne ${i + 1}`, map[k] ?? '')).join('')}</select></label>`).join('')}</div><h3>Aperçu</h3><div id="prev" class="scroll"></div><div class="acts"><button class="btn" id="dno">Annuler</button><button class="btn pri" id="dok">Importer</button></div>`);
    let R; const calc = () => {
      const m = {}; dlg.querySelectorAll('[data-map]').forEach(s => { if (s.value !== '') m[s.dataset.map] = +s.value; }); R = IMP.toProducts(csv, m, {supplier: $('m-sup').value.trim(), unit: $('m-unit').value, ht: $('m-ht').value === '1', date: App.today()});
      const est = R.out.filter(p => p.est).length; $('prev').innerHTML = R.out.length ? `<table><tbody>${R.out.slice(0, 4).map(p => `<tr><td>${esc(p.n)}<br><span class="mute">${esc(p.s)}, ${esc(p.c)}</span></td><td class="n">${nb(p.w)} × ${nb(p.d)} × ${nb(p.h)}</td><td class="n">${eur(p.p, 2)}</td></tr>`).join('')}</tbody></table><p class="mute">${nb(R.out.length, 0)} produits prêts${R.bad.length ? `, ${nb(R.bad.length, 0)} ligne(s) ignorée(s) (nom ou prix manquant)` : ''}${est ? `, ${nb(est, 0)} avec des dimensions estimées à vérifier` : ''}.</p>` : '<p>Indiquez au moins les colonnes Nom et Prix.</p>'; $('dok').disabled = !R.out.length;
    };
    dlg.querySelectorAll('select,input').forEach(s => s.onchange = calc); calc(); $('dno').onclick = close;
    $('dok').onclick = () => { calc(); if (!R.out.length) return; close(); const r = App.addLib(R.out); App.toast(`${nb(r.added, 0)} produits ajoutés, ${nb(r.changed, 0)} prix mis à jour, ${nb(r.same, 0)} inchangés`); };
  }
  function quote() {                                             // document imprimable autonome
    const st = App.st, t = App.tot, svg = $('plan'), p = st.rooms.flatMap(r => r.pts), hero = shotUrl ? `<img src="${shotUrl}" alt="" style="display:block;width:100%;max-height:95mm;object-fit:contain;margin:6px auto">` : '', x = p.map(q => q[0]), y = p.map(q => q[1]); let plan = '';
    if (p.length) plan = `<svg viewBox="${Math.min(...x) - 20} ${Math.min(...y) - 20} ${Math.max(...x) - Math.min(...x) + 40} ${Math.max(...y) - Math.min(...y) + 40}" style="width:100%;max-height:90mm;fill:#fff;stroke:#555;stroke-width:1.5"><style>.dk{fill:#555}.rug{fill:#f3e6e2}.leaf{fill:#9db894}</style>${st.rooms.map(r => `<path d="M${r.pts.map(q => q.join(' ')).join('L')}Z" stroke="#222" stroke-width="${M.T * 2}"/>`).join('')}${st.rooms.map(r => `<path d="M${r.pts.map(q => q.join(' ')).join('L')}Z" stroke="none"/>`).join('')}${st.openings.map(o => { const e = M.edge(st.rooms.find(r => r.id === o.room), o.edge); return `<rect x="0" y="${-M.T}" width="${o.p.w}" height="${M.T}" transform="translate(${e.a[0] + e.u[0] * o.t} ${e.a[1] + e.u[1] * o.t}) rotate(${Math.atan2(e.u[1], e.u[0]) * 180 / Math.PI})"/>`; }).join('')}${st.items.slice().sort((a, b) => (a.z + a.h) - (b.z + b.h)).map(i => `<g transform="translate(${i.x} ${i.y}) rotate(${i.r})">${SYM(i.p.k, i.w, i.d)}</g>`).join('')}${st.rooms.map(r => { const c = M.centroid(r.pts); return `<text x="${c[0]}" y="${c[1]}" text-anchor="middle" style="font:700 17px sans-serif;fill:#000;stroke:#fff;stroke-width:5;paint-order:stroke">${esc(r.name)} ${nb(M.area(r.pts))} m²</text>`; }).join('')}</svg>`;
    return `<style>.q{font:12px/1.45 "Instrument Sans",system-ui,sans-serif;color:#222;background:#fff;max-width:190mm;margin:auto;padding:16px}.q h1{font-size:26px;margin:0}.q table{width:100%;border-collapse:collapse;margin:14px 0;font-size:11.5px}.q td,.q th{border-bottom:1px solid #ddd;padding:5px 6px 5px 0;text-align:left;color:#222;font-size:11.5px}.q .n{text-align:right;white-space:nowrap}.q tr{break-inside:avoid}.q .tt{width:auto;margin-left:auto;min-width:85mm}.q .g td{font-size:17px;font-weight:700}@page{margin:14mm}</style><div class="q"><h1>Estimation : ${esc(st.name)}</h1><p>${st.client ? 'Client : ' + esc(st.client) + '. ' : ''}Établie le ${App.today()}. Surface : ${nb(st.rooms.reduce((s, r) => s + M.area(r.pts), 0))} m².</p>${hero}${plan}<table><thead><tr><th>Article</th><th>Fournisseur</th><th class="n">Quantité</th><th class="n">Prix TTC (base 20 %)</th><th class="n">Remise</th><th class="n">Fourniture HT</th><th class="n">Pose HT</th></tr></thead><tbody>${t.L.map(l => `<tr><td>${esc(l.n)}${l.ref ? ' (' + esc(l.ref) + ')' : ''}${l.src === 'ind' ? ' *' : ''}</td><td>${esc(l.s)}</td><td class="n">${qty(l)}</td><td class="n">${eur(l.pu, 2)}</td><td class="n">${l.net ? nb(l.net * 100) + ' %' : ''}</td><td class="n">${eur(l.ht, 2)}</td><td class="n">${l.labHt ? eur(l.labHt, 2) : ''}</td></tr>`).join('')}</tbody></table><table class="tt">${sums(t, st.set).map(([n, v]) => `<tr><td>${n}</td><td class="n">${eur(v, 2)}</td></tr>`).join('')}<tr class="g"><td>Total TTC</td><td class="n">${eur(t.ttc, 2)}</td></tr></table><p>${t.ind ? '* Prix indicatif, à confirmer auprès du fournisseur. ' : ''}Estimation établie à partir du plan, sans valeur de devis.</p></div>`;
  }
  function shopping() {
    const t = App.tot, L = [['Fournisseur', 'Référence', 'Article', 'Catégorie', 'Quantité', 'Unité', 'Prix unitaire TTC (base 20 %)', 'Remise %', 'Fourniture HT', 'Pose HT', 'Total TTC', 'Nature du prix', 'Lien']];
    for (const l of t.L.slice().sort((a, b) => a.s.localeCompare(b.s))) L.push([l.s, l.ref, l.n, l.c, M.r2(l.buy), l.pn || l.u, l.pu, M.r2(l.net * 100), l.ht, l.labHt, l.ttc, {ind: 'indicatif', imp: 'catalogue ' + (l.date || ''), man: 'saisi'}[l.src], l.url]);
    L.push([], ...sums(t, App.st.set).map(([n, v]) => [n, '', '', '', '', '', '', '', '', '', v]), ['Total TTC', '', '', '', '', '', '', '', '', '', t.ttc]); return IMP.toCSV(L);
  }
  return {$, esc, eur, nb, filters, cards, more() { shown += 120; cards(false); }, inspector, budget, suppliers, templates, product, importer, quote, shopping, open, close, ask, stale, all};
})();
