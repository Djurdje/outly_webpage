/* Prijava, registracija, potrditev e-naslova s kodo, pozabljeno geslo (Auth/*.swift).
   Isti tok kot iOS: koda iz maila (6-10 stevk), ne povezava - zato spletna aplikacija ne rabi
   dodatnih preusmeritvenih URL-jev v Supabase. Povezava v mailu lahko vodi na /app/verify oz. /app/forgot
   s ?token_hash=...&type=... (predloga v Supabase): potrdi se sele ob kliku na gumb, ne ob odprtju strani.
   Registracija: kljukica 18+ in pogoji (kot outly.si). Google/Apple: povratek in izmenjava kode v oauth.js; na prijavi stavek o pogojih stoji
   PRED gumboma (pogodba backend ARCHITECTURE »Prijava z Googlom in Applom«, tocka 5), na registraciji ju zavaruje ista kljukica. */
import { html, useEffect, useRef, useState } from "../lib.js";
import { t } from "../i18n.js";
import { supabase, odjemalecPovezave } from "../supabase.js";
import { KLJUC_SEJE } from "../api.js";
import { sporocilo } from "../napake.js";
import { seja, useSeja, naloziMe, odjava, KLJUC_CAKAJOCI_MAIL as KLJUC_MAIL, pozabiCakajociMail } from "../seja.js";
import { navigiraj, usePot, zetonPovezave, TIPI_POTRDITVE } from "../usmerjanje.js";
import { lokalno } from "../store.js";
import { GlavaNazaj, Ikona } from "../ui.js";
import { JezikGumb } from "./jezik.js";
import { TERMS_VERSION, EMAIL_RE, PogojiPrijaveOAuth } from "../pogoji.js";   // verzija pogojev kot auth.js na outly.si (terms.html)
import { vklopljeniPonudniki, zacniOAuth, dokoncajOAuth, pocistiOAuthStanje } from "../oauth.js";
import { sporociloOAuthPovratka } from "../napake.js";

const USER_RE = /^[A-Za-z0-9_]{3,20}$/;   // enako kot backend PATCH /me

/** Sporocilo, ce uporabnisko ime ni veljavno (3-20 znakov, crke/stevilke/podcrtaj), sicer "". Skupno z onboardingom racuna iz Googla/Appla. */
export function napakaUporabniskegaImena(ime) {
  if (ime.length < 3) return t("Username must be at least 3 characters.");
  if (ime.length > 20) return t("Username can have at most 20 characters.");
  if (!USER_RE.test(ime)) return t("Username can contain only letters, numbers and underscore.");
  return "";
}

/* Geslo iz registracije (ali prijave z nepotrjenim naslovom) ostane SAMO v pomnilniku zavihka, nikoli v localStorage
   (XSS), dokler naslov ni potrjen - kot iOS CakajocaPotrditev. Zakaj: Gmail (Googlovi strezniki) sam odpre povezavo
   v potrditvenem mailu in s tem porabi enkratno potrditev; racun je potrjen, koda pa vrne otp_expired in nov mail se
   za potrjen racun ne poslje (Supabase dnevnik 23. 10. 2026). Tiha prijava s tem geslom uporabnika spusti naprej. */
let cakajoce = null;   // { email, geslo }
const pozabiGeslo = () => { cakajoce = null; };
const gesloZa = email => (cakajoce && cakajoce.email === email ? cakajoce.geslo : null);
let tihaPrijavaTece = null;   // obljuba: vzporedni klici (vrnitev v zavihek + gumb) pocakajo isto prijavo
// GoTrue je pravkar rekel email_not_confirmed: vrnitev v zavihek 10 s ne sprasuje znova (Supabase omejuje prijave na IP).
// Koda in "Resend" vedno vprasata: otp_expired je lahko ravno znak, da je Gmail medtem porabil povezavo.
let zadnjiNepotrjen = { email: "", cas: 0 };
let vstopTece = false;   // tiha prijava in koda lahko uspeta hkrati: en vstop

/* ---- Povezava iz maila (outly_webpage#153): potrdi se v locenem odjemalcu, seja drugega racuna v brskalniku ostane ---- */
/* Kdo je prijavljen v tem brskalniku: merodajna je shranjena seja, ne `me` (se ni nalozen) in ne getSession (ob izpadu omrezja
   vrne prazno, seja pa je se tu). getSession pred tem (najvec 5 s) pobrise sejo, ki jo je streznik dokoncno zavrnil. */
async function prijavljeni(pocakaj = true) {
  if (pocakaj) try { await Promise.race([supabase.auth.getSession(), new Promise(ok => setTimeout(ok, 5000))]); } catch { /* brez */ }
  try {
    const s = JSON.parse(localStorage.getItem(KLJUC_SEJE) || "null");
    return s ? { id: "", email: "", ...s.user } : null;
  } catch { return null; }
}
/** verifyOtp v locenem odjemalcu; knjiznica, ki se ne nalozi, vrne napako omrezja kot supabase-js. */
async function potrdiLoceno(povezava) {
  try {
    const c = await odjemalecPovezave();
    const { data, error } = await c.auth.verifyOtp(povezava);
    return { c, data, error };
  } catch { return { error: { name: "AuthRetryableFetchError", status: 0, message: "Failed to fetch" } }; }
}
/* Klic z enkratno kodo ali geslom iz povezave tece na nivoju modula (kot dokoncajOAuth): ce se zaslon med cakanjem znova zgradi
   (menjava jezika), se novi prikljuci na isto obljubo in porabljena povezava se ne izgubi. */
const vTeku = new Map();
function enkrat(kljuc, klic) {
  if (!vTeku.has(kljuc)) vTeku.set(kljuc, klic());
  return vTeku.get(kljuc);
}
/* false, ko je zaslon zapuscen: njegovo nadaljevanje po cakanju ne sme nicesar vec narediti (prevzame ga novi zaslon). */
function useZiv() {
  const ziv = useRef(true);
  useEffect(() => () => { ziv.current = false; }, []);
  return ziv;
}
/* Glavni gumb na zaslonu po potrditvi stoji tam, kjer je bil pravkar pritisnjen: prvo sekundo klika ne sprejme (dvojni dotik). */
function useZamik(zaslon) {
  const [pripravljen, setPripravljen] = useState("");
  useEffect(() => {
    if (!zaslon) return;
    const id = setTimeout(() => setPripravljen(zaslon), 1000);
    return () => clearTimeout(id);
  }, [zaslon]);
  return !!zaslon && pripravljen === zaslon;
}
/* Seje, ki je ne prevzamemo, na strezniku ne pustimo odprte (samo ta seja, ne druge naprave). Ne cakamo. */
const zavrzi = c => { c.auth.signOut({ scope: "local" }).catch(() => {}); };
/* Zeton je porabljen: ven iz naslovne vrstice (osvezitev ga ne sme poslati se enkrat). Usmerjevalnik ga se pozna (zaslon ostane). */
const pocistiZeton = pot => {
  const n = pot.iskanje.get("next");
  history.replaceState(history.state, "", location.pathname.replace(/^\/{2,}/, "/") + (n ? `?next=${encodeURIComponent(n)}` : ""));
};
/* Stanje po potrditvi prezivi ponovni izris (menjava jezika): { zeton, ... }. */
let potrditevPovezave = null, gesloPovezave = null;
const SeVednoPrijavljen = ({ email }) => email ? html`<p class="avt-podnaslov avt-mail">${t("You are still signed in as {email}.", { email })}</p>` : null;

/* Kam po prijavi: ?next=/app/... (samo poti znotraj aplikacije). */
export function naslednja(pot) {
  const n = pot.iskanje.get("next") || "";
  return n.startsWith("/app") && !n.startsWith("//") ? n : "/app";
}
const zNaslednjo = (pot, osnova) => {
  const n = pot.iskanje.get("next");
  return n ? `${osnova}?next=${encodeURIComponent(n)}` : osnova;
};

function refKoda() {
  try { const r = (localStorage.getItem("outly_ref") || "").toUpperCase(); return /^[A-Z0-9]{4,12}$/.test(r) ? r : null; }
  catch { return null; }
}

function Okvir({ naslov, podnaslov, fokus = "", children }) {
  const h = useRef(null);
  useEffect(() => { if (fokus) h.current.focus({ preventScroll: true }); }, [fokus]);   // nov zaslon po potrditvi
  return html`<div class="zaslon avtentikacija">
    <div class="avt-vrh"><${GlavaNazaj} /><${JezikGumb} /></div>
    <img class="avt-logo" src="/assets/transperent-logo.png" alt="Outly" width="220" height="220" />
    <h1 class="avt-naslov" ref=${h} tabindex=${fokus ? -1 : null}>${naslov}</h1>
    ${podnaslov ? html`<p class="avt-podnaslov">${podnaslov}</p>` : null}
    ${children}
  </div>`;
}

function Pogoji() {
  // Presledki izrecno (${" "}): htm odstrani prelom vrstice pred <a>, sicer bi pisalo »ourTerms« in »andPrivacy«.
  return html`<p class="avt-pravno">${t("By clicking continue, you agree to our")}${" "}<a href="/terms" target="_blank" rel="noopener">${t("Terms of Service")}</a>${" "}${t("and")}${" "}<a href="/privacy-app" target="_blank" rel="noopener">${t("Privacy Policy")}</a></p>`;
}

function Polje({ tip = "text", ime, oznaka, vrednost, ob, samodejno, vec = {} }) {
  const [vidno, setVidno] = useState(false);
  const geslo = tip === "password";
  return html`<label class="polje">
    <span class="skrito">${oznaka}</span>
    <input type=${geslo && vidno ? "text" : tip} name=${ime} value=${vrednost} placeholder=${oznaka}
      onInput=${e => ob(e.target.value)} autocomplete=${samodejno} ...${vec} />
    ${geslo ? html`<button type="button" class="polje-oko" onClick=${() => setVidno(!vidno)} aria-label=${vidno ? t("Hide password") : t("Show password")}>
      <${Ikona} ime=${vidno ? "eye-off" : "eye"} velikost=${18} /></button>` : null}
  </label>`;
}

function Sporocilo({ besedilo, vrsta = "napaka" }) {
  if (!besedilo) return null;
  return html`<p class=${vrsta === "napaka" ? "napaka-besedilo" : "uspeh-besedilo"} role=${vrsta === "napaka" ? "alert" : "status"}>${besedilo}</p>`;
}

/* Gumba »Continue with Google« / »Sign in with Apple« (oauth.js). Brez vklopljenih ponudnikov se ne izrise nic. `preveri` (neobvezno)
   vrne sporocilo napake, ce prijava se ni dovoljena (registracija: kljukica 18+ in pogoji) - klik takrat napako pokaze in ne gre naprej. */
function OAuthGumbi({ naprej, preveri, naNapako, pogoji = false }) {
  const ponudniki = vklopljeniPonudniki();
  const [tece, setTece] = useState("");
  // »Back« z Googla/Appla (nov zagon strani ali bfcache): ostanek nonce/state/preverjevalnika se pobrise, gumba spet delujeta.
  useEffect(() => {
    pocistiOAuthStanje();
    const ob = e => { if (e.persisted) { pocistiOAuthStanje(); setTece(""); } };
    window.addEventListener("pageshow", ob);
    return () => window.removeEventListener("pageshow", ob);
  }, []);
  if (!ponudniki.length) return null;
  async function klik(p) {
    const n = preveri ? preveri() : "";
    if (n) { naNapako(n); return; }
    naNapako(""); setTece(p);
    try { await zacniOAuth(p, naprej); }   // uspeh = navigacija stran; ta zaslon ostane do takrat
    catch (e) { setTece(""); naNapako(sporocilo(e)); }
  }
  return html`<div class="oauth">
    <p class="oauth-ali" aria-hidden="true"><span>${t("or")}</span></p>
    ${pogoji ? html`<${PogojiPrijaveOAuth} />` : null}
    ${ponudniki.includes("google") ? html`<button type="button" class="gumb-oauth google" onClick=${() => klik("google")} disabled=${!!tece} aria-busy=${tece === "google"}>
      <img src="/assets/google-g.svg" alt="" width="20" height="20" /><span>${t("Continue with Google")}</span></button>` : null}
    ${ponudniki.includes("apple") ? html`<button type="button" class="gumb-oauth apple" onClick=${() => klik("apple")} disabled=${!!tece} aria-busy=${tece === "apple"}>
      <img src="/assets/apple-logo.svg" alt="" width="20" height="20" /><span>${t("Sign in with Apple")}</span></button>` : null}
  </div>`;
}

/* ---------------- Povratek s Googla/Appla (/app/auth-callback) ---------------- */
export function OAuthPovratek() {
  const [napaka, setNapaka] = useState(null);
  useEffect(() => {
    let zivo = true;
    dokoncajOAuth().then(async r => {
      // Brez veljavnega povratka (osvezitev, rocen vnos poti): ze prijavljen uporabnik gre naprej, sicer napaka.
      if (r.naprej && (!r.prazno || seja.get().prijavljen)) {
        if (!r.prazno) {
          seja.set({ obvestilo: "" });
          pozabiCakajociMail();
          await naloziMe();   // enak tok kot po kodi iz maila: guard v main.js nato po potrebi pelje na onboarding
        }
        if (r.naprej.startsWith("/app")) navigiraj(r.naprej, { zamenjaj: true });
        else location.replace(r.naprej);   // prijava z landinga: nazaj na /about (tam loadProfile zapise tocko povabitelju)
      } else if (zivo) setNapaka({ ...(r.napaka || { koda: "" }), nazaj: r.nazaj });
    });
    return () => { zivo = false; };
  }, []);
  if (!napaka) return html`<${Okvir} naslov=${t("Sign in")}>
    <p class="avt-podnaslov" role="status">${t("Signing you in...")}</p>
  <//>`;
  return html`<${Okvir} naslov=${t("Sign in")}>
    <p class="napaka-besedilo" role="alert">${napaka.e ? sporocilo(napaka.e) : sporociloOAuthPovratka(napaka.koda)}</p>
    <a class="gumb-bel" href=${napaka.nazaj || "/app/login"}>${napaka.nazaj ? t("Back") : t("Back to sign in")}</a>
  <//>`;
}

/* ---------------- Prijava ---------------- */
export function Prijava() {
  const pot = usePot();
  const obvestilo = useSeja(s => s.obvestilo);
  const [email, setEmail] = useState(lokalno.get(KLJUC_MAIL, "") || "");
  const [geslo, setGeslo] = useState("");
  const [napaka, setNapaka] = useState("");
  const [tece, setTece] = useState(false);

  async function poslji(ev) {
    ev.preventDefault();
    const m = email.trim().toLowerCase();
    if (!EMAIL_RE.test(m)) { setNapaka(t("Enter a valid email address.")); return; }
    if (!geslo) { setNapaka(t("Enter your password.")); return; }
    setTece(true); setNapaka("");
    const { error } = await supabase.auth.signInWithPassword({ email: m, password: geslo });
    setTece(false);
    if (error) {
      if (error.code === "email_not_confirmed") {
        cakajoce = { email: m, geslo };   // geslo je pravilno (GoTrue ga preveri pred potrditvijo naslova)
        lokalno.set(KLJUC_MAIL, m); navigiraj(zNaslednjo(pot, "/app/verify")); return;
      }
      setNapaka(sporocilo(error)); return;
    }
    pozabiGeslo();
    seja.set({ obvestilo: "" });
    pozabiCakajociMail();   // uspesna prijava: e-naslov iz toka ponastavitve/potrditve ni vec potreben
    await naloziMe();
    navigiraj(naslednja(pot), { zamenjaj: true });
  }

  return html`<${Okvir} naslov=${t("Sign in")} podnaslov=${t("Sign in with your email and password")}>
    <form class="obrazec" onSubmit=${poslji} novalidate>
      ${obvestilo ? html`<${Sporocilo} besedilo=${t(obvestilo)} vrsta="info" />` : null}
      <${Polje} tip="email" ime="email" oznaka="email@domain.com" vrednost=${email} ob=${setEmail} samodejno="email" vec=${{ inputmode: "email" }} />
      <${Polje} tip="password" ime="password" oznaka=${t("password")} vrednost=${geslo} ob=${setGeslo} samodejno="current-password" />
      <a class="povezava-desno" href=${"/app/forgot"}>${t("Forgot password?")}</a>
      <${Sporocilo} besedilo=${napaka} />
      <button class="gumb-glavni" type="submit" disabled=${tece}>${tece ? t("Continue...") : t("Continue")}</button>
      <${OAuthGumbi} naprej=${naslednja(pot)} naNapako=${setNapaka} pogoji=${true} />
      <a class="gumb-bel" href=${zNaslednjo(pot, "/app/register")}>${t("Create an account")}</a>
      <${Pogoji} />
    </form>
  <//>`;
}

/* ---------------- Registracija ---------------- */
export function Registracija() {
  const pot = usePot();
  const [p, setP] = useState({ username: "", email: "", geslo: "", geslo2: "", soglasje: false });
  const [napaka, setNapaka] = useState("");
  const [tece, setTece] = useState(false);
  const nastavi = k => v => setP(s => ({ ...s, [k]: v }));

  async function poslji(ev) {
    ev.preventDefault();
    const ime = p.username.trim(), m = p.email.trim().toLowerCase();
    if (ime.length < 3) return setNapaka(t("Username must be at least 3 characters."));
    if (ime.length > 20) return setNapaka(t("Username can have at most 20 characters."));
    if (!USER_RE.test(ime)) return setNapaka(t("Username can contain only letters, numbers and underscore."));
    if (!EMAIL_RE.test(m)) return setNapaka(t("Enter a valid email address."));
    if (p.geslo.length < 8) return setNapaka(t("Password must be at least 8 characters."));
    if (p.geslo !== p.geslo2) return setNapaka(t("Passwords do not match."));
    if (!p.soglasje) return setNapaka(t("Please confirm you are at least 18 and accept the Terms of Use."));
    setTece(true); setNapaka("");
    const { data, error } = await supabase.auth.signUp({
      email: m, password: p.geslo,
      options: {
        emailRedirectTo: location.origin + "/",
        // Dokaz privolitve (kot outly.si) + uporabnisko ime, ki ga backend vzame ob prvem GET /me.
        data: { username: ime, ref: refKoda(), terms_version: TERMS_VERSION, terms_accepted_at: new Date().toISOString() }
      }
    });
    setTece(false);
    if (error) return setNapaka(sporocilo(error));
    // Supabase pri obstojecem naslovu ne vrne napake, ampak uporabnika brez identitet.
    if (data && data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
      return setNapaka(t("That email is already registered. Sign in instead."));
    }
    if (data && data.session) { pozabiCakajociMail(); await naloziMe(); navigiraj(naslednja(pot), { zamenjaj: true }); return; }
    cakajoce = { email: m, geslo: p.geslo };
    lokalno.set(KLJUC_MAIL, m);
    navigiraj(zNaslednjo(pot, "/app/verify"), { zamenjaj: true });
  }

  // Google/Apple ustvarita racun brez tega obrazca: privolitev (18+, pogoji) je ista kljukica kot pri registraciji z e-naslovom.
  function preveriSoglasje() {
    if (p.soglasje) return "";
    const k = document.getElementById("soglasje-registracija");
    if (k) k.focus();
    return t("Please confirm you are at least 18 and accept the Terms of Use.");
  }

  return html`<${Okvir} naslov=${t("Create an account")}>
    <form class="obrazec" onSubmit=${poslji} novalidate>
      <${Polje} ime="username" oznaka=${t("username")} vrednost=${p.username} ob=${nastavi("username")} samodejno="username" vec=${{ autocapitalize: "off", spellcheck: "false", maxlength: 20 }} />
      <${Polje} tip="email" ime="email" oznaka="email@domain.com" vrednost=${p.email} ob=${nastavi("email")} samodejno="email" vec=${{ inputmode: "email" }} />
      <${Polje} tip="password" ime="password" oznaka=${t("password")} vrednost=${p.geslo} ob=${nastavi("geslo")} samodejno="new-password" />
      <${Polje} tip="password" ime="password2" oznaka=${t("confirm password")} vrednost=${p.geslo2} ob=${nastavi("geslo2")} samodejno="new-password" />
      <label class="soglasje">
        <input type="checkbox" id="soglasje-registracija" checked=${p.soglasje} onChange=${e => nastavi("soglasje")(e.target.checked)} />
        <span>${t("I am at least 18 and accept the")} <a href="/terms" target="_blank" rel="noopener">${t("Terms of Use")}</a> ${t("and")} <a href="/privacy-app" target="_blank" rel="noopener">${t("Privacy Policy")}</a>.</span>
      </label>
      <${Sporocilo} besedilo=${napaka} />
      <button class="gumb-glavni" type="submit" disabled=${tece}>${tece ? t("Signing up...") : t("Sign up")}</button>
      <${OAuthGumbi} naprej=${naslednja(pot)} naNapako=${setNapaka} preveri=${preveriSoglasje} />
      <a class="gumb-bel" href=${zNaslednjo(pot, "/app/login")}>${t("Sign in")}</a>
    </form>
  <//>`;
}

/* ---------------- Potrditev e-naslova s kodo ---------------- */
export function Potrditev() {
  const pot = usePot();
  const email = lokalno.get(KLJUC_MAIL, "") || "";
  const povezava = zetonPovezave(pot, TIPI_POTRDITVE);
  const [koda, setKoda] = useState("");
  const [napaka, setNapaka] = useState("");
  const [info, setInfo] = useState("");
  const [namig, setNamig] = useState("");
  const [tece, setTece] = useState(false);
  const [odstevanje, setOdstevanje] = useState(0);
  useEffect(() => {
    if (odstevanje <= 0) return;
    const id = setTimeout(() => setOdstevanje(odstevanje - 1), 1000);
    return () => clearTimeout(id);
  }, [odstevanje]);
  // Ob vrnitvi v zavihek (npr. po kliku na povezavo v mailu) tiho preveri, ali je racun ze potrjen; najvec na 10 s.
  useEffect(() => {
    if (povezava) return;
    let zadnja = 0;
    const ob = () => {
      if (document.visibilityState !== "visible" || Date.now() - zadnja < 10000) return;
      zadnja = Date.now();
      tihaPrijava(true);
    };
    document.addEventListener("visibilitychange", ob);
    return () => document.removeEventListener("visibilitychange", ob);
  }, [email, !!povezava]);
  // Geslo ne sme ostati v pomnilniku, ko uporabnik zapusti potrditev (skupna naprava). Menjava jezika zaslon znova
  // montira (main.js key=jezik) na isti poti - takrat geslo ostane.
  useEffect(() => () => { if (!/^\/app\/verify\/?$/.test(location.pathname)) pozabiGeslo(); }, []);

  async function vstopi() {
    if (vstopTece) return;
    vstopTece = true;
    try {
      pozabiGeslo();
      pozabiCakajociMail();
      await naloziMe();
      navigiraj(naslednja(pot), { zamenjaj: true });
    } finally { vstopTece = false; }
  }
  /* Tiha prijava z geslom iz pomnilnika: uspe samo, ce je racun ze potrjen; nic ne pokaze. Vrne "prijavljen"
     (in preusmeri), "nepotrjen" (GoTrue: email_not_confirmed) ali "neznano" (brez gesla, napacno geslo,
     omejitev poskusov, omrezje) - takrat ne vemo, ali je racun ze potrjen. */
  function tihaPrijava(izVrnitve = false) {
    const geslo = gesloZa(email);
    if (!email || !geslo) return Promise.resolve("neznano");
    if (izVrnitve && zadnjiNepotrjen.email === email && Date.now() - zadnjiNepotrjen.cas < 10000) return Promise.resolve("nepotrjen");
    if (!tihaPrijavaTece) {
      tihaPrijavaTece = (async () => {
        const { error } = await supabase.auth.signInWithPassword({ email, password: geslo });
        if (error) {
          if (error.code !== "email_not_confirmed") return "neznano";
          zadnjiNepotrjen = { email, cas: Date.now() };
          return "nepotrjen";
        }
        await vstopi();
        return "prijavljen";
      })().catch(() => "neznano").finally(() => { tihaPrijavaTece = null; });
    }
    return tihaPrijavaTece;
  }

  async function poslji(ev) {
    ev.preventDefault();
    if (!email || koda.length < 6 || koda.length > 10) return setNapaka(t("Enter the code from the email."));
    setTece(true); setNapaka(""); setInfo(""); setNamig("");
    const { error } = await supabase.auth.verifyOtp({ email, token: koda, type: "signup" });
    if (error) {
      const porabljena = error.code === "otp_expired" || error.code === "otp_disabled";
      if (!porabljena) { setTece(false); return setNapaka(sporocilo(error)); }
      // Povezava v mailu (ali Googlov pregled povezave) je potrditev ze porabila -> ce je racun potrjen, nas tiha prijava spusti naprej.
      const izid = await tihaPrijava();
      if (izid === "prijavljen") return;
      setTece(false);
      // "nepotrjen": koda je res napacna. Sicer ne vemo, ali je racun ze potrjen -> napotek na prijavo.
      return setNapaka(izid === "nepotrjen" ? sporocilo(error)
        : t("This code is wrong or no longer works. If you already confirmed your email with the link, tap “Already confirmed? Sign in” below."));
    }
    setTece(false);
    await vstopi();
  }
  async function znova() {
    setNapaka(""); setInfo(""); setNamig("");
    setTece(true);
    // Za ze potrjen racun Supabase maila ne poslje (a vrne 200) -> najprej tiha prijava.
    const izid = await tihaPrijava();
    if (izid === "prijavljen") return;
    const { error } = await supabase.auth.resend({ type: "signup", email });
    setTece(false);
    if (error) return setNapaka(sporocilo(error));
    setInfo(t("We sent you a new code.")); setOdstevanje(60);
    if (izid !== "nepotrjen") setNamig(t("If your email is already confirmed, no new code is sent. Tap “Already confirmed? Sign in” below."));
  }
  const [izid, setIzid] = useState(() => (povezava && potrditevPovezave && potrditevPovezave.zeton === povezava.token_hash ? potrditevPovezave : null));
  const nastaviIzid = v => { potrditevPovezave = v; setIzid(v); };
  const ziv = useZiv();
  const zaslon = !izid ? "" : izid.drug !== undefined ? "drug" : "potrjeno";
  const pripravljen = useZamik(zaslon);
  useEffect(() => { if (povezava && !izid && vTeku.has(povezava.token_hash)) potrdiPovezavo(); }, []);
  async function potrdiPovezavo(ev) {
    ev && ev.preventDefault();
    setTece(true); setNapaka("");
    const kljuc = povezava.token_hash;
    const { c, data, error } = await enkrat(kljuc, () => potrdiLoceno(povezava));
    if (!ziv.current) return;
    if (error || !data || !data.session) {
      vTeku.delete(kljuc);
      setTece(false);
      return setNapaka(error && error.code === "otp_expired" ? t("This link is no longer valid. If you already confirmed your email, sign in.") : sporocilo(error || {}));
    }
    const r = { zeton: povezava.token_hash, c, seja: data.session, email: data.user.email || "", uid: data.user.id };
    // Porabljeno povezavo zamenja naslov prijave (isti next): osvezitev tega zaslona pelje na prijavo. Zaslon ostane.
    history.replaceState(history.state, "", zNaslednjo(pot, "/app/login"));
    const kdo = await prijavljeni();
    if (!ziv.current) return;
    // Sam brez dodatnega klika vstopi samo tisti, ki se je registriral v tem brskalniku.
    if (!kdo && (lokalno.get(KLJUC_MAIL, "") || "").toLowerCase() !== r.email.toLowerCase()) { setTece(false); vTeku.delete(kljuc); return nastaviIzid(r); }
    await prevzemi(r, false);
  }
  /* Prevzem seje iz povezave - samo, ce v brskalniku ni druge (preveri se tik pred tem: drug zavihek se je lahko medtem prijavil). */
  async function prevzemi(r, pocakaj = true) {
    setTece(true); setNapaka("");
    const kdo = await prijavljeni(pocakaj);
    if (kdo && kdo.id !== r.uid) { zavrzi(r.c); setTece(false); vTeku.delete(r.zeton); return nastaviIzid({ ...r, drug: kdo.email }); }
    if (kdo) { if (!r.prevzeta) zavrzi(r.c); }   // prevzeta: ta seja je ze v brskalniku (ponoven klik po menjavi jezika), ne preklici je
    else {
      r.prevzeta = true;
      const { error } = await supabase.auth.setSession({ access_token: r.seja.access_token, refresh_token: r.seja.refresh_token });
      if (error) { r.prevzeta = false; setTece(false); vTeku.delete(r.zeton); nastaviIzid(r); return setNapaka(sporocilo(error)); }
    }
    potrditevPovezave = null;
    vTeku.delete(r.zeton);
    await vstopi();
  }

  if (izid) return html`<${Okvir} naslov=${t("Email confirmed")} fokus=${zaslon}>
    <p class="avt-mail">${izid.email}</p>
    ${izid.drug !== undefined ? html`<div class="obrazec">
      <${SeVednoPrijavljen} email=${izid.drug} />
      <button class="gumb-glavni" type="button" onClick=${() => { potrditevPovezave = null; navigiraj("/app", { zamenjaj: true }); }} disabled=${!pripravljen}>${t("Open Outly")}</button>
    </div>` : html`<div class="obrazec">
      <${Sporocilo} besedilo=${napaka} />
      <p class="avt-podnaslov avt-posledica">${t("Tap Continue to sign in to this account.")}</p>
      <button class="gumb-glavni" type="button" onClick=${() => prevzemi(izid)} disabled=${tece || !pripravljen}>${tece ? t("Continue...") : t("Continue")}</button>
      ${tece ? null : html`<a class="povezava-gumb" href=${zNaslednjo(pot, "/app/login")} onClick=${e => {   // med prevzemom seje umik ne velja vec
        // Naslov je ze /app/login: navigacija nanj bi bila brez ucinka, zato z zamenjavo.
        e.preventDefault(); zavrzi(izid.c); potrditevPovezave = null; navigiraj(zNaslednjo(pot, "/app/login"), { zamenjaj: true }); }}>${t("Use another account")}</a>`}
    </div>`}
  <//>`;

  if (povezava) return html`<${Okvir} naslov=${t("Verify your email")} podnaslov=${t("Tap the button to confirm your email.")}>
    <form class="obrazec" onSubmit=${potrdiPovezavo} novalidate>
      <${Sporocilo} besedilo=${napaka} />
      <button class="gumb-glavni" type="submit" disabled=${tece}>${tece ? t("Verifying...") : t("Confirm email")}</button>
      <a class="povezava-gumb" href=${zNaslednjo(pot, "/app/login")}>${t("Already confirmed? Sign in")}</a>
    </form>
  <//>`;

  return html`<${Okvir} naslov=${t("Verify your email")} podnaslov=${t("We sent a verification code to:")}>
    <p class="avt-mail">${email || "—"}</p>
    <form class="obrazec" onSubmit=${poslji} novalidate>
      <${Polje} ime="code" oznaka=${t("code")} vrednost=${koda} ob=${v => setKoda(v.replace(/\D/g, "").slice(0, 10))}
        samodejno="one-time-code" vec=${{ inputmode: "numeric", maxlength: 10, class: "koda" }} />
      <${Sporocilo} besedilo=${napaka} />
      <${Sporocilo} besedilo=${info} vrsta="info" />
      <${Sporocilo} besedilo=${namig} vrsta="info" />
      <button class="gumb-glavni" type="submit" disabled=${tece || !email || koda.length < 6}>${tece ? t("Verifying...") : t("Verify")}</button>
      <button class="povezava-gumb" type="button" onClick=${znova} disabled=${tece || !email || odstevanje > 0}>
        ${odstevanje > 0 ? t("Resend code in {s} s", { s: odstevanje }) : t("Resend code")}</button>
      <a class="povezava-gumb" href=${zNaslednjo(pot, "/app/login")} onClick=${pozabiGeslo}>${t("Already confirmed? Sign in")}</a>
      <a class="povezava-gumb" href=${zNaslednjo(pot, "/app/register")} onClick=${pozabiGeslo}>${t("Change email")}</a>
    </form>
  <//>`;
}

/* ---------------- Pozabljeno geslo: mail -> koda -> novo geslo -> prijava ---------------- */
export function PozabljenoGeslo() {
  const pot = usePot();
  const povezava = zetonPovezave(pot, ["recovery"]);
  const prej = povezava && gesloPovezave && gesloPovezave.zeton === povezava.token_hash ? gesloPovezave : null;
  const [korak, setKorak] = useState(prej ? (prej.drug !== undefined ? "drug" : "koda") : povezava ? "povezava" : "mail");
  const [izPovezave, setIzPovezave] = useState(!!prej);   // seja iz povezave v mailu (v locenem odjemalcu): kode ne rabimo
  const [email, setEmail] = useState(prej ? prej.email : lokalno.get(KLJUC_MAIL, "") || "");
  const [koda, setKoda] = useState("");
  const [geslo, setGeslo] = useState("");
  const [geslo2, setGeslo2] = useState("");
  const [napaka, setNapaka] = useState("");
  const [tece, setTece] = useState(false);

  async function zahtevaj(ev) {
    ev && ev.preventDefault();
    const m = email.trim().toLowerCase();
    if (!EMAIL_RE.test(m)) return setNapaka(t("Enter a valid email address."));
    setTece(true); setNapaka("");
    const { error } = await supabase.auth.resetPasswordForEmail(m, { redirectTo: location.origin + "/" });
    setTece(false);
    if (error) return setNapaka(sporocilo(error));
    setEmail(m); setKorak("koda");
  }
  const ziv = useZiv();
  const zaslon = korak === "drug" ? "drug" : "";
  const pripravljen = useZamik(zaslon);
  useEffect(() => {
    if (!povezava) return;
    if (vTeku.has("geslo:" + povezava.token_hash)) shrani();
    else if (!prej && vTeku.has(povezava.token_hash)) potrdiPovezavo();
  }, []);
  /* Povezava v mailu (?token_hash=...&type=recovery): potrdi sele ob kliku (Googlov pregled povezave je ne porabi). */
  async function potrdiPovezavo(ev) {
    ev && ev.preventDefault();
    setTece(true); setNapaka("");
    const kljuc = povezava.token_hash;
    const { c, data, error } = await enkrat(kljuc, () => potrdiLoceno(povezava));
    if (!ziv.current) return;
    vTeku.delete(kljuc);
    setTece(false);
    if (error || !data || !data.session) {
      // Izpad omrezja ali streznika: povezava ni porabljena, gumb ostane.
      if (error && (error.name === "AuthRetryableFetchError" || error.status >= 500)) return setNapaka(sporocilo(error));
      setKorak("mail");
      return setNapaka(error && error.code === "otp_expired" ? t("This link is no longer valid. Request a new code below.") : sporocilo(error || {}));
    }
    gesloPovezave = { zeton: povezava.token_hash, c, email: (data.user && data.user.email) || "", uid: data.user && data.user.id };
    pocistiZeton(pot);
    if (gesloPovezave.email) setEmail(gesloPovezave.email);
    setIzPovezave(true); setKorak("koda");
  }
  async function ponastavi(ev) {
    ev.preventDefault();
    if (!izPovezave && koda.length < 6) return setNapaka(t("Enter the code from the email."));
    if (geslo.length < 8) return setNapaka(t("Password must be at least 8 characters."));
    if (geslo !== geslo2) return setNapaka(t("Passwords do not match."));
    if (izPovezave) return shrani();
    setTece(true); setNapaka("");
    const v = await supabase.auth.verifyOtp({ email, token: koda, type: "recovery" });
    if (v.error) { setTece(false); return setNapaka(sporocilo(v.error)); }
    const u = await supabase.auth.updateUser({ password: geslo });
    if (u.error) { setTece(false); return setNapaka(sporocilo(u.error)); }
    // Kot iOS: nova prijava povsod (stare seje na drugih napravah se odjavijo).
    try { await supabase.auth.signOut({ scope: "global" }); } catch { /* lokalno je vseeno odjavljen */ }
    setTece(false);
    koncaj();
  }
  /* Novo geslo iz povezave: vse v locenem odjemalcu, glavna seja se ne dotakne. */
  async function shrani() {
    setTece(true); setNapaka("");
    const kljuc = "geslo:" + povezava.token_hash, p = gesloPovezave, novo = geslo;
    const izid = await enkrat(kljuc, async () => {
      const u = await p.c.auth.updateUser({ password: novo });
      if (u.error) return { error: u.error };
      try { await p.c.auth.signOut({ scope: "global" }); } catch { /* lokalno je vseeno odjavljen */ }
      const kdo = await prijavljeni();
      // Seja drugega racuna ostane. Istemu uporabniku jo je streznik pravkar preklical: odjava se v tem brskalniku.
      if (kdo && kdo.id !== p.uid) return { drug: kdo.email };
      if (kdo) await odjava();
      return {};
    });
    if (!ziv.current) return;
    vTeku.delete(kljuc);
    setTece(false);
    if (izid.error) return setNapaka(sporocilo(izid.error));
    if (izid.drug !== undefined) { gesloPovezave = { ...p, drug: izid.drug }; return setKorak("drug"); }
    gesloPovezave = null;
    koncaj();
  }
  function koncaj() {
    lokalno.set(KLJUC_MAIL, email);
    seja.set({ obvestilo: "Password changed. Sign in with your new password." });
    navigiraj("/app/login", { zamenjaj: true });
  }

  if (korak === "drug") return html`<${Okvir} naslov=${t("Password changed")} fokus=${zaslon}>
    <p class="avt-mail">${email}</p>
    <div class="obrazec">
      <${SeVednoPrijavljen} email=${gesloPovezave && gesloPovezave.drug} />
      <button class="gumb-glavni" type="button" onClick=${() => { gesloPovezave = null; navigiraj("/app", { zamenjaj: true }); }} disabled=${!pripravljen}>${t("Open Outly")}</button>
    </div>
  <//>`;

  if (korak === "povezava") return html`<${Okvir} naslov=${t("Reset password")} podnaslov=${t("Tap the button to set a new password.")}>
    <form class="obrazec" onSubmit=${potrdiPovezavo} novalidate>
      <${Sporocilo} besedilo=${napaka} />
      <button class="gumb-glavni" type="submit" disabled=${tece}>${tece ? t("Continue...") : t("Continue")}</button>
    </form>
  <//>`;

  if (korak === "mail") return html`<${Okvir} naslov=${t("Forgot password?")} podnaslov=${t("Enter your email and we will send you a code.")}>
    <form class="obrazec" onSubmit=${zahtevaj} novalidate>
      <${Polje} tip="email" ime="email" oznaka="email@domain.com" vrednost=${email} ob=${setEmail} samodejno="email" vec=${{ inputmode: "email" }} />
      <${Sporocilo} besedilo=${napaka} />
      <button class="gumb-glavni" type="submit" disabled=${tece}>${tece ? t("Sending...") : t("Send code")}</button>
    </form>
  <//>`;

  return html`<${Okvir} naslov=${t("Reset password")} podnaslov=${izPovezave ? t("Choose a new password for:") : t("If that address has an account, we sent a code to:")}>
    <p class="avt-mail">${email}</p>
    <form class="obrazec" onSubmit=${ponastavi} novalidate>
      ${izPovezave ? null : html`<${Polje} ime="code" oznaka=${t("code")} vrednost=${koda} ob=${v => setKoda(v.replace(/\D/g, "").slice(0, 10))}
        samodejno="one-time-code" vec=${{ inputmode: "numeric", maxlength: 10, class: "koda" }} />`}
      <${Polje} tip="password" ime="password" oznaka=${t("new password")} vrednost=${geslo} ob=${setGeslo} samodejno="new-password" />
      <${Polje} tip="password" ime="password2" oznaka=${t("confirm password")} vrednost=${geslo2} ob=${setGeslo2} samodejno="new-password" />
      <${Sporocilo} besedilo=${napaka} />
      <button class="gumb-glavni" type="submit" disabled=${tece}>${tece ? t("Saving...") : t("Save new password")}</button>
      ${izPovezave ? null : html`<button class="povezava-gumb" type="button" onClick=${() => zahtevaj()} disabled=${tece}>${t("Resend code")}</button>`}
    </form>
  <//>`;
}
