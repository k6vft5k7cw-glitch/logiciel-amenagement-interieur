/* Vue 3D (three.js, chargé à la première ouverture). Plan (x, y) en cm → scène (x, z) en m. */
const View3D = (() => {
  const box = document.getElementById('view3d'); let ready, ren, scene, cam, world, sun, active = false, dirty = true, need = true, top = false;
  const O = {az: .5, pol: .82, r: 12, t: [3, 0, 3]}, walls = [], nodes = new Map();
  const place = (G, it) => { G.position.set(it.x / 100, it.z / 100, it.y / 100); G.rotation.y = -M.rad(it.r); };

  const {mesh, std, floorMat} = Kit;
  const strip = () => Kit.memo('strip', () => { const [c, g] = Kit.canvas(4, 128), q = g.createLinearGradient(0, 0, 0, 128); q.addColorStop(0, 'rgba(26,12,20,.5)'); q.addColorStop(.35, 'rgba(26,12,20,.16)'); q.addColorStop(1, 'rgba(26,12,20,0)'); g.fillStyle = q; g.fillRect(0, 0, 4, 128); return new THREE.MeshBasicMaterial({map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false}); });
  /* Mur : peinture côté pièce, blanc ailleurs. Quand il gêne la vue, seul son pied reste affiché. */
  function wallGroup(st, room, e) {
    const G = new THREE.Group(), U = new THREE.Group(), n = room.pts.length, H = room.h / 100, th = M.T / 200, f = M.finish(room.wall), out = std('#f5f1f1', {roughness: .9}), paint = std(f ? f.col : '#efe9ea', {roughness: f?.id === 'faience' ? .25 : .92}), a = -Math.atan2(e.u[1], e.u[0]), six = [out, out, out, out, paint, out];
    const convex = i => { const p = M.edge(room, (i + n - 1) % n), q = M.edge(room, i); return p.u[0] * q.u[1] - p.u[1] * q.u[0] > 0; };
    const x0 = convex(e.i) ? -th : 0, x1 = e.len / 100 + (convex((e.i + 1) % n) ? th : 0);
    const P = (t0, t1, y0, y1, m = six, d = th, z = -th / 2, g = U) => { if (t1 - t0 > .002 && y1 - y0 > .002) { const q = mesh(new THREE.BoxGeometry(t1 - t0, y1 - y0, d), m, (t0 + t1) / 2, (y0 + y1) / 2, z); g.add(q); return q; } };
    const foot = (s, q) => { P(s, q, -.1, .09, six, th, -th / 2, G); if (room.skirt) P(s, q, 0, .085, fr, .014, .007, G); };
    const fr = std('#fdfbfa', {roughness: .4}); let c = x0;
    for (const {o, t, own} of M.edgeOpenings(st, room, e.i)) {
      const s = Math.max(c, t / 100), q = Math.min(x1, (t + o.p.w) / 100), z0 = o.p.z / 100, z1 = Math.min(H, (o.p.z + o.p.h) / 100); if (q <= s) continue;
      foot(c, s); P(c, s, .09, H); if (z0 > .1) { foot(s, q); P(s, q, .09, z0); } else P(s, q, -.1, 0, out, th, -th / 2, G); P(s, q, z1, H); c = q;
      if (!own) continue; const T2 = th * 1.25, zz = -th / 2, F = (a0, b0, y0, y1) => P(a0, b0, y0, y1, fr, T2, zz);
      if (o.p.k !== 'gap') { F(s, s + .045, z0, z1); F(q - .045, q, z0, z1); F(s, q, z1 - .045, z1); }
      if (['window', 'bay'].includes(o.p.k)) { F(s, q, z0, z0 + .05); F((s + q) / 2 - .025, (s + q) / 2 + .025, z0, z1); if (z0) P(s - .04, q + .04, z0 - .03, z0, fr, .16, .03); const g = P(s, q, z0, z1, Kit.glass(), .008, zz); if (g) g.castShadow = false; }
      else if (o.p.k === 'door' || o.p.k === 'slide') {
        const sl = o.p.k === 'slide', w = q - s - .08, k = o.flip && !sl ? -1 : 1, L = Kit.furniture({id: o.id, p: o.p, w: w * 100, d: 5, h: (z1 - .06) * 100, z: 0}); L.position.x = k * w / 2; L.scale.x = k; const N = new THREE.Group(); N.add(L);
        N.position.set(sl ? s - w * .8 : o.flip ? q - .04 : s + .04, .01, sl ? .04 : zz); if (!sl) N.rotation.y = (o.flip ? 1 : -1) * (o.out ? -1 : 1) * 1.1; U.add(N);
      }
    }
    foot(c, x1); P(c, x1, .09, H);
    const sh = mesh(new THREE.PlaneGeometry(e.len / 100, .5), strip(), e.len / 200, .004, .25, false); sh.rotation.x = -Math.PI / 2; G.add(sh, U);
    G.position.set(e.a[0] / 100, 0, e.a[1] / 100); G.rotation.y = a; walls.push({G: U, p: [e.a[0] / 100, e.a[1] / 100], n: e.n, room: room.id, e}); return G;
  }
  function build() {
    if (world) { scene.remove(world); Kit.clean(world); }
    world = new THREE.Group(); walls.length = 0; nodes.clear(); const st = App.st;
    for (const r of st.rooms) {
      const f = mesh(new THREE.ShapeGeometry(new THREE.Shape(r.pts.map(p => new THREE.Vector2(p[0] / 100, p[1] / 100)))), floorMat(M.finish(r.floor)), 0, 0, 0, false); f.rotation.x = Math.PI / 2; world.add(f);
      M.edges(r).forEach(e => world.add(wallGroup(st, r, e)));
    }
    for (const it of st.items) { const g = Kit.furniture(it); place(g, it); nodes.set(it.id, g); world.add(g); hung(g, it); }
    scene.add(world); dirty = false; last = ''; const b = box3(), R = Math.max(4, Math.hypot(b[2] - b[0], b[3] - b[1]) / 2 + 2);
    sun.target.position.set((b[0] + b[2]) / 2, 0, (b[1] + b[3]) / 2); sun.position.copy(sun.target.position).add(new THREE.Vector3(-7, 15, 8)); Object.assign(sun.shadow.camera, {left: -R, right: R, top: R, bottom: -R, near: 1, far: 40}); sun.shadow.camera.updateProjectionMatrix(); outline();
  }
  /* Les objets fixés à un mur disparaissent avec lui */
  function hung(g, it) { g.userData.wall = null; if (!(it.z > 40 || it.p.k === 'curtain') || it.p.k === 'pendant' || it.p.k === 'smalllamp' && it.z < 100) return; const r = M.roomAt(App.st, it.x, it.y); if (!r) return; let best = 25; for (const w of walls) if (w.room === r.id) { const x = it.x - w.e.a[0], y = it.y - w.e.a[1], d = x * w.e.n[0] + y * w.e.n[1], t = x * w.e.u[0] + y * w.e.u[1]; if (t >= 0 && t <= w.e.len && d < best) { best = d; g.userData.wall = w; } } }
  const box3 = () => { const p = App.st.rooms.flatMap(r => r.pts); if (!p.length) return [0, 0, 6, 4]; const x = p.map(q => q[0] / 100), y = p.map(q => q[1] / 100); return [Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)]; };
  let last = '', refit = false;
  function aim() {
    const pol = top ? .001 : O.pol, s = Math.sin(pol); cam.position.set(O.t[0] + O.r * s * Math.sin(O.az), O.t[1] + O.r * Math.cos(pol), O.t[2] + O.r * s * Math.cos(O.az)); cam.up.set(top ? -Math.sin(O.az) : 0, top ? 0 : 1, top ? -Math.cos(O.az) : 0); cam.lookAt(...O.t); cam.updateMatrixWorld();
    let k = ''; for (const w of walls) { w.G.visible = top || (cam.position.x - w.p[0]) * w.n[0] + (cam.position.z - w.p[1]) * w.n[1] > 0; k += +w.G.visible; } for (const g of nodes.values()) g.visible = !g.userData.wall || g.userData.wall.G.visible;
    if (k !== last) { last = k; ren.shadowMap.needsUpdate = true; }
  }
  /* Cadre l'ensemble du logement dans l'image */
  function frameAll(m = .97) {
    const b = box3(), hh = 2.5; O.t = [(b[0] + b[2]) / 2, .5, (b[1] + b[3]) / 2]; const box = () => { let X = [9, -9], Y = [9, -9]; for (const x of [b[0], b[2]]) for (const z of [b[1], b[3]]) for (const y of [0, hh]) { const v = new THREE.Vector3(x, y, z).project(cam); if (v.z > 1) return null; X = [Math.min(X[0], v.x), Math.max(X[1], v.x)]; Y = [Math.min(Y[0], v.y), Math.max(Y[1], v.y)]; } return [X, Y]; };
    for (let r = 2; r < 80; r *= 1.03) { O.r = r; aim(); const q = box(); if (q && q[0][0] > -m && q[0][1] < m && q[1][0] > -m && q[1][1] < m) break; }
  }
  let hl; function outline() { if (hl) { scene.remove(hl); hl.geometry.dispose(); hl = null; } const g = nodes.get(App.sel?.id); if (g) { hl = new THREE.BoxHelper(g, '#e0492c'); scene.add(hl); } need = true; }
  function frame() { if (!active) return; requestAnimationFrame(frame); if (dirty) build(); if (refit) { refit = false; frameAll(); } if (!need) return; need = false; aim(); ren.render(scene, cam); }
  function fit() { if (!cam) return; frameAll(); need = true; }
  async function snapshot(w, h) {
    await load(); const o = {...O, t: O.t.slice()}, tp = top; if (dirty || !active) build(); if (hl) hl.visible = false; top = false; O.az = .5; O.pol = .82; const pr = ren.getPixelRatio(); ren.setPixelRatio(1); ren.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); frameAll(.95); ren.render(scene, cam); const u = ren.domElement.toDataURL('image/webp', .92);
    Object.assign(O, o); top = tp; if (hl) hl.visible = true; ren.setPixelRatio(pr); size(); need = true; return u;
  }
  function size() { const b = box.getBoundingClientRect(); if (!ren || !b.width) return; ren.setSize(b.width, b.height); cam.aspect = b.width / b.height; cam.updateProjectionMatrix(); need = true; }
  function init() {
    ren = new THREE.WebGLRenderer({antialias: true, alpha: true}); ren.setPixelRatio(Math.min(devicePixelRatio, 2)); ren.shadowMap.enabled = true; ren.shadowMap.type = THREE.PCFSoftShadowMap; ren.shadowMap.autoUpdate = false; box.append(ren.domElement);
    scene = new THREE.Scene(); cam = new THREE.PerspectiveCamera(32, 1.4, .1, 200); sun = Kit.light(ren, scene, true);
    const gr = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.ShadowMaterial({opacity: .16, color: '#2a1830'})); gr.rotation.x = -Math.PI / 2; gr.position.y = -.1; gr.receiveShadow = true; scene.add(gr);
    const el = ren.domElement, P = new Map(), ray = new THREE.Raycaster(), ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0); let d = null, pin = null;
    const cast = e => { const b = el.getBoundingClientRect(); ray.setFromCamera(new THREE.Vector2((e.clientX - b.left) / b.width * 2 - 1, 1 - (e.clientY - b.top) / b.height * 2), cam); };
    const hit = e => { cast(e); return ray.intersectObjects([...nodes.values()].filter(g => g.visible), true).find(h => !h.object.userData.shadow)?.object.userData.id; };
    const floorPt = (e, y) => { cast(e); ground.constant = -y; const v = new THREE.Vector3(); return ray.ray.intersectPlane(ground, v) && [v.x * 100, v.z * 100]; };
    const pan = (dx, dy) => { const k = O.r / 700, c = Math.cos(O.az), s = Math.sin(O.az); O.t[0] -= (dx * c + dy * s) * k; O.t[2] -= (-dx * s + dy * c) * k; need = true; };
    el.addEventListener('pointerdown', e => {
      App.closeMenus(); el.setPointerCapture(e.pointerId); P.set(e.pointerId, [e.clientX, e.clientY]); if (P.size > 1) { if (d?.it && d.moved) App.commit(); d = null; const [a, b] = [...P.values()]; pin = [Math.hypot(a[0] - b[0], a[1] - b[1]), (a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; return; }
      const id = e.button ? null : hit(e); d = {x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, pan: e.button > 0 || e.shiftKey, id};
      if (id && App.sel?.id === id) { d.it = App.obj(); const f = floorPt(e, d.it.z / 100); d.off = f ? [f[0] - d.it.x, f[1] - d.it.y] : [0, 0]; }
    });
    el.addEventListener('pointermove', e => {
      if (!P.has(e.pointerId)) return; P.set(e.pointerId, [e.clientX, e.clientY]);
      if (pin && P.size > 1) { const [a, b] = [...P.values()], q = [Math.hypot(a[0] - b[0], a[1] - b[1]), (a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; O.r = M.clamp(O.r * pin[0] / q[0], 1.5, 60); pan(q[1] - pin[1], q[2] - pin[2]); pin = q; return; }
      if (!d || (!d.moved && Math.hypot(e.clientX - d.sx, e.clientY - d.sy) < 5)) return; d.moved = true; const dx = e.clientX - d.x, dy = e.clientY - d.y; d.x = e.clientX; d.y = e.clientY;
      if (d.it) { const f = floorPt(e, d.it.z / 100); if (f) { const r = M.magnet(App.st, {...d.it, x: Math.round(f[0] - d.off[0]), y: Math.round(f[1] - d.off[1])}); if (M.roomAt(App.st, r.x, r.y)) { d.it.x = r.x; d.it.y = r.y; d.it.r = r.r; { const g = nodes.get(d.it.id); place(g, d.it); hung(g, d.it); } ren.shadowMap.needsUpdate = true; outline(); } } }
      else if (d.pan || top) pan(dx, dy); else { O.az -= dx * .006; O.pol = M.clamp(O.pol - dy * .005, .08, 1.5); need = true; }
    });
    const up = e => { P.delete(e.pointerId); if (!P.size) pin = null; const q = d; d = null; if (!q) return; if (q.moved) { if (q.it) App.commit(); } else if (e.type === 'pointerup' && !q.pan) q.id ? App.select('item', q.id) : App.select(null); };
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up); el.addEventListener('contextmenu', e => e.preventDefault());
    el.addEventListener('wheel', e => { e.preventDefault(); O.r = M.clamp(O.r * Math.exp(M.clamp(e.deltaY, -120, 120) * .0012), 1.5, 60); need = true; }, {passive: false});
    new ResizeObserver(size).observe(box);
  }
  const load = () => ready ??= Kit.load().then(init);
  return {
    async show() { active = true; const l = document.getElementById('load3d'); try { const first = !ren; await load(); if (!active) return; l.hidden = true; size(); dirty = true; if (first) { build(); fit(); } frame(); } catch (e) { console.error(e); l.hidden = false; l.textContent = 'La 3D n’a pas pu démarrer sur cet appareil (WebGL indisponible). Le plan et le budget restent utilisables.'; } },
    hide() { active = false; }, snapshot, refresh() { dirty = need = true; }, outline() { if (active && scene) outline(); }, fit, refit() { refit = true; dirty = need = true; }, zoom(f) { O.r = M.clamp(O.r / f, 1.5, 60); need = true; }, toggleTop() { top = !top; need = true; return top; }
  };
})();
