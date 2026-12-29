/* Ozadje prvega zaslona: ljudje (pike) pridejo po cestah do enega kraja, nekaj casa stojijo okoli njega, nato pridejo novi.
   Ceste so v stran/vir/deli/zemljevid.html (razred .cesta), zanko poganja OutlyRisba (stran.js). */
(() => {
  const karta = document.querySelector('.karta'), tocka = karta?.querySelector('.tocka'); if (!tocka || !window.OutlyRisba) return;
  const SRED = [880, 700], ST = 190, CIK = 2.3, omeji = v => Math.min(1, Math.max(0, v));
  const ceste = [...karta.querySelectorAll('.cesta')].slice(0, 9).map(c => { const L = c.getTotalLength(); return Array.from({ length: 91 }, (_, i) => { const q = c.getPointAtLength(L * (1 - i / 90)); return [q.x, q.y]; }).concat([SRED]); });
  const ljudje = Array.from({ length: ST }, (_, i) => ({ c: i % 9, v: .125 + (i * 37 % 41) / 620, z: (i * 61 % ST) / ST, r: 30 + Math.sqrt(i % 97 + 1) * 11.5, k: i * 2.39996, s: (i * 17 % 11 - 5) * 1.25, bel: i % 4 === 0 }));
  let w = 0, h = 0, m = 1, cas = 0;
  const naZaslon = (x, y) => [(x - 900) * m + w / 2, (y - 675) * m + h / 2];
  window.OutlyRisba(karta, {
    meri: (sir, vis) => { w = sir; h = vis; m = Math.max(w / 1800, h / 1350); const [x, y] = naZaslon(...SRED); tocka.style.transform = `translate(${x}px,${y}px)`; },
    risi: (px, dt) => {
      cas += dt; const r = w < 900 ? 2.6 : 3.4, n = w < 900 ? 130 : ST;
      for (let i = 0; i < n; i++) {
        const l = ljudje[i], q = (cas * l.v + l.z * CIK) % CIK, u = Math.min(1, q) * 91, a = Math.floor(u), b = Math.min(91, a + 1), f = u - a, p = ceste[l.c]; let x = p[a][0] + (p[b][0] - p[a][0]) * f + l.s, y = p[a][1] + (p[b][1] - p[a][1]) * f + l.s;
        const z = omeji((q - .84) / .18); if (z > 0) { const e = z * z * (3 - 2 * z); x += (SRED[0] + Math.cos(l.k) * l.r - x) * e; y += (SRED[1] + Math.sin(l.k) * l.r - Math.abs(Math.sin(cas * 6.5 + i)) * 5 * e - y) * e; }
        const [sx, sy] = naZaslon(x, y), vid = omeji(q * 12) * omeji((CIK - q) * 9);
        px.fillStyle = '#4C76FF'; px.globalAlpha = .2 * vid; px.beginPath(); px.arc(sx, sy, r * 3.1, 0, 7); px.fill();
        px.fillStyle = l.bel ? '#FFFFFF' : '#A9BDFF'; px.globalAlpha = vid; px.beginPath(); px.arc(sx, sy, r, 0, 7); px.fill();
      }
      px.globalAlpha = 1;
    }
  });
})();
