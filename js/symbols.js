/* Symboles 2D vus de dessus, centrés sur (0,0), dos du meuble en haut (y négatif). */
const SYM = (() => {
  const R = (x, y, w, h, r = 2, x2 = '') => `<rect x="${x}" y="${y}" width="${Math.max(w, .5)}" height="${Math.max(h, .5)}" rx="${r}" ${x2}/>`;
  const L = (...p) => `<path d="M${p.map(q => q.join(' ')).join('L')}" fill="none"/>`;
  const C = (x, y, r, k = '') => `<ellipse cx="${x}" cy="${y}" rx="${r}" ry="${k || r}"/>`;
  return (k, w, d) => {
    const x = -w / 2, y = -d / 2, all = r => R(x, y, w, d, r);
    switch (k) {
      case 'sofa': { const a = Math.min(18, w * .12), n = w > 190 ? 3 : 2, cw = (w - 2 * a) / n; let s = all(8) + R(x, y, w, d * .25, 6); for (let i = 0; i < n; i++) s += R(x + a + i * cw, y + d * .25, cw, d * .72, 5); return s; }
      case 'corner': { const s = Math.min(95, d * .5), c = w * .36; return `<path d="M${x} ${y}h${w}v${d}h${-c}v${s - d}h${c - w}z" stroke-linejoin="round"/>` + R(x, y, w, 20, 5) + R(w / 2 - 20, y, 20, d, 5) + L([w / 2 - c, y + 20], [w / 2 - c, y + s]) + L([x + (w - c) / 2, y + 20], [x + (w - c) / 2, y + s]); }
      case 'armchair': return all(9) + R(x + w * .17, y + d * .22, w * .66, d * .74, 6);
      case 'chair': return all(6) + R(x, y, w, d * .16, 3);
      case 'bench': return all(4) + L([x + 6, 0], [w / 2 - 6, 0]);
      case 'bed': { const p = w > 120 ? 2 : 1, pw = (w - 12) / p; let s = all(4) + R(x, y, w, 8, 2); for (let i = 0; i < p; i++) s += R(x + 6 + i * pw + 3, y + 14, pw - 6, d * .19, 8); return s + L([x, y + d * .42], [w / 2, y + d * .42]) + L([x, y + d * .52], [w / 2, y + d * .42]); }
      case 'round': case 'roundtable': return C(0, 0, w / 2, d / 2) + C(0, 0, w / 2 * .85, d / 2 * .85);
      case 'table': case 'slab': return all(3) + R(x + 4, y + 4, w - 8, d - 8, 2);
      case 'desk': return all(3) + R(-22, y + 8, 44, 6, 1);
      case 'island': return all(3) + R(x + 6, y + 6, w - 12, d - 12, 2);
      case 'cabinet': case 'base': case 'drawers': return all(1.5) + L([x, d / 2 - 4], [w / 2, d / 2 - 4]) + (w > 70 && k !== 'drawers' ? L([0, d / 2 - 4], [0, d / 2]) : '');
      case 'wallcab': case 'hood': return `<g stroke-dasharray="6 4">${all(1)}${L([x, y], [w / 2, d / 2])}</g>`;
      case 'tall': case 'fridge': case 'oven': return all(1.5) + L([x, y], [w / 2, d / 2]) + L([w / 2, y], [x, d / 2]);
      case 'shelf': return all(1) + L([x, y + d * .35], [w / 2, y + d * .35]);
      case 'tv': return R(x, y, w, d, 1, 'class="dk"');
      case 'sink': return all(1.5) + R(x + w * .1, y + d * .2, w * .42, d * .6, 6) + C(x + w * .31, 0, 3) + L([x + w * .62, y + d * .28], [x + w * .9, y + d * .28]) + L([x + w * .62, 0], [x + w * .9, 0]) + L([x + w * .62, d * .22], [x + w * .9, d * .22]);
      case 'hob': return all(1.5) + [[-.22, -.2, 9], [.22, -.2, 7], [-.22, .2, 7], [.22, .2, 9]].map(([a, b, r]) => C(a * w, b * d, r)).join('');
      case 'washer': return all(2) + C(0, 2, Math.min(w, d) * .32) + L([x, y + 8], [w / 2, y + 8]);
      case 'toilet': return R(x + 2, y, w - 4, d * .28, 3) + C(0, d * .14, w * .46, d * .35);
      case 'basin': { const n = w > 100 ? 2 : 1; let s = all(2); for (let i = 0; i < n; i++) { const c = n > 1 ? (i - .5) * w * .5 : 0; s += C(c, d * .06, Math.min(w / n * .36, 26), d * .3) + C(c, -d * .34, 2); } return s; }
      case 'bath': return all(4) + R(x + 6, y + 6, w - 12, d - 12, (d - 12) / 2) + C(x + 26, 0, 3);
      case 'shower': return all(1) + L([x, y], [w / 2, d / 2]) + L([w / 2, y], [x, d / 2]) + C(0, 0, 5);
      case 'radiator': { let s = all(1); for (let i = 1; i < w / 10; i++) s += L([x + i * 10, y], [x + i * 10, d / 2]); return s; }
      case 'rug': return R(x, y, w, d, 1, 'class="rug"') + R(x + 9, y + 9, w - 18, d - 18, 1, 'class="rug"');
      case 'lamp': case 'smalllamp': return C(0, 0, w / 2, d / 2) + C(0, 0, 3);
      case 'pendant': return `<g stroke-dasharray="5 4">${C(0, 0, w / 2, d / 2)}</g>` + L([-6, 0], [6, 0]) + L([0, -6], [0, 6]);
      case 'plant': { let s = ''; for (let i = 0; i < 7; i++) s += `<ellipse class="leaf" cx="0" cy="${-d * .27}" rx="${w * .12}" ry="${d * .23}" transform="rotate(${i * 360 / 7})"/>`; return s + C(0, 0, w * .13); }
      case 'mirror': return R(x, y, w, d, 0, 'class="dk"');
      case 'curtain': { let s = `M${x} 0`; const n = Math.round(w / 12); for (let i = 0; i < n; i++) s += `q${w / n / 2} ${i % 2 ? -d : d} ${w / n} 0`; return `<path d="${s}" fill="none"/>`; }
      case 'stove': return all(3) + C(0, 0, w * .16) + L([x + 8, d / 2 - 5], [w / 2 - 8, d / 2 - 5]);
      case 'tank': return C(0, 0, w / 2, d / 2) + C(0, 0, w * .36, d * .36) + C(-w * .16, 0, 2) + C(w * .16, 0, 2);
      case 'micro': return all(2) + R(x + 3, y + 3, w * .66, d - 9, 1) + L([x, d / 2 - 4], [w / 2, d / 2 - 4]);
      case 'partition': return R(x, y, w, d, 0, 'class="dk"');
      case 'window': case 'bay': return all(0) + L([x, 0], [w / 2, 0]);
      case 'door': case 'slide': case 'gap': return L([x, 0], [w / 2, 0]);
      default: return all(2);
    }
  };
})();
