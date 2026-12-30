// Regresijski test prijave (outly_webpage#114): povezava NE sme ustvariti, zamenjati ali izbrisati seje; poti prijave delajo naprej.
// Raba (iz korena repozitorija): node webapp/orodja/prijava/test.mjs [--ref <commit>] [--posnetki <mapa>] [--sirina 360]
//   --ref = isti test na stari kodi (git archive v zacasno mapo): tam mora pasti, kjer je luknja. Izhod 1 = nekaj ne dela.
// Lokalni streznik posnema Cloudflare Pages (cisti URL-ji, /app/*, glave iz _headers). Supabase, backend in Google so nadomesceni,
// vse ostalo navzven je prekinjeno: nic ne gre v produkcijo.
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { execSync } from "node:child_process";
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
  let p = normalize(decodeURIComponent(new URL(q.url, "http://x").pathname)); const h = glave(p);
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

function stub(klici) {
  return async (r) => {
    const q = r.request(), u = new URL(q.url()), m = q.method();
    const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*", "access-control-expose-headers": "x-supabase-api-version", "x-supabase-api-version": "2024-01-01" };
    const json = (body, status = 200) => r.fulfill({ status, headers: cors, contentType: "application/json", body: JSON.stringify(body) });
    if (m === "OPTIONS") return r.fulfill({ status: 204, headers: cors });
    let telo = null; try { telo = q.postDataJSON(); } catch { /* brez */ }
    if (u.origin === "https://accounts.google.com") return r.fulfill({ status: 302, headers: { location: `${u.searchParams.get("redirect_uri")}#id_token=${jwt("google")}&state=${u.searchParams.get("state")}` } });
    if (u.origin === SB) {
      klici.push(`${m} ${u.pathname}${u.searchParams.get("grant_type") ? "?" + u.searchParams.get("grant_type") : ""}`);
      if (u.pathname === "/auth/v1/authorize") return r.fulfill({ status: 302, headers: { location: u.searchParams.get("redirect_to") + "?code=koda-apple" } });
      if (u.pathname === "/auth/v1/user") {
        const zeton = (q.headers().authorization || "").split(" ")[1] || "..";
        let kdo = ""; try { kdo = JSON.parse(Buffer.from(zeton.split(".")[1], "base64url")).sub; } catch { /* brez */ }
        if (kdo === "preklican") return json({ code: "session_not_found", message: "Session from session_id claim in JWT does not exist" }, 403);
        return json(uporabnik(kdo));
      }
      if (u.pathname === "/auth/v1/token") return json(seja({ id_token: "google", pkce: "apple" }[u.searchParams.get("grant_type")] || "zrtev"));
      if (u.pathname === "/auth/v1/signup") return json(uporabnik("nov"));
      if (u.pathname === "/auth/v1/verify") return json(seja("zrtev"));
      if (u.pathname === "/auth/v1/logout") return r.fulfill({ status: 204, headers: cors });
      if (u.pathname.startsWith("/auth/v1/")) return json({});
      if (u.pathname === "/rest/v1/rpc/sync_my_account") return json({ username: "tester", email: "zrtev@example.test", ref_code: "ABCDEF", points: 0, pending: 0 });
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
  };
}

const br = await chromium.launch();
async function odpri(pot, { prijavljen = false, sirina = Number(arg("--sirina") || 393), shramba = {} } = {}) {
  const c = await br.newContext({ viewport: { width: sirina, height: 760 }, serviceWorkers: "block" }), p = await c.newPage(), napake = [], klici = [];
  const zacetek = { ...(prijavljen ? { [KLJUC]: ZRTEV } : {}), ...shramba };
  await c.addInitScript((z) => { if (sessionStorage.getItem("__nastavljeno")) return; sessionStorage.setItem("__nastavljeno", "1"); for (const [k, v] of Object.entries(z)) localStorage.setItem(k, v); }, zacetek);
  p.on("pageerror", (e) => napake.push(e.message));
  p.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource|WebSocket/.test(m.text())) napake.push(m.text().slice(0, 200)); if (m.text().includes("eyJ")) napake.push("ZETON V KONZOLI"); });
  await p.routeWebSocket(/supabase\.co/, () => {});
  await p.route((u) => !u.href.startsWith(O), stub(klici));
  await p.goto(O + pot, { waitUntil: "load" }).catch(() => {});
  await p.waitForTimeout(900);
  const shranjeno = () => p.evaluate((k) => localStorage.getItem(k), KLJUC);
  const kdo = async () => { const s = await shranjeno(); return s ? JSON.parse(s).user.id : null; };
  const plosca = () => p.evaluate(() => { const d = document.getElementById("authDrawer"), v = d && !d.hidden && d.querySelector(".drawer__view.is-active"), m = v && v.querySelector("[data-msg]"); return { pogled: v ? v.dataset.view : null, sporocilo: m ? m.textContent : "", sirse: document.documentElement.scrollWidth > innerWidth }; });
  const posnetek = async (ime) => { if (arg("--posnetki")) await p.screenshot({ path: join(arg("--posnetki"), ime + ".png") }); };
  return { p, napake, klici, shranjeno, kdo, plosca, posnetek, zapri: () => c.close() };
}
const cakaj = async (f, ms = 8000) => { const do_ = Date.now() + ms; for (;;) { if (await f().catch(() => false)) return true; if (Date.now() > do_) return false; await new Promise((r) => setTimeout(r, 100)); } };
const vsak = async (ime, f) => { try { await f(); } catch (e) { ok(ime, false, String(e.message).split("\n")[0]); } };

/* ---------- 1, 2, 3: povezava ne ustvari, zamenja ali izbrise seje; zeton gre iz naslova ---------- */
const UUID = "11111111-2222-3333-4444-555555555555";
const NAPADI = [
  "/#" + HASH, "/?" + HASH, "/en#" + HASH, "/about#" + HASH, "/about?" + HASH, "/Creator#" + HASH, `/confirm?token=${UUID}#` + HASH,
  "/app/#" + HASH, "/app/event/1#" + HASH, "/app?" + HASH, "/app/login#" + HASH,
  "/about#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid", "/about?error=access_denied&error_code=otp_expired",
  "/about#type=recovery", "/about#access_token=", "/about#" + HASH + "&type=recovery", "/about#" + HASH + "&type=signup", "/about#" + PREKLICAN, "/about?ref=ABCD12#" + HASH,
];
const kratko = (s) => s.replace(/eyJ[\w.-]+/g, "<zeton>");
for (const pot of NAPADI) for (const prijavljen of [false, true]) await vsak(kratko(pot), async () => {
  const s = await odpri(pot, { prijavljen });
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
for (const [ime, pot, prijavljen, pogled, besedilo] of STARE) for (const sirina of [393, 360, 1280]) await vsak(ime, async () => {
  const s = await odpri(pot, { prijavljen, sirina });
  await cakaj(async () => (await s.plosca()).sporocilo !== "");
  await s.p.waitForTimeout(400);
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

await vsak("about: prijava z geslom", async () => { const s = await plosca(false); await prijavi(s); await konec("about: prijava z geslom", s, async () => (await s.kdo()) === "zrtev" && (await s.plosca()).pogled === "profile"); });
await vsak("about: registracija", async () => {
  const s = await plosca(false); await s.p.click(PL + "[data-go=register]");
  await s.p.fill(PL + "input[name=email]", "nov@example.test"); await s.p.fill(PL + "input[name=password]", "geslo1234"); await s.p.check(PL + "input[name=terms]"); await s.p.click(PL + "button[type=submit]");
  await konec("about: registracija pokaze Check your inbox", s, async () => (await s.plosca()).pogled === "checkmail" && s.klici.includes("POST /auth/v1/signup"));
});
await vsak("about: pozabljeno geslo", async () => {
  const s = await plosca(false); await s.p.click(PL + "[data-go=forgot]"); await s.p.fill(PL + "input[name=email]", "zrtev@example.test"); await s.p.click(PL + "button[type=submit]");
  await konec("about: pozabljeno geslo poslje mail", s, async () => s.klici.includes("POST /auth/v1/recover"));
});
await vsak("about: menjava gesla", async () => {
  const s = await plosca(true); await s.p.click(PL + "[data-go=password]"); await s.p.fill(PL + "input[name=password]", "novogeslo1"); await s.p.fill(PL + "input[name=password2]", "novogeslo1"); await s.p.click(PL + "button[type=submit]");
  await konec("about: menjava gesla prijavljenega", s, async () => s.klici.includes("PUT /auth/v1/user") && /Password updated/.test((await s.plosca()).sporocilo));
});
await vsak("about: odjava", async () => { const s = await plosca(true); await s.p.click(PL + "[data-action=logout]"); await konec("about: odjava", s, async () => (await s.shranjeno()) === null); });
await vsak("about: izbris", async () => {
  const s = await plosca(true); await s.p.click(PL + "[data-go=delete]"); await s.p.fill(PL + "input[name=password]", "geslo1234"); await s.p.click(PL + "button[type=submit]");
  await konec("about: izbris racuna", s, async () => s.klici.includes("DELETE backend /me") && (await s.shranjeno()) === null);
});
for (const ponudnik of ["google", "apple"]) await vsak("about: " + ponudnik, async () => {
  const s = await plosca(false); await s.p.click(PL + `[data-oauth=${ponudnik}]`);
  await konec(`about: ${ponudnik} prek /app/auth-callback nazaj na /about`, s, async () => (await s.kdo()) === ponudnik && new URL(s.p.url()).pathname === "/about");
});
await vsak("skupna seja", async () => {
  const s = await plosca(false); await prijavi(s); await cakaj(async () => (await s.kdo()) === "zrtev");
  await s.p.goto(O + "/app/profile"); await s.p.waitForTimeout(900);
  await konec("skupna seja: prijava na /about velja v /app", s, async () => (await s.kdo()) === "zrtev" && new URL(s.p.url()).pathname === "/app/profile" && s.klici.includes("GET backend /me"));
});
await vsak("app: prijava", async () => {
  const s = await odpri("/app/login"); await s.p.fill("input[name=email]", "zrtev@example.test"); await s.p.fill("input[name=password]", "geslo1234"); await s.p.click("button.gumb-glavni");
  await konec("app: prijava z geslom", s, async () => (await s.kdo()) === "zrtev" && !/login/.test(s.p.url()));
});
await vsak("app: verify", async () => {
  const s = await odpri("/app/verify?token_hash=abc&type=signup"); await s.p.click("button.gumb-glavni");
  await konec("app: /app/verify?token_hash (Confirm email)", s, async () => (await s.kdo()) === "zrtev" && s.klici.includes("POST /auth/v1/verify"));
});
await vsak("app: forgot povezava", async () => {
  const s = await odpri("/app/forgot?token_hash=abc&type=recovery"); await s.p.click("button.gumb-glavni");
  await s.p.fill("input[name=password]", "novogeslo1"); await s.p.fill("input[name=password2]", "novogeslo1"); await s.p.click("button.gumb-glavni");
  await konec("app: /app/forgot?token_hash nastavi novo geslo", s, async () => s.klici.includes("PUT /auth/v1/user") && new URL(s.p.url()).pathname === "/app/login");
});
await vsak("app: koda", async () => {
  const s = await odpri("/app/verify", { shramba: { "outly_auth_email": '"zrtev@example.test"' } });
  const mail = await s.p.textContent(".avt-mail");
  if (!mail.includes("@")) { await s.zapri(); const k = await odpri("/app/register"); await k.p.fill("input[name=username]", "tester"); await k.p.fill("input[name=email]", "nov@example.test"); await k.p.fill("input[name=password]", "geslo1234"); await k.p.fill("input[name=password2]", "geslo1234"); await k.p.check("#soglasje-registracija"); await k.p.click("button.gumb-glavni"); await k.p.waitForURL("**/app/verify"); await k.p.fill("input[name=code]", "123456"); await k.p.click("button.gumb-glavni"); return konec("app: registracija in koda iz maila", k, async () => (await k.kdo()) === "zrtev" && k.klici.includes("POST /auth/v1/verify")); }
  await s.p.fill("input[name=code]", "123456"); await s.p.click("button.gumb-glavni");
  await konec("app: koda iz maila", s, async () => (await s.kdo()) === "zrtev" && s.klici.includes("POST /auth/v1/verify"));
});
await vsak("app: koda za geslo", async () => {
  const s = await odpri("/app/forgot"); await s.p.fill("input[name=email]", "zrtev@example.test"); await s.p.click("button.gumb-glavni");
  await s.p.fill("input[name=code]", "123456"); await s.p.fill("input[name=password]", "novogeslo1"); await s.p.fill("input[name=password2]", "novogeslo1"); await s.p.click("button.gumb-glavni");
  await konec("app: pozabljeno geslo s kodo", s, async () => s.klici.includes("POST /auth/v1/verify") && s.klici.includes("PUT /auth/v1/user"));
});

await br.close(); streznik.close();
if (KOREN !== REPO) rmSync(KOREN, { recursive: true, force: true });
console.log(slabo ? `\n${slabo} NE` : "\nvse OK");
process.exit(slabo ? 1 : 0);
