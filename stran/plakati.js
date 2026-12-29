/* Trije dogodki, ki jih se ne izdamo: plakat je v temi, svetloba (sama ali za misko oziroma prstom) pokaze samo delcek abstraktne podobe.
   Vsak ima svojo barvo in svoj nacin: 1 svetilka po papirju, 2 ploscice, ki se obrnejo, 3 pike rastra, ki zrastejo.
   Podobe so namenoma brez pomena: v kodi ni imena, datuma ali namiga. Mere so v enotah 300 x 420, zanko poganja OutlyRisba (stran.js). */
(() => {
  if (!window.OutlyRisba) return;
  const platno = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };
  const gladko = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

  const PODOBE = {
    1: (p, v) => {   // valoviti obroci
      p.fillStyle = '#E6FF3D'; p.fillRect(0, 0, 300, v); p.strokeStyle = '#13150A'; p.lineWidth = 11;
      for (let i = 1; i < 26; i++) { p.beginPath(); for (let k = 0; k <= 120; k++) { const a = k / 120 * Math.PI * 2, R = i * 21 * (1 + .17 * Math.sin(a * 3 + i * .23) + .08 * Math.sin(a * 5 - i * .31)); p[k ? 'lineTo' : 'moveTo'](196 + Math.cos(a) * R, v * .62 + Math.sin(a) * R); } p.stroke(); }
    },
    2: (p, v) => {   // krogi in cetrtine
      p.fillStyle = '#FF6A2B'; p.fillRect(0, 0, 300, v); const krog = (x, y, r, b, a = 0, z = 7) => { p.fillStyle = b; p.beginPath(); p.moveTo(x, y); p.arc(x, y, r, a, z); p.fill(); };
      krog(60, v * .2, 128, '#FFE8D2'); krog(60, v * .2, 74, '#1D0E08'); krog(300, v * .46, 170, '#C22E12', Math.PI / 2, Math.PI * 1.5); krog(300, v * .46, 92, '#FFE8D2', Math.PI / 2, Math.PI * 1.5); krog(0, v, 190, '#FFE8D2', -Math.PI / 2, 0); krog(0, v, 128, '#C22E12', -Math.PI / 2, 0); krog(0, v, 62, '#1D0E08', -Math.PI / 2, 0);
      p.fillStyle = '#1D0E08'; for (let i = 0; i < 6; i++) p.fillRect(196 + i * 18, v * .74, 9, v * .3);
    },
    3: (p, v) => {   // debela vijuga
      p.fillStyle = '#000'; p.fillRect(0, 0, 300, v); p.strokeStyle = '#fff'; p.lineWidth = 50; p.lineCap = 'round'; p.beginPath(); p.moveTo(-20, v * .16); p.bezierCurveTo(210, -v * .08, 380, v * .3, 150, v * .38); p.bezierCurveTo(-70, v * .46, 20, v * .74, 170, v * .62); p.bezierCurveTo(330, v * .5, 340, v * .86, 120, v * .97); p.stroke();
    }
  };

  document.querySelectorAll('.plakat').forEach(el => {
    const vrsta = +(el.className.match(/plakat--(\d)/) || [])[1]; if (!PODOBE[vrsta]) return;
    let w = 0, h = 0, e = 1, v = 420, podoba = null, polje = null, ploscice = [], cas = [0, 7.3, 14.6, 25][vrsta], luc = null, kaze = null, odMiske = 9;
    const osnova = { 1: '#13150A', 2: '#1D0E08', 3: '#04191B' }[vrsta], sij = { 1: '230,255,61', 2: '255,106,43', 3: '35,230,200' }[vrsta];
    // svetloba se sama pocasi sprehaja po plakatu; vsak plakat po svoji poti
    const pot = () => [150 + 92 * Math.sin(cas * .43 + vrsta) + 26 * Math.sin(cas * 1.1), v / 2 + (v / 2 - 92) * Math.sin(cas * .31 * (1 + vrsta * .13) + vrsta * 2)];

    const meri = (sir, vis) => {
      w = sir; h = vis; e = w / 300; v = h / e; luc ??= pot();
      const c = platno(vrsta === 3 ? 100 : w * 2, vrsta === 3 ? v / 3 : h * 2), p = c.getContext('2d', { willReadFrequently: vrsta === 3 }); p.scale(c.width / 300, c.height / v); PODOBE[vrsta](p, v); podoba = c;
      if (vrsta === 3) { const d = p.getImageData(0, 0, c.width, c.height).data; polje = (x, y) => { const i = (Math.min(c.height - 1, Math.max(0, Math.round(y / v * c.height))) * c.width + Math.min(c.width - 1, Math.max(0, Math.round(x / 3)))) * 4; return d[i] / 255; }; }
      if (vrsta === 2) { const n = Math.round(v / 30), y = v / n; ploscice = Array.from({ length: n * 10 }, (_, i) => ({ x: i % 10 * 30, y: Math.floor(i / 10) * y, v: y, o: 0 })); }
    };
    const risi = (px, dt) => {
      cas += dt; odMiske += dt; const cilj = kaze || (odMiske > .9 ? pot() : luc), hitro = dt ? 1 - Math.exp(-dt * (kaze ? 14 : 2.2)) : 1; luc = [luc[0] + (cilj[0] - luc[0]) * hitro, luc[1] + (cilj[1] - luc[1]) * hitro];
      const [lx, ly] = luc; px.save(); px.scale(e, e);
      if (vrsta === 1) {
        const o = px.createRadialGradient(lx, ly, 0, lx, ly, 100); o.addColorStop(0, '#000'); o.addColorStop(.86, '#000'); o.addColorStop(1, '#0000'); px.fillStyle = o; px.fillRect(0, 0, 300, v);
        px.globalCompositeOperation = 'source-in'; px.drawImage(podoba, 0, 0, 300, v); px.globalCompositeOperation = 'destination-over';
      }
      if (vrsta !== 3) { const s = px.createRadialGradient(lx, ly, 0, lx, ly, 210); s.addColorStop(0, `rgba(${sij},.2)`); s.addColorStop(1, `rgba(${sij},0)`); px.fillStyle = s; px.fillRect(0, 0, 300, v); }
      if (vrsta === 1) { px.fillStyle = osnova; px.fillRect(0, 0, 300, v); }
      if (vrsta === 2) for (const p of ploscice) {
        const sx = p.x + 15, sy = p.y + p.v / 2, c = 1 - gladko(70, 112, Math.hypot(sx - lx, sy - ly)); p.o = dt ? p.o + (c - p.o) * (1 - Math.exp(-dt * (c > p.o ? 13 : 5))) : c;
        const kos = Math.cos(p.o * Math.PI), sirina = 28.5 * Math.abs(kos), x = sx - sirina / 2, y = p.y + .75, vis = p.v - 1.5;
        if (kos < 0) px.drawImage(podoba, (p.x + .75) / 300 * podoba.width, y / v * podoba.height, 28.5 / 300 * podoba.width, vis / v * podoba.height, x, y, sirina, vis);
        else { px.fillStyle = `rgba(${sij},${(.075 + .3 * p.o).toFixed(3)})`; px.fillRect(x, y, sirina, vis); }
      }
      if (vrsta === 3) {
        const temne = new Path2D(), svetle = new Path2D(), K = 12;
        for (let i = 0, y = K / 2; y < v + K; y += K * .866, i++) for (let x = i % 2 ? K : K / 2; x < 300 + K; x += K) { const b = 1 - gladko(58, 118, Math.hypot(x - lx, y - ly)), d = 1.3 + b * (polje(x, y) > .5 ? 5.6 : .9), kam = b > .06 ? svetle : temne; kam.moveTo(x + d, y); kam.arc(x, y, d, 0, 7); }
        px.fillStyle = `rgba(${sij},.26)`; px.fill(temne); px.fillStyle = `rgb(${sij})`; px.fill(svetle);
      }
      px.restore();
    };
    const r = window.OutlyRisba(el, { meri, risi });
    const sledi = ev => { const o = el.getBoundingClientRect(); kaze = [(ev.clientX - o.left) / e, (ev.clientY - o.top) / e]; r?.osvezi(); }, spusti = () => { kaze = null; odMiske = 0; };
    el.addEventListener('pointermove', sledi); el.addEventListener('pointerdown', sledi); ['pointerleave', 'pointercancel', 'pointerup'].forEach(d => el.addEventListener(d, ev => { if (d !== 'pointerup' || ev.pointerType !== 'mouse') spusti(); }));
  });
})();
