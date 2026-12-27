/* Éditeur 2D : rendu SVG et interactions souris / tactile. App (app.js) fournit état, sélection et historique. */
const Plan = (() => {
  const svg = document.getElementById('plan'), V = {s: .9, x: 60, y: 60}, ptr = new Map();
  const coarse = matchMedia('(pointer:coarse)');
  let finger = false, drag = null, tool = null, draft = null, pinch = null, measure = null, corner = null;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  const m = v => (v / 100).toFixed(2).replace('.', ',');
  const world = e => { const b = svg.getBoundingClientRect(); return [(e.clientX - b.left - V.x) / V.s, (e.clientY - b.top - V.y) / V.s]; };
  const path = pts => 'M' + pts.map(p => p.join(' ')).join('L') + 'Z';

  function text(x, y, t, size, cls = '', a = 0) { return `<text transform="translate(${x} ${y}) rotate(${a}) scale(${1 / V.s})" font-size="${size}" class="${cls}" text-anchor="middle" dominant-baseline="central">${esc(t)}</text>`; }
  const upright = a => { a = (a + 360) % 360; return a > 90 && a <= 270 ? a - 180 : a; };

  function opening(st, o, sel) {
    const R = st.rooms.find(r => r.id === o.room), e = M.edge(R, o.edge), T = M.openDepth(st, o), w = o.p.w, x = e.a[0] + e.u[0] * o.t, y = e.a[1] + e.u[1] * o.t, a = Math.atan2(e.u[1], e.u[0]) * 180 / Math.PI;
    let s = `<rect x="0" y="${-T - .5}" width="${w}" height="${T + 1}" class="hole"/>`;
    if (o.p.k === 'window' || o.p.k === 'bay') s += `<rect x="0" y="${-T + 2}" width="${w}" height="${T - 4}" class="glass"/><path d="M0 ${-T / 2}H${w}${o.p.k === 'bay' ? `M${w / 2} ${-T}V0` : ''}" class="ol"/>`;
    else if (o.p.k === 'slide') s += `<rect x="${(M.slideEnd(st, o) ? 1 : -1) * w * .85}" y="1" width="${w}" height="4.5" rx="1" class="leafd"/>`;
    else if (o.p.k === 'door') {
      const h = o.flip ? w : 0, d = o.out ? -1 : 1, y0 = o.out ? -T : 0, arc = (o.flip ? 1 : 0) ^ (o.out ? 1 : 0);
      s += `<path d="M${h} ${y0}V${y0 + d * w}A${w} ${w} 0 0 ${arc ? 1 : 0} ${w - h} ${y0}Z" class="swing"/><rect x="${h ? h - 4.5 : 0}" y="${d > 0 ? y0 : y0 - w}" width="4.5" height="${w}" rx="1" class="leafd"/>`;
    }
    return `<g data-o="${o.id}" transform="translate(${x} ${y}) rotate(${a})" class="op${sel ? ' sel' : ''}${App.warns.some(q => q.ids.includes(o.id) && !st.items.some(i => q.ids.includes(i.id))) ? ' bad' : ''}">${s}<rect x="0" y="${-T - 8}" width="${w}" height="${T + 16}" class="hit"/></g>`;
  }

  /* Ouverture sélectionnée : cotes jusqu'à l'angle ou l'ouverture voisine, commandes de la porte */
  const OUT = 30, btn = (a, h, x, y, d, t) => `<g data-h="${h}" class="plus" transform="translate(${x} ${y}) scale(${1 / V.s})"><title>${t}</title><circle r="20" class="hit"/><circle r="14"/><path d="${d}" fill="none" transform="rotate(${a})"/></g>`;
  function openingAids(st, o) {
    const R = st.rooms.find(r => r.id === o.room), e = M.edge(R, o.edge), k = 1 / V.s, w = o.p.w, a = Math.atan2(e.u[1], e.u[0]) * 180 / Math.PI, P = (t, d) => [e.a[0] + e.u[0] * t + e.n[0] * d, e.a[1] + e.u[1] * t + e.n[1] * d];
    const L = M.edgeOpenings(st, R, o.edge).filter(x => x.o !== o), lo = Math.max(0, ...L.filter(x => x.t < o.t).map(x => x.t + x.o.p.w)), hi = Math.min(e.len, ...L.filter(x => x.t > o.t).map(x => x.t)), off = -(M.T + OUT * k / 2 + 6 * k); let h = '';
    for (const [p, q, main] of [[lo, o.t], [o.t, o.t + w, 1], [o.t + w, hi]]) {
      if (q - p < 1) continue; const A = P(p, off), B = P(q, off), c = P((p + q) / 2, off), s = (q - p) * V.s;
      h += main ? '' : `<path d="M${A.join(' ')}L${B.join(' ')}" class="guide"/>`; if (s > (main ? 60 : 30)) h += chip(c[0], c[1], Math.round(q - p) + (s > 58 ? ' cm' : ''), upright(a), main ? ' own' : '');
    }
    if (o.p.k === 'door' || o.p.k === 'slide') {
      const d = o.p.k === 'slide' ? 34 * k : o.out ? 34 * k : w + 26 * k, m = o.t + w / 2, two = o.p.k === 'door', A = P(m - (two ? 20 * k : 0), d);
      h += btn(a, 'flip', ...A, 'M-7 0H7M-4 -3.5L-7.5 0L-4 3.5M4 -3.5L7.5 0L4 3.5', two ? 'Inverser les gonds' : 'Changer de côté'); if (two) h += btn(a, 'out', ...P(m + 20 * k, d), 'M0 -7V7M-3.5 -4L0 -7.5L3.5 -4M-3.5 4L0 7.5L3.5 4', 'Ouvrir de l’autre côté');
    }
    return h;
  }

  /* Calques persistants : seul ce qui change est réécrit, pour rester fluide et ne pas recharger les images. */
  svg.innerHTML = '<defs></defs><rect class="bgr"/><g><g></g><g></g><g></g><g></g></g>';
  const [Ld, Lg, root] = svg.children, [Lb, Lr, Li, Lo] = root.children, was = new Map(), nodes = new Map(), NS = 'http://www.w3.org/2000/svg';
  const put = (el, h) => { if (was.get(el) !== h) { was.set(el, h); el.innerHTML = h; } };
  let again = 0; const later = () => { cancelAnimationFrame(again); again = requestAnimationFrame(render); };
  const FLAT = new Set(['wallcab', 'hood']);                    // au-dessus du plan de travail : tracé en pointillé

  function items(st, sel, bad) {
    const order = i => i.p.k === 'rug' ? -1 : i.p.k === 'pendant' ? 999 : i.z + i.h / 1000, L = st.items.slice().sort((a, b) => order(a) - order(b)), seen = new Set();
    L.forEach((i, n) => {
      seen.add(i.id); let g = nodes.get(i.id); if (!g) { g = document.createElementNS(NS, 'g'); g.dataset.i = i.id; nodes.set(i.id, g); }
      if (Li.children[n] !== g) Li.insertBefore(g, Li.children[n] || null);
      const pic = FLAT.has(i.p.k) ? null : Kit.pic(i, 'top', later), sh = i.p.k === 'pendant' ? .8 : 1;
      put(g, (pic ? `<image href="${pic.url}" x="${-i.w / 2 - pic.pad}" y="${-i.d / 2 - pic.pad}" width="${i.w + 2 * pic.pad}" height="${i.d + 2 * pic.pad}" preserveAspectRatio="none" opacity="${sh}"/>` : `<g class="sy${FLAT.has(i.p.k) ? ' up' : ''}"${i.col ? ` style="fill:${esc(i.col)}"` : ''}>${SYM(i.p.k, i.w, i.d)}</g>`) + `<rect x="${-i.w / 2 - 2}" y="${-Math.max(i.d, 14) / 2 - 2}" width="${i.w + 4}" height="${Math.max(i.d, 14) + 4}" rx="4" class="hit"/>`);
      g.setAttribute('transform', `translate(${i.x} ${i.y}) rotate(${i.r})`); g.setAttribute('class', `it${bad.has(i.id) ? ' bad' : ''}${sel?.id === i.id || sel?.ids?.includes(i.id) ? ' sel' : ''}`);
    });
    for (const [id, g] of nodes) if (!seen.has(id)) { g.remove(); nodes.delete(id); was.delete(g); }
  }

  /* Plan importé, sous les pièces ; l'image vient de la base du navigateur */
  let bgId = null, bgIm = null;
  function backdrop(b) {
    svg.classList.toggle('withbg', !!b && !b.off); if (!b || b.off) { Lb.style.display = 'none'; return; } Lb.style.display = '';
    if (bgId !== b.id) { bgId = b.id; bgIm?.remove(); bgIm = null; App.images.get(b.id).then(u => { if (!u || bgId !== b.id) return; bgIm = document.createElementNS(NS, 'image'); bgIm.setAttribute('href', u); bgIm.setAttribute('preserveAspectRatio', 'none'); Lb.replaceChildren(bgIm); render(); }); }
    if (bgIm) { for (const [k, v] of [['x', b.x], ['y', b.y], ['width', b.W], ['height', b.H], ['opacity', b.o]]) if (bgIm.getAttribute(k) !== String(v)) bgIm.setAttribute(k, v); }
  }

  function render() {
    const st = App.st, sel = App.sel, k = 1 / V.s, b = svg.getBoundingClientRect(), g = V.s > .5 ? 50 : 100; if (!b.width) return;
    const fl = [...new Set(st.rooms.map(r => r.floor))].map(id => M.finish(id, st)).filter(Boolean);
    put(Ld, `<pattern id="gr" width="100" height="100" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="1.4" class="dot"/></pattern>` + fl.map(f => { const o = Kit.floorCanvas(f), s = o.size * 100; return `<pattern id="fl-${f.id}" width="${s}" height="${s}" patternUnits="userSpaceOnUse"><image href="${o.url}" width="${s + .5}" height="${s + .5}" preserveAspectRatio="none"/></pattern>`; }).join('') + st.rooms.map(r => `<clipPath id="cp-${r.id}"><path d="${path(r.pts)}"/></clipPath>`).join(''));
    const gp = Ld.querySelector('#gr'), gs = g * V.s; gp.setAttribute('width', gs); gp.setAttribute('height', gs); gp.setAttribute('x', V.x % gs); gp.setAttribute('y', V.y % gs);
    Lg.setAttribute('width', b.width); Lg.setAttribute('height', b.height); Lg.setAttribute('fill', 'url(#gr)'); root.setAttribute('transform', `translate(${V.x} ${V.y}) scale(${V.s})`); backdrop(st.bg);
    put(Lr, `<g class="wsh">${st.rooms.map(r => `<path d="${path(r.pts)}" stroke-width="${M.T * 2 + 26}"/><path d="${path(r.pts)}" stroke-width="${M.T * 2 + 14}"/>`).join('')}</g>` + st.rooms.map(r => `<path d="${path(r.pts)}" class="wall" stroke-width="${M.T * 2}"/>`).join('') + (mass => mass.length ? `<path class="mass" d="${mass.map(([x, y, w, h]) => `M${x - .4} ${y - .4}h${w + .8}v${h + .8}h${-w - .8}z`).join('')}"/>` : '')(M.infill(st).mass)
      + st.rooms.map(r => `<path d="${path(r.pts)}" class="fl" data-r="${r.id}"${M.finish(r.floor, st) ? ` style="fill:url(#fl-${r.floor})"` : ''}/><g clip-path="url(#cp-${r.id})" class="ish">${[44, 26, 12].map(w => `<path d="${path(r.pts)}" stroke-width="${w}"/>`).join('')}</g>${sel?.id === r.id ? `<path d="${path(r.pts)}" class="rsel"/>` : ''}`).join('') + st.openings.map(o => opening(st, o, sel?.id === o.id)).join(''));
    items(st, sel, new Set(App.warns.flatMap(w => w.ids)));

    let h = '';
    for (const r of st.rooms) {
      const xs = r.pts.map(p => p[0]), w = (Math.max(...xs) - Math.min(...xs)) * V.s; if (w < 70) continue;
      const cy = Math.max(...r.pts.map(p => p[1])) - 24 * k, cx = labelX(r.pts, cy), sm = w < 190, a = M.area(r.pts).toFixed(1).replace('.', ',') + ' m²', tw = sm ? Math.max(r.name.length * 7.4, 46) + 18 : r.name.length * 8 + a.length * 6.6 + 34;
      h += `<g class="tagr" transform="translate(${cx} ${cy - (sm ? 6 * k : 0)}) scale(${k})"><rect x="${-tw / 2}" y="${sm ? -19 : -14}" width="${tw}" height="${sm ? 38 : 28}" rx="${sm ? 12 : 14}"/>` + (sm ? `<text y="-7" class="rn">${esc(r.name)}</text><text y="9" class="mu">${a}</text>` : `<text x="${-tw / 2 + 13}" style="text-anchor:start" class="rn">${esc(r.name)}</text><text x="${tw / 2 - 13}" style="text-anchor:end" class="mu">${a}</text>`) + '</g>';
    }
    const R = sel?.t === 'room' && st.rooms.find(r => r.id === sel.id);
    if (R) for (const e of M.edges(R)) {
      const a = Math.atan2(e.u[1], e.u[0]) * 180 / Math.PI, mx = (e.a[0] + e.b[0]) / 2, my = (e.a[1] + e.b[1]) / 2, off = -(M.T + 16 * k);
      const wt = M.freeCut(st, R, e.i, e.len / 2, 20 * k) ?? e.len / 2, hw = Math.min(21, e.len * V.s / 2), hh = coarse.matches ? 20 : 9, at = `translate(${e.a[0] + e.u[0] * wt} ${e.a[1] + e.u[1] * wt}) rotate(${a})`;
      h += chip(mx + e.n[0] * off, my + e.n[1] * off, m(e.len) + ' m', upright(a)) + `<rect data-h="w${e.i}" x="${-hw * k}" y="${-hh * k}" width="${2 * hw * k}" height="${2 * hh * k}" class="hit" transform="${at}"/><rect data-h="w${e.i}" x="${-18 * k}" y="${-4.5 * k}" width="${36 * k}" height="${9 * k}" rx="${4.5 * k}" class="hw" transform="${at}"/>`;
      const pt = e.len * V.s > 110 ? [wt + 41 * k, wt - 41 * k].map(t => M.freeCut(st, R, e.i, t, 12)).find(t => t != null && Math.abs(t - wt) > 38 * k && t > 30 * k && t < e.len - 30 * k) : null;
      if (pt != null) h += `<g data-h="a${e.i}" data-t="${pt}" class="plus" transform="translate(${e.a[0] + e.u[0] * pt} ${e.a[1] + e.u[1] * pt}) scale(${k})"><circle r="19" class="hit"/><circle r="10"/><path d="M-4.5 0H4.5M0 -4.5V4.5"/></g>`;
    }
    if (R) R.pts.forEach((p, i) => { const near = Math.min(M.edge(R, i).len, M.edge(R, (i + R.pts.length - 1) % R.pts.length).len) * V.s / 2.5; h += grip(p, 'v' + i, Math.min(coarse.matches ? 20 : 12, near)) + `<circle data-h="v${i}" cx="${p[0]}" cy="${p[1]}" r="${8 * k}" class="hd"/>`; });
    if (R && corner?.room === R.id && corner.n === R.pts.length && R.pts.length > 3 && corner.i < R.pts.length) { const p = R.pts[corner.i]; h += `<g data-h="x${corner.i}" class="plus rm" transform="translate(${p[0]} ${p[1] - 34 * k}) scale(${k})"><rect x="-62" y="-16" width="124" height="32" rx="16"/><text>Retirer l’angle</text></g>`; }
    const it = sel?.t === 'item' && !sel.ids && st.items.find(i => i.id === sel.id);
    if (it) {
      const a = M.rad(it.r), q = it.d / 2 + 26 * k, room = M.roomAt(st, it.x, it.y);
      if (room) for (const [dx, dy, half] of [[Math.cos(a), Math.sin(a), it.w / 2], [-Math.cos(a), -Math.sin(a), it.w / 2], [-Math.sin(a), Math.cos(a), it.d / 2], [Math.sin(a), -Math.cos(a), it.d / 2]]) {
        let best = Infinity;                                    // distance au mur dans cette direction
        for (const e of M.edges(room)) { const den = dx * e.n[0] + dy * e.n[1]; if (den > -.01) continue; const t = -((it.x - e.a[0]) * e.n[0] + (it.y - e.a[1]) * e.n[1]) / den, along = (it.x + dx * t - e.a[0]) * e.u[0] + (it.y + dy * t - e.a[1]) * e.u[1]; if (t > 0 && along >= 0 && along <= e.len) best = Math.min(best, t); }
        const L = best - half; if (!Number.isFinite(L) || L < 3) continue;
        const A = [it.x + dx * half, it.y + dy * half], B = [it.x + dx * best, it.y + dy * best];
        h += `<path d="M${A.join(' ')}L${B.join(' ')}" class="guide"/>` + (L * V.s > 44 ? chip((A[0] + B[0]) / 2, (A[1] + B[1]) / 2, Math.round(L) + ' cm') : '');
      }
      h += `<circle data-h="rot" cx="${it.x - Math.sin(a) * q}" cy="${it.y + Math.cos(a) * q}" r="${9 * k}" class="hd"/>`;
    }
    const op = sel?.t === 'opening' && st.openings.find(o => o.id === sel.id); if (op) h += openingAids(st, op);
    const wallIt = sel?.t === 'item' && !sel.ids && st.items.find(i => i.id === sel.id && i.p.k === 'partition');
    if (wallIt) ends(wallIt).forEach((p, i) => { h += grip(p, 'e' + i) + `<circle data-h="e${i}" cx="${p[0]}" cy="${p[1]}" r="${8 * k}" class="hd"/>`; });
    if (draft) {
      if (draft.split) h += splitView(draft.split);
      else if (draft.pts) h += `<path d="M${[...draft.pts, draft.cur].map(p => p.join(' ')).join('L')}" class="draft"/>` + draft.pts.map(p => `<circle cx="${p[0]}" cy="${p[1]}" r="${6 * k}" class="hd"/>`).join('') + (draft.pts.length ? chip(draft.cur[0], draft.cur[1] - 22 * k, m(Math.hypot(draft.cur[0] - draft.pts.at(-1)[0], draft.cur[1] - draft.pts.at(-1)[1])) + ' m') : '');
      else { const [a, c] = [draft.a, draft.b]; h += `<rect x="${Math.min(a[0], c[0])}" y="${Math.min(a[1], c[1])}" width="${Math.abs(a[0] - c[0])}" height="${Math.abs(a[1] - c[1])}" class="draft"/>` + chip((a[0] + c[0]) / 2, (a[1] + c[1]) / 2, `${m(Math.abs(a[0] - c[0]))} × ${m(Math.abs(a[1] - c[1]))} m`); }
    }
    if (measure) h += `<path d="M${measure[0].join(' ')}L${measure[1].join(' ')}" class="guide" style="stroke-width:2.5"/>` + chip((measure[0][0] + measure[1][0]) / 2, (measure[0][1] + measure[1][1]) / 2, m(Math.hypot(measure[0][0] - measure[1][0], measure[0][1] - measure[1][1])) + ' m');
    if (drag?.k === 'frame' && drag.to) { const a = drag.w, c = drag.to; h += `<rect x="${Math.min(a[0], c[0])}" y="${Math.min(a[1], c[1])}" width="${Math.abs(a[0] - c[0])}" height="${Math.abs(a[1] - c[1])}" class="draft"/>`; }
    put(Lo, h);
  }
  /* Milieu du plus large passage de la pièce à cette hauteur, pour que l'étiquette reste dedans */
  function labelX(P, y) {
    const c = M.centroid(P)[0], X = P.flatMap((p, i) => { const q = P[(i + 1) % P.length]; return (p[1] > y) !== (q[1] > y) ? [p[0] + (q[0] - p[0]) * (y - p[1]) / (q[1] - p[1])] : []; }).sort((a, b) => a - b);
    let best = null; for (let i = 0; i + 1 < X.length; i += 2) if (!best || X[i + 1] - X[i] > best[1] - best[0]) best = [X[i], X[i + 1]];
    return !best || X.length === 2 && c > best[0] + 60 / V.s && c < best[1] - 60 / V.s ? c : (best[0] + best[1]) / 2;
  }
  function chip(x, y, t, a = 0, cls = '') { const w = t.length * 7.2 + 14; return `<g class="chip${cls}" transform="translate(${x} ${y}) rotate(${a}) scale(${1 / V.s})"><rect x="${-w / 2}" y="-11" width="${w}" height="22" rx="11"/><text>${esc(t)}</text></g>`; }

  const grip = (p, h, r = coarse.matches ? 20 : 12) => `<circle data-h="${h}" cx="${p[0]}" cy="${p[1]}" r="${r / V.s}" class="hit"/>`;
  const ends = i => [-1, 1].map(s => [i.x + s * Math.cos(M.rad(i.r)) * i.w / 2, i.y + s * Math.sin(M.rad(i.r)) * i.w / 2]);   // bouts d'une cloison

  const bounds = st => { const p = [...st.rooms.flatMap(r => r.pts), ...st.items.map(i => [i.x, i.y])], b = st.bg; if (b && !b.off) p.push([b.x, b.y], [b.x + b.W, b.y + b.H]); if (!p.length) return [0, 0, 600, 400]; const x = p.map(q => q[0]), y = p.map(q => q[1]); return [Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)]; };
  function splitView([a, b]) {
    const c = M.cut(App.st, a, b), H = c && M.halves(c); if (!H) return `<path d="M${a.join(' ')}L${b.join(' ')}" class="draft"/>`;
    return `<path d="M${c.p.p.join(' ')}L${c.q.p.join(' ')}" class="draft" style="stroke-width:${Math.max(3, M.T * V.s)};stroke-dasharray:none;opacity:.75"/>` + H.map(P => chip(...M.centroid(P), M.area(P).toFixed(1).replace('.', ',') + ' m²')).join('');
  }
  /* Amène la sélection dans la partie du plan que rien ne recouvre ; ne bouge pas la vue si elle y est déjà */
  function reveal() {
    const o = App.obj(), b = svg.getBoundingClientRect(); if (!o || drag || !b.width) return;
    const R = App.st.rooms.find(r => r.id === o.room), e = App.sel.t === 'opening' && R && M.edge(R, o.edge), F = App.sheetBox?.() || {l: 0, t: 60, r: b.width, b: b.height};
    const P = o.pts || (e ? [o.t, o.t + o.p.w].map(t => [e.a[0] + e.u[0] * t, e.a[1] + e.u[1] * t]) : M.poly(o));
    const shift = (a, v, lo, hi) => { const q = P.map(p => p[a] * V.s + v), x = Math.min(...q), y = Math.max(...q), g = 24; return y - x > hi - lo - 2 * g ? (y < lo + 60 || x > hi - 60 ? (lo + hi - x - y) / 2 : 0) : x < lo + g ? lo + g - x : y > hi - g ? hi - g - y : 0; };
    const dx = shift(0, V.x, F.l, F.r), dy = shift(1, V.y, F.t, F.b); if (dx || dy) { V.x += dx; V.y += dy; render(); }
  }
  function fit() {
    const b = svg.getBoundingClientRect(); if (!b.width) return; const [x, y, X, Y] = bounds(App.st), low = b.width < 600 || b.height < 320, F = App.sheetBox?.() || {l: 0, t: 56, r: b.width, b: b.height}, g = low ? 26 : 60, r = F.r - (b.width < 600 ? 54 : 0);   // sur téléphone, les boutons de zoom gardent leur colonne
    V.s = M.clamp(Math.min((r - F.l - (low ? 38 : g) * 2) / Math.max(X - x, 1), (F.b - F.t - g * 2) / Math.max(Y - y, 1)), .1, 3); V.x = (F.l + r - (x + X) * V.s) / 2; V.y = (F.t + F.b - (y + Y) * V.s) / 2; render();
  }
  function zoom(f, cx, cy) { const b = svg.getBoundingClientRect(); cx ??= b.width / 2; cy ??= b.height / 2; const s = M.clamp(V.s * f, .08, 6); f = s / V.s; V.x = cx - (cx - V.x) * f; V.y = cy - (cy - V.y) * f; V.s = s; render(); }
  const HINTS = {wand: 'Touchez l’intérieur d’une pièce sur l’image : ses murs se tracent seuls.', bgmove: 'Faites glisser l’image pour la caler sous vos pièces.', room: 'Tracez un rectangle : la pièce s’aligne sur ses voisines.', poly: 'Touchez chaque angle, autant que vous voulez, puis revenez au premier pour fermer. Échap annule.', measure: 'Glissez entre deux points : la mesure s’accroche aux murs, aux angles et aux meubles.', split: 'Tracez un trait en travers d’une pièce : la cloison ira d’un mur à l’autre.'};
  function setTool(t) { tool = t === tool ? null : t; draft = measure = corner = null; if (tool && tool !== 'measure' && App.sel) App.select(null); document.querySelectorAll('[data-tool]').forEach(b => { b.classList.toggle('on', b.dataset.tool === tool); b.setAttribute('aria-pressed', b.dataset.tool === tool); }); document.getElementById('hint').textContent = HINTS[tool] || ''; svg.style.cursor = tool ? 'crosshair' : ''; if (typeof Scan !== 'undefined') Scan.mark(); render(); }

  /* Accroche une coordonnée aux murs des autres pièces (alignement ou cloison mitoyenne) puis à la grille */
  function snapXY([x, y], skip) {
    const tol = 10 / V.s; let bx = tol, by = tol, X = Math.round(x / 5) * 5, Y = Math.round(y / 5) * 5;
    for (const r of App.st.rooms) if (r.id !== skip && !skip?.has?.(r.id)) for (const [a, b] of r.pts) for (const o of [0, M.T, -M.T]) {
      if (Math.abs(a + o - x) < bx) { bx = Math.abs(a + o - x); X = a + o; } if (Math.abs(b + o - y) < by) { by = Math.abs(b + o - y); Y = b + o; }
    }
    return [X, Y];
  }
  /* Point le plus proche sur un angle, un mur ou le bord d'un meuble */
  function stick(p, own) {
    let bd = (coarse.matches ? 18 : 11) / V.s, best = null; const S = [...App.st.rooms.map(r => r.pts), ...App.st.items.filter(i => i !== own && (!own || i.p.k === 'partition')).map(i => M.poly(i))];
    for (const P of S) for (const q of P) { const d = Math.hypot(q[0] - p[0], q[1] - p[1]); if (d < bd) { bd = d; best = q; } } if (best) return best.slice();
    for (const P of S) P.forEach((a, i) => { const e = M.edge({pts: P}, i), x = p[0] - a[0], y = p[1] - a[1], t = x * e.u[0] + y * e.u[1], d = Math.abs(x * e.n[0] + y * e.n[1]); if (t > 0 && t < e.len && d < bd) { bd = d; best = [a[0] + e.u[0] * t, a[1] + e.u[1] * t]; } });
    return best || p;
  }
  /* Étire une cloison par un bout ; l'autre ne bouge pas */
  function stretch(o, i, fixed, w, free) {
    const s = free ? w : stick(w, o), q = s.slice(); if (!free) for (const a of [0, 1]) if (Math.abs(q[a] - fixed[a]) < 9 / V.s) { q[a] = fixed[a]; if (s === w) q[1 - a] = Math.round(q[1 - a] / 5) * 5; }
    const A = i ? fixed : q, B = i ? q : fixed, L = Math.hypot(B[0] - A[0], B[1] - A[1]); if (L < 20) return;
    Object.assign(o, {x: M.r2((A[0] + B[0]) / 2), y: M.r2((A[1] + B[1]) / 2), w: Math.round(L * 10) / 10, r: Math.round((Math.atan2(B[1] - A[1], B[0] - A[0]) * 180 / Math.PI + 360) * 100) / 100 % 360});
  }
  function roomShift(room, dx, dy) {                            // aligne une pièce déplacée
    const tol = 12 / V.s; let bx = tol, by = tol, sx = 0, sy = 0;
    for (const [x, y] of room) for (const r of App.st.rooms) if (r.id !== App.sel.id) for (const [a, b] of r.pts) for (const o of [0, M.T, -M.T]) {
      const p = a + o - x - dx, q = b + o - y - dy; if (Math.abs(p) < bx) { bx = Math.abs(p); sx = p; } if (Math.abs(q) < by) { by = Math.abs(q); sy = q; }
    }
    return [Math.round(dx + sx), Math.round(dy + sy)];
  }
  /* Mur le plus proche ayant une place libre. from : prise au glisser (décalage off le long de u) ; un déplacement ne change pas de côté de cloison */
  function dropOpening(p, x, y, o, from, exact) {
    const st = App.st; let best = null;
    for (const r of st.rooms) for (const e of M.edges(r)) {
      const dx = x - e.a[0], dy = y - e.a[1], q = dx * e.u[0] + dy * e.u[1], d = Math.hypot(dx * e.n[0] + dy * e.n[1], Math.max(0, -q, q - e.len)); if (e.len < p.w || q < -40 || q > e.len + 40) continue;
      const c = d - (o && r.id === o.room ? M.T + 1 : 0); if (best && c >= best.c) continue;
      let t = q - p.w / 2 - (from ? from.off * (from.u[0] * e.u[0] + from.u[1] * e.u[1]) : 0), near = 7 / V.s;
      if (!exact) { for (const s of [0, (e.len - p.w) / 2, e.len - p.w]) if (Math.abs(s - t) < near) { near = Math.abs(s - t); t = s; } }
      t = M.freeT(st, r, e.i, p.w, M.clamp(near < 7 / V.s ? t : Math.round(t), 0, e.len - p.w), o?.id); if (t != null) best = {c, d, room: r.id, edge: e.i, t: M.r2(t)};
    }
    return best;
  }

  /* Meubles sous le pointeur, du plus haut au plus bas */
  const pileAt = e => [...new Set(document.elementsFromPoint(e.clientX, e.clientY).map(n => svg.contains(n) && n.closest('[data-i]')?.dataset.i).filter(Boolean))];
  function grabItem(id, pile, again, w) {
    const st = App.st; if (!again) App.select('item', id, true); const o = st.items.find(i => i.id === id), set = App.objs(), on = set.flatMap(i => M.riders(st, i)).filter(i => !set.includes(i)), all = [...set, ...on], z = M.support(st, o);
    Object.assign(drag, {k: 'item', o, set, on, pile, again, off: [w[0] - o.x, w[1] - o.y], at: [o.x, o.y], from: all.filter(i => i !== o).map(i => [i, i.x, i.y]), rest: {...st, items: st.items.filter(i => !all.includes(i))}, keep: M.turned(st, o), auto: set.length < 2 && z != null && (o.z === z || o.z === o.p.z)});
  }
  function endFrame(d) {
    const S = App.sel, ids = S?.t === 'item' ? S.ids || [S.id] : []; if (!d.moved) return d.add ? App.selectMany(ids.includes(d.add) ? ids.filter(i => i !== d.add) : [...ids, d.add], d.add) : undefined;
    const [x, X] = [d.w[0], d.to[0]].sort((a, b) => a - b), [y, Y] = [d.w[1], d.to[1]].sort((a, b) => a - b); App.selectMany([...ids, ...App.st.items.filter(i => i.x >= x && i.x <= X && i.y >= y && i.y <= Y).map(i => i.id)]); render();
  }
  let dug = null, hover = null; svg.addEventListener('pointermove', e => { hover = {clientX: e.clientX, clientY: e.clientY}; }); svg.addEventListener('pointerleave', () => { hover = null; });

  /* Abandonne le geste en cours ; vrai s'il avait modifié le projet, qui est alors remis comme avant */
  function undoDrag() {
    const d = drag; drag = null; if (!d || ['pan', 'poly', 'wand', 'room', 'measure', 'split', 'frame'].includes(d.k) || !d.moved && !d.added) return false;
    App.st = JSON.parse(d.before); corner = null; App.commit(); return true;
  }
  /* Retire le dernier angle posé, ou annule le geste ; busy : vrai aussi dès qu'un outil est actif */
  function undoPoint(busy) {
    if (undoDrag()) return true;
    if (draft?.pts?.length) { draft.pts.pop(); if (draft.pts.length) draft.cur = draft.pts.at(-1); else draft = null; render(); return true; }
    if (draft) { draft = null; render(); return true; } return !!(busy && tool);
  }

  svg.addEventListener('pointerdown', e => {
    getSelection()?.removeAllRanges(); svg.focus({preventScroll: true}); App.closeMenus(); svg.setPointerCapture(e.pointerId); ptr.set(e.pointerId, [e.clientX, e.clientY]);
    finger = e.pointerType === 'touch'; if (ptr.size === 2) { undoDrag(); if (!draft?.pts) draft = null; if (tool === 'measure') measure = null; const [a, b] = [...ptr.values()]; pinch = {d: Math.hypot(a[0] - b[0], a[1] - b[1]), c: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]}; return; }
    const w = world(e), d = {sx: e.clientX, sy: e.clientY, w, x: V.x, y: V.y, before: JSON.stringify(App.st)}, el = e.target.closest?.('[data-h],[data-i],[data-o],[data-r]'), D = el?.dataset || {};
    const pan = e.button === 1 || e.button === 2 || App.space;
    if (!pan && tool === 'room') { const a = snapXY(w); draft = {a, b: a}; drag = {...d, k: 'room'}; return; }
    if (!pan && tool === 'measure') { const a = e.altKey ? w : stick(w); measure = [a, a]; drag = {...d, k: 'measure'}; return; }
    if (!pan && tool === 'split') { const a = snapXY(w); draft = {split: [a, a]}; drag = {...d, k: 'split'}; return; }
    if (!pan && (tool === 'poly' || tool === 'wand')) { drag = {...d, k: tool}; return; }
    if (!pan && tool === 'bgmove' && App.st.bg) { drag = {...d, k: 'bgmove', o: App.st.bg, at: [App.st.bg.x, App.st.bg.y]}; return; }
    const st = App.st; drag = {...d, k: 'pan', room: D.r};
    if (pan) return;
    if (D.h === 'flip' || D.h === 'out') { drag = null; const o = App.obj(); o[D.h] = o[D.h] ? 0 : 1; App.commit(); return; }
    if (D.h?.[0] === 'x') { drag = null; const i = +D.h.slice(1); corner = null; delete App.obj().shape; M.removeCorner(st, App.obj(), i) ? App.commit() : App.toast('Cet angle ne peut pas être retiré.'); return; }
    if (D.h?.[0] === 'a') { const o = App.obj(), i = +D.h.slice(1); M.splitEdge(st, o, i, +D.t); corner = {room: o.id, i: i + 1, n: o.pts.length}; delete o.shape; Object.assign(drag, {k: 'vertex', added: true, i: i + 1, o, pts: o.pts.map(p => p.slice()), marks: M.marks(st, o)}); App.live(); return; }
    if (D.h?.[0] !== 'v') corner = null;
    if (D.h?.[0] === 'e') { drag.k = 'end'; drag.i = +D.h[1]; drag.o = App.obj(); drag.fixed = ends(drag.o)[1 - drag.i]; }
    else if (D.h) { drag.k = D.h[0] === 'v' ? 'vertex' : D.h === 'rot' ? 'rot' : 'wall'; drag.i = +D.h.slice(1); drag.o = App.obj(); drag.pts = drag.o.pts?.map(p => p.slice());
      if (drag.k === 'vertex') drag.marks = M.marks(st, drag.o); if (drag.k === 'wall') { drag.link = M.facing(st, drag.o, drag.i).map(({room, i}) => ({r: room, i, n: M.edge(room, i).n})); drag.was = new Map(drag.link.map(q => [q.r, {pts: q.r.pts.map(p => p.slice()), marks: M.marks(st, q.r)}])); } }
    else if (finger && D.o && App.sel?.id !== D.o) drag.hole = D.o;   // au doigt, seule une ouverture déjà choisie se déplace
    else if (D.i) {                                             // un objet choisi sous un autre garde la main pour être glissé
      const S = App.sel, pile = pileAt(e), top = pile[0] || D.i, on = S?.t === 'item' && (S.ids ? pile.find(i => S.ids.includes(i)) : (e.pointerType === 'touch' || dug === S.id ? pile.includes(S.id) : top === S.id) && S.id);
      if (e.shiftKey || e.ctrlKey || e.metaKey) Object.assign(drag, {k: 'frame', add: D.i}); else if (e.pointerType === 'touch' && !on) drag.tap = D.i; else grabItem(on || D.i, pile, !!on, w);
    }
    else if (e.shiftKey && !D.o) drag.k = 'frame';
    else if (D.o) { App.select('opening', D.o, true); drag.k = 'opening'; const o = drag.o = App.obj(), g = M.edge(st.rooms.find(r => r.id === o.room), o.edge); drag.u = g.u; drag.off = (w[0] - g.a[0]) * g.u[0] + (w[1] - g.a[1]) * g.u[1] - o.t - o.p.w / 2; drag.cur = M.curtainsOf(st, o); }
    else if (D.r && App.sel?.id === D.r) { drag.k = 'moveroom'; drag.o = App.obj(); drag.pts = drag.o.pts.map(p => p.slice()); drag.items = st.items.filter(i => M.inside([i.x, i.y], drag.pts)).map(i => [i, i.x, i.y]); }
  });
  svg.addEventListener('pointermove', e => {
    if (draft?.pts && !ptr.size) { draft.cur = snapXY(world(e)); return render(); }
    if (!ptr.has(e.pointerId)) return; ptr.set(e.pointerId, [e.clientX, e.clientY]);
    if (pinch && ptr.size === 2) { const [a, b] = [...ptr.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]), c = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], B = svg.getBoundingClientRect(); V.x += c[0] - pinch.c[0]; V.y += c[1] - pinch.c[1]; zoom(d / pinch.d, c[0] - B.left, c[1] - B.top); pinch = {d, c}; return; }
    if (!drag || (!drag.moved && Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) < 5)) return;
    const w = world(e), dx = w[0] - drag.w[0], dy = w[1] - drag.w[1], o = drag.o; drag.moved = true;
    switch (drag.k) {
      case 'pan': case 'poly': case 'wand': V.x = drag.x + e.clientX - drag.sx; V.y = drag.y + e.clientY - drag.sy; return render();
      case 'room': draft.b = snapXY(w); return render();
      case 'split': { const f = draft.split[0], q = draft.split[1] = snapXY(w), D = [Math.abs(w[0] - f[0]), Math.abs(w[1] - f[1])]; if (!e.altKey) for (const a of [0, 1]) if (D[a] < Math.max(10 / V.s, D[1 - a] * .14)) q[a] = f[a]; return render(); }
      case 'bgmove': o.x = M.r2(drag.at[0] + dx); o.y = M.r2(drag.at[1] + dy); return render();
      case 'end': stretch(o, drag.i, drag.fixed, w, e.altKey); break;
      case 'measure': measure[1] = e.altKey ? w : stick(w); if (e.shiftKey) Math.abs(dx) > Math.abs(dy) ? measure[1][1] = measure[0][1] : measure[1][0] = measure[0][0]; return render();
      case 'item': { const q = {...o, x: Math.round(w[0] - drag.off[0]), y: Math.round(w[1] - drag.off[1])}, many = drag.set.length > 1;
        if (drag.keep && !M.turned(drag.rest, q)) drag.keep = false; const r = e.altKey ? q : M.magnet(drag.rest, q, 14, many || drag.keep), old = {...o}; Object.assign(o, {x: r.x, y: r.y, r: r.r});
        if (many) for (const [i, x, y] of drag.from) { i.x = M.r2(x + o.x - drag.at[0]); i.y = M.r2(y + o.y - drag.at[1]); } else App.follow(drag.on, o, old); if (drag.auto) o.z = M.support(App.st, o); break; }
      case 'frame': drag.to = w; return render();
      case 'rot': { let a = Math.atan2(w[1] - o.y, w[0] - o.x) * 180 / Math.PI - 90; a = e.altKey ? Math.round(a) : Math.round(a / 15) * 15; drag.old ??= {...o}; drag.on ??= M.riders(App.st, o); const old = {...o}; o.r = (a + 360) % 360; App.follow(drag.on, o, old); break; }
      case 'opening': { const p = dropOpening(o.p, ...w, o, drag, e.altKey); if (p) M.moveOpening(App.st, o, {room: p.room, edge: p.edge, t: p.t}, drag.cur); break; }
      case 'vertex': { const pts = drag.pts.map(p => p.slice()), n = pts.length, q = snapXY(w, o.id), i = drag.i; const A = pts[(i + n - 1) % n], B = pts[(i + 1) % n]; for (const c of [A, B]) for (const a of [0, 1]) if (Math.abs(q[a] - c[a]) < 9 / V.s) q[a] = c[a]; pts[i] = q; if (M.validRoom(pts, true)) { o.pts = pts; delete o.shape; M.hold(App.st, o, drag.marks); } break; }
      case 'wall': { const r = {...o, pts: drag.pts}, ed = M.edge(r, drag.i); let k = dx * ed.n[0] + dy * ed.n[1]; const p = [ed.a[0] + ed.n[0] * k, ed.a[1] + ed.n[1] * k], L = e.altKey ? drag.link.slice(0, 1) : drag.link, s = snapXY(p, new Set(L.map(q => q.r.id))); k = (s[0] - ed.a[0]) * ed.n[0] + (s[1] - ed.a[1]) * ed.n[1]; const N = new Map();       // la cloison mitoyenne suit des deux côtés ; Alt : ce mur seul
        for (const q of L) { const P = N.get(q.r) ?? drag.was.get(q.r).pts; N.set(q.r, P && M.moveWall({pts: P}, q.i, k * Math.round(q.n[0] * ed.n[0] + q.n[1] * ed.n[1]))); if (!N.get(q.r)) return; }
        for (const [q, was] of drag.was) { q.pts = N.has(q) ? N.get(q).map(p => p.map(v => Math.round(v * 10) / 10)) : was.pts; if (N.has(q)) delete q.shape; M.hold(App.st, q, was.marks); } break; }
      case 'moveroom': { const [a, b] = roomShift(drag.pts, dx, dy); o.pts = drag.pts.map(p => [p[0] + a, p[1] + b]); drag.items.forEach(([i, x, y]) => { i.x = x + a; i.y = y + b; }); break; }
    }
    App.live();
  });
  const up = e => {
    ptr.delete(e.pointerId); if (pinch) { if (!ptr.size) pinch = null; drag = null; return; }
    const d = drag; drag = null; if (!d) return; if (d.k === 'frame') return endFrame(d);
    if (d.k === 'rot' && d.moved) { const old = {...d.o}; M.refit(App.st, d.o, d.old); App.follow(d.on, d.o, old); }
    if (d.k === 'room') { const {a, b} = draft; draft = null; if (Math.abs(a[0] - b[0]) >= 60 && Math.abs(a[1] - b[1]) >= 60) { setTool(null); App.addRoom(M.rect(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]))); } else { render(); if (d.moved) App.toast('Trop petit : une pièce fait au moins 60 cm de côté.'); } return; }
    if (d.k === 'split') {
      const c = d.moved && M.cut(App.st, ...draft.split); draft = null; render(); if (!d.moved) return; if (!c) return App.toast('Tracez le trait en travers d’une pièce.');
      const N = M.split(App.st, c); if (!N) return App.toast('Trop près d’un angle ou d’un mur : décalez le trait.');
      const lost = M.lostText(M.fixOpenings(App.st)); setTool(null); App.sel = {t: 'room', id: N.id}; App.commit(); App.openInsp(); return App.toast(lost || `« ${N.name} » créée de l’autre côté de la cloison.`, {undo: true});
    }
    if (d.k === 'wand' && !d.moved) return Scan.tap(d.w);
    if (d.k === 'poly' && !d.moved) {
      draft ??= {pts: [], cur: d.w}; const q = snapXY(d.w), f = draft.pts[0], l = draft.pts.at(-1);
      if (l) for (const a of [0, 1]) if (Math.abs(d.w[a] - l[a]) < 10 / V.s) q[a] = l[a];
      if (f && draft.pts.length > 2 && Math.hypot(q[0] - f[0], q[1] - f[1]) < (coarse.matches ? 26 : 18) / V.s) { const pts = M.orient(draft.pts); if (M.validRoom(pts, true)) { setTool(null); App.addRoom(pts); } else App.toast(coarse.matches ? 'Les murs se croisent ou se touchent. Annuler retire le dernier angle.' : 'Les murs se croisent ou se touchent. Ctrl+Z retire le dernier angle.'); return; }
      if (draft.pts.some(p => Math.hypot(q[0] - p[0], q[1] - p[1]) < 10)) return;      // double-clic : un seul angle
      draft.pts.push(q); draft.cur = q; return render();
    }
    if (d.k === 'vertex' && !d.moved) { corner = {room: d.o.id, i: d.i, n: d.o.pts.length}; if (d.added) { App.commit(); App.toast('Angle ajouté : faites-le glisser pour changer la forme.'); } else render(); return; }
    if (d.moved && !['pan', 'poly', 'wand', 'measure'].includes(d.k)) { const lost = ['vertex', 'wall'].includes(d.k) ? M.lostText(M.fixOpenings(App.st)) : ''; App.commit(); if (lost) App.toast(lost, {undo: true}); }
    else if (!d.moved && d.tap) App.select('item', d.tap);
    else if (!d.moved && d.k === 'pan') d.hole ? App.select('opening', d.hole) : d.room ? App.select('room', d.room) : App.select(null);
    else if (!d.moved && d.k === 'item' && d.again) d.set.length > 1 ? App.select('item', d.o.id) : d.pile.length > 1 ? App.select('item', dug = d.pile[(d.pile.indexOf(d.o.id) + 1) % d.pile.length]) : App.openInsp();   // recliquer : objet du dessous
    else if (!d.moved) App.openInsp();
  };
  svg.addEventListener('pointerup', up);
  svg.addEventListener('pointercancel', e => { ptr.delete(e.pointerId); undoDrag(); if (draft && !draft.pts) draft = null; pinch = null; render(); });
  svg.addEventListener('contextmenu', e => e.preventDefault());
  svg.addEventListener('wheel', e => { e.preventDefault(); const b = svg.getBoundingClientRect(); if (!e.ctrlKey && e.shiftKey) { V.x -= e.deltaY; return render(); } zoom(Math.exp(-M.clamp(e.deltaY, -120, 120) * (e.ctrlKey ? .01 : .0018)), e.clientX - b.left, e.clientY - b.top); }, {passive: false});
  svg.addEventListener('dblclick', e => { if (finger || tool) return; const w = world(e), R = App.sel?.t === 'room' && App.obj(); if (!R) return; const v = R.pts.findIndex(p => Math.hypot(p[0] - w[0], p[1] - w[1]) < 14 / V.s); if (v >= 0) { M.removeCorner(App.st, R, v) ? App.commit() : App.toast('Cet angle ne peut pas être retiré.'); return; } for (const g of M.edges(R)) { const x = w[0] - g.a[0], y = w[1] - g.a[1], t = x * g.u[0] + y * g.u[1]; if (Math.abs(x * g.n[0] + y * g.n[1]) < 14 / V.s && t > 15 && t < g.len - 15) { M.splitEdge(App.st, R, g.i, t); return App.commit(); } } });
  svg.addEventListener('dragover', e => { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; });
  svg.addEventListener('drop', e => { e.preventDefault(); const id = e.dataTransfer.getData('text/plain'); if (id) App.addProduct(id, world(e)); });
  return {pointer: () => hover && world(hover), mid() { const b = svg.getBoundingClientRect(); return b.width ? [(b.width / 2 - V.x) / V.s, (b.height / 2 - V.y) / V.s] : null; }, get busy() { return !!drag?.moved; }, render, fit, zoom, reveal, undoPoint, setTool, dropOpening, get tool() { return tool; }, cancel() { if (undoDrag() && !tool) return true; if (tool || draft || measure) { draft = measure = null; if (tool) setTool(tool); return true; } }};
})();
