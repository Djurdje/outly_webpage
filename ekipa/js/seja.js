/* Seja (Supabase Auth, isti projekt in ključ kot outly.si in iOS - isti racun). Seja je v localStorage tega izvora.
   Prijava: e-naslov + geslo ali koda iz maila (signInWithOtp brez ustvarjanja racuna). Registracije ni (racun se naredi v aplikaciji). */
import { useState, useEffect } from "./lib.js";

const cfg = window.OUTLY_SUPABASE;
export const supabase = window.supabase.createClient(cfg.url, cfg.anonKey, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false }
});

export const KLJUC_SEJE = "sb-zbewqcxnvrwebxonvebx-auth-token";
export const imaShranjenoSejo = () => { try { return !!localStorage.getItem(KLJUC_SEJE); } catch { return false; } };

/* Majhna trgovina: { pripravljena, prijavljen, me, meNapaka, odjavlja, sporocilo } */
let stanje = { pripravljena: false, prijavljen: false, me: null, meNapaka: null, odjavlja: false, sporocilo: "" };
const poslusalci = new Set();
export const seja = { get: () => stanje, set: d => { stanje = { ...stanje, ...d }; poslusalci.forEach(f => f()); } };
export function useSeja() {
  const [, osvezi] = useState(0);
  useEffect(() => { const f = () => osvezi(n => n + 1); poslusalci.add(f); f(); /* sprememba med izrisom in vpisom poslusalca */ return () => poslusalci.delete(f); }, []);
  return stanje;
}

/* Odjava samo na tej napravi (scope "local": globalna bi odjavila tudi iOS aplikacijo in /app). Kot webapp/js/seja.js:
   signOut omejen na 3 s (ob potekli seji in nedosegljivem Supabase bi sicer trajal ~26 s), nato sejo pobrisemo sami iz
   localStorage (sicer bi osvezitev uporabnika spet prijavila - skupen racunalnik), ostale zavihke obvestimo prek BroadcastChannel. */
const CAKANJE_ODJAVE_MS = 3000;
let odjavaVTeku = null;
let izrecnaOdjava = false;          // pozni onAuthStateChange po odjavi uporabnika ne sme znova prijaviti
export const jeIzrecnaOdjava = () => izrecnaOdjava;

function pobrisiSejoIzShrambe() {
  try { localStorage.removeItem(KLJUC_SEJE); localStorage.removeItem(KLJUC_SEJE + "-user"); } catch { /* shramba ni na voljo */ }
}
export function odjava(razlog) {
  if (odjavaVTeku) return odjavaVTeku;
  const sporocilo = typeof razlog === "string" ? razlog : "";
  izrecnaOdjava = true;
  seja.set({ odjavlja: true });
  odjavaVTeku = (async () => {
    let casovnik;
    try {
      await Promise.race([
        supabase.auth.signOut({ scope: "local" }).catch(() => {}),
        new Promise(r => { casovnik = setTimeout(r, CAKANJE_ODJAVE_MS); })
      ]);
    } catch { /* lokalno je vseeno odjavljen */ }
    clearTimeout(casovnik);
    pobrisiSejoIzShrambe();
    // Potisna obvestila te naprave ugasnejo z vsako odjavo (tudi ob potekli seji): na skupni napravi naslednji ne sme brati obvestil prejsnjega. Brez cakanja; streznik dobi 410.
    try { navigator.serviceWorker.getRegistration("/").then(r => r && r.pushManager && r.pushManager.getSubscription()).then(n => n && n.unsubscribe()).catch(() => {}); } catch { /* ni podprto */ }
    try { const k = new BroadcastChannel(KLJUC_SEJE); k.postMessage({ event: "SIGNED_OUT", session: null }); k.close(); } catch { /* ni podprto */ }
    seja.set({ prijavljen: false, me: null, meNapaka: null, odjavlja: false, sporocilo });
  })().finally(() => {
    odjavaVTeku = null;
    // zakasnela osvezitev bi lahko sejo znova zapisala: po kratkem casu se enkrat pocistimo, ce uporabnik ni v vmesnem casu prijavljen
    setTimeout(() => { izrecnaOdjava = false; if (!seja.get().prijavljen) pobrisiSejoIzShrambe(); }, 5000);
  });
  return odjavaVTeku;
}

/* Slovenska sporocila prijave (surovega besedila Supabase uporabnik ne vidi). */
export function sporociloPrijave(e) {
  const k = e && e.code;
  if (k === "invalid_credentials") return "Napačen e-naslov ali geslo.";
  if (k === "email_not_confirmed") return "E-naslov še ni potrjen. Potrdi ga v aplikaciji Outly.";
  if (k === "signup_disabled" || k === "user_not_found" || /signups? not allowed/i.test((e && e.message) || "")) return "Za ta e-naslov ni računa. Račun ustvari v aplikaciji Outly.";
  if (k === "otp_expired" || k === "otp_disabled") return "Koda je napačna ali je potekla. Zahtevaj novo.";
  if (k === "over_email_send_rate_limit" || k === "over_request_rate_limit") return "Preveč poskusov. Počakaj minuto in poskusi znova.";
  if (k === "user_banned") return "Ta račun nima dostopa.";
  if (e && (e.status >= 500 || e.name === "AuthRetryableFetchError" || /failed to fetch|network/i.test(e.message || ""))) return "Povezava s strežnikom ni uspela. Poskusi znova.";
  return "Prijava ni uspela. Preveri podatke in poskusi znova.";
}
