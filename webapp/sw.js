/* Service worker spletne aplikacije (faza 5). Streze se z /webapp/sw.js, velja za /app/ (glava Service-Worker-Allowed
   v _headers). Namen: namestljiva PWA in lupina, ki se odpre tudi brez povezave.
   - Navigacija pod /app/: vedno lupina /app/ (omrezje najprej, ob izpadu shranjena). Tako globoka povezava
     (/app/event/12) ne gre cez korensko index.html in vstop.js.
   - /webapp/* (koda brez razlicice v imenu): omrezje najprej MIMO predpomnilnika brskalnika (cache: "no-cache"),
     shranjeno samo ob izpadu ali ce omrezje ne odgovori v 6 s (viseca povezava). Cena meje (pregled #396 S-5): na pocasni
     povezavi takoj po objavi lahko del kode te seje pride iz shrambe (prejsnja razlicica); ce to podre povezovanje modulov,
     zagon.js zazene stran iz shrambe, sicer tece mesano do naslednjega zagona (krog "shrani" shrambo uskladi). Izjema: zagon iz shrambe (zagon.js, ko je stran pomesana zaradi
     slabega signala) - takrat vsa nasa koda te strani iz shrambe.
   - /vendor/*, pisave, ikone (razlicica v imenu / se ne spreminjajo): shranjeno najprej.
   - API (backend, Supabase, Cloudinary), vstopnice, ploscice zemljevida: NE prestrezamo (vedno sveze, kot iOS). */
const RAZLICICA = "outly-app-18";   // ob dvigu uskladi tudi webapp/porocilo.js
const LUPINA = "/app/";
/* Staticni graf uvozov main.js (vsi moduli, ki jih aplikacija nalozi ob zagonu). Generira ga webapp/orodja/predhodno-nalaganje.mjs
   (isti izracun kot <link rel="modulepreload"> v app/index.html; `... --preveri` pade, ce se razideta). Brez tega bi po objavi
   nova razlicica predpomnilnika imela samo rocni seznam spodaj, aplikacija pa se brez povezave ne bi odprla. */
/* graf:zacetek (generira webapp/orodja/predhodno-nalaganje.mjs - isti izracun kot modulepreload v app/index.html) */
const GRAF = [
  "/webapp/js/main.js",
  "/webapp/js/lib.js",
  "/vendor/preact-10.29.8.module.js",
  "/vendor/preact-hooks-10.29.8.module.js",
  "/vendor/htm-3.1.1.module.js",
  "/webapp/js/i18n.js",
  "/webapp/js/store.js",
  "/webapp/js/usmerjanje.js",
  "/webapp/js/seja.js",
  "/webapp/js/supabase.js",
  "/webapp/js/posel.js",
  "/webapp/js/api.js",
  "/webapp/js/napake.js",
  "/webapp/js/oblika.js",
  "/webapp/js/nastavitve.js",
  "/webapp/js/ui.js",
  "/webapp/js/ikone.js",
  "/webapp/js/views/home.js",
  "/webapp/js/podatki.js",
  "/webapp/js/lokacija.js",
  "/webapp/js/views/prijatelji.js",
  "/webapp/js/views/obvestila.js",
  "/webapp/js/views/kmalu.js",
  "/webapp/js/views/filtri.js",
  "/webapp/js/views/search.js",
  "/webapp/js/views/event.js",
  "/webapp/js/views/nakup.js",
  "/webapp/js/qr.js",
  "/webapp/js/stripe.js",
  "/webapp/js/pogoji.js",
  "/webapp/js/views/nakup-gost.js",
  "/webapp/js/gost.js",
  "/webapp/js/views/zemljevid.js",
  "/webapp/js/karta.js",
  "/webapp/js/views/club.js",
  "/webapp/js/views/zloraba-gumb.js",
  "/webapp/js/views/seznami.js",
  "/webapp/js/pwa.js",
  "/webapp/js/vgrajen.js",
  "/webapp/js/namig-aplikacije.js"
];
/* graf:konec */
const JEDRO = [...new Set([
  LUPINA, "/webapp/app.css", "/webapp/apex.js", "/webapp/zagon.js", "/webapp/porocilo.js", "/webapp/js/main.js", "/webapp/manifest.webmanifest",
  "/vendor/preact-10.29.8.module.js", "/vendor/preact-hooks-10.29.8.module.js", "/vendor/htm-3.1.1.module.js",
  "/vendor/qrcode-generator-2.0.4.mjs",
  // Skener vstopnic mora delati tudi, ce se stran odpre brez povezave (issue outly-backend#86): njegova koda in knjiznici
  // (jsQR za branje kode; noble-ed25519 za preverjanje podpisa v brskalnikih brez WebCrypto Ed25519) so vnaprej v predpomnilniku.
  // Seznam vstopnic NI tu: API odgovorov SW ne predpomni, seznam hrani skener sam (IndexedDB, webapp/js/sken/shramba.js).
  "/webapp/js/views/posel-skener.js", "/webapp/js/sken/motor.js", "/webapp/js/sken/okno.js", "/webapp/js/sken/podpis.js", "/webapp/js/sken/shramba.js", "/webapp/js/sken/zadrzek.js", "/webapp/js/sken/zavrnjeni.js", "/webapp/js/vip.js",
  "/vendor/jsqr-1.4.0.mjs", "/vendor/noble-ed25519-3.2.0.mjs", "/webapp/js/sken/jsqr-delavec.js",
  "/webapp/js/i18n-sl.js",   // slovenski prevodi (nalozijo se leno, a brez njih bi slovenski vratar brez povezave videl angleske napise)
  "/vendor/supabase-2.115.0.js", "/supabase-config.js", "/seja-fetch.js",
  "/assets/fonts/inter-latin-wght-normal.woff2", "/assets/fonts/inter-latin-ext-wght-normal.woff2",
  "/assets/icon-192.png", "/assets/icon-512.png",
  ...GRAF
])];

/* Namestitev: vse ali nic (kot addAll), a z istim filtrom kot drugje - HTML (Cloudflare za neznano pot vrne index.html
   s 200) nikoli pod kljucem JS. Ce kaksna datoteka manjka ali pade, namestitev pade in ostane prejsnji SW. */
self.addEventListener("install", e => {
  e.waitUntil(Promise.all(JEDRO.map(u => fetch(u, { cache: "no-cache" }).then(odg => {
    if (!odg.ok || !pravaVsebina(u, odg)) throw new Error("JEDRO: " + u);
    return [u, odg];
  }))).then(sveze => caches.open(RAZLICICA).then(c => Promise.all(sveze.map(([u, odg]) => c.put(u, odg)))))
    .then(() => self.skipWaiting()));
});

self.addEventListener("activate", e => {
  e.waitUntil(caches.keys()
    .then(k => Promise.all(k.filter(x => x.startsWith("outly-app-") && x !== RAZLICICA).map(x => caches.delete(x))))
    .then(() => self.clients.claim()));
});

/* Stran po nalaganju poslje seznam modulov, ki jih je nalozila (brez builda seznama ne poznamo vnaprej).
   - NASA KODA (/webapp/*, /supabase-config.js, lupina /app/ - brez razlicice v imenu): VSE, kar je v predpomnilniku, v JEDRU
     ali na seznamu strani, preverimo pri strezniku (pogojno, ETag -> 304) in zamenjamo VSE ALI NIC. Zakaj: fetch strani
     sproti shrani samo module, ki jih je nalozila (npr. domaca stran: svez oblika.js), skener pa bi ostal star -> brez
     mreze "does not provide an export named" in skener ne dela (pregled PR #76, objava brez dviga RAZLICICA).
     Ce kaksen prenos pade (izpad mreze), ne zapisemo nicesar: ostane prejsnja, med seboj skladna kopija.
   - Ostalo (/vendor/*, pisave, ikone - razlicica v imenu): samo manjkajoce (samopopravilo, npr. po starem zagon.js,
     ki je ob "Osvezi" pobrisal ves predpomnilnik). */
const jeNasaKoda = p => p.startsWith("/webapp/") || p === "/supabase-config.js" || p === "/seja-fetch.js" || p === LUPINA;

/* Zagon iz shrambe (Sentry OUTLY-WEBAPP-A, 6. 11. 2026; OUTLY-WEBAPP-7, 26. 10.): pri slabem signalu del nase kode pride z
   omrezja (nova objava), del pa iz shrambe (omrezje ga ni dalo - stara razlicica) -> "does not provide an export named" in
   aplikacija se ne zazene; osvezitev strani da isto mesanico (zagon.js je to 3x zapored ponovil na istem telefonu).
   Shramba je med seboj skladna (namestitev in osveziShrambo: vse ali nic). Zato zagon.js v tem primeru prosi za zagon IZ
   SHRAMBE: naslednja navigacija pod /app/ (v 15 s) in vsa nasa koda, ki jo ta stran nalozi, gre najprej iz shrambe.
   Aplikacija se zazene v prejsnji razlicici; novo nalozi prvi naslednji zagon z delujocim omrezjem. */
const IZ_SHRAMBE_MS = 15000;
/* Najdaljse cakanje na omrezje za naso kodo, ce je kopija v shrambi (viseca povezava, outly-backend#396). Lupina ima 4 s;
   koda vec, ker je modulov ~40 in pri pocasnem, a delujocem omrezju ne zelimo po nepotrebnem v prejsnjo razlicico. */
const MEJA_KODE_MS = 6000;
let izShrambeDo = 0;
const straniIzShrambe = new Set();   // clientId strani, ki tecejo iz shrambe (samo v pomnilniku SW - po ugasnitvi SW navaden nacin)
async function pripraviZagonIzShrambe(e) {
  let ok = false;
  try {
    // Samo ce je v shrambi VSA nasa koda za zagon - sicer bi stran spet dobila mesanico (manjkajoce z omrezja).
    const c = await caches.open(RAZLICICA);
    ok = (await Promise.all(JEDRO.filter(jeNasaKoda).map(p => c.match(p)))).every(Boolean);
  } catch { ok = false; }
  if (ok) izShrambeDo = Date.now() + IZ_SHRAMBE_MS;
  if (e.ports && e.ports[0]) e.ports[0].postMessage({ ok });
}
/* Odgovor iz shrambe, ker ga omrezje ni dalo: z oznako, da zagon.js ve, da navadna osvezitev ne bo pomagala. */
const oznaciIzShrambe = odg => {
  const glave = new Headers(odg.headers);
  glave.set("X-Outly-Shramba", "1");
  return new Response(odg.body, { status: odg.status, statusText: odg.statusText, headers: glave });
};

let osvezujem = null;   // vec sporocil hkrati (vec zavihkov) -> en sam krog
self.addEventListener("message", e => {
  const d = e.data || {};
  if (d.tip === "iz-shrambe") { e.waitUntil(pripraviZagonIzShrambe(e)); return; }
  if (d.tip !== "shrani" || !Array.isArray(d.poti)) return;
  // Stran, ki tece iz shrambe, je ne osvezuje: njeni leno nalozeni zasloni bi sicer prisli iz nove razlicice ob starih modulih.
  // Shrambo osvezi naslednji navaden zagon.
  if (e.source && straniIzShrambe.has(e.source.id)) return;
  const odStrani = d.poti.filter(p => typeof p === "string" && /^\/(webapp|vendor)\/[\w./-]+$/.test(p) && !p.includes(".."));
  if (!osvezujem) osvezujem = osveziShrambo(odStrani).catch(() => {}).then(() => { osvezujem = null; });   // tudi ob preteku
  e.waitUntil(osvezujem);
});
/* Casovna meja kroga (pregled PR #76, N-7): viseca zahteva pri slabem signalu ne sme drzati kroga do ugasnitve SW.
   Ob preteku krog opusti BREZ zapisa nase kode (ostane prejsnja skladna kopija). */
const MEJA_KROGA_MS = 20000;
async function osveziShrambo(odStrani) {
  const prekini = new AbortController();
  const t = setTimeout(() => prekini.abort(), MEJA_KROGA_MS);
  try { await krogShrambe(odStrani, prekini.signal); } finally { clearTimeout(t); }
}
async function krogShrambe(odStrani, signal) {
  const c = await caches.open(RAZLICICA);
  const shranjene = (await c.keys()).map(r => new URL(r.url).pathname);
  const vse = [...new Set([...JEDRO, ...odStrani, ...shranjene])];
  const nasa = vse.filter(jeNasaKoda), tuje = vse.filter(p => !jeNasaKoda(p));
  // Ostalo: samo manjkajoce, vsako zase (razlicica v imenu - mesanja ni).
  const zaTuje = Promise.all(tuje.map(p => c.match(p).then(z => z || fetch(p, { cache: "no-cache", signal })
    .then(odg => { if (odg.ok && pravaVsebina(p, odg)) return c.put(p, odg); }).catch(() => {}))));
  // Nasa koda: vse ali nic. Vnos, ki ga streznik nima vec (HTML/404) in ni v JEDRU, preskocimo (ostane, ne podre kroga).
  // Telo preberemo v pomnilnik PRED zapisom: ce krog pretece (signal), ne zapisemo nicesar - tudi ne dela.
  const sveze = await Promise.all(nasa.map(p => fetch(p, { cache: "no-cache", credentials: "same-origin", signal }).then(async odg => {
    if (odg.ok && pravaVsebina(p, odg)) return [p, new Response(await odg.arrayBuffer(), { status: odg.status, statusText: odg.statusText, headers: odg.headers })];
    if (JEDRO.includes(p) || odStrani.includes(p)) throw new Error("ni sveze kopije: " + p);
    return null;
  })));
  if (signal.aborted) throw new Error("cas");
  await Promise.all(sveze.filter(Boolean).map(([p, odg]) => c.put(p, odg)));
  await zaTuje;
}

/* Shrani samo pravo datoteko: Cloudflare za neznano pot vrne korensko index.html s 200 - HTML pod kljucem JS bi
   (pri /vendor/ "shranjeno najprej") ostal za vedno. HTML je dovoljen samo za lupino. */
const pravaVsebina = (kljuc, odg) => {
  const tip = (odg.headers.get("content-type") || "").toLowerCase();
  return kljuc === LUPINA ? tip.includes("text/html") : !tip.includes("text/html");
};
/* Nasa koda (jeNasaKoda), ki je ze shranjena, se tu NE prepise: sicer bi domaca stran po objavi shranila svez oblika.js,
   skener pa ostal star (mesanica brez mreze). Obstojece vnose nase kode zamenja samo osveziShrambo (vse ali nic);
   tu dodamo le se neshranjene (npr. leno nalozen zaslon). */
const shraniOdgovor = (e, kljuc, odg) => {
  if (odg && odg.ok && odg.type === "basic" && pravaVsebina(kljuc, odg)) {
    const kopija = odg.clone();
    e.waitUntil(caches.open(RAZLICICA).then(c => (jeNasaKoda(kljuc) ? c.match(kljuc) : Promise.resolve(null))
      .then(ze => ze ? null : c.put(kljuc, kopija))).catch(() => {}));
  }
  return odg;
};
/* Pri slabem signalu (povezava je, podatki ne tecejo) po 4 s raje shranjena lupina. */
const zOmejitvijo = (obljuba, ms) => new Promise((ok, napaka) => {
  const t = setTimeout(() => napaka(new Error("cas")), ms);
  obljuba.then(v => { clearTimeout(t); ok(v); }, err => { clearTimeout(t); napaka(err); });
});

self.addEventListener("fetch", e => {
  const r = e.request;
  if (r.method !== "GET") return;
  const url = new URL(r.url);
  if (url.origin !== self.location.origin) return;

  if (r.mode === "navigate") {
    if (!url.pathname.startsWith("/app/")) return;
    if (izShrambeDo > Date.now()) {   // zagon iz shrambe (zgoraj): lupina in vsa nasa koda te strani iz shrambe
      izShrambeDo = 0;
      if (e.resultingClientId) {
        straniIzShrambe.add(e.resultingClientId);
        if (straniIzShrambe.size > 20) straniIzShrambe.delete(straniIzShrambe.values().next().value);
      }
      e.respondWith(caches.match(LUPINA).then(z => z || fetch(LUPINA, { cache: "no-cache", credentials: "same-origin" })));
      return;
    }
    const omrezje = fetch(LUPINA, { cache: "no-cache", credentials: "same-origin" });
    e.respondWith(caches.match(LUPINA).then(shranjena => zOmejitvijo(omrezje, shranjena ? 4000 : 60000)
      .then(odg => (odg.ok ? shraniOdgovor(e, LUPINA, odg) : shranjena || odg))
      .catch(() => shranjena || omrezje.catch(() => Response.error()))));
    return;
  }
  const p = url.pathname;
  if (p.startsWith("/webapp/") || p === "/supabase-config.js" || p === "/seja-fetch.js") {
    // cache: "no-cache": vedno preveri pri strezniku (ETag -> 304). Cloudflare doda max-age=14400 in brez tega bi
    // brskalnik 4 ure po objavi dajal stare module poleg novih (29. 9. 2026: aplikacija obvisela na vrtavki).
    if (straniIzShrambe.has(e.clientId)) {
      e.respondWith(caches.match(p).then(z => z || fetch(new Request(r, { cache: "no-cache" }))));
      return;
    }
    // Viseca povezava (outly-backend#396: signal je, podatki ne tecejo): ce imamo kopijo, po MEJA_KODE_MS raje ta (z oznako
    // X-Outly-Shramba -> zagon.js zazene stran iz shrambe, ce je nastala mesanica). Velja tudi za glavo strani (zagon.js,
    // app.css), leno nalozene zaslone in skener. Omrezno zahtevo ob preteku PREKINEMO, pozen odgovor zavrzemo (body.cancel).
    // Brez kopije cakamo omrezje (druge moznosti ni). Shrambo beremo sele ob napaki ali preteku meje.
    const prekini = new AbortController();
    const omrezje = fetch(new Request(r, { cache: "no-cache", signal: prekini.signal })).then(odg => shraniOdgovor(e, p, odg));
    const izShrambe = () => caches.match(p).then(z => (z ? oznaciIzShrambe(z) : null));
    e.respondWith(new Promise(ok => {
      let koncano = false;
      const vrni = odg => { if (koncano) return false; koncano = true; clearTimeout(t); ok(odg); return true; };
      const t = setTimeout(() => izShrambe().then(z => { if (z && vrni(z)) prekini.abort(); }).catch(() => {}), MEJA_KODE_MS);
      omrezje.then(odg => { if (!vrni(odg) && odg.body) odg.body.cancel().catch(() => {}); },
        () => izShrambe().then(z => vrni(z || Response.error()), () => vrni(Response.error())));
    }));
    return;
  }
  if (p.startsWith("/vendor/") || p.startsWith("/assets/fonts/") || /^\/assets\/icon-\d+\.png$/.test(p)) {
    e.respondWith(caches.match(p).then(z => z || fetch(r).then(odg => shraniOdgovor(e, p, odg))));
  }
});
