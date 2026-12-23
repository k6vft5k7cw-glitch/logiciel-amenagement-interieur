/* Vue 3D (three.js, chargé à la première ouverture). Plan (x, y) en cm → scène (x, z) en m. */
const View3D = (() => {
  const box = document.getElementById('view3d'); let ready, ren, scene, cam, world, sun, active = false, dirty = true, need = true, top = false;
  const O = {az: .6, pol: .85, r: 12, t: [3, 0, 3]}, mats = new Map(), tex = new Map(), walls = [], nodes = new Map();
  const COL = {sofa: '#a9847a', corner: '#a9847a', armchair: '#c96f55', chair: '#8a5a3c', bench: '#b98d5f', round: '#c98f7c', bed: '#f1ece6', table: '#b98d5f', roundtable: '#b98d5f', desk: '#c9a57c', cabinet: '#d6bd9b', tall: '#e6ddd0', shelf: '#c9a57c', base: '#6d4257', drawers: '#6d4257', sink: '#6d4257', hob: '#6d4257', island: '#6d4257', wallcab: '#ecdfd9', slab: '#e8e4de', oven: '#6d4257', fridge: '#c8cbce', washer: '#f3f3f2', hood: '#9da1a5', tv: '#1c1c20', toilet: '#fbfbfa', basin: '#8a6a58', bath: '#fbfbfa', shower: '#f2f2f0', radiator: '#f4f4f2', rug: '#d9a08c', lamp: '#f6e3bd', smalllamp: '#f6e3bd', pendant: '#e8b36a', plant: '#5f8a55', mirror: '#c2d6e0', curtain: '#eadfd6', stove: '#2f2f33', box: '#cbb9a6'};
  const mat = (c, o = {}) => { const k = c + JSON.stringify(o); if (!mats.has(k)) mats.set(k, new THREE.MeshStandardMaterial({color: c, roughness: .8, ...o})); return mats.get(k); };
  function floorMat(f) {
    if (!f) return mat('#d8d2cc'); if (tex.has(f.id)) return tex.get(f.id);
    const c = document.createElement('canvas'); c.width = c.height = 512; const g = c.getContext('2d'); g.fillStyle = f.col; g.fillRect(0, 0, 512, 512); let size = 1.2;
    if (f.tex === 'wood') for (let i = 0; i < 8; i++) for (let j = -1; j < 2; j++) { const x = j * 340 + (i * 137) % 340; g.fillStyle = `rgba(${i * 7 % 3 ? '60,30,10' : '255,240,215'},${.05 + ((i * 5 + j * 3 + 9) % 7) / 60})`; g.fillRect(x, i * 64, 340, 64); g.strokeStyle = 'rgba(50,25,10,.28)'; g.strokeRect(x, i * 64, 340, 64); }
    if (f.tex === 'tile') { g.strokeStyle = 'rgba(120,115,110,.55)'; g.lineWidth = 5; for (const i of [0, 256, 512]) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 512); g.moveTo(0, i); g.lineTo(512, i); g.stroke(); } }
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1 / size, 1 / size); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
    const m = new THREE.MeshStandardMaterial({map: t, roughness: .75, side: THREE.DoubleSide}); tex.set(f.id, m); return m;
  }
  const mesh = (geo, m, x, y, z, sh = true) => { const q = new THREE.Mesh(geo, m); q.position.set(x, y, z); q.castShadow = sh; q.receiveShadow = true; return q; };

  /* Meubles : volumes simples aux dimensions exactes. x = largeur, z = profondeur (dos en -z), y = hauteur. */
  function furniture(it) {
    const G = new THREE.Group(), w = it.w / 100, d = it.d / 100, h = it.h / 100, k = it.p.k, c = it.col || COL[k] || COL.box, main = mat(c), dark = mat('#4a3a35'), white = mat('#faf9f7'), metal = mat('#b8bbbf', {metalness: .6, roughness: .35}), glass = mat('#cfe3ee', {transparent: true, opacity: .28, roughness: .1});
    const B = (W, H, D, x, y, z, m = main) => G.add(mesh(new THREE.BoxGeometry(Math.max(W, .004), Math.max(H, .004), Math.max(D, .004)), m, x, y + H / 2, z));
    const Y = (r1, r2, H, x, y, z, m = main, n = 28) => { const q = mesh(new THREE.CylinderGeometry(r1, r2, H, n), m, x, y + H / 2, z); G.add(q); return q; };
    const legs = (H, i = .05, m = dark, t = .04) => { for (const a of [-1, 1]) for (const b of [-1, 1]) B(t, H, t, a * (w / 2 - i), 0, b * (d / 2 - i), m); };
    const doors = (n, y, H, z = d / 2) => { for (let i = 0; i < n; i++) { const a = w / n; B(a - .008, H - .01, .018, -w / 2 + a * (i + .5), y + .005, z); B(.012, .14, .02, -w / 2 + a * (i + (i % 2 ? .12 : .88)), y + H / 2 - .07, z + .016, metal); } };
    const kitchen = () => { B(w, .1, d - .07, 0, 0, -.03, dark); B(w, h - .14, d - .03, 0, .1, -.015); B(w, .04, d, 0, h - .04, 0, mat('#e8e4de')); };
    switch (k) {
      case 'sofa': case 'armchair': { const a = Math.min(.18, w * .15), s = h * .5, n = k === 'armchair' ? 1 : w > 1.9 ? 3 : 2, cw = (w - 2 * a) / n; B(w, s * .72, d, 0, .06, 0); B(w, h - .1, d * .24, 0, .1, -d * .38); for (const x of [-1, 1]) B(a, h * .68, d, x * (w - a) / 2, .06, 0); for (let i = 0; i < n; i++) B(cw - .015, .13, d * .72, -w / 2 + a + cw * (i + .5), s * .72 + .05, d * .13, mat('#' + new THREE.Color(c).offsetHSL(0, 0, .05).getHexString())); break; }
      case 'corner': { const D = Math.min(.95, d * .5), cw = w * .36, l = mat('#' + new THREE.Color(c).offsetHSL(0, 0, .05).getHexString()); B(w, .3, D, 0, .06, -d / 2 + D / 2); B(cw, .3, d - D, w / 2 - cw / 2, .06, D / 2); B(w, h - .1, .2, 0, .1, -d / 2 + .1); B(.2, h - .1, d, w / 2 - .1, .1, 0); B(.16, h * .65, D, -w / 2 + .08, .06, -d / 2 + D / 2); B(w - .4, .12, D - .24, -.02, .36, -d / 2 + D / 2 + .1, l); B(cw - .22, .12, d - D - .02, w / 2 - cw / 2 - .1, .36, D / 2, l); break; }
      case 'chair': legs(.44, .03); B(w, .04, d, 0, .44, 0); B(w, h - .48, .03, 0, .48, -d / 2 + .02); break;
      case 'bench': legs(h - .05); B(w, .05, d, 0, h - .05, 0); break;
      case 'round': Y(w / 2, w / 2, h > .6 ? .06 : h, 0, h > .6 ? h - .06 : 0, 0); if (h > .6) { Y(.03, .03, h - .06, 0, 0, 0, dark); Y(w / 2, w / 2, .02, 0, 0, 0, dark); } break;
      case 'table': legs(h - .04); B(w, .04, d, 0, h - .04, 0); break;
      case 'roundtable': { const q = Y(.5, .5, .04, 0, h - .04, 0, main, 40); q.scale.set(w, 1, d); Y(.04, .04, h - .04, 0, 0, 0, dark); Y(w * .28, w * .28, .02, 0, 0, 0, dark); break; }
      case 'desk': legs(h - .03); B(w, .03, d, 0, h - .03, 0); if (it.p.c === 'Bureau') { B(.55, .32, .02, 0, h + .1, -d * .25, mat('#1c1c20')); B(.2, .1, .1, 0, h, -d * .25, metal); } break;
      case 'bed': { const f = mat(it.col || '#8a6a58'); B(w, .3, d, 0, .05, 0, f); B(w, h, .07, 0, 0, -d / 2 + .035, f); B(w - .06, .2, d - .12, 0, .33, .03, white); B(w - .02, .09, d * .6, 0, .47, d * .19, mat('#d9a08c')); const n = w > 1.2 ? 2 : 1; for (let i = 0; i < n; i++) B((w - .2) / n - .06, .12, .4, (i - (n - 1) / 2) * (w / n), .53, -d / 2 + .34, white); break; }
      case 'cabinet': B(w, h - .06, d - .02, 0, .06, -.01); B(w - .1, .06, d - .1, 0, 0, 0, dark); if (w < 1.1) { const n = Math.max(1, Math.round(h / .27)), H = (h - .08) / n; for (let i = 0; i < n; i++) { B(w - .02, H - .012, .018, 0, .07 + i * H, d / 2 - .009); B(.14, .012, .02, 0, .07 + i * H + H * .55, d / 2 + .01, metal); } } else doors(Math.round(w / .5), .07, h - .08, d / 2 - .009); break;
      case 'tall': B(w, h, d - .02, 0, 0, -.01); doors(Math.max(1, Math.round(w / .5)), .05, h - .06, d / 2 - .009); break;
      case 'shelf': { const n = Math.max(1, Math.round(h / .34)); for (const x of [-1, 1]) B(.02, h, d, x * (w / 2 - .01), 0, 0); B(w, h, .01, 0, 0, -d / 2 + .005); for (let i = 0; i <= n; i++) B(w, .02, d, 0, i * (h - .02) / n, 0); for (let i = 0; i < n; i++) for (let j = 0; j < 6; j++) B(.035, .17 + (j * 7 + i * 3) % 5 * .015, d * .6, -w / 2 + .07 + j * .045 + i % 2 * w * .4, i * (h - .02) / n + .02, 0, mat(['#c96f55', '#6d4257', '#e8dccb', '#55708a', '#d9a441'][(i * 2 + j) % 5])); break; }
      case 'base': kitchen(); doors(w > .65 ? 2 : 1, .11, h - .17, d / 2 - .02); break;
      case 'drawers': kitchen(); for (let i = 0; i < 3; i++) { const H = (h - .17) / 3; B(w - .008, H - .01, .018, 0, .11 + i * H, d / 2 - .02); B(w * .5, .012, .02, 0, .11 + i * H + H * .8, d / 2, metal); } break;
      case 'island': kitchen(); doors(Math.round(w / .5), .11, h - .17, d / 2 - .02); break;
      case 'sink': kitchen(); doors(2, .11, h - .17, d / 2 - .02); B(w * .45, .006, d * .6, -w * .18, h, 0, metal); B(.025, .28, .025, -w * .18, h, -d * .36, metal); B(.025, .025, .18, -w * .18, h + .26, -d * .24, metal); break;
      case 'hob': kitchen(); doors(1, .11, h - .17, d / 2 - .02); B(w * .95, .008, d * .82, 0, h, 0, mat('#17171a', {roughness: .2})); break;
      case 'wallcab': B(w, h, d - .02, 0, 0, -.01); doors(w > .65 ? 2 : 1, 0, h, d / 2 - .009); break;
      case 'oven': B(w, h, d - .02, 0, 0, -.01); if (h > 1.2) { B(w - .01, .58, .02, 0, .8, d / 2 - .01, mat('#1f1f23', {roughness: .25})); B(w * .75, .02, .03, 0, 1.28, d / 2 + .01, metal); B(w - .01, .7, .02, 0, .05, d / 2 - .01); } else B(w - .02, h - .04, .02, 0, .02, d / 2 - .01, mat('#1f1f23')); break;
      case 'fridge': { const m = mat(c, {metalness: .45, roughness: .4}); B(w, h, d - .03, 0, 0, -.015, m); if (w > .8) { for (const x of [-1, 1]) { B(w / 2 - .006, h - .04, .025, x * w / 4, .03, d / 2 - .012, m); B(.02, h * .5, .03, x * .04, h * .3, d / 2 + .015, metal); } } else { B(w - .006, h * .35, .025, 0, .03, d / 2 - .012, m); B(w - .006, h * .6, .025, 0, h * .38, d / 2 - .012, m); B(.02, .4, .03, w * .4, h * .42, d / 2 + .015, metal); } break; }
      case 'washer': { B(w, h, d - .02, 0, 0, -.01); const q = Y(w * .32, w * .32, .03, 0, h * .45 - .015, d / 2, mat('#5b6470', {roughness: .2})); q.rotation.x = Math.PI / 2; B(w - .04, .08, .012, 0, h - .12, d / 2 - .006, mat('#d5d7d9')); break; }
      case 'hood': B(w, .08, d, 0, 0, 0, metal); B(w * .4, h - .08, d * .5, 0, .08, -d * .25, metal); break;
      case 'tv': B(w, h, .04, 0, 0, -d / 2 + .04, mat('#101014', {roughness: .25})); break;
      case 'toilet': if (h > .6) B(w * .95, h * .5, d * .25, 0, h * .5, -d * .37); { const q = Y(w * .47, w * .32, .38, 0, .03, d * .12); q.scale.z = d * .72 / w; const s = Y(w * .48, w * .48, .03, 0, .41, d * .12, white); s.scale.z = d * .74 / w; } break;
      case 'basin': B(w, h - .3, d - .02, 0, .25, -.01); B(w, .06, d, 0, h - .06, 0, white); { const n = w > 1 ? 2 : 1; for (let i = 0; i < n; i++) { const x = n > 1 ? (i - .5) * w * .5 : 0, q = Y(Math.min(w / n * .36, .24), .15, .02, x, h - .012, .02, mat('#dfe5e8')); q.scale.z = d * .3 / Math.min(w / n * .36, .24); B(.025, .16, .025, x, h, -d * .36, metal); B(.02, .02, .11, x, h + .14, -d * .26, metal); } } break;
      case 'bath': B(w, h - .02, d, 0, 0, 0); { const q = Y(.5, .45, .02, 0, h - .015, 0, mat('#cfe3ee', {roughness: .15})); q.scale.set(w - .14, 1, d - .14); } break;
      case 'shower': B(w, .05, d, 0, 0, 0, white); B(w, h - .05, .012, 0, .05, d / 2 - .01, glass); B(.03, h * .55, .03, 0, h * .45, -d / 2 + .03, metal); Y(.11, .11, .015, 0, h - .03, -d * .2, metal); B(.02, .02, d * .3, 0, h - .01, -d * .35, metal); break;
      case 'radiator': { const n = Math.max(3, Math.round((h > w ? h : w) / .08)); for (let i = 0; i < n; i++) h > w ? B(w, .035, d * .5, 0, i * h / n, 0) : B(w / n * .8, h, d * .8, -w / 2 + w / n * (i + .5), 0, 0); if (h > w) for (const x of [-1, 1]) B(.03, h, d * .5, x * (w / 2 - .015), 0, 0); break; }
      case 'rug': B(w, .012, d, 0, .002, 0); B(w - .24, .014, d - .24, 0, .002, 0, mat('#' + new THREE.Color(c).offsetHSL(0, 0, .09).getHexString())); break;
      case 'lamp': Y(.13, .13, .02, 0, 0, 0, dark); Y(.012, .012, h - .2, 0, 0, 0, dark); Y(w * .33, w * .48, .28, 0, h - .28, 0, mat(c, {emissive: c, emissiveIntensity: .35})); break;
      case 'smalllamp': Y(.05, .07, h * .5, 0, 0, 0, dark); Y(w * .33, w * .5, h * .5, 0, h * .5, 0, mat(c, {emissive: c, emissiveIntensity: .35})); break;
      case 'pendant': Y(w * .16, w / 2, h * .6, 0, 0, 0, mat(c, {side: THREE.DoubleSide})); Y(.006, .006, Math.max(.05, 2.5 - it.z / 100 - h * .6), 0, h * .6, 0, dark); break;
      case 'plant': Y(w * .27, w * .2, h * .24, 0, 0, 0, mat('#b5603f')); Y(.02, .025, h * .35, 0, h * .2, 0, mat('#6b4a32')); for (let i = 0; i < 9; i++) { const q = mesh(new THREE.SphereGeometry(1, 10, 8), main, Math.cos(i * 2.4) * w * .24, h * (.45 + i * .055), Math.sin(i * 2.4) * d * .24); q.scale.set(w * .24, h * .11, w * .2); q.rotation.z = Math.cos(i * 2.4) * .6; G.add(q); } break;
      case 'mirror': B(w, h, d, 0, 0, 0, dark); B(w - .05, h - .05, .006, 0, .025, d / 2, mat(c, {metalness: .3, roughness: .15})); break;
      case 'curtain': for (const s of [-1, 1]) for (let i = 0; i < 6; i++) Y(.03, .035, h, s * (w / 2 - .03 - i * w * .04), 0, i % 2 * .02, main, 8); { const q = Y(.012, .012, w + .1, 0, h - (w + .1) / 2, 0, dark, 8); q.rotation.z = Math.PI / 2; } break;
      case 'stove': B(w, h, d, 0, 0, 0); B(w * .7, h * .4, .01, 0, h * .4, d / 2, mat('#ff9a4a', {emissive: '#ff6a1a', emissiveIntensity: .7})); Y(.075, .075, Math.max(.1, 2.5 - h), 0, h, -d * .1, main); break;
      default: B(w, h, d, 0, 0, 0);
    }
    G.traverse(o => { o.userData.id = it.id; }); place(G, it); return G;
  }
  const place = (G, it) => { G.position.set(it.x / 100, it.z / 100, it.y / 100); G.rotation.y = -M.rad(it.r); };

  function wallGroup(st, room, e) {
    const G = new THREE.Group(), n = room.pts.length, H = room.h / 100, th = M.T / 200, f = M.finish(room.wall), m = mat(f ? f.col : '#efeae6', {roughness: .95}), a = -Math.atan2(e.u[1], e.u[0]);
    const convex = i => { const p = M.edge(room, (i + n - 1) % n), q = M.edge(room, i); return p.u[0] * q.u[1] - p.u[1] * q.u[0] > 0; };
    const x0 = convex(e.i) ? -th : 0, x1 = e.len / 100 + (convex((e.i + 1) % n) ? th : 0);
    const P = (t0, t1, y0, y1, M2 = m, d = th, z = -th / 2) => { if (t1 - t0 > .002 && y1 - y0 > .002) G.add(mesh(new THREE.BoxGeometry(t1 - t0, y1 - y0, d), M2, (t0 + t1) / 2, (y0 + y1) / 2, z)); };
    let c = x0; const skirt = room.skirt ? mat('#ffffff') : null, fr = mat('#fbfaf8');
    for (const {o, t, own} of M.edgeOpenings(st, room, e.i)) {
      const s = Math.max(c, t / 100), q = Math.min(x1, (t + o.p.w) / 100), z0 = o.p.z / 100, z1 = Math.min(H, (o.p.z + o.p.h) / 100); if (q <= s) continue;
      P(c, s, 0, H); if (skirt) P(c, s, 0, .07, skirt, .012, .006); P(s, q, 0, z0); if (skirt && z0) P(s, q, 0, .07, skirt, .012, .006); P(s, q, z1, H); c = q;
      if (!own) continue; const T2 = th * 1.1, zz = -th / 2, F = (a0, b0, y0, y1) => P(a0, b0, y0, y1, fr, T2, zz);
      if (o.p.k !== 'gap') { F(s, s + .05, z0, z1); F(q - .05, q, z0, z1); F(s, q, z1 - .05, z1); }
      if (['window', 'bay'].includes(o.p.k)) { F(s, q, z0, z0 + .05); F((s + q) / 2 - .03, (s + q) / 2 + .03, z0, z1); P(s, q, z0, z1, mat('#cfe3ee', {transparent: true, opacity: .3, roughness: .1}), .01, zz); }
      else if (o.p.k === 'door' || o.p.k === 'slide') {
        const L = new THREE.Group(), w = q - s - .08, sl = o.p.k === 'slide'; L.add(mesh(new THREE.BoxGeometry(w, z1 - .06, .035), mat(o.p.id === 'entree' ? '#6d4257' : '#f1ebe4'), (o.flip && !sl ? -1 : 1) * w / 2, (z1 - .06) / 2, 0), mesh(new THREE.BoxGeometry(.12, .02, .1), mat('#b8bbbf'), (o.flip && !sl ? -1 : 1) * (w - .1), 1.02, 0));
        L.position.set(sl ? s - w * .8 : o.flip ? q - .04 : s + .04, 0, sl ? .03 : zz); if (!sl) L.rotation.y = (o.flip ? 1 : -1) * (o.out ? -1 : 1) * .6; G.add(L);
      }
    }
    P(c, x1, 0, H); if (skirt) P(c, x1, 0, .07, skirt, .012, .006);
    G.position.set(e.a[0] / 100, 0, e.a[1] / 100); G.rotation.y = a; walls.push({G, p: [e.a[0] / 100, e.a[1] / 100], n: e.n}); return G;
  }
  function build() {
    if (world) { scene.remove(world); world.traverse(o => o.geometry?.dispose()); }
    world = new THREE.Group(); walls.length = 0; nodes.clear(); const st = App.st;
    for (const r of st.rooms) {
      const f = mesh(new THREE.ShapeGeometry(new THREE.Shape(r.pts.map(p => new THREE.Vector2(p[0] / 100, p[1] / 100)))), floorMat(M.finish(r.floor)), 0, 0, 0, false); f.rotation.x = Math.PI / 2; world.add(f);
      M.edges(r).forEach(e => world.add(wallGroup(st, r, e)));
    }
    for (const it of st.items) { const g = furniture(it); nodes.set(it.id, g); world.add(g); }
    scene.add(world); dirty = false; outline();
  }
  let hl; function outline() { if (hl) { scene.remove(hl); hl.geometry.dispose(); hl = null; } const g = nodes.get(App.sel?.id); if (g) { hl = new THREE.BoxHelper(g, '#e8472b'); scene.add(hl); } need = true; }
  function frame() {
    if (!active) return; requestAnimationFrame(frame); if (dirty) build(); if (!need) return; need = false;
    const pol = top ? .02 : O.pol, s = Math.sin(pol); cam.position.set(O.t[0] + O.r * s * Math.sin(O.az), O.t[1] + O.r * Math.cos(pol), O.t[2] + O.r * s * Math.cos(O.az)); cam.lookAt(...O.t);
    for (const w of walls) w.G.visible = top || (cam.position.x - w.p[0]) * w.n[0] + (cam.position.z - w.p[1]) * w.n[1] > 0;
    ren.render(scene, cam);
  }
  function fit() { if (!cam) return; const p = App.st.rooms.flatMap(r => r.pts); if (p.length) { const x = p.map(q => q[0] / 100), y = p.map(q => q[1] / 100), a = Math.max(...x), b = Math.min(...x), c = Math.max(...y), d = Math.min(...y); O.t = [(a + b) / 2, .4, (c + d) / 2]; O.r = Math.max(4, Math.hypot(a - b, c - d) * (cam.aspect < 1 ? 1.25 / cam.aspect : 1.42)); } need = true; }
  function size() { const b = box.getBoundingClientRect(); if (!ren || !b.width) return; ren.setSize(b.width, b.height); cam.aspect = b.width / b.height; cam.updateProjectionMatrix(); need = true; }
  function init() {
    ren = new THREE.WebGLRenderer({antialias: true, alpha: true}); ren.setPixelRatio(Math.min(devicePixelRatio, 2)); ren.shadowMap.enabled = true; ren.shadowMap.type = THREE.PCFSoftShadowMap; box.append(ren.domElement);
    scene = new THREE.Scene(); cam = new THREE.PerspectiveCamera(42, 1, .1, 200); scene.add(new THREE.HemisphereLight('#ffffff', '#d8c4bb', 1.9)); sun = new THREE.DirectionalLight('#fff1dc', 2); sun.position.set(-8, 18, 7); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, {left: -16, right: 16, top: 16, bottom: -16, far: 50}); sun.shadow.bias = -.0006; sun.shadow.normalBias = .02; scene.add(sun);
    const el = ren.domElement, P = new Map(), ray = new THREE.Raycaster(), ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0); let d = null, pin = null;
    const cast = e => { const b = el.getBoundingClientRect(); ray.setFromCamera(new THREE.Vector2((e.clientX - b.left) / b.width * 2 - 1, 1 - (e.clientY - b.top) / b.height * 2), cam); };
    const hit = e => { cast(e); return ray.intersectObjects([...nodes.values()], true)[0]?.object.userData.id; };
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
      if (d.it) { const f = floorPt(e, d.it.z / 100); if (f) { const r = M.magnet(App.st, {...d.it, x: Math.round(f[0] - d.off[0]), y: Math.round(f[1] - d.off[1])}); if (M.roomAt(App.st, r.x, r.y)) { d.it.x = r.x; d.it.y = r.y; d.it.r = r.r; place(nodes.get(d.it.id), d.it); outline(); } } }
      else if (d.pan || top) pan(dx, dy); else { O.az -= dx * .006; O.pol = M.clamp(O.pol - dy * .005, .08, 1.5); need = true; }
    });
    const up = e => { P.delete(e.pointerId); if (!P.size) pin = null; const q = d; d = null; if (!q) return; if (q.moved) { if (q.it) App.commit(); } else if (e.type === 'pointerup' && !q.pan) q.id ? App.select('item', q.id) : App.select(null); };
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up); el.addEventListener('contextmenu', e => e.preventDefault());
    el.addEventListener('wheel', e => { e.preventDefault(); O.r = M.clamp(O.r * Math.exp(M.clamp(e.deltaY, -120, 120) * .0012), 1.5, 60); need = true; }, {passive: false});
    new ResizeObserver(size).observe(box);
  }
  const load = () => ready ??= new Promise((ok, ko) => { const s = document.createElement('script'); s.src = 'vendor/three.min.js'; s.onload = ok; s.onerror = ko; document.head.append(s); }).then(init);
  return {
    async show() { active = true; const l = document.getElementById('load3d'); try { const first = !ren; await load(); if (!active) return; l.hidden = true; size(); dirty = true; if (first) fit(); frame(); } catch (e) { console.error(e); l.textContent = 'La 3D n’a pas pu démarrer sur cet appareil (WebGL indisponible). Le plan et le budget restent utilisables.'; } },
    hide() { active = false; }, refresh() { dirty = need = true; }, outline() { if (active && scene) outline(); }, fit, zoom(f) { O.r = M.clamp(O.r / f, 1.5, 60); need = true; }, toggleTop() { top = !top; need = true; return top; }
  };
})();
