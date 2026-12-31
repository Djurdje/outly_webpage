/* Odjemalec Supabase Auth (isti projekt kot iOS in outly.si). Seja je v localStorage pod privzetim kljucem,
   ki ga uporablja tudi auth.js na outly.si - prijava na strani in v spletni aplikaciji je ena.
   supabase-js (~54 KB) se nalozi LENO (faza 5): gost brez shranjene seje ga ob zagonu ne potrebuje, zato ne
   zadrzi prvega izrisa. `supabase.auth.X(...)` vedno vrne obljubo (kot supabase-js) in pocaka na knjiznico. */
function skripta(src) {
  return new Promise((ok, napaka) => {
    const s = document.createElement("script");
    s.src = src; s.async = false;
    s.onload = ok; s.onerror = () => { s.remove(); napaka(new Error("Nalaganje " + src)); };
    document.head.appendChild(s);
  });
}

let obljuba = null;
let odjemalecPripravljen = null;
const cakajo = [];
/** fn(odjemalec) se izvede, ko je odjemalec ustvarjen - pred katerimkoli klicem prek njega (npr. poslusalec seje). */
export function koNalozen(fn) { if (odjemalecPripravljen) fn(odjemalecPripravljen); else cakajo.push(fn); }

/** Ustvarjen odjemalec (knjiznica in nastavitve se nalozita ob prvem klicu). */
export function odjemalec() {
  if (!obljuba) {
    obljuba = (async () => {
      if (!window.OUTLY_SUPABASE) await skripta("/supabase-config.js");
      if (!window.supabase) await skripta("/vendor/supabase-2.115.0.js");
      // Zascita seje (seja-fetch.js): neuspela osvezitev zetona, ki ni dokoncna zavrnitev, seje ne izbrise. Brez nje
      // (nalaganje pade) odjemalec dela kot doslej.
      if (!window.outlySejaFetch) await skripta("/seja-fetch.js").catch(() => {});
      const cfg = window.OUTLY_SUPABASE;
      const c = window.supabase.createClient(cfg.url, cfg.anonKey, {
        ...(window.outlySejaFetch ? { global: { fetch: window.outlySejaFetch } } : {}),
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          // Prijava in ponastavitev gesla gresta s kodo iz maila (kot iOS), ne s povezavo.
          detectSessionInUrl: false
        }
      });
      odjemalecPripravljen = c;
      cakajo.splice(0).forEach(fn => { try { fn(c); } catch { /* brez */ } });
      return c;
    })();
    obljuba.catch(() => { obljuba = null; });   // ob izpadu omrezja poskusimo znova ob naslednjem klicu
  }
  return obljuba;
}

/* Prijava z Googlom/Applom (PKCE): LOCEN odjemalec s svojim storageKey, ki hrani samo preverjevalnik kode (code verifier) med
   preusmeritvijo. Glavni odjemalec ostane brez sprememb (implicitni tok): flowType je nastavitev celega odjemalca in bi
   spremenil tudi mail tokove (signUp/resetPasswordForEmail pocnejo code_challenge). Po izmenjavi kode oauth.js sejo preda glavnemu
   odjemalcu prek setSession in pocisti ta kljuc. */
export const KLJUC_OAUTH = "sb-outly-oauth";
/* Znamenje ponovne prijave za izbris racuna (oauth.js); tu, ker ga seja.js brise ob odjavi, oauth.js pa ni del zagonskega grafa. */
export const KLJUC_IZBRIS = "outly_oauth_izbris";
let oauthObljuba = null;
export function oauthOdjemalec() {
  if (!oauthObljuba) {
    oauthObljuba = odjemalec().then(() => {
      const cfg = window.OUTLY_SUPABASE;
      return window.supabase.createClient(cfg.url, cfg.anonKey, {
        auth: { flowType: "pkce", storageKey: KLJUC_OAUTH, persistSession: true, autoRefreshToken: false, detectSessionInUrl: false }
      });
    });
    oauthObljuba.catch(() => { oauthObljuba = null; });
  }
  return oauthObljuba;
}

/* Povezava iz maila (?token_hash=...) je lahko od DRUGEGA racuna (outly_webpage#153): potrdi jo locen odjemalec, ki seje ne shrani
   in je nikomur ne sporoci (svoj storageKey). Glavna seja se ne dotakne, dokler je zaslon sam ne prevzame (supabase.auth.setSession).
   Vsak klic vrne nov odjemalec; ce se knjiznica ne nalozi, vrne obljubo z izjemo. */
export function odjemalecPovezave() {
  return odjemalec().then(() => window.supabase.createClient(window.OUTLY_SUPABASE.url, window.OUTLY_SUPABASE.anonKey, {
    auth: { storageKey: "sb-outly-povezava", persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
  }));
}

/* Ce se knjiznica ne nalozi (omrezje), klic vrne { data, error } kot supabase-js ob izpadu omrezja - ne izjeme,
   zato zasloni (prijava ...) napako pokazejo namesto da obvisijo. error.name je kot pri supabase-js, da ga
   api.js (zacasna napaka) in napake.js ("No internet connection") prepoznata; seja ostane (I10). */
const napakaNalaganja = () => ({ data: { session: null, user: null }, error: { name: "AuthRetryableFetchError", status: 0, message: "Failed to load auth library" } });
/* Klici, ki ustvarijo NOVO sejo: pred njimi pocakamo, da se konca morebitna odjava v teku (seja.js pocakajOdjavo). Sicer bi zaostali
   signOut po prijavi izbrisal novo sejo in jo preklical na strezniku (tekma odjava 3 s : takojsnja prijava). */
const NOVA_SEJA = new Set(["signInWithPassword", "signUp", "verifyOtp", "signInWithOtp", "signInWithIdToken", "setSession"]);
let predNovoSejo = null;
export function nastaviPredNovoSejo(fn) { predNovoSejo = fn; }

export const supabase = {
  auth: new Proxy({}, {
    get: (_, ime) => (ime === "then" ? undefined
      : (...argumenti) => (NOVA_SEJA.has(ime) && predNovoSejo ? Promise.resolve(predNovoSejo()).catch(() => {}) : Promise.resolve())
        .then(() => odjemalec()).then(c => c.auth[ime](...argumenti), () => napakaNalaganja()))
  })
};
