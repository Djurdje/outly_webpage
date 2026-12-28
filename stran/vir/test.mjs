// Regresijski test domace strani (/ in /en): vhodi (stran/vhod.js) in naslednji dogodek (stran/dogodek.js).
// Raba (iz korena repozitorija): node stran/vir/test.mjs      Playwright + Chromium, ~20 s, izhod 1 = nekaj ne dela.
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
async function odpri(pot, { dogodki = [], izpad = false, namescena = false, cakaj = 500 } = {}) {
  const c = await b.newContext({ viewport: { width: 393, height: 760 }, serviceWorkers: "block" }), p = await c.newPage(), napake = [], obiskano = [];
  await p.clock.setFixedTime("2027-01-10T12:00:00Z");
  if (namescena) await c.addInitScript(() => Object.defineProperty(navigator, "standalone", { value: true }));
  p.on("pageerror", e => napake.push(e.message)); p.on("dialog", d => { napake.push("OKNO " + d.message()); d.dismiss(); });
  p.on("console", m => { if (m.type() === "error" && !(izpad && /Failed to load/.test(m.text()))) napake.push(m.text().slice(0, 200)); });
  p.on("framenavigated", f => { if (f === p.mainFrame()) obiskano.push(f.url().replace(O, "")); });
  await p.route(u => !u.href.startsWith(O), r => (!/\/events\?clubId=6&upcoming=true&lite=true$/.test(r.request().url()) || izpad ? r.abort() : r.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(dogodki) })));
  await p.goto(O + pot, { waitUntil: "load" }).catch(() => { }); await p.waitForTimeout(cakaj); return { p, napake, obiskano, zapri: () => c.close() };
}

/* ---------- vhodi ---------- */
const VHODI = [["/", "/"], ["/en", "/en"], ["/index.html", "/"], ["/?utm_source=ig", "/?utm_source=ig"], ["/#vstopnice", "/#vstopnice"], ["/en#partnerji", "/en#partnerji"],
  ["/?ref=KODA", "/about?ref=KODA"], ["/#waitlist", "/about#waitlist"], ["/#access_token=A&type=recovery", "/about#access_token=A&type=recovery"], ["/#error=access_denied&error_code=otp_expired", "/about#error=access_denied&error_code=otp_expired"],
  ["/?code=abc", "/about?code=abc"], ["/nekaj?a=1", "/?a=1"], ["/", "/app/", true], ["/#access_token=A", "/about#access_token=A", true], ["/app/event/35", "/app/event/35"]];
await Promise.all([0, 1, 2].map(async k => { for (const [pot, cilj, namescena] of VHODI.filter((_, i) => i % 3 === k)) { const s = await odpri(pot, { namescena, cakaj: 350 }); ok(`${namescena ? "[namescena] " : ""}${pot} -> ${cilj}`, s.obiskano.includes(cilj) && s.obiskano.length < 5, s.obiskano.join(" -> ")); await s.zapri(); } }));
const razdelki = (await (await fetch(O + "/")).text()).match(/ id="[^"]+"/g).map(x => x.slice(5, -1)), znani = readFileSync(KOREN + "stran/vhod.js", "utf8").match(/RAZDELKI = \[([^\]]+)\]/)[1];
const sidra = [...new Set((await (await fetch(O + "/")).text()).match(/href="#[^"]+"/g).map(x => x.slice(7, -1)))];
ok("vsako sidro na strani ima razdelek in je v RAZDELKI (vhod.js)", sidra.every(s => razdelki.includes(s) && znani.includes(`"${s}"`)), sidra.join(", "));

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
  ["tuji, demo, koncani in pokvarjeni se ne pokazejo", [D({ club_id: 9 }), D({ is_demo: true }), D({ lifecycle: "ended" }), D({ start_at: "ni datum" }), D({ title: " " }), D({ id: "77/../x" }), null], /Datum bomo objavili/, /Poglej, kako je bilo/, "#posnetek"],
  ["koda v podatkih ostane besedilo", [D({ title: "<img src=x onerror=alert(1)> – <script>alert(2)</script>", venue_name: "<b>x</b>" })], /<img src=x onerror=alert\(1\)>/, /Kupi/, "/app/event/77"],
];
await Promise.all([0, 1].map(async k => { for (const [ime, dogodki, besedilo, gumb, kam] of STANJA.filter((_, i) => i % 2 === k)) { const s = await odpri("/", { dogodki, cakaj: 700 }), v = await vidno(s); ok("dogodek: " + ime, besedilo.test(v.prvi) && gumb.test(v.prvi) && v.kam === kam && !v.sirse && !s.napake.length, JSON.stringify({ ...v, napake: s.napake })); await s.zapri(); } }));
{ const s = await odpri("/en", { dogodki: [D()], cakaj: 700 }), v = await vidno(s); ok("dogodek: anglesko", /Saturday, 13 February, 11 pm/.test(v.prvi) && /Buy a ticket, €10/.test(v.prvi) && !s.napake.length, JSON.stringify({ ...v, napake: s.napake })); await s.zapri(); }
{ const s = await odpri("/", { izpad: true, cakaj: 3000 }), v = await vidno(s); ok("dogodek: izpad backenda = nevtralno besedilo", /Datume in vstopnice objavljamo na Instagramu\./.test(v.prvi) && v.kam === "#posnetek" && !s.napake.length, JSON.stringify({ ...v, napake: s.napake })); await s.zapri(); }

await b.close(); streznik.close(); console.log(slabo ? `\nNE DELA: ${slabo}` : "\nVse v redu."); process.exit(slabo ? 1 : 0);
