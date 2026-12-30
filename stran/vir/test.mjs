// Regresijski test domace strani (/ in /en): vhodi (stran/vhod.js), naslednji dogodek (stran/dogodek.js), videz (stran/slog.css) in LED (stran/led.js).
// Raba (iz korena repozitorija): node stran/vir/test.mjs      Playwright + Chromium, ~1 min, izhod 1 = nekaj ne dela.
// Lokalni streznik posnema Cloudflare Pages: brez koncnice, neznana pot = koren z 200, /app/* = lupina aplikacije, glave iz _headers (CSP).
// Backend je nadomescen; uro v brskalniku ustavimo na 10. 1. 2027, da so datumi vedno isti.
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { existsSync, readFileSync, statSync } from "node:fs";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const KOREN = fileURLToPath(new URL("../../", import.meta.url));
const { chromium } = (() => { for (const od of [KOREN + "package.json", "/opt/node-tools/node_modules/"]) try { return createRequire(od)("playwright"); } catch { /* naslednji */ } throw Error("Ni paketa playwright"); })();
const VRSTE = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".webp": "image/webp", ".png": "image/png", ".jpg": "image/jpeg", ".ico": "image/x-icon", ".woff2": "font/woff2", ".mp4": "video/mp4", ".webmanifest": "application/manifest+json" };
const glave = pot => { const v = readFileSync(KOREN + "_headers", "utf8").split("\n"), i = v.indexOf(pot), o = {}; if (i >= 0) for (let j = i + 1; /^\s+\S/.test(v[j] || ""); j++) { const [, k, x] = v[j].match(/^\s+([^:]+):\s*(.*)$/); o[k.toLowerCase()] = x; } return o; };
const streznik = createServer((q, o) => {
  let p = normalize(decodeURIComponent(new URL(q.url, "http://x").pathname)); const h = glave(p);
  if (p === "/index.html" || p === "/en.html" || p === "/en/") { o.writeHead(308, { location: p === "/index.html" ? "/" : "/en" }); return o.end(); }
  const je = f => existsSync(KOREN + f) && statSync(KOREN + f).isFile();
  p = p.startsWith("/app/") ? "/app/index.html" : p === "/" ? "/index.html" : je(p) ? p : je(p + ".html") ? p + ".html" : "/index.html";
  o.writeHead(200, { "content-type": VRSTE[extname(p)] || "application/octet-stream", "cache-control": "no-store", ...h }); o.end(readFileSync(join(KOREN, p)));
});
await new Promise(ok => streznik.listen(0, "127.0.0.1", ok));
const O = "http://127.0.0.1:" + streznik.address().port;
let slabo = 0; const ok = (ime, prav, videno = "") => { if (!prav) slabo++; console.log(`${prav ? "OK " : "NE "} ${ime}${prav ? "" : "\n     " + videno}`); };

const b = await chromium.launch();
const pocakaj = (p, pogoj, arg) => p.waitForFunction(pogoj, arg, { timeout: 8000 }).then(() => true, () => false);   // pogoj namesto fiksnega casa: na obremenjenem racunalniku izris zamuja
// dogodki: seznam ali funkcija (stevilka klica -> seznam; null = streznik ne odgovori). ura: ura naprave, ki tece (premakne jo clock.fastForward); brez nje stoji
async function odpri(pot, { dogodki = [], izpad = false, namescena = false, cakaj = 500, ura = null } = {}) {
  const c = await b.newContext({ viewport: { width: 393, height: 760 }, serviceWorkers: "block" }), p = await c.newPage(), napake = [], obiskano = [];
  if (ura) await p.clock.install({ time: ura }); else await p.clock.setFixedTime("2027-01-10T12:00:00Z");
  let klic = 0; const odgovor = () => (izpad ? null : typeof dogodki === "function" ? dogodki(++klic) : dogodki);
  if (namescena) await c.addInitScript(() => Object.defineProperty(navigator, "standalone", { value: true }));
  p.on("pageerror", e => napake.push(e.message)); p.on("dialog", d => { napake.push("OKNO " + d.message()); d.dismiss(); });
  p.on("console", m => { if (m.type() === "error" && !((izpad || ura) && /Failed to load/.test(m.text()))) napake.push(m.text().slice(0, 200)); });
  p.on("framenavigated", f => { if (f === p.mainFrame()) obiskano.push(f.url().replace(O, "")); });
  // na obremenjenem racunalniku branje dogodkov traja dlje: ne merimo, dokler zahteva se tece
  let teceBranje = 0; const jeBranje = r => /\/events\?/.test(r.url()); p.on("request", r => { if (jeBranje(r)) teceBranje++; }); for (const d of ["requestfinished", "requestfailed"]) p.on(d, r => { if (jeBranje(r)) teceBranje--; });
  const mirno = async cez => { await p.waitForTimeout(cez); for (let i = 0; i < 40 && teceBranje > 0; i++) await p.waitForTimeout(100); await p.waitForTimeout(50); };
  await p.route(u => !u.href.startsWith(O), r => { const d = /\/events\?clubId=6&upcoming=true&lite=true$/.test(r.request().url()) ? odgovor() : null; return d ? r.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(d) }) : r.abort(); });
  await p.goto(O + pot, { waitUntil: "load" }).catch(() => { }); await mirno(cakaj); return { p, napake, obiskano, mirno, zapri: () => c.close() };
}

/* ---------- vhodi ---------- */
const VHODI = [["/", "/"], ["/en", "/en"], ["/index.html", "/"], ["/?utm_source=ig", "/?utm_source=ig"], ["/#vstopnice", "/#vstopnice"], ["/en#partnerji", "/en#partnerji"],
  ["/?ref=KODA", "/about?ref=KODA"], ["/#waitlist", "/about#waitlist"], ["/#access_token=A&type=recovery", "/about#access_token=A&type=recovery"], ["/#error=access_denied&error_code=otp_expired", "/about#error=access_denied&error_code=otp_expired"],
  ["/?access_token=A", "/about?access_token=A"], ["/?provider_token=A", "/about?provider_token=A"], ["/?provider_refresh_token=A", "/about?provider_refresh_token=A"], ["/?code=abc", "/about?code=abc"], ["/nekaj?a=1", "/?a=1"], ["/", "/app/", true], ["/#access_token=A", "/about#access_token=A", true], ["/app/event/35", "/app/event/35"]];
await Promise.all([0, 1, 2].map(async k => { for (const [pot, cilj, namescena] of VHODI.filter((_, i) => i % 3 === k)) { const s = await odpri(pot, { namescena, cakaj: 350 }); const konec = /_token=|#error=/.test(cilj) ? "/about" : cilj;   /* /about zeton in napako takoj pobrise iz naslova (auth.js, #114) */ ok(`${namescena ? "[namescena] " : ""}${pot} -> ${cilj}`, s.obiskano.includes(cilj) && s.obiskano.at(-1) === konec && s.obiskano.length < 5, s.obiskano.join(" -> ")); await s.zapri(); } }));
const razdelki = (await (await fetch(O + "/")).text()).match(/ id="[^"]+"/g).map(x => x.slice(5, -1)), znani = readFileSync(KOREN + "stran/vhod.js", "utf8").match(/RAZDELKI = \[([^\]]+)\]/)[1];
const sidra = [...new Set((await (await fetch(O + "/")).text()).match(/href="#[^"]+"/g).map(x => x.slice(7, -1)))];
ok("vsako sidro na strani ima razdelek in je v RAZDELKI (vhod.js)", sidra.every(s => razdelki.includes(s) && znani.includes(`"${s}"`)), sidra.join(", "));

ok("_redirects: globoke povezave v aplikacijo", /^\/app\/index\.html\s+\/app\/\s+301\n\/app\/\*\s+\/app\/\s+200\s*$/m.test(readFileSync(KOREN + "_redirects", "utf8")));
ok("ni 404.html (pokvaril bi preusmeritev neznanih poti)", !existsSync(KOREN + "404.html"));

{
  const s = await odpri("/", { cakaj: 300 }); await s.p.evaluate(() => { location.hash = "#dogodki"; }); await s.p.waitForTimeout(200); const ostane = s.p.url().replace(O, "");
  await s.p.evaluate(() => { location.hash = "#waitlist"; }); await s.p.waitForURL("**/about#waitlist", { timeout: 3000 }).catch(() => { }); const gre = s.p.url().replace(O, "");
  await s.p.goBack({ waitUntil: "commit" }).catch(() => { }); await s.p.waitForTimeout(400); const nazaj = await s.p.evaluate(() => location.pathname + location.hash + (document.documentElement.hidden ? " SKRITO" : ""));
  ok("stara povezava v ze odprtem zavihku gre na /about, Nazaj vrne vidno stran", ostane === "/#dogodki" && gre === "/about#waitlist" && nazaj === "/#dogodki", [ostane, gre, nazaj].join(" | ")); await s.zapri();
}

/* ---------- naslednji dogodek ---------- */
const D = x => ({ id: 77, club_id: 6, is_demo: false, title: "QUICKIE – For the first time", start_at: "2027-02-13T22:00:00.000Z", min_age: 18, ticket_price_cents: 1000, currency: "EUR", availability: "available", lifecycle: "upcoming", sales_paused: false, on_sale: true, sales_open_at: null, payment_mode: "stripe", venue_club_name: null, venue_name: "Popup", venue_address: "Pivovarniška ulica 6", venue_city: "Ljubljana", ...x });
const vidno = s => s.p.evaluate(() => { const v = e => (e && e.offsetParent ? e.innerText : "").replace(/[\s\u2060]+/g, " ").trim(), n = q => [...document.querySelectorAll(q)].find(e => e.offsetParent); return { prvi: v(n(".prvi__nasl")), vst: v(n(".vst__v")), kam: n(".prvi__nasl a").getAttribute("href"), sirse: document.documentElement.scrollWidth > innerWidth }; });
const STANJA = [
  ["brez dogodka", [], /Datum bomo objavili na Instagramu\./, /Poglej, kako je bilo/, "#posnetek"],
  ["v prodaji", [D()], /QUICKIE – For the first time sobota, 13\. februar, ob 23\.00/, /Kupi vstopnico, 10 €/, "/app/event/77"],
  ["cena s centi, malo vstopnic", [D({ ticket_price_cents: 1250, availability: "few_left" })], /Na voljo je le še malo vstopnic\./, /Kupi vstopnico, 12,50 €/, "/app/event/77"],
  ["razprodano", [D({ availability: "sold_out", on_sale: false })], /Razprodano/, /Poglej dogodek/, "/app/event/77"],
  ["pred prodajo", [D({ on_sale: false, sales_open_at: "2027-01-15T11:00:00.000Z" })], /Prodaja se začne 15\. januarja ob 12\.00\./, /Poglej dogodek/, "/app/event/77"],
  ["prodaja ustavljena", [D({ sales_paused: true, on_sale: false })], /QUICKIE/, /Poglej dogodek/, "/app/event/77"],
  ["brezplacno", [D({ ticket_price_cents: 0 })], /QUICKIE/, /brezplačno/i, "/app/event/77"],
  ["najzgodnejsi od vec dogodkov", [D(), D({ id: 78, title: "Jazz večer", start_at: "2027-01-20T18:30:00.000Z" })], /Jazz večer sreda, 20\. januar, ob 19\.30/, /Kupi/, "/app/event/78"],
  ["isti zacetek: vedno isti dogodek", [D({ id: 78, title: "Jazz večer" }), D()], /QUICKIE/, /Kupi/, "/app/event/77"],
  ["tuji, demo, koncani in pokvarjeni se ne pokazejo", [D({ club_id: 9 }), D({ is_demo: true }), D({ lifecycle: "ended" }), D({ start_at: "ni datum" }), D({ title: " " }), D({ id: "77/../x" }), null], /Datum bomo objavili/, /Poglej, kako je bilo/, "#posnetek"],
  ["koda v podatkih ostane besedilo", [D({ title: "<img src=x onerror=alert(1)> – <script>alert(2)</script>", venue_name: "<b>x</b>" })], /<img src=x onerror=alert\(1\)>/, /Kupi/, "/app/event/77"],
];
await Promise.all([0, 1].map(async k => { for (const [ime, dogodki, besedilo, gumb, kam] of STANJA.filter((_, i) => i % 2 === k)) { const s = await odpri("/", { dogodki, cakaj: 700 }), v = await vidno(s); ok("dogodek: " + ime, besedilo.test(v.prvi) && gumb.test(v.prvi) && v.kam === kam && !v.sirse && !s.napake.length, JSON.stringify({ ...v, napake: s.napake })); await s.zapri(); } }));
{ const s = await odpri("/en", { dogodki: [D()], cakaj: 700 }), v = await vidno(s); ok("dogodek: anglesko", /Saturday, 13 February, 11 pm/.test(v.prvi) && /Buy a ticket, €10/.test(v.prvi) && !s.napake.length, JSON.stringify({ ...v, napake: s.napake })); await s.zapri(); }
// ovoj proti prelomu (<span class="nl">) ne sme spremeniti pisave: "Line-up" je bil 29. 12. 2026 manjsi od sosednjih napisov
for (const pot of ["/", "/en"]) { const s = await odpri(pot, { cakaj: 200 }), v = await s.p.evaluate(() => [...document.querySelectorAll(".nl")].map(e => { const a = getComputedStyle(e), c = getComputedStyle(e.parentElement); return [e.textContent, a.display, a.fontSize === c.fontSize && a.fontWeight === c.fontWeight && a.color === c.color]; })); ok("besede brez preloma imajo pisavo okolice " + pot, v.length > 1 && v.every(x => x[1] === "inline" && x[2]), JSON.stringify(v)); await s.zapri(); }
// med objavo se lahko pomesata star HTML (brez gumba za ustavitev) in nova koda: preostalo mora delati
{ const c = await b.newContext({ viewport: { width: 393, height: 760 }, serviceWorkers: "block" }), p = await c.newPage(), napake = []; p.on("pageerror", e => napake.push(e.message)); await p.route(u => !u.href.startsWith(O), r => r.abort());
  await p.route(O + "/", async r => { const o = await r.fetch(), t = await o.text(), n = t.replace(/<button class="prvi__g"[^]*?<\/button>/, ""); napake.push(...(n === t ? ["gumba ni v HTML"] : [])); await r.fulfill({ response: o, body: n }); });
  await p.goto(O + "/", { waitUntil: "load" }); await p.evaluate(() => document.querySelector(".nasl__okno").scrollIntoView({ behavior: "instant" })); await p.waitForTimeout(400); const v = await p.evaluate(() => [document.querySelectorAll(".prvi__g").length, document.querySelector(".vst").style.getPropertyValue("--p"), document.querySelector(".glava").className]);
  ok("star HTML in nova koda: stran dela brez gumba", v[0] === 0 && v[1] === "1.0000" && !napake.length, JSON.stringify({ v, napake })); await c.close(); }
{ const s = await odpri("/", { izpad: true, cakaj: 3000 }), v = await vidno(s); ok("dogodek: izpad backenda = nevtralno besedilo", /Datume in vstopnice objavljamo na Instagramu\./.test(v.prvi) && v.kam === "#posnetek" && !s.napake.length, JSON.stringify({ ...v, napake: s.napake })); await s.zapri(); }
{ const s = await odpri("/", { dogodki: [D({ ticket_price_cents: 0 })], cakaj: 700 }), v = await vidno(s); ok("dogodek: pri brezplacni vstopnici ne obljubimo e-poste", /Pokaže se takoj/.test(v.vst) && !/po e-pošti/.test(v.vst), JSON.stringify(v)); await s.zapri(); }

/* ---------- odprta stran: cas tece, ura naprave je lahko napacna ---------- */
const ODPRTJE = "2027-01-15T11:00:00.000Z", TECE = { lifecycle: "live", start_at: "2027-01-15T20:00:00.000Z", end_at: "2027-01-16T03:00:00.000Z" };
const TEK = [   // ime, ura naprave ob odprtju, odgovor streznika, premiki ure (stevilo = toliko sekund mine, niz = naprava popravi uro), kaj pise, cesa ne pise
  ["prodaja se odpre na odprti strani", "2027-01-15T10:59:30Z", n => [D(n > 1 ? { sales_open_at: ODPRTJE } : { on_sale: false, sales_open_at: ODPRTJE })], [30, 10], /Kupi vstopnico, 10 €/, /Prodaja se začne/],
  ["ura naprave malo prehiteva odprtje", "2027-01-15T10:59:30Z", n => [D(n > 2 ? { sales_open_at: ODPRTJE } : { on_sale: false, sales_open_at: ODPRTJE })], [30, 10, 30], /Kupi vstopnico, 10 €/, /Prodaja se začne/],
  ["nalozeno tik po odprtju, streznik se ne ve", "2027-01-15T11:00:01Z", () => [D({ on_sale: false, sales_open_at: ODPRTJE })], [], /Prodaja se začne 15\. januarja ob 12\.00\./, /ni v prodaji/],
  ["prodaja zaprta", "2027-01-15T12:00:00Z", () => [D({ on_sale: false, sales_open_at: "2027-01-10T11:00:00Z", sales_close_at: ODPRTJE })], [], /Vstopnic trenutno ni v prodaji\./, /Prodaja se začne|Kupi/],
  ["ura naprave zaostaja, prodaja se je pravkar zaprla", "2027-01-15T10:58:30Z", () => [D({ on_sale: false, sales_open_at: "2027-01-10T11:00:00Z", sales_close_at: ODPRTJE })], [], /Vstopnic trenutno ni v prodaji\./, /Prodaja se začne|Kupi/],
  ["ura naprave prehiteva, prodaja se ni odprta", "2027-01-15T11:30:00Z", () => [D({ on_sale: false, sales_open_at: ODPRTJE, sales_close_at: "2027-02-13T20:00:00Z" })], [], /Prodaja se začne 15\. januarja ob 12\.00\./, /ni v prodaji|Kupi/],
  ["ni naprodaj, ceprav je odprtje davno mimo", "2027-01-20T12:00:00Z", () => [D({ on_sale: false, sales_open_at: ODPRTJE })], [], /Vstopnic trenutno ni v prodaji\./, /Prodaja se začne|Kupi/],
  ["naprava popravi uro nazaj, stran bere naprej", "2027-01-15T10:59:30Z", n => [D(n > 1 ? { sales_open_at: ODPRTJE } : { on_sale: false, sales_open_at: ODPRTJE })], ["2027-01-15T10:58:30Z", 40, 10], /Kupi vstopnico, 10 €/, /Prodaja se začne/],
  ["razprodano medtem, ko je stran odprta", "2027-01-15T12:00:00Z", n => [D(n > 1 ? { availability: "sold_out", on_sale: true } : {})], [301], /Razprodano/, /Kupi/],
  ["dogodek se zacne na odprti strani", "2027-02-13T21:59:00Z", n => [D(n > 1 ? { lifecycle: "live" } : {})], [70], /Dogodek že poteka\./, /Prodaja/],
  ["konec dogodka na odprti strani", "2027-01-16T02:59:00Z", n => (n > 1 ? [] : [D(TECE)]), [70], /Datum bomo objavili na Instagramu\./, /Kupi|že poteka/],
  ["konec dogodka, streznik ne odgovarja", "2027-01-16T02:59:00Z", n => (n > 1 ? null : [D(TECE)]), [70, 5, 15], /Datume in vstopnice objavljamo na Instagramu\./, /Kupi|že poteka/],
  ["brez konca: 8 ur po zacetku, streznik ne odgovarja", "2027-01-16T03:59:00Z", n => (n > 1 ? null : [D({ ...TECE, end_at: null })]), [70], /Datume in vstopnice objavljamo na Instagramu\./, /Kupi/],
  ["ura naprave zaostaja, prodaja je odprta", "2027-01-15T10:50:00Z", () => [D({ sales_open_at: ODPRTJE })], [], /Kupi vstopnico, 10 €/, /Prodaja se začne/],
  ["ura naprave prehiteva, dogodek se ni zacel", "2027-02-13T22:30:00Z", () => [D()], [], /Kupi vstopnico, 10 €/, /že poteka/],
];
await Promise.all([0, 1, 2].map(async k => { for (const [ime, ura, dogodki, premiki, je, ni] of TEK.filter((_, i) => i % 3 === k)) {
  const s = await odpri("/", { dogodki, ura, cakaj: 700 }); for (const x of premiki) { await (typeof x === "string" ? s.p.clock.setSystemTime(x) : s.p.clock.fastForward(x * 1000)); await s.mirno(200); }
  const v = await vidno(s); ok("cas: " + ime, je.test(v.prvi) && !ni.test(v.prvi) && !s.napake.length, JSON.stringify({ ...v, napake: s.napake })); await s.zapri();
} }));
{ // vrnitev na zavihek: konec dogodka je minil, medtem ko strani nihce ni gledal
  const s = await odpri("/", { dogodki: n => (n > 1 ? null : [D(TECE)]), ura: "2027-01-15T23:00:00Z", cakaj: 700 }), vidnost = x => s.p.evaluate(x => { Object.defineProperty(document, "visibilityState", { value: x, configurable: true }); document.dispatchEvent(new Event("visibilitychange")); }, x);
  await vidnost("hidden"); await s.p.clock.fastForward(12 * 36e5); await s.mirno(200); await vidnost("visible"); await s.mirno(200);
  const v = await vidno(s); ok("cas: vrnitev na zavihek naslednji dan, streznik ne odgovarja", /objavljamo na Instagramu/.test(v.prvi) && !/Kupi/.test(v.prvi) && !s.napake.length, JSON.stringify({ ...v, napake: s.napake })); await s.zapri();
}

/* ---------- videz: napis v gumbu, sirina strani, nizek zaslon, tipkovnica ---------- */
const MERE = [[320, 568], [360, 740], [375, 667], [430, 932], [768, 1024], [900, 700], [1024, 768], [1440, 900]];
const gumbi = Promise.all([["/", "brezplacno", D({ ticket_price_cents: 0 })], ["/en", "cena s centi, dolg kraj", D({ ticket_price_cents: 1250, availability: "few_left", venue_name: "Center urbane kulture Kino Šiška" })]].map(async ([pot, ime, dog]) => {
  const s = await odpri(pot, { dogodki: [dog], cakaj: 700 }), slabi = [];
  for (const [width, height] of MERE) {
    await s.p.setViewportSize({ width, height }); await s.p.waitForTimeout(120);
    slabi.push(...(await s.p.evaluate(() => { const o = []; for (const e of document.querySelectorAll(".g")) { if (!e.offsetParent) continue; const r = document.createRange(), g = e.getBoundingClientRect(); r.selectNodeContents(e); if ([...r.getClientRects()].some(k => k.left < g.left + 6 || k.right > g.right - 6 || k.top < g.top - 1 || k.bottom > g.bottom + 1)) o.push(e.textContent.trim()); } if (document.documentElement.scrollWidth > innerWidth) o.push("stran sirsa od zaslona"); return o; })).map(x => `${width}x${height}: ${x}`));
  }
  ok(`videz ${pot} (${ime}): napisi so v gumbih na ${MERE.length} velikostih`, !slabi.length, slabi.join(" | ")); await s.zapri();
}));
const nizek = (async () => {
  const s = await odpri("/", { dogodki: [D()], cakaj: 700 }); await s.p.setViewportSize({ width: 844, height: 390 }); await s.p.evaluate(() => scrollTo({ top: 200, behavior: "instant" })); const drsi = await pocakaj(s.p, () => document.querySelector(".prvi").classList.contains("umik"));
  const dno = await s.p.evaluate(() => { const e = document.querySelector(".prvi__dno"), c = getComputedStyle(e), r = [...e.querySelectorAll(".g")].find(x => x.offsetParent)?.getBoundingClientRect(); return [c.opacity, c.visibility, !!r && r.top > 0 && r.bottom < innerHeight].join(); });
  ok("videz: na nizkem zaslonu gumb prvega zaslona med drsenjem ne izgine", drsi && dno === "1,visible,true", drsi + " " + dno);
  await s.p.evaluate(() => document.querySelector(".kaj__deli").scrollIntoView({ block: "center", behavior: "instant" })); await pocakaj(s.p, () => [...document.querySelectorAll(".kaj__deli li")].every(e => getComputedStyle(e).opacity === "1"));
  const o = await s.p.evaluate(() => [...document.querySelectorAll(".kaj__deli li")].map(e => { const r = e.getBoundingClientRect(); return [getComputedStyle(e).opacity, Math.round(r.left), Math.round(r.top)].join(); }));
  ok("videz: na nizkem zaslonu so vsi stirje opisi vidni in vsak na svojem mestu", o.length === 4 && o.every(x => x.startsWith("1,")) && new Set(o).size === 4, o.join(" | "));
  await s.p.keyboard.press("Tab"); const f = await s.p.evaluate(() => [".vst__nakup .g", ".odg .g", ".glava__logo"].map(q => { const e = document.querySelector(q); e.focus({ preventScroll: true }); const c = getComputedStyle(e); return c.outlineStyle + " " + c.outlineColor; }));
  ok("videz: okvir izbranega gumba je na belem temen, na temnem bel", f.join() === ["solid rgb(11, 14, 26)", "solid rgb(11, 14, 26)", "solid rgb(255, 255, 255)"].join(), f.join(" | ")); await s.zapri();
})();

/* ---------- LED (programska grafika): lega po zapoznelih podatkih, gumb za ustavitev ---------- */
const led = (async () => {
  const g = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"] }), c = await g.newContext({ viewport: { width: 768, height: 1024 }, serviceWorkers: "block" }), p = await c.newPage();
  await c.addInitScript(() => { const G = WebGLRenderingContext.prototype, f = G.uniform1fv, d = G.drawArrays; window.__risb = 0; G.uniform1fv = function (l, y) { if (y.length === 5) this.canvas.vrste = [...y]; return f.call(this, l, y); }; G.drawArrays = function (...a) { window.__risb++; return d.apply(this, a); }; });
  let spusti; const cak = new Promise(r => { spusti = r; }); await p.route(u => !u.href.startsWith(O), async r => { if (!/\/events\?/.test(r.request().url())) return r.abort(); await cak; r.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify([D({ start_at: "2027-12-31T22:00:00.000Z", availability: "few_left" })]) }); });
  await p.goto(O + "/", { waitUntil: "load" }); const sveti = await p.waitForFunction(() => document.querySelector(".prvi").classList.contains("sveti"), null, { timeout: 8000 }).then(() => true, () => false);
  const lega = () => p.evaluate(() => { const v = document.querySelector(".prvi .led"), k = v.height / v.clientHeight, e = [...document.querySelectorAll(".prvi__crke .crke__v")].find(x => x.offsetParent), r = e.getBoundingClientRect(), z = v.getBoundingClientRect(); return { led: Math.round(Math.max(...v.vrste) / k - parseFloat(getComputedStyle(e).rowGap)), crke: Math.round(r.bottom - z.top) }; });
  const prej = sveti && await lega(); spusti(); await p.waitForFunction(() => document.documentElement.dataset.stanje === "dogodek"); let zdaj; for (let i = 0; i < 20; i++) { await p.waitForTimeout(150); zdaj = sveti && await lega(); if (zdaj && Math.abs(zdaj.led - zdaj.crke) < 3) break; }
  ok("LED: crke se premaknejo z besedilom, ko pridejo podatki o dogodku", sveti && prej.crke !== zdaj.crke && Math.abs(zdaj.led - zdaj.crke) < 3, JSON.stringify({ sveti, prej, zdaj }));
  const tece = async () => { await p.waitForTimeout(300); const a = await p.evaluate(() => window.__risb); await p.waitForTimeout(500); return (await p.evaluate(() => window.__risb)) - a; }, gumb = () => p.evaluate(() => [document.querySelector(".prvi__g").getAttribute("aria-label"), getComputedStyle(document.querySelector(".kolut")).animationPlayState].join());
  await p.click(".prvi__g"); const [n1, g1] = [await tece(), await gumb()]; await p.click(".prvi__g"); const [n2, g2] = [await tece(), await gumb()];
  ok("LED: gumb ustavi in spet zazene gibanje", n1 === 0 && n2 > 0 && /^Zaženi .*,paused$/.test(g1) && /^Ustavi /.test(g2), JSON.stringify({ n1, n2, g1, g2 })); await g.close();
})();
const brezJs = (async () => {   // brez skriptov (ali ko se stran.js ne nalozi) mora biti vsebina na telefonu vsa vidna
  const c = await b.newContext({ viewport: { width: 393, height: 760 }, javaScriptEnabled: false }), p = await c.newPage(); await p.goto(O + "/", { waitUntil: "load" });
  const o = await p.evaluate(() => { const dno = document.querySelector(".kaj__oder").getBoundingClientRect().bottom; return [...document.querySelectorAll(".kaj__deli li")].map(e => { const r = e.getBoundingClientRect(); return [getComputedStyle(e).opacity, Math.round(r.left), Math.round(r.top), r.bottom <= dno].join(); }); });
  ok("videz: brez skriptov so na telefonu vidni vsi stirje opisi", o.length === 4 && o.every(x => /^1,.*,true$/.test(x)) && new Set(o).size === 4, o.join(" | ")); await c.close();
})();
const kontrast = (async () => {   // visoki kontrast sistema: gumb za ustavitev lezi na temni LED tudi v svetli paleti
  const v = await Promise.all(["light", "dark"].map(async colorScheme => { const c = await b.newContext({ viewport: { width: 393, height: 760 }, serviceWorkers: "block", forcedColors: "active", colorScheme }), p = await c.newPage(); await p.route(u => !u.href.startsWith(O), r => r.abort()); await p.goto(O + "/", { waitUntil: "load" });
    const x = await p.evaluate(() => { const g = getComputedStyle(document.querySelector(".prvi__g")), f = getComputedStyle(document.querySelector(".film")); return [matchMedia("(forced-colors:active)").matches, g.color, g.backgroundColor, f.forcedColorAdjust].join(" "); }); await c.close(); return x; }));
  ok("videz: gumb za ustavitev je viden v visokem kontrastu", v.every(x => x === "true rgb(255, 255, 255) rgb(10, 13, 24) none"), v.join(" | "));
})();
const zemljevid = (async () => {   // ustavljeno gibanje: ljudje na zemljevidu mirujejo, ne izginejo (tudi ko se okno spremeni)
  const s = await odpri("/", { cakaj: 500 }), pike = sirina => pocakaj(s.p, w => { const c = document.querySelector(".part__karta canvas"); if (innerWidth !== w || c.clientWidth !== w) return false; const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i]) n++; return n > 500; }, sirina);
  await s.p.click(".prvi__g"); await s.p.evaluate(() => document.querySelector(".part").scrollIntoView({ behavior: "instant" })); const prej = await pike(393);
  await s.p.setViewportSize({ width: 500, height: 760 }); const potem = await pike(500), miruje = await s.p.evaluate(() => document.documentElement.classList.contains("miruje"));
  ok("videz: ob ustavljenem gibanju so ljudje na zemljevidu", prej && potem && miruje && !s.napake.length, [prej, potem, miruje, s.napake].join(" | ")); await s.zapri();
})();
await Promise.all([gumbi, nizek, brezJs, kontrast, zemljevid, led]);

await b.close(); streznik.close(); console.log(slabo ? `\nNE DELA: ${slabo}` : "\nVse v redu."); process.exit(slabo ? 1 : 0);
