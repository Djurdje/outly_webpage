# outly.si — navodila za agente

Statična spletna stran (HTML/CSS/JS, brez ogrodja, brez builda). Odgovarjaj v slovenščini, kratko.
Skupni možgani projekta so v repozitoriju `outly-backend`: `docs/DECISIONS.md`, `docs/STATE.md`, `docs/ARCHITECTURE.md` —
preberi jih (ali zahtevaj njihovo vsebino), preden spreminjaš karkoli, kar se dotika računov, točk ali backenda.

## Produkcija

- Veja `main` = produkcija. **Cloudflare Pages objavi vsak merge v main v ~1 min** (projekt `outly-webpage`, brez builda,
  streže vse datoteke iz repozitorija; čisti URL-ji: `/Creator`, `/confirm`, `/terms`, `/privacy`, `/privacy-app`).
- Zato: nikoli ne potiskaj v `main` — veja + PR, pregled (`qa-splet`), nato **PR sam mergaj** (squash; orodje: skill `pr-prek-rest-api` v outly-hq;
  odločeno 16. 9. 2026, človeka vmes ni). Po objavi (~1 min) preveri `https://outly.si` (200) in spremenjene strani v brskalniku;
  CDN cache do 10 min. Če je kaj narobe, takoj revert PR + merge.
- Izjema: pravni dokumenti (`terms.html`, `privacy*.html`) in Supabase SQL, ki briše podatke – to čaka Martinov DA.
- **Oznaka `odobril-martin`** (workflow `Zascita`, od 1. 10. 2026): PR, ki spremeni `.github/workflows/**`, `CLAUDE.md`,
  `.claude/**`, `_headers`, `_redirects`, `terms.html` ali `privacy*.html`, pade brez te oznake. Oznako doda **Martin**;
  agent si je ne sme dodati sam. Rdeč `Zascita` = ne mergaj, povej Martinu, kaj v PR-ju je občutljivo, in počakaj.
- Ker se streže vse iz repa, **v repo ne sme nič internega ali občutljivega** (`_redirects` skriva `CLAUDE.md`, `.claude/` in `.github/`).

## Kaj je kje

```
index.html, sl.html                   DOMACA STRAN outly.si (/ anglesko, /sl slovensko) in podstrani {quickie,team,tickets}.html ter
sl/{quickie,ekipa,vstopnice}.html     slovenske podstrani. VSE GENERIRANO - ne urejaj rocno; vir je stran/vir/, glej razdelek spodaj
stran/                                koda teh strani: vhod.js (stare povezave), dogodek.js (naslednji dogodek iz GET /events), stran.js (meni, skupna
                                      zanka OutlyRisba, posnetek), zemljevid.js, plakati.js (skriti plakati), prostor.js, klub.js (noga), slog.css, pisave/, slike/, video/
stran/vir/                            osnova.html (glava, meni, noga), strani/ (vsebina strani), deli/ (risbe in skupni kosi), besedilo.json (besedila sl/en),
                                      serije.json (serije dogodkov), ekipa.json (ljudje), logotipi.json (s kom sodelujemo), zgradi.mjs (zgradi vse), test.mjs
about.html / styles.css / script.js   stran aplikacije (/about, brez povezave z domace strani) + waitlist + "How it works"; kmalu.js = klubi "Coming soon"
navodila.html, support.html           navodila in podpora; placilo.html / placilo.js = povratek iz Stripe Checkouta
seja-fetch.js                         varovalo seje Supabase pred napacno odjavo (skupno za /about in /app)
waitlist.js                           prijava na waitlist (Supabase RPC join_waitlist, ?ref=KODA -> localStorage outly_ref)
auth.js                               Supabase Auth (registracija, prijava, pozabljeno geslo, profil kot plosca), window.OUTLY_CLIENT
confirm.html / confirm.js             potrditev prijave (token iz maila)
Creator.html / creator.js / .css      prosnja ustvarjalca -> backend POST /creator-applications
terms.html / privacy.html / privacy-app.html / pravno.css   pravni dokumenti (spremembe samo po Martinovem DA)
supabase-config.js                    javni URL + publishable kljuc (javna, namenoma v kodi)
supabase-schema*.sql                  zgodovina SQL shem (2..18, naslednja je 19) - dokumentacija; SQL v Supabase pozene Martin
assets/                               slike, ikone, points-coin.png
assets/fonts/                         Inter (woff2, latin + latin-ext, SIL OFL) - gostimo sami, NE Google Fonts
vendor/supabase-2.115.0.js            supabase-js UMD (iz npm) - gostimo sami, NE jsDelivr; nadgradnja = nova datoteka + 4 <script>
vendor/preact-*, htm-*, qrcode-*, jsqr-*   knjiznice spletne aplikacije (ESM iz npm, licence *-LICENSE.txt); hooks: uvoz "preact" -> relativna pot
vendor/maplibre-*, protomaps-basemaps-*   zemljevid (faza 3); CSP gradnja MapLibre (delavec z nase domene)
karta/v<datum>/{slo,mesta}/           ploscice zemljevida (OSM prek Protomaps, gzip .pbf + seznam.json): slo = Slovenija z0-10,
                                      mesta = Ljubljana + Maribor z11-15. Izrez (.pmtiles) naredi workflow na veji `karta-izrez`,
                                      v ploscice ga razpakira `karta/razpakiraj.mjs`. karta/pisave/ = Noto (OFL)
CNAME, _redirects, _headers           domena, preusmeritve, glave (CSP za domaco stran in /app)

app/index.html                        SPLETNA APLIKACIJA (PWA, od 29. 9. 2026): lupina; _redirects streze vse /app/* z njo
webapp/app.css, webapp/js/            koda aplikacije (Preact + htm, ES moduli, brez builda) - NAMENOMA zunaj /app
  api.js                              EDINA pot do backenda (send, zeton, 401 -> osvezi 1x, 503 NE odjavi)
  seja.js, supabase.js                seja (Supabase, isti kljuc kot auth.js = ena prijava), GET /me, onboarding
  usmerjanje.js, main.js              URL-ji /app/... (History API), zavihki Home/Search/Map/Profile, varovala
  i18n.js, i18n-sl.js                 en (privzeto) | sl; kljuc = angleski niz (isti kot iOS Localizable.xcstrings)
  oblika.js, podatki.js, ui.js        datumi/denar/oznake (prevod APIEvent.swift), javni podatki, skupni gradniki
  views/*.js                          zasloni (en na datoteko, ime po iOS: home, event, club, search, prijava ...)
  posel.js, views/posel*.js           poslovni del (faza 4): /app/business/:klub/... - klub je v poti, vsak klic ga poslje
                                      v glavi X-Outly-Club; lastnik (vloga business) ima v Profilu klubski obraz
  views/posel-skener.js               QR skener vstopnic (kamera; vse vloge v klubu)
  pwa.js, views/namestitev.js         PWA (faza 5): registracija service workerja, "Add Outly to Home Screen"
webapp/sw.js, webapp/manifest.webmanifest   service worker (velja za /app/ prek glave Service-Worker-Allowed) in manifest
webapp/orodja/predhodno-nalaganje.mjs       generira <link rel="modulepreload"> v app/index.html (staticni uvozi main.js)

ekipa/                                DELOVNI PROSTOR EKIPE (ekipa.outly.si): samozadostna stran, svoj index.html, js/, css/, vendor/, fonts/,
                                      config.js, _headers (strogi CSP); ne uporablja kode iz webapp/ ali korena
```

## Domaca stran (/ in /sl) - posebna pravila

- Odlocitev (Martin, 28. 12. 2026): **outly.si je navadna spletna stran** (Outly organizira dogodke), aplikacija ostane na `outly.si/app`, brez nove
  domene. `/about` ostane dosegljiv (waitlist, povratek iz potrditvenih mailov), a z domace strani nanj ni povezave (`support.html`,
  `Creator.html`, `confirm.html` in /app jo se imajo).
- Strani: `/`, `/quickie`, `/team`, `/tickets` in `/sl`, `/sl/quickie`, `/sl/ekipa`, `/sl/vstopnice` (Martin 29. 12. 2026: **anglescina na korenu, slovenscina pod /sl**,
  brez preusmerjanja po jeziku brskalnika; `/en` -> `/`). Slogan »Slovenian nightlife is about to change.« ostane anglesko na obeh jezikih. Sodelovanja so razdelek
  domace strani (`#sodelovanja`, brez podstrani), dogodki prav tako (`#events`). **`/ekipa` ni prosta** - preusmeri na ekipa.outly.si.
- **Serije dogodkov so v `stran/vir/serije.json`** (Martin, 29. 12. 2026): stirje enako veliki plakati na domaci strani, vsaka razkrita serija ima svojo stran po isti predlogi
  (`strani/serija.html`). Skrita serija ima v tem javnem repozitoriju **samo stevilko risbe** (1 vrata, 2 steklo, 3 zavesa), nic drugega; pod plakatom je »?«.
  **Razkritje:** (1) plakat 3:4 kot `stran/slike/<plakat>-1086.webp` (1086 x 1448) in `-720.webp`, brez datuma na sliki; (2) v `serije.json` zamenjaj `{ "skrita": N }` z vnosom
  po vzorcu QUICKIE (`ime`, `pot`, `plakat`, `barve`, besedila `en` in `sl`; `posnetek` neobvezno; `pisava: "quickie"` samo za QUICKIE; ime nad 9 crk rabi manjsi naslov v `.uvodna h1`); (3) `zgradi.mjs` in test. Plakat, stran, barve,
  poti v `vhod.js` in glave v `_headers` nastanejo same (`_headers` rabi oznako `odobril-martin`). Ime serije mora biti v naslovu dogodka v aplikaciji: po njem ga stran najde.
- Zgradba je v `stran/vir/osnova.html` in `stran/vir/strani/`, besedilo v `stran/vir/besedilo.json` (oba jezika, isti kljuci). Po **vsaki** spremembi v
  `stran/` pozeni `node stran/vir/zgradi.mjs` (oznaka `?v=`, ker Cloudflare kodo hrani do 4 h); preverba: `--preveri`, nato test
  `node stran/vir/test.mjs` (~1 min). Slike, posnetki in pisave oznake nimajo: spremenjena datoteka = novo ime. Slika clana ekipe = vrstica v `ekipa.json`,
  logotip = vrstica v `logotipi.json` (**samo s soglasjem lastnika logotipa**; s praznim seznamom naslova in mreze ni).
  Med objavo se nekaj sekund mesata star HTML in nova koda (videno na predogledu 29. 12. 2026): nov element v `stran.js` naslovi z `?.`.
- Nova podstran = vrstica v `STRANI` v `zgradi.mjs` in `strani/<ime>.html`; poti v `stran/vhod.js` in blok v `_headers` (isti CSP) vpise ukaz sam.
- Trije skripti v `<head>` v tem vrstnem redu: `webapp/apex.js`, `webapp/vstop.js`, `stran/vhod.js`. **Nov razdelek domace strani z `id` dopisi v
  `RAZDELKI` v `stran/vhod.js`**, sicer gre povezava nanj na `/about`. Povratek iz mailov (`#access_token`, `#error`), `?ref=` in stari `#hash` gredo na `/about`.
- Videz (Martin, 29. 12. 2026): naslovi **Big Shoulders** (zamenja se na enem mestu, blok »PISAVA NASLOVOV« v `slog.css`), besedilo Inter, **pisava Quickie samo za QUICKIE**; velikosti
  pisave je pet, nove ne dodajaj; barve so vzete s plakata QUICKIE; moder gumb je samo »Open the app« (viden v glavi in brez drsenja) in nakup vstopnice; besedila kratka in konkretna,
  brez nastevanja in reklamnih fraz. Skrivnostni plakati (`plakati.js`, WebGL) ne smejo izdati imena, datuma ali kraja. Na plakatu ni besedila cez sliko, filtra ali obreza.
- Naslednji dogodek, cena in stanje prodaje pridejo sami iz javnega `GET /events?clubId=6` (Outlyjev profil), rocno se ne pise nic. Nepotrjenih datumov ni na strani.
  Podatki gredo v DOM samo prek `textContent`. Nakup je v aplikaciji (`/app/event/ID`); na strani ni prijave, Supabase, obrazcev in analitike.
- CSP v `_headers` ne dovoli vgrajenega sloga ali skripta (`zgradi.mjs` to ustavi) niti tujih virov.
- Dogodki so vseh vrst, QUICKIE je ena serija (Martin): naslov in opis naj se ne vezeta na eno serijo ali en kraj.
- Posnetek (`stran/video/`): iPhone ga predvaja samo, ce streznik posilja po delih. `outly.si` to dela (206, preverjeno 28. 12. 2026), predogled
  `*.pages.dev` ne (200), zato rezervna pot v `stran.js`.

## Spletna aplikacija (/app) - posebna pravila

- Odlocitev (29. 9. 2026, Martin): **ista stran, isti repo, brez builda** (backend `docs/DECISIONS.md`). Isti backend, baza in
  prijava kot iOS - je samo nov odjemalec. Funkcije enake iOS, izgled prilagojen spletu (stolpec do 480 px).
- **XSS je kriticen** (seja je v localStorage): podatki gredo v DOM samo prek htm predloge (besedilo/atribut), nikoli
  `innerHTML`/`dangerouslySetInnerHTML`; povezave iz podatkov (splet, Instagram) samo `http(s)` (glej `views/club.js`).
- Vsi klici prek `webapp/js/api.js` `send()`; napake prek `napake.js` `sporocilo()` (prevod iOS APIErrorMessages).
- Prijava in ponastavitev gesla s **kodo iz maila** (kot iOS), ne s povezavo - Supabase Redirect URL-ji za /app niso potrebni.
- Slike: Cloudinary URL dobi `f_auto,q_auto,w_N` (`oblika.js` `slika()`), `loading="lazy"`, fiksno razmerje. Animacije samo
  `transform`/`opacity`; **brez `backdrop-filter`** (87bc106).
- Datoteke aplikacije ne smejo biti pod `/app/` (pravilo 200 v `_redirects` bi jih prekrilo).
- **Globoke povezave (`/app/event/12`)** streze pravilo `/app/*  /app/  200` v `_redirects`. Cilj mora biti `/app/`: pravilo s ciljem
  `/app/index.html` Cloudflare zavrze kot zanko (zato prej ni delalo). Varovalo je `webapp/vstop.js`: brez `404.html` Cloudflare za neznano pot
  vrne korensko `index.html`, `vstop.js` v njem preusmeri na `/app/?pot=...`, `usmerjanje.js` pa pot obnovi. Zato: poti v `index.html` naj ostanejo
  absolutne in **ne dodajaj `404.html`** (pokvaril bi varovalo).
- Zemljevid (`webapp/js/karta.js`): brez tujih streznikov ploscic. **Cloudflare Pages za `.pmtiles` ne podpira HTTP Range** (preverjeno
  29. 9. 2026: vrne 200 s celo datoteko; 206 dobijo samo vrste, ki jih predpomni CDN, npr. mp4, png, woff2), zato NE `.pmtiles` na Pages - samo staticne ploscice. Klub zunaj LJ/MB ima ulice
  sele z novim izrezom mesta (ploscice v `mesta/` + vnos v `MESTA`); Pages dovoli 20.000 datotek na objavo.
  Nova razlicica podatkov: (1) izrez na veji `karta-izrez`, (2) `karta/razpakiraj.mjs` (navodila v glavi) v novo mapo
  `karta/v<datum>/` - slo iz slovenija 0-10, vsa mesta 11-15 v isto `mesta/`, (3) `PODATKI` v `webapp/js/karta.js`,
  (4) staro mapo pobrisi (meja 20.000 datotek). Predpomnilnik 1 dan. Pripis OpenStreetMap mora ostati viden (ODbL).
- Poslovni del: **QR skener je tudi na spletu** (`views/posel-skener.js`, `/app/business/:klub/scan`; Martin 29. 9. 2026:
  vratar z Androidom nima aplikacije) - za vse vloge v klubu, tudi vratarja. Kamera prek getUserMedia, dekodiranje
  BarcodeDetector (Chrome Android) ali leno nalozen `vendor/jsqr-1.4.0.mjs` (Safari, Firefox); slike ostanejo na napravi,
  streznik dobi samo vsebino kode. Pri vstopnicah dogodka je rocni "Check in" (kot iOS). Kamera zahteva HTTPS in
  `Permissions-Policy: camera=(self)` v `_headers`. Lokacijo kluba lastnik oznaci s klikom na zemljevid (geokoderja na
  spletu ni). Vloge uveljavlja streznik (403); splet samo skrije gumbe.
- Hitrost (faza 5): zasloni izven Home/Search/dogodek/klub/zemljevid se nalozijo leno (`leno()` v `main.js`), prav tako
  slovenski prevodi, knjiznica QR in supabase-js (gost brez seje ga ob zagonu ne rabi). **Po vsakem novem staticnem
  uvozu pozeni `node webapp/orodja/predhodno-nalaganje.mjs`** (sicer brskalnik module odkriva v valovih).
  Elementi `position:fixed` naj bodo ZUNAJ animiranega `.okvir` (animacija s transform jih med prehodom premakne -> CLS).
- **Past (29. 9. 2026, aplikacija obvisela na vrtavki):** Cloudflare (nastavitev racuna "Browser Cache TTL") kodi
  `/webapp/*` doda `max-age=14400` in povozi `no-cache` iz `_headers` - brskalnik do 4 h po objavi pomesa stare in nove
  module ("does not provide an export named"). Varovala: SW kodo /webapp/* vedno prenasa s `cache: "no-cache"`, in
  `webapp/zagon.js` (navaden skript PRED moduli) ob napaki nase kode pred zagonom module prenese mimo predpomnilnika
  in stran enkrat osvezi (sicer gumb "Reload"). `zagon.js` mora ostati v `app/index.html` pred `<script type=module>`;
  `main.js` po izrisu poklice `window.outlyZagnano()`. Test brez `page.route` (ta izklopi HTTP predpomnilnik).
  **Slab signal (Sentry OUTLY-WEBAPP-A, 6. 11. 2026, PR #104):** SW del modulov dobi z omrezja, del vrne iz shrambe ->
  enaka mesanica. Zato stopnja 2: zagon IZ SHRAMBE SW (glava `X-Outly-Shramba`, sporocilo `iz-shrambe`); stran iz shrambe
  se nikoli sama ne osvezi; **vsaka samodejna osvezitev gre skozi stevec** (`samodejnoDovoljeno`, najvec 3 v 5 min) in se
  loci od rocne (`outlyObnovi(true, true)` = samodejno) - casovna okna 30/60 s zanke NE ustavijo (pregled #104 jo je
  nasel dvakrat). **Ob vsaki spremembi `zagon.js`, `sw.js` ali `leno()` v `main.js` pozeni
  `node webapp/orodja/razlicice/test.mjs`** (~4 min; na `--ref` stare kode mora pasti tisto, kar popravljas).
  **CSS (17. 11. 2026, pregled PR #118, Issue #119):** `app.css` ob osvezitvi pride iz HTTP predpomnilnika MIMO SW
  (`workerStart:0`), moduli pa novi - do 4 h nov JS s starim CSS, brez napake (`zagon.js` ne ukrepa). Nova komponenta, ki
  brez svojih slogov pokvari postavitev (fiksna plast, prekrivanje), mora prikaz pogojiti z racunskim slogom
  (vzorec `ZamegljenoOzadje` v `views/home.js`: pokaze se samo, ce `getComputedStyle` potrdi nov CSS).
- **Zamegljen Home (17. 11. 2026, DECISIONS):** zavihka Search in Profile (in zasloni, odprti iz njiju) imata za ozadje
  zamrznjeno kopijo Home (`ZamegljenoOzadje`/`OzadjeHome` v `views/home.js`, staticen `filter:blur`, 80 % crnine, brez
  `backdrop-filter`, `inert`). Ni je na prijavi, onboardingu, `biz*` (skener) in gostovih zaslonih - ne dodajaj je tja.
  Prosojne kartice (`--povrsina`) nad njo izgubijo kontrast nad svetlimi deli Home: nov barvni par preveri tudi nad plastjo.
- Service worker (`webapp/sw.js`): navigacija pod /app/ vedno dobi lupino /app/, koda /webapp/* omrezje najprej,
  vendor/pisave iz predpomnilnika. **API odgovorov, vstopnic in ploscic NE predpomni.** Ob spremembi seznama JEDRO
  ali strategije dvigni `RAZLICICA`.
- Preverjanje: headless Chromium s stubom backenda in Supabase (`page.route`), lokalni streznik, ki posnema `_redirects`
  in `_headers`; sirine 393, 360, 1280; neprijavljen + prijavljen; konzola brez napak (tudi CSP).

## Delovni prostor ekipe (ekipa.outly.si) - posebna pravila

- Odlocitev (Martin, 12. 12. 2026): **locena stran**, ne del /app. Mapa `ekipa/` je svoj Cloudflare **Pages** projekt `outly-ekipa`
  (Build output directory `ekipa`, brez builda, domena `ekipa.outly.si`; predogled veje na `<veja>.outly-ekipa.pages.dev`).
  Korenski `_redirects` preusmeri `/ekipa` in `/ekipa/*` (301) na poddomeno, da mapa na outly.si ni dosegljiva brez svojega CSP.
- `ekipa/` je samozadostna: **nobenega uvoza iz `webapp/` ali korena**, svoj `vendor/` (preact, htm, supabase-js, Lucide) in `fonts/`.
  Brez `404.html` (hash usmerjanje: `#/` = Moje naloge, `#/razdelki`, `#/razdelek/3`, `#/naloga/12`, `#/obvestila`; staro `#/moje` še dela).
- Backend pogodba: Djurdje/outly-backend#455 in #461 (v2: podnaloge, prioriteta) (GET /me `workspace_access`, `/workspace/...`). Vsi klici samo prek `ekipa/js/api.js` `send()`.
- XSS enako kot /app: podatki v DOM samo prek htm predloge ali `textContent`, nikoli `innerHTML`; povezave samo `http(s)`,
  slike samo `https://res.cloudinary.com/` (`varnaSlika`).
- Odjava je vedno `signOut({ scope: "local" })` (globalna bi odjavila tudi iOS in /app); 503 in omrezne napake uporabnika NE odjavijo.
- `ekipa/js/zagon.js` mora ostati navaden skript **pred** moduli v `ekipa/index.html` (ujame mesanico starih/novih modulov zaradi
  Cloudflare Browser Cache TTL in ponudi »Osvezi«).
- **Oznaka različice `?v=` (24. 12. 2026, PR #141):** Cloudflare `/js/*` in `/css/*` hrani do 4 h, `index.html` ne. Po vsaki spremembi v `ekipa/js`,
  `ekipa/css` ali `ekipa/config.js` pred commitom poženi `node webapp/orodja/ekipa-razlicica.mjs` (preverba: `--preveri`), sicer uporabnik dobi mešanico kode.
- **Preprostost (Martin, 24. 12. 2026):** stran mora razumeti nekdo, ki se ne spozna na tehnologijo: en glavni gumb na zaslon, manj tipk, redko rabljeno en
  dotik globlje. `main.js` prezre ponovljen klik na istem mestu (< 500 ms, < 24 px); nov gumb, ki se pojavi tam, kjer je uporabnik pravkar kliknil,
  preizkusi z dvojnim dotikom (`page.mouse.click` po koordinatah, ne `locator.click()`).
- **Obvestila (22. 12. 2026, backend I76):** `ekipa/js/obvestila.js` (zvonček, vklop na napravi) in `ekipa/sw.js`. Service worker je SAMO za potisna
  obvestila: **ne dodajaj mu `fetch` ali predpomnilnika** (mešanica starih in novih modulov). Vsak `push` mora pokazati obvestilo (Safari sicer odvzame
  dovoljenje). iPhone: samo, če je stran na začetnem zaslonu (iOS 16.4+). Dovoljenje se zahteva neposredno v kliku. Odjava ugasne obvestila na napravi.
- `ekipa/_headers` (CSP) je pod oznako `odobril-martin` (workflow `Zascita` ujame `_headers` tudi v podmapah).

## Trda pravila

1. **Brez skrivnosti v repu.** Samo javni Supabase URL/publishable ključ. Nič `service_role`, nič SMTP, nič gesel.
2. Baza in Auth sta v Supabase (projekt `zbewqcxnvrwebxonvebx`, skupen z aplikacijo). Spremembe sheme = nova oštevilčena datoteka
   `supabase-schema-N-ime.sql`, ki jo v Supabase SQL Editorju požene Martin. Vrstni red objave: najprej SQL, potem JS, ki ga uporablja
   (obratno = prijave ne delajo, PGRST202).
3. En profil z aplikacijo: `auth.js` kliče backend `GET /me` / `PATCH /me` s Supabasovim žetonom. Uporabniško ime 3–20 znakov
   (črke, števke, podčrtaj). Ne podvajaj logike, ki jo ima backend.
4. Točke in vabila: 1 točka na vabilo, šteje šele ob potrditvi maila povabljenega; invite link samo za registrirane (glej DECISIONS.md).
5. Prijave na waitlisti se javno kažejo z maskiranim e-naslovom oz. delno zakritim imenom + »created a profile«.
6. Politika zasebnosti in pogoji so pravni dokumenti — besedila ne spreminjaj brez Martina.
7. Slog: temna tema, modra `#4C76FF` samo za glavni gumb, brez vijoličnih prelivov, brez emojijev kot ikon.
8. Preverjanje pred PR-jem: odpri strani v headless Chromiumu s stubom Supabase (vzorec: `recovery_test.js` iz prejšnjih sej),
   preveri konzolo brez napak, mobilno širino (iPhone 14 Pro, 393 px) in Safari-specifične pasti (backdrop-filter + Web Share
   je podrl stran — glej commit 87bc106).

## Sporočila commitov

Slovenščina, brez šumnikov, prva vrstica kaj, nato »Preverjeno: …«.
