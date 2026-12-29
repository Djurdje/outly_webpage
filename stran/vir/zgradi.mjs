// Zgradi domaco stran in podstrani v obeh jezikih: osnova.html (glava in noga) + strani/*.html + besedilo.json, serije.json, ekipa.json, logotipi.json, deli/*.html.
// Raba (iz korena repozitorija, brez odvisnosti):
//   node stran/vir/zgradi.mjs            zgradi vse strani
//   node stran/vir/zgradi.mjs --preveri  samo preveri, da so strani zgrajene iz trenutnega vira (izhod 1 = niso)
// Poženi po VSAKI spremembi v stran/ (tudi slog.css in *.js): Cloudflare kodo hrani do 4 h, zato imajo nase datoteke iz stran/ (*.js, *.css) v HTML oznako ?v=.
//
// Nov logotip v razdelku Sodelovanja (domaca stran): datoteka v stran/logotipi/, vrstica v stran/vir/logotipi.json, nato ta ukaz. Slika clana ekipe: stran/vir/ekipa.json.
// Razkritje serije: en vnos v serije.json in dve sliki (postopek je v CLAUDE.md); plakat na domaci strani, stran serije, barve (serije.css), poti v vhod.js in glave
//   v _headers naredi ta ukaz.
// Nova podstran: vrstica v STRANI spodaj, strani/<ime>.html, naslov_<ime> in opis_<ime> v besedilo.json.
//
// Znacke: {{kljuc}} besedilo, {{povezave.x}} naslov, {{pot.x}} nasa stran v istem jeziku, {{tu.x}} aria-current, {{>del}} datoteka iz deli/,
//   {{#pogoj}}...{{/pogoj}} (sl, en, dogodek, serija, posnetek, pisava_q, logotipi), {{serije}} / {{ekipa}} / {{imena}} / {{logotipi}} seznami, {{serija.x}} podatek serije, {{h1_vrste}} slogan z lomi za sirok in ozek zaslon, {{json:kljuc}} podatki za skript.
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";

const STRANI = {   // anglescina je na korenu, slovenscina pod /sl; skripti: poleg stran.js in klub.js (noga)
  domov: { en: "/", sl: "/sl", skripti: ["dogodek", "zemljevid", "plakati", "prostor"] },
  ekipa: { en: "/team", sl: "/sl/ekipa", skripti: [] },   // brez /sl spredaj /ekipa ni prosta: _redirects jo poslje na ekipa.outly.si
  vstopnice: { en: "/tickets", sl: "/sl/vstopnice", skripti: [] },
};

const vir = fileURLToPath(new URL("./", import.meta.url)), koren = fileURLToPath(new URL("../../", import.meta.url));
const beri = f => readFileSync(f, "utf8"), podatki = f => JSON.parse(beri(vir + f));
const napake = [], napaka = s => { napake.push(s); return ""; };
const datoteka = pot => (pot === "/" ? "index" : pot.slice(1)) + ".html";

const { povezave, ...jeziki } = podatki("besedilo.json"), { ljudje } = podatki("ekipa.json"), { logotipi, prazna_mesta } = podatki("logotipi.json"), { serije } = podatki("serije.json");

// serije: razkrita dobi svojo stran, skrita ima samo stevilko risbe (plakati.js) - ime ali namig nerazkrite serije ne sme v ta javni repozitorij
const razkrite = serije.filter(s => !("skrita" in s));
for (const s of serije) if ("skrita" in s ? Object.keys(s).length > 1 || ![1, 2, 3].includes(s.skrita) : !s.ime || !/^[a-z0-9-]+$/.test(s.pot || "") || !s.plakat || !s.en || !s.sl) napaka(`serije.json: skrita ima samo "skrita": 1-3, razkrita ime, pot, plakat, barve, en in sl (${s.ime || JSON.stringify(s).slice(0, 40)})`);
if (new Set(serije.map(s => s.skrita || s.pot)).size !== serije.length) napaka("serije.json: ista risba ali pot je dvakrat");
for (const s of razkrite) { if (s.pot in STRANI || Object.values(STRANI).some(x => x.en === "/" + s.pot)) napaka("serije.json: pot je ze zasedena: " + s.pot); STRANI["serija-" + s.pot] = { en: "/" + s.pot, sl: "/sl/" + s.pot, skripti: ["dogodek"], serija: s }; }

// oba jezika morata imeti iste kljuce
const kljuci = (o, p = "") => Object.entries(o).flatMap(([k, v]) => (v && typeof v === "object" && !Array.isArray(v) ? kljuci(v, p + k + ".") : [p + k]));
const ks = kljuci(jeziki.sl), ke = kljuci(jeziki.en);
for (const k of ks) if (!ke.includes(k)) napaka(`besedilo.json: v "en" manjka ${k}`);
for (const k of ke) if (!ks.includes(k)) napaka(`besedilo.json: v "sl" manjka ${k}`);

const varno = s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
// stvari, ki se ne smejo prelomiti: telefon, datum, cena, kratek predlog pred imenom
const nedeljivo = s => String(s).replace(/\+386 40 650 224/g, "+386\u00a040\u00a0650\u00a0224").replace(/(\d{1,2}\.) (?=novemb)/g, "$1\u00a0")
  .replace(/(\d{1,2}) (?=Novemb)/g, "$1\u00a0").replace(/(novembra) (2026)/g, "$1\u00a0$2").replace(/(\d) €/g, "$1\u00a0€")
  .replace(/ v Popupu/g, " v\u00a0Popupu").replace(/ at Popup/g, " at\u00a0Popup")
  .replace(/(?<=^|[\s(])([aikosvz]) (?=\S)/gi, "$1\u00a0");   // enocrkovna beseda ne ostane sama na koncu vrstice

// seznami iz ekipa.json in logotipi.json (isti v obeh jezikih; nazivi so angleski, kot na vizitkah)
for (const l of logotipi) if (!l.ime || !/^[\w.-]+\.(svg|png|webp)$/.test(l.datoteka || "") || (l.povezava && !/^https:\/\//.test(l.povezava))) napaka(`logotipi.json: manjka ime, datoteka ni .svg/.png/.webp ali povezava ni https (${l.ime || l.datoteka})`);
const slika = l => `<img src="/stran/logotipi/${varno(l.datoteka)}" alt="${varno(l.ime)}" width="400" height="400" loading="lazy">`;
const imaLogotipe = logotipi.length + prazna_mesta > 0;
const seznami = {
  logotipi: logotipi.map(l => `<li>${l.povezava ? `<a href="${varno(l.povezava)}">${slika(l)}</a>` : slika(l)}</li>`).join("") + '<li class="prazno" aria-hidden="true"></li>'.repeat(prazna_mesta),
  ekipa: ljudje.map(o => `<li class="oseba">${o.slika ? `<img src="${varno(o.slika)}" alt="" width="800" height="1000" loading="lazy">` : ""}<div class="oseba__t"><h2>${varno(o.ime)}</h2><p lang="en">${varno(o.vloga)}</p></div></li>`).join("\n    "),
  imena: ljudje.map(o => `<li><span>${varno(o.ime)}</span></li>`).join(""),
};

const imeSerije = s => (s.pisava === "quickie" ? `<span class="q">${varno(s.ime)}</span>` : varno(s.ime));
const plakat = (s, j) => (s.skrita
  ? `<li><button class="ser" type="button" aria-label="${varno(jeziki[j].nerazkrita)}"><span class="plakat plakat--${s.skrita}"><canvas></canvas></span><span class="ser__ime" aria-hidden="true">?</span></button></li>`
  : `<li><a class="ser" href="${STRANI["serija-" + s.pot][j]}"><span class="plakat"><img src="/stran/slike/${s.plakat}-720.webp" srcset="/stran/slike/${s.plakat}-720.webp 720w, /stran/slike/${s.plakat}-1086.webp 1086w" sizes="(max-width:900px) 50vw, 25vw" width="1086" height="1448" loading="lazy" decoding="async" alt="${varno(s[j].plakat_alt)}"></span><span class="ser__ime">${imeSerije(s)}</span></a></li>`);

// generirano poleg strani: barve serij, seznam poti v vhod.js in blok glav za vsako pot (isti CSP)
const poti = Object.values(STRANI).flatMap(s => [s.en, s.sl]), generirano = new Map();
generirano.set("stran/serije.css", `/* GENERIRANO iz stran/vir/serije.json (node stran/vir/zgradi.mjs) */\n${razkrite.map(s => `.serija--${s.pot}{${Object.entries(s.barve || {}).map(([k, v]) => (/^[a-z]+$/.test(k) && /^#[0-9A-Fa-f]{6}$/.test(v) ? `--${k}:${v}` : napaka(`serije.json: barva ${k} ni #RRGGBB`))).join(";")}}\n`).join("")}`);
const vstavi = (f, vzorec, novo) => { if (!existsSync(koren + f)) return; const t = beri(koren + f); if (!vzorec.test(t)) return napaka(`${f}: ni mesta za poti`); generirano.set(f, t.replace(vzorec, () => novo)); };
vstavi("stran/vhod.js", /var STRANI = \[[^\]]*\];/, `var STRANI = [${poti.map(p => `"${p}"`).join(", ")}];`);
vstavi("_headers", /(?<=# >>> poti strani[^\n]*\n)[^]*?(?=# <<<)/, poti.map(p => `${p}
  Content-Security-Policy: default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; media-src 'self' blob:; font-src 'self'; connect-src 'self' https://outly-backend-roy3.onrender.com; base-uri 'none'; form-action 'none'; frame-ancestors 'none'
  Permissions-Policy: camera=(), geolocation=(), microphone=(), payment=()

`).join(""));

const odtis = pot => {
  const g = generirano.get(pot.slice(1)); if (g) return createHash("sha256").update(g).digest("hex").slice(0, 10);
  const f = koren + pot.slice(1); if (!existsSync(f)) return napaka("ni datoteke " + pot);
  return createHash("sha256").update(readFileSync(f)).digest("hex").slice(0, 10);
};

const osnova = beri(vir + "osnova.html"), rabljeni = new Set();
function zgradi(ime, j) {
  const b = jeziki[j], s = STRANI[ime], S = s.serija, drugi = j === "sl" ? "en" : "sl", kje = `${ime} (${j})`;
  const vgrajeno = { lang: j, stran: S ? "serija serija--" + S.pot : ime, pot: s[j], pot_sl: s.sl, pot_en: s.en, drugi, drugi_href: s[drugi], skripti: ["stran", "klub", ...s.skripti].map(x => `<script src="/stran/${x}.js"></script>`).join("\n"), serije: serije.map(x => plakat(x, j)).join("\n    "), ...seznami };
  if (S) Object.assign(vgrajeno, { naslov: varno(`${S.ime} – Outly`), opis: varno(S[j].opis), serija_naslov: imeSerije(S) + imeSerije(S).replace(/^<span class="q">|^/, '<span class="odmev" aria-hidden="true">$&').replace(/$/, "</span>").repeat(2),
    serija_naslednja: varno(nedeljivo(S[j].naslednja || "")).replace(/Instagramu?/, `<a href="${varno(povezave.instagram)}">$&</a>`) });
  const pogoji = { sl: j === "sl", en: j === "en", dogodek: s.skripti.includes("dogodek"), serija: !!S, posnetek: !!S?.posnetek, pisava_q: S?.pisava === "quickie", logotipi: imaLogotipe };
  let t = osnova.replace("{{vsebina}}", () => beri(`${vir}strani/${S ? "serija" : ime}.html`).trim());
  for (let i = 0; i < 3; i++) t = t.replace(/\{\{>([a-z-]+)\}\}/g, (_, d) => beri(`${vir}deli/${d}.html`).trim());
  t = t.replace(/\{\{#(\w+)\}\}([\s\S]*?)\{\{\/\1\}\}\n?/g, (_, p, x) => (p in pogoji ? (pogoji[p] ? x : "") : napaka(`${kje}: ni pogoja ${p}`)));
  if (!S) t = t.replace(/\{\{(naslov|opis)\}\}/g, (_, k) => `{{${k}_${ime}}}`);
  t = t.replace(/\{\{([a-zA-Z0-9_.]+)\}\}/g, (_, k) => {
    if (k in vgrajeno) return vgrajeno[k];
    if (k === "h1_vrste") { rabljeni.add("h1"); const lom = { 1: "<br>", 2: '<br class="ozek">', 3: '<br class="sirok">', 4: '<br class="ozek">' };   // Slovenian / nightlife is / about to change.
      return b.h1.replace(/ (?=change)/, "\u00a0").split(" ").map((x, i) => (i ? " " : "") + (lom[i] || "") + `<span>${varno(x)}</span>`).join(""); }
    const [skupina, x] = k.split(".");
    if (skupina === "povezave") return x in povezave ? varno(povezave[x]) : napaka("ni povezave " + k);
    if (skupina === "serija") { const v = x in (S || {}) ? S[x] : S?.[j][x] ?? S?.posnetek?.[x]; return v == null ? napaka(`${kje}: v serije.json manjka ${x}`) : varno(nedeljivo(v)); }
    if (x) return !(x in STRANI) ? napaka("ni strani " + k) : skupina === "pot" ? STRANI[x][j] : x === ime ? ' aria-current="page"' : "";
    if (!(k in b)) return napaka(`${kje}: ni kljuca ${k}`);
    rabljeni.add(k); return varno(k === "noga_podjetje" ? b[k] : nedeljivo(b[k]));   // podatki podjetja ostanejo dobesedno
  });
  // »e-naslov«, »e-pošta« in »PDF-ju« se ne prelomijo za vezajem
  t = t.replace(/(?<=>[^<]*)(?<![\p{L}-])(?:e-(?:naslov|pošt)\p{L}*|PDF-\p{L}+)/gu, '<span class="nl">$&</span>');
  // podatki za skript (zadnji, da jih nic od zgoraj ne spremeni); U+2060 = »e-posta« se ne prelomi za vezajem
  t = t.replace(/\{\{json:([a-z_]+)\}\}/g, (_, k) => { rabljeni.add(k); return JSON.stringify(b[k]).replace(/\be-(?=naslov|pošt)/g, "e-\u2060").replace(/</g, "\\u003c"); });
  // oznaka razlicice na nasi kodi
  t = t.replace(/((?:src|href)=")(\/stran\/[a-z0-9.-]+\.(?:js|css))"/g, (_, a, pot) => `${a}${pot}?v=${odtis(pot)}"`);
  const ostanek = t.match(/.{0,40}\{\{.{0,60}/); if (ostanek) napaka(`${kje}: ostala je znacka: ${ostanek[0]}`);
  for (const m of t.matchAll(/<script type="application\/(?:ld\+)?json"[^>]*>([\s\S]*?)<\/script>/g)) try { JSON.parse(m[1]); } catch (e) { napaka(`${kje}: pokvarjen JSON v strani: ${e.message}`); }
  if (/ style="|<style|<script>|\son[a-z]+="/.test(t)) napaka(`${kje}: vgrajen slog ali skript (CSP v _headers ga ustavi)`);
  // naslovi morajo biti absolutni: relativna pot bi na /sl/... kazala drugam
  for (const [, n] of t.matchAll(/\s(?:src|href|poster|data-lezece|data-pokoncno)="([^"]*)"/g)) {
    if (!/^(?:\/|#|https:\/\/|mailto:|tel:)/.test(n)) napaka(`${kje}: relativen naslov ${n}`);
    else if (/^\/(?:stran|assets|webapp)\//.test(n) && !generirano.has(n.slice(1).split("?")[0]) && !existsSync(koren + n.slice(1).split("?")[0])) napaka(`${kje}: ni datoteke ${n}`);
  }
  return t;
}

const strani = Object.keys(STRANI).flatMap(ime => ["en", "sl"].map(j => [datoteka(STRANI[ime][j]), zgradi(ime, j)])).concat([...generirano]);
if (serije.some(s => s.skrita)) rabljeni.add("nerazkrita");
for (const k of Object.keys(jeziki.sl)) if (!rabljeni.has(k) && !(k === "logotipi_h" && !imaLogotipe)) napaka("neuporabljen kljuc " + k);
if (napake.length) { console.error("NAPAKA\n- " + napake.join("\n- ")); process.exit(1); }

if (process.argv.includes("--preveri")) {
  const stare = strani.filter(([f, t]) => !existsSync(koren + f) || beri(koren + f) !== t).map(([f]) => f);
  if (stare.length) { console.error(`Ni zgrajeno iz trenutnega vira: ${stare.join(", ")}. Pozeni: node stran/vir/zgradi.mjs`); process.exit(1); }
  console.log(`Vseh ${strani.length} datotek je zgrajenih iz trenutnega vira.`);
} else {
  for (const [f, t] of strani) { mkdirSync(dirname(koren + f), { recursive: true }); writeFileSync(koren + f, t); console.log(`${f}  ${(Buffer.byteLength(t) / 1024).toFixed(0)} KB`); }
}
