/* Noga: klub in vrsta ljudi (pik) pred njim. Vratar (vecja bela pika) se umakne, prvi gre noter, vrsta se pomakne, na koncu pride nov.
   Zgradba je v stran/vir/deli/klub.html (mere spodaj so iz njenega viewBoxa 440 x 250), zanko poganja OutlyRisba (stran.js). */
(() => {
  const okvir = document.querySelector('.noga__klub'), hisa = okvir?.querySelector('.klub'); if (!hisa || !window.OutlyRisba) return;
  const VRATA = [30, 146, 58, 104], OKNO = [119, 83, 290, 132], nak = Math.random;
  let w = 0, h = 0, m = 1, hx = 0, r = 4, tla = 0, korak = 12, vrsta = [], vstopa = [], notri = [], cas = 0, naslednji = 1.4, umik = 0, sij = 0;
  const vratar = { x: 0 };
  const nov = () => ({ x: 0, dx: (nak() - .5) * .5, vr: nak() < .5 ? 0 : 1, bel: nak() < .25, f: nak() * 7, zamik: 0, hoja: 0 });
  const mesto = i => hx + VRATA[0] * m - r * 5.4 - i * korak;
  const plesalec = x => ({ x: .06 + nak() * .88, od: x, t: x === undefined ? 1 : 0, vr: nak(), bel: nak() < .25, f: nak() * 7, visok: .5 + nak() * .7 });
  const pika = (px, x, y, rr, bel, vid = 1) => { px.fillStyle = '#4C76FF'; px.globalAlpha = .2 * vid; px.beginPath(); px.arc(x, y, rr * 3.1, 0, 7); px.fill(); px.fillStyle = bel ? '#FFFFFF' : '#A9BDFF'; px.globalAlpha = vid; px.beginPath(); px.arc(x, y, rr, 0, 7); px.fill(); px.globalAlpha = 1; };

  const meri = (sir, vis) => {
    w = sir; h = vis; const k = hisa.getBoundingClientRect(), o = okvir.getBoundingClientRect(); m = k.width / 440; hx = k.left - o.left; tla = h - 3; r = w < 700 ? 3.6 : Math.min(6, 4.4 + w / 1500); korak = r * 3.05;
    const n = Math.max(5, Math.floor(Math.min(mesto(0) - w * (w < 700 ? .09 : .13), 1150) / korak));
    while (vrsta.length < n) vrsta.push(nov()); vrsta.length = n; vrsta.forEach((p, i) => { p.x = mesto(i) + p.dx * korak; p.zamik = 0; });
    const nd = Math.round(18 + 16 * m); while (notri.length < nd) notri.push(plesalec()); notri.length = nd; vstopa = []; vratar.x = hx + (VRATA[0] - 1) * m - r * 1.6;
  };

  const risi = (px, dt) => {
    cas += dt; naslednji -= dt; umik = Math.max(0, umik - dt); sij = Math.max(0, sij - dt * 1.6);
    if (naslednji <= 0 && vrsta.length) { const p = vrsta.shift(); p.t = 0; p.od = p.x; vstopa.push(p); umik = 1.5; const z = nov(); z.x = Math.min(-r * 4, mesto(vrsta.length) - 60); vrsta.push(z); vrsta.forEach((q, i) => { q.zamik = .5 + i * .055; }); naslednji = nak() < .3 ? .75 : 2.2 + nak() * 1.8; }

    // notranjost: luci in ljudje, ki plesejo (samo v oknu)
    const [ox, oy, ow, oh] = [hx + OKNO[0] * m, tla - (250 - OKNO[1]) * m, OKNO[2] * m, OKNO[3] * m]; px.save(); px.beginPath(); px.rect(ox, oy, ow, oh); px.clip();
    px.fillStyle = '#131C46'; px.fillRect(ox, oy, ow, oh);
    [['#FF3B6B', .16, .9], ['#4C76FF', .42, 1.3], ['#23E6C8', .66, 1.05], ['#E6FF3D', .88, .8]].forEach(([barva, kje, hit], i) => {
      const kot = Math.sin(cas * hit + i * 1.9) * .62, x = ox + ow * kje, d = oh * 1.5, s = .17; px.fillStyle = barva; px.globalAlpha = .34 + .2 * Math.max(0, Math.sin(cas * 6.5 + i * 1.57));
      px.beginPath(); px.moveTo(x, oy); px.lineTo(x + Math.sin(kot - s) * d, oy + Math.cos(kot - s) * d); px.lineTo(x + Math.sin(kot + s) * d, oy + Math.cos(kot + s) * d); px.fill();
    }); px.globalAlpha = 1;
    // oder z dvema zvocnikoma na desni
    px.fillStyle = '#05070F'; px.fillRect(ox + ow * .8, oy + oh * .62, ow * .15, oh * .38);
    const skok = Math.abs(Math.sin(cas * 6.5)); pika(px, ox + ow * .875, oy + oh * .62 - r * 1.1 - skok * r * .8, r, true);
    for (const p of notri) { p.t = Math.min(1, p.t + dt * .7); const e = p.t * p.t * (3 - 2 * p.t), cx = ox + ow * p.x * .8, x = p.od === undefined ? cx : p.od + (cx - p.od) * e; pika(px, x, oy + oh - r * 1.2 - p.vr * oh * .26 - Math.abs(Math.sin(cas * 6.5 + p.f)) * r * 1.9 * p.visok, r, p.bel); }
    px.restore();

    // svetloba iz vrat na tla
    const vx = hx + VRATA[0] * m, vs = VRATA[2] * m, vv = VRATA[3] * m, g = px.createLinearGradient(vx, 0, vx - vs * 2.3, 0); g.addColorStop(0, `rgba(220,229,255,${.3 + .3 * sij})`); g.addColorStop(1, 'rgba(220,229,255,0)');
    px.fillStyle = g; px.beginPath(); px.moveTo(vx, tla - vv); px.lineTo(vx, tla); px.lineTo(vx - vs * 2.3, tla); px.fill();
    if (sij > 0) { px.fillStyle = '#FFFFFF'; px.globalAlpha = .8 * sij; px.fillRect(vx, tla - vv, vs, vv); px.globalAlpha = 1; }

    // kdor vstopa: do vrat, nato naprej v svetlobo
    vstopa = vstopa.filter(p => { p.t += dt * .95; const a = Math.min(1, p.t / .72), b = Math.max(0, (p.t - .72) / .5), x = p.od + (vx + vs * .5 - p.od) * a; if (b >= 1) { sij = 1; notri.push(plesalec(ox)); notri.shift(); return false; }
      const y = tla - r * 1.15 - Math.abs(Math.sin(p.t * 17)) * r * .9 - b * r * 3.2; px.fillStyle = '#0A0D18'; px.globalAlpha = a > .8 ? (a - .8) * 5 * (1 - b) : 0; px.beginPath(); px.arc(x, y, r * (1.9 - b * .7), 0, 7); px.fill(); pika(px, x, y, r * (1 - b * .4), p.bel, 1 - b); return true; });

    // vrsta: vsak pocaka, da se premakne tisti pred njim
    vrsta.forEach((p, i) => { const c = mesto(i) + p.dx * korak; p.zamik -= dt; if (dt && p.zamik <= 0) { const razlika = c - p.x, hitrost = Math.min(Math.abs(razlika) * 5, r * 16) * Math.sign(razlika); p.x += hitrost * dt; p.hoja = Math.min(1, Math.abs(hitrost) / (r * 8)); } else p.hoja *= .9;
      const mir = Math.max(0, Math.sin(cas * 1.7 + p.f * 5) - .93) * 14; pika(px, p.x, tla - r * 1.15 - p.vr * r * 1.7 - Math.abs(Math.sin(cas * 11 + p.f)) * r * .9 * p.hoja - mir * r, r, p.bel); });

    const kam = hx + (VRATA[0] - 1) * m + (umik > .15 ? r * .2 - r * 3.4 : -r * 1.6); vratar.x += (kam - vratar.x) * Math.min(1, dt * 7); pika(px, vratar.x, tla - r * 1.65 - (umik > .15 ? r * 2.6 : 0) * Math.min(1, Math.abs(vratar.x - (hx + (VRATA[0] - 1) * m - r * 1.6)) / r), r * 1.5, true);
  };
  window.OutlyRisba(okvir, { meri, risi });
})();
