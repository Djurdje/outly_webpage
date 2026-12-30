// Brskalniski preizkus skenerja vstopnic (outly_webpage#125): s povezavo NAJPREJ streznik. Playwright (Chromium), laznih pet
// stvari: backend s SKUPNIM stanjem vstopnic za oba telefona, Supabase seja, kamera (platno), BarcodeDetector, ura nic. Podpis
// kod je testni par Ed25519, ustvarjen ob zagonu (brez skrivnosti). Nic ne gre v produkcijo: vse tuje je prestrezeno.
//   node webapp/orodja/sken/dva-telefona.mjs                 # trenutna koda
//   node webapp/orodja/sken/dva-telefona.mjs --ref <commit>  # isti scenariji proti kodi s commita (c42ebee: mora PASTI)
//   ... --samo S1,S4    --ref c42ebee --datoteke sken/motor.js (mesanica razlicic)    SKEN_PORT=8772    SKEN_POSNETKI=/pot/mapa
import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require("playwright")); }
catch { ({ chromium } = require(path.join(execFileSync("npm", ["root", "-g"]).toString().trim(), "playwright"))); }

const KOREN = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const arg = i => (process.argv.indexOf(i) >= 0 ? process.argv[process.argv.indexOf(i) + 1] : null);
const ref = arg("--ref");
const samo = arg("--samo") ? arg("--samo").split(",") : null;
const stare = arg("--datoteke") ? arg("--datoteke").split(",") : null;   // mesanica: s commita --ref samo te datoteke
const PORT = Number(process.env.SKEN_PORT || 8771);
const POSNETKI = process.env.SKEN_POSNETKI || "";
const BAZA = `http://127.0.0.1:${PORT}`;
const API = "https://outly-backend-roy3.onrender.com";

/* ---------- strezniska lupina: _redirects (/app/*) in CSP iz _headers ---------- */
const TIPI = { ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".html": "text/html", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json", ".woff2": "font/woff2", ".svg": "image/svg+xml" };
const CSP = /^\/app\/\*\n\s+Content-Security-Policy: (.+)$/m.exec(fs.readFileSync(path.join(KOREN, "_headers"), "utf8"))[1];
const predpomnilnik = new Map();
function datoteka(p) {
  if (!predpomnilnik.has(p)) {
    let v = null;
    try { v = ref && (!stare || stare.some(x => p.endsWith(x))) ? execFileSync("git", ["show", `${ref}:${p}`], { cwd: KOREN, maxBuffer: 1 << 25, stdio: ["ignore", "pipe", "ignore"] }) : fs.readFileSync(path.join(KOREN, p)); } catch { /* 404 */ }
    predpomnilnik.set(p, v);
  }
  return predpomnilnik.get(p);
}
const streznik = http.createServer((q, o) => {
  let p = decodeURIComponent(new URL(q.url, BAZA).pathname);
  const app = p === "/app" || p.startsWith("/app/");
  p = app ? "app/index.html" : p.slice(1);
  const v = p.includes("..") ? null : datoteka(p);
  if (!v) { o.writeHead(404); o.end(); return; }
  const glave = { "Content-Type": TIPI[path.extname(p)] || "application/octet-stream", "Cache-Control": "no-cache" };
  if (app || p.startsWith("webapp/js/sken/")) glave["Content-Security-Policy"] = CSP;
  o.writeHead(200, glave); o.end(v);
});

/* ---------- kode ---------- */
const par = crypto.generateKeyPairSync("ed25519");
const JAVNI = par.publicKey.export({ format: "der", type: "spki" }).subarray(-32).toString("base64url");
function koda(serial) {
  const s = "o2." + Buffer.from(JSON.stringify({ v: 2, t: serial, e: 7, i: Math.floor(Date.now() / 1000), k: "k1" })).toString("base64url");
  return s + "." + crypto.sign(null, Buffer.from(s), par.privateKey).toString("base64url");
}
const serialOd = qr => JSON.parse(Buffer.from(qr.split(".")[1], "base64url")).t;

/* ---------- lazni backend: eno stanje vstopnic za vse telefone scenarija ---------- */
function novSvet() {
  const vstopnice = new Map(), ids = new Map();
  let st = 0;
  const nova = (p = {}) => {
    const serial = crypto.randomUUID();
    const v = { serial, status: "valid", used_at: null, holder_username: "guest" + (++st), is_vip: false, table_label: "", package_name: "", is_guest_list: false, naSeznamu: true, ...p };
    vstopnice.set(serial, v);
    return { ...v, qr: koda(serial) };
  };
  return { vstopnice, ids, nova };
}
const zakasni = ms => new Promise(ok => setTimeout(ok, ms));
const obvisi = () => new Promise(() => {});

async function telefon(brskalnik, svet, { sirina = 393, jezik = "en", kontekst = null, naprave = {} } = {}) {
  const t = { nacin: "ok", zamik: 0, seznam: "ok", dogodki: "ok", paketi: [], napake: [], seznamov: 0, naSeznamu: true, ...naprave };
  const ctx = kontekst || await brskalnik.newContext({ viewport: { width: sirina, height: 850 }, serviceWorkers: "block", locale: "en-GB" });
  t.ctx = ctx;
  if (!kontekst) {
    await ctx.addInitScript(([jez]) => {
      localStorage.setItem("outly_jezik", JSON.stringify(jez));
      if (!localStorage.getItem("sb-zbewqcxnvrwebxonvebx-auth-token")) localStorage.setItem("sb-zbewqcxnvrwebxonvebx-auth-token", JSON.stringify({ access_token: "a.b.c", refresh_token: "r", token_type: "bearer", expires_in: 36000, expires_at: Math.floor(Date.now() / 1000) + 36000, user: { id: "u1", email: "v@example.com", app_metadata: { provider: "email" }, user_metadata: {} } }));
      window.__kode = []; window.__detect = "ok";
      // premik stenske ure (vratar popravi uro): samo Date, ne performance.now
      { const D0 = Date; window.__premik = 0; window.Date = class extends D0 { constructor(...a) { if (a.length) super(...a); else super(D0.now() + window.__premik); } static now() { return D0.now() + window.__premik; } }; }
      if (sessionStorage.getItem("__detect")) window.__detect = sessionStorage.getItem("__detect");
      window.BarcodeDetector = class {
        static async getSupportedFormats() { return ["qr_code"]; }
        detect() {
          if (window.__detect === "throw") return Promise.reject(new Error("detect"));
          if (window.__detect === "hang") return new Promise(() => {});
          return Promise.resolve(window.__kode.map(rawValue => ({ rawValue })));
        }
      };
      const platno = document.createElement("canvas"); platno.width = 640; platno.height = 640;
      const c = platno.getContext("2d");
      window.__qr = null;   // { n, biti } za pravo kodo na sliki (jsQR)
      setInterval(() => {
        c.fillStyle = "#fff"; c.fillRect(0, 0, 640, 640);
        if (window.__qr) { const { n, biti } = window.__qr, m = Math.floor(560 / n), o = Math.floor((640 - m * n) / 2); c.fillStyle = "#000"; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (biti[y * n + x] === "1") c.fillRect(o + x * m, o + y * m, m, m); }
      }, 100);
      navigator.mediaDevices.getUserMedia = async () => platno.captureStream(10);
      // dnevnik kartic in stevca "Waiting"
      window.__kartice = []; window.__caka = [];
      let zadnja = null;
      new MutationObserver(() => {
        const e = document.querySelector('[data-testid="rezultat"]');
        if (e && e !== zadnja) window.__kartice.push({ ob: performance.now(), tip: e.dataset.tip, barva: e.classList.contains("ok") ? "zelena" : e.classList.contains("ne") ? "rdeca" : "rumena", besedilo: e.innerText });
        else if (e && window.__kartice.length && window.__kartice.at(-1).tip !== e.dataset.tip) window.__kartice.push({ ob: performance.now(), tip: e.dataset.tip, barva: e.classList.contains("ok") ? "zelena" : e.classList.contains("ne") ? "rdeca" : "rumena", besedilo: e.innerText });
        zadnja = e;
        const w = document.querySelector('[data-testid="caka"]');
        if (w && window.__caka.at(-1) !== w.textContent) window.__caka.push(w.textContent);
      }).observe(document, { subtree: true, childList: true, characterData: true, attributes: true });
    }, [jezik]);
    await ctx.route(url => !url.href.startsWith(BAZA), async route => {
      const u = new URL(route.request().url()), m = route.request().method();
      const glave = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*", "Access-Control-Allow-Methods": "*" };
      const json = (status, telo) => route.fulfill({ status, headers: glave, contentType: "application/json", body: JSON.stringify(telo) }).catch(() => {});
      if (u.hostname.endsWith("supabase.co")) return u.pathname.includes("/token") && t.zeton === "hang" ? obvisi() : json(200, {});
      if (u.origin !== API) return route.abort();
      if (m === "OPTIONS") return json(204, {});
      const p = u.pathname;
      if (p === "/me") return json(200, { id: 1, email: "v@example.com", role: "user", username: "vratar", onboarded_at: "2026-01-01T00:00:00Z", clubs: [{ id: 1, club_id: 1, name: "Klub", role: "doorman" }] });
      if (p === "/business/scan-key") return json(200, { alg: "Ed25519", kid: "k1", public_key: JAVNI });
      if (p === "/business/events") {
        if (t.dogodki === "hang") return obvisi();
        return json(200, [{ id: 7, title: "Noc", start_at: new Date(Date.now() - 3600e3).toISOString(), end_at: new Date(Date.now() + 4 * 3600e3).toISOString(), status: "published" }]);
      }
      if (p === "/business/events/7/scan-list") {
        t.seznamov++;
        if (t.seznam !== "ok") return json(Number(t.seznam), { message: "busy" });
        return json(200, { event_id: 7, kid: "k1", generated_at: new Date().toISOString(), transferred_serials: [],
          tickets: t.naSeznamu ? [...svet.vstopnice.values()].filter(v => v.naSeznamu) : [] });
      }
      if (p === "/business/tickets/scan-batch") {
        const { scans } = route.request().postDataJSON();
        const p2 = (t.pravilo && t.pravilo(scans, t.paketi.length + 1)) || {};   // { nacin, zamik, pred } za ta klic
        const nacin = p2.nacin || t.nacin;
        t.paketi.push({ ob: Date.now(), scans, nacin });
        const obdelaj = () => scans.map(s => {
          const serial = serialOd(s.qr), v = svet.vstopnice.get(serial), kljuc = s.device_id + "|" + s.client_scan_id;
          if (t.napakaZa && t.napakaZa.has(serial)) return { client_scan_id: s.client_scan_id, serial, result: "error", used_at: null };
          if (svet.ids.has(kljuc)) return { client_scan_id: s.client_scan_id, serial, ...svet.ids.get(kljuc) };
          let r;
          if (!v) r = { result: "unknown", used_at: null };
          else if (v.zavrni) r = { result: v.zavrni, used_at: null };
          else if (v.status === "used") r = { result: "already_used", used_at: v.used_at };
          else { v.status = "used"; v.used_at = new Date().toISOString(); r = { result: "ok", used_at: v.used_at }; svet.ids.set(kljuc, r); }
          return { client_scan_id: s.client_scan_id, serial, ...r };
        });
        if (nacin === "hang") return obvisi();
        if (nacin === "izgubljen") { obdelaj(); return obvisi(); }   // streznik vpise, odgovor se izgubi
        if (nacin === "error") return json(200, { results: scans.map(s => ({ client_scan_id: s.client_scan_id, result: "error" })) });
        if (nacin === "prazen") return json(200, { results: [] });
        if (nacin === "smet") return route.fulfill({ status: 200, headers: glave, body: "<html>" }).catch(() => {});
        if (/^\d+$/.test(nacin)) return json(Number(nacin), { message: nacin === "404" ? "Club not found." : nacin === "403" ? "Forbidden." : "Too many." });
        const zamik = p2.zamik ?? t.zamik;
        if (zamik) await zakasni(zamik);
        if (p2.status) return json(p2.status, { message: "gateway" });
        if (p2.pred) await p2.pred();
        return json(200, { results: obdelaj() });
      }
      return json(200, []);
    });
  }
  const page = await ctx.newPage();
  t.page = page;
  page.on("pageerror", e => t.napake.push(String(e)));
  page.on("console", m => { if (m.type() === "error" && !/Failed to load resource|ERR_|net::/.test(m.text())) t.napake.push(m.text()); });
  await page.goto(BAZA + "/app/business/1/scan");
  await pripravljen(t, svet);
  return t;
}
async function pripravljen(t, svet) {
  await t.page.locator('[data-testid="stevec-noter"]').waitFor({ timeout: 15000 });
  await t.page.locator("video.skener-video:not(.skrito-video)").waitFor({ timeout: 15000 });
  if (svet.vstopnice.size && t.seznam === "ok") await t.page.waitForFunction(() => /\d/.test(document.querySelector('[data-testid="seznam"]')?.textContent || ""), null, { timeout: 15000 });
}
/** Pokaze kodo(e), pocaka na novo kartico; vrne { ...kartica, ms }. Kodo nato umakne (razen drzi). */
async function skeniraj(t, qr, { drzi = false, meja = 9000 } = {}) {
  const n = await t.page.evaluate(k => { window.__od = performance.now(); window.__kode = k; return window.__kartice.length; }, [].concat(qr));
  await t.page.waitForFunction(n => window.__kartice.length > n, n, { timeout: meja, polling: 30 });
  return t.page.evaluate(([n, drzi]) => { if (!drzi) window.__kode = []; const k = window.__kartice[n]; return { ...k, ms: k.ob - window.__od }; }, [n, drzi]);
}
const umakni = async t => { await t.page.evaluate(() => { window.__kode = []; }); await zakasni(1100); };
const besedilo = (t, id) => t.page.locator(`[data-testid="${id}"]`).innerText();
const stevilo = async (t, id) => Number(/\d+/.exec(await besedilo(t, id))[0]);
const cakaj = (t, id, re, meja = 12000) => t.page.waitForFunction(([id, re]) => new RegExp(re).test(document.querySelector(`[data-testid="${id}"]`)?.textContent || ""), [id, re.source], { timeout: meja });
const ima = (t, id) => t.page.locator(`[data-testid="${id}"]`).count();
const trdi = (c, s) => { if (!c) throw new Error(s); };
const j = v => JSON.stringify(v);
async function pocakaj(pogoj, sporocilo, meja = 12000) { const do_ = Date.now() + meja; while (!(await pogoj())) { if (Date.now() > do_) throw new Error("cas: " + sporocilo); await zakasni(100); } }

const scenariji = {};
const S = (ime, f) => { scenariji[ime] = f; };

S("S1 dva telefona: kopija je rdeca, nikoli zelena", async b => {
  const svet = novSvet(), v = svet.nova();
  const [A, B] = await Promise.all([telefon(b, svet), telefon(b, svet)]);
  const a = await skeniraj(A, v.qr);
  trdi(a.barva === "zelena" && a.besedilo.includes(v.holder_username), "A: " + j(a));
  await zakasni(1500);
  const k = await skeniraj(B, v.qr);
  trdi(k.barva === "rdeca" && /ALREADY SCANNED/.test(k.besedilo) && /Scanned at \d\d:\d\d/.test(k.besedilo), "B: " + j(k));
  await cakaj(B, "stevec-zavrnjenih", /1 refused/);
  trdi(!(await B.page.evaluate(() => window.__kartice.some(x => x.barva === "zelena"))), "B je pokazal zeleno");
  trdi(await stevilo(B, "stevec-noter") === 0 && !(await ima(B, "konflikti")) && !(await ima(B, "znacka-konflikti")), "B: N in / konflikt");
  trdi(await stevilo(A, "stevec-noter") === 1, "A: N in");
  trdi(!(await A.page.evaluate(() => window.__caka.some(x => !/: 0$/.test(x)))), "A: Waiting je utripnil");
  return [A, B];
});
S("S2 hkraten sken na dveh telefonih: natanko ena zelena", async b => {
  const svet = novSvet(), v = svet.nova();
  const [A, B] = await Promise.all([telefon(b, svet), telefon(b, svet)]);
  const [a, c] = await Promise.all([skeniraj(A, v.qr), skeniraj(B, v.qr)]);
  trdi([a, c].filter(x => x.barva === "zelena").length === 1, "barve " + a.barva + "/" + c.barva);
  return [A, B];
});
S("S3 brez povezave: zelena takoj, poslan enkrat ob vrnitvi", async b => {
  const svet = novSvet(), v = svet.nova();
  const A = await telefon(b, svet);
  await A.ctx.setOffline(true);
  await cakaj(A, "povezava", /Offline/);
  const a = await skeniraj(A, v.qr);
  trdi(a.barva === "zelena" && a.ms < 500, "offline: " + j(a));
  await cakaj(A, "caka", /: 1/);
  trdi(A.paketi.length === 0, "paket brez povezave");
  await A.ctx.setOffline(false);
  await cakaj(A, "caka", /: 0/);
  trdi(A.paketi.length === 1, "paketov " + A.paketi.length);
  return [A];
});
S("S4 mrtvo omrezje: prvi ~2,3 s, naslednji takoj, po hitrem odgovoru spet streznik", async b => {
  const svet = novSvet(), [v1, v2, v3] = [svet.nova(), svet.nova(), svet.nova()];
  const A = await telefon(b, svet);
  A.nacin = "hang";
  const a = await skeniraj(A, v1.qr);
  trdi(a.barva === "zelena" && a.ms > 1700 && a.ms < 2900, "prvi: " + j(a));
  await zakasni(1000);
  const c = await skeniraj(A, v2.qr);
  trdi(c.barva === "zelena" && c.ms < 500, "drugi: " + j(c));
  A.nacin = "ok";
  await cakaj(A, "caka", /: 0/, 30000);   // vrsta preizkusi povezavo
  svet.vstopnice.get(v3.serial).status = "used"; svet.vstopnice.get(v3.serial).used_at = new Date().toISOString();
  const d = await skeniraj(A, v3.qr);
  trdi(d.barva === "rdeca" && /ALREADY SCANNED/.test(d.besedilo), "tretji mora na streznik: " + j(d));
  return [A];
});
S("S4b obvisel zeton: sken vseeno zelen v ~2,3 s", async b => {
  const svet = novSvet(), v = svet.nova();
  const A = await telefon(b, svet);
  A.zeton = "hang";
  await A.page.evaluate(() => { const k = "sb-zbewqcxnvrwebxonvebx-auth-token", s = JSON.parse(localStorage.getItem(k)); s.expires_at = Math.floor(Date.now() / 1000) - 60; localStorage.setItem(k, JSON.stringify(s)); });
  const a = await skeniraj(A, v.qr);
  trdi(a.barva === "zelena" && a.ms < 2900, j(a));
  return [A];
});
S("S5 500/503/error/prazen/neveljaven odgovor: zelena, v vrsti, nato poslan", async b => {
  const vse = [];
  for (const nacin of ["500", "503", "error", "prazen", "smet"]) {
    const svet = novSvet(), v = svet.nova();
    const A = await telefon(b, svet);
    A.nacin = nacin;
    const a = await skeniraj(A, v.qr);
    trdi(a.barva === "zelena" && a.ms < 2900, nacin + ": " + j(a));
    await cakaj(A, "caka", /: 1/);
    A.nacin = "ok";
    await cakaj(A, "caka", /: 0/, 35000);
    trdi(svet.vstopnice.get(v.serial).status === "used" && !(await ima(A, "konflikti")), nacin + ": konflikt / ni vpisan");
    vse.push(A);
    await A.page.close();
  }
  return vse;
});
S("S6 odgovor po roku: ok brez konflikta; already_used obarva kartico in pokaze znacko", async b => {
  const svet = novSvet(), v1 = svet.nova(), v2 = svet.nova({ zavrni: "already_used" });
  const A = await telefon(b, svet), B = await telefon(b, svet);
  A.zamik = B.zamik = 2400;
  const a = await skeniraj(A, v1.qr);
  trdi(a.barva === "zelena", "A: " + j(a));
  const c = await skeniraj(B, v2.qr, { drzi: true });
  trdi(c.barva === "zelena", "B pred rokom: " + j(c));
  await B.page.waitForFunction(() => document.querySelector('[data-testid="rezultat"]')?.classList.contains("ne"), null, { timeout: 4000 });
  trdi(/ALREADY SCANNED/.test(await besedilo(B, "rezultat")), "B po odgovoru: " + await besedilo(B, "rezultat"));
  await cakaj(B, "znacka-konflikti", /Conflicts: 1/);
  trdi(!(await ima(B, "zadnja-zelena")), "D5: Last let in ostane");
  const gumb = B.page.locator('[data-testid="znacka-konflikti"]');
  trdi(/show the list/.test(await gumb.getAttribute("aria-label")), "aria-label");
  await gumb.focus(); await B.page.keyboard.press("Enter");
  trdi(await B.page.evaluate(() => document.activeElement?.dataset.testid === "konflikti"), "fokus na seznam");
  if (POSNETKI) { await zakasni(300); await B.page.screenshot({ path: `${POSNETKI}/pozna-393-en.png` }); await B.page.evaluate(() => scrollTo(0, 0)); await B.page.screenshot({ path: `${POSNETKI}/znacka-393-en.png` }); }
  trdi(!(await ima(A, "konflikti")), "A: konflikt ob ok");
  return [A, B];
});
S("S7 503 seznama in rok dogodkov ne izklopita hitre poti in ne pokazeta Offline", async b => {
  const svet = novSvet(), v = svet.nova();
  const A = await telefon(b, svet), B = await telefon(b, svet);
  B.seznam = "503"; B.dogodki = "hang";
  await B.page.locator('[data-testid="znova-dogodki"]').click();
  await B.page.waitForFunction(() => !document.querySelector('[data-testid="znova-dogodki"]').disabled, null, { timeout: 12000 });
  const n = B.seznamov;
  await B.page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await pocakaj(() => B.seznamov > n, "osvezitev seznama");
  await zakasni(200);
  await skeniraj(A, v.qr);
  trdi(/Online/.test(await besedilo(B, "povezava")), "napis: " + await besedilo(B, "povezava"));
  const k = await skeniraj(B, v.qr);
  trdi(k.barva === "rdeca" && /ALREADY SCANNED/.test(k.besedilo), "B: " + j(k));
  return [A, B];
});
S("S8 401/403/404/429: zelena + vidna napaka in znacka zgoraj", async b => {
  const vse = [];
  for (const nacin of ["401", "403", "404", "429"]) {
    const svet = novSvet(), v = svet.nova();
    const A = await telefon(b, svet);
    A.nacin = nacin;
    const a = await skeniraj(A, v.qr);
    trdi(a.barva === "zelena" && a.ms < 2900, nacin + ": " + j(a));
    await cakaj(A, "znacka-neposlano", /Scans not sent/);
    trdi(/Could not send scans/.test(await A.page.locator("#skener-neposlano").innerText()), nacin + ": besedilo");
    await cakaj(A, "caka", /: 1/);
    vse.push(A); await A.page.close();
  }
  return vse;
});
S("S9 zavrnjen zapis ni vstop: po osvezitvi in v drugem zavihku znova vprasa streznik", async b => {
  const svet = novSvet(), v = svet.nova({ zavrni: "unpaid" });
  const A = await telefon(b, svet);
  const a = await skeniraj(A, v.qr);
  trdi(a.barva === "rdeca" && /NOT PAID/.test(a.besedilo) && /not paid/.test(a.besedilo), j(a));
  await A.page.reload(); await pripravljen(A, svet);
  const c = await skeniraj(A, v.qr);
  trdi(/NOT PAID/.test(c.besedilo) && A.paketi.length === 2, "po osvezitvi: " + j(c) + " paketov " + A.paketi.length);
  trdi(A.paketi[0].scans[0].client_scan_id !== A.paketi[1].scans[0].client_scan_id, "po zavrnitvi mora biti nov id");
  const A2 = await telefon(b, svet, { kontekst: A.ctx });
  const n = A.paketi.length;
  const d = await skeniraj(A2, v.qr);
  trdi(/NOT PAID/.test(d.besedilo) && A.paketi.length === n + 1, "drug zavihek: " + j(d));
  trdi(!(await ima(A2, "konflikti")) && await stevilo(A2, "stevec-noter") === 0, "konflikt / N in");
  A.nacin = "hang";   // streznik molci: ze zavrnjena vstopnica ne sme postati zelena
  await umakni(A2); await zakasni(1200);
  const e = await skeniraj(A2, v.qr);
  trdi(e.barva === "rdeca" && /NOT PAID/.test(e.besedilo), "molk po zavrnitvi: " + j(e));
  await A.ctx.setOffline(true);
  await cakaj(A2, "povezava", /Offline/);
  await umakni(A2); await zakasni(1200);
  const f = await skeniraj(A2, v.qr);
  trdi(f.barva === "rdeca" && /NOT PAID/.test(f.besedilo), "brez povezave po zavrnitvi: " + j(f));
  return [A];
});
S("S10 osvezitev med cakanjem: zapis prezivi, ponovni sken je zelen", async b => {
  const svet = novSvet(), v = svet.nova(), v2 = svet.nova();
  const A = await telefon(b, svet);
  A.nacin = "izgubljen";   // streznik vpise, odgovora ni
  await A.page.evaluate(k => { window.__kode = [k]; }, v.qr);
  await pocakaj(() => A.paketi.length === 1, "klic");
  A.nacin = "ok";
  await A.page.reload(); await pripravljen(A, svet);
  const a = await skeniraj(A, v.qr);
  trdi(a.barva === "zelena", "po osvezitvi: " + j(a));
  trdi(A.paketi.at(-1).scans[0].client_scan_id === A.paketi[0].scans[0].client_scan_id, "isti id");
  // drugi: brez ponovnega skena se poslje sam po izteku zadrzka (tudi z zadrzan_do dalec v prihodnosti - premik ure, D3)
  A.nacin = "hang";
  await umakni(A);
  const n = A.paketi.length;
  await A.page.evaluate(k => { window.__kode = [k]; }, v2.qr);
  await pocakaj(() => A.paketi.length === n + 1, "klic 2");
  await A.page.evaluate(() => new Promise(ok => {
    const r = indexedDB.open("outly-sken");
    r.onsuccess = () => { const tx = r.result.transaction("skeni", "readwrite"), st = tx.objectStore("skeni"), g = st.getAll(); g.onsuccess = () => { for (const z of g.result) if (z.stanje === "caka") st.put({ ...z, zadrzan_do: Date.now() + 1e7 }); }; tx.oncomplete = ok; };
  }));
  A.nacin = "ok";
  await A.page.reload(); await pripravljen(A, svet);
  await pocakaj(() => svet.vstopnice.get(v2.serial).status === "used", "zapis se mora poslati sam");
  trdi(!(await ima(A, "konflikti")), "konflikt");
  return [A];
});
S("S11 dva zavihka hkrati: ena zelena, en vstop", async b => {
  const svet = novSvet(), v = svet.nova();
  const A = await telefon(b, svet);
  const A2 = await telefon(b, svet, { kontekst: A.ctx });
  A.zamik = 900;
  const [a, c] = await Promise.all([skeniraj(A, v.qr), skeniraj(A2, v.qr)]);
  trdi([a, c].filter(x => x.barva === "zelena").length === 1, "barve " + a.barva + "/" + c.barva + " " + a.besedilo + c.besedilo);
  trdi([a, c].some(x => /ALREADY SCANNED/.test(x.besedilo)), "druga: ALREADY SCANNED");
  await cakaj(A, "stevec-noter", /1 in/);
  await cakaj(A2, "stevec-noter", /1 in/);
  return [A, { ...A2, paketi: [] }];
});
S("S12 ni na seznamu: WELCOME IN po potrditvi; izgubljen odgovor brez rdece in konflikta", async b => {
  const svet = novSvet(); svet.nova();
  const v1 = svet.nova({ naSeznamu: false }), v2 = svet.nova({ naSeznamu: false });
  const A = await telefon(b, svet);
  const a = await skeniraj(A, v1.qr);
  trdi(a.barva === "zelena" && a.tip === "dobrodosli" && !/not on the list/.test(a.besedilo), j(a));
  A.nacin = "izgubljen";
  await umakni(A);
  const c = await skeniraj(A, v2.qr);
  trdi(c.barva === "zelena" && /not on the list/.test(c.besedilo), j(c));
  A.nacin = "ok";
  await cakaj(A, "caka", /: 0/, 30000);
  trdi(!(await ima(A, "konflikti")), "konflikt");
  return [A];
});
S("S13 VIP s seznama: po potrditvi isti podatki; besedila zavrnitev v slovenscini", async b => {
  const svet = novSvet(), vip = svet.nova({ is_vip: true, table_label: "12", package_name: "Gin" });
  const zavrnjene = ["transferred", "event_cancelled", "not_today", "refunded", "void", "wrong_club", "unknown", "invalid", "payment_disputed", "nekaj_novega"].map(r => [r, svet.nova({ zavrni: r })]);
  const A = await telefon(b, svet, { sirina: 360, jezik: "sl" });
  const a = await skeniraj(A, vip.qr);
  trdi(a.barva === "zelena" && a.besedilo.includes(vip.holder_username) && /12/.test(a.besedilo) && /Gin/.test(a.besedilo), j(a));
  if (POSNETKI) await A.page.screenshot({ path: `${POSNETKI}/vip-360-sl.png` });
  for (const [r, v] of zavrnjene) {
    await zakasni(2100);
    const k = await skeniraj(A, v.qr);
    const vrstice = k.besedilo.split("\n").filter(Boolean);
    trdi(k.barva === "rdeca" && vrstice.length >= 2 && !/ZAVRNJENO|REFUSED|_|ticket/i.test(k.besedilo), r + ": " + j(k.besedilo));
  }
  await A.page.locator('[data-testid="stevec-zavrnjenih"]').click();
  await A.page.locator('[data-testid="zavrnjen"]').first().waitFor();
  const list = await A.page.locator('[data-testid="zavrnjeni"]').innerText();
  trdi(!/ZAVRNJENO\n|_/.test(list) && /Dogodek je odpovedan|DOGODEK ODPOVEDAN/.test(list), list.slice(0, 300));
  return [A];
});
S("S14 izid z zamikom v brskalniku: ONE GUEST ONLY in PREVIOUS GUEST: LET IN", async b => {
  const svet = novSvet(), v1 = svet.nova(), v2 = svet.nova(), v3 = svet.nova();
  const A = await telefon(b, svet, { sirina: 1280 });
  A.zamik = 1800;
  await A.page.evaluate(k => { window.__kode = [k]; }, v1.qr);
  await pocakaj(() => A.paketi.length === 1, "klic");
  await A.page.evaluate(() => { window.__kode = []; });
  await zakasni(1100);
  await A.page.evaluate(k => { window.__kode = [k]; }, v1.qr);
  await A.page.locator('[data-testid="rezultat"][data-tip="ena-oseba"]').waitFor({ timeout: 4000 });
  trdi(/ONE GUEST ONLY/.test(await besedilo(A, "rezultat")) && await stevilo(A, "stevec-noter") === 1, "a");
  await umakni(A);
  await A.page.evaluate(k => { window.__kode = [k]; }, v2.qr);
  await pocakaj(() => A.paketi.length === 2, "klic 2");
  await A.page.evaluate(k => { window.__kode = [k]; }, v3.qr);
  await A.page.locator('[data-testid="rezultat"][data-tip="prejsnji-spuscen"]').waitFor({ timeout: 4000 });
  trdi((await besedilo(A, "rezultat")).includes(v2.holder_username), "b: ime");
  if (POSNETKI) await A.page.screenshot({ path: `${POSNETKI}/prejsnji-1280-en.png` });
  return [A];
});
S("S17 obvisele VSE transakcije IndexedDB in mrtvo omrezje: prvi <= 2,6 s, naslednji ~2 s (S11)", async b => {
  const svet = novSvet(), [v, v2] = [svet.nova(), svet.nova()];
  const A = await telefon(b, svet);
  A.nacin = "hang";
  await A.page.evaluate(() => {   // nobena transakcija (tudi branje) se nikoli ne konca
    const nic = new Proxy(function () {}, { get: (_, k) => (k === "then" ? undefined : nic), apply: () => nic, set: () => true });
    IDBDatabase.prototype.transaction = () => nic;
  });
  const a = await skeniraj(A, v.qr);
  trdi(a.barva === "zelena" && a.ms <= 2600, "prvi " + j(a));
  await zakasni(1200);
  const c = await skeniraj(A, v2.qr);
  trdi(c.barva === "zelena" && c.ms <= 2000, "drugi " + j(c));
  return [A];
});
/* P8: bralnik */
async function pravaKoda(t, qr) {
  const qrcode = (await import(path.join(KOREN, "vendor/qrcode-generator-2.0.4.mjs"))).default;
  const q = qrcode(0, "M"); q.addData(qr); q.make();
  const n = q.getModuleCount(); let biti = "";
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) biti += q.isDark(y, x) ? "1" : "0";
  await t.page.evaluate(v => { window.__qr = v; }, { n, biti });
}
for (const nacin of ["throw", "hang"]) {
  S(`S15 BarcodeDetector ${nacin} -> jsQR bere`, async b => {
    const svet = novSvet(), v = svet.nova();
    const A = await telefon(b, svet);
    await A.page.evaluate(n => { window.__detect = n; }, nacin);
    const od = Date.now();
    await pravaKoda(A, v.qr);
    await A.page.waitForFunction(() => window.__kartice.length > 0, null, { timeout: 9000 });
    trdi(Date.now() - od < 7000 && await A.page.evaluate(() => window.__kartice[0].barva === "zelena"), "jsQR po " + (Date.now() - od));
    return [A];
  });
}
S("S16 brez jsQR: viden napis in Try again", async b => {
  const svet = novSvet(); svet.nova();
  const A = await telefon(b, svet);
  await A.ctx.route(/jsqr/, r => r.abort());
  await A.page.evaluate(() => { window.__detect = "throw"; });
  await A.page.getByText("The code reader could not start").waitFor({ timeout: 15000 });
  trdi(await A.page.getByRole("button", { name: "Try again" }).count() === 1, "Try again");
  return [A];
});

/* ---------- pregled, 1. krog (S1-S10) ---------- */
const uporabi = (svet, v) => { const x = svet.vstopnice.get(v.serial); x.status = "used"; x.used_at = new Date().toISOString(); };
const kopijaRdeca = async (t, svet, v, kaj) => { uporabi(svet, v); const k = await skeniraj(t, v.qr); trdi(k.barva === "rdeca" && /ALREADY SCANNED/.test(k.besedilo), kaj + ": " + j(k)); };
S("N1 po enem pocasnem odgovoru (nato 150 / 1300 ms) kopija ni zelena (S1a)", async b => {
  const vse = [];
  await Promise.all([150, 1300].map(async hitrost => {
    const svet = novSvet(), v1 = svet.nova(), kopija = svet.nova();
    const B = await telefon(b, svet);
    B.pravilo = (scans, n) => ({ zamik: n === 1 ? 2400 : hitrost });
    await skeniraj(B, v1.qr);
    await zakasni(9000);
    await kopijaRdeca(B, svet, kopija, hitrost + " ms");
    vse.push(B);
  }));
  return vse;
});
S("N9 paket iz vrste 2,3 s izprazni vrsto, nato kopija ni zelena (S1a)", async b => {
  const svet = novSvet(), v1 = svet.nova(), kopija = svet.nova();
  const B = await telefon(b, svet);
  B.pravilo = (scans, n) => (n === 1 ? { nacin: "500" } : n === 2 ? { zamik: 2300 } : {});
  await skeniraj(B, v1.qr);
  await cakaj(B, "caka", /: 0/, 20000);
  await zakasni(7000);
  await kopijaRdeca(B, svet, kopija, "N9");
  return [B];
});
const cakanja = async (t, svet, n, razmik) => { const ms = []; for (let i = 0; i < n; i++) { const t0 = Date.now(), a = await skeniraj(t, svet.nova().qr); ms.push(Math.round(a.ms)); await zakasni(Math.max(0, razmik - (Date.now() - t0))); } return ms; };
S("N10 pocasno pisanje 2,5 s, hitra ponovitev istega id: vecina gostov ne caka (2. krog, N1)", async b => {
  const svet = novSvet(), A = await telefon(b, svet), prvic = new Map();
  A.pravilo = scans => {
    for (const s of scans) if (!prvic.has(s.client_scan_id)) prvic.set(s.client_scan_id, Date.now());
    return { zamik: Math.max(100, ...scans.map(s => prvic.get(s.client_scan_id) + 2500 - Date.now())) };
  };
  const ms = await cakanja(A, svet, 10, 4000);
  trdi(ms.filter(x => x >= 1500).length <= 4, "cakanja " + ms.join(" "));
  return [A];
});
S("N11 obvisel IndexedDB, vrnitev z vrsto 20 skenov: gostje ne cakajo; zdrava shramba po vrnitvi ne posilja znova (2. krog, N2)", async b => {
  const svet = novSvet(), A = await telefon(b, svet);
  const brezPovezave = async (t, s, n) => { await t.ctx.setOffline(true); await cakaj(t, "povezava", /Offline/); for (let i = 0; i < n; i++) await skeniraj(t, s.nova().qr); };
  await brezPovezave(A, svet, 20);
  await A.page.evaluate(() => { IDBDatabase.prototype.transaction = () => ({ objectStore: () => ({ get: () => ({}), put() {}, delete() {}, getAll: () => ({}), getAllKeys: () => ({}), index: () => ({ getAll: () => ({}) }) }) }); });
  A.zamik = 100;
  await A.ctx.setOffline(false);
  await zakasni(500);
  const ms = await cakanja(A, svet, 6, 1200);
  trdi(ms.every(x => x < 1500), "cakanja " + ms.join(" "));
  await cakaj(A, "caka", /: 0/, 20000);
  const s2 = novSvet(), B = await telefon(b, s2);
  await brezPovezave(B, s2, 3);
  await B.ctx.setOffline(false);
  await cakaj(B, "caka", /: 0/);
  await zakasni(1000);
  const prej = B.paketi.flatMap(p => p.scans).length;
  await B.page.reload();
  await pripravljen(B, s2);
  await zakasni(6000);
  trdi(B.paketi.flatMap(p => p.scans).length === prej && /: 0/.test(await besedilo(B, "caka")) && await stevilo(B, "stevec-noter") === 3, "po ponovnem odprtju");
  return [A, B];
});
S("M mrtvo omrezje 60 s: naslednji takoj, <= 15 zahtev, v 6 s spet streznik (S1b, S1e)", async b => {
  const svet = novSvet(), v = [1, 2, 3, 4].map(() => svet.nova()), kopija = svet.nova();
  const A = await telefon(b, svet);
  A.nacin = "hang";
  const prvi = await skeniraj(A, v[0].qr), od = Date.now();
  trdi(prvi.ms <= 2600, "prvi " + prvi.ms);
  for (const i of [1, 2, 3]) { await zakasni(i === 1 ? 1500 : 6000); const x = await skeniraj(A, v[i].qr); trdi(x.barva === "zelena" && x.ms < 500, i + ": " + j(x)); }
  await zakasni(60000 - (Date.now() - od));
  const n = A.paketi.filter(p => p.ob >= od).length;
  trdi(n <= 15, "zahtev v 60 s: " + n);
  A.nacin = "ok";
  await zakasni(6000);
  await kopijaRdeca(A, svet, kopija, "po okrevanju");
  return [A];
});
S("C stalno pocasen streznik: prvi caka, naslednji ne; po zaprtju ni zahtev (S1c, S1d)", async b => {
  const svet = novSvet(), v1 = svet.nova(), v2 = svet.nova(), v3 = svet.nova();
  const A = await telefon(b, svet);
  A.zamik = 2500;
  await skeniraj(A, v1.qr);
  for (const v of [v2, v3]) { await zakasni(3000); const x = await skeniraj(A, v.qr); trdi(x.barva === "zelena" && x.ms < 500, "naslednji " + j(x)); }
  await cakaj(A, "caka", /: 0/, 20000);
  await A.page.evaluate(() => { history.pushState({}, "", "/app"); dispatchEvent(new PopStateEvent("popstate")); });
  await A.page.locator("video.skener-video").waitFor({ state: "detached" });
  await zakasni(1000);
  const n = A.paketi.length;
  await zakasni(7000);
  trdi(A.paketi.length === n, "zahteve po zaprtju: " + (A.paketi.length - n));
  return [A];
});
S("F prazen paket hiter, pravi skeni 2,5 s: v 60 s caka najvec 5 gostov (S1f)", async b => {
  const svet = novSvet(), v = Array.from({ length: 15 }, () => svet.nova());
  const A = await telefon(b, svet);
  A.pravilo = scans => ({ zamik: scans.length ? 2500 : 0 });
  let cakali = 0;
  for (const x of v) { const od = Date.now(), k = await skeniraj(A, x.qr); if (k.ms >= 1500) cakali++; await zakasni(Math.max(0, 4000 - (Date.now() - od))); }
  trdi(cakali >= 1 && cakali <= 5, "cakalo " + cakali);
  return [A];
});
for (const [ime, pravilo] of [["obvisi", { nacin: "hang" }], ["504 po 8 s", { zamik: 8000, status: 504 }]]) {
  S(`G samo prvi klic ${ime}: zapis v ~5 s na strezniku, kopiji rdeci, ostane Online (S2g)`, async b => {
    const svet = novSvet(), v1 = svet.nova(), naB = svet.nova();
    const A = await telefon(b, svet), B = await telefon(b, svet);
    A.pravilo = (scans, n) => (n === 1 ? pravilo : {});
    const od = Date.now();
    await skeniraj(A, v1.qr);
    await pocakaj(() => svet.vstopnice.get(v1.serial).status === "used", "zapis na strezniku", 5000 - (Date.now() - od));
    await zakasni(Math.max(0, 8000 - (Date.now() - od)));
    const b1 = await skeniraj(B, v1.qr);
    trdi(b1.barva === "rdeca", "B ob 8 s " + j(b1));
    await zakasni(Math.max(0, 15800 - (Date.now() - od)));
    trdi(/Online/.test(await besedilo(A, "povezava")), "napis " + await besedilo(A, "povezava"));
    await kopijaRdeca(A, svet, naB, "A ob 16 s");
    return [A, B];
  });
}
S("H dvojni izid istega zapisa: N in, Waiting, Conflicts pravilni (S2h)", async b => {
  const vse = [];
  for (const zavrni of [undefined, "unpaid"]) {
    const svet = novSvet(), v = svet.nova(zavrni ? { zavrni } : {});
    const A = await telefon(b, svet);
    A.pravilo = (scans, n) => (n === 1 ? { zamik: 4500 } : n === 2 && scans.length ? { zamik: 300 } : {});
    await skeniraj(A, v.qr);
    await zakasni(5000);
    trdi(/: 0/.test(await besedilo(A, "caka")), "Waiting");
    trdi(await stevilo(A, "stevec-noter") === 1, "N in " + await besedilo(A, "stevec-noter"));
    trdi(await ima(A, "konflikti") === (zavrni ? 1 : 0), "konflikti");
    if (zavrni) trdi(/Conflicts: 1/.test(await besedilo(A, "znacka-konflikti")), "en konflikt");
    vse.push(A); await A.page.close();
  }
  return vse;
});
S("N4 zgreseno branje tik pred izidom v brskalniku (S4)", async b => {
  const vse = [];
  for (const [zavrni, tip] of [[undefined, "prejsnji-spuscen"], ["unpaid", "prejsnji-zavrnjen"]]) {
    const svet = novSvet(), x = svet.nova(zavrni ? { zavrni } : {}), y = svet.nova();
    const A = await telefon(b, svet);
    A.pravilo = (scans, n) => (n === 1 ? { zamik: 1500, pred: async () => { await A.page.evaluate(() => { window.__kode = []; }); await zakasni(150); } } : {});
    await A.page.evaluate(k => { window.__kode = [k]; }, x.qr);
    await pocakaj(() => A.paketi.length === 1, "klic");
    await A.page.evaluate(k => { window.__kode = [k]; }, y.qr);
    await A.page.locator(`[data-testid="rezultat"][data-tip="${tip}"]`).waitFor({ timeout: 4000 });
    vse.push(A);
  }
  return vse;
});
S("Q1 ista koda na dveh telefonih med cakanjem ni zelena (S5)", async b => {
  const svet = novSvet(), v = svet.nova();
  const A = await telefon(b, svet);
  A.zamik = 1600;
  await A.page.evaluate(k => { window.__kode = [k]; }, v.qr);
  await pocakaj(() => A.paketi.length === 1, "klic");
  await A.page.evaluate(k => { window.__kode = [k, k]; }, v.qr);
  await zakasni(700);
  await A.page.evaluate(k => { window.__kode = [k]; }, v.qr);
  await A.page.locator('[data-testid="rezultat"][data-tip="ena-oseba"]').waitFor({ timeout: 4000 });
  trdi(!(await A.page.evaluate(() => window.__kartice.some(k => k.barva === "zelena"))), "zelena");
  return [A];
});
S("Z drug zavihek drzi zaklep 8 s: sodba <= 2,9 s, brez povezave < 1,5 s (S6)", async b => {
  const vse = [];
  for (const brez of [false, true]) {
    const svet = novSvet(), v = svet.nova();
    const A = await telefon(b, svet);
    if (brez) { await A.ctx.setOffline(true); await cakaj(A, "povezava", /Offline/); }
    await A.page.evaluate(() => { navigator.locks.request("outly-sken-odlocitev-1", () => new Promise(r => setTimeout(r, 8000))); });
    const a = await skeniraj(A, v.qr);
    trdi(a.barva === "zelena" && a.ms < (brez ? 1500 : 2900), j(a));
    vse.push(A);
  }
  return vse;
});
S("U 503 in ura -1 h: vrsta se izprazni, hitra pot se vrne (S7)", async b => {
  const svet = novSvet(), v1 = svet.nova(), kopija = svet.nova();
  const A = await telefon(b, svet);
  A.nacin = "503";
  await skeniraj(A, v1.qr);
  await A.page.evaluate(() => { window.__premik = -3600000; });
  A.nacin = "ok";
  await cakaj(A, "caka", /: 0/, 9000);
  await zakasni(1000);
  await kopijaRdeca(A, svet, kopija, "po skoku ure");
  return [A];
});
S("P3 zaslon ugasne med cakanjem: gost ni spuscen, po vrnitvi zelena (S8)", async b => {
  const svet = novSvet(), v = svet.nova();
  const A = await telefon(b, svet);
  A.zamik = 900;
  const vidnost = s => A.page.evaluate(s => { Object.defineProperty(document, "visibilityState", { configurable: true, get: () => s }); document.dispatchEvent(new Event("visibilitychange")); }, s);
  await A.page.evaluate(k => { window.__kode = [k]; }, v.qr);
  await pocakaj(() => A.paketi.length === 1, "klic");
  await vidnost("hidden");
  await zakasni(1500);
  await A.page.evaluate(() => { window.__kode = []; });
  trdi(await A.page.evaluate(() => window.__kartice.length) === 0 && await stevilo(A, "stevec-noter") === 0, "kartica ob ugasnjenem zaslonu");
  await vidnost("visible");
  await A.page.locator("video.skener-video:not(.skrito-video)").waitFor();
  await zakasni(1000);
  const a = await skeniraj(A, v.qr);
  trdi(a.barva === "zelena", "po vrnitvi " + j(a));
  return [A];
});
S("P2 error enega zapisa v vrsti ne izklopi streznika in ne zadrzi drugih (S9)", async b => {
  const svet = novSvet(), v1 = svet.nova(), v2 = svet.nova(), kopija = svet.nova();
  const A = await telefon(b, svet);
  A.napakaZa = new Set([v1.serial]);
  await skeniraj(A, v1.qr);
  await zakasni(1500);
  await skeniraj(A, v2.qr);
  await pocakaj(() => svet.vstopnice.get(v2.serial).status === "used", "v2 poslan", 4000);
  await zakasni(1500);
  await kopijaRdeca(A, svet, kopija, "ob error zapisu");
  trdi(/: 1/.test(await besedilo(A, "caka")), "v1 ostane v vrsti");
  return [A];
});
S("L zivo obmocje kartice se po izrisu ne spreminja (S10)", async b => {
  const svet = novSvet(), v = svet.nova({ zavrni: "unpaid" }), k = svet.nova();
  const A = await telefon(b, svet);
  await skeniraj(A, v.qr);
  await zakasni(2200);
  uporabi(svet, k);
  await skeniraj(A, k.qr, { drzi: true });
  const n = await A.page.evaluate(() => new Promise(ok => { let n = []; const m = new MutationObserver(x => { for (const r of x) n.push(r.type + ":" + JSON.stringify(r.target.textContent) + " v " + (r.target.parentElement?.outerHTML || "").slice(0, 120)); }); m.observe(document.querySelector(".skener-rezultat-mesto"), { subtree: true, childList: true, characterData: true }); setTimeout(() => { m.disconnect(); ok(n); }, 5000); }));
  trdi(n.length === 0, "sprememb " + n.length + " " + j(n.slice(0, 2)));
  return [A];
});

(async () => {
  await new Promise(ok => streznik.listen(PORT, "127.0.0.1", ok));
  const brskalnik = await chromium.launch();
  const izbrani = Object.entries(scenariji).filter(([ime]) => !samo || samo.includes(ime.split(" ")[0]));
  let pade = 0;
  const zacetek = Date.now();
  // dolgi (casovni) scenariji najprej, da cel tek ostane kratek
  const dolgi = ["M", "F", "G", "C", "N1", "N9", "N10", "N11"];
  const vrsta = [...izbrani].sort((a, b) => dolgi.includes(b[0].split(" ")[0]) - dolgi.includes(a[0].split(" ")[0]));
  const VZPOREDNO = Number(process.env.SKEN_VZPOREDNO || 5);
  const delavec = async () => {
    for (let s; (s = vrsta.shift());) {
      const [ime, f] = s, t0 = Date.now();
      try {
        let rok = 0;
        const telefoni = await Promise.race([f(brskalnik), new Promise((_, n) => { rok = setTimeout(() => n(new Error("scenarij predolg")), 90000); })]);
        clearTimeout(rok);
        const napake = telefoni.flatMap(t => t.napake).filter(x => !/smet|Unexpected token/.test(x));
        trdi(!napake.length, "konzola: " + napake.slice(0, 3).join(" | "));
        await Promise.all([...new Set(telefoni.map(t => t.ctx))].map(c => c.close()));
        console.log(`OK     ${ime} (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
      } catch (e) { pade++; console.log(`PADE   ${ime} - ${String(e.message).split("\n")[0].slice(0, 260)}`); }
    }
  };
  await Promise.all(Array.from({ length: VZPOREDNO }, delavec));
  console.log(`\n${pade ? pade + " od " + izbrani.length + " padlo" : "VSE OK (" + izbrani.length + ")"} v ${((Date.now() - zacetek) / 1000).toFixed(0)} s${ref ? " (--ref " + ref + ")" : ""}`);
  await brskalnik.close();
  streznik.close();
  process.exit(pade ? 1 : 0);
})();
