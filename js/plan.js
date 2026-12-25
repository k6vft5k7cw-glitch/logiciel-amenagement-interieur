/* Éditeur 2D : rendu SVG et interactions souris / tactile. App (app.js) fournit état, sélection et historique. */
const Plan = (() => {
  const svg = document.getElementById('plan'), V = {s: .9, x: 60, y: 60}, ptr = new Map();
  let drag = null, tool = null, draft = null, pinch = null, measure = null, corner = null;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  const m = v => (v / 100).toFixed(2).replace('.', ',');
  const world = e => { const b = svg.getBoundingClientRect(); return [(e.clientX - b.left - V.x) / V.s, (e.clientY - b.top - V.y) / V.s]; };
  const path = pts => 'M' + pts.map(p => p.join(' ')).join('L') + 'Z';

  function text(x, y, t, size, cls = '', a = 0) { return `<text transform="translate(${x} ${y}) rotate(${a}) scale(${1 / V.s})" font-size="${size}" class="${cls}" text-anchor="middle" dominant-baseline="central">${esc(t)}</text>`; }
  const upright = a => { a = (a + 360) % 360; return a > 90 && a <= 270 ? a - 180 : a; };

  function opening(st, o, sel) {
    const R = st.rooms.find(r => r.id === o.room), e = M.edge(R, o.edge), T = M.T, w = o.p.w, x = e.a[0] + e.u[0] * o.t, y = e.a[1] + e.u[1] * o.t, a = Math.atan2(e.u[1], e.u[0]) * 180 / Math.PI;
    let s = `<rect x="0" y="${-T - .5}" width="${w}" height="${T + 1}" class="hole"/>`;
    if (o.p.k === 'window' || o.p.k === 'bay') s += `<rect x="0" y="${-T + 2}" width="${w}" height="${T - 4}" class="glass"/><path d="M0 ${-T / 2}H${w}${o.p.k === 'bay' ? `M${w / 2} ${-T}V0` : ''}" class="ol"/>`;
    else if (o.p.k === 'slide') s += `<rect x="${-w * .85}" y="1" width="${w}" height="4.5" rx="1" class="leafd"/>`;
    else if (o.p.k === 'door') {
      const h = o.flip ? w : 0, d = o.out ? -1 : 1, y0 = o.out ? -T : 0, arc = (o.flip ? 1 : 0) ^ (o.out ? 1 : 0);
      s += `<path d="M${h} ${y0}V${y0 + d * w}A${w} ${w} 0 0 ${arc ? 1 : 0} ${w - h} ${y0}Z" class="swing"/><rect x="${h ? h - 4.5 : 0}" y="${d > 0 ? y0 : y0 - w}" width="4.5" height="${w}" rx="1" class="leafd"/>`;
    }
    return `<g data-o="${o.id}" transform="translate(${x} ${y}) rotate(${a})" class="op${sel ? ' sel' : ''}">${s}<rect x="0" y="${-T - 8}" width="${w}" height="${T + 16}" class="hit"/></g>`;
  }

  /* Calques persistants : seul ce qui change est réécrit, pour rester fluide et ne pas recharger les images. */
  svg.innerHTML = '<defs></defs><rect class="bgr"/><g><g></g><g></g><g></g></g>';
  const [Ld, Lg, root] = svg.children, [Lr, Li, Lo] = root.children, was = new Map(), nodes = new Map(), NS = 'http://www.w3.org/2000/svg';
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
      g.setAttribute('transform', `translate(${i.x} ${i.y}) rotate(${i.r})`); g.setAttribute('class', `it${bad.has(i.id) ? ' bad' : ''}${sel?.id === i.id ? ' sel' : ''}`);
    });
    for (const [id, g] of nodes) if (!seen.has(id)) { g.remove(); nodes.delete(id); was.delete(g); }
  }

  function render() {
    const st = App.st, sel = App.sel, k = 1 / V.s, b = svg.getBoundingClientRect(), g = V.s > .5 ? 50 : 100; if (!b.width) return;
    const fl = [...new Set(st.rooms.map(r => r.floor))].map(M.finish).filter(Boolean);
    put(Ld, `<pattern id="gr" width="100" height="100" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="1.4" class="dot"/></pattern>` + fl.map(f => { const o = Kit.floorCanvas(f), s = o.size * 100; return `<pattern id="fl-${f.id}" width="${s}" height="${s}" patternUnits="userSpaceOnUse"><image href="${o.url}" width="${s + .5}" height="${s + .5}" preserveAspectRatio="none"/></pattern>`; }).join('') + st.rooms.map(r => `<clipPath id="cp-${r.id}"><path d="${path(r.pts)}"/></clipPath>`).join(''));
    const gp = Ld.querySelector('#gr'), gs = g * V.s; gp.setAttribute('width', gs); gp.setAttribute('height', gs); gp.setAttribute('x', V.x % gs); gp.setAttribute('y', V.y % gs);
    Lg.setAttribute('width', b.width); Lg.setAttribute('height', b.height); Lg.setAttribute('fill', 'url(#gr)'); root.setAttribute('transform', `translate(${V.x} ${V.y}) scale(${V.s})`);
    put(Lr, `<g class="wsh">${st.rooms.map(r => `<path d="${path(r.pts)}" stroke-width="${M.T * 2 + 26}"/><path d="${path(r.pts)}" stroke-width="${M.T * 2 + 14}"/>`).join('')}</g>` + st.rooms.map(r => `<path d="${path(r.pts)}" class="wall" stroke-width="${M.T * 2}"/>`).join('')
      + st.rooms.map(r => `<path d="${path(r.pts)}" class="fl" data-r="${r.id}"${M.finish(r.floor) ? ` style="fill:url(#fl-${r.floor})"` : ''}/><g clip-path="url(#cp-${r.id})" class="ish">${[44, 26, 12].map(w => `<path d="${path(r.pts)}" stroke-width="${w}"/>`).join('')}</g>${sel?.id === r.id ? `<path d="${path(r.pts)}" class="rsel"/>` : ''}`).join('') + st.openings.map(o => opening(st, o, sel?.id === o.id)).join(''));
    items(st, sel, new Set(App.warns.flatMap(w => w.ids)));

    let h = '';
    for (const r of st.rooms) {
      const xs = r.pts.map(p => p[0]), w = (Math.max(...xs) - Math.min(...xs)) * V.s; if (w < 70) continue;
      const [cx] = M.centroid(r.pts), cy = Math.max(...r.pts.map(p => p[1])) - 24 * k, sm = w < 190, a = M.area(r.pts).toFixed(1).replace('.', ',') + ' m²', tw = sm ? Math.max(r.name.length * 7.4, 46) + 18 : r.name.length * 8 + a.length * 6.6 + 34;
      h += `<g class="tagr" transform="translate(${cx} ${cy - (sm ? 6 * k : 0)}) scale(${k})"><rect x="${-tw / 2}" y="${sm ? -19 : -14}" width="${tw}" height="${sm ? 38 : 28}" rx="${sm ? 12 : 14}"/>` + (sm ? `<text y="-7" class="rn">${esc(r.name)}</text><text y="9" class="mu">${a}</text>` : `<text x="${-tw / 2 + 13}" style="text-anchor:start" class="rn">${esc(r.name)}</text><text x="${tw / 2 - 13}" style="text-anchor:end" class="mu">${a}</text>`) + '</g>';
    }
    const R = sel?.t === 'room' && st.rooms.find(r => r.id === sel.id);
    if (R) for (const e of M.edges(R)) {
      const a = Math.atan2(e.u[1], e.u[0]) * 180 / Math.PI, mx = (e.a[0] + e.b[0]) / 2, my = (e.a[1] + e.b[1]) / 2, off = -(M.T + 16 * k);
      h += chip(mx + e.n[0] * off, my + e.n[1] * off, m(e.len) + ' m', upright(a)) + `<rect data-h="w${e.i}" x="${-18 * k}" y="${-4.5 * k}" width="${36 * k}" height="${9 * k}" rx="${4.5 * k}" class="hw" transform="translate(${mx} ${my}) rotate(${a})"/>`;
      if (e.len * V.s > 110) h += `<g data-h="a${e.i}" class="plus" transform="translate(${mx + e.u[0] * 40 * k} ${my + e.u[1] * 40 * k}) scale(${k})"><circle r="17" class="hit"/><circle r="10"/><path d="M-4.5 0H4.5M0 -4.5V4.5"/></g>`;
    }
    if (R) R.pts.forEach((p, i) => { h += `<circle data-h="v${i}" cx="${p[0]}" cy="${p[1]}" r="${8 * k}" class="hd"/>`; });
    if (R && corner?.room === R.id && corner.n === R.pts.length && R.pts.length > 3 && corner.i < R.pts.length) { const p = R.pts[corner.i]; h += `<g data-h="x${corner.i}" class="plus rm" transform="translate(${p[0]} ${p[1] - 34 * k}) scale(${k})"><rect x="-62" y="-16" width="124" height="32" rx="16"/><text>Retirer l’angle</text></g>`; }
    const it = sel?.t === 'item' && st.items.find(i => i.id === sel.id);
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
    if (draft) {
      if (draft.pts) h += `<path d="M${[...draft.pts, draft.cur].map(p => p.join(' ')).join('L')}" class="draft"/>` + draft.pts.map(p => `<circle cx="${p[0]}" cy="${p[1]}" r="${6 * k}" class="hd"/>`).join('') + (draft.pts.length ? chip(draft.cur[0], draft.cur[1] - 22 * k, m(Math.hypot(draft.cur[0] - draft.pts.at(-1)[0], draft.cur[1] - draft.pts.at(-1)[1])) + ' m') : '');
      else { const [a, c] = [draft.a, draft.b]; h += `<rect x="${Math.min(a[0], c[0])}" y="${Math.min(a[1], c[1])}" width="${Math.abs(a[0] - c[0])}" height="${Math.abs(a[1] - c[1])}" class="draft"/>` + chip((a[0] + c[0]) / 2, (a[1] + c[1]) / 2, `${m(Math.abs(a[0] - c[0]))} × ${m(Math.abs(a[1] - c[1]))} m`); }
    }
    if (measure) h += `<path d="M${measure[0].join(' ')}L${measure[1].join(' ')}" class="guide" style="stroke-width:2.5"/>` + chip((measure[0][0] + measure[1][0]) / 2, (measure[0][1] + measure[1][1]) / 2, m(Math.hypot(measure[0][0] - measure[1][0], measure[0][1] - measure[1][1])) + ' m');
    if (!st.rooms.length && !draft) h += text((b.width / 2 - V.x) / V.s, (b.height / 2 - V.y) / V.s, 'Choisissez « Pièce » puis tracez un rectangle', 17);
    put(Lo, h);
  }
  function chip(x, y, t, a = 0) { const w = t.length * 7.2 + 14; return `<g class="chip" transform="translate(${x} ${y}) rotate(${a}) scale(${1 / V.s})"><rect x="${-w / 2}" y="-11" width="${w}" height="22" rx="11"/><text>${esc(t)}</text></g>`; }

  const bounds = st => { const p = [...st.rooms.flatMap(r => r.pts), ...st.items.map(i => [i.x, i.y])]; if (!p.length) return [0, 0, 600, 400]; const x = p.map(q => q[0]), y = p.map(q => q[1]); return [Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)]; };
  function fit() {
    const b = svg.getBoundingClientRect(); if (!b.width) return; const [x, y, X, Y] = bounds(App.st), pad = b.width < 600 ? 34 : 70;
    V.s = M.clamp(Math.min((b.width - pad * 2) / (X - x), (b.height - pad * 2 - 30) / (Y - y)), .1, 3); V.x = (b.width - (x + X) * V.s) / 2; V.y = (b.height + 30 - (y + Y) * V.s) / 2; render();
  }
  function zoom(f, cx, cy) { const b = svg.getBoundingClientRect(); cx ??= b.width / 2; cy ??= b.height / 2; const s = M.clamp(V.s * f, .08, 6); f = s / V.s; V.x = cx - (cx - V.x) * f; V.y = cy - (cy - V.y) * f; V.s = s; render(); }
  const HINTS = {room: 'Tracez un rectangle : la pièce s’aligne sur ses voisines.', poly: 'Touchez chaque angle, autant que vous voulez, puis revenez au premier pour fermer. Échap annule.', measure: 'Glissez entre deux points pour mesurer.'};
  function setTool(t) { tool = t === tool ? null : t; draft = measure = null; document.querySelectorAll('[data-tool]').forEach(b => b.classList.toggle('on', b.dataset.tool === tool)); document.getElementById('hint').textContent = HINTS[tool] || ''; svg.style.cursor = tool ? 'crosshair' : ''; render(); }

  /* Accroche une coordonnée aux murs des autres pièces (alignement ou cloison mitoyenne) puis à la grille */
  function snapXY([x, y], skip) {
    const tol = 10 / V.s; let bx = tol, by = tol, X = Math.round(x / 5) * 5, Y = Math.round(y / 5) * 5;
    for (const r of App.st.rooms) if (r.id !== skip) for (const [a, b] of r.pts) for (const o of [0, M.T, -M.T]) {
      if (Math.abs(a + o - x) < bx) { bx = Math.abs(a + o - x); X = a + o; } if (Math.abs(b + o - y) < by) { by = Math.abs(b + o - y); Y = b + o; }
    }
    return [X, Y];
  }
  function roomShift(room, dx, dy) {                            // aligne une pièce déplacée
    const tol = 12 / V.s; let bx = tol, by = tol, sx = 0, sy = 0;
    for (const [x, y] of room) for (const r of App.st.rooms) if (r.id !== App.sel.id) for (const [a, b] of r.pts) for (const o of [0, M.T, -M.T]) {
      const p = a + o - x - dx, q = b + o - y - dy; if (Math.abs(p) < bx) { bx = Math.abs(p); sx = p; } if (Math.abs(q) < by) { by = Math.abs(q); sy = q; }
    }
    return [Math.round(dx + sx), Math.round(dy + sy)];
  }
  function dropOpening(p, x, y, o) {                            // mur le plus proche
    let best = null;
    for (const r of App.st.rooms) for (const e of M.edges(r)) {
      const dx = x - e.a[0], dy = y - e.a[1], t = dx * e.u[0] + dy * e.u[1], d = Math.abs(dx * e.n[0] + dy * e.n[1]);
      if (e.len < p.w || t < -20 || t > e.len + 20) continue; const c = d + (o && r.id === o.room ? -M.T : 0); if (!best || c < best.c) best = {c, d, room: r.id, edge: e.i, t: Math.round(M.clamp(t - p.w / 2, 0, e.len - p.w))};
    }
    return best;
  }

  svg.addEventListener('pointerdown', e => {
    svg.focus({preventScroll: true}); App.closeMenus(); svg.setPointerCapture(e.pointerId); ptr.set(e.pointerId, [e.clientX, e.clientY]);
    if (ptr.size === 2) { if (drag?.moved || drag?.added) App.commit(); drag = null; if (!draft?.pts) draft = null; const [a, b] = [...ptr.values()]; pinch = {d: Math.hypot(a[0] - b[0], a[1] - b[1]), c: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]}; return; }
    const w = world(e), d = {sx: e.clientX, sy: e.clientY, w, x: V.x, y: V.y}, el = e.target.closest?.('[data-h],[data-i],[data-o],[data-r]'), D = el?.dataset || {};
    const pan = e.button === 1 || e.button === 2 || App.space;
    if (!pan && tool === 'room') { const a = snapXY(w); draft = {a, b: a}; drag = {...d, k: 'room'}; return; }
    if (!pan && tool === 'measure') { measure = [w, w]; drag = {...d, k: 'measure'}; return; }
    if (!pan && tool === 'poly') { drag = {...d, k: 'poly'}; return; }
    const st = App.st; drag = {...d, k: 'pan', room: D.r};
    if (pan) return;
    if (D.h?.[0] === 'x') { drag = null; const i = +D.h.slice(1); corner = null; delete App.obj().shape; M.removeCorner(st, App.obj(), i) ? App.commit() : App.toast('Cet angle ne peut pas être retiré.'); return; }
    if (D.h?.[0] === 'a') { const o = App.obj(), i = +D.h.slice(1); M.splitEdge(st, o, i, M.edge(o, i).len / 2); corner = {room: o.id, i: i + 1, n: o.pts.length}; delete o.shape; Object.assign(drag, {k: 'vertex', added: true, i: i + 1, o, pts: o.pts.map(p => p.slice())}); App.live(); return; }
    if (D.h?.[0] !== 'v') corner = null;
    if (D.h) { drag.k = D.h[0] === 'v' ? 'vertex' : D.h === 'rot' ? 'rot' : 'wall'; drag.i = +D.h.slice(1); drag.o = App.obj(); drag.pts = drag.o.pts?.map(p => p.slice()); }
    else if (D.i) { App.select('item', D.i, true); drag.k = 'item'; drag.o = App.obj(); drag.off = [w[0] - drag.o.x, w[1] - drag.o.y]; }
    else if (D.o) { App.select('opening', D.o, true); drag.k = 'opening'; drag.o = App.obj(); }
    else if (D.r && App.sel?.id === D.r) { drag.k = 'moveroom'; drag.o = App.obj(); drag.pts = drag.o.pts.map(p => p.slice()); drag.items = st.items.filter(i => M.inside([i.x, i.y], drag.pts)).map(i => [i, i.x, i.y]); }
  });
  svg.addEventListener('pointermove', e => {
    if (draft?.pts && !ptr.size) { draft.cur = snapXY(world(e)); return render(); }
    if (!ptr.has(e.pointerId)) return; ptr.set(e.pointerId, [e.clientX, e.clientY]);
    if (pinch && ptr.size === 2) { const [a, b] = [...ptr.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]), c = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], B = svg.getBoundingClientRect(); V.x += c[0] - pinch.c[0]; V.y += c[1] - pinch.c[1]; zoom(d / pinch.d, c[0] - B.left, c[1] - B.top); pinch = {d, c}; return; }
    if (!drag || (!drag.moved && Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) < 5)) return;
    const w = world(e), dx = w[0] - drag.w[0], dy = w[1] - drag.w[1], o = drag.o; drag.moved = true;
    switch (drag.k) {
      case 'pan': case 'poly': V.x = drag.x + e.clientX - drag.sx; V.y = drag.y + e.clientY - drag.sy; return render();
      case 'room': draft.b = snapXY(w); return render();
      case 'measure': measure[1] = w; if (e.shiftKey) Math.abs(dx) > Math.abs(dy) ? w[1] = measure[0][1] : w[0] = measure[0][0]; return render();
      case 'item': { const q = {...o, x: Math.round(w[0] - drag.off[0]), y: Math.round(w[1] - drag.off[1])}, r = e.altKey ? q : M.magnet(App.st, q); o.x = r.x; o.y = r.y; o.r = r.r; break; }
      case 'rot': { let a = Math.atan2(w[1] - o.y, w[0] - o.x) * 180 / Math.PI - 90; a = e.altKey ? Math.round(a) : Math.round(a / 15) * 15; o.r = (a + 360) % 360; break; }
      case 'opening': { const p = dropOpening(o.p, ...w, o); if (p) Object.assign(o, {room: p.room, edge: p.edge, t: p.t}); break; }
      case 'vertex': { const pts = drag.pts.map(p => p.slice()), n = pts.length, q = snapXY(w, o.id), i = drag.i; const A = pts[(i + n - 1) % n], B = pts[(i + 1) % n]; for (const c of [A, B]) for (const a of [0, 1]) if (Math.abs(q[a] - c[a]) < 9 / V.s) q[a] = c[a]; pts[i] = q; if (M.validRoom(pts)) o.pts = pts; break; }
      case 'wall': { const r = {...o, pts: drag.pts}, ed = M.edge(r, drag.i); let k = dx * ed.n[0] + dy * ed.n[1]; const p = [ed.a[0] + ed.n[0] * k, ed.a[1] + ed.n[1] * k], s = snapXY(p, o.id); k = (s[0] - ed.a[0]) * ed.n[0] + (s[1] - ed.a[1]) * ed.n[1]; o.pts = M.moveWall(r, drag.i, k) || o.pts; break; }
      case 'moveroom': { const [a, b] = roomShift(drag.pts, dx, dy); o.pts = drag.pts.map(p => [p[0] + a, p[1] + b]); drag.items.forEach(([i, x, y]) => { i.x = x + a; i.y = y + b; }); break; }
    }
    App.live();
  });
  const up = e => {
    ptr.delete(e.pointerId); if (pinch) { if (!ptr.size) pinch = null; drag = null; return; }
    const d = drag; drag = null; if (!d) return;
    if (d.k === 'room') { const {a, b} = draft; draft = null; if (Math.abs(a[0] - b[0]) >= 60 && Math.abs(a[1] - b[1]) >= 60) { setTool(null); App.addRoom(M.rect(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]))); } else render(); return; }
    if (d.k === 'poly' && !d.moved) {
      draft ??= {pts: [], cur: d.w}; const q = snapXY(d.w), f = draft.pts[0], l = draft.pts.at(-1);
      if (l) for (const a of [0, 1]) if (Math.abs(q[a] - l[a]) < 10 / V.s) q[a] = l[a];
      if (f && draft.pts.length > 2 && Math.hypot(q[0] - f[0], q[1] - f[1]) < 18 / V.s) { const pts = M.orient(draft.pts); if (M.validRoom(pts)) { setTool(null); App.addRoom(pts); } else App.toast('Les murs se croisent : recommencez le tracé.'), draft = null, render(); return; }
      draft.pts.push(q); draft.cur = q; return render();
    }
    if (d.k === 'vertex' && !d.moved) { corner = {room: d.o.id, i: d.i, n: d.o.pts.length}; if (d.added) { App.commit(); App.toast('Angle ajouté : faites-le glisser pour changer la forme.'); } else render(); return; }
    if (d.moved && !['pan', 'poly', 'measure'].includes(d.k)) { if (['vertex', 'wall'].includes(d.k)) M.fixOpenings(App.st); App.commit(); }
    else if (!d.moved && d.k === 'pan') d.room ? App.select('room', d.room) : App.select(null);
    else if (!d.moved) App.openInsp();
  };
  svg.addEventListener('pointerup', up);
  svg.addEventListener('pointercancel', e => { if ((drag?.moved || drag?.added) && !['pan', 'room', 'poly', 'measure'].includes(drag.k)) App.commit(); ptr.delete(e.pointerId); drag = pinch = null; });
  svg.addEventListener('contextmenu', e => e.preventDefault());
  svg.addEventListener('wheel', e => { e.preventDefault(); const b = svg.getBoundingClientRect(); if (!e.ctrlKey && e.shiftKey) { V.x -= e.deltaY; return render(); } zoom(Math.exp(-M.clamp(e.deltaY, -120, 120) * (e.ctrlKey ? .01 : .0018)), e.clientX - b.left, e.clientY - b.top); }, {passive: false});
  svg.addEventListener('dblclick', e => { const w = world(e), R = App.sel?.t === 'room' && App.obj(); if (!R) return; const v = R.pts.findIndex(p => Math.hypot(p[0] - w[0], p[1] - w[1]) < 14 / V.s); if (v >= 0) { M.removeCorner(App.st, R, v) ? App.commit() : App.toast('Cet angle ne peut pas être retiré.'); return; } for (const g of M.edges(R)) { const x = w[0] - g.a[0], y = w[1] - g.a[1], t = x * g.u[0] + y * g.u[1]; if (Math.abs(x * g.n[0] + y * g.n[1]) < 14 / V.s && t > 15 && t < g.len - 15) { M.splitEdge(App.st, R, g.i, t); return App.commit(); } } });
  svg.addEventListener('dragover', e => { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; });
  svg.addEventListener('drop', e => { e.preventDefault(); const id = e.dataTransfer.getData('text/plain'); if (id) App.addProduct(id, world(e)); });
  return {render, fit, zoom, setTool, dropOpening, get tool() { return tool; }, cancel() { if (tool || draft || measure) { draft = measure = null; if (tool) setTool(tool); return true; } }};
})();
