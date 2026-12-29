/* Sodelovanja: prazen prostor (tloris), ki ga ljudje napolnijo; ko je poln, zaplesejo, odidejo in pride na vrsto drug prostor.
   Kjer je miska ali prst, se zberejo okoli njega. Zanko poganja OutlyRisba (stran.js). */
(() => {
  const el = document.querySelector('.prostor'); if (!el || !window.OutlyRisba) return;
  // tlorisi v enotah 0-100, prvi dve tocki sta vhod
  const TLORISI = [[[0, 62], [0, 80], [0, 100], [58, 100], [58, 78], [100, 78], [100, 14], [44, 14], [44, 0], [0, 0]], [[36, 100], [58, 100], [86, 88], [100, 50], [86, 12], [50, 0], [14, 12], [0, 50], [14, 88]], [[0, 30], [0, 50], [0, 100], [100, 100], [100, 58], [70, 58], [70, 0], [22, 0], [22, 18], [0, 18]]];
  const BARVE = ['#FBEFE4', '#FBEFE4', '#FBEFE4', '#F2AC78', '#F2AC78', '#E5243F'], omeji = v => Math.min(1, Math.max(0, v)), PRIHOD = 5.2, STOJI = 3, ODHOD = 2;
  let w = 0, h = 0, k = 0, cas = 4.6, tl = [], vhod = [0, 0], ven = [0, 0], ljudje = [], r = 5, prst = null;
  const nalozi = () => {
    const s = Math.min(w * .84, 620), v = Math.min(h * .78, s * .95), x0 = (w - s) * (w > 520 ? .55 : .5), y0 = (h - v) / 2; tl = TLORISI[k % 3].map(([x, y]) => [x0 + x / 100 * s, y0 + y / 100 * v]);
    vhod = [(tl[0][0] + tl[1][0]) / 2, (tl[0][1] + tl[1][1]) / 2]; const cx = x0 + s / 2, cy = y0 + v / 2, L = Math.hypot(vhod[0] - cx, vhod[1] - cy); ven = [vhod[0] + (vhod[0] - cx) / L * 90, vhod[1] + (vhod[1] - cy) / L * 90];
    r = w < 520 ? 4.6 : 6.4; const K = r * 3.5, pot = new Path2D(); tl.forEach(([x, y], i) => pot[i ? 'lineTo' : 'moveTo'](x, y)); pot.closePath(); const p = document.createElement('canvas').getContext('2d'), m = [];
    for (let y = y0 + K * .8, i = 0; y < y0 + v; y += K * .88, i++) for (let x = x0 + (i % 2 ? K : K * .5); x < x0 + s; x += K) if ([[r, 0], [-r, 0], [0, r], [0, -r]].every(([a, b]) => p.isPointInPath(pot, x + a * 2, y + b * 2))) m.push([x, y]);
    // najdlje od vhoda pridejo prvi
    m.sort((a, b) => Math.hypot(b[0] - vhod[0], b[1] - vhod[1]) - Math.hypot(a[0] - vhod[0], a[1] - vhod[1])); ljudje = m.map(([x, y], i) => ({ x, y, z: i / m.length * (PRIHOD - 1.1), b: BARVE[i * 7 % 6 === 0 ? 3 + i % 3 : 0], f: i * 2.4, ox: 0, oy: 0 }));
  };
  const risba = window.OutlyRisba(el, {
    meri: (a, b) => { w = a; h = b; nalozi(); },
    risi: (px, dt) => {
      cas += dt; if (cas > PRIHOD + STOJI + ODHOD) { cas = 0; k++; nalozi(); }
      px.fillStyle = '#1C0206'; px.beginPath(); tl.forEach(([x, y], i) => px[i ? 'lineTo' : 'moveTo'](x, y)); px.fill();
      const konec = cas - PRIHOD - STOJI, ples = omeji((cas - PRIHOD + .6) * 2) * omeji(-konec * 3);
      for (const l of ljudje) {
        const a = omeji((cas - l.z) / 1.1), b = konec > 0 ? omeji(1 - (konec - (PRIHOD - l.z) / PRIHOD * .9) / 1.1) : 1, t = Math.min(a, b); if (t <= 0) continue; const u = t * t * (3 - 2 * t);
        let x, y; if (u < .3) { const f = u / .3; x = ven[0] + (vhod[0] - ven[0]) * f; y = ven[1] + (vhod[1] - ven[1]) * f; } else { const f = (u - .3) / .7; x = vhod[0] + (l.x - vhod[0]) * f; y = vhod[1] + (l.y - vhod[1]) * f; }
        let gx = 0, gy = 0; if (prst && t === 1) { const dx = prst[0] - x, dy = prst[1] - y, L = Math.hypot(dx, dy) || 1; if (L < 150) { const q = L < 46 ? L - 46 : (150 - L) * .24; gx = dx / L * q; gy = dy / L * q; } }
        const e = dt ? 1 - Math.exp(-dt * 8) : 1; l.ox += (gx - l.ox) * e; l.oy += (gy - l.oy) * e;
        px.fillStyle = l.b; px.beginPath(); px.arc(x + l.ox, y + l.oy - Math.abs(Math.sin(cas * 6.5 + l.x * .02 + l.y * .013)) * r * 1.1 * ples, r, 0, 7); px.fill();
      }
    }
  });
  const sledi = ev => { const o = el.getBoundingClientRect(); prst = [ev.clientX - o.left, ev.clientY - o.top]; risba?.osvezi(); }, spusti = () => { prst = null; risba?.osvezi(); };
  el.addEventListener('pointermove', sledi); el.addEventListener('pointerdown', sledi); ['pointerleave', 'pointercancel', 'pointerup'].forEach(d => el.addEventListener(d, spusti));
})();
