/* Éditeur 2D : rendu SVG et interactions souris / tactile. App (app.js) fournit état, sélection et historique. */
const Plan = (() => {
  const svg = document.getElementById('plan'), V = {s: .9, x: 60, y: 60}, ptr = new Map();
  let drag = null, tool = null, draft = null, pinch = null, measure = null;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  const m = v => (v / 100).toFixed(2).replace('.', ',');
  const world = e => { const b = svg.getBoundingClientRect(); return [(e.clientX - b.left - V.x) / V.s, (e.clientY - b.top - V.y) / V.s]; };
  const path = pts => 'M' + pts.map(p => p.join(' ')).join('L') + 'Z';

  function text(x, y, t, size, cls = '', a = 0) { return `<text transform="translate(${x} ${y}) rotate(${a}) scale(${1 / V.s})" font-size="${size}" class="${cls}" text-anchor="middle" dominant-baseline="central">${esc(t)}</text>`; }
  const upright = a => { a = (a + 360) % 360; return a > 90 && a <= 270 ? a - 180 : a; };

  function opening(st, o, sel) {
    const R = st.rooms.find(r => r.id === o.room), e = M.edge(R, o.edge), T = M.T, w = o.p.w, x = e.a[0] + e.u[0] * o.t, y = e.a[1] + e.u[1] * o.t, a = Math.atan2(e.u[1], e.u[0]) * 180 / Math.PI;
    let s = `<rect x="0" y="${-T - .5}" width="${w}" height="${T + 1}" class="hole"/>`;
    if (o.p.k === 'window' || o.p.k === 'bay') s += `<rect x="0" y="${-T}" width="${w}" height="${T}" class="glass"/><path d="M0 ${-T / 2}H${w}" class="ol"/>` + (o.p.k === 'bay' ? `<path d="M${w / 2} ${-T}V0" class="ol"/>` : '');
    else if (o.p.k === 'slide') s += `<rect x="${-w * .85}" y="1" width="${w}" height="4" class="leafd"/>`;
    else if (o.p.k === 'door') {
      const h = o.flip ? w : 0, d = o.out ? -1 : 1, y0 = o.out ? -T : 0;
      s += `<path d="M${h} ${y0}V${y0 + d * w}A${w} ${w} 0 0 ${(o.flip ? 1 : 0) ^ (o.out ? 1 : 0) ? 1 : 0} ${w - h} ${y0}" class="swing"/><path d="M${h} ${y0}V${y0 + d * w}" class="leafd2"/>`;
    }
    return `<g data-o="${o.id}" transform="translate(${x} ${y}) rotate(${a})" class="op${sel ? ' sel' : ''}">${s}<rect x="0" y="${-T - 8}" width="${w}" height="${T + 16}" class="hit"/></g>`;
  }

  function render() {
    const st = App.st, sel = App.sel, k = 1 / V.s, b = svg.getBoundingClientRect(), g = V.s > .5 ? 50 : 100, bad = new Set(App.warns.flatMap(w => w.ids));
    let h = `<style>
      .wall{fill:none;stroke:var(--wall);stroke-width:${M.T * 2};stroke-linejoin:miter}.fl{fill:var(--floor)}.fl.sel{fill:light-dark(#ffeee7,#40232f)}
      .it>g{fill:var(--obj);stroke:var(--objl);stroke-width:1.4;stroke-linejoin:round}.it .dk{fill:var(--objl)}.it .rug{fill:var(--side);stroke:var(--line)}.it .leaf{fill:#6f9464;stroke:#3f5f38}
      .it.bad>g{stroke:#e07b00;stroke-width:2.6}.it.sel>g{stroke:var(--acc);stroke-width:2.6}.it,.op{cursor:move}
      .hole{fill:var(--floor)}.glass{fill:light-dark(#cfe6f5,#35566b)}.ol,.swing,.leafd2{fill:none;stroke:var(--objl);stroke-width:1.3}.leafd2{stroke-width:3.5}.leafd{fill:var(--objl)}.swing{stroke-dasharray:4 3}.op.sel .glass,.op.sel .hole{fill:var(--acc)}.op.sel path{stroke:var(--acc)}.hit{fill:transparent}
      text{fill:var(--ink);font-family:inherit;stroke:none;pointer-events:none}.rn{font-weight:700}.mu{fill:var(--mute)}.dim{fill:var(--accink);font-weight:600;paint-order:stroke;stroke:var(--bg);stroke-width:4px}
      .hd{fill:var(--bg);stroke:var(--acc);stroke-width:${2 * k};cursor:grab}.hw{fill:var(--acc);cursor:grab}.guide{stroke:var(--acc);stroke-width:${1.2 * k};stroke-dasharray:${5 * k};fill:none}.draft{fill:#e8472b22;stroke:var(--acc);stroke-width:${2 * k}}
    </style><defs><pattern id="gr" width="${g * V.s}" height="${g * V.s}" patternUnits="userSpaceOnUse" x="${V.x}" y="${V.y}"><path d="M${g * V.s} 0H0V${g * V.s}" fill="none" stroke="var(--grid)" stroke-width="1"/></pattern></defs>
    <rect width="${b.width}" height="${b.height}" fill="url(#gr)"/><g transform="translate(${V.x} ${V.y}) scale(${V.s})">`;
    for (const r of st.rooms) h += `<path d="${path(r.pts)}" class="wall"/>`;
    for (const r of st.rooms) h += `<path d="${path(r.pts)}" class="fl${sel?.id === r.id ? ' sel' : ''}" data-r="${r.id}"/>`;
    for (const o of st.openings) h += opening(st, o, sel?.id === o.id);
    const order = i => i.p.k === 'rug' ? -1 : i.z + i.h / 1000;
    for (const i of st.items.slice().sort((a, b) => order(a) - order(b)))
      h += `<g data-i="${i.id}" class="it${bad.has(i.id) ? ' bad' : ''}${sel?.id === i.id ? ' sel' : ''}" transform="translate(${i.x} ${i.y}) rotate(${i.r})"><g${i.col ? ` style="fill:${esc(i.col)}"` : ''}>${SYM(i.p.k, i.w, i.d)}</g><rect x="${-i.w / 2}" y="${-Math.max(i.d, 14) / 2}" width="${i.w}" height="${Math.max(i.d, 14)}" class="hit"/></g>`;
    for (const r of st.rooms) {
      const xs = r.pts.map(p => p[0]), w = (Math.max(...xs) - Math.min(...xs)) * V.s; if (w < 60) continue;
      const [cx, cy] = M.centroid(r.pts), halo = 'paint-order:stroke;stroke:var(--floor);stroke-width:5px';
      h += `<g style="${halo}">` + text(cx, cy - 8 * k, r.name, 14, 'rn').replace('<text', `<text style="${halo}"`) + text(cx, cy + 9 * k, M.area(r.pts).toFixed(1).replace('.', ',') + ' m²', 13, 'mu').replace('<text', `<text style="${halo}"`) + '</g>';
    }
    const R = sel?.t === 'room' && st.rooms.find(r => r.id === sel.id);
    if (R) for (const e of M.edges(R)) {
      const a = Math.atan2(e.u[1], e.u[0]) * 180 / Math.PI, mx = (e.a[0] + e.b[0]) / 2, my = (e.a[1] + e.b[1]) / 2, off = -(M.T + 13 * k);
      h += text(mx + e.n[0] * off, my + e.n[1] * off, m(e.len) + ' m', 13, 'dim', upright(a));
      h += `<rect data-h="w${e.i}" x="${-16 * k}" y="${-4 * k}" width="${32 * k}" height="${8 * k}" rx="${4 * k}" class="hw" transform="translate(${mx} ${my}) rotate(${a})"/>`;
    }
    if (R) R.pts.forEach((p, i) => { h += `<circle data-h="v${i}" cx="${p[0]}" cy="${p[1]}" r="${8 * k}" class="hd"/>`; });
    const it = sel?.t === 'item' && st.items.find(i => i.id === sel.id);
    if (it) {
      const a = M.rad(it.r), q = it.d / 2 + 26 * k, room = M.roomAt(st, it.x, it.y);
      if (room) for (const [dx, dy, half] of [[Math.cos(a), Math.sin(a), it.w / 2], [-Math.cos(a), -Math.sin(a), it.w / 2], [-Math.sin(a), Math.cos(a), it.d / 2], [Math.sin(a), -Math.cos(a), it.d / 2]]) {
        let best = Infinity;                                    // distance au mur dans cette direction
        for (const e of M.edges(room)) { const den = dx * e.n[0] + dy * e.n[1]; if (den > -.01) continue; const t = -((it.x - e.a[0]) * e.n[0] + (it.y - e.a[1]) * e.n[1]) / den, along = (it.x + dx * t - e.a[0]) * e.u[0] + (it.y + dy * t - e.a[1]) * e.u[1]; if (t > 0 && along >= 0 && along <= e.len) best = Math.min(best, t); }
        const L = best - half; if (!Number.isFinite(L) || L < 3) continue;
        const A = [it.x + dx * half, it.y + dy * half], B = [it.x + dx * best, it.y + dy * best];
        h += `<path d="M${A.join(' ')}L${B.join(' ')}" class="guide"/>` + (L * V.s > 26 ? text((A[0] + B[0]) / 2, (A[1] + B[1]) / 2, Math.round(L), 13, 'dim') : '');
      }
      h += `<circle data-h="rot" cx="${it.x - Math.sin(a) * q}" cy="${it.y + Math.cos(a) * q}" r="${9 * k}" class="hd"/>`;
    }
    if (draft) {
      if (draft.pts) h += `<path d="M${[...draft.pts, draft.cur].map(p => p.join(' ')).join('L')}" class="draft"/>` + draft.pts.map(p => `<circle cx="${p[0]}" cy="${p[1]}" r="${6 * k}" class="hd"/>`).join('') + (draft.pts.length ? text(draft.cur[0], draft.cur[1] - 18 * k, m(Math.hypot(draft.cur[0] - draft.pts.at(-1)[0], draft.cur[1] - draft.pts.at(-1)[1])) + ' m', 14, 'dim') : '');
      else { const [a, c] = [draft.a, draft.b]; h += `<rect x="${Math.min(a[0], c[0])}" y="${Math.min(a[1], c[1])}" width="${Math.abs(a[0] - c[0])}" height="${Math.abs(a[1] - c[1])}" class="draft"/>` + text((a[0] + c[0]) / 2, (a[1] + c[1]) / 2, `${m(Math.abs(a[0] - c[0]))} × ${m(Math.abs(a[1] - c[1]))} m`, 15, 'dim'); }
    }
    if (measure) h += `<path d="M${measure[0].join(' ')}L${measure[1].join(' ')}" class="guide" style="stroke-width:${2 * k}"/>` + text((measure[0][0] + measure[1][0]) / 2, (measure[0][1] + measure[1][1]) / 2 - 12 * k, m(Math.hypot(measure[0][0] - measure[1][0], measure[0][1] - measure[1][1])) + ' m', 15, 'dim');
    if (!st.rooms.length && !draft) h += text((b.width / 2 - V.x) / V.s, (b.height / 2 - V.y) / V.s, 'Choisissez « Pièce » puis tracez un rectangle', 16, 'mu');
    svg.innerHTML = h + '</g>';
  }

  const bounds = st => { const p = [...st.rooms.flatMap(r => r.pts), ...st.items.map(i => [i.x, i.y])]; if (!p.length) return [0, 0, 600, 400]; const x = p.map(q => q[0]), y = p.map(q => q[1]); return [Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)]; };
  function fit() {
    const b = svg.getBoundingClientRect(); if (!b.width) return; const [x, y, X, Y] = bounds(App.st), pad = b.width < 600 ? 34 : 70;
    V.s = M.clamp(Math.min((b.width - pad * 2) / (X - x), (b.height - pad * 2 - 30) / (Y - y)), .1, 3); V.x = (b.width - (x + X) * V.s) / 2; V.y = (b.height + 30 - (y + Y) * V.s) / 2; render();
  }
  function zoom(f, cx, cy) { const b = svg.getBoundingClientRect(); cx ??= b.width / 2; cy ??= b.height / 2; const s = M.clamp(V.s * f, .08, 6); f = s / V.s; V.x = cx - (cx - V.x) * f; V.y = cy - (cy - V.y) * f; V.s = s; render(); }
  const HINTS = {room: 'Tracez un rectangle : la pièce s’aligne sur ses voisines.', poly: 'Cliquez chaque angle, puis revenez au premier pour fermer. Échap annule.', measure: 'Glissez entre deux points pour mesurer.'};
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
    if (ptr.size === 2) { if (drag?.moved) App.commit(); drag = null; if (!draft?.pts) draft = null; const [a, b] = [...ptr.values()]; pinch = {d: Math.hypot(a[0] - b[0], a[1] - b[1]), c: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]}; return; }
    const w = world(e), d = {sx: e.clientX, sy: e.clientY, w, x: V.x, y: V.y}, el = e.target.closest?.('[data-h],[data-i],[data-o],[data-r]'), D = el?.dataset || {};
    const pan = e.button === 1 || e.button === 2 || App.space;
    if (!pan && tool === 'room') { const a = snapXY(w); draft = {a, b: a}; drag = {...d, k: 'room'}; return; }
    if (!pan && tool === 'measure') { measure = [w, w]; drag = {...d, k: 'measure'}; return; }
    if (!pan && tool === 'poly') { drag = {...d, k: 'poly'}; return; }
    const st = App.st; drag = {...d, k: 'pan', room: D.r};
    if (pan) return;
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
    if (d.moved && !['pan', 'poly', 'measure'].includes(d.k)) { if (['vertex', 'wall'].includes(d.k)) M.fixOpenings(App.st); App.commit(); }
    else if (!d.moved && d.k === 'pan') d.room ? App.select('room', d.room) : App.select(null);
    else if (!d.moved) App.openInsp();
  };
  svg.addEventListener('pointerup', up);
  svg.addEventListener('pointercancel', e => { if (drag?.moved && !['pan', 'room', 'poly', 'measure'].includes(drag.k)) App.commit(); ptr.delete(e.pointerId); drag = pinch = null; });
  svg.addEventListener('contextmenu', e => e.preventDefault());
  svg.addEventListener('wheel', e => { e.preventDefault(); const b = svg.getBoundingClientRect(); if (!e.ctrlKey && e.shiftKey) { V.x -= e.deltaY; return render(); } zoom(Math.exp(-M.clamp(e.deltaY, -120, 120) * (e.ctrlKey ? .01 : .0018)), e.clientX - b.left, e.clientY - b.top); }, {passive: false});
  svg.addEventListener('dblclick', e => { const w = world(e), R = App.sel?.t === 'room' && App.obj(); if (!R) return; const v = R.pts.findIndex(p => Math.hypot(p[0] - w[0], p[1] - w[1]) < 14 / V.s); if (v >= 0) { M.removeCorner(App.st, R, v) ? App.commit() : App.toast('Cet angle ne peut pas être retiré.'); return; } for (const g of M.edges(R)) { const x = w[0] - g.a[0], y = w[1] - g.a[1], t = x * g.u[0] + y * g.u[1]; if (Math.abs(x * g.n[0] + y * g.n[1]) < 14 / V.s && t > 15 && t < g.len - 15) { M.splitEdge(App.st, R, g.i, t); return App.commit(); } } });
  svg.addEventListener('dragover', e => { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; });
  svg.addEventListener('drop', e => { e.preventDefault(); const id = e.dataTransfer.getData('text/plain'); if (id) App.addProduct(id, world(e)); });
  return {render, fit, zoom, setTool, dropOpening, get tool() { return tool; }, cancel() { if (tool || draft || measure) { draft = measure = null; if (tool) setTool(tool); return true; } }};
})();
