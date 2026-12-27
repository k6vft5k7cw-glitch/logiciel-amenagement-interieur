/* Plan importé : photo, image ou PDF, recadré et redressé, mis à l'échelle, puis posé sous le plan pour y retrouver ou y tracer les pièces.
   Le projet ne garde que la position (st.bg) ; l'image elle-même est dans la base du navigateur (App.images). */
const Scan = (() => {
  const {$, esc, nb} = UI, coarse = matchMedia('(pointer:coarse)'), small = matchMedia('(max-width:900px),(max-height:500px)'), num = v => parseFloat(String(v).replace(/\s/g, '').replace(',', '.'));
  const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d', {willReadFrequently: true}); x.fillStyle = '#fff'; x.fillRect(0, 0, w, h); return [c, x]; };
  const picture = src => new Promise((ok, ko) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ko(Error('image illisible')); i.src = src; });
  const dataURL = f => new Promise((ok, ko) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => ko(r.error); r.readAsDataURL(f); });
  const pause = () => new Promise(ok => setTimeout(ok, 30));
  const KIND = /\.(jpe?g|png|webp|gif|bmp|heic|heif|avif|pdf)$/i, isPlan = f => /^image\/(?!svg)|^application\/pdf/.test(f.type) || KIND.test(f.name);
  let job = 0;                                                    // un seul import à la fois : le dernier demandé l'emporte

  /* ---------- lecture du fichier ---------- */
  let pdf; const script = src => new Promise((ok, ko) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => { s.remove(); ko(Error('lecteur')); }; document.head.append(s); });
  const loadPdf = () => pdf ??= (async () => { if (!window.pdfjsLib) await script('vendor/pdf.min.js'); if (!window.pdfjsWorker) await script('vendor/pdf.worker.min.js'); return window.pdfjsLib; })().catch(e => { pdf = null; throw e; });
  /* Lecture des lettres et des chiffres, sur l'appareil : chargée au premier plan importé */
  let eye; const loadEye = () => eye ??= (async () => {
    if (!window.OCR_FRA) await script('vendor/ocr-fra.js'); if (!window.TesseractCore) await script('vendor/ocr.js'); const T = await window.TesseractCore({print() {}, printErr() {}}); T.FS.writeFile('/fra.traineddata', Uint8Array.from(atob(window.OCR_FRA), c => c.charCodeAt(0))); window.OCR_FRA = 1;
    const a = new T.TessBaseAPI(); if (a.Init('/', 'fra', 1)) throw Error('lecteur'); a.SetPageSegMode(7); a.SetVariable('user_defined_dpi', '150');
    return c => { const H = new TextEncoder().encode(`P5\n${c.w} ${c.h}\n255\n`), f = new Uint8Array(H.length + c.g.length); f.set(H); f.set(c.g, H.length); T.FS.writeFile('/input', f); if (a.SetImageFile(1, 0)) return ['', 0]; a.Recognize(null); return [a.GetUTF8Text().trim(), a.MeanTextConf()]; };
  })().catch(e => { eye = null; throw e; });
  const grey = (c, w = c.width, h = c.height) => { const d = c.getContext('2d').getImageData(0, 0, w, h).data, g = new Uint8Array(w * h); for (let k = 0; k < g.length; k++) g[k] = d[k * 4] * .3 + d[k * 4 + 1] * .59 + d[k * 4 + 2] * .11; return g; };
  /* Plan → {texts, fit} : textes lus et échelle déduite, en points de l'image */
  async function decode(c, tell = () => {}, alive = () => true) {
    const W = c.width, H = c.height, g = grey(c.bare || c); let texts = c.texts;
    if (!texts) { const ocr = await loadEye(), it = COTES.texts(grey(c), W, H, ocr); let r, t = Date.now(); await pause(); while (!(r = it.next()).done) if (Date.now() - t > 120) { tell(r.value); await pause(); if (!alive()) return null; t = Date.now(); } texts = r.value; }
    const ink = TRACE.ink(g, W, H); let fit = COTES.scale(ink, W, H, texts);
    /* pas de lignes de cotes : l'échelle vient des surfaces écrites, en relisant les pièces jusqu'à ce qu'elle se stabilise, puis des dimensions hors tout */
    if (!fit && texts.filter(z => z.p?.area || z.p?.pair).length > 1) { tell(null); await pause(); const k = Math.min(1, 1250 / Math.max(W, H)), [d, x] = canvas(Math.round(W * k), Math.round(H * k)); x.imageSmoothingQuality = 'high'; x.drawImage(c, 0, 0, d.width, d.height); const g1 = grey(d), big = Math.max(d.width, d.height); let box;
      for (const m of [1200, 2200]) { let cm = m / big, f = null; for (let n = 0; n < 4; n++) { const R = TRACE.read(g1, d.width, d.height, cm), P = TRACE.rooms(R).map(P => P.map(p => p.map(v => v / cm / k))); f = COTES.scale(ink, W, H, texts, P.map(P => ({px2: M.area(P) * 1e4, has: (x, y) => M.inside([x, y], P)}))); await pause(); if (!alive()) return null; if (!f) break; const was = cm; cm = f.kx / k; if (Math.abs(cm / was - 1) < .02) { const r = TRACE.regions(R.L[0].m, R.w, R.h).L.filter(Boolean).sort((a, b) => b.n - a.n)[0]; f.box = {x: (r.x - R.pad) / k, y: (r.y - R.pad) / k, X: (r.X + 1 - R.pad) / k, Y: (r.Y + 1 - R.pad) / k}; break; } } if (f && !(fit?.n >= f.n)) fit = f; if (fit?.n > 2) break; }
      if (fit?.box) fit = COTES.overall(fit, texts, fit.box); }
    return {texts, fit, off: COTES.wipe(ink, W, H, texts, fit?.dims)};
  }
  /* zone : [x, y, largeur, hauteur] en parts de la page, dessinée à pleine finesse */
  /* Un PDF de logiciel de dessin donne aussi, en plus de l'image : c.bare, le trait seul, sans les meubles ni les photos ; c.texts, ses textes exacts */
  async function page(doc, n, [zx, zy, zw, zh] = [0, 0, 1, 1]) {
    const p = await doc.getPage(n), v = p.getViewport({scale: 1}), k = 2400 / Math.max(v.width * zw, v.height * zh), V = p.getViewport({scale: k, offsetX: -zx * v.width * k, offsetY: -zy * v.height * k}), [c, x] = canvas(Math.round(v.width * zw * k), Math.round(v.height * zh * k)); await p.render({canvasContext: x, viewport: V}).promise;
    try {
      const O = window.pdfjsLib.OPS, pics = new Set(); let lines = 0; for (const s of p._intentStates.values()) s.operatorList?.fnArray.forEach((f, i) => { if ([O.paintImageXObject, O.paintImageXObjectRepeat, O.paintImageMaskXObject, O.paintImageMaskXObjectRepeat].includes(f)) { const a = s.operatorList.argsArray[i][0]; pics.add(a?.data || a); } else if (f === O.constructPath) lines++; });
      if (lines > 15) {
        const T = COTES.typed((await p.getTextContent()).items, V.transform).filter(z => z.x > -z.w && z.y > -z.h && z.x < c.width && z.y < c.height); if (T.filter(z => z.p || z.name).length > 2) c.texts = T;
        const [d, y] = canvas(c.width, c.height), get = p.objs.get; if (c.texts) y.fillText = y.strokeText = () => {}; const pen = y.stroke; y.stroke = function (...a) { if (!this.getLineDash().length) pen.apply(this, a); };      // les pointillés ne sont jamais des murs
         p.objs.get = function (id, f) { return !f && pics.has(id) ? null : get.call(this, id, f); }; try { await p.render({canvasContext: y, viewport: V}).promise; c.bare = d; } finally { p.objs.get = get; }
      }
    } catch {} return c;
  }
  async function shot(f) {                                        // image, ramenée à 2 400 points au plus
    const i = await picture(await dataURL(f)), k = Math.min(1, 2400 / Math.max(i.naturalWidth, i.naturalHeight)), [c, x] = canvas(Math.max(1, Math.round(i.naturalWidth * k)), Math.max(1, Math.round(i.naturalHeight * k))); x.drawImage(i, 0, 0, c.width, c.height); return c;
  }
  async function take(f) {
    const id = ++job, isPdf = f.type === 'application/pdf' || /\.pdf$/i.test(f.name); if (f.size > 8e7) return App.toast('Ce fichier dépasse 80 Mo : enregistrez-le en plus petit et réessayez.');
    UI.open('<h2>Ouverture du plan…</h2><p class="mute">Quelques secondes.</p>'); await pause();
    try {
      if (!isPdf) { const c = await shot(f); if (id === job) crop({c, photo: true, q: sheet(c)}); return; }
      let lib; try { lib = await loadPdf(); } catch { throw Error('Le lecteur de PDF n’a pas pu se charger. Faites une capture d’écran du plan et importez l’image.'); }
      let doc; try { doc = await lib.getDocument({data: new Uint8Array(await f.arrayBuffer()), isEvalSupported: false, disableFontFace: false}).promise; } catch (e) { throw Error(e?.name === 'PasswordException' ? 'Ce PDF est protégé par un mot de passe.' : 'Ce PDF est illisible.'); }
      const c = await page(doc, 1); if (id === job) crop({c, doc, n: 1, q: frame(c)});
    } catch (e) { if (id !== job) return; UI.close(); App.toast(/^(Le lecteur|Ce PDF)/.test(e?.message) ? e.message : /heic|heif/i.test(f.name + f.type) ? 'Ce navigateur ne lit pas les photos HEIC : convertissez-la en JPEG, ou faites une capture d’écran.' : 'Cette image n’a pas pu être lue.'); }
  }

  /* ---------- image à points déplaçables, avec loupe ---------- */
  function board(el, c, pts, draw, moved, tall = 52) {
    const W = c.width, H = c.height, src = c.toDataURL('image/jpeg', .85), box = document.createElement('div'); box.className = 'board';
    box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" style="aspect-ratio:${W}/${H};width:min(100%,calc(${tall}dvh * ${W / H}))"><image href="${src}" width="${W}" height="${H}"/><g></g></svg><div class="loupe" hidden><svg><image href="${src}" width="${W}" height="${H}"/><g></g></svg></div>`;
    el.replaceChildren(box); const [svg, lens] = box.querySelectorAll('svg'), over = svg.querySelector('g'), lover = lens.querySelector('g'), L = box.querySelector('.loupe'); let on = null, off = [0, 0];
    const px = () => W / (svg.getBoundingClientRect().width || 1), at = e => { const b = svg.getBoundingClientRect(); return [(e.clientX - b.left) * W / b.width, (e.clientY - b.top) * H / b.height]; };
    const paint = () => {
      const u = px(); over.innerHTML = draw(u) + pts.map((p, i) => `<g data-p="${i}" tabindex="0" role="slider" aria-label="Point ${i + 1}" aria-valuetext="${Math.round(p[0])}, ${Math.round(p[1])}"><circle cx="${p[0]}" cy="${p[1]}" r="${24 * u}" class="hit"/><circle cx="${p[0]}" cy="${p[1]}" r="${10 * u}" class="pt"/><circle cx="${p[0]}" cy="${p[1]}" r="${1.6 * u}" class="dot1"/></g>`).join('');
      L.hidden = on == null; if (on == null) return; const p = pts[on], z = 34 * u, b = svg.getBoundingClientRect(); L.classList.toggle('r', p[0] / W < .5 && p[1] < 150 * u && b.width > 260); lens.setAttribute('viewBox', `${p[0] - z} ${p[1] - z} ${2 * z} ${2 * z}`); lover.innerHTML = draw(u / 2.4) + `<path d="M${p[0] - z} ${p[1]}H${p[0] - 4 * u}M${p[0] + 4 * u} ${p[1]}H${p[0] + z}M${p[0]} ${p[1] - z}V${p[1] - 4 * u}M${p[0]} ${p[1] + 4 * u}V${p[1] + z}" class="aim" stroke-width="${.8 * u}"/>`;
    };
    const put = (i, p) => { pts[i] = [M.clamp(p[0], 0, W), M.clamp(p[1], 0, H)]; paint(); moved(); };
    svg.addEventListener('pointerdown', e => { const p = at(e), u = px(); let b = 44 * u; on = null; pts.forEach((q, i) => { const d = Math.hypot(q[0] - p[0], q[1] - p[1]); if (d < b) { b = d; on = i; } }); if (on == null) return; e.preventDefault(); off = [pts[on][0] - p[0], pts[on][1] - p[1]]; svg.setPointerCapture(e.pointerId); paint(); });
    svg.addEventListener('pointermove', e => { if (on == null || !e.buttons && e.pointerType === 'mouse') return; const p = at(e); put(on, [p[0] + off[0], p[1] + off[1]]); });
    for (const t of ['pointerup', 'pointercancel']) svg.addEventListener(t, () => { if (on != null) { on = null; paint(); } });
    svg.addEventListener('keydown', e => { const i = e.target.closest?.('[data-p]')?.dataset.p, d = {ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1]}[e.key]; if (i == null || !d) return; e.preventDefault(); const k = e.shiftKey ? 20 : 2; put(+i, [pts[i][0] + d[0] * k, pts[i][1] + d[1] * k]); svg.querySelector(`[data-p="${i}"]`)?.focus(); });
    paint(); requestAnimationFrame(paint); return paint;
  }
  const steps = n => `<p class="stp" aria-label="Étape ${n} sur 2"><i class="on"></i><i${n > 1 ? ' class="on"' : ''}></i></p>`;

  /* Feuille claire sur fond sombre (capture d'écran, photo sur une table) : ses 4 coins, ou null */
  function sheet(c) {
    const k = 240 / Math.max(c.width, c.height), [d, x] = canvas(Math.max(8, Math.round(c.width * k)), Math.max(8, Math.round(c.height * k))), w = d.width, h = d.height; x.imageSmoothingQuality = 'high'; x.drawImage(c, 0, 0, w, h); const g = grey(d), s = [...g].sort((a, b) => a - b), top = s[s.length * .97 | 0], m = g.map(v => v > top * .72 ? 1 : 0), {id, L} = TRACE.regions(m, w, h), i = L.reduce((b, r, i) => r && r.n > (L[b]?.n || 0) ? i : b, 0), r = L[i]; if (!r || top < 90) return null;
    const P = [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([a, b]) => { let e = 1e9, p; for (let y = r.y; y <= r.Y; y++) for (let x = r.x; x <= r.X; x++) if (id[y * w + x] === i && x * a + y * b < e) { e = x * a + y * b; p = [x + (a < 0 ? 1 : 0), y + (b < 0 ? 1 : 0)]; } return p; }), S = M.area(P) * 1e4; if (S < w * h * .08 || S > w * h * .93 || r.n < S * .55) return null;
    const mid = [0, 1].map(i => P.reduce((s, p) => s + p[i], 0) / 4); let out = 0, dark = 0; P.forEach((p, i) => { const q = P[(i + 1) % 4]; for (let t = .1; t < .95; t += .05) { const X = p[0] + (q[0] - p[0]) * t, Y = p[1] + (q[1] - p[1]) * t, l = Math.hypot(X - mid[0], Y - mid[1]), u = Math.round(X + (X - mid[0]) / l * 5), v = Math.round(Y + (Y - mid[1]) / l * 5); if (u < 0 || v < 0 || u >= w || v >= h) continue; out++; if (!m[v * w + u]) dark++; } }); if (!out || dark < out * .85) return null;
    const Q = P.map(p => [p[0] / k, p[1] / k].map((v, i) => M.clamp(v, 0, i ? c.height : c.width))), flat = Q.every((p, i) => Math.abs(p[0] - Q[[3, 2, 1, 0][i]][0]) < 3 / k && Math.abs(p[1] - Q[[1, 0, 3, 2][i]][1]) < 3 / k), e = 1.2 / k; if (flat) { const [a, b, C, D] = [Math.min(Q[0][0], Q[3][0]), Math.min(Q[0][1], Q[1][1]), Math.max(Q[1][0], Q[2][0]), Math.max(Q[2][1], Q[3][1])].map((v, i) => i < 2 ? (v > e ? v + e : 0) : (v < (i > 2 ? c.height : c.width) - e ? v - e : i > 2 ? c.height : c.width)); return [[a, b], [C, b], [C, D], [a, D]]; } return TRACE.quadOk(Q, c.width, c.height) ? Q : null;
  }
  /* Page de PDF : ce qui est dessiné, avec une marge */
  function frame(c) {
    const k = Math.min(1, 700 / Math.max(c.width, c.height)), [d, x] = canvas(Math.max(8, Math.round(c.width * k)), Math.max(8, Math.round(c.height * k))), w = d.width, h = d.height; x.drawImage(c, 0, 0, w, h); const g = grey(d); let a = w, b = h, A = 0, B = 0; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (g[y * w + x] < 225) { if (x < a) a = x; if (x > A) A = x; if (y < b) b = y; if (y > B) B = y; }
    const m = Math.max(w, h) * .015; a = Math.max(0, a - m) / k; b = Math.max(0, b - m) / k; A = Math.min(c.width, (A + 1 + m) / k); B = Math.min(c.height, (B + 1 + m) / k); return A - a < c.width * .15 || B - b < c.height * .1 || (A - a) * (B - b) > c.width * c.height * .9 ? null : [[a, b], [A, b], [A, B], [a, B]].map(p => p.map(Math.round));
  }
  /* ---------- étape 1 : cadrer et redresser ---------- */
  function crop(o) {
    const {c} = o, W = c.width, H = c.height; o.q ??= [[0, 0], [W, 0], [W, H], [0, H]]; const Q = o.q, full = () => Q.every((p, i) => p[0] === [0, W, W, 0][i] && p[1] === [0, 0, H, H][i]);
    UI.open(`${steps(1)}<h2>Cadrez le plan</h2><p class="mute">${o.doc ? 'Faites glisser les 4 coins autour du plan, cotes comprises.' : 'Placez les 4 coins sur ceux de la feuille, ou autour du dessin en gardant les cotes dans le cadre. L’image est redressée.'}</p><div id="bd"></div><p class="err" role="alert"></p>
      <div class="acts wrap">${o.doc?.numPages > 1 ? `<label class="pg">Page<select id="pg">${Array.from({length: Math.min(o.doc.numPages, 300)}, (_, i) => `<option${i + 1 === o.n ? ' selected' : ''}>${i + 1}</option>`).join('')}</select></label>` : ''}<button class="btn" id="tr">Tourner</button><span class="sp"></span><button class="btn" id="dno">Annuler</button><button class="btn pri" id="dok">Continuer</button></div>`);
    const err = $('dlg').querySelector('.err'), ok = () => full() || TRACE.quadOk(Q, W, H);
    board($('bd'), c, Q, u => `<path d="M0 0H${W}V${H}H0ZM${Q.map(p => p.join(' ')).join('L')}Z" class="veil"/><path d="M${Q.map(p => p.join(' ')).join('L')}Z" class="quad" stroke-width="${2 * u}"/>`, () => { err.textContent = ok() ? '' : 'Les coins se croisent ou sont trop proches.'; });
    if ($('pg')) $('pg').onchange = async e => { const id = ++job, n = +e.target.value; try { const d = await page(o.doc, n); if (id === job) crop({...o, c: d, n, q: frame(d), turned: false}); } catch { err.textContent = 'Cette page n’a pas pu être affichée.'; } };
    $('tr').onclick = () => { const [d, x] = canvas(H, W); x.translate(H, 0); x.rotate(Math.PI / 2); x.drawImage(c, 0, 0); if (c.bare) { const [e, y] = canvas(H, W); y.translate(H, 0); y.rotate(Math.PI / 2); y.drawImage(c.bare, 0, 0); d.bare = e; } if (c.texts) d.texts = c.texts.map(z => ({...z, x: H - z.y - z.h, y: z.x, w: z.h, h: z.w, v: 1 - z.v})); crop({...o, c: d, turned: true, q: full() ? null : [3, 0, 1, 2].map(i => [H - Q[i][1], Q[i][0]])}); };
    $('dno').onclick = stop; $('dok').onclick = async () => {
      if (!ok()) return; let d = c; if (!full()) {
        $('dok').disabled = true; $('dok').textContent = 'Redressement…'; await pause(); const box = !o.photo && Q.every((p, i) => Math.abs(p[0] - Q[[3, 2, 1, 0][i]][0]) < 4 && Math.abs(p[1] - Q[[1, 0, 3, 2][i]][1]) < 4), [w, h] = box ? [Math.round(Q[1][0] - Q[0][0]), Math.round(Q[3][1] - Q[0][1])] : TRACE.warpSize(Q, W, H);
        if (box && o.doc && !o.turned) { try { d = await page(o.doc, o.n, [Q[0][0] / W, Q[0][1] / H, w / W, h / H]); } catch {} }
        else {
        const flat = c => { const out = TRACE.warp(c.getContext('2d').getImageData(0, 0, W, H).data, W, H, Q, w, h), [d, x] = canvas(w, h); x.putImageData(new ImageData(out, w, h), 0, 0); return d; }; d = flat(c); if (c.bare) d.bare = flat(c.bare);
        if (c.texts && box) { const X = w / (Q[1][0] - Q[0][0]), Y = h / (Q[3][1] - Q[0][1]); d.texts = c.texts.map(z => ({...z, x: (z.x - Q[0][0]) * X, y: (z.y - Q[0][1]) * Y, w: z.w * X, h: z.h * Y, t: z.t * Y})).filter(z => z.x > -z.w && z.y > -z.h && z.x < w && z.y < h); } }
      }
      measure({c: d, back: () => crop(o)});
    };
  }

  /* ---------- étape 2 : cotes lues sur le plan ---------- */
  async function measure(o) {
    const id = ++job, {c} = o, W = c.width, H = c.height; UI.open(`${steps(2)}<h2>Lecture des cotes…</h2><p class="mute" id="rd">Quelques secondes la première fois.</p><div class="acts"><button class="btn" id="dno">Donner l’échelle moi-même</button></div>`); $('dno').onclick = () => { job++; scale(o); }; await pause();
    let r; try { r = await decode(c, v => { if ($('rd')) $('rd').textContent = v ? `${v.done} textes lus sur ${v.of}` : 'Calcul de l’échelle à partir des surfaces…'; }, () => id === job); } catch { if (id === job) scale({...o, note: 'La lecture automatique des cotes n’a pas pu démarrer sur cet appareil.'}); return; } if (id !== job) return;
    const f = r?.fit, k = f && [f.kx, f.ky]; if (!f || Math.max(W * f.kx, H * f.ky) > 30000 || Math.min(W * f.kx, H * f.ky) < 50) return scale({...o, note: r?.texts.some(z => z.p?.len) ? 'Les cotes lues ne concordent pas assez pour en déduire l’échelle.' : 'Aucune cote lisible trouvée sur ce plan.'});
    const has = App.st.rooms.length + App.st.items.length > 0, sure = f.by === 'surfaces' ? f.n > 2 : f.n > 3 || f.n >= f.total * .7, u = Math.max(W, H) / 640, vals = [...new Set(f.used.map(c => nb(c.cm / 100, 2)))];
    UI.open(`${steps(2)}<h2>${f.by === 'surfaces' ? 'Surfaces lues' : 'Cotes lues'}</h2><p>${f.by === 'surfaces' ? `Échelle déduite de ${f.n} surfaces écrites sur le plan${f.used.length ? `, vérifiée avec ${f.used.length > 1 ? 'les cotes' : 'la cote'} ${vals.join(' et ')} m` : ''}.` : `<b>${f.n} cotes concordent</b> sur ${f.total} lues : ${vals.join(', ')} m.`}</p>${sure ? '' : '<p class="note">Peu de cotes concordent : comparez bien les traits verts avec le plan.</p>'}
      <div class="board"><svg viewBox="0 0 ${W} ${H}" style="aspect-ratio:${W}/${H};width:min(100%,calc(${small.matches ? 36 : 46}dvh * ${W / H}))"><image href="${c.toDataURL('image/jpeg', .85)}" width="${W}" height="${H}"/>${f.used.map(q => { const [x, y, X, Y] = q.v ? [q.c, q.a, q.c, q.b] : [q.a, q.c, q.b, q.c]; return `<path class="got" stroke-width="${2.6 * u}" d="M${x} ${y}L${X} ${Y}"/><circle class="got" cx="${x}" cy="${y}" r="${3.4 * u}"/><circle class="got" cx="${X}" cy="${Y}" r="${3.4 * u}"/>`; }).join('')}</svg></div>
      ${has ? `<label for="to">Où le poser ?<select id="to"><option value="new">Dans un nouveau projet</option><option value="here">Sous « ${esc(App.st.name)} »</option></select></label>` : ''}
      <div class="acts wrap"><button class="btn" id="dno">Retour</button><button class="btn" id="man">Régler moi-même</button><button class="btn pri" id="dok">Tracer les pièces</button></div>`);
    $('dno').onclick = o.back; $('man').onclick = () => scale(o); $('dok').onclick = async () => { const here = $('to')?.value === 'here' || !has; $('dok').disabled = true; UI.close(); if (await place(c, W * k[0], H * k[1], here, r)) all(); };
  }

  /* ---------- étape 2 bis : échelle à la main ---------- */
  /* L1² = (kx·dx1)² + (ky·dy1)² : deux cotes de sens différents donnent aussi la déformation */
  function solve(a, A, b, B) {
    const d = (p, i) => (p[1][i] - p[0][i]) ** 2, l = Math.hypot(a[1][0] - a[0][0], a[1][1] - a[0][1]), k = A / l; if (!b) return [k, k];
    const D = d(a, 0) * d(b, 1) - d(a, 1) * d(b, 0), x = (A * A * d(b, 1) - B * B * d(a, 1)) / D, y = (B * B * d(a, 0) - A * A * d(b, 0)) / D; return x > 0 && y > 0 && Math.max(x / y, y / x) < 2.25 ? [Math.sqrt(x), Math.sqrt(y)] : null;
  }
  function scale(o) {
    const {c} = o, W = c.width, H = c.height, P = o.p ??= [[W * .25, H * .5], [W * .75, H * .5]], has = App.st.rooms.length + App.st.items.length > 0;
    UI.open(`${steps(2)}<h2>Donnez l’échelle</h2>${o.note ? `<p class="note">${esc(o.note)}</p>` : ''}<p class="mute">Placez les deux points aux bouts d’une cote connue, la plus longue possible. Pas de cote ? Prenez la largeur d’une porte, souvent 83 cm.</p><div id="bd"></div>
      <form id="sf"><div class="g2"><label for="l1"><span><i class="k1"></i>Longueur réelle (m)</span><input id="l1" inputmode="decimal" autocomplete="off" placeholder="par exemple 4,20" value="${esc(o.l1 ?? '')}"></label>${P.length > 2 ? `<label for="l2"><span><i class="k2"></i>Seconde cote (m)</span><input id="l2" inputmode="decimal" autocomplete="off" value="${esc(o.l2 ?? '')}"></label>` : ''}</div>
      ${P.length > 2 ? '' : '<button type="button" class="link" id="more2">Ajouter une cote dans l’autre sens, plus précis pour une photo</button>'}
      ${has && !o.keep ? `<label for="to">Où le poser ?<select id="to"><option value="new">Dans un nouveau projet</option><option value="here">Sous « ${esc(App.st.name)} »</option></select></label>` : ''}<p class="err" role="alert" id="se"></p><p class="mute" id="sz"></p>
      <div class="acts"><button type="button" class="btn" id="dno">${o.back ? 'Retour' : 'Annuler'}</button><button class="btn pri">${o.keep ? 'Changer l’échelle' : 'Poser le plan'}</button></div></form>`);
    const seg = i => [P[i], P[i + 1]], cm = v => { const n = num(v); return n > 0 ? n * 100 : NaN; }, get = () => { const a = cm($('l1').value), b = $('l2') ? cm($('l2').value) : null; return !(a >= 20 && a <= 20000) || b != null && !(b >= 20 && b <= 20000) ? 0 : solve(seg(0), a, b && seg(2), b); };
    const info = () => { const k = get(); $('sz').textContent = k ? `L’image entière représente ${nb(W * k[0] / 100, 1)} × ${nb(H * k[1] / 100, 1)} m.` : ''; if (k) $('se').textContent = ''; };
    board($('bd'), c, P, u => [0, 2].filter(i => P[i]).map(i => `<path d="M${P[i].join(' ')}L${P[i + 1].join(' ')}" class="rule r${i}" stroke-width="${3.4 * u}"/>`).join(''), info, small.matches ? 38 : 44);
    $('l1').oninput = info; if ($('l2')) $('l2').oninput = info; info(); if (!coarse.matches) $('l1').focus();
    if ($('more2')) $('more2').onclick = () => { const flat = Math.abs(P[1][0] - P[0][0]) >= Math.abs(P[1][1] - P[0][1]); P.push(...flat ? [[W * .5, H * .25], [W * .5, H * .75]] : [[W * .25, H * .5], [W * .75, H * .5]]); scale({...o, l1: $('l1').value}); };
    $('dno').onclick = o.back || stop; $('sf').onsubmit = async e => {
      e.preventDefault(); const k = get(); if (!k) { $('se').textContent = k === null ? 'Ces deux cotes ne vont pas ensemble : prenez-en une dans chaque sens et vérifiez les longueurs.' : 'Indiquez la longueur en mètres, par exemple 4,20.'; return; }
      const w = W * k[0], h = H * k[1]; if (Math.max(w, h) > 30000 || Math.min(w, h) < 50) { $('se').textContent = `Le plan ferait ${nb(w / 100, 1)} × ${nb(h / 100, 1)} m : vérifiez la longueur.`; return; }
      if (o.keep) { Object.assign(App.st.bg, {W: w, H: h}); shown = true; UI.close(); App.commit(); Plan.fit(); return; }
      const here = $('to')?.value === 'here' || !has; UI.close(); await place(c, w, h, here);
    };
  }
  const stop = () => { job++; UI.close(); };
  async function place(c, W, H, here, r) {
    const id = M.uid(), url = c.toDataURL('image/jpeg', .82), kept = await App.images.put(id, url), bare = c.bare && M.uid(); if (bare) await App.images.put(bare, c.bare.toDataURL('image/png'));
    if (!here) { const st = M.blank('Mon plan'); if (!App.open(st)) return; }
    const st = App.st; let x = 0, y = 0; if (st.rooms.length) { const p = st.rooms.flatMap(r => r.pts), a = [0, 1].map(i => (Math.min(...p.map(q => q[i])) + Math.max(...p.map(q => q[i]))) / 2); x = a[0] - W / 2; y = a[1] - H / 2; }
    if (r) seen = {id, w: c.width, h: c.height, ...r}; st.bg = {id, x: M.r2(x), y: M.r2(y), W: M.r2(W), H: M.r2(H), o: .8, ...bare && {c: bare}}; document.querySelector('nav [data-tab=plan]').click(); App.select(null); shown = true; App.commit(); Plan.fit();
    if (!kept) App.toast('L’image n’a pas pu être enregistrée dans ce navigateur : elle disparaîtra à la fermeture. Tracez vos pièces maintenant.'); return true;
  }

  /* ---------- commandes sur la page ---------- */
  let shown = false; const ico = d => `<svg viewBox="0 0 20 20" aria-hidden="true"><path d="${d}"/></svg>`;
  function panel(on = shown) {
    shown = on; const b = App.st?.bg, p = $('bgp'); $('tools').querySelector('[data-act=scan]').classList.toggle('has', !!b); if (!b || !on) { p.hidden = true; return; } const n = App.st.rooms.length;
    const h = `<div class="bgh"><b>Plan importé</b><button data-act="bgclose" aria-label="Réduire">×</button></div>${b.off ? '<button class="btn pri" data-act="bgshow">Afficher l’image</button>' : `<button class="btn${n ? '' : ' pri'}" data-act="bgall">Trouver les pièces</button><button class="btn" data-tool="wand">Toucher une pièce</button><label>Image<input type="range" id="bgo" min="10" max="100" value="${Math.round((b.o ?? .8) * 100)}" aria-label="Netteté de l’image"></label>`}<div class="bgl">${b.off ? '' : `<button data-act="bgscale">Échelle</button><button data-tool="bgmove">Déplacer</button><button data-act="bgshow">Masquer</button>`}<button data-act="scannew">Remplacer</button><button data-act="bgdel">Retirer</button></div>`;
    p.hidden = false; UI.morph(p, h); mark();
  }
  /* outil choisi : sur téléphone, le panneau laisse la place au plan */
  const mark = () => { if (small.matches && ['wand', 'bgmove'].includes(Plan.tool) && shown) panel(false); $('bgp').querySelectorAll('[data-tool]').forEach(b => { b.classList.toggle('on', b.dataset.tool === Plan.tool); b.setAttribute('aria-pressed', b.dataset.tool === Plan.tool); }); };

  /* ---------- pièces reconnues ---------- */
  let memo = null, seen = null;                                   // seen : textes lus sur l'image en place
  /* Textes et cotes en cm sur le plan ; l'image est relue si elle vient d'un projet rouvert */
  async function notes() {
    const b = App.st.bg; if (!b) return null; if (seen?.id !== b.id) { const src = await App.images.get(b.id); if (!src) return null; const i = await picture(src), [c, x] = canvas(i.naturalWidth, i.naturalHeight); x.drawImage(i, 0, 0); try { seen = {id: b.id, w: c.width, h: c.height, ...await decode(c)}; } catch { seen = {id: b.id, w: 1, h: 1, texts: []}; } }
    const X = b.W / seen.w, Y = b.H / seen.h, f = seen.fit, ok = f && Math.abs(f.kx / X - 1) < .04 && Math.abs(f.ky / Y - 1) < .04;
    return {texts: seen.texts.map(z => ({...z, at: [b.x + (z.x + z.w / 2) * X, b.y + (z.y + z.h / 2) * Y]})), used: ok ? (f.dims || f.used).map(c => { const [o, k] = c.v ? [b.y, Y] : [b.x, X]; return {v: c.v, a: o + c.a * k, b: o + c.b * k, cm: c.cm}; }) : []};
  }
  /* Accord d'une lecture avec ce qui est écrit : un nom par pièce, surface tracée proche de la surface écrite */
  const marks = (I, b) => ({names: (I?.texts || []).filter(z => z.name && z.c > 40).map(z => [z.at[0] - b.x, z.at[1] - b.y]), areas: (I?.texts || []).filter(z => z.p?.area > .5 && z.c > 40).map(z => [z.at[0] - b.x, z.at[1] - b.y, z.p.area])});
  const match = (P, {names, areas}) => (names.length > 1 ? COTES.score(P, names, M.inside) : 0) + (areas.length > 1 ? areas.reduce((s, a) => { const r = P.find(q => M.inside(a, q)), e = r && Math.abs(M.area(r) / a[2] - 1); return s + (r ? e < .06 ? 1 : e < .12 ? .8 : e < .3 ? .2 : -.2 : 0); }, 0) : 0);
  /* écart moyen aux surfaces écrites : départage deux lectures aussi bonnes */
  const wide = (P, {areas}) => areas.length ? areas.reduce((s, a) => { const r = P.find(q => M.inside(a, q)); return s + (r ? Math.min(.5, Math.abs(M.area(r) / a[2] - 1)) : .5); }, 0) / areas.length : 0;
  async function reading() {
    const b = App.st.bg, key = [b.id, b.W, b.H].join(); if (memo?.key === key) return memo.R; const src = await App.images.get(b.id); if (!src) return null; const full = await picture(src), lone = b.c && await App.images.get(b.c), bare = lone && await picture(lone).catch(() => null);
    const cm = Math.max(.9, Math.max(b.W, b.H) / 1250), w = Math.max(8, Math.round(b.W / cm)), h = Math.max(8, Math.round(b.H / cm)), small = i => { const [c, x] = canvas(w, h); x.imageSmoothingQuality = 'high'; x.drawImage(i, 0, 0, w, h); return c; };
    /* sans les cotes et les textes ; plusieurs lectures si les pièces ne correspondent pas aux noms écrits */
    const K = marks(await notes(), b), most = (K.names.length > 1 ? K.names.length : 0) + (K.areas.length > 1 ? K.areas.length : 0), O = seen?.off, view = (i, L) => { if (!L.length) return small(i); const [f, y] = canvas(i.naturalWidth, i.naturalHeight); y.drawImage(i, 0, 0); const px = y.getImageData(0, 0, f.width, f.height).data, lum = (u, v) => { u = M.clamp(Math.round(u), 0, f.width - 1); v = M.clamp(Math.round(v), 0, f.height - 1); const k = (v * f.width + u) * 4; return [px[k] + px[k + 1] + px[k + 2], `rgb(${px[k]},${px[k + 1]},${px[k + 2]})`]; };
      for (const [X, Y, A, B] of L) { y.fillStyle = [0, .25, .5, .75, 1].flatMap(q => [[X + A * q, Y - 2], [X + A * q, Y + B + 1], [X - 2, Y + B * q], [X + A + 1, Y + B * q]]).map(p => lum(...p)).sort((p, q) => q[0] - p[0])[0][1]; y.fillRect(X, Y, A, B); } const [e, z] = canvas(w, h); z.imageSmoothingQuality = 'high'; z.drawImage(f, 0, 0, w, h); return e; };
    let best = null; read: for (const i of bare ? [bare, full] : [full]) for (const L of i === bare && O?.D.length ? [O.D, []] : i !== bare && O?.T.length + O?.D.length ? [[...O.T, ...O.D], ...O.D.length ? [O.T] : [], []] : [[]]) {
      const pic = view(i, L), tidy = i === bare ? null : TRACE.clear(pic.getContext('2d').getImageData(0, 0, w, h).data, w, h, cm), G = [grey(pic)]; if (tidy) tidy.part < .4 ? G.unshift(tidy) : G.push(tidy);
      for (const g of G) { const R = TRACE.read(g, w, h, cm, i === bare); best ??= {R, s: 0, n: 0};
      /* la façon de voir les murs qui s'accorde le mieux avec les surfaces et les noms écrits */
      const order = R.exact ? R.L.slice().sort((a, b) => b.i - a.i) : R.L; for (const l of most ? order : [R.L[0]]) { const V = {...R, L: [l, ...R.L.filter(k => k !== l)]}, P = TRACE.rooms(V).filter(P => M.area(P) >= .8), s = (most ? match(P, K) : 0) - (R.exact ? 2 * wide(P, K) + P.reduce((s, p) => s + p.length, 0) * .005 : l === order[0] ? 0 : .3); if (P.length && (!best.n || s > best.s)) best = {R: V, s, n: P.length}; } if (best.n && best.s >= most * (R.exact || g === tidy ? .75 : .85)) break read; await pause(); } }
    memo = {key, R: best.R}; return best.R;
  }
  const busy = async f => { const p = document.body; if (p.classList.contains('wait')) return; p.classList.add('wait'); App.toast('Lecture du plan…'); await pause(); try { return await f(); } catch { App.toast('Le plan n’a pas pu être lu. Tracez les pièces à la main par-dessus.'); } finally { p.classList.remove('wait'); } };
  /* Contour lu → contour posé : aligné sur les pièces voisines, à une cloison près */
  function fit(P, rooms) {
    const b = App.st.bg, Q = P.map(p => [p[0] + b.x, p[1] + b.y]), out = Q.map(p => p.slice());
    Q.forEach((a, i) => { const j = (i + 1) % Q.length, c = Q[j]; for (const k of [0, 1]) { if (a[k] !== c[k]) continue; const lo = Math.min(a[1 - k], c[1 - k]), hi = Math.max(a[1 - k], c[1 - k]); let v = Math.round(a[k]), d = 6; for (const r of rooms) r.pts.forEach((p, n) => { const q = r.pts[(n + 1) % r.pts.length]; if (p[k] !== q[k]) return; const near = Math.min(hi, Math.max(p[1 - k], q[1 - k])) - Math.max(lo, Math.min(p[1 - k], q[1 - k])) > -40; for (const o of near ? [0, M.T, -M.T] : [0]) if (Math.abs(p[k] + o - a[k]) < d) { d = Math.abs(p[k] + o - a[k]); v = p[k] + o; } }); out[i][k] = out[j][k] = v; } });
    const R = M.orient(out.map(p => p.map(Math.round))); return M.validRoom(R) ? R : (Q.length > 2 && M.validRoom(M.orient(Q.map(p => p.map(Math.round))))) ? M.orient(Q.map(p => p.map(Math.round))) : null;
  }
  /* Deux pièces qui se chevauchent : leur mur commun a échappé à cette lecture, une autre l'a peut-être mieux vu */
  function apart(L, R) {
    const over = M.overlapArea; let alt;
    for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) {
      if (over(L[i], L[j]) < 200) continue; alt ??= R.L.slice(1).map(l => TRACE.rooms({...R, L: [l]})); const like = P => [P, ...alt.map(A => A.find(Q => M.inside(M.centroid(Q), P) && Math.abs(M.area(Q) / M.area(P) - 1) < .1)).filter(Boolean)];
      let top = [L[i], L[j]], low = over(...top); for (const a of like(L[i])) for (const b of like(L[j])) { const v = over(a, b); if (v < low - 20) { low = v; top = [a, b]; } } [L[i], L[j]] = top;
    }
    return L;
  }
  const taken = (P, rooms) => { const c = M.centroid(P); return rooms.some(r => M.inside(c, r.pts) || M.inside(M.centroid(r.pts), P)); };
  function create(L, I, R) {
    const st = App.st, N = []; let k = st.rooms.length + 1; N.off = [];
    const free = n => { if (!st.rooms.some(r => r.name === n)) return n; n = n.replace(/ \d+$/, ''); let i = 2; while (st.rooms.some(r => r.name === `${n} ${i}`)) i++; return `${n} ${i}`; }; const b = st.bg, said = P => (I?.texts || []).filter(z => z.p?.area > .5 && M.inside(z.at, P.map(p => [p[0] + b.x, p[1] + b.y]))).reduce((s, z) => s + z.p.area, 0), wrong = (P, a) => Math.abs(M.area(P) / a - 1);
    /* isolant exclu quand la surface écrite le confirme ; deux confirmations valent pour les pièces à la surface illisible */
    if (R) { const C = L.map(P => { const a = said(P), Q = TRACE.lining(R, P); return {P, Q, known: a && wrong(P, a) < .3, ok: a && Q !== P && wrong(Q, a) < wrong(P, a) * .6}; }), all = C.filter(c => c.ok).length > 1; L = C.map(c => c.ok || all && !c.known ? c.Q : c.P); }
    for (const P of L.sort((a, b) => M.area(b) - M.area(a))) { let pts = fit(P, st.rooms); if (!pts || taken(pts, st.rooms)) continue; if (I?.used.length) { const s = COTES.snap(pts, I.used, R?.exact ? 3 : 9); if (s.n && M.validRoom(s.pts)) pts = s.pts; }
      const Z = (I?.texts || []).filter(z => M.inside(z.at, pts)), t = COTES.label(Z), m = Z.filter(z => z.p?.area > .5); while (st.rooms.some(r => r.name === `Pièce ${k}`)) k++; const r = M.newRoom(t ? free(t.name) : `Pièce ${k}`, t ? t.type : 'Autre', pts); st.rooms.push(r); N.push(r); if (m.length && Math.abs(M.area(pts) / m.reduce((s, z) => s + z.p.area, 0) - 1) > .08) N.off.push(`${r.name} (${nb(m.reduce((s, z) => s + z.p.area, 0), 1)} m² écrits, ${nb(M.area(pts), 1)} tracés)`); } return N;
  }
  /* Portes et fenêtres vues dans les murs des pièces N : modèle le plus proche de la bibliothèque, à la largeur du plan */
  const PICK = {door: w => w < 78 ? 'porte73' : 'porte', entry: () => 'entree', window: w => w < 80 ? 'fenetre60' : 'fenetre', bay: () => 'baie', gap: () => 'passage'};
  function pierce(N, R) {
    const st = App.st, b = st.bg, D = [], ids = new Set(N.map(r => r.id)); if (!N.length) return D;
    const L = TRACE.openings(R, st.rooms.map(r => r.pts.map(p => [p[0] - b.x, p[1] - b.y])));
    if (L.ext) st.ext = M.clamp(Math.round(L.ext), M.T, 50); const F = L.filter(f => ids.has(st.rooms[f.room].id)).sort((a, b) => b.s - a.s);
    for (const f of F) {
      const r = st.rooms[f.room], src = CAT.openings.find(p => p.id === PICK[f.k](f.w)); if (!src) continue; const len = M.edge(r, f.edge).len, w = Math.min(Math.round(f.w), Math.floor(len)), t = M.clamp(Math.round(f.t), 0, len - w), q = M.freeT(st, r, f.edge, w, t); if (q == null || Math.abs(q - t) > 6) continue;
      const o = M.newOpening({...src, w}, r.id, f.edge, q); o.p.h = Math.min(o.p.h, r.h - o.p.z); if (f.flip) o.flip = 1; if (f.out) o.out = 1; o.owned = true; st.openings.push(o); D.push(f);
    }
    return D;
  }
  const said = D => { const n = k => D.filter(f => k.includes(f.k)).length, s = (n, w) => n ? [`${n} ${w}${n > 1 ? 's' : ''}`] : [], L = [...s(n(['door', 'entry']), 'porte'), ...s(n(['gap']), 'passage'), ...s(n(['window', 'bay']), 'fenêtre')]; return L.length > 1 ? L.slice(0, -1).join(', ') + ' et ' + L.at(-1) : L[0] || ''; };
  const all = () => busy(async () => {
    const st = App.st, R = await reading(); if (st !== App.st || !st.bg) return; if (!R) return lost(); const L = apart(TRACE.rooms(R).filter(P => M.area(P) >= .8), R), N = create(L, await notes(), R), D = pierce(N, R);
    if (!N.length) return App.toast(st.rooms.length && L.length ? 'Toutes les pièces reconnues sont déjà tracées.' : 'Aucune pièce fermée reconnue. Vérifiez l’échelle, essayez « Toucher une pièce », ou tracez-les avec « Forme libre ».');
    if (small.matches) shown = false; App.select(null); App.commit(); if (small.matches) Plan.fit(); App.toast(`${N.length} pièce${N.length > 1 ? 's' : ''} créée${N.length > 1 ? 's' : ''}${D.length ? ', ' + said(D) : ''}. ${N.off.length ? `À vérifier : ${N.off.slice(0, 3).join(', ')}.` : 'Comparez avec l’image, puis touchez « Meubler » en haut.'}`, {undo: true});
  });
  const tap = p => busy(async () => {
    const st = App.st, b = st.bg, R = await reading(); if (st !== App.st || !b) return; if (!R) return lost(); const x = (p[0] - b.x) / R.cm, y = (p[1] - b.y) / R.cm, P = TRACE.roomAt(R, x, y); if (!P) return App.toast('Pas de pièce fermée à cet endroit. Tracez-la avec « Pièce » ou « Forme libre ».');
    const N = create([P], await notes(), R); if (!N.length) return App.toast('Cette pièce est déjà tracée, ou chevauche sa voisine.'); Plan.setTool(null); App.sel = {t: 'room', id: N[0].id}; App.commit(); App.openInsp(); App.toast(`« ${N[0].name} » créée, ${nb(M.area(N[0].pts), 1)} m². Vérifiez ses murs et donnez-lui un nom.`, {undo: true});
  });
  const lost = () => App.toast('L’image du plan n’est plus dans ce navigateur. Réimportez-la avec « Remplacer ».');

  /* ---------- entrée ---------- */
  function start() {
    const b = App.st.bg; if (b && $('bgp').hidden) return panel(true); if (b) return panel(false); ask();
  }
  function ask() {
    UI.open(`<h2>Partir d’un plan existant</h2><p>Photo d’un plan papier, capture d’écran, image ou PDF. Les cotes écrites sont lues automatiquement et les pièces se tracent à la bonne taille. Sans cote lisible, une seule mesure suffit.</p><div class="acts wrap">${coarse.matches ? '<button class="btn pri" id="cam">Prendre une photo</button>' : ''}<button class="btn${coarse.matches ? '' : ' pri'}" id="fil">Choisir un fichier</button><button class="btn" id="dno">Annuler</button></div><p class="mute">Pour une photo nette : posez le plan à plat, sans ombre, et cadrez-le en entier. Rien n’est envoyé, tout reste sur votre appareil.</p>`);
    if ($('cam')) $('cam').onclick = () => App.pick('image/*', take, true); $('fil').onclick = () => App.pick('image/*,application/pdf,.pdf', take); $('dno').onclick = stop;
  }
  const act = {
    scan: start, scannew: ask, scan0() { $('welcome')?.remove(); ask(); }, bgclose: () => panel(false), bgall: all,
    async bgscale() { const b = App.st.bg, src = await App.images.get(b.id); if (!src) return lost(); const i = await picture(src), [c, x] = canvas(i.naturalWidth, i.naturalHeight); x.drawImage(i, 0, 0); scale({c, keep: true, p: [[c.width * .25, c.height * .5], [c.width * .75, c.height * .5]], l1: nb(b.W / 200, 2).replace(/\s/g, '')}); },
    bgshow() { const b = App.st.bg; b.off ? delete b.off : b.off = 1; Plan.setTool(null); App.commit(); },
    bgdel() { delete App.st.bg; Plan.setTool(null); App.commit(); App.toast('Image retirée. Les pièces tracées restent.', {undo: true}); },
  };
  document.addEventListener('input', e => { if (e.target.id !== 'bgo') return; App.st.bg.o = +e.target.value / 100; Plan.render(); });
  document.addEventListener('change', e => { if (e.target.id === 'bgo') App.commit(); });
  return {take, isPlan, act, panel, mark, tap, ask};
})();
