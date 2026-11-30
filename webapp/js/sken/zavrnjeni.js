/* Zavrnjeni skeni na TEM telefonu (issue Djurdje/outly-backend#444, B2-B4). Cista datoteka (preizkusi jo tudi node); shranjevanje
   in izris sta v motor.js in posel-skener.js. Zasebnost (B4): surove vsebine QR NE hranimo (tuj QR je lahko karkoli) - samo
   razlog, cas, id dogodka, serial (ce je vstopnica Outly s preverjenim podpisom) in ime imetnika, ki ga telefon pozna iz seznama.
   Nic se ne poslje na streznik.
   Zapis: { id, cas (ms), dogodek (number | null), tip (tip sklepa motorja), streznik (koda razloga strezniske zavrnitve | ""),
            serial (niz | null), imetnik (niz), prvic (ms | null: kdaj je bila vstopnica ze skenirana) }. */
import { jeAktiven, konecDogodka, OKNO_PO_MS, OKNO_PRED_MS } from "./okno.js";

export const NAJVEC_STAROST_MS = 24 * 3600e3;   // najpozneje 24 h po skenu
export const NAJVEC_SHRANJENIH = 500;
export const NAJVEC_PRIKAZANIH = 200;

const cas = v => { const m = Date.parse(v); return Number.isFinite(m) ? m : null; };

/** Sklep motorja (rdec) -> zapis. dogodek/serial samo, ce je koda Outly s preverjenim podpisom (ne za neveljavno / tujo kodo). */
export function zapisIzSklepa(s, razclenjena, zdaj, id) {
  const nezanesljiv = s.tip === "neveljavna" || s.tip === "ni-vstopnica" || s.tip === "ista-vstopnica-dvakrat";   // dvakrat: koda ni preverjena (motor je ne obdela)
  const v2 = razclenjena && razclenjena.vrsta === "v2" && !nezanesljiv;
  // »NOT TODAY'S EVENT« steje po casu kot zapis brez dogodka (N3): vstopnica za jutri se ne prenese v naslednji vecer in ne obstane z dogodkom.
  const dogodek = !nezanesljiv && s.tip !== "ne-danes" && razclenjena && Number.isInteger(razclenjena.dogodek) ? razclenjena.dogodek : null;
  let prvic = null;
  if (s.tip === "ze-skenirano") prvic = Number.isFinite(s.cas) ? s.cas : null;
  else if (s.tip === "streznik" && s.streznik && s.streznik.result === "already_used") prvic = cas(s.streznik.used_at);
  return {
    id, cas: zdaj, dogodek,
    tip: s.tip, streznik: s.tip === "streznik" && s.streznik ? String(s.streznik.result || "") : "",
    serial: v2 ? razclenjena.serial : null,
    imetnik: typeof s.imetnik === "string" && s.imetnik ? s.imetnik : (s.ticket && typeof s.ticket.holder_username === "string" ? s.ticket.holder_username : ""),
    prvic
  };
}

/** Veljaven zapis iz shrambe (poskodovan se zavrze). */
export const jeVeljavenZapis = z => !!z && typeof z === "object" && typeof z.id === "string" && Number.isFinite(z.cas) && typeof z.tip === "string"
  && (z.dogodek === null || Number.isInteger(z.dogodek));

/** Zapis ostane, dokler ni starejsi od 24 h in njegov dogodek ni zapustil okna skeniranja (konec + 6 h). Neznan dogodek ne zapusti okna. */
export function ostane(z, zdaj, dogodki) {
  if (zdaj - z.cas >= NAJVEC_STAROST_MS) return false;
  if (z.dogodek !== null) {
    const e = (Array.isArray(dogodki) ? dogodki : []).find(x => x.id === z.dogodek);
    const konec = e ? konecDogodka(e) : null;
    if (konec !== null && zdaj > konec + OKNO_PO_MS) return false;
  }
  return true;
}

export const pocisti = (zapisi, zdaj, dogodki) => zapisi.filter(z => ostane(z, zdaj, dogodki));

/** Dodaj najnovejsi zapis na vrh (omejeno). */
export const dodaj = (zapisi, z) => [z, ...zapisi.filter(x => x.id !== z.id)].slice(0, NAJVEC_SHRANJENIH);

/** Zacetek okna najzgodnejsega aktivnega dogodka (ms) ali null, ce aktivnih ni. */
export function zacetekOknaNajzgodnejsega(aktivni) {
  let m = null;
  for (const e of Array.isArray(aktivni) ? aktivni : []) {
    const z = cas(e && e.start_at);
    if (z === null) continue;
    const o = z - OKNO_PRED_MS;
    if (m === null || o < m) m = o;
  }
  return m;
}

/** Zapisi, ki se STEJEJO (in kazejo): dogodek je znan -> mora biti med aktivnimi, ali pa se ni zacel (ne-danes za jutrisnji dogodek:
    vratar mora videti, zakaj je bil zavrnjen); zapis brez dogodka (tuj QR, neveljaven podpis) -> mlajsi od zacetka okna najzgodnejsega
    aktivnega dogodka; brez aktivnih dogodkov ni nicesar za steti. */
export function veljavniZaPrikaz(zapisi, zdaj, aktivni, dogodki) {
  const meja = zacetekOknaNajzgodnejsega(aktivni);
  const ids = new Set((Array.isArray(aktivni) ? aktivni : []).map(e => e.id));
  return zapisi.filter(z => {
    if (!ostane(z, zdaj, dogodki)) return false;
    if (z.dogodek !== null) {
      if (ids.has(z.dogodek)) return true;
      const e = (Array.isArray(dogodki) ? dogodki : []).find(x => x.id === z.dogodek);
      if (e) return !jeAktiven(e, zdaj);   // znan, a ni aktiven: ostane(), ki je ze izlocil dogodke s koncanim oknom, pusti samo se nezacete
    }
    // brez dogodka ali dogodek, ki ga telefon ne pozna (drug klub, osnutek): po casu
    return meja !== null && z.cas >= meja;
  });
}
