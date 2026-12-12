/* Seja (Supabase Auth, isti projekt in ključ kot outly.si in iOS - isti racun). Seja je v localStorage tega izvora.
   Prijava: e-naslov + geslo ali koda iz maila (signInWithOtp brez ustvarjanja racuna). Registracije ni (racun se naredi v aplikaciji). */
import { useState, useEffect } from "./lib.js";

const cfg = window.OUTLY_SUPABASE;
export const supabase = window.supabase.createClient(cfg.url, cfg.anonKey, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false }
});

export const KLJUC_SEJE = "sb-zbewqcxnvrwebxonvebx-auth-token";
export const imaShranjenoSejo = () => { try { return !!localStorage.getItem(KLJUC_SEJE); } catch { return false; } };

/* Majhna trgovina: { pripravljena, prijavljen, me, meNapaka } */
let stanje = { pripravljena: false, prijavljen: false, me: null, meNapaka: null };
const poslusalci = new Set();
export const seja = { get: () => stanje, set: d => { stanje = { ...stanje, ...d }; poslusalci.forEach(f => f()); } };
export function useSeja() {
  const [, osvezi] = useState(0);
  useEffect(() => { const f = () => osvezi(n => n + 1); poslusalci.add(f); f(); /* sprememba med izrisom in vpisom poslusalca */ return () => poslusalci.delete(f); }, []);
  return stanje;
}

export async function odjava() {
  try { await supabase.auth.signOut(); } catch { /* lokalno je vseeno odjavljen */ }
  seja.set({ prijavljen: false, me: null, meNapaka: null });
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
