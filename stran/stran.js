/* Gibanje na domaci strani: glava in meni, LED napisi (led.js), vstopnica iz reze, posnetek, zemljevid. Vse je dodatek: brez tega skripta so
   vsebina in povezave na strani enake, gumbi, ki ga rabijo (Meni, ustavitev gibanja in posnetka), pa skriti. Naslednji dogodek vpise dogodek.js. */
(() => {
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const k = document.documentElement, mir = matchMedia('(prefers-reduced-motion: reduce)'), nizko = matchMedia('(max-height:559px)'), omeji = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const Led = (...a) => window.LedStena ? window.LedStena(...a) : Promise.resolve(null); // stran dela tudi brez LED
  k.classList.add('zivo'); let stoji = false;

  // glava in meni
  const glava = $('.glava'), meni = $('.meni'); let prejY = 0;
  $('.glava__meni').addEventListener('click', () => meni.showModal());
  $('.meni__zapri').addEventListener('click', () => meni.close());
  $$('.meni a').forEach(a => a.addEventListener('click', () => meni.close()));
  // po kliku na povezavo znotraj strani se glava skrije, da ne prekrije cilja; vrne se, ko človek sam podrsa
  let sidro = false;
  document.addEventListener('click', e => { const a = e.target.closest('a[href^="#"]'); if (!a) return; sidro = a.hash !== '#vrh'; if (sidro) glava.classList.add('skrij'); });
  ['wheel', 'touchmove', 'keydown'].forEach(d => addEventListener(d, () => { sidro = false; }, { passive: true }));

  // LED: črke so okna na posnetek; mere vzame iz črk na strani
  const okno = (cv, el, d) => w => { const c = cv.getBoundingClientRect(), r = el().getBoundingClientRect(), t = w < 700; return { levo: r.left - c.left, desno: r.right - c.left, vrh: r.top - c.top, dno: r.bottom - c.top, reza: t ? 5 : 8, dioda: t ? d[0] : d[1] }; };
  const poti = el => $$('svg', el).map(s => { const o = s.viewBox.baseVal; return { pot: $('path', s).getAttribute('d'), okvir: [o.x, o.y, o.width, o.height] }; });
  const vidne = s => $$('.crke__v', s).find(e => e.offsetParent !== null || getComputedStyle(e).display !== 'none');

  { // prvi zaslon
    const sek = $('.prvi'), cv = $('.led', sek), v = () => vidne(sek);
    Led(cv, { okno: okno(cv, v, [5, 7]), vrste: () => poti(v()), izrez: .56, odmik: .0, mirniCas: 0 }).then(s => {
      if (!s) return; sek.classList.add('sveti'); s.val = mir.matches ? 1 : 0; s.valX = s.w * .5; s.valY = s.h * .4; let kaz = -1;
      s.pred = t => { const n = s.vrste.length, f = kaz >= 0 ? kaz : Math.floor(t / 1.75) % n; for (let i = 0; i < n; i++) s.cilj[i] = i === f ? (n > 3 ? 1.95 : 2.15) : .66; s.svet = 1 - .74 * omeji(scrollY / innerHeight); };
      sek.addEventListener('pointermove', e => { if (e.pointerType === 'touch') return; const c = cv.getBoundingClientRect(), y = e.clientY - c.top; s.kaz[0] = e.clientX - c.left; s.kaz[1] = y; s.kazC = 1; const o = s.o, p = (y - o.vrh) / (o.dno - o.vrh); kaz = p >= 0 && p < 1 ? Math.floor(p * s.vrste.length) : -1; });
      sek.addEventListener('pointerleave', () => { kaz = -1; s.kazC = 0; });
      sek.addEventListener('pointerdown', e => { const c = cv.getBoundingClientRect(); s.val = 0; s.valX = e.clientX - c.left; s.valY = e.clientY - c.top; });
    });
  }

  const kaj = $('.kaj'), deli = $$('.kaj__deli li'), kajVr = $$('.kaj__crke .raz'); let del = -1, kajLed = null;
  const kajKorak = () => { const r = kaj.getBoundingClientRect(), p = omeji(-r.top / Math.max(1, r.height - innerHeight)), d = mir.matches || nizko.matches ? 9 : Math.min(4, Math.floor(p * 4.5)); if (d === del) return; del = d; const ozko = getComputedStyle(deli[0]).gridRowStart === '1'; deli.forEach((l, i) => l.classList.toggle('tu', i === Math.min(d, 3) || (d > 3 && !ozko))); kajVr.forEach((l, i) => { l.classList.toggle('gori', i <= d); l.classList.toggle('zdaj', i === d); }); if (kajLed) for (let i = 0; i < 4; i++) { kajLed.cilj[i] = d > 3 ? 1 : i === d ? 2.3 : .62; kajLed.lucC[i] = i <= d ? 1 : 0; } if (stoji) window.LedStena?.ustavi(true); };
  { const cv = $('.led', kaj), v = () => $('.crke__v', kaj); Led(cv, { okno: okno(cv, v, [5, 7]), vrste: () => poti(v()), programi: [1, 2, 3, 4], ozadje: 0, mirniCas: 1 }).then(s => { if (!s) return; kajLed = s; kaj.classList.add('sveti'); s.luc = [0, 0, 0, 0]; del = -1; kajKorak(); if (mir.matches) { s.luc = [1, 1, 1, 1]; s.risi(); } }); }

  { // noga: logotip
    const n = $('.noga'), cv = $('.led', n); Led(cv, { okno: okno(cv, () => $('.noga__logo', n), [4, 6]), vrste: () => poti($('.noga__led', n)), izrez: .5, odmik: .02, ozadje: 0, mirniCas: 3, sredina: [.12, .4] }).then(s => { if (s) n.classList.add('sveti'); });
  }

  // vstopnica se natisne ob drsenju, na računalniku se nagne za miško
  const vst = $('.vst'), nasl = $('.nasl');
  const vstKorak = () => { if (mir.matches) return; const r = $('.nasl__okno').getBoundingClientRect(), p = omeji((innerHeight * .98 - r.top) / (innerHeight * .60)); vst.style.setProperty('--p', p.toFixed(4)); };
  if (!mir.matches && matchMedia('(hover:hover)').matches) nasl.addEventListener('pointermove', e => { const r = nasl.getBoundingClientRect(); vst.style.setProperty('--ry', ((e.clientX - r.left) / r.width - .5) * 7 + 'deg'); vst.style.setProperty('--rx', -((e.clientY - r.top) / r.height - .5) * 4 + 'deg'); });

  // tipkovnica: gumb na vstopnici ne sme biti izbran, dokler je vstopnica še v reži
  nasl.addEventListener('focusin', e => { if (!e.target.closest('.vst') || !e.target.matches(':focus-visible') || parseFloat(vst.style.getPropertyValue('--p') || 1) >= 1) return; vst.style.setProperty('--p', 1); $('.nasl__okno').scrollIntoView({ block: 'end', behavior: 'instant' }); });

  // listi serij, telefon, klepet
  const tel = $('.tel'); if (!mir.matches) tel.classList.add('zaprt'); tel.addEventListener('click', () => tel.classList.toggle('zaprt'));
  const vidnost = new IntersectionObserver(l => l.forEach(e => { const v = e.intersectionRatio > .5; e.target.classList.toggle('tu', v || mir.matches); if (e.target.classList.contains('quickie') && !mir.matches) tel.classList.toggle('zaprt', !v); }), { threshold: [0, .5, .51, .8] });
  $$('.list').forEach(l => vidnost.observe(l));
  const mehur = new IntersectionObserver(l => l.forEach(e => { if (e.isIntersecting) { e.target.classList.add('tu'); mehur.unobserve(e.target); } }), { rootMargin: '0px 0px -8% 0px' }); $$('.klepet>*').forEach(e => mehur.observe(e));

  // pravi posnetek: naloži se šele, ko je blizu, in teče samo, ko se vidi (ne pri varčevanju s podatki ali manj gibanja)
  const film = $('.film'), fv = $('video', film), fg = $('.film__g', film), hoceSam = !(mir.matches || (navigator.connection && navigator.connection.saveData)); let fRocno = null, fVid = null, fCel = false;
  const fHoce = () => fRocno ?? hoceSam;
  const filmNastavi = () => { const h = fHoce(); film.classList.toggle('stoji', !h); fg.setAttribute('aria-label', h ? fg.dataset.ustavi : fg.dataset.predvajaj); if (fVid && h) { if (!fv.src) fv.src = innerWidth > innerHeight ? fv.dataset.lezece : fv.dataset.pokoncno; fv.play().catch(() => { }); } else fv.pause(); };
  const filmKorak = () => { const r = film.getBoundingClientRect(), n = film.nextElementSibling, v = r.top < innerHeight * 1.5 && r.bottom > 0 && !(n && n.getBoundingClientRect().top < 2); if (v !== fVid) { fVid = v; filmNastavi(); } };
  // iPhone predvaja samo s strežnika, ki pošilja datoteko po delih; outly.si to dela, predogled veje (pages.dev) ne: tam se prenese cel posnetek
  fv.addEventListener('error', async () => { if (fCel || !fv.src) return; fCel = true; try { const r = await fetch(fv.src); if (!r.ok) return; fv.src = URL.createObjectURL(await r.blob()); if (fVid && fHoce()) fv.play().catch(() => { }); } catch { /* ostane slika */ } });
  fv.addEventListener('playing', () => film.classList.add('tece')); fg.addEventListener('click', () => { fRocno = !fHoce(); filmNastavi(); });

  // gumb na prvem zaslonu ustavi vse, kar se giblje samo: LED, risbe, posnetek in zemljevid.
  // »?.«: med objavo se za nekaj sekund stara stran (brez gumba) lahko pomesa z novo kodo, ostalo mora delati naprej
  const gib = $('.prvi__g'); gib?.addEventListener('click', () => { stoji = !stoji; k.classList.toggle('miruje', stoji); gib.setAttribute('aria-label', stoji ? gib.dataset.zazeni : gib.dataset.ustavi); window.LedStena?.ustavi(stoji); fRocno = stoji ? false : null; filmNastavi(); if (partV && !stoji) partZazeni(); });

  // zemljevid: ljudje pridejo po cestah do enega prostora
  const part = $('.part'), karta = $('.part__karta'), pcv = $('canvas', karta), px = pcv.getContext('2d'), SRED = [880, 700];
  const ceste = $$('.cesta', karta).slice(0, 9).map(c => { const L = c.getTotalLength(); return Array.from({ length: 91 }, (_, i) => { const q = c.getPointAtLength(L * (1 - i / 90)); return [q.x, q.y]; }).concat([SRED]); });
  const ST = 170, ljudje = Array.from({ length: ST }, (_, i) => ({ c: i % 9, v: .125 + (i * 37 % 41) / 620, z: (i * 61 % ST) / ST, r: 30 + Math.sqrt(i % 97 + 1) * 11.5, k: i * 2.39996, s: (i * 17 % 11 - 5) * 1.25, m: i % 4 === 0 }));
  let pw = 0, ph = 0, pm = 1, partV = false, partT = 0, partP = 0;
  const partMeri = () => { pw = karta.clientWidth; ph = karta.clientHeight; const d = Math.min(2, devicePixelRatio || 1, Math.max(1, Math.sqrt(3e6 / (pw * ph || 1)))); pcv.width = pw * d; pcv.height = ph * d; px.setTransform(d, 0, 0, d, 0, 0); pm = Math.max(pw / 1800, ph / 1350); const [x, y] = naZaslon(SRED); $('.zebljicek').style.transform = `translate(${x}px,${y}px)`; if (mir.matches || stoji) { partP = 1; partRisi(0); } };
  const naZaslon = ([x, y]) => [(x - 900) * pm + pw / 2, (y - 675) * pm + ph / 2];
  // vsak pride po svoji cesti, nekaj časa stoji v gneči ob prostoru, nato pride nov
  const partRisi = dt => {
    partT += dt; px.clearRect(0, 0, pw, ph); const n = Math.round(ST * (.45 + .55 * partP)), r = pw < 700 ? 2.4 : 3.3, CIK = 2.3;
    for (let i = 0; i < n; i++) {
      const l = ljudje[i], q = (partT * l.v + l.z * CIK) % CIK, u = Math.min(1, q) * 91, a = Math.floor(u), b = Math.min(91, a + 1), f = u - a, p = ceste[l.c]; let x = p[a][0] + (p[b][0] - p[a][0]) * f + l.s, y = p[a][1] + (p[b][1] - p[a][1]) * f + l.s;
      const z = omeji((q - .84) / .18); if (z > 0) { const e = z * z * (3 - 2 * z); x += (SRED[0] + Math.cos(l.k) * l.r - x) * e; y += (SRED[1] + Math.sin(l.k) * l.r - Math.abs(Math.sin(partT * 6.5 + i)) * 5 * e - y) * e; }
      const [sx, sy] = naZaslon([x, y]), vid = omeji(q * 12) * omeji((CIK - q) * 9); px.fillStyle = '#4C76FF'; px.globalAlpha = .20 * vid; px.beginPath(); px.arc(sx, sy, r * 3.1, 0, 7); px.fill(); px.fillStyle = l.m ? '#FFFFFF' : '#A9BDFF'; px.globalAlpha = vid; px.beginPath(); px.arc(sx, sy, r, 0, 7); px.fill();
    }
  };
  let pz = 0, pr = 0; const partZanka = t => { if (!partV || stoji || document.hidden || mir.matches) return; partRisi(Math.min(.05, Math.max(0, (t - pz) / 1000))); pz = t; pr = requestAnimationFrame(partZanka); };
  const partZazeni = () => { cancelAnimationFrame(pr); pz = performance.now(); pr = requestAnimationFrame(partZanka); };
  new IntersectionObserver(([e]) => { const p = partV; partV = e.isIntersecting; if (mir.matches || stoji) { partP = 1; partRisi(0); } else if (partV && !p) partZazeni(); }).observe(part);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && partV && !mir.matches) partZazeni(); });
  mir.addEventListener('change', () => { del = -1; fVid = null; if (mir.matches) { partP = 1; partRisi(0); } else if (partV) partZazeni(); osvezi(); });

  // drsenje
  const prvi = $('.prvi'); let caka = false; const osvezi = () => { caka = false; const y = scrollY, d = y - prejY; if (Math.abs(d) > 6) { glava.classList.toggle('skrij', sidro || (d > 0 && y > 90)); prejY = y; } glava.classList.toggle('dol', y > innerHeight * .75); const zas = omeji(y / innerHeight); prvi.style.setProperty('--zas', mir.matches ? 0 : zas.toFixed(3)); prvi.classList.toggle('umik', zas > (mir.matches ? .6 : .34)); vstKorak(); kajKorak(); filmKorak(); const r = part.getBoundingClientRect(); partP = omeji((innerHeight - r.top) / innerHeight); };
  addEventListener('scroll', () => { if (!caka) { caka = true; requestAnimationFrame(osvezi); } }, { passive: true });
  new ResizeObserver(partMeri).observe(karta); addEventListener('resize', osvezi); document.addEventListener('outly-stanje', osvezi); partMeri(); osvezi();
})();
