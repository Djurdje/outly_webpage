// Regresijski test prijave (outly_webpage#114): povezava NE sme ustvariti, zamenjati ali izbrisati seje; poti prijave delajo naprej.
// Raba (iz korena repozitorija): node webapp/orodja/prijava/test.mjs [--ref <commit>] [--posnetki <mapa>] [--sirina 360] [--ponovi 40] [--samo <del imena>]
//   --ref = isti test na stari kodi (git archive v zacasno mapo): tam mora pasti, kjer je luknja. Izhod 1 = nekaj ne dela.
// Lokalni streznik posnema Cloudflare Pages (cisti URL-ji, /app/*, glave iz _headers). Supabase, backend in Google so nadomesceni,
// vse ostalo navzven je prekinjeno: nic ne gre v produkcijo.
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { execSync } from "node:child_process";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const arg = (ime) => { const i = process.argv.indexOf(ime); return i > 0 ? process.argv[i + 1] : null; };
const REPO = fileURLToPath(new URL("../../../", import.meta.url));
let KOREN = REPO;
if (arg("--ref")) { KOREN = mkdtempSync(join(tmpdir(), "prijava-ref-")) + "/"; execSync(`git -C "${REPO}" archive "${arg("--ref").replace(/[^\w./~^-]/g, "")}" | tar -x -C "${KOREN}"`); }
const { chromium } = (() => { for (const od of [REPO + "package.json", "/opt/node-tools/node_modules/"]) try { return createRequire(od)("playwright"); } catch { /* naslednji */ } throw Error("Ni paketa playwright"); })();

const VRSTE = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".webmanifest": "application/manifest+json", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".ico": "image/x-icon", ".woff2": "font/woff2", ".mp4": "video/mp4" };
// glave iz _headers: vsi bloki, ki se ujemajo s potjo (Cloudflare jih zdruzi)
const bloki = []; for (const v of readFileSync(KOREN + "_headers", "utf8").split("\n")) { if (/^\//.test(v)) bloki.push({ pot: v.trim(), g: {} }); else { const m = v.match(/^\s+([^#\s][^:]*):\s*(.*)$/); if (m && bloki.length) bloki.at(-1).g[m[1].toLowerCase()] = m[2]; } }
const glave = (p) => Object.assign({}, ...bloki.filter((b) => b.pot.endsWith("*") ? p.startsWith(b.pot.slice(0, -1)) : p === b.pot).map((b) => b.g));
const streznik = createServer((q, o) => {
  let p = normalize(decodeURIComponent(new URL("http://x" + q.url).pathname)); const h = glave(p);
  const je = (f) => existsSync(KOREN + f) && statSync(KOREN + f).isFile();
  p = p === "/app" || (p.startsWith("/app/") && !extname(p)) ? "/app/index.html" : p === "/" ? "/index.html" : je(p) ? p : je(p + ".html") ? p + ".html" : "/index.html";
  o.writeHead(200, { ...h, "content-type": VRSTE[extname(p)] || "application/octet-stream", "cache-control": "no-store" }); o.end(readFileSync(join(KOREN, p)));
});
await new Promise((ok) => streznik.listen(0, "127.0.0.1", ok));
const O = "http://127.0.0.1:" + streznik.address().port;

let slabo = 0; const ok = (ime, prav, videno = "") => { if (!prav) slabo++; console.log(`${prav ? "OK " : "NE "} ${ime}${prav ? "" : "\n     " + videno}`); };

/* ---------- lazni Supabase in backend ---------- */
const SB = "https://zbewqcxnvrwebxonvebx.supabase.co", API = "https://outly-backend-roy3.onrender.com", KLJUC = "sb-zbewqcxnvrwebxonvebx-auth-token";
const b64 = (x) => Buffer.from(JSON.stringify(x)).toString("base64url");
const cas = () => Math.floor(Date.now() / 1000);
const jwt = (kdo) => `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub: kdo, exp: cas() + 3600, role: "authenticated" })}.${b64("podpis")}`;
const uporabnik = (kdo) => ({ id: kdo, aud: "authenticated", role: "authenticated", email: kdo + "@example.test", app_metadata: { provider: "email" }, user_metadata: { terms_version: "1.1.5" }, identities: [{ id: kdo }], created_at: "2026-01-01T00:00:00Z" });
const seja = (kdo) => ({ access_token: jwt(kdo), refresh_token: "osvezi-" + kdo, expires_in: 3600, expires_at: cas() + 3600, token_type: "bearer", user: uporabnik(kdo) });
const ZRTEV = JSON.stringify(seja("zrtev"));
const HASH = `access_token=${jwt("napadalec")}&refresh_token=osvezi-napadalec&expires_in=3600&token_type=bearer`;
const PREKLICAN = `access_token=${jwt("preklican")}&refresh_token=x&expires_in=3600&token_type=bearer`;

// zakasnitev 90-170 ms kot pravi streznik (brez nje tekem ne vidimo); o: { prviSync: ms prvega sync_my_account, brezImena, osveziPocasi: ms }
function stub(klici, stanje, o) {
  return async (r) => {
    stanje.odprte++;
    try { await odgovori(r); } catch (e) { console.log("NAPAKA STUBA", String(e.message).split("\n")[0]); } finally { stanje.odprte--; stanje.zadnja = Date.now(); }
  };
  async function odgovori(r) {
    const q = r.request(), u = new URL(q.url()), m = q.method();
    const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*", "access-control-expose-headers": "x-supabase-api-version", "x-supabase-api-version": "2024-01-01" };
    const json = (body, status = 200) => r.fulfill({ status, headers: cors, contentType: "application/json", body: JSON.stringify(body) });
    if (m === "OPTIONS") return r.fulfill({ status: 204, headers: cors });
    let telo = null; try { telo = q.postDataJSON(); } catch { /* brez */ }
    const sync = u.pathname === "/rest/v1/rpc/sync_my_account" ? ++stanje.sync : 0;
    const osvezi = u.pathname === "/auth/v1/token" && u.searchParams.get("grant_type") === "refresh_token";
    await spi(sync === 1 && o.prviSync ? o.prviSync : osvezi && o.osveziPocasi ? o.osveziPocasi : 90 + Math.random() * 80);
    if (osvezi) stanje.osvezeno++;
    const vrata = o.vrata && o.vrata[`${m} ${u.pathname}`]; if (vrata) { stanje.cakajo++; await vrata; }
    if (u.origin === "https://accounts.google.com") return r.fulfill({ status: 302, headers: { location: `${u.searchParams.get("redirect_uri")}#id_token=${jwt("google")}&state=${u.searchParams.get("state")}` } });
    if (u.origin === SB) {
      klici.push(`${m} ${u.pathname}${u.searchParams.get("grant_type") ? "?" + u.searchParams.get("grant_type") : ""}`);
      if (u.pathname === "/auth/v1/authorize" && o.zadrziApple) return r.fulfill({ status: 200, contentType: "text/html", body: "<title>apple</title>ok" });
      if (u.pathname === "/auth/v1/authorize") return r.fulfill({ status: 302, headers: { location: u.searchParams.get("redirect_to") + "?code=koda-apple" } });
      if (u.pathname === "/auth/v1/user") {
        const zeton = (q.headers().authorization || "").split(" ")[1] || "..";
        let kdo = ""; try { kdo = JSON.parse(Buffer.from(zeton.split(".")[1], "base64url")).sub; } catch { /* brez */ }
        if (m === "PUT") stanje.gesla.push(kdo);
        if (m === "GET" && stanje.userNapaka) { stanje.userNapaka = false; return json({ msg: "napaka" }, 500); }
        if (kdo === "preklican") return json({ code: "session_not_found", message: "Session from session_id claim in JWT does not exist" }, 403);
        return json(uporabnik(kdo));
      }
      const nosilec = () => { try { return JSON.parse(Buffer.from((q.headers().authorization || "").split(".")[1], "base64url")).sub; } catch { return ""; } };
      if (u.pathname === "/auth/v1/verify") {
        const z = (telo && telo.token_hash) || "";
        if (z === "potekel") return json({ error_code: "otp_expired", msg: "Email link is invalid or has expired" }, 403);
        if (stanje.verifyNapaka) { const n = stanje.verifyNapaka; stanje.verifyNapaka = 0; return n === "omrezje" ? r.abort() : json({ msg: "napaka" }, n); }
        return json(seja(z.startsWith("napadalec") ? "napadalec" : "zrtev"));
      }
      if (u.pathname === "/auth/v1/logout") stanje.odjave.push(nosilec() + ":" + u.searchParams.get("scope"));
      if (u.pathname === "/auth/v1/token" && u.searchParams.get("grant_type") === "pkce" && !(telo && telo.code_verifier && telo.auth_code === "koda-apple")) return json({ error_code: "bad_code_verifier", msg: "bad" }, 400);
      if (u.pathname === "/auth/v1/token") return json(seja({ id_token: "google", pkce: "apple" }[u.searchParams.get("grant_type")] || "zrtev"));
      if (u.pathname === "/auth/v1/signup") return json(uporabnik("nov"));
      if (u.pathname === "/auth/v1/logout") return r.fulfill({ status: 204, headers: cors });
      if (u.pathname.startsWith("/auth/v1/")) return json({});
      if (sync) stanje.syncKonec++;
      if (sync && o.syncNapaka) return json({ message: "napaka" }, 500);
      if (sync) return json({ username: o.brezImena ? null : "tester", email: "zrtev@example.test", ref_code: "ABCDEF", points: 0, pending: 0 });
      if (u.pathname === "/rest/v1/rpc/confirm_waitlist") return json("ok");
      if (u.pathname === "/rest/v1/rpc/referrer_public") return json(null);
      return json([]);
    }
    if (u.origin === API) {
      klici.push(`${m} backend ${u.pathname}`);
      if (u.pathname === "/me") return json(m === "DELETE" ? { ok: true } : { id: 1, username: "tester", email: "zrtev@example.test", role: "user", onboarded_at: "2026-01-01T00:00:00Z", clubs: [] });
      return json([]);
    }
    return r.abort();
  }
}

const br = await chromium.launch();
const spi = (ms) => new Promise((r) => setTimeout(r, ms));
const cakaj = async (f, ms = 8000) => { const do_ = Date.now() + ms; for (;;) { if (await f().catch(() => false)) return true; if (Date.now() > do_) return false; await spi(50); } };
async function odpri(pot, { prijavljen = false, sirina = Number(arg("--sirina") || 393), shramba = {}, brezAuth = false, o = {} } = {}) {
  const c = await br.newContext({ viewport: { width: sirina, height: 760 }, serviceWorkers: "block" }), p = await c.newPage(), napake = [], klici = [];
  const stanje = { odprte: 0, zadnja: Date.now(), sync: 0, syncKonec: 0, osvezeno: 0, gesla: [], odjave: [], verifyNapaka: 0, userNapaka: false, cakajo: 0 };
  const zacetek = { ...(prijavljen ? { [KLJUC]: ZRTEV } : {}), ...shramba };
  await c.addInitScript((z) => { if (sessionStorage.getItem("__nastavljeno")) return; sessionStorage.setItem("__nastavljeno", "1"); for (const [k, v] of Object.entries(z)) localStorage.setItem(k, v); }, zacetek);
  p.on("pageerror", (e) => napake.push(e.message));
  p.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource|WebSocket/.test(m.text())) napake.push(m.text().slice(0, 200)); if (m.text().includes("eyJ")) napake.push("ZETON V KONZOLI"); });
  await c.routeWebSocket(/supabase\.co/, () => {});
  await c.route((u) => !u.href.startsWith(O), stub(klici, stanje, o));
  if (brezAuth) await p.route((u) => u.href.startsWith(O + "/auth.js") || u.pathname.endsWith("/auth.js"), (r) => r.fulfill({ status: 503, body: "" }));
  if (o.pripravi) await o.pripravi(c, p);
  await p.goto(O + pot, { waitUntil: "load" }).catch(() => {});
  stanje.zadnja = Date.now();   // mir() steje od nalozene strani, ne od nastanka konteksta
  const shranjeno = () => p.evaluate((k) => localStorage.getItem(k), KLJUC);
  const kdo = async () => { const s = await shranjeno(); return s ? JSON.parse(s).user.id : null; };
  const plosca = () => p.evaluate(() => { const d = document.getElementById("authDrawer"), v = d && !d.hidden && d.querySelector(".drawer__view.is-active"), m = v && v.querySelector("[data-msg]"); return { pogled: v ? v.dataset.view : null, sporocilo: m ? m.textContent : "", sirse: document.documentElement.scrollWidth > innerWidth }; });
  const posnetek = async (ime) => { if (arg("--posnetki")) await p.screenshot({ path: join(arg("--posnetki"), ime + ".png") }); };
  // stub nima odprtih zahtev in je nekaj casa mir
  const mir = () => cakaj(async () => stanje.odprte === 0 && Date.now() - stanje.zadnja > 400);
  /* Znani dogodek, preden trdimo, da se nekaj NI zgodilo: stran je na koncnem naslovu, supabase-js je koncal zacetek (getSession ga
     pocaka; na /app pa aplikacija izrise zaslon), profil prijavljenega je nalozen in stub je miren. */
  const umirjeno = async () => {
    const dobro = await cakaj(() => p.evaluate(async () => {
      if (location.pathname.replace(/^\/+/, "/").startsWith("/app")) return !!document.querySelector("#app .zaslon, #app h1");
      if (!window.OUTLY_CLIENT) return !document.querySelector('script[src*="/auth.js"], script[src*="./auth.js"]') || document.readyState === "complete" && location.pathname !== "/" && location.pathname !== "/en";
      await window.OUTLY_CLIENT.auth.getSession(); return true;
    }));
    return (await mir()) && dobro;
  };
  return { c, p, o, napake, klici, stanje, shranjeno, kdo, plosca, posnetek, mir, umirjeno, zapri: () => c.close() };
}
// testi se najprej naberejo, nato tecejo po 6 hkrati
const naloge = [];
const vsak = (ime, f) => { if (!arg("--samo") || ime.includes(arg("--samo"))) naloge.push([ime, f]); };

/* ---------- 1, 2, 3: povezava ne ustvari, zamenja ali izbrise seje; zeton gre iz naslova ---------- */
const UUID = "11111111-2222-3333-4444-555555555555";
const NAPADI = [
  "/#" + HASH, "/?" + HASH, "/en#" + HASH, "/about#" + HASH, "/about?" + HASH, "/Creator#" + HASH, `/confirm?token=${UUID}#` + HASH,
  "/app/#" + HASH, "/app/event/1#" + HASH, "/app?" + HASH, "/app/login#" + HASH,
  "/about#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid", "/about?error=access_denied&error_code=otp_expired",
  "/about#type=recovery", "/about#access_token=", "/about#" + HASH + "&type=recovery", "/about#" + HASH + "&type=signup", "/about#" + PREKLICAN, "/about?ref=ABCD12#" + HASH,
];
const kratko = (s) => s.replace(/eyJ[\w.-]+/g, "<zeton>");
for (const pot of NAPADI) for (const prijavljen of [false, true]) vsak("napad " + kratko(pot), async () => {
  const s = await odpri(pot, { prijavljen });
  await s.umirjeno();
  const po = await s.shranjeno(), naslov = s.p.url();
  ok(`${prijavljen ? "[prijavljen]  " : "[neprijavljen]"} seja ${prijavljen ? "nespremenjena" : "ne nastane"}: ${kratko(pot)}`, prijavljen ? po === ZRTEV : po === null, po ? "v shrambi: " + JSON.parse(po).user.id : "seja izbrisana");
  ok(`${prijavljen ? "[prijavljen]  " : "[neprijavljen]"} zeton ni v naslovu, brez napak: ${kratko(pot)}`, !/access_token|refresh_token/.test(naslov) && !s.napake.length, kratko(naslov) + " " + kratko(s.napake.join("; ")));
  if (pot.includes("ref=ABCD12")) ok("?ref= se shrani in ostane ob zetonu", (await s.p.evaluate(() => localStorage.getItem("outly_ref"))) === "ABCD12" && /\?ref=ABCD12$/.test(naslov), kratko(naslov));
  if (pot.startsWith("/confirm")) ok("/confirm?token= ostane in potrdi waitlist", naslov.includes("token=" + UUID) && s.klici.includes("POST /rest/v1/rpc/confirm_waitlist"), kratko(naslov));
  await s.zapri();
});

/* ---------- 4: sporocilo in pot naprej ---------- */
const STARE = [
  ["potrditveni mail", "/about#" + HASH + "&type=signup", false, "login", /don't log you in/],
  ["ponastavitev gesla", "/about#" + HASH + "&type=recovery", false, "forgot", /send you a new reset link/],
  ["potekla povezava", "/#error=access_denied&error_code=otp_expired", false, "login", /expired or was already used/],
  ["potrditveni mail, prijavljen", "/about#" + HASH + "&type=signup", true, "profile", /still logged in/],
  ["ponastavitev, prijavljen", "/about#" + HASH + "&type=recovery", true, "password", /still logged in/],
];
for (const [ime, pot, prijavljen, pogled, besedilo] of STARE) for (const sirina of [393, 360, 1280]) vsak(ime, async () => {
  const s = await odpri(pot, { prijavljen, sirina });
  await cakaj(async () => (await s.plosca()).sporocilo !== "");
  await s.umirjeno();
  const v = await s.plosca();
  ok(`${ime} (${sirina}): pogled ${pogled} s sporocilom`, v.pogled === pogled && besedilo.test(v.sporocilo) && !v.sirse && !s.napake.length, JSON.stringify(v) + " " + kratko(s.napake.join("; ")));
  await s.posnetek(`${ime.replace(/\W+/g, "-")}-${sirina}`);
  if (ime === "ponastavitev gesla" && sirina === 393) {
    await s.p.fill('[data-view="forgot"] input[name=email]', "zrtev@example.test");
    await s.p.click('[data-view="forgot"] button[type=submit]');
    ok("iz sporocila se poslje nov mail za geslo", await cakaj(async () => s.klici.includes("POST /auth/v1/recover") && /on its way/.test((await s.plosca()).sporocilo)), s.klici.join(", "));
  }
  await s.zapri();
});

/* ---------- tekma: prijavljen + povezava za novo geslo (SIGNED_IN obnovljene seje ne sme povoziti obrazca) ---------- */
const GESLO = "/about#" + HASH + "&type=recovery";
const obrazec = async (s) => { const v = await s.plosca(); return v.pogled === "password" && /set a new password here/.test(v.sporocilo); };
for (let i = 0; i < Number(arg("--ponovi") || 4); i++) vsak("tekma, zakasnitev 90-170 ms #" + (i + 1), async () => {
  const s = await odpri(GESLO, { prijavljen: true });
  await cakaj(async () => (await s.plosca()).sporocilo !== "" || (await s.plosca()).pogled === "profile"); await s.umirjeno();
  ok(`tekma #${i + 1}: obrazec za novo geslo s sporocilom`, await obrazec(s) && !s.napake.length, JSON.stringify(await s.plosca())); await s.zapri();
});
vsak("tekma, pocasen prvi sync_my_account", async () => {
  const s = await odpri(GESLO, { prijavljen: true, o: { prviSync: 3000 } });
  await cakaj(() => obrazec(s)); await s.p.fill('[data-view="password"] input[name=password]', "novogeslo1").catch(() => {});
  await cakaj(async () => s.stanje.syncKonec >= 3); await s.umirjeno();
  const vpisano = await s.p.inputValue('[data-view="password"] input[name=password]');
  ok("tekma: ob pocasnem prvem sync obrazec ostane in vpisano se ne izgubi", await obrazec(s) && vpisano === "novogeslo1", JSON.stringify(await s.plosca()) + " vpisano=" + vpisano + " sync=" + s.stanje.syncKonec); await s.zapri();
});
vsak("brez uporabniskega imena s povezavo", async () => {
  const s = await odpri(GESLO, { prijavljen: true, o: { brezImena: true, prviSync: 2000 } });
  await cakaj(async () => (await s.plosca()).sporocilo !== ""); await cakaj(async () => s.stanje.syncKonec >= 3); await s.umirjeno();
  const v = await s.plosca();
  ok("prijavljen brez imena: pogled username in sporocilo ostaneta", v.pogled === "username" && /still logged in with this account/.test(v.sporocilo), JSON.stringify(v)); await s.zapri();
});
vsak("brez uporabniskega imena brez povezave", async () => {
  const s = await odpri("/about", { prijavljen: true, o: { brezImena: true } });
  ok("prijavljen brez imena brez povezave: plosca se se vedno odpre na username", await cakaj(async () => (await s.plosca()).pogled === "username")); await s.zapri();
});
vsak("sporocilo se pobrise", async () => {
  const s = await odpri("/about#" + HASH, { prijavljen: true });
  await cakaj(async () => (await s.plosca()).sporocilo !== ""); await s.umirjeno();
  const profil = () => s.p.textContent('#authDrawer [data-view="profile"] [data-msg]');
  await s.p.click(PL + "[data-go=personal]"); await cakaj(async () => (await s.plosca()).pogled === "personal");
  ok("sporocilo v profilu se pobrise ob prehodu na drug pogled", (await profil()) === "", await profil());
  await s.p.goto("about:blank"); await s.p.goto(O + "/about#" + HASH + "&type=signup");   // v istem zavihku bi bil samo hashchange
  await cakaj(async () => (await s.plosca()).sporocilo !== ""); await s.umirjeno();
  await s.p.click("#authDrawer .drawer__close");
  ok("sporocilo v profilu se pobrise ob zaprtju", (await profil()) === "", await profil()); await s.zapri();
});
vsak("sporocilo ob odjavi", async () => {
  const s = await odpri("/about#" + HASH, { prijavljen: true });
  await cakaj(async () => (await s.plosca()).sporocilo !== ""); await s.umirjeno();
  await s.p.evaluate(() => window.OUTLY_CLIENT.auth.signOut({ scope: "local" }));
  const m = await s.p.textContent('#authDrawer [data-view="profile"] [data-msg]');
  ok("sporocilo v profilu se pobrise ob SIGNED_OUT", m === "", m); await s.zapri();
});
vsak("profil se ne nalozi", async () => {
  const s = await odpri("/about#" + HASH, { prijavljen: true, shramba: {}, o: { syncNapaka: true } });
  await cakaj(async () => (await s.plosca()).sporocilo !== "");
  const v = await s.plosca();
  ok("besedilo ustreza pogledu login, ce se profil ne nalozi", v.pogled === "login" && /couldn't load your account/.test(v.sporocilo), JSON.stringify(v)); await s.zapri();
});
vsak("pocasen Supabase", async () => {
  const potekla = JSON.stringify({ ...seja("zrtev"), expires_at: cas() - 60 });
  const s = await odpri("/about#" + HASH, { shramba: { [KLJUC]: potekla }, o: { osveziPocasi: 7000 } });
  await cakaj(async () => s.stanje.osvezeno >= 1, 12000); await s.umirjeno();
  ok("getSession dlje od 5 s: plosca se ne odpre", (await s.plosca()).pogled === null && !s.napake.length, JSON.stringify(await s.plosca()) + " " + kratko(s.napake.join("; "))); await s.zapri();
});

/* rezervni odjemalci: pocakamo, da nastanejo in koncajo zacetek (getSession), sicer je "seja ne nastane" lahko zelen prezgodaj */
const beleziOdjemalce = (c) => c.addInitScript(() => {
  let lib; window.__odjemalci = [];
  Object.defineProperty(window, "supabase", { configurable: true, get: () => lib, set: (v) => { lib = { ...v, createClient: (...a) => { const k = v.createClient(...a); window.__odjemalci.push(k); return k; } }; } });
});
const odjemalciPripravljeni = async (s) => ok("rezervni odjemalec nastane: " + kratko(new URL(s.p.url()).pathname), await cakaj(() => s.p.evaluate(async () => { if (!window.__odjemalci.length) return false; await Promise.all(window.__odjemalci.map((k) => k.auth.getSession())); return true; })));
vsak("pozitivna kontrola: mutant creator.js", async () => {
  const mutant = readFileSync(KOREN + "creator.js", "utf8").replace(", { auth: { detectSessionInUrl: false } }", "");
  const s = await odpri("/Creator#" + HASH, { brezAuth: true, o: { pripravi: async (c, p) => { await beleziOdjemalce(c); await p.route((u) => u.pathname === "/creator.js", async (r) => { await spi(900); await r.fulfill({ status: 200, contentType: "text/javascript", body: mutant }); }); } } });
  await odjemalciPripravljeni(s); await s.mir();
  ok("kontrola: brez detectSessionInUrl false test sejo VIDI, tudi ob 900 ms pocasni skripti", (await s.kdo()) === "napadalec", String(await s.kdo())); await s.zapri();
});

/* ---------- auth.js ne odgovori: rezervni odjemalci (waitlist.js, confirm.js, creator.js) ne sprejmejo seje ---------- */
for (const pot of ["/about#" + HASH, `/confirm?token=${UUID}#` + HASH, "/Creator#" + HASH]) for (const prijavljen of [false, true]) vsak("brez auth.js " + kratko(pot), async () => {
  const s = await odpri(pot, { prijavljen, brezAuth: true, o: { pripravi: beleziOdjemalce } });
  await odjemalciPripravljeni(s); await s.mir();
  const po = await s.shranjeno();
  ok(`auth.js 503, ${prijavljen ? "prijavljen: seja nespremenjena" : "gost: seja ne nastane"}: ${kratko(pot)}`, prijavljen ? po === ZRTEV : po === null, po ? JSON.parse(po).user.id : "ni seje"); await s.zapri();
});

/* ---------- dvojna posevnica (Cloudflare 200) ---------- */
for (const pot of ["//about#" + HASH, "//about?" + HASH, "//about#error=access_denied&error_code=otp_expired", "//Creator#" + HASH, `//confirm?token=${UUID}#` + HASH, "//app/login#" + HASH, "//app/#" + HASH]) vsak("posevnica " + kratko(pot), async () => {
  const s = await odpri(pot);
  await s.umirjeno();
  let dela = true;
  if (pot.startsWith("//app/login")) dela = (await s.p.locator("input[name=password]").count()) === 1;
  else if (!pot.startsWith("//app")) { await s.p.click("#profileBtn", { timeout: 3000 }).catch(() => {}); dela = await cakaj(async () => !!(await s.plosca()).pogled, 3000); }
  else dela = !/could not start/i.test(await s.p.textContent("body"));
  ok(`${kratko(pot)}: brez napak, zeton pobrisan, stran dela`, dela && !s.napake.length && !/access_token|refresh_token|error_code/.test(s.p.url()), `dela=${dela} ${kratko(s.p.url())} ${kratko(s.napake.join("; "))}`); await s.zapri();
});

/* ---------- porocilo.js zakrije tudi kratke zetone ---------- */
{
  const izvor = readFileSync(KOREN + "webapp/porocilo.js", "utf8").match(/function zakrij\(s\) \{[\s\S]*?\n  \}/)[0], zakrij = new Function("return " + izvor)();
  const v = zakrij("x //a#access_token=ab.cd&refresh_token=kratek123&provider_token=p1&provider_refresh_token=p2&token_hash=th9 y");
  ok("porocilo.js zakrij(): kratki zetoni so skriti", !/ab\.cd|kratek123|=p1|=p2|th9/.test(v) && v.includes("refresh_token=[skrito]"), v);
}

/* ---------- oznake ?v= (stara koda v predpomnilniku brskalnika do 4 h) ---------- */
for (const [html, datoteke] of [["about.html", ["auth.js", "waitlist.js"]], ["confirm.html", ["auth.js", "confirm.js"]], ["Creator.html", ["auth.js", "creator.js"]]]) for (const d of datoteke) {
  const v = createHash("sha256").update(readFileSync(KOREN + d)).digest("hex").slice(0, 8), zdaj = readFileSync(KOREN + html, "utf8").match(new RegExp(`<script src="(?:\\./|/)?${d.replace(".", "\\.")}(?:\\?v=(\\w*))?"`));
  ok(`${html}: oznaka ${d}?v= ustreza vsebini`, !!zdaj && zdaj[1] === v, `v ${html} vpisi ${d}?v=${v}`);
}

/* ---------- 5: poti, ki morajo delati naprej ---------- */
const PL = '#authDrawer .drawer__view.is-active ';
async function plosca(prijavljen, pot = "/about", shramba) {
  const s = await odpri(pot, { prijavljen, shramba });
  await s.p.click("#profileBtn");
  await cakaj(async () => (await s.plosca()).pogled === (prijavljen ? "profile" : "login"));
  return s;
}
const konec = async (ime, s, pogoj) => { const dobro = await cakaj(pogoj); ok(ime, dobro && !s.napake.length, `kdo=${await s.kdo().catch(() => "?")} pogled=${JSON.stringify(await s.plosca().catch(() => null))} ${kratko(s.p.url())} ${kratko(s.napake.join("; "))} | ${s.klici.join(", ")}`); await s.zapri(); };
const prijavi = async (s) => { await s.p.fill(PL + "input[name=email]", "zrtev@example.test"); await s.p.fill(PL + "input[name=password]", "geslo1234"); await s.p.click(PL + "button[type=submit]"); };

vsak("about: prijava z geslom", async () => { const s = await plosca(false); await prijavi(s); await konec("about: prijava z geslom", s, async () => (await s.kdo()) === "zrtev" && (await s.plosca()).pogled === "profile"); });
vsak("about: registracija", async () => {
  const s = await plosca(false); await s.p.click(PL + "[data-go=register]");
  await cakaj(() => s.p.evaluate(() => { const i = document.querySelector("#authDrawer .drawer__view.is-active input[name=email]"); return !!i && document.activeElement === i; }));
  await s.p.fill(PL + "input[name=email]", "nov@example.test"); await s.p.fill(PL + "input[name=password]", "geslo1234"); await s.p.check(PL + "input[name=terms]"); await s.p.click(PL + "button[type=submit]");
  await konec("about: registracija pokaze Check your inbox", s, async () => (await s.plosca()).pogled === "checkmail" && s.klici.includes("POST /auth/v1/signup"));
});
vsak("about: pozabljeno geslo", async () => {
  const s = await plosca(false); await s.p.click(PL + "[data-go=forgot]"); await s.p.fill(PL + "input[name=email]", "zrtev@example.test"); await s.p.click(PL + "button[type=submit]");
  await konec("about: pozabljeno geslo poslje mail", s, async () => s.klici.includes("POST /auth/v1/recover"));
});
vsak("about: menjava gesla", async () => {
  const s = await plosca(true); await s.p.click(PL + "[data-go=password]"); await s.p.fill(PL + "input[name=password]", "novogeslo1"); await s.p.fill(PL + "input[name=password2]", "novogeslo1"); await s.p.click(PL + "button[type=submit]");
  await konec("about: menjava gesla prijavljenega", s, async () => s.klici.includes("PUT /auth/v1/user") && /Password updated/.test((await s.plosca()).sporocilo));
});
vsak("about: odjava", async () => { const s = await plosca(true); await s.p.click(PL + "[data-action=logout]"); await konec("about: odjava", s, async () => (await s.shranjeno()) === null); });
vsak("about: izbris", async () => {
  const s = await plosca(true); await s.p.click(PL + "[data-go=delete]"); await s.p.fill(PL + "input[name=password]", "geslo1234"); await s.p.click(PL + "button[type=submit]");
  await konec("about: izbris racuna", s, async () => s.klici.includes("DELETE backend /me") && (await s.shranjeno()) === null);
});
for (const ponudnik of ["google", "apple"]) vsak("about: " + ponudnik, async () => {
  const s = await plosca(false); await s.p.click(PL + `[data-oauth=${ponudnik}]`);
  await konec(`about: ${ponudnik} prek /app/auth-callback nazaj na /about`, s, async () => (await s.kdo()) === ponudnik && new URL(s.p.url()).pathname === "/about");
});
vsak("skupna seja", async () => {
  const s = await plosca(false); await prijavi(s); await cakaj(async () => (await s.kdo()) === "zrtev");
  await s.umirjeno(); await s.p.goto(O + "/app/profile"); await cakaj(async () => s.klici.includes("GET backend /me")); await s.mir();
  await konec("skupna seja: prijava na /about velja v /app", s, async () => (await s.kdo()) === "zrtev" && new URL(s.p.url()).pathname === "/app/profile" && s.klici.includes("GET backend /me"));
});
vsak("app: prijava", async () => {
  const s = await odpri("/app/login"); await s.p.fill("input[name=email]", "zrtev@example.test"); await s.p.fill("input[name=password]", "geslo1234"); await s.p.click("button.gumb-glavni");
  await konec("app: prijava z geslom", s, async () => (await s.kdo()) === "zrtev" && !/login/.test(s.p.url()));
});
vsak("app: verify", async () => {
  const s = await odpri("/app/verify?token_hash=abc&type=signup"); await s.p.click("button.gumb-glavni"); await s.p.getByRole("button", { name: "Continue" }).click();
  await konec("app: /app/verify?token_hash (Confirm email)", s, async () => (await s.kdo()) === "zrtev" && s.klici.includes("POST /auth/v1/verify"));
});
vsak("app: forgot povezava", async () => {
  const s = await odpri("/app/forgot?token_hash=abc&type=recovery"); await s.p.click("button.gumb-glavni");
  await s.p.fill("input[name=password]", "novogeslo1"); await s.p.fill("input[name=password2]", "novogeslo1"); await s.p.click("button.gumb-glavni");
  await konec("app: /app/forgot?token_hash nastavi novo geslo", s, async () => s.klici.includes("PUT /auth/v1/user") && new URL(s.p.url()).pathname === "/app/login");
});
vsak("app: koda", async () => {
  const s = await odpri("/app/verify", { shramba: { "outly_auth_email": '"zrtev@example.test"' } });
  const mail = await s.p.textContent(".avt-mail");
  if (!mail.includes("@")) { await s.zapri(); const k = await odpri("/app/register"); await k.p.fill("input[name=username]", "tester"); await k.p.fill("input[name=email]", "nov@example.test"); await k.p.fill("input[name=password]", "geslo1234"); await k.p.fill("input[name=password2]", "geslo1234"); await k.p.check("#soglasje-registracija"); await k.p.click("button.gumb-glavni"); await k.p.waitForURL("**/app/verify"); await k.p.fill("input[name=code]", "123456"); await k.p.click("button.gumb-glavni"); return konec("app: registracija in koda iz maila", k, async () => (await k.kdo()) === "zrtev" && k.klici.includes("POST /auth/v1/verify")); }
  await s.p.fill("input[name=code]", "123456"); await s.p.click("button.gumb-glavni");
  await konec("app: koda iz maila", s, async () => (await s.kdo()) === "zrtev" && s.klici.includes("POST /auth/v1/verify"));
});
vsak("app: koda za geslo", async () => {
  const s = await odpri("/app/forgot"); await s.p.fill("input[name=email]", "zrtev@example.test"); await s.p.click("button.gumb-glavni");
  await s.p.fill("input[name=code]", "123456"); await s.p.fill("input[name=password]", "novogeslo1"); await s.p.fill("input[name=password2]", "novogeslo1"); await s.p.click("button.gumb-glavni");
  await konec("app: pozabljeno geslo s kodo", s, async () => s.klici.includes("POST /auth/v1/verify") && s.klici.includes("PUT /auth/v1/user"));
});

/* ---------- #153: povezava z enkratno kodo (?token_hash) ne zamenja seje ---------- */
const VERIFY = (z) => `/app/verify?token_hash=${z}&type=signup`, FORGOT = (z) => `/app/forgot?token_hash=${z}&type=recovery`;
const MAIL = (m) => ({ outly_auth_mail: "", outly_cakajoci_mail: JSON.stringify(m) });
const besedilo = (s) => s.p.textContent("#vsebina").catch(() => "");
const klik = (s, ime) => s.p.getByRole("button", { name: ime, exact: true }).or(s.p.getByRole("link", { name: ime, exact: true })).click({ timeout: 8000 });
const vidi = (s, re) => cakaj(async () => re.test(await besedilo(s)));
const brezZetona = (s) => !s.p.url().includes("token_hash");
const novoGeslo = async (s) => { await s.p.fill("input[name=password]", "novogeslo1"); await s.p.fill("input[name=password2]", "novogeslo1"); await s.p.click("button.gumb-glavni"); };
const cist = (s) => !s.napake.length;
const stanjeZa = async (s) => `kdo=${await s.kdo()} ${s.p.url().replace(O, "")} ${(await besedilo(s)).replace(/\s+/g, " ").slice(0, 120)} ${kratko(s.napake.join("; "))} | ${s.klici.filter((k) => /auth/.test(k)).join(", ")}`;

for (const [jezik, sirina] of [["en", 393], ["sl", 360], ["en", 1280]]) {
  const B = jezik === "sl" ? { potrdi: "Potrdi e-naslov", naprej: "Naprej", odpri: "Odpri Outly", potrjen: /E-naslov je potrjen/, spremenjeno: /Geslo je spremenjeno/, se: /Še vedno si prijavljen kot zrtev@example\.test/ }
    : { potrdi: "Confirm email", naprej: "Continue", odpri: "Open Outly", potrjen: /Email confirmed/, spremenjeno: /Password changed/, se: /You are still signed in as zrtev@example\.test/ };
  const shr = { outly_jezik: JSON.stringify(jezik) };
  vsak(`#153 verify tuj racun (${jezik} ${sirina})`, async () => {
    const s = await odpri(VERIFY("napadalec"), { prijavljen: true, sirina, shramba: shr }); await s.umirjeno();
    await klik(s, B.potrdi);
    const prav = await vidi(s, B.potrjen) && await vidi(s, B.se) && (await besedilo(s)).includes("napadalec@example.test"); await s.mir();
    await s.posnetek(`verify-tuj-${jezik}-${sirina}`);
    ok(`#153 M1 verify, tuj racun (${jezik} ${sirina}): zaslon z obema naslovoma, seja bajt za bajtom ista`, prav && (await s.shranjeno()) === ZRTEV && brezZetona(s) && cist(s) && !(await s.p.evaluate(() => document.documentElement.scrollWidth > innerWidth)), await stanjeZa(s));
    await s.p.reload(); await s.umirjeno();
    ok(`#153 M7 osvezitev po potrditvi brez napake o povezavi (${jezik} ${sirina})`, !/no longer valid|ne velja več/.test(await besedilo(s)) && (await s.shranjeno()) === ZRTEV && cist(s), await stanjeZa(s));
    await s.zapri();
  });
  vsak(`#153 forgot tuj racun (${jezik} ${sirina})`, async () => {
    const s = await odpri(FORGOT("napadalec"), { prijavljen: true, sirina, shramba: shr }); await s.umirjeno();
    await klik(s, B.naprej); await s.p.waitForSelector("input[name=password2]");
    ok(`#153 M1 obrazec za geslo pokaze e-naslov racuna (${jezik} ${sirina})`, (await besedilo(s)).includes("napadalec@example.test") || (await s.p.inputValue("input[type=email]").catch(() => "")) === "napadalec@example.test", await stanjeZa(s));
    await novoGeslo(s);
    const prav = await vidi(s, B.spremenjeno) && await vidi(s, B.se); await s.mir(); await s.posnetek(`forgot-tuj-${jezik}-${sirina}`);
    ok(`#153 M1 forgot, tuj racun (${jezik} ${sirina}): geslo z zetonom povezave, seja ista`, prav && (await s.shranjeno()) === ZRTEV && s.stanje.gesla.join() === "napadalec" && s.stanje.odjave.join() === "napadalec:global" && cist(s), JSON.stringify(s.stanje.gesla) + JSON.stringify(s.stanje.odjave) + await stanjeZa(s));
    await klik(s, B.odpri); await s.p.waitForURL((u) => u.pathname === "/app/" || u.pathname === "/app"); await s.mir();
    ok(`#153 Open Outly -> /app, seja ista (${jezik} ${sirina})`, (await s.shranjeno()) === ZRTEV && cist(s), await stanjeZa(s)); await s.zapri();
  });
}
const gost = (z, mail) => odpri(VERIFY(z), { shramba: mail ? MAIL(mail) : {} });
vsak("#153 gost, isti e-naslov", async () => {
  const s = await gost("zrtev1", "zrtev@example.test"); await s.umirjeno(); await klik(s, "Confirm email");
  const prav = await cakaj(async () => (await s.kdo()) === "zrtev" && !/verify/.test(s.p.url())); await s.mir();
  ok("#153 M2 gost, KLJUC_MAIL enak: vstopi brez dodatnega klika", prav && brezZetona(s) && cist(s), await stanjeZa(s)); await s.zapri();
});
vsak("#153 gost, drug e-naslov, Continue", async () => {
  const s = await gost("napadalec", "zrtev@example.test"); await s.umirjeno(); await klik(s, "Confirm email"); await vidi(s, /Email confirmed/); await s.mir();
  const prej = await s.shranjeno(), naslov = brezZetona(s), mail = (await besedilo(s)).includes("napadalec@example.test");
  await klik(s, "Continue"); const po = await cakaj(async () => (await s.kdo()) === "napadalec" && !/verify/.test(s.p.url())); await s.mir();
  ok("#153 M2/M7 gost, drug KLJUC_MAIL: seja nastane sele po Continue, zetona ni v naslovu", prej === null && naslov && mail && po && brezZetona(s) && cist(s), `prej=${prej} ` + await stanjeZa(s));
  await s.p.reload(); await s.umirjeno();
  ok("#153 M7 osvezitev po Continue brez napake", !/no longer valid/.test(await besedilo(s)) && (await s.kdo()) === "napadalec", await stanjeZa(s)); await s.zapri();
});
vsak("#153 gost, Use another account", async () => {
  const s = await gost("napadalec", "zrtev@example.test"); await s.umirjeno(); await klik(s, "Confirm email"); await vidi(s, /Email confirmed/);
  await klik(s, "Use another account"); await s.p.waitForURL("**/app/login"); await cakaj(async () => s.stanje.odjave.length > 0); await s.mir();
  ok("#153 M2 Use another account: seje ni, seja povezave zavrzena", (await s.shranjeno()) === null && s.stanje.odjave.join() === "napadalec:local" && cist(s), JSON.stringify(s.stanje.odjave) + await stanjeZa(s)); await s.zapri();
});
vsak("#153 isti uporabnik verify", async () => {
  const s = await odpri(VERIFY("zrtev1"), { prijavljen: true }); await s.umirjeno(); await klik(s, "Confirm email");
  const prav = await cakaj(async () => !/verify/.test(s.p.url())); await s.mir();
  ok("#153 M3 isti uporabnik: potrditev -> aplikacija, seja ista", prav && (await s.shranjeno()) === ZRTEV && cist(s), await stanjeZa(s)); await s.zapri();
});
vsak("#153 isti uporabnik forgot", async () => {
  const s = await odpri(FORGOT("zrtev1"), { prijavljen: true }); await s.umirjeno(); await klik(s, "Continue"); await novoGeslo(s);
  const prav = await cakaj(async () => /\/app\/login/.test(s.p.url()) && /Password changed\. Sign in/.test(await besedilo(s))); await s.mir();
  ok("#153 M3 isti uporabnik: novo geslo -> odjavljen, /app/login s sporocilom", prav && (await s.shranjeno()) === null && s.stanje.gesla.join() === "zrtev" && cist(s), await stanjeZa(s)); await s.zapri();
});
for (const [pot, gumb, sporocilo] of [[VERIFY("potekel"), "Confirm email", /no longer valid/], [FORGOT("potekel"), "Continue", /no longer valid/]]) vsak("#153 potekla " + pot.slice(5, 11), async () => {
  const s = await odpri(pot, { prijavljen: true }); await s.umirjeno(); await klik(s, gumb);
  const prav = await vidi(s, sporocilo); await s.mir();
  ok(`#153 M4 potekla povezava (${pot.slice(5, 11)}): sporocilo, seja ista`, prav && (await s.shranjeno()) === ZRTEV && cist(s), await stanjeZa(s)); await s.zapri();
});
for (const [ime, napaka, sporocilo] of [["izpad omrezja", "omrezje", /No internet connection/], ["streznik 500", 500, /./]]) for (const [pot, gumb, naprej] of [[VERIFY("napadalec"), "Confirm email", /Email confirmed/], [FORGOT("napadalec"), "Continue", /napadalec@example|confirm password|Reset password/]]) vsak(`#153 ${ime} ${pot.slice(5, 11)}`, async () => {
  const s = await odpri(pot, { prijavljen: true }); await s.umirjeno(); s.stanje.verifyNapaka = napaka;
  await klik(s, gumb); const msg = await cakaj(async () => sporocilo.test(await s.p.locator("[role=alert]").textContent({ timeout: 500 }))); await s.mir();
  const ista = (await s.shranjeno()) === ZRTEV;
  let spet = true;
  // supabase-js 500 pri /verify ni "ponovljiva" napaka; na potrditvi gumb ostane, pri geslu prav tako (status >= 500).
  await klik(s, gumb).catch(() => { spet = false; });
  spet = spet && (pot.includes("forgot") ? await cakaj(async () => (await s.p.locator("input[name=password2]").count()) === 1) : await vidi(s, naprej));
  ok(`#153 M4 ${ime} (${pot.slice(5, 11)}): sporocilo, gumb spet dela, seja ista`, msg && ista && spet && (await s.shranjeno()) === ZRTEV, await stanjeZa(s)); await s.zapri();
});

/* ---------- #153 D: tuj ali prazen /app/auth-callback v drugem zavihku ne pokvari Apple prijave ---------- */
for (const [ime, pot] of [["prazen", "/app/auth-callback"], ["error", "/app/auth-callback?error=x"], ["tuja koda", "/app/auth-callback?code=tuj&state=tuj"]]) vsak("#153 D " + ime, async () => {
  const s = await odpri("/app/login", { o: { zadrziApple: true } });
  await s.p.locator(".gumb-oauth.apple").click(); await s.p.waitForURL("**/auth/v1/authorize**");
  const drugi = await s.c.newPage(); await drugi.goto(O + pot); await drugi.waitForSelector("#vsebina [role=alert]"); await drugi.close();
  await s.p.goto(O + "/app/auth-callback?code=koda-apple");
  const prav = await cakaj(async () => (await s.kdo()) === "apple");
  ok(`#153 M6 Apple v zavihku 1 uspe, vmes ${ime} v zavihku 2`, prav, await stanjeZa(s)); await s.zapri();
});

/* ---------- #153 E: zeton iz naslova na support, navodila in ob hashchange ---------- */
for (const stran of ["/support", "/navodila"]) vsak("#153 E " + stran, async () => {
  const s = await odpri(stran + "?a=1#" + HASH); await s.p.waitForLoadState("load");
  const prvo = s.p.url();
  await s.p.evaluate((h) => { location.hash = h; }, HASH);
  const drugo = await cakaj(async () => !/_token/.test(s.p.url()));
  ok(`#153 E ${stran}: zeton pobrisan ob nalaganju in ob hashchange, ostalo ostane`, !/_token/.test(prvo) && prvo.includes("?a=1") && drugo && cist(s), kratko(prvo + " " + s.p.url() + " " + s.napake.join("; "))); await s.zapri();
});
for (const pot of ["/about", "/app/", "/app/search"]) vsak("#153 E hashchange " + pot, async () => {
  const s = await odpri(pot, { prijavljen: true }); await s.umirjeno();
  await s.p.evaluate((h) => { location.hash = h; }, HASH);
  const prav = await cakaj(async () => !/_token/.test(s.p.url())); await s.mir();
  ok(`#153 E hashchange ${pot}: zeton pobrisan, seja ista, brez napak`, prav && (await s.shranjeno()) === ZRTEV && cist(s), kratko(s.p.url() + " " + s.napake.join("; "))); await s.zapri();
});

/* ---------- #153 G: po odnehanem bloku POVEZAVA in po neuspelem profilu ---------- */
vsak("#153 G1", async () => {
  const potekla = JSON.stringify({ ...seja("zrtev"), expires_at: cas() - 60 });
  const s = await odpri("/about#" + HASH, { shramba: { [KLJUC]: potekla }, o: { osveziPocasi: 7000 } });
  await s.p.click("#profileBtn"); await s.p.waitForSelector(PL + "input[name=password]"); await prijavi(s);
  await cakaj(async () => s.stanje.osvezeno >= 1 && s.klici.includes("POST /auth/v1/token?password"), 14000);
  const prav = await cakaj(async () => (await s.plosca()).pogled === "profile", 6000);
  ok("#153 M8 G1: osvezitev 7 s + takojsnja prijava -> profil", prav && cist(s), JSON.stringify(await s.plosca()) + kratko(s.napake.join("; "))); await s.zapri();
});
vsak("#153 G2", async () => {
  const s = await odpri("/about#" + HASH, { prijavljen: true, o: { syncNapaka: true } });
  await cakaj(async () => (await s.plosca()).pogled === "login" && (await s.plosca()).sporocilo !== ""); await s.umirjeno();
  s.o.syncNapaka = false; await prijavi(s);
  ok("#153 M8 G2: sync 500, nato prijava z obrazcem -> profil", await cakaj(async () => (await s.plosca()).pogled === "profile"), JSON.stringify(await s.plosca())); await s.zapri();
});

/* ---------- #153 pregled 1. kroga ---------- */
const odpriVrata = () => { let spusti; const p = new Promise((r) => { spusti = r; }); return { p, spusti }; };
const tujGost = (pot, dodatno = {}) => odpri(pot, { shramba: MAIL("zrtev@example.test"), ...dodatno });
// N1: dvojni dotik na istih koordinatah ne sme sprejeti seje (gumb »Continue« ne sme biti tam, kjer je bil »Confirm email«)
for (const sirina of [393, 360]) for (const razmik of [120, 400, 700]) vsak(`#153 N1 dvojni dotik ${razmik} ms ${sirina}`, async () => {
  const jezik = sirina === 360 ? "sl" : "en";
  const s = await tujGost(VERIFY("napadalec"), { sirina, shramba: { ...MAIL("zrtev@example.test"), outly_jezik: JSON.stringify(jezik) } }); await s.umirjeno();
  const prvi = await s.p.locator("button.gumb-glavni").boundingBox(), x = prvi.x + prvi.width / 2, y = prvi.y + prvi.height / 2;
  await s.p.mouse.click(x, y); await spi(razmik); await s.p.mouse.click(x, y);
  const zaslon = await vidi(s, jezik === "sl" ? /E-naslov je potrjen/ : /Email confirmed/); await s.mir();
  const po = await s.shranjeno(), stoji = await vidi(s, jezik === "sl" ? /Tapni »Naprej«/ : /Tap Continue to sign in/);
  if (razmik === 400) await s.posnetek(`potrjen-gost-${jezik}-${sirina}`);
  const drugi = await s.p.locator("button.gumb-glavni").boundingBox().catch(() => null);
  ok(`#153 N1 dvojni dotik ${razmik} ms (${sirina}): seje ni, zaslon stoji, gumba se ne prekrivata`, zaslon && stoji && po === null && !!drugi && drugi.y >= prvi.y + prvi.height, `seja=${po ? JSON.parse(po).user.id : "-"} y=${prvi.y}+${prvi.height} -> ${drugi && drugi.y} ` + await stanjeZa(s));
  await klik(s, jezik === "sl" ? "Naprej" : "Continue").catch(() => {});
  ok(`#153 N1 nato »Continue« prijavi (${razmik} ms ${sirina})`, await cakaj(async () => (await s.kdo()) === "napadalec" && !/verify|login/.test(s.p.url())) && cist(s), await stanjeZa(s)); await s.zapri();
});
// Sekundna zapora: gumb je onemogocen ze v prvem kadru novega zaslona (bere se v strani, ne po casu testa)
for (const prijavljen of [false, true]) vsak(`#153 N1 zapora ${prijavljen ? "Open Outly" : "Continue"}`, async () => {
  const s = await (prijavljen ? odpri(VERIFY("napadalec"), { prijavljen }) : tujGost(VERIFY("napadalec"))); await s.umirjeno();
  const kader = s.p.waitForFunction(() => { const h = document.querySelector("h1.avt-naslov"), g = document.querySelector("button.gumb-glavni"); return h && g && /Email confirmed/.test(h.textContent) && { zaprt: g.disabled }; }, null, { polling: "raf", timeout: 15000 });
  await klik(s, "Confirm email"); const zaprt = (await (await kader).jsonValue()).zaprt;
  ok(`#153 N1 ${prijavljen ? "Open Outly" : "Continue"}: ob prikazu onemogocen, nato se omogoci`, zaprt === true && await cakaj(async () => s.p.locator("button.gumb-glavni").isEnabled()) && cist(s), `zaprt=${zaprt} ` + await stanjeZa(s)); await s.zapri();
});
vsak("#153 med Continue ni umika", async () => {
  const v = odpriVrata(), s = await tujGost(VERIFY("napadalec"), { o: { vrata: { "GET /auth/v1/user": v.p } } }); await s.umirjeno();
  await klik(s, "Confirm email"); await vidi(s, /Email confirmed/); const drug = s.p.getByText("Use another account"), prej = await drug.count();
  await klik(s, "Continue"); await cakaj(async () => s.stanje.cakajo > 0); const med = await drug.count(); v.spusti();
  const po = await cakaj(async () => (await s.kdo()) === "napadalec" && !/login/.test(s.p.url())); await s.mir();
  ok("#153 med »Continue« povezave »Use another account« ni, seja ni preklicana", prej === 1 && med === 0 && po && !s.stanje.odjave.length && cist(s), `prej=${prej} med=${med} odjave=${s.stanje.odjave} ` + await stanjeZa(s)); await s.zapri();
});
vsak("#153 Continue dvakrat po menjavi jezika", async () => {
  const v = odpriVrata(), me = odpriVrata(), s = await tujGost(VERIFY("napadalec"), { o: { vrata: { "GET /auth/v1/user": v.p, "GET /me": me.p } } }); await s.umirjeno();
  await klik(s, "Confirm email"); await vidi(s, /Email confirmed/); await klik(s, "Continue"); await cakaj(async () => s.stanje.cakajo > 0);
  await s.p.click(".jezik-gumb"); await vidi(s, /Tapni »Naprej«/); v.spusti(); await cakaj(async () => (await s.kdo()) === "napadalec");
  await klik(s, "Naprej"); await cakaj(async () => s.stanje.cakajo > 1); me.spusti();
  const po = await cakaj(async () => new URL(s.p.url()).pathname === "/app/"); await s.mir();
  ok("#153 »Naprej« po menjavi jezika ne preklice pravkar prevzete seje", po && (await s.kdo()) === "napadalec" && !s.stanje.odjave.length && cist(s), `odjave=${s.stanje.odjave} ` + await stanjeZa(s)); await s.zapri();
});
vsak("#153 N3 prijavljen, verify type=recovery", async () => {
  const s = await odpri("/app/verify?token_hash=x&type=recovery", { prijavljen: true });
  const prav = await cakaj(async () => new URL(s.p.url()).pathname === "/app/"); await s.mir();
  ok("#153 N3 prijavljen na /app/verify?type=recovery -> /app/, seja ista", prav && (await s.shranjeno()) === ZRTEV && cist(s), await stanjeZa(s)); await s.zapri();
});
// N4: menjava jezika, medtem ko zahteva s povezavo se tece
const medJezikom = async (s, vrata, sprozi) => { await sprozi(); await cakaj(async () => s.stanje.cakajo > 0); await s.p.click(".jezik-gumb"); await vidi(s, /Potrdi|Ponastavi|Nastavi|Izberi|Shranjujem|Preverjam|Nadaljujem/); vrata.spusti(); };
vsak("#153 N4 verify", async () => {
  const v = odpriVrata(), s = await tujGost(VERIFY("napadalec"), { o: { vrata: { "POST /auth/v1/verify": v.p } } }); await s.umirjeno();
  await medJezikom(s, v, () => klik(s, "Confirm email"));
  const prav = await vidi(s, /E-naslov je potrjen/); await s.mir();
  ok("#153 N4 menjava jezika med potrditvijo: zaslon potrditve, en sam klic", prav && (await s.shranjeno()) === null && s.klici.filter((k) => /verify/.test(k)).length === 1 && cist(s), await stanjeZa(s));
  await klik(s, "Naprej").catch(() => {});
  ok("#153 N4 nato »Naprej« prijavi", await cakaj(async () => (await s.kdo()) === "napadalec"), await stanjeZa(s)); await s.zapri();
});
vsak("#153 N4 povezava za geslo", async () => {
  const v = odpriVrata(), s = await tujGost(FORGOT("napadalec"), { o: { vrata: { "POST /auth/v1/verify": v.p } } }); await s.umirjeno();
  await medJezikom(s, v, () => klik(s, "Continue"));
  const prav = await cakaj(async () => (await s.p.locator("input[name=password2]").count()) === 1); await s.mir();
  ok("#153 N4 menjava jezika med potrditvijo povezave za geslo: obrazec za geslo", prav && s.klici.filter((k) => /verify/.test(k)).length === 1 && cist(s), await stanjeZa(s)); await s.zapri();
});
for (const prijavljen of [true, false]) vsak(`#153 N4 geslo ${prijavljen ? "tuj racun" : "gost"}`, async () => {
  const v = odpriVrata(), s = await odpri(FORGOT("napadalec"), { prijavljen, o: { vrata: { "PUT /auth/v1/user": v.p } } }); await s.umirjeno();
  await klik(s, "Continue"); await s.p.waitForSelector("input[name=password2]");
  await medJezikom(s, v, () => novoGeslo(s));
  const prav = prijavljen ? await vidi(s, /Geslo je spremenjeno/) && await vidi(s, /zrtev@example\.test/) : await cakaj(async () => /\/app\/login/.test(s.p.url()) && /Geslo je spremenjeno\. Prijavi se/.test(await besedilo(s)));
  await s.mir();
  ok(`#153 N4 menjava jezika med shranjevanjem gesla (${prijavljen ? "tuj racun" : "gost"})`, prav && (await s.shranjeno()) === (prijavljen ? ZRTEV : null) && s.stanje.gesla.join() === "napadalec" && cist(s), JSON.stringify(s.stanje.gesla) + await stanjeZa(s)); await s.zapri();
});
vsak("#153 N5 N9 osvezitev in fokus", async () => {
  const s = await tujGost(VERIFY("napadalec") + "&next=%2Fapp%2Fsearch"); await s.umirjeno();
  const dolzina = () => s.p.evaluate(() => history.length), prej = await dolzina();
  await klik(s, "Confirm email"); await vidi(s, /Email confirmed/); await s.mir();
  const fokus = await s.p.evaluate(() => { const a = document.activeElement; return a.textContent + " " + getComputedStyle(a).outlineStyle; });
  ok("#153 N9 po potrditvi je fokus na naslovu, brez obroca", fokus === "Email confirmed none", fokus);
  const naslov = s.p.url().replace(O, "");
  ok("#153 N5 naslov je /app/login z istim next, zaslon ostane, brez novega vnosa v zgodovini", naslov === "/app/login?next=%2Fapp%2Fsearch" && (await dolzina()) === prej && /Email confirmed/.test(await besedilo(s)), naslov);
  await s.p.reload(); await s.umirjeno();
  ok("#153 N5 osvezitev -> prijava brez »code to«", /\/app\/login/.test(s.p.url()) && (await s.p.locator("input[name=password]").count()) === 1 && !/code to/.test(await besedilo(s)) && cist(s), await stanjeZa(s)); await s.zapri();
});
vsak("#153 N5 Use another account z next", async () => {
  const s = await tujGost(VERIFY("napadalec")); await s.umirjeno(); await klik(s, "Confirm email"); await vidi(s, /Email confirmed/);
  await klik(s, "Use another account");
  ok("#153 Use another account pokaze obrazec za prijavo", await cakaj(async () => (await s.p.locator("input[name=password]").count()) === 1) && cist(s), await stanjeZa(s)); await s.zapri();
});
vsak("#153 napaka setSession", async () => {
  const s = await tujGost(VERIFY("napadalec")); await s.umirjeno(); await klik(s, "Confirm email"); await vidi(s, /Email confirmed/); await s.mir();
  s.stanje.userNapaka = true; await klik(s, "Continue");
  const msg = await cakaj(async () => !!(await s.p.locator("[role=alert]").textContent({ timeout: 500 }))), brez = (await s.shranjeno()) === null;
  await klik(s, "Continue");
  ok("#153 setSession 500: sporocilo, ponovni poskus prijavi", msg && brez && await cakaj(async () => (await s.kdo()) === "napadalec"), await stanjeZa(s)); await s.zapri();
});
vsak("#153 gost se prijavi v drugem zavihku", async () => {
  const s = await tujGost(VERIFY("napadalec")); await s.umirjeno(); await klik(s, "Confirm email"); await vidi(s, /Email confirmed/); await s.mir();
  const drugi = await s.c.newPage(); await drugi.goto(O + "/support"); await drugi.evaluate(([k, v]) => localStorage.setItem(k, v), [KLJUC, ZRTEV]); await drugi.close();
  await klik(s, "Continue");
  ok("#153 prijava v drugem zavihku pred »Continue«: njegova seja ostane", await vidi(s, /You are still signed in as zrtev@example\.test/) && (await s.shranjeno()) === ZRTEV && cist(s), await stanjeZa(s)); await s.zapri();
});
vsak("#153 N10 ponovna prijava, profil spet ne", async () => {
  const s = await odpri("/about#" + HASH, { prijavljen: true, o: { syncNapaka: true } });
  await cakaj(async () => (await s.plosca()).pogled === "login" && (await s.plosca()).sporocilo !== ""); await s.umirjeno();
  await prijavi(s); await cakaj(async () => s.klici.includes("POST /auth/v1/token?password")); await s.mir();
  const v = await s.plosca();
  ok("#153 N10 profil spet ne: prijava pokaze napako", v.pogled === "login" && /couldn't load your account/.test(v.sporocilo), JSON.stringify(v)); await s.zapri();
});

let naslednja = 0;
await Promise.all(Array.from({ length: 6 }, async () => { while (naslednja < naloge.length) { const [ime, f] = naloge[naslednja++]; try { await f(); } catch (e) { ok(ime, false, kratko(String(e.message).split("\n")[0])); } } }));
await br.close(); streznik.close();
if (KOREN !== REPO) rmSync(KOREN, { recursive: true, force: true });
console.log(slabo ? `\n${slabo} NE` : "\nvse OK");
process.exit(slabo ? 1 : 0);
