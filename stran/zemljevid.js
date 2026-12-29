/* Ozadje prvega zaslona: ljudje (pike) pridejo po cestah do enega kraja, nekaj casa stojijo okoli njega, nato pridejo novi.
   Crkam naslova, besedilu in gumbom se umaknejo: iz njihove oblike naredimo polje razdalj, pike pa drzijo odmik (tudi od miske ali prsta).
   Ceste so v stran/vir/deli/zemljevid.html (razred .cesta), zanko poganja OutlyRisba (stran.js). */
(() => {
  const karta = document.querySelector('.karta'), prvi = karta?.parentElement, tocka = karta?.querySelector('.tocka'); if (!tocka || !window.OutlyRisba) return;
  const SRED = [880, 700], ST = 260, CIK = 2.3, omeji = v => Math.min(1, Math.max(0, v)), $$ = s => [...prvi.querySelectorAll(s)];
  const ceste = [...karta.querySelectorAll('.cesta')].slice(0, 9).map(c => { const L = c.getTotalLength(); return Array.from({ length: 91 }, (_, i) => { const q = c.getPointAtLength(L * (1 - i / 90)); return [q.x, q.y]; }).concat([SRED]); });
  const ljudje = Array.from({ length: ST }, (_, i) => ({ c: i % 9, v: .125 + (i * 37 % 41) / 620, z: (i * 61 % ST) / ST, r: 30 + Math.sqrt(i * .5698403 % 1) * 118, k: i * .7548777 % 1 * 6.2832, s: (i * 17 % 11 - 5) * 1.25, bel: i % 4 === 0, ox: 0, oy: 0 }));
  let w = 0, h = 0, m = 1, cas = 0, tx = 0, ty = 0, C = 6, sir = 0, vis = 0, polje = null, prst = null;
  const naZaslon = (x, y) => [(x - SRED[0]) * m + tx, (y - SRED[1]) * m + ty];

  // razdalja (px) do najblizje crke, besedila ali gumba; znotraj njih je negativna
  const razdalje = vir => { const D = 1e4, d = Float32Array.from(vir, v => v ? 0 : D), s = (i, j, c) => { if (d[j] + c < d[i]) d[i] = d[j] + c; };
    for (let y = 1; y < vis - 1; y++) for (let x = 1; x < sir - 1; x++) { const i = y * sir + x; s(i, i - 1, 1); s(i, i - sir, 1); s(i, i - sir - 1, 1.414); s(i, i - sir + 1, 1.414); }
    for (let y = vis - 2; y > 0; y--) for (let x = sir - 2; x > 0; x--) { const i = y * sir + x; s(i, i + 1, 1); s(i, i + sir, 1); s(i, i + sir + 1, 1.414); s(i, i + sir - 1, 1.414); } return d; };
  const ovire = () => {
    const o = prvi.getBoundingClientRect(); C = w < 900 ? 4 : 6; sir = Math.ceil(w / C) + 2; vis = Math.ceil(h / C) + 2;
    const c = document.createElement('canvas'); c.width = sir; c.height = vis; const p = c.getContext('2d', { willReadFrequently: true }); p.scale(1 / C, 1 / C); p.textBaseline = 'alphabetic';
    for (const v of $$('h1 span')) { const g = getComputedStyle(v), z = v.firstChild, r = document.createRange(), b = v.getBoundingClientRect(); if (!z) continue; p.font = `${g.fontWeight} ${g.fontSize} ${g.fontFamily}`; const t = p.measureText('x'), crta = b.top - o.top + (b.height + t.fontBoundingBoxAscent - t.fontBoundingBoxDescent) / 2; [...z.data].forEach((crka, i) => { r.setStart(z, i); r.setEnd(z, i + 1); p.fillText(g.textTransform === 'uppercase' ? crka.toUpperCase() : crka, r.getBoundingClientRect().left - o.left, crta); }); }
    for (const v of $$('.prvi__v>p,.prvi__gumba .g,.gib')) { const b = v.getBoundingClientRect(); if (b.width) p.fillRect(b.left - o.left, b.top - o.top, b.width, b.height); }
    const d = p.getImageData(0, 0, sir, vis).data, poln = new Uint8Array(sir * vis); for (let i = 0; i < poln.length; i++) poln[i] = d[i * 4 + 3] > 90 ? 1 : 0;
    const zunaj = razdalje(poln), znotraj = razdalje(poln.map(v => 1 - v)); polje = zunaj.map((v, i) => (v - znotraj[i]) * C);
  };
  const odmik = (x, y) => { const i = Math.round(y / C) * sir + Math.round(x / C); return polje && x > C && y > C && x < w - C && y < h - C ? [polje[i], polje[i + 1] - polje[i - 1], polje[i + sir] - polje[i - sir]] : [1e3, 0, 0]; };

  const meri = (s, v) => {
    w = s; h = v; const o = prvi.getBoundingClientRect(), a = $$('h1 span')[0]?.getBoundingClientRect();
    // kraj zbiranja je prazen prostor: na sirokem zaslonu desno od prve, kratke vrste slogana, na telefonu nad naslovom
    const desno = a ? a.right - o.left : w; if (w > 900 && w - desno > 300) { tx = desno + (w - desno) * .5; ty = a.top - o.top + a.height * .42; } else { const vrh = 72, dno = a ? a.top - o.top : h * .5; tx = w * .52; ty = vrh + (dno - vrh) * .5; }
    m = Math.max(tx / SRED[0], (w - tx) / (1800 - SRED[0]), ty / SRED[1], (h - ty) / (1350 - SRED[1])) * 1.02;   // zemljevid sega cez vse stiri robove
    karta.style.setProperty('--kx', `${tx - SRED[0] * m}px`); karta.style.setProperty('--ky', `${ty - SRED[1] * m}px`); karta.style.setProperty('--ks', m); tocka.style.transform = `translate(${tx}px,${ty}px)`; ovire();
  };
  const risi = (px, dt) => {
    cas += dt; const r = w < 900 ? 2.7 : 3.7, n = w < 900 ? 150 : ST, R = r * 2.7, mehko = dt ? 1 - Math.exp(-dt * 9) : 1, gneca = Math.min(1, m * .95);
    for (let i = 0; i < n; i++) {
      const l = ljudje[i], q = (cas * l.v + l.z * CIK) % CIK, u = Math.min(1, q) * 91, a = Math.floor(u), b = Math.min(91, a + 1), f = u - a, p = ceste[l.c]; let [x, y] = naZaslon(p[a][0] + (p[b][0] - p[a][0]) * f + l.s, p[a][1] + (p[b][1] - p[a][1]) * f + l.s);
      const z = omeji((q - .84) / .18), e = z * z * (3 - 2 * z); if (e) { x += (tx + Math.cos(l.k) * l.r * gneca - x) * e; y += (ty + Math.sin(l.k) * l.r * gneca - y) * e; }
      let gx = 0, gy = 0; for (let k = 0; k < 3; k++) { const [d, nx, ny] = odmik(x + gx, y + gy), L = Math.hypot(nx, ny); if (d >= R || !L) break; gx += nx / L * (R - d); gy += ny / L * (R - d); }
      if (prst) { const ux = x + gx - prst[0], uy = y + gy - prst[1], L = Math.hypot(ux, uy) || 1; if (L < 110) { gx += ux / L * (110 - L); gy += uy / L * (110 - L); } }
      l.ox += (gx - l.ox) * mehko; l.oy += (gy - l.oy) * mehko; x += l.ox; y += l.oy - Math.abs(Math.sin(cas * 6.5 + i)) * 5 * e; const vid = omeji(q * 12) * omeji((CIK - q) * 9);
      px.fillStyle = '#4C76FF'; px.globalAlpha = .24 * vid; px.beginPath(); px.arc(x, y, r * 2.9, 0, 7); px.fill();
      px.fillStyle = l.bel ? '#FFFFFF' : '#A9BDFF'; px.globalAlpha = vid; px.beginPath(); px.arc(x, y, r, 0, 7); px.fill();
    }
    px.globalAlpha = 1;
  };
  const risba = window.OutlyRisba(karta, { meri, risi });
  document.fonts?.ready.then(() => { if (w) { meri(w, h); risba?.osvezi(); } });
  const sledi = ev => { const o = prvi.getBoundingClientRect(); prst = [ev.clientX - o.left, ev.clientY - o.top]; risba?.osvezi(); }, spusti = () => { prst = null; risba?.osvezi(); };
  prvi.addEventListener('pointermove', sledi); prvi.addEventListener('pointerdown', sledi); ['pointerleave', 'pointercancel'].forEach(d => prvi.addEventListener(d, spusti));
})();
