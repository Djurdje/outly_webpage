// Regresijski test potisnih obvestil ekipa.outly.si (31. 12. 2026): mrtev naslov naprave se mora sam zamenjati, stran ne sme trditi »vklopljena«, ce naprava ne dela.
// Raba (iz korena repozitorija): node webapp/orodja/ekipa-obvestila/test.mjs [--ref <commit>]     (--ref = isti test na stari kodi: tam mora pasti)
// Brskalnikov push, backend in Supabase so nadomesceni; vse ostalo navzven je prekinjeno. Nic ne gre v produkcijo.
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { execFileSync, execSync } from "node:child_process";
import { tmpdir } from "node:os";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const REPO = fileURLToPath(new URL("../../../", import.meta.url));
const i = process.argv.indexOf("--ref"), ref = i > 0 ? process.argv[i + 1].replace(/[^\w./~^-]/g, "") : "";
let KOREN = REPO + "ekipa/", zacasna = "";
if (ref) { zacasna = mkdtempSync(join(tmpdir(), "ekipa-ref-")); execSync(`git -C "${REPO}" archive "${ref}" ekipa | tar -x -C "${zacasna}"`); KOREN = zacasna + "/ekipa/"; }
else execFileSync("node", [REPO + "webapp/orodja/ekipa-razlicica.mjs", "--preveri"], { stdio: "inherit" });
const { chromium } = (() => { for (const od of [REPO + "package.json", "/opt/node-tools/node_modules/"]) try { return createRequire(od)("playwright"); } catch { /* naslednji */ } throw Error("Ni paketa playwright"); })();

const VRSTE = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".webmanifest": "application/manifest+json", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2" };
const csp = (readFileSync(KOREN + "_headers", "utf8").match(/^\s+Content-Security-Policy:\s*(.*)$/m) || [])[1];
const streznik = createServer((q, o) => {
  const p = normalize(decodeURIComponent(new URL("http://x" + q.url).pathname)), f = KOREN + (p === "/" ? "index.html" : p.slice(1));
  if (!existsSync(f) || !statSync(f).isFile()) { o.writeHead(404); return o.end(); }
  o.writeHead(200, { "content-type": VRSTE[extname(f)] || "application/octet-stream", "cache-control": "no-store", ...(csp ? { "content-security-policy": csp } : {}) }); o.end(readFileSync(f));
});
await new Promise(ok => streznik.listen(0, "127.0.0.1", ok));
const O = "http://127.0.0.1:" + streznik.address().port;
let slabo = 0; const ok = (ime, prav, videno) => { if (!prav) slabo++; console.log(`${prav ? "OK " : "NE "} ${ime}${prav ? "" : "\n     " + JSON.stringify(videno)}`); };

const b64 = x => Buffer.from(JSON.stringify(x)).toString("base64url"), cas = Math.floor(Date.now() / 1000);
const SEJA = JSON.stringify({ access_token: `${b64({ alg: "HS256" })}.${b64({ sub: "a", exp: cas + 30 * 86400, role: "authenticated" })}.x`, refresh_token: "r", expires_in: 30 * 86400, expires_at: cas + 30 * 86400, token_type: "bearer", user: { id: "a", aud: "authenticated", role: "authenticated", app_metadata: {}, user_metadata: {}, identities: [] } });
const KLJUC = Buffer.alloc(65, 4).toString("base64url");

/* Brskalnikov push: narocnina »naprava-N« je v localStorage (prezivi osvezitev, kot v telefonu). */
function laznaNaprava({ seja, zelja, zacetna, kljuc }) {
  if (!localStorage.getItem("t-zacetek")) {
    localStorage.setItem("t-zacetek", "1"); localStorage.setItem("sb-zbewqcxnvrwebxonvebx-auth-token", seja);
    if (zelja) localStorage.setItem("ekipa-obvestila", zelja);
    if (zacetna) localStorage.setItem("t-naprava", zacetna);
  }
  window.odmik = 0; const pravi = Date.now.bind(Date); Date.now = () => pravi() + window.odmik;
  const bajti = Uint8Array.from(atob(kljuc.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
  const narocnina = ime => ({ endpoint: "https://web.push.apple.com/" + ime, options: { applicationServerKey: bajti.buffer },
    toJSON() { return { endpoint: this.endpoint, keys: { p256dh: "p-" + ime, auth: "a-" + ime } }; }, async unsubscribe() { localStorage.removeItem("t-naprava"); return true; } });
  const pm = { async getSubscription() { const n = localStorage.getItem("t-naprava"); return n ? narocnina(n) : null; },
    async subscribe() { if (window.brezNove) throw new DOMException("x", "AbortError"); const n = Number(localStorage.getItem("t-n") || 0) + 1; localStorage.setItem("t-n", n); localStorage.setItem("t-naprava", "nova-" + n); return narocnina("nova-" + n); } };
  Object.defineProperty(ServiceWorkerRegistration.prototype, "pushManager", { get: () => pm });
  Object.defineProperty(Notification, "permission", { get: () => window.dovoljenje || "granted" }); Notification.requestPermission = async () => "granted";
}

const brskalnik = await chromium.launch();
process.on("unhandledRejection", e => { console.log("NE  izjema v testu:", String(e).split("\n")[0]); process.exit(1); });
async function primer({ zelja = "7", zacetna = "stara", odgovor, zamik = 0 }) {
  const k = await brskalnik.newContext({ viewport: { width: 393, height: 852 } }); k.setDefaultTimeout(6000); const prijave = [], napake = [];
  const stanje = { odgovor, push: 200, zamik, kljuci: 0 };
  await k.addInitScript(laznaNaprava, { seja: SEJA, zelja, zacetna, kljuc: KLJUC });
  await k.route(u => !u.href.startsWith(O), async r => {
    const q = r.request(), u = new URL(q.url()), glave = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };
    const json = (body, status = 200) => r.fulfill({ status, headers: glave, contentType: "application/json", body: JSON.stringify(body) });
    if (u.host !== "outly-backend-roy3.onrender.com") return r.abort();
    if (q.method() === "OPTIONS") return r.fulfill({ status: 204, headers: glave });
    if (u.pathname === "/me") return json({ id: 7, username: "ana", role: "user", workspace_access: true });
    if (u.pathname === "/workspace/push") stanje.kljuci++;
    if (u.pathname === "/workspace/push") return stanje.push === 200 ? json({ public_key: KLJUC }) : json({ error: "x" }, stanje.push);
    if (u.pathname === "/workspace/push/subscriptions") { const ime = q.postDataJSON().endpoint.split("/").pop(); prijave.push(ime); const s = stanje.odgovor(ime); if (stanje.zamik) await new Promise(ok => setTimeout(ok, stanje.zamik)); return json(s === 201 ? { ok: true } : { error: s === 410 ? "subscription_gone" : "x" }, s); }
    if (u.pathname === "/workspace/notifications") return json({ notifications: [], unread: 0 });
    return json({ sections: [], tasks: [], events: [], members: [] });
  });
  const s = await k.newPage();
  s.on("pageerror", e => napake.push(String(e))); s.on("console", m => { if (m.type() === "error" && !/Failed to load resource/.test(m.text())) napake.push(m.text()); });
  await s.goto(O + "/#/obvestila"); await s.getByRole("heading", { name: "Obvestila", exact: true }).waitFor();
  const kartica = async ime => s.getByRole("heading", { name: ime }).waitFor({ timeout: 4000 }).then(() => true, () => false);
  const naslov = () => s.evaluate(() => localStorage.getItem("t-naprava"));
  // telefon prikaze stran iz ozadja cez `ms`, brez novega nalaganja
  const vrnitev = ms => s.evaluate(m => { window.odmik += m; document.dispatchEvent(new Event("visibilitychange")); }, ms);
  const pocakaj = async f => { for (let n = 0; n < 40 && !(await f()); n++) await s.waitForTimeout(50); return f(); };
  const miruje = () => s.waitForTimeout(300).then(() => true);
  return { miruje, s, k, prijave, napake, stanje, kartica, naslov, vrnitev, pocakaj };
}
const VKL = "Obvestila so vklopljena", IZKL = "Obvestila na tej napravi", samoStara = ime => (ime === "stara" ? 410 : 201);
try {
  await Promise.all([
    (async () => { const p = await primer({ odgovor: () => 201 }); ok("veljavna naprava: ostane ista, vklopljena", await p.kartica(VKL) && p.prijave.join() === "stara" && await p.naslov() === "stara" && !p.napake.length, [p.prijave, p.napake]);
      await p.vrnitev(1000); await p.s.waitForTimeout(300); ok("vrnitev na stran takoj: brez nove prijave naprave", p.prijave.length === 1, p.prijave);
      p.stanje.odgovor = samoStara; await p.vrnitev(2 * 3600e3);
      ok("vrnitev iz ozadja po dveh urah, naslov je mrtev: zamenja se brez nalaganja strani", await p.pocakaj(() => p.prijave.length === 3) && await p.naslov() === "nova-1" && await p.kartica(VKL), p.prijave);
      p.stanje.push = 503; await p.vrnitev(2 * 3600e3); await p.s.waitForTimeout(400); ok("izpad streznika ob ponovni preverbi: kartica z izklopom ostane", await p.kartica(VKL), "ni kartice"); await p.k.close(); })(),
    (async () => { const p = await primer({ odgovor: samoStara }); ok("mrtev naslov ob odprtju: stran naredi novega in ga prijavi", await p.kartica(VKL) && p.prijave.join() === "stara,nova-1" && await p.naslov() === "nova-1" && !p.napake.length, [p.prijave, await p.naslov(), p.napake]); await p.k.close(); })(),
    (async () => { const p = await primer({ odgovor: () => 410 }); ok("tudi novi naslov mrtev: en poskus, stran ponudi vklop in ne trdi, da dela", await p.pocakaj(async () => p.prijave.length === 2 && await p.naslov() === null) && await p.miruje() && await p.kartica(IZKL) && p.prijave.join() === "stara,nova-1", [p.prijave, await p.naslov()]);
      p.stanje.odgovor = () => 201; await p.s.getByRole("button", { name: "Vklopi obvestila" }).click(); ok("nato rocni vklop dela", await p.kartica(VKL) && await p.naslov() === "nova-2", p.prijave); await p.k.close(); })(),
    (async () => { const p = await primer({ zelja: null, zacetna: null, odgovor: ime => (ime === "nova-1" ? 201 : 410) }); await p.s.getByRole("button", { name: "Vklopi obvestila" }).click(); ok("prvi vklop: ena prijava", await p.kartica(VKL) && p.prijave.join() === "nova-1", p.prijave); await p.k.close(); })(),
    (async () => { const p = await primer({ odgovor: samoStara, zamik: 400 }); await p.s.getByRole("button", { name: "Vklopi obvestila" }).click(); await p.pocakaj(() => p.prijave.length >= 3); await p.miruje(); await p.miruje();
      ok("klik med samodejno prijavo: ostane en veljaven naslov", p.prijave.at(-1) === await p.naslov() && await p.naslov() === "nova-1" && await p.kartica(VKL), [p.prijave, await p.naslov()]); await p.k.close(); })(),
    ...[201, 410].map(async koda => { const p = await primer({ odgovor: () => 201 }); await p.kartica(VKL); p.stanje.zamik = 500; p.stanje.odgovor = ime => (ime === "stara" ? koda : 201);
      await p.vrnitev(2 * 3600e3); await p.pocakaj(() => p.prijave.length === 2); await p.s.getByRole("button", { name: "Izklopi na tej napravi" }).click(); await p.s.waitForTimeout(1300);
      const zelja = await p.s.evaluate(() => localStorage.getItem("ekipa-obvestila"));
      ok(`izklop med samodejno preverbo (odgovor ${koda}): ostane izklopljeno`, await p.kartica(IZKL) && p.prijave.length === 2 && await p.naslov() === null && zelja === null, [p.prijave, await p.naslov(), zelja]); await p.k.close(); }),
    (async () => { const p = await primer({ odgovor: () => 201 }); await p.kartica(VKL); await p.s.evaluate(() => { window.dovoljenje = "denied"; }); await p.vrnitev(2 * 3600e3);
      ok("dovoljenje odvzeto v nastavitvah telefona: stran ne trdi, da dela", await p.kartica("Obvestila so blokirana"), "se vedno vklopljena"); await p.k.close(); })(),
    (async () => { const p = await primer({ odgovor: samoStara }); await p.kartica(VKL); await p.s.evaluate(() => { localStorage.setItem("t-naprava", "stara"); window.brezNove = true; }); await p.vrnitev(2 * 3600e3);
      ok("brskalnik ne da novega naslova: ponudi rocni vklop", await p.kartica(IZKL) && await p.naslov() === null, await p.naslov()); await p.k.close(); })(),
    (async () => { const p = await primer({ odgovor: () => 500 }); await p.pocakaj(() => p.prijave.length); await p.miruje(); await p.s.getByRole("button", { name: "Vklopi obvestila" }).click(); await p.s.getByRole("alert").waitFor();
      p.stanje.odgovor = () => 201; await p.vrnitev(1000); ok("po izpadu ponovi ob vrnitvi na stran, stara napaka izgine", await p.kartica(VKL) && await p.s.getByRole("alert").count() === 0, "napaka ostane"); await p.k.close(); })(),
    (async () => { const p = await primer({ odgovor: () => 409 }); await p.pocakaj(() => p.prijave.length); await p.miruje(); await p.vrnitev(1000); await p.miruje(); ok("409: ne ponavlja ob vsaki vrnitvi", p.prijave.length === 1 && p.stanje.kljuci === 1, p.prijave); await p.k.close(); })(),
    (async () => { const p = await primer({ odgovor: () => 500 }); ok("napaka streznika: naslova ne zavrze", await p.pocakaj(() => p.prijave.length) && await p.miruje() && await p.kartica(IZKL) && p.prijave.join() === "stara" && await p.naslov() === "stara", [p.prijave, await p.naslov()]); await p.k.close(); })()
  ]);
} catch (e) { slabo++; console.log("NE  izjema v testu:", String(e).split("\n")[0]); } finally { await brskalnik.close(); streznik.close(); if (zacasna) rmSync(zacasna, { recursive: true, force: true }); }
console.log(slabo ? `\n${slabo} napak` : "\nVse dela"); process.exit(slabo ? 1 : 0);
