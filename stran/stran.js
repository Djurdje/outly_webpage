/* Gibanje na domaci strani in podstraneh: glava in meni, gumb za ustavitev, telefon in posnetek QUICKIE ter skupna zanka za risbe
   (zemljevid.js, plakati.js, klub.js). Vse je dodatek: brez tega skripta so vsebina in povezave enake, gumbi, ki ga rabijo, pa skriti.
   »?.« in preverbe: med objavo se za nekaj sekund stara stran lahko pomesa z novo kodo, ostalo mora delati naprej. */
(() => {
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const k = document.documentElement, mir = matchMedia('(prefers-reduced-motion: reduce)');
  k.classList.add('zivo'); let stoji = false; const risbe = [];

  /* Skupna zanka: canvas v velikosti okvirja, ki se rise samo, ko se vidi in se sme gibati. risba(okvir, { meri(w, h), risi(px, dt) });
     dt = 0 pomeni en sam mirujoc kadar. Vrne { osvezi } za risanje na zahtevo (npr. premik prsta pri ustavljenem gibanju). */
  window.OutlyRisba = (okvir, { meri, risi }) => {
    const cv = $('canvas', okvir), px = cv?.getContext('2d'); if (!px) return null;
    let vid = false, prej = 0, id = 0, w = 0, h = 0;
    const tece = () => vid && !stoji && !mir.matches && !document.hidden;
    const kadar = dt => { if (!w || !h) return; px.clearRect(0, 0, w, h); risi(px, dt); };
    const zanka = t => { if (!tece()) return; kadar(Math.min(.05, Math.max(0, (t - prej) / 1000))); prej = t; id = requestAnimationFrame(zanka); };
    const zazeni = () => { cancelAnimationFrame(id); if (!tece()) return; prej = performance.now(); id = requestAnimationFrame(zanka); };
    new ResizeObserver(() => { w = okvir.clientWidth; h = okvir.clientHeight; if (!w || !h) return; const d = Math.min(2, devicePixelRatio || 1, Math.max(1, Math.sqrt(3e6 / (w * h)))); cv.width = Math.round(w * d); cv.height = Math.round(h * d); px.setTransform(d, 0, 0, d, 0, 0); meri(w, h); kadar(0); }).observe(okvir);
    new IntersectionObserver(l => { vid = l.at(-1).isIntersecting; if (vid && !tece()) kadar(0); zazeni(); }).observe(okvir);
    const r = { zazeni, osvezi: () => { if (!tece()) kadar(0); } }; risbe.push(r); return r;
  };
  const vseRisbe = () => risbe.forEach(r => { r.osvezi(); r.zazeni(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) vseRisbe(); });

  // glava in meni
  const glava = $('.glava'), meni = $('.meni');
  $('.glava__meni')?.addEventListener('click', () => meni.showModal());
  $('.meni__zapri')?.addEventListener('click', () => meni.close());
  $$('.meni a').forEach(a => a.addEventListener('click', () => meni.close()));   // povezava lahko vodi na razdelek iste strani
  matchMedia('(min-width:1001px)').addEventListener('change', e => { if (e.matches && meni?.open) meni.close(); });

  // telefon QUICKIE se odpre, ko pride na zaslon, in ob kliku
  const telefon = $('.quickie .tel'); if (telefon) { if (!mir.matches) telefon.classList.add('zaprt'); telefon.addEventListener('click', () => telefon.classList.toggle('zaprt')); }
  const vidnost = new IntersectionObserver(l => l.forEach(e => { const v = e.intersectionRatio > .5; e.target.classList.toggle('tu', v || mir.matches); if (e.target.classList.contains('quickie') && !mir.matches) telefon?.classList.toggle('zaprt', !v); }), { threshold: [0, .5, .51, .8] });
  $$('.list').forEach(l => vidnost.observe(l));

  // pravi posnetek: nalozi se sele, ko je blizu, in tece samo, ko se vidi (ne pri varcevanju s podatki ali manj gibanja)
  const film = $('.film'), fv = film && $('video', film), fg = film && $('.film__g', film), hoceSam = !(mir.matches || (navigator.connection && navigator.connection.saveData)); let fRocno = null, fVid = null, fCel = false;
  const fHoce = () => fRocno ?? hoceSam;
  const filmNastavi = () => { if (!fv || !fg) return; const h = fHoce(); film.classList.toggle('stoji', !h); fg.setAttribute('aria-label', h ? fg.dataset.ustavi : fg.dataset.predvajaj); if (fVid && h) { if (!fv.src) fv.src = innerWidth > innerHeight ? fv.dataset.lezece : fv.dataset.pokoncno; fv.play().catch(() => { }); } else fv.pause(); };
  const filmKorak = () => { if (!film) return; const r = film.getBoundingClientRect(), v = r.top < innerHeight * 1.5 && r.bottom > 0; if (v !== fVid) { fVid = v; filmNastavi(); } };
  // iPhone predvaja samo s streznika, ki posilja datoteko po delih; outly.si to dela, predogled veje (pages.dev) ne: tam se prenese cel posnetek
  fv?.addEventListener('error', async () => { if (fCel || !fv.src) return; fCel = true; try { const r = await fetch(fv.src); if (!r.ok) return; fv.src = URL.createObjectURL(await r.blob()); if (fVid && fHoce()) fv.play().catch(() => { }); } catch { /* ostane slika */ } });
  fv?.addEventListener('playing', () => film.classList.add('tece')); fg?.addEventListener('click', () => { fRocno = !fHoce(); filmNastavi(); });

  // gumb ustavi vse, kar se giblje samo: risbe, QUICKIE in posnetek
  $$('.gib').forEach(g => g.addEventListener('click', () => {
    stoji = !stoji; k.classList.toggle('miruje', stoji); $$('.gib').forEach(x => x.setAttribute('aria-label', stoji ? x.dataset.zazeni : x.dataset.ustavi));
    fRocno = stoji ? false : null; filmNastavi(); vseRisbe();
  }));
  mir.addEventListener('change', () => { fVid = null; filmKorak(); vseRisbe(); });

  let caka = false; const osvezi = () => { caka = false; glava?.classList.toggle('dol', scrollY > 24); filmKorak(); };
  addEventListener('scroll', () => { if (!caka) { caka = true; requestAnimationFrame(osvezi); } }, { passive: true }); addEventListener('resize', osvezi); osvezi();
})();
