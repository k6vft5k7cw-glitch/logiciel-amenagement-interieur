/* Catalogues automatiques : relus chaque semaine par GitHub (scripts/catalogues.mjs), consultés ici au plus deux fois par jour.
   Leurs produits rejoignent la bibliothèque avec la marque « auto » ; ceux importés ou corrigés par l'utilisateur ne sont jamais remplacés. */
const Feeds = (() => {
  const HOME = 'https://raw.githubusercontent.com/k6vft5k7cw-glitch/logiciel-amenagement-interieur/catalogues/', KEY = 'atelier.auto', okId = v => typeof v === 'string' && /^[a-z0-9-]{1,60}$/.test(v), str = (v, n) => typeof v === 'string' ? v.slice(0, n) : '';
  const S = (() => { let o; try { o = JSON.parse(localStorage.getItem(KEY)); } catch {} return {at: 0, list: [], got: {}, off: {}, gone: {}, ...(o && typeof o === 'object' ? o : {})}; })(), save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch {} };
  const get = async f => { const r = await fetch(HOME + f, {cache: 'no-cache', credentials: 'omit', signal: AbortSignal.timeout?.(30000)}); if (!r.ok) throw Error(r.status); return r.json(); };
  /* Catalogue reçu → bibliothèque : prix et fiches à jour, produits disparus retirés */
  function apply(id, c) {
    const L = (Array.isArray(c.items) ? c.items : []).slice(0, 5000).map(p => { const q = {...p, s: str(c.s, 80), date: str(c.date, 20), src: 'imp', auto: id}; delete q.next; return q.use ? M.saneFinish(q, q.id) : M.saneProduct(q); }).filter(p => p?.id && p.p > 0); if (!L.length) return;
    const has = new Set(L.map(p => p.id)); App.editLib(lib => { const mine = new Set(lib.filter(p => !p.auto).map(p => p.id)); return IMP.merge(lib.filter(p => p.auto !== id || has.has(p.id) || p.ed), L.filter(p => !mine.has(p.id))).lib; });
    S.got[id] = str(c.date, 20); S.gone[id] = Object.keys(c.gone && typeof c.gone === 'object' ? c.gone : {}).slice(0, 20000);
  }
  async function check(force) {
    if (!force && Date.now() - S.at < 12 * 36e5) return; let i; try { i = await get('index.json'); } catch { return; }
    S.list = (Array.isArray(i.list) ? i.list : []).filter(x => x && okId(x.id) && x.n > 0).slice(0, 200).map(x => ({id: x.id, s: str(x.s, 80), n: +x.n, date: str(x.date, 20)})); let n = 0;
    for (const x of S.list) if (!S.off[x.id] && S.got[x.id] !== x.date) { try { apply(x.id, await get(x.id + '.json')); n++; } catch {} }
    S.at = Date.now(); save(); App.redraw(); if (n) { const k = UI.stale().length, g = gone().length; App.toast(`Catalogues mis à jour.${k ? ` ${k} prix du projet ${k > 1 ? 'ont' : 'a'} changé.` : ''}${g ? ` ${g} article${g > 1 ? 's' : ''} du projet n’${g > 1 ? 'existent' : 'existe'} plus.` : ''}${k + g ? ' Voir l’onglet Budget.' : ''}`); }
  }
  /* Articles du projet que leur fournisseur ne propose plus */
  function gone() { const all = new Set(Object.values(S.gone).flat()), lib = new Set(App.lib.map(p => p.id)), st = App.st, seen = new Map(); if (!all.size) return []; for (const i of [...st.items, ...st.openings]) if (i.p.src === 'imp' && all.has(i.p.id) && !lib.has(i.p.id)) (seen.get(i.p.id) || seen.set(i.p.id, []).get(i.p.id)).push(i); return [...seen.values()]; }
  /* Produits réels les plus proches : même type, dimensions puis prix */
  const like = p => App.lib.filter(q => q.k === p.k && !q.use && !!q.open === !!p.open).map(q => [Math.abs(q.w - p.w) / p.w * 2 + Math.abs(q.d - p.d) / Math.max(p.d, 20) + Math.abs(q.h - p.h) / Math.max(p.h, 20) * .5 + Math.abs(Math.log((q.p + 1) / ((p.p || 0) + 1))) * .8 + (q.est ? .3 : 0), q]).sort((a, b) => a[0] - b[0]).slice(0, 3).map(x => x[1]);
  function replace() {
    const {esc, eur, nb, $} = UI, G = gone(); if (!G.length) return UI.close(), App.toast('Tous les articles du projet sont encore vendus.');
    UI.open(`<h2>Articles qui ne sont plus vendus</h2><p class="mute">Choisissez un produit proche, ou gardez l’article tel quel.</p>${G.map((L, g) => { const p = L[0].p, N = like(p); return `<h3>${esc(p.n)}${L.length > 1 ? ` (${L.length})` : ''}</h3><p class="mute">${esc(p.s)}, ${nb(p.w)} × ${nb(p.open ? p.h : p.d)} cm, ${eur(p.p, 2)}</p>${N.map((q, n) => `<button class="alt" data-g="${g}" data-n="${n}"><span>${esc(q.n)}<br><span class="mute">${esc(q.s)}, ${nb(q.w)} × ${nb(q.open ? q.h : q.d)} cm</span></span><b>${eur(q.p, 2)}</b></button>`).join('') || '<p>Rien d’équivalent dans vos catalogues.</p>'}`; }).join('')}<div class="acts"><button class="btn" id="dno">Fermer</button></div>`); $('dno').onclick = UI.close;
    $('dlg').querySelectorAll('[data-g]').forEach(b => b.onclick = () => { const L = G[+b.dataset.g], q = like(L[0].p)[+b.dataset.n]; let n = 0; for (const i of L) if (App.swap(i, q) !== false) n++; if (!n) return; App.commit(); replace(); App.toast(`Remplacé par « ${q.n} »`, {undo: true}); });
  }
  /* Retirer ou reprendre un catalogue automatique */
  const of = s => S.list.find(x => IMP.norm(x.s) === IMP.norm(s));
  const stop = s => { const x = of(s); if (!x) return; S.off[x.id] = 1; delete S.got[x.id]; delete S.gone[x.id]; save(); };
  const act = {autogone: replace, async autoon(b) { const id = b.dataset.id; if (!okId(id)) return; b.disabled = true; delete S.off[id]; try { apply(id, await get(id + '.json')); save(); App.redraw(); } catch { S.off[id] = 1; b.disabled = false; App.toast('Ce catalogue n’a pas pu être chargé. Vérifiez votre connexion.'); } }};
  return {check, gone, stop, of, act, get list() { return S.list; }, off: id => !!S.off[id]};
})();
