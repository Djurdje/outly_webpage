// Regresijski test domace strani in podstrani: vhodi (stran/vhod.js), naslednji dogodek (stran/dogodek.js), videz (stran/slog.css), risbe in noga.
// Raba (iz korena repozitorija): node stran/vir/test.mjs      Playwright + Chromium, ~1 min, izhod 1 = nekaj ne dela.
// Lokalni streznik posnema Cloudflare Pages: brez koncnice, neznana pot = koren z 200, /app/* = lupina aplikacije, glave iz _headers (CSP).
// Backend je nadomescen; uro v brskalniku ustavimo na 10. 1. 2038, da so datumi vedno isti.
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const KOREN = fileURLToPath(new URL("../../", import.meta.url));
const { chromium } = (() => { for (const od of [KOREN + "package.json", "/opt/node-tools/node_modules/"]) try { return createRequire(od)("playwright"); } catch { /* naslednji */ } throw Error("Ni paketa playwright"); })();
const VRSTE = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".webp": "image/webp", ".png": "image/png", ".jpg": "image/jpeg", ".ico": "image/x-icon", ".woff2": "font/woff2", ".mp4": "video/mp4", ".webmanifest": "application/manifest+json" };
const glave = pot => { const v = readFileSync(KOREN + "_headers", "utf8").split("\n"), i = v.indexOf(pot), o = {}; if (i >= 0) for (let j = i + 1; /^\s+\S/.test(v[j] || ""); j++) { const [, k, x] = v[j].match(/^\s+([^:]+):\s*(.*)$/); o[k.toLowerCase()] = x; } return o; };
const PREUSMERITVE = Object.fromEntries([...readFileSync(KOREN + "_redirects", "utf8").matchAll(/^(\/\S+)\s+(\/\S*)\s+301$/gm)].map(x => [x[1], x[2]]));   // samo nase, /ekipa gre na drugo domeno
const strezi = async mapa => { const s = createServer((q, o) => {
  let p = normalize(decodeURIComponent(new URL(q.url, "http://x").pathname)); const h = glave(p);
  const preusmeri = PREUSMERITVE[p]; if (preusmeri) { o.writeHead(301, { location: preusmeri + new URL(q.url, "http://x").search }); return o.end(); }
  if (p === "/sl/" || (/^\/(sl\/)?[a-z-]+\.html$/.test(p) && existsSync(mapa + p))) { o.writeHead(308, { location: p === "/index.html" ? "/" : p.replace(/\.html$|\/$/, "") }); return o.end(); }
  const je = f => existsSync(mapa + f) && statSync(mapa + f).isFile();
  p = p.startsWith("/app/") ? "/app/index.html" : p === "/" ? "/index.html" : je(p) ? p : je(p + ".html") ? p + ".html" : "/index.html";
  o.writeHead(200, { "content-type": VRSTE[extname(p)] || "application/octet-stream", "cache-control": "no-store", ...h }); o.end(readFileSync(join(mapa, p)));
}); await new Promise(ok => s.listen(0, "127.0.0.1", ok)); return { naslov: "http://127.0.0.1:" + s.address().port, zapri: () => s.close() }; };
const streznik = await strezi(KOREN), O = streznik.naslov;
const POTI = { domov: ["/", "/sl"], serija: ["/quickie", "/sl/quickie"], ekipa: ["/team", "/sl/ekipa"], vstopnice: ["/tickets", "/sl/vstopnice"] }, VSE = Object.values(POTI).flat();
let slabo = 0; const ok = (ime, prav, videno = "") => { if (!prav) slabo++; console.log(`${prav ? "OK " : "NE "} ${ime}${prav ? "" : "\n     " + videno}`); };

const b = await chromium.launch();
const pocakaj = (p, pogoj, arg) => p.waitForFunction(pogoj, arg, { timeout: 8000 }).then(() => true, () => false);   // pogoj namesto fiksnega casa: na obremenjenem racunalniku izris zamuja
// dogodki: seznam ali funkcija (stevilka klica -> seznam; null = streznik ne odgovori). ura: ura naprave, ki tece (premakne jo clock.fastForward); brez nje stoji
async function odpri(pot, { dogodki = [], izpad = false, namescena = false, cakaj = 500, ura = null } = {}) {
  const c = await b.newContext({ viewport: { width: 393, height: 760 }, serviceWorkers: "block" }), p = await c.newPage(), napake = [], obiskano = [];
  if (ura) await p.clock.install({ time: ura }); else await p.clock.setFixedTime("2038-01-10T12:00:00Z");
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
const VHODI = [["/", "/"], ["/sl", "/sl"], ["/sl/", "/sl"], ["/en", "/"], ["/en/", "/"], ["/en?ref=KODA", "/about?ref=KODA"], ["/en#dogodki", "/#dogodki"], ["/en#vstopnice", "/tickets"], ["/index.html", "/"], ["/?utm_source=ig", "/?utm_source=ig"], ["/#vstopnice", "/tickets"], ["/sl#vstopnice", "/sl/vstopnice"], ["/#posnetek", "/quickie#posnetek"], ["/sl#posnetek", "/sl/quickie#posnetek"],
  ...["/#events", "/sl#events", "/#dogodki", "/sl#dogodki", "/#kaj-delamo", "/sl#kaj-delamo", "/#partnerji", "/sl#partnerji", "/#sodelovanja", "/sl#sodelovanja"].map(x => [x, x]), ...VSE.slice(2).map(x => [x, x]), ["/quickie.html", "/quickie"], ["/#quickie", "/quickie"], ["/events", "/"], ["/sl/dogodki", "/sl"], ["/sl/nekaj", "/sl"], ["/dogodki", "/"], ["/en/events", "/"],
  ["/?ref=KODA", "/about?ref=KODA"], ["/#waitlist", "/about#waitlist"], ["/#access_token=A&type=recovery", "/about#access_token=A&type=recovery"], ["/#error=access_denied&error_code=otp_expired", "/about#error=access_denied&error_code=otp_expired"],
  ["/?code=abc", "/about?code=abc"], ["/nekaj?a=1", "/?a=1"], ["/tickets#access_token=A", "/about#access_token=A"], ["/quickie", "/app/", true], ["/", "/app/", true], ["/#access_token=A", "/about#access_token=A", true], ["/app/event/35", "/app/event/35"]];
await Promise.all([0, 1, 2].map(async k => { for (const [pot, cilj, namescena] of VHODI.filter((_, i) => i % 3 === k)) { const s = await odpri(pot, { namescena, cakaj: 350 }); ok(`${namescena ? "[namescena] " : ""}${pot} -> ${cilj}`, s.obiskano.at(-1) === cilj && s.obiskano.length < 5, s.obiskano.join(" -> ")); await s.zapri(); } }));
const html = Object.fromEntries(await Promise.all(VSE.map(async p => [p, await (await fetch(O + p)).text()]))), znani = readFileSync(KOREN + "stran/vhod.js", "utf8").match(/RAZDELKI = \[([^\]]+)\]/)[1];
const idji = p => [...html[p].matchAll(/ id="([^"]+)"/g)].map(x => x[1]), mrtve = [];
for (const p of VSE) for (const [, pot, sidro] of html[p].matchAll(/href="(\/[^"#?.]*)?(?:#([^"]*))?"/g)) {
  const cilj = pot || p; if (/^\/(app|terms|privacy|support)/.test(cilj)) continue;
  if (!VSE.includes(cilj) || (sidro && (!idji(cilj).includes(sidro) || (POTI.domov.includes(cilj) && !znani.includes(`"${sidro}"`))))) mrtve.push(p + " -> " + cilj + "#" + sidro);
}
ok("notranje povezave: stran obstaja, sidro je na njej in v RAZDELKI (vhod.js)", !mrtve.length, mrtve.join(" | "));
for (const s of ["events", "dogodki", "kaj-delamo", "partnerji", "sodelovanja", "ekipa"]) if (!idji("/").includes(s) || !idji("/sl").includes(s)) ok("razdelek " + s, false, "ni ga na domaci strani");
ok("vsaka pot ima iste varnostne glave kot /", VSE.every(p => JSON.stringify(glave(p)) === JSON.stringify(glave("/"))) && /default-src 'none'/.test(glave("/")["content-security-policy"]), VSE.filter(p => JSON.stringify(glave(p)) !== JSON.stringify(glave("/"))).join(" "));
{ const slabe = []; for (const par of Object.values(POTI)) for (const p of par) { const t = html[p], ima = x => t.includes(x); if (!ima(`rel="canonical" href="https://outly.si${p}"`) || !ima(`hreflang="en" href="https://outly.si${par[0]}"`) || !ima(`hreflang="sl" href="https://outly.si${par[1]}"`) || !ima(`hreflang="x-default" href="https://outly.si${par[0]}"`) || !ima(`og:locale" content="${p.startsWith("/sl") ? "sl_SI" : "en_GB"}"`) || !ima(`og:url" content="https://outly.si${p}"`) || (t.match(/<h1[ >]/g) || []).length !== 1 || !ima(`<html lang="${p.startsWith("/sl") ? "sl" : "en"}"`)) slabe.push(p); }
  ok("glava strani: canonical, hreflang, og, jezik, en h1; naslovi v jeziku so razlicni", !slabe.length && [0, 1].every(j => new Set(Object.values(POTI).map(p => html[p[j]].match(/<title>(.*?)</)[1])).size === Object.keys(POTI).length), slabe.join(" ")); }
ok("slogan: dobesedno in anglesko na obeh domacih straneh", POTI.domov.every(p => { const h = html[p].match(/<h1 lang="en">(.*?)<\/h1>/); return h && h[1].replace(/<[^>]+>/g, "").replace(/[\s\u00a0]+/g, " ") === "Slovenian nightlife is about to change."; }));
ok("strani ne preusmerjajo po jeziku brskalnika", !/navigator\.languages?/.test(["stran/vhod.js", "stran/stran.js", "stran/dogodek.js"].map(f => readFileSync(KOREN + f, "utf8")).join()));
ok("stare zgrajene strani so pobrisane, /ekipa ostane ekipa.outly.si", ["en.html", "en/events.html", "en/team.html", "en/tickets.html", "dogodki.html", "nasa-ekipa.html", "vstopnice.html", "events.html", "sl/dogodki.html"].every(f => !existsSync(KOREN + f)) && /^\/ekipa\s+https:\/\/ekipa\.outly\.si\/\s+301$/m.test(readFileSync(KOREN + "_redirects", "utf8")));
ok("zgrajeno iz trenutnega vira", (() => { try { execFileSync(process.execPath, [KOREN + "stran/vir/zgradi.mjs", "--preveri"], { stdio: "pipe" }); return true; } catch { return false; } })(), "pozeni node stran/vir/zgradi.mjs");

ok("_redirects: globoke povezave v aplikacijo", /^\/app\/index\.html\s+\/app\/\s+301\n\/app\/\*\s+\/app\/\s+200\s*$/m.test(readFileSync(KOREN + "_redirects", "utf8")));
ok("ni 404.html (pokvaril bi preusmeritev neznanih poti)", !existsSync(KOREN + "404.html"));

{
  const s = await odpri("/", { cakaj: 300 }); await s.p.evaluate(() => { location.hash = "#dogodki"; }); await s.p.waitForTimeout(200); const ostane = s.p.url().replace(O, "");
  await s.p.evaluate(() => { location.hash = "#waitlist"; }); await s.p.waitForURL("**/about#waitlist", { timeout: 3000 }).catch(() => { }); const gre = s.p.url().replace(O, "");
  await s.p.goBack({ waitUntil: "commit" }).catch(() => { }); await s.p.waitForTimeout(400); const nazaj = await s.p.evaluate(() => location.pathname + location.hash + (document.documentElement.hidden ? " SKRITO" : ""));
  ok("stara povezava v ze odprtem zavihku gre na /about, Nazaj vrne vidno stran", ostane === "/#dogodki" && gre === "/about#waitlist" && nazaj === "/#dogodki", [ostane, gre, nazaj].join(" | ")); await s.zapri();
}

/* ---------- naslednji dogodek ---------- */
const D = x => ({ id: 77, club_id: 6, is_demo: false, title: "QUICKIE – For the first time", start_at: "2038-05-14T21:00:00.000Z", min_age: 18, ticket_price_cents: 1000, currency: "EUR", availability: "available", lifecycle: "upcoming", sales_paused: false, on_sale: true, sales_open_at: null, payment_mode: "stripe", venue_club_name: null, venue_name: "Popup", venue_address: "Pivovarniška ulica 6", venue_city: "Ljubljana", ...x });
const vidno = s => s.p.evaluate(() => { const v = e => (e && e.offsetParent ? e.innerText : "").replace(/[\s\u2060]+/g, " ").trim(), n = document.querySelector(".nasl, #naslednji"), g = n.querySelector(".dog .g"), q = n.querySelector(".q");
  return { prvi: v(n), kam: g.offsetParent ? g.getAttribute("href") : "", moder: !!g.offsetParent && !g.classList.contains("g--obroba"), q: q?.offsetParent ? q.textContent : "", sirse: document.documentElement.scrollWidth > innerWidth }; });
const STANJA = [
  ["brez dogodka", [], /^Datum naslednjega dogodka bomo objavili na Instagramu\. @outly\.si$/, /^[^?]*$/, ""],
  ["v prodaji", [D()], /QUICKIE For the first time petek, 14\. maj, ob 23\.00 Popup, Pivovarniška ulica 6, Ljubljana ?18\+/, /Kupi vstopnico, 10 €/, "/app/event/77"],
  ["cena s centi, malo vstopnic", [D({ ticket_price_cents: 1250, availability: "few_left" })], /Na voljo je le še malo vstopnic\./, /Kupi vstopnico, 12,50 €/, "/app/event/77"],
  ["razprodano", [D({ availability: "sold_out", on_sale: false })], /Razprodano/, /Poglej dogodek/, "/app/event/77"],
  ["pred prodajo", [D({ on_sale: false, sales_open_at: "2038-01-15T11:00:00.000Z" })], /Prodaja se začne 15\. januarja ob 12\.00\./, /Poglej dogodek/, "/app/event/77"],
  ["prodaja ustavljena", [D({ sales_paused: true, on_sale: false })], /QUICKIE/, /Poglej dogodek/, "/app/event/77"],
  ["brezplacno", [D({ ticket_price_cents: 0 })], /QUICKIE/, /brezplačno/i, "/app/event/77"],
  ["najzgodnejsi od vec dogodkov", [D(), D({ id: 78, title: "Jazz večer", start_at: "2038-01-20T18:30:00.000Z" })], /Jazz večer sreda, 20\. januar, ob 19\.30/i, /Kupi/, "/app/event/78"],
  ["isti zacetek: vedno isti dogodek", [D({ id: 78, title: "Jazz večer" }), D()], /QUICKIE/, /Kupi/, "/app/event/77"],
  ["tuji, demo, koncani in pokvarjeni se ne pokazejo", [D({ club_id: 9 }), D({ is_demo: true }), D({ lifecycle: "ended" }), D({ start_at: "ni datum" }), D({ title: " " }), D({ id: "77/../x" }), null], /^Datum naslednjega dogodka bomo objavili/, /^[^?]*$/, ""],
  ["koda v podatkih ostane besedilo", [D({ title: "<img src=x onerror=alert(1)> – <script>alert(2)</script>", venue_name: "<b>x</b>" })], /<img src=x onerror=alert\(1\)> <script>alert\(2\)<\/script>.*<b>x<\/b>/, /Kupi/, "/app/event/77"],
];
await Promise.all([0, 1].map(async k => { for (const [ime, dogodki, besedilo, gumb, kam] of STANJA.filter((_, i) => i % 2 === k)) { const s = await odpri("/sl", { dogodki, cakaj: 700 }), v = await vidno(s); ok("dogodek: " + ime, besedilo.test(v.prvi) && gumb.test(v.prvi) && v.kam === kam && v.moder === (/Kupi/.test(v.prvi) || ime === "brezplacno") && v.q === (/QUICKIE/.test(v.prvi) ? "QUICKIE" : "") && !v.sirse && !s.napake.length, JSON.stringify({ ...v, napake: s.napake })); await s.zapri(); } }));
{ // stran serije: samo dogodek z njenim imenom; stavek o naslednjem izgine, ko je dogodek objavljen
  const SERIJE = JSON.parse(readFileSync(KOREN + "stran/vir/serije.json", "utf8")).serije, jazz = D({ id: 78, title: "Jazz večer", start_at: "2038-01-20T18:30:00.000Z" }), stavek = SERIJE[0].en.naslednja, o = [];
  for (const [dogodki, izpad, je] of [[[jazz, D()], false, true], [[jazz], false, false], [[], false, false], [[], true, false]]) { const s = await odpri("/quickie", { dogodki, izpad, cakaj: izpad ? 3000 : 700 }), v = await s.p.evaluate(() => { const e = document.querySelector(".uvodna [data-ce=brez]"), g = document.querySelector(".dog .g"); return { stavek: getComputedStyle(e).visibility === "visible" && !!e.offsetParent && getComputedStyle(e).opacity === "1" ? e.innerText.replace(/\s+/g, " ") : "", kam: g.offsetParent ? g.getAttribute("href") : "", vec: !!document.querySelector(".dog .vec").offsetParent }; }); if (v.stavek !== (je ? "" : stavek) || v.kam !== (je ? "/app/event/77" : "") || v.vec || s.napake.length) o.push(JSON.stringify({ ...v, napake: s.napake })); await s.zapri(); }
  ok("stran serije: samo njen dogodek, stavek o naslednjem se skrije, ko je objavljen", !o.length, o.join(" | "));
  // nerazkrita serija nosi samo stevilko risbe; vsaka razkrita ima plakat na domaci strani in svojo stran
  ok("serije.json: skrite serije so brez podatkov, razkrite imajo plakat in stran v obeh jezikih", SERIJE.length === 4 && SERIJE.every(s => "skrita" in s ? Object.keys(s).join() === "skrita" : VSE.includes("/" + s.pot) && html["/"].includes(`class="ser" href="/${s.pot}"`) && html["/sl"].includes(`class="ser" href="/sl/${s.pot}"`)));
}
for (const pot of ["/", "/quickie"]) { const s = await odpri(pot, { dogodki: [D()], cakaj: 700 }), v = await vidno(s); ok("dogodek: anglesko " + pot, /Friday, 14 May, 11 pm/.test(v.prvi) && /Buy a ticket, €10/.test(v.prvi) && !s.napake.length, JSON.stringify({ ...v, napake: s.napake })); await s.zapri(); }
// med objavo se lahko pomesata star HTML (brez gumba za ustavitev, menija ali risbe) in nova koda: preostalo mora delati
{ const c = await b.newContext({ viewport: { width: 393, height: 760 }, serviceWorkers: "block" }), p = await c.newPage(), napake = []; p.on("pageerror", e => napake.push(e.message)); await p.route(u => !u.href.startsWith(O), r => r.abort());
  await p.route(O + "/", async r => { const o = await r.fetch(), t = await o.text(), n = t.replace(/<button class="gib"[^]*?<\/button>/g, "").replace(/<dialog[^]*?<\/dialog>/, "").replace(/<li><button class="ser"[^]*?<\/li>/g, "").replace(/<div class="prostor"[^]*?<\/div>/, "").replace(/<div class="noga__klub"[^]*?<\/div>/, ""); await r.fulfill({ response: o, body: n }); });
  await p.goto(O + "/", { waitUntil: "load" }); const pike = await pocakaj(p, () => { const c = document.querySelector(".karta canvas"); return c.width > 0 && c.getContext("2d").getImageData(0, 0, c.width, c.height).data.some(x => x); }), v = await p.evaluate(() => [".gib", ".meni", ".plakat--1,.prostor", ".noga__klub"].map(q => document.querySelectorAll(q).length).join());
  ok("star HTML in nova koda: stran dela naprej", pike && v === "0,0,0,0" && !napake.length, JSON.stringify({ pike, v, napake })); await c.close(); }
{ const s = await odpri("/sl", { izpad: true, cakaj: 3000 }), v = await vidno(s); ok("dogodek: izpad backenda = nevtralno besedilo", /^Datume in vstopnice objavljamo na Instagramu\. @outly\.si$/.test(v.prvi) && v.kam === "" && !s.napake.length, JSON.stringify({ ...v, napake: s.napake })); await s.zapri(); }
{ const s = await odpri("/sl", { dogodki: [D({ ticket_price_cents: 0 })], cakaj: 700 }), v = await vidno(s); ok("dogodek: pri brezplacni vstopnici ne obljubimo e-poste", /pokaže se takoj/i.test(v.prvi) && !/po e-pošti/.test(v.prvi), JSON.stringify(v)); await s.zapri(); }

/* ---------- odprta stran: cas tece, ura naprave je lahko napacna ---------- */
const ODPRTJE = "2038-01-15T11:00:00.000Z", TECE = { lifecycle: "live", start_at: "2038-01-15T20:00:00.000Z", end_at: "2038-01-16T03:00:00.000Z" };
const TEK = [   // ime, ura naprave ob odprtju, odgovor streznika, premiki ure (stevilo = toliko sekund mine, niz = naprava popravi uro), kaj pise, cesa ne pise
  ["prodaja se odpre na odprti strani", "2038-01-15T10:59:30Z", n => [D(n > 1 ? { sales_open_at: ODPRTJE } : { on_sale: false, sales_open_at: ODPRTJE })], [30, 10], /Kupi vstopnico, 10 €/, /Prodaja se začne/],
  ["ura naprave malo prehiteva odprtje", "2038-01-15T10:59:30Z", n => [D(n > 2 ? { sales_open_at: ODPRTJE } : { on_sale: false, sales_open_at: ODPRTJE })], [30, 10, 30], /Kupi vstopnico, 10 €/, /Prodaja se začne/],
  ["nalozeno tik po odprtju, streznik se ne ve", "2038-01-15T11:00:01Z", () => [D({ on_sale: false, sales_open_at: ODPRTJE })], [], /Prodaja se začne 15\. januarja ob 12\.00\./, /ni v prodaji/],
  ["prodaja zaprta", "2038-01-15T12:00:00Z", () => [D({ on_sale: false, sales_open_at: "2038-01-10T11:00:00Z", sales_close_at: ODPRTJE })], [], /Vstopnic trenutno ni v prodaji\./, /Prodaja se začne|Kupi/],
  ["ura naprave zaostaja, prodaja se je pravkar zaprla", "2038-01-15T10:58:30Z", () => [D({ on_sale: false, sales_open_at: "2038-01-10T11:00:00Z", sales_close_at: ODPRTJE })], [], /Vstopnic trenutno ni v prodaji\./, /Prodaja se začne|Kupi/],
  ["ura naprave prehiteva, prodaja se ni odprta", "2038-01-15T11:30:00Z", () => [D({ on_sale: false, sales_open_at: ODPRTJE, sales_close_at: "2038-05-14T19:00:00Z" })], [], /Prodaja se začne 15\. januarja ob 12\.00\./, /ni v prodaji|Kupi/],
  ["ni naprodaj, ceprav je odprtje davno mimo", "2038-01-20T12:00:00Z", () => [D({ on_sale: false, sales_open_at: ODPRTJE })], [], /Vstopnic trenutno ni v prodaji\./, /Prodaja se začne|Kupi/],
  ["naprava popravi uro nazaj, stran bere naprej", "2038-01-15T10:59:30Z", n => [D(n > 1 ? { sales_open_at: ODPRTJE } : { on_sale: false, sales_open_at: ODPRTJE })], ["2038-01-15T10:58:30Z", 40, 10], /Kupi vstopnico, 10 €/, /Prodaja se začne/],
  ["razprodano medtem, ko je stran odprta", "2038-01-15T12:00:00Z", n => [D(n > 1 ? { availability: "sold_out", on_sale: true } : {})], [301], /Razprodano/, /Kupi/],
  ["dogodek se zacne na odprti strani", "2038-05-14T20:59:00Z", n => [D(n > 1 ? { lifecycle: "live" } : {})], [70], /Dogodek že poteka\./, /Prodaja/],
  ["konec dogodka na odprti strani", "2038-01-16T02:59:00Z", n => (n > 1 ? [] : [D(TECE)]), [70], /Datum naslednjega dogodka bomo objavili na Instagramu\./, /Kupi|že poteka/],
  ["konec dogodka, streznik ne odgovarja", "2038-01-16T02:59:00Z", n => (n > 1 ? null : [D(TECE)]), [70, 5, 15], /Datume in vstopnice objavljamo na Instagramu\./, /Kupi|že poteka/],
  ["brez konca: 8 ur po zacetku, streznik ne odgovarja", "2038-01-16T03:59:00Z", n => (n > 1 ? null : [D({ ...TECE, end_at: null })]), [70], /Datume in vstopnice objavljamo na Instagramu\./, /Kupi/],
  ["ura naprave zaostaja, prodaja je odprta", "2038-01-15T10:50:00Z", () => [D({ sales_open_at: ODPRTJE })], [], /Kupi vstopnico, 10 €/, /Prodaja se začne/],
  ["ura naprave prehiteva, dogodek se ni zacel", "2038-05-14T21:30:00Z", () => [D()], [], /Kupi vstopnico, 10 €/, /že poteka/],
];
await Promise.all([0, 1, 2].map(async k => { for (const [ime, ura, dogodki, premiki, je, ni] of TEK.filter((_, i) => i % 3 === k)) {
  const s = await odpri("/sl", { dogodki, ura, cakaj: 700 }); for (const x of premiki) { await (typeof x === "string" ? s.p.clock.setSystemTime(x) : s.p.clock.fastForward(x * 1000)); await s.mirno(200); }
  const v = await vidno(s); ok("cas: " + ime, je.test(v.prvi) && !ni.test(v.prvi) && !s.napake.length, JSON.stringify({ ...v, napake: s.napake })); await s.zapri();
} }));
{ // vrnitev na zavihek: konec dogodka je minil, medtem ko strani nihce ni gledal
  const s = await odpri("/sl", { dogodki: n => (n > 1 ? null : [D(TECE)]), ura: "2038-01-15T23:00:00Z", cakaj: 700 }), vidnost = x => s.p.evaluate(x => { Object.defineProperty(document, "visibilityState", { value: x, configurable: true }); document.dispatchEvent(new Event("visibilitychange")); }, x);
  await vidnost("hidden"); await s.p.clock.fastForward(12 * 36e5); await s.mirno(200); await vidnost("visible"); await s.mirno(200);
  const v = await vidno(s); ok("cas: vrnitev na zavihek naslednji dan, streznik ne odgovarja", /objavljamo na Instagramu/.test(v.prvi) && !/Kupi/.test(v.prvi) && !s.napake.length, JSON.stringify({ ...v, napake: s.napake })); await s.zapri();
}

/* ---------- videz ---------- */
const MERE = [[320, 568], [360, 740], [393, 760], [768, 1024], [900, 700], [1024, 768], [1440, 900], [1920, 1080]];
// na vsaki strani in velikosti: napis je v gumbu, stran ni sirsa od zaslona, gumb Odpri aplikacijo je v glavi, tarce so visoke vsaj 44 px, pisava Quickie samo za QUICKIE
const strani = Promise.all([0, 1, 2, 3].map(async k => { for (const pot of VSE.filter((_, i) => i % 4 === k)) {
  const dolg = D({ id: 9, title: "Najdaljše ime dogodka, ki si ga lahko nekdo sploh izmisli – Predstavitev", ticket_price_cents: 1250, availability: "few_left", venue_name: "Center urbane kulture Kino Šiška" });
  const s = await odpri(pot, { dogodki: [pot.startsWith("/sl") ? dolg : D({ ticket_price_cents: 0 })], cakaj: 500 }), slabi = [];
  for (const [width, height] of MERE) {
    await s.p.setViewportSize({ width, height }); await s.p.waitForTimeout(100);
    slabi.push(...(await s.p.evaluate(() => {
      const o = [], velikosti = new Set(), vid = e => e.offsetParent || getComputedStyle(e).position === "fixed";
      for (const e of document.querySelectorAll(".g")) { if (!vid(e)) continue; const r = document.createRange(), g = e.getBoundingClientRect(); r.selectNodeContents(e); if ([...r.getClientRects()].some(k => k.left < g.left + 6 || k.right > g.right - 6 || k.top < g.top - 1 || k.bottom > g.bottom + 1)) o.push("napis: " + e.textContent.trim()); if (getComputedStyle(e).backgroundColor === "rgb(76, 118, 255)" && !/\/app\/$|\/app\/event\/\d+$/.test(e.pathname)) o.push("moder: " + e.textContent); }
      if (document.documentElement.scrollWidth > innerWidth) o.push("stran sirsa od zaslona");
      const a = document.querySelector(".g--glava"), r = a.getBoundingClientRect(); if (r.top < 0 || r.bottom > 120 || r.right > innerWidth || a.pathname !== "/app/" || getComputedStyle(a).backgroundColor !== "rgb(76, 118, 255)") o.push("gumb v glavi");
      if (innerWidth < 1000) { const m = document.querySelector(".glava__meni").getBoundingClientRect(); if (!m.width || m.right > innerWidth || m.left < r.right) o.push("Meni ob gumbu"); }
      for (const e of document.querySelectorAll("a, button")) { if (!vid(e) || e.matches(".preskoci") || e.closest(".nasl__brez")) continue; const h = e.getBoundingClientRect(); if (h.height < 43.5 && h.width) o.push(`nizka tarca ${Math.round(h.height)}: ${e.textContent.trim() || e.className}`); }
      const h = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); for (let n; (n = h.nextNode());) { const e = n.parentElement; if (!n.data.trim() || e.closest("script, svg")) continue; const g = getComputedStyle(e), f = g.fontFamily, t = n.data.trim().slice(0, 30), nas = /^"?Naslov/.test(f); if ((nas && !e.closest("h1, h2, .dog__dan b, .meni, .ser__ime")) || (!nas && !/^"?Inter/.test(f) && !e.matches(".q")) || (/Quickie/.test(f) && n.data !== "QUICKIE")) o.push("pisava " + f + ": " + t);
        if (!e.matches(".q, .ser__ime")) velikosti.add(parseFloat(g.fontSize).toFixed(1));
        if (nas && e.offsetParent && /[ŠČŽĆĐ]/i.test(n.data)) { const r = document.createRange(), y = i => { r.setStart(n, i); r.setEnd(n, i + 1); return r.getBoundingClientRect().top; }, prva = y(n.data.search(/\S/)); if ([...n.data].some((c, i) => /[ŠČŽĆĐ]/i.test(c) && y(i) > prva + 5) && parseFloat(g.lineHeight) < parseFloat(g.fontSize) * 1.02) o.push("stresica se dotika vrste nad seboj: " + t); } }
      if (velikosti.size > 5) o.push("velikosti pisave: " + [...velikosti].join());
      return o;
    })).map(x => `${width}x${height}: ${x}`));
  }
  ok(`videz ${pot}: gumbi, sirina, tarce in pisava na ${MERE.length} velikostih`, !slabi.length && !s.napake.length, [...new Set(slabi), ...s.napake].slice(0, 8).join(" | ")); await s.zapri();
} }));
const prviZaslon = (async () => {   // velik moder gumb brez drsenja, dogodek takoj pod prvim zaslonom
  const s = await odpri("/", { dogodki: [D()], cakaj: 500 }), o = [];
  for (const [width, height] of [[320, 568], [393, 660], [393, 852], [820, 1180], [1024, 700], [1366, 650], [1440, 900]]) { await s.p.setViewportSize({ width, height }); await s.p.waitForTimeout(150); o.push(...await s.p.evaluate(() => { const r = q => document.querySelector(q).getBoundingClientRect(), h = [...document.querySelectorAll(".prvi h1 span")].map(e => e.getBoundingClientRect()), rob = parseFloat(getComputedStyle(document.querySelector(".prvi")).paddingLeft), sirina = innerWidth - 2 * rob, v = r(".prvi .g--velik"), i = r(".prvi .g--obroba"); const gib = r(".prvi .gib"); return [r(".prvi h1").top > r(".glava").bottom - 2, h.every(x => gib.right < x.left || gib.left > x.right || gib.bottom < x.top + x.height * .15 || gib.top > x.bottom - x.height * .2), h.at(-1).bottom < v.top + 1, (Math.max(...h.map(x => x.right)) - rob) / sirina > .84, Math.max(...h.map(x => x.right)) <= innerWidth - rob + 1, v.bottom <= innerHeight && v.height >= 56, i.bottom <= innerHeight || innerHeight < 700, v.height * v.width > i.height * i.width, Math.abs(r(".nasl").top - r(".prvi").bottom) < 2]; })); }
  ok("prvi zaslon: slogan cez skoraj celo sirino, Odpri aplikacijo in iPhone vidna brez drsenja, dogodek takoj pod njim", o.every(Boolean), o.join()); await s.zapri();
})();
const barva = ime => `(() => { const c = document.querySelector("${ime} canvas"); if (!c || !c.width) return 0; const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data; let n = 0, h = 0; for (let i = 3; i < d.length; i += 4) if (d[i]) { n++; h = (h * 31 + d[i - 1] + d[i] * 7 + i) | 0; } return { n, h }; })()`;
const RISBE = [["/", ".karta"], ["/", ".plakat--1"], ["/", ".plakat--2"], ["/", ".plakat--3"], ["/", ".prostor"], ["/", ".noga__klub"]];
const risbe = Promise.all([0, 1].map(async k => { for (const [pot, ime] of RISBE.filter((_, i) => i % 2 === k)) {   // tece -> gumb ustavi (kadar ostane) -> spet tece
  const s = await odpri(pot, { cakaj: 300 }), beri = () => s.p.evaluate(barva(ime)), tece = async stoji => { const a = await beri(); let c; for (let i = 0; i < (stoji ? 1 : 8); i++) { await s.p.waitForTimeout(450); c = await beri(); if (a.h !== c.h) break; } return [a.n > 200 && c.n > 200, a.h !== c.h]; };
  await s.p.evaluate(q => document.querySelector(q).scrollIntoView({ block: "center", behavior: "instant" }), ime); await s.p.waitForTimeout(300); const v1 = await tece();
  await s.p.evaluate(() => document.querySelector(".gib").click()); await s.p.waitForTimeout(150); const v2 = await tece(true), oznaka = await s.p.evaluate(() => [...document.querySelectorAll(".gib")].map(g => g.getAttribute("aria-label")).join());
  await s.p.evaluate(() => document.querySelector(".gib").click()); await s.p.waitForTimeout(150); const v3 = await tece();
  ok(`risba ${pot} ${ime}: tece, gumb jo ustavi (ne izgine) in spet zazene`, v1.join() === "true,true" && v2.join() === "true,false" && v3.join() === "true,true" && /^Start/.test(oznaka) && !s.napake.length, JSON.stringify({ v1, v2, v3, oznaka, napake: s.napake })); await s.zapri();
} }));
const manjGibanja = (async () => {
  const c = await b.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: "block", reducedMotion: "reduce" }), p = await c.newPage(), o = []; await p.route(u => !u.href.startsWith(O), r => r.abort());
  await p.goto(O + "/", { waitUntil: "load" });
  for (const q of [".karta", ".plakat--3", ".noga__klub"]) { await p.evaluate(q => document.querySelector(q).scrollIntoView({ block: "center", behavior: "instant" }), q); await p.waitForTimeout(250); const a = await p.evaluate(barva(q)); await p.waitForTimeout(350); const d = await p.evaluate(barva(q)); o.push(a.n > 200 && a.h === d.h); }
  const css = await p.evaluate(() => document.getAnimations().filter(a => a.playState === "running" && a.effect.getComputedTiming().iterations === Infinity).length);
  ok("manj gibanja: risbe so narisane in mirujejo, neskoncnih animacij ni", o.every(Boolean) && css === 0, JSON.stringify({ o, css })); await c.close();
})();
const plakati = (async () => {   // stirje enako veliki plakati z enako visokimi imeni; trije skriti brez besedila na podobi, vsak drugacen, na dotik se odzove in potem zapre
  const s = await odpri("/", { cakaj: 300 }), mere = []; await s.p.evaluate(async () => { const i = document.querySelector(".plakat img"); i.loading = "eager"; await i.decode(); await document.fonts.ready; });
  for (const [width, height, vrsta] of [[320, 568, 2], [393, 852, 2], [820, 1180, 4], [1024, 768, 4], [1440, 900, 4], [1920, 1080, 4]]) { await s.p.setViewportSize({ width, height }); await s.p.waitForTimeout(80);
    const v = await s.p.evaluate(() => { const r = [...document.querySelectorAll(".stena .plakat")].map(e => e.getBoundingClientRect()), l = [...document.querySelectorAll(".stena .ser__ime")].map(e => e.getBoundingClientRect()), i = document.querySelector(".plakat img"), q = document.querySelector(".ser__ime .q").getBoundingClientRect(), sek = document.querySelector(".stena").getBoundingClientRect();
      return [r.length, r.filter(x => Math.abs(x.top - r[0].top) < 1).length, r.every(x => Math.abs(x.width - r[0].width) < 1 && Math.abs(x.height - r[0].height) < 1), Math.abs(r.at(-1).right - innerWidth) < 1 && r[0].left === 0, Math.abs(r[0].height - r[0].width * 4 / 3) < 1, Math.abs(i.naturalWidth / i.naturalHeight - .75) < .01 && getComputedStyle(i).filter === "none", l.every(x => Math.abs(x.height - l[0].height) < 1), q.width < r[0].width * .95 && q.width > r[0].width * .7, innerWidth < 360 || sek.height < innerHeight - 64].join(); }); if (v !== `4,${vrsta},true,true,true,true,true,true,true`) mere.push(`${width}: ${v}`); }
  ok("plakati: QUICKIE in trije skriti so enako veliki, 3:4, od roba do roba, z enako velikimi imeni, vsi stirje na enem zaslonu", !mere.length, mere.join(" | "));
  await s.p.setViewportSize({ width: 1440, height: 900 }); const skriti = await s.p.evaluate(() => [...document.querySelectorAll("button.ser")].map(e => [e.innerText.trim(), e.getAttribute("aria-label"), e.querySelector(".plakat").textContent, e.querySelectorAll("[title], [alt], [aria-label], a").length, e.closest("a") === null].join()).join("|"));
  const koda = readFileSync(KOREN + "stran/plakati.js", "utf8"); ok("skriti plakati: brez besedila, namiga ali datuma v strani in kodi", skriti === Array(3).fill("?,Unrevealed series,,0,true").join("|") && !/fillText|strokeText|drawImage\((?!G,)|https?:|20\d\d-|besed/.test(koda.replace(/\/\*[^]*?\*\//g, "")), skriti);
  await s.p.evaluate(() => document.querySelector(".gib").click()); const slabi = [];
  for (const n of [1, 2, 3]) { const q = ".plakat--" + n; await s.p.mouse.move(2, 2); await s.p.evaluate(q => document.querySelector(q).scrollIntoView({ block: "center", behavior: "instant" }), q); await s.p.waitForTimeout(200); const r = await s.p.locator(q).boundingBox(), prej = await s.p.evaluate(barva(q)); await s.p.mouse.move(r.x + r.width * .4, r.y + r.height * .5, { steps: 6 }); await s.p.waitForTimeout(150); const med = await s.p.evaluate(barva(q)); if (prej.h === med.h || prej.n < 200) slabi.push(q); }
  // tipkovnica: Enter na skritem plakatu ga odpre in po poldrugi sekundi zapre tudi pri ustavljenem gibanju
  await s.p.mouse.move(2, 2); await s.p.waitForTimeout(150); const kp = await s.p.evaluate(barva(".plakat--1")); await s.p.focus(".ser:has(.plakat--1)"); await s.p.keyboard.press("Enter"); await s.p.waitForTimeout(200); const kod = await s.p.evaluate(barva(".plakat--1")); await s.p.waitForTimeout(1900); const kz = await s.p.evaluate(barva(".plakat--1"));
  ok("skriti plakati: odzovejo se tudi na tipkovnico", kp.h !== kod.h && kod.h !== kz.h, JSON.stringify([kp, kod, kz]));
  await s.p.mouse.move(2, 2); await s.p.evaluate(() => document.querySelector(".gib").click());   // zavesa: med dotikom razmaknjena, po dobri sekundi spet zaprta, ceprav je miska se tam. Merimo svetle pike sredi plakata
  const reza = () => s.p.evaluate(() => { const c = document.querySelector(".plakat--3 canvas"), y = Math.round(c.height * .45), d = c.getContext("2d").getImageData(0, y, c.width, 1).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 1] > 125) n++; return n / c.width; }), r = await s.p.locator(".plakat--3").boundingBox(); let najvec = 0, najmanj = 1; await s.p.mouse.move(r.x + r.width * .5, r.y + r.height * .5, { steps: 3 });
  for (let i = 0; i < 160 && !(najvec > .2 && najmanj < najvec / 3); i++) { await s.p.waitForTimeout(100); const x = await reza(); if (x > najvec) { najvec = x; najmanj = 1; } else najmanj = Math.min(najmanj, x); }
  ok("skriti plakati: vsi trije se odzovejo, zavesa se odpre in sama zapre", !slabi.length && najvec > .2 && najmanj < najvec / 3 && !s.napake.length, JSON.stringify({ slabi, najvec, najmanj, napake: s.napake })); await s.zapri();
})();
const noga = (async () => {
  const PODJETJE = JSON.parse(readFileSync(KOREN + "stran/vir/besedilo.json", "utf8")), slabe = VSE.filter(p => { const n = html[p].slice(html[p].indexOf("<footer")), j = p.startsWith("/sl") ? "sl" : "en"; return !n.includes(PODJETJE[j].noga_podjetje) || (n.match(/<nav /g) || []).length !== 4 || !/noga__klub[^]*<canvas>/.test(n); });
  ok("noga: stirje stolpci, podatki podjetja in klub na vseh straneh", !slabe.length, slabe.join(" "));
  const s = await odpri("/team", { cakaj: 200 }), v = await s.p.evaluate(() => { const l = [...document.querySelectorAll(".ekipa .oseba")].map(e => e.innerText.replace(/\s+/g, " ")); return [l.length, l.every(x => x.split(" ").length > 2), document.querySelectorAll(".ekipa img").length, /@|\+386/.test(document.querySelector("main").innerText)].join(); });
  ok("ekipa: pet ljudi z vlogami, brez slik in brez osebnih kontaktov", v === "5,true,0,false", v); await s.zapri();
})();
// logotipi in slike ekipe: zgradimo kopijo z izmisljenimi slikami, da se preizkusi tudi, kar se ni objavljeno
const polna = (async () => {
  const M = mkdtempSync(join(tmpdir(), "outly-stran-")) + "/"; let s2;
  try {
    cpSync(KOREN + "stran", M + "stran", { recursive: true }); cpSync(KOREN + "_headers", M + "_headers"); for (const m of ["assets", "webapp"]) symlinkSync(KOREN + m, M + m); mkdirSync(M + "stran/logotipi", { recursive: true });
    const lik = (b, v) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 ${v}"><rect width="400" height="${v}" fill="${b}"/><circle cx="200" cy="200" r="90" fill="#fff"/></svg>`;
    for (let i = 1; i < 8; i++) writeFileSync(`${M}stran/logotipi/test-${i}.svg`, lik("#222", 400)); writeFileSync(M + "stran/slike/test-oseba.svg", lik("#345", 500));
    const e = JSON.parse(readFileSync(M + "stran/vir/ekipa.json", "utf8")); e.ljudje.forEach((o, i) => { if (i < 3) o.slika = "/stran/slike/test-oseba.svg"; }); writeFileSync(M + "stran/vir/ekipa.json", JSON.stringify(e));
    s2 = await strezi(M); const o = [];
    for (const n of [4, 7]) {
      writeFileSync(M + "stran/vir/logotipi.json", JSON.stringify({ prazna_mesta: 0, logotipi: Array.from({ length: n }, (_, i) => ({ ime: "Test " + (i + 1), datoteka: `test-${i + 1}.svg` })) })); execFileSync(process.execPath, [M + "stran/vir/zgradi.mjs"], { stdio: "pipe" });
      const c = await b.newContext({ serviceWorkers: "block" }), p = await c.newPage(); await p.route(u => !u.href.startsWith(s2.naslov), r => r.abort());
      for (const [width, vrsta] of [[320, 2], [393, 2], [768, 4], [1440, 4], [1920, 4]]) {
        await p.setViewportSize({ width, height: 800 }); await p.goto(s2.naslov + "/", { waitUntil: "load" });
        const v = await p.evaluate(async () => { const l = [...document.querySelectorAll(".logotipi img")]; l.forEach(i => { i.loading = "eager"; }); await Promise.all(l.map(i => i.decode())); const r = l.map(i => i.getBoundingClientRect()); return { n: l.length, vrsta: r.filter(x => Math.abs(x.top - r[0].top) < 2).length, prav: r.every(x => Math.abs(x.width - x.height) < 1 && Math.abs(x.width - r[0].width) < 1 && x.width <= 200.5 && x.width > 110), alt: l.every(i => /^Test \d$/.test(i.alt)), h: !!document.querySelector(".sod__l h3"), sirse: document.documentElement.scrollWidth > innerWidth }; });
        if (v.n !== n || v.vrsta !== vrsta || !v.prav || !v.alt || !v.h || v.sirse) o.push(`${n}@${width} ${JSON.stringify(v)}`);
      }
      if (n === 4) for (const width of [320, 393, 1440]) { await p.setViewportSize({ width, height: 800 }); await p.goto(s2.naslov + "/team", { waitUntil: "load" }); const v = await p.evaluate(() => [document.querySelectorAll(".oseba img").length, [...document.querySelectorAll(".oseba")].every(e => { const h = e.querySelector("h2").getBoundingClientRect(), i = e.querySelector("img")?.getBoundingClientRect(); return h.width > 40 && (!i || (i.width > 80 && (i.right <= h.left + 1 || i.bottom <= h.top + 1 || h.right <= i.left + 1))); }), document.documentElement.scrollWidth > innerWidth].join()); if (v !== "3,true,false") o.push(`ekipa@${width} ${v}`); }
      await c.close();
    }
    ok("logotipi (4 in 7) in slike ekipe: enaki kvadrati do 200 px, nic se ne prekriva", !o.length, o.join(" | "));
    ok("brez logotipov razdelka S kom sodelujemo ni", JSON.parse(readFileSync(KOREN + "stran/vir/logotipi.json", "utf8")).logotipi.length > 0 || !/sod__l|logotipi/.test(html["/"] + html["/sl"]));
  } finally { s2?.zapri(); rmSync(M, { recursive: true, force: true }); }
})();
const tipkovnica = (async () => {
  const s = await odpri("/", { dogodki: [D()], cakaj: 400 }); await s.p.focus(".glava__meni"); await s.p.keyboard.press("Enter"); await s.p.waitForTimeout(100);
  const odprt = await s.p.evaluate(() => [document.querySelector(".meni").open, document.querySelector(".meni").contains(document.activeElement)].join()); await s.p.keyboard.press("Escape"); await s.p.waitForTimeout(100);
  const zaprt = await s.p.evaluate(() => [document.querySelector(".meni").open, document.activeElement.className].join());
  await s.p.click(".glava__meni"); await s.p.click('.meni a[href="/#sodelovanja"]'); await s.p.waitForFunction(() => { const y = document.querySelector(".sod h2").getBoundingClientRect().top; return y > 40 && y < innerHeight; }, null, { timeout: 8000 }).catch(() => { }); const skok = await s.p.evaluate(() => { const r = document.querySelector(".sod h2").getBoundingClientRect(); return [document.querySelector(".meni").open, location.hash, r.top > 40 && r.top < innerHeight].join(); });
  ok("meni: odpre se s tipkovnico, Escape vrne fokus, povezava na razdelek zapre meni in pride tja", odprt === "true,true" && zaprt === "false,glava__meni" && skok === "false,#sodelovanja,true", [odprt, zaprt, skok].join(" | "));
  await s.p.keyboard.press("Tab"); const f = await s.p.evaluate(() => [".dog .g", ".sod__k a", ".glava__logo", ".noga nav a"].map(q => { const e = document.querySelector(q); e.focus({ preventScroll: true }); const c = getComputedStyle(e); return c.outlineStyle + " " + c.outlineColor; }));
  ok("okvir izbranega elementa: na svetlem temen, na temnem bel", f.join() === ["solid rgb(11, 14, 26)", "solid rgb(11, 14, 26)", "solid rgb(255, 255, 255)", "solid rgb(255, 255, 255)"].join(), f.join(" | ")); await s.zapri();
})();
const brezJs = (async () => {   // brez skriptov: vsebina in povezave vidne, gumbov, ki bi rabili skript, ni
  const c = await b.newContext({ viewport: { width: 393, height: 760 }, javaScriptEnabled: false }), p = await c.newPage(), o = [];
  for (const pot of Object.values(POTI).map(x => x[0])) { await p.goto(O + pot, { waitUntil: "load" });
    const v = await p.evaluate(() => { const vid = e => { const r = e.getBoundingClientRect(), c = getComputedStyle(e); return r.width > 0 && r.height > 0 && c.visibility === "visible" && c.opacity === "1"; }; return { skrito: [...document.querySelectorAll("main h1, main h2, main p, .noga a, .glava .g")].filter(e => !vid(e) && !e.closest(".dog, .sr") && !e.matches(".sr")).map(e => e.textContent.trim().slice(0, 30)), gumbi: [...document.querySelectorAll(".gib, .film__g, .glava__meni")].filter(vid).length, nav: [...document.querySelectorAll('a[href="/#events"], a[href="/tickets"]')].some(vid) }; });
    if (v.skrito.length || v.gumbi || !v.nav) o.push(pot + " " + JSON.stringify(v)); }
  ok("brez skriptov: vsebina in povezave so vidne, praznih gumbov ni", !o.length, o.join(" | ")); await c.close();
})();
const kontrast = (async () => {   // visoki kontrast sistema: gumba za ustavitev in glavni gumb ostanejo vidni
  const v = await Promise.all(["light", "dark"].map(async colorScheme => { const c = await b.newContext({ viewport: { width: 393, height: 760 }, serviceWorkers: "block", forcedColors: "active", colorScheme }), p = await c.newPage(); await p.route(u => !u.href.startsWith(O), r => r.abort()); await p.goto(O + "/", { waitUntil: "load" });
    const x = await p.evaluate(() => { const c = q => getComputedStyle(document.querySelector(q)), g = c(".gib"), a = c(".prvi .g--velik"), h = c(".prvi h1"); return [matchMedia("(forced-colors:active)").matches, g.color !== g.backgroundColor, a.borderStyle !== "none" && a.borderWidth !== "0px", h.color !== c("body").backgroundColor].join(); }); await c.close(); return x; }));
  ok("visoki kontrast: gumbi in naslov so vidni", v.every(x => x === "true,true,true,true"), v.join(" | "));
})();
await Promise.all([strani, prviZaslon, risbe]); await Promise.all([manjGibanja, plakati, noga, polna, tipkovnica, brezJs, kontrast]);

await b.close(); streznik.zapri(); console.log(slabo ? `\nNE DELA: ${slabo}` : "\nVse v redu."); process.exit(slabo ? 1 : 0);
