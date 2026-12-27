/* Vue 3D (three.js, chargé à la première ouverture). Plan (x, y) en cm → scène (x, z) en m. */
const View3D = (() => {
  const box = document.getElementById('view3d'); let ready, ren, scene, cam, world, sun, active = false, dirty = true, need = true, top = false;
  const O = {az: .5, pol: .82, r: 12, t: [3, 0, 3]}, walls = [], blocks = [], leaves = new Map(), nodes = new Map();
  const place = (G, it) => { G.position.set(it.x / 100, it.z / 100, it.y / 100); G.rotation.y = -M.rad(it.r); };

  const {mesh, std, floorMat} = Kit;
  const strip = () => Kit.memo('strip', () => { const [c, g] = Kit.canvas(4, 128), q = g.createLinearGradient(0, 0, 0, 128); q.addColorStop(0, 'rgba(26,12,20,.5)'); q.addColorStop(.35, 'rgba(26,12,20,.16)'); q.addColorStop(1, 'rgba(26,12,20,0)'); g.fillStyle = q; g.fillRect(0, 0, 4, 128); return new THREE.MeshBasicMaterial({map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false}); });
  /* Mur : peinture côté pièce, blanc ailleurs. Quand il gêne la vue, seul son pied reste affiché. */
  function wallGroup(st, room, e) {
    const G = new THREE.Group(), U = new THREE.Group(), n = room.pts.length, H = room.h / 100, th = M.T / 200, f = M.finish(room.wall, st), out = std('#f5f1f1', {roughness: .9}), paint = std(f ? f.col : '#efe9ea', {roughness: f?.id === 'faience' ? .25 : .92}), a = -Math.atan2(e.u[1], e.u[0]), six = [out, out, out, out, paint, out];
    const convex = i => { const p = M.edge(room, (i + n - 1) % n), q = M.edge(room, i); return p.u[0] * q.u[1] - p.u[1] * q.u[0] > 0; };
    const x0 = convex(e.i) ? -th : 0, x1 = e.len / 100 + (convex((e.i + 1) % n) ? th : 0);
    const P = (t0, t1, y0, y1, m = six, d = th, z = -th / 2, g = U) => { if (t1 - t0 > .002 && y1 - y0 > .002) { const q = mesh(new THREE.BoxGeometry(t1 - t0, y1 - y0, d), m, (t0 + t1) / 2, (y0 + y1) / 2, z); g.add(q); return q; } };
    const foot = (s, q) => { P(s, q, -.1, .09, six, th, -th / 2, G); if (room.skirt) P(s, q, 0, .085, fr, .014, .007, G); };
    const fr = std('#fdfbfa', {roughness: .4}); let c = x0; const W = {G: U, p: [e.a[0] / 100, e.a[1] / 100], n: e.n, room: room.id, e}; U.userData.room = room.id; walls.push(W);
    for (const {o, t, own} of M.edgeOpenings(st, room, e.i)) {
      const s = Math.max(c, t / 100), q = Math.min(x1, (t + o.p.w) / 100), z0 = o.p.z / 100, z1 = Math.min(H, (o.p.z + o.p.h) / 100); if (q <= s || z0 >= H) continue;
      foot(c, s); P(c, s, .09, H); if (z0 > .1) { foot(s, q); P(s, q, .09, z0); } else P(s, q, -.1, 0, out, th, -th / 2, G); P(s, q, z1, H); c = q;
      let V = leaves.get(o.id); if (!V) leaves.set(o.id, V = {g: new THREE.Group(), walls: []}); V.walls.push(W);   // vantail et cadre : visibles dès qu'un des deux côtés du mur l'est
      if (!own) continue; const J = V.g, T2 = th * 1.25, zz = -th / 2, F = (a0, b0, y0, y1) => P(a0, b0, y0, y1, fr, T2, zz, J);
      if (o.p.k !== 'gap') { F(s, s + .045, z0, z1); F(q - .045, q, z0, z1); F(s, q, z1 - .045, z1); }
      if (['window', 'bay'].includes(o.p.k)) { F(s, q, z0, z0 + .05); F((s + q) / 2 - .025, (s + q) / 2 + .025, z0, z1); if (z0) P(s - .04, q + .04, z0 - .03, z0, fr, .16, .03, J); const g = P(s, q, z0, z1, Kit.glass(), .008, zz, J); if (g) g.castShadow = false; }
      else if (o.p.k === 'door' || o.p.k === 'slide') {
        const sl = o.p.k === 'slide', w = q - s - .08, end = sl && M.slideEnd(st, o), k = o.flip && !sl || end ? -1 : 1, L = Kit.furniture({id: o.id, p: o.p, w: w * 100, d: 5, h: (z1 - .06) * 100, z: 0}); L.position.x = k * w / 2; L.scale.x = k; const N = new THREE.Group(); N.add(L);
        N.position.set(end ? q + w * .8 : sl ? s - w * .8 : o.flip ? q - .04 : s + .04, .01, sl ? .04 : zz); if (!sl) N.rotation.y = (o.flip ? 1 : -1) * (o.out ? -1 : 1) * 1.1; J.add(N);
      }
      G.add(J); J.traverse(q => { q.userData.opening = o.id; });
    }
    foot(c, x1); P(c, x1, .09, H);
    const sh = mesh(new THREE.PlaneGeometry(e.len / 100, .5), strip(), e.len / 200, .004, .25, false); sh.rotation.x = -Math.PI / 2; G.add(sh, U);
    G.position.set(e.a[0] / 100, 0, e.a[1] / 100); G.rotation.y = a; return G;
  }
  function build() {
    if (walk && !App.st.rooms.some(r => M.inside([walk.p[0] * 100, walk.p[1] * 100], r.pts)) && !free(...walk.p)) quit();
    if (world) { scene.remove(world); Kit.clean(world); }
    world = new THREE.Group(); walls.length = blocks.length = 0; leaves.clear(); nodes.clear(); const st = App.st;
    for (const r of st.rooms) {
      const f = mesh(new THREE.ShapeGeometry(new THREE.Shape(r.pts.map(p => new THREE.Vector2(p[0] / 100, p[1] / 100)))), floorMat(M.finish(r.floor, st)), 0, 0, 0, false); f.rotation.x = Math.PI / 2; f.userData.room = r.id; world.add(f); if (walk) { const p = f.clone(); p.userData = {}; p.material = std(M.finish(r.ceil, st)?.col || '#f7f5f3', {roughness: .95, side: THREE.DoubleSide, emissive: M.finish(r.ceil, st)?.col || '#f7f5f3', emissiveIntensity: evening ? .04 : .55}); p.position.y = r.h / 100; p.castShadow = false; p.receiveShadow = false; world.add(p); }
      M.edges(r).forEach(e => world.add(wallGroup(st, r, e)));
    }
    /* murs épais : le plein entre deux pièces, visible avec l'un des murs qui le bordent */
    const {mass, holes} = M.infill(st), stone = std('#f5f1f1', {roughness: .9, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 2}), over = (a, b, c, d) => Math.min(b, d) - Math.max(a, c);
    const block = ([x, y, w, d], y0, y1) => {
      const K = walls.map(q => { const {a, b, n} = q.e, v = Math.abs(n[0]) > .5 ? 0 : 1, f = a[v], l = over(Math.min(a[1 - v], b[1 - v]), Math.max(a[1 - v], b[1 - v]), v ? x : y, v ? x + w : y + d), lo = v ? y : x, hi = lo + (v ? d : w); return {q, l, on: Math.abs(f - (n[v] > 0 ? hi : lo)) < 3}; }).filter(k => k.on && k.l > -14); if (y1 - y0 < .01) return;
      const near = K.filter(k => k.l > Math.min(20, .5 * Math.max(w, d))), r = K.length ? Math.min(...K.map(k => App.st.rooms.find(z => z.id === k.q.room).h)) / 100 : 2.5, top = Math.min(y1, r) - .002; if (top <= y0) return;
      const q = mesh(new THREE.BoxGeometry(w / 100, top - y0, d / 100), stone, (x + w / 2) / 100, (top + y0) / 2, (y + d / 2) / 100); world.add(q); blocks.push({G: q, B: (near.length ? near : K).map(k => k.q)});
    };
    for (const m of mass) block(m, 0, 99); for (const {r, o} of holes) { block(r, 0, o.p.z / 100); block(r, (o.p.z + o.p.h) / 100, 99); }
    for (const it of st.items) { const g = Kit.furniture(it, (M.roomAt(st, it.x, it.y)?.h || 250) / 100); place(g, it); nodes.set(it.id, g); world.add(g); hung(g, it); }
    mood(); bulbs(); scene.add(world); dirty = false; last = ''; const b = box3(), R = Math.max(4, Math.hypot(b[2] - b[0], b[3] - b[1]) / 2 + 2);
    sun.target.position.set((b[0] + b[2]) / 2, 0, (b[1] + b[3]) / 2); sun.position.copy(sun.target.position).add(new THREE.Vector3(-7, 15, 8)); Object.assign(sun.shadow.camera, {left: -R, right: R, top: R, bottom: -R, near: 1, far: 40}); sun.shadow.camera.updateProjectionMatrix(); outline();
  }
  /* Les objets fixés à un mur disparaissent avec lui */
  function hung(g, it) { g.userData.wall = null; if (!(it.z > 40 || it.p.k === 'curtain') || it.p.k === 'pendant' || it.p.k === 'smalllamp' && it.z < 100) return; const r = M.roomAt(App.st, it.x, it.y); if (!r) return; let best = 25; for (const w of walls) if (w.room === r.id) { const x = it.x - w.e.a[0], y = it.y - w.e.a[1], d = x * w.e.n[0] + y * w.e.n[1], t = x * w.e.u[0] + y * w.e.u[1]; if (t >= 0 && t <= w.e.len && d < best) { best = d; g.userData.wall = w; } } }
  const box3 = () => { const p = App.st.rooms.flatMap(r => r.pts); if (!p.length) return [0, 0, 6, 4]; const x = p.map(q => q[0] / 100), y = p.map(q => q[1] / 100); return [Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)]; };
  let last = '', refit = false, evening = false;
  /* ---------- visite à hauteur d'oeil ---------- */
  let walk = null; const keys = new Set(), EYE = 1.6, RAD = .22;
  const free = (x, y) => { const st = App.st; for (const r of st.rooms) for (const e of M.edges(r)) { const px = x * 100 - e.a[0], py = y * 100 - e.a[1], t = Math.max(0, Math.min(e.len, px * e.u[0] + py * e.u[1])); if (Math.hypot(px - e.u[0] * t, py - e.u[1] * t) < RAD * 100 && !M.edgeOpenings(st, r, e.i).some(({o, t: a}) => o.p.k !== 'window' && t > a + 12 && t < a + o.p.w - 12)) return false; } return !st.items.some(i => i.p.k === 'partition' && M.inside([x * 100, y * 100], M.poly({...i, w: i.w + 24, d: i.d + 24}))); };
  const inHome = (x, y) => free(x, y) && App.st.rooms.some(r => { const g = 12; return [[0, 0], [g, 0], [-g, 0], [0, g], [0, -g]].some(([a, b]) => M.inside([x * 100 + a, y * 100 + b], r.pts)); });
  function go(dx, dz) { const p = walk.p; if (inHome(p[0] + dx, p[1] + dz)) { p[0] += dx; p[1] += dz; } else if (inHome(p[0] + dx, p[1])) p[0] += dx; else if (inHome(p[0], p[1] + dz)) p[1] += dz; else return false; need = true; return true; }
  function enter() { const st = App.st, sel = App.sel?.t === 'room' && App.obj(), r = sel || [...st.rooms].sort((a, b) => M.area(b.pts) - M.area(a.pts))[0]; if (!r) return false; let best = null; const b = r.pts, X = b.map(p => p[0]), Y = b.map(p => p[1]), c = M.centroid(b);
    for (let x = Math.min(...X) + 30; x < Math.max(...X); x += 20) for (let y = Math.min(...Y) + 30; y < Math.max(...Y); y += 20) { if (!M.inside([x, y], b) || !free(x / 100, y / 100) || st.items.some(i => i.p.k !== 'rug' && i.z < 180 && M.inside([x, y], M.poly({...i, w: i.w + 40, d: i.d + 40})))) continue; const d = Math.hypot(x - c[0], y - c[1]); if (!best || d > best.d) best = {d, x, y}; }
    best ??= {x: c[0], y: c[1]}; walk = {p: [best.x / 100, best.y / 100], yaw: Math.atan2(best.x - c[0], best.y - c[1]), pit: -.08, to: null, t: 0}; keys.clear(); cam.fov = 62; cam.near = .05; size(); dirty = need = true; ui(); return true; }
  /* Boutons, aide et croix de déplacement (écran tactile) */
  let pad; function ui() {
    const s = document.getElementById('stage'), b = s.querySelector('[data-act=visit]'), h = document.getElementById('hint'), on = !!walk; s.classList.toggle('walk', on); if (b) { (b.lastElementChild || b).textContent = on ? 'Quitter la visite' : 'Visiter'; b.classList.toggle('on', on); }
    h.textContent = on ? (matchMedia('(pointer:coarse)').matches ? 'Glissez pour regarder, touchez le sol pour avancer' : 'Glissez pour regarder. Cliquez au sol ou utilisez les flèches pour marcher. Échap pour quitter.') : '';
    if (on && !pad) { pad = document.createElement('div'); pad.id = 'pad'; pad.innerHTML = [['f', 'Avancer', 'M10 16V4M5 9l5-5 5 5'], ['tl', 'Tourner à gauche', 'M16 10H4M9 5l-5 5 5 5'], ['b', 'Reculer', 'M10 4v12M5 11l5 5 5-5'], ['tr', 'Tourner à droite', 'M4 10h12M11 5l5 5-5 5']].map(([k, t, p]) => `<button data-k="${k}" aria-label="${t}"><svg viewBox="0 0 20 20"><path d="${p}"/></svg></button>`).join(''); s.append(pad);
      pad.addEventListener('pointerdown', e => { const q = e.target.closest('button'); if (!q) return; e.preventDefault(); q.setPointerCapture(e.pointerId); keys.add(q.dataset.k); }); for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) pad.addEventListener(t, e => { const q = e.target.closest('button'); if (q) keys.delete(q.dataset.k); }); pad.addEventListener('contextmenu', e => e.preventDefault()); }
  }
  function quit() { walk = null; keys.clear(); ui(); cam.fov = 32; cam.near = .1; size(); dirty = need = true; }
  function step() { const now = performance.now(), dt = Math.min(.05, (now - walk.t) / 1000); walk.t = now; const f = keys.has('f') - keys.has('b'), l = keys.has('r') - keys.has('l'), v = 1.6 * dt; if (keys.has('tl')) { walk.yaw += 1.6 * dt; need = true; } if (keys.has('tr')) { walk.yaw -= 1.6 * dt; need = true; } if (f || l) { walk.to = null; const s = Math.sin(walk.yaw), c = Math.cos(walk.yaw), n = Math.hypot(f, l); go((-s * f + c * l) / n * v, (-c * f - s * l) / n * v); }
    else if (walk.to) { const dx = walk.to[0] - walk.p[0], dz = walk.to[1] - walk.p[1], d = Math.hypot(dx, dz); if (d < .03 || !go(dx / d * Math.min(d, v * 1.6), dz / d * Math.min(d, v * 1.6))) walk.to = null; } }
  const KEY = {z: 'f', w: 'f', arrowup: 'f', s: 'b', arrowdown: 'b', q: 'l', a: 'l', d: 'r', arrowleft: 'tl', arrowright: 'tr'};
  addEventListener('keydown', e => { if (!walk || !active || e.target.closest?.('input,select,textarea,dialog')) return; const k = KEY[e.key.toLowerCase()]; if (e.key === 'Escape') { quit(); e.stopPropagation(); return; } if (k && !e.ctrlKey && !e.metaKey) { keys.add(k); e.preventDefault(); e.stopPropagation(); } }, true);
  addEventListener('keyup', e => { const k = KEY[e.key.toLowerCase()]; if (k) keys.delete(k); }); addEventListener('blur', () => keys.clear());
  /* ---------- jour / soir ---------- */
  let envs; function mood() { envs ??= [scene.environment, Kit.night(ren)]; scene.environment = envs[+evening]; sun.color.set(evening ? '#7d92d8' : '#ffe6c4'); sun.intensity = evening ? .55 : 3.4; ren.toneMappingExposure = evening ? .8 : .66; scene.background = evening ? new THREE.Color('#161a2c') : walk ? new THREE.Color('#dfe8f2') : null; box.classList.toggle('full', !!scene.background); }
  function bulbs() { if (!evening) return; const L = App.st.items.filter(i => ['lamp', 'smalllamp', 'pendant', 'stove'].includes(i.p.k)), P = L.map(i => [i.x / 100, i.p.k === 'pendant' ? i.z / 100 - .06 : (i.z + i.h * .8) / 100, i.y / 100, i.p.k === 'stove' ? '#ff7a2a' : '#ffd2a0', i.p.k === 'smalllamp' ? 3 : 7]);
    for (const r of App.st.rooms) if (!L.some(i => M.inside([i.x, i.y], r.pts))) { const c = M.centroid(r.pts); P.push([c[0] / 100, r.h / 100 - .25, c[1] / 100, '#ffd9ac', 6]); }
    for (const [x, y, z, c, i] of P.slice(0, matchMedia('(pointer:coarse)').matches ? 5 : 10)) { const l = new THREE.PointLight(c, i, 6, 1.8); l.position.set(x, y, z); world.add(l); } }

  const hides = w => { const r = App.st.rooms.find(q => q.id === w.room); if (!r) return false; const L = w.e.len / 100, u = w.e.u, n = w.n, q = r.pts; w.back ??= (() => { const S = [], X = q.map(p => p[0]), Y = q.map(p => p[1]); for (let x = Math.min(...X) + 20; x < Math.max(...X); x += 40) for (let y = Math.min(...Y) + 20; y < Math.max(...Y); y += 40) if (M.inside([x, y], q) && (x / 100 - w.p[0]) * n[0] + (y / 100 - w.p[1]) * n[1] < -.1) S.push([x / 100, y / 100]); return S; })(); if (!w.back.length) return false; const C = cam.position, H = r.h / 100, dc = (C.x - w.p[0]) * n[0] + (C.z - w.p[1]) * n[1]; let k = 0; for (const [x, z] of w.back) { const ds = (x - w.p[0]) * n[0] + (z - w.p[1]) * n[1], t = dc / (dc - ds), X = C.x + (x - C.x) * t - w.p[0], Z = C.z + (z - C.z) * t - w.p[1], a = X * u[0] + Z * u[1], y = C.y * (1 - t); if (a > 0 && a < L && y > 0 && y < H) k++; } return k > 2; };
  function aim() {
    if (walk) { cam.position.set(walk.p[0], EYE, walk.p[1]); cam.up.set(0, 1, 0); cam.rotation.set(walk.pit, walk.yaw, 0, 'YXZ'); cam.updateMatrixWorld(); for (const w of [...walls.map(w => w.G), ...blocks.map(b => b.G), ...[...leaves.values()].map(l => l.g)]) w.visible = true; for (const g of nodes.values()) g.visible = true; if (last !== 'walk') { last = 'walk'; ren.shadowMap.needsUpdate = true; } return; }
    const pol = top ? .001 : O.pol, s = Math.sin(pol); cam.position.set(O.t[0] + O.r * s * Math.sin(O.az), O.t[1] + O.r * Math.cos(pol), O.t[2] + O.r * s * Math.cos(O.az)); cam.up.set(top ? -Math.sin(O.az) : 0, top ? 0 : 1, top ? -Math.cos(O.az) : 0); cam.lookAt(...O.t); cam.updateMatrixWorld();
    let k = ''; for (const w of walls) { w.G.visible = top || (cam.position.x - w.p[0]) * w.n[0] + (cam.position.z - w.p[1]) * w.n[1] > 0 && !hides(w); k += +w.G.visible; } for (const b of blocks) b.G.visible = top || b.B.some(w => w.G.visible); for (const l of leaves.values()) l.g.visible = l.walls.some(w => w.G.visible); for (const g of nodes.values()) g.visible = !g.userData.wall || g.userData.wall.G.visible;
    if (k !== last) { last = k; ren.shadowMap.needsUpdate = true; }
  }
  /* Cadre l'ensemble du logement dans l'image */
  function frameAll(m = .93) {
    const b = box3(), hh = Math.max(2.5, ...App.st.rooms.map(r => r.h / 100)); O.t = [(b[0] + b[2]) / 2, .5, (b[1] + b[3]) / 2]; const box = () => { let X = [9, -9], Y = [9, -9]; for (const x of [b[0], b[2]]) for (const z of [b[1], b[3]]) for (const y of [0, hh]) { const v = new THREE.Vector3(x, y, z).project(cam); if (v.z > 1) return null; X = [Math.min(X[0], v.x), Math.max(X[1], v.x)]; Y = [Math.min(Y[0], v.y), Math.max(Y[1], v.y)]; } return [X, Y]; };
    for (let r = 2; r < 80; r *= 1.03) { O.r = r; aim(); const q = box(); if (q && q[0][0] > -m && q[0][1] < m && q[1][0] > -m && q[1][1] < m) break; }
  }
  let hl, selMat; const picked = () => App.sel?.t === 'item' ? App.sel.ids || [App.sel.id] : [];
  /* Repère de la sélection : boîte exacte d'un meuble ou d'une ouverture, contour d'une pièce */
  function outline() {
    if (hl) { scene.remove(hl); hl.children.forEach(q => q.geometry.dispose()); hl = null; } need = true; const s = App.sel; if (!s || walk) return; hl = new THREE.Group(); selMat ??= new THREE.LineBasicMaterial({color: '#e0492c'});
    const wire = (w, h, d, P, ry) => { const e = new THREE.BoxGeometry(w, h, d), q = new THREE.LineSegments(new THREE.EdgesGeometry(e), selMat); e.dispose(); q.position.set(...P); q.rotation.y = ry; hl.add(q); };
    for (const id of picked()) { const g = nodes.get(id), it = App.st.items.find(i => i.id === id); if (g && it) wire(it.w / 100 + .03, it.h / 100 + .03, it.d / 100 + .03, [g.position.x, g.position.y + it.h / 200, g.position.z], g.rotation.y); }
    if (s.t === 'room') { const r = App.obj(); if (r) hl.add(new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(r.pts.map(p => new THREE.Vector3(p[0] / 100, .03, p[1] / 100))), selMat)); }
    if (s.t === 'opening') { const o = App.obj(), r = o && App.st.rooms.find(q => q.id === o.room); if (r) { const e = M.edge(r, o.edge), m = o.t + o.p.w / 2; wire(o.p.w / 100 + .03, o.p.h / 100, .16, [(e.a[0] + e.u[0] * m) / 100, (o.p.z + o.p.h / 2) / 100, (e.a[1] + e.u[1] * m) / 100], -Math.atan2(e.u[1], e.u[0])); } }
    scene.add(hl);
  }
  let rid = 0; function frame() { cancelAnimationFrame(rid); if (!active) return; rid = requestAnimationFrame(frame); if (walk) step(); if (dirty) build(); if (refit) { refit = false; frameAll(); } if (!need) return; need = false; aim(); ren.render(scene, cam); }
  let framed = false, az0 = .5; function fit() { if (!cam) return; if (walk) return enter(); framed = true; frameAll(); need = true; }
  async function snapshot(w, h) {
    await load(); const o = {...O, t: O.t.slice()}, tp = top, wk = walk, ev = evening; walk = null; evening = false; cam.fov = 32; cam.near = .1; build(); if (hl) hl.visible = false; top = false; O.az = .5; O.pol = .82; const pr = ren.getPixelRatio(); ren.setPixelRatio(1); ren.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); frameAll(.95); ren.render(scene, cam); const u = ren.domElement.toDataURL('image/webp', .92);
    Object.assign(O, o); top = tp; walk = wk; evening = ev; if (wk) { cam.fov = 62; cam.near = .05; } dirty = true; if (hl) hl.visible = true; ren.setPixelRatio(pr); size(); need = true; return u;
  }
  function size() { const b = box.getBoundingClientRect(); if (!ren || !b.width) return; ren.setSize(b.width, b.height); cam.aspect = b.width / b.height; cam.updateProjectionMatrix(); need = true; }
  function init() {
    ren = new THREE.WebGLRenderer({antialias: true, alpha: true}); ren.setPixelRatio(Math.min(devicePixelRatio, 2)); ren.shadowMap.enabled = true; ren.shadowMap.type = THREE.PCFSoftShadowMap; ren.shadowMap.autoUpdate = false; box.append(ren.domElement);
    scene = new THREE.Scene(); cam = new THREE.PerspectiveCamera(32, 1.4, .1, 200); sun = Kit.light(ren, scene, true);
    const gr = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.ShadowMaterial({opacity: .16, color: '#2a1830'})); gr.rotation.x = -Math.PI / 2; gr.position.y = -.1; gr.receiveShadow = true; scene.add(gr);
    const el = ren.domElement, P = new Map(), ray = new THREE.Raycaster(), ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0); let d = null, pin = null;
    const cast = e => { const b = el.getBoundingClientRect(); ray.setFromCamera(new THREE.Vector2((e.clientX - b.left) / b.width * 2 - 1, 1 - (e.clientY - b.top) / b.height * 2), cam); };
    /* Premier élément touché : meuble, ouverture, sinon la pièce du mur ou du sol */
    const hit = e => { cast(e); const h = ray.intersectObjects([...nodes.values(), ...walls.map(w => w.G), ...[...leaves.values()].map(l => l.g), ...world.children.filter(q => q.userData.room)].filter(g => g.visible), true).find(q => !q.object.userData.shadow); if (!h) return null; let q = h.object; const u = q.userData; if (u.opening) return ['opening', u.opening]; if (u.id) return ['item', u.id]; while (q && !q.userData.room) q = q.parent; return q ? ['room', q.userData.room] : null; };
    const floorPt = (e, y) => { cast(e); ground.constant = -y; const v = new THREE.Vector3(); return ray.ray.intersectPlane(ground, v) && [v.x * 100, v.z * 100]; };
    const pan = (dx, dy) => { const k = O.r / 700, c = Math.cos(O.az), s = Math.sin(O.az); O.t[0] -= (dx * c + dy * s) * k; O.t[2] -= (-dx * s + dy * c) * k; need = true; };
    el.addEventListener('pointerdown', e => {
      App.closeMenus(); el.setPointerCapture(e.pointerId); P.set(e.pointerId, [e.clientX, e.clientY]); if (P.size > 1) { if (d?.it && d.moved) App.commit(); d = null; const [a, b] = [...P.values()]; pin = [Math.hypot(a[0] - b[0], a[1] - b[1]), (a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; return; }
      const id = e.button || walk ? null : hit(e); d = {x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, pan: e.button > 0 || e.shiftKey, id};
      if (id?.[0] === 'item' && picked().includes(id[1])) { const I = picked().map(k => App.st.items.find(i => i.id === k)).filter(Boolean); d.it = I.find(i => i.id === id[1]); d.all = I.length > 1 && I.map(i => [i, i.x - d.it.x, i.y - d.it.y]); const f = floorPt(e, d.it.z / 100); d.off = f ? [f[0] - d.it.x, f[1] - d.it.y] : [0, 0]; }
    });
    el.addEventListener('pointermove', e => {
      if (!P.has(e.pointerId)) return; P.set(e.pointerId, [e.clientX, e.clientY]);
      if (pin && P.size > 1) { const [a, b] = [...P.values()], q = [Math.hypot(a[0] - b[0], a[1] - b[1]), (a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; O.r = M.clamp(O.r * pin[0] / q[0], 1.5, 60); pan(q[1] - pin[1], q[2] - pin[2]); pin = q; return; }
      if (!d || (!d.moved && Math.hypot(e.clientX - d.sx, e.clientY - d.sy) < 5)) return; d.moved = true; const dx = e.clientX - d.x, dy = e.clientY - d.y; d.x = e.clientX; d.y = e.clientY; if (walk) { walk.yaw += dx * .004; walk.pit = M.clamp(walk.pit + dy * .004, -1.2, 1.2); need = true; return; }
      if (d.it) { const f = floorPt(e, d.it.z / 100); if (f && d.all) { const x = Math.round(f[0] - d.off[0]), y = Math.round(f[1] - d.off[1]); if (d.all.every(([, a, b]) => M.roomAt(App.st, x + a, y + b))) { for (const [i, a, b] of d.all) { i.x = x + a; i.y = y + b; const g = nodes.get(i.id); if (g) { place(g, i); hung(g, i); } } ren.shadowMap.needsUpdate = true; outline(); } } else if (f) { const r = M.magnet(App.st, {...d.it, x: Math.round(f[0] - d.off[0]), y: Math.round(f[1] - d.off[1])}); if (M.roomAt(App.st, r.x, r.y)) { d.it.x = r.x; d.it.y = r.y; d.it.r = r.r; { const g = nodes.get(d.it.id); place(g, d.it); hung(g, d.it); } ren.shadowMap.needsUpdate = true; outline(); } } }
      else if (d.pan || top) pan(dx, dy); else { O.az -= dx * .006; O.pol = M.clamp(O.pol - dy * .005, .08, 1.5); need = true; }
    });
    const up = e => { P.delete(e.pointerId); if (!P.size) pin = null; const q = d; d = null; if (!q) return; if (walk) { if (!q.moved && e.type === 'pointerup') { const f = floorPt(e, 0); if (f) walk.to = [f[0] / 100, f[1] / 100]; } return; } if (q.moved) { if (q.it) App.commit(); } else if (e.type === 'pointerup' && !q.pan) q.id ? App.select(...q.id) : App.select(null); };
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up); el.addEventListener('contextmenu', e => e.preventDefault());
    el.addEventListener('wheel', e => { e.preventDefault(); if (walk) { const k = -Math.sign(e.deltaY) * .25; go(-Math.sin(walk.yaw) * k, -Math.cos(walk.yaw) * k); return; } O.r = M.clamp(O.r * Math.exp(M.clamp(e.deltaY, -120, 120) * .0012), 1.5, 60); need = true; }, {passive: false});
    ren.domElement.addEventListener('webglcontextrestored', () => { envs = [Kit.day(ren), Kit.night(ren)]; dirty = need = true; ren.shadowMap.needsUpdate = true; });
    new ResizeObserver(size).observe(box);
  }
  const load = () => ready ??= Kit.load().then(init);
  return {
    visit() { if (!cam) return false; walk ? quit() : enter(); return !!walk; }, night() { evening = !evening; dirty = need = true; return evening; },
    async show() { active = true; const l = document.getElementById('load3d'); try { await load(); if (!active) return; l.hidden = true; size(); dirty = true; if (!framed) { build(); fit(); } frame(); } catch (e) { console.error(e); l.hidden = false; l.textContent = 'La 3D n’a pas pu démarrer sur cet appareil (WebGL indisponible). Le plan et le budget restent utilisables.'; } },
    hide() { active = false; if (walk) quit(); }, snapshot, refresh() { dirty = need = true; }, outline() { if (active && scene) outline(); }, fit, refit() { if (walk) quit(); refit = true; dirty = need = true; }, zoom(f) { if (walk) { const k = f > 1 ? .4 : -.4; go(-Math.sin(walk.yaw) * k, -Math.cos(walk.yaw) * k); return; } O.r = M.clamp(O.r / f, 1.5, 60); need = true; }, toggleTop() { top = !top; if (top) { az0 = O.az; O.az = 0; } else O.az = az0; if (cam) frameAll(); need = true; return top; },
    /* Déplacement à l'écran (droite, bas) converti en déplacement sur le plan, au quart de tour près */
    arrow(dx, dy) { if (!cam) return [dx, dy]; const q = ((Math.round(O.az / (Math.PI / 2)) % 4) + 4) % 4, c = [1, 0, -1, 0][q], s = [0, 1, 0, -1][q]; return [dx * c + dy * s || 0, dy * c - dx * s || 0]; }
  };
})();
