/* Pravila skenerja v2 (issue Djurdje/outly-backend#444, komentar »A v2«: prisotnost kode, ponovni pojav, kartica). Cista datoteka brez
   uvozov in brez ure (cas vbrizga klicatelj: preizkusi jo node - webapp/orodja/sken/test.mjs); odlocanje o vstopnici (motor.js sken) se
   tu NE dotika. Kode ostanejo samo v pomnilniku strani (nikoli na disku).
   Kamera vidi isto kodo vec okvirjev zapored. Zato se za vsako ODLOCENO kodo (zadnjih 10, ne starejso od 10 min) pomni cas odlocitve,
   barva (zelena | rdeca | rumena: ni odlocitve), imetnik in cas zadnjega pojava.
   - Koda je PRISOTNA; odsotna je sele, ko je ni bilo vsaj 0,8 s IN vsaj 3 zaporedna branja. Ponovni pojavi prisotne kode se ne obdelajo.
   - Vrnitev (pojav po odsotnosti): prej zelena -> takoj RDECA »SAME TICKET AGAIN« (brez motorja, steje v refused, brez +1 »in«);
     prej rdeca -> ista rdeca znova (»Shown again«, ne steje); prej rumena/napaka -> motor, najprej 2 s po prejsnjem poskusu.
   - Vec kod v okvirju: dve razlicni -> brez odlocitve (»One ticket at a time«); ista koda dvakrat -> RDECA »SAME TICKET TWICE«.
   - Po rdeci ali rumeni se 2 s ne odloci nobena nova koda (kamera bere naprej, kode ne cakajo v vrsti).
   - Med preverjanjem (motor) in pod odprtim listom (pavza) se okvirji se vedno berejo in osvezujejo PRISOTNOST, nobena koda se ne odloci. */

export const ODSOTNA_MS = 800;           // koda je odsotna najprej po toliko brez pojava ...
export const ODSOTNA_BRANJ = 3;          // ... in po toliko zaporednih branjih brez nje
export const POMNI_KOD = 10;             // koliko zadnjih odlocenih kod se pomni
export const POMNI_MS = 10 * 60000;      // in kako dolgo
export const BLOKADA_MS = 2000;          // po rdeci ali rumeni se toliko casa ne odloci nobena nova koda
export const PONOVNI_POSKUS_MS = 2000;   // rumena/napaka: motor spet najprej 2 s po prejsnjem poskusu
export const ZELENA_SKRIJ_ODSOTNA_MS = 1000;   // zelena se skrije, ko je koda toliko odsotna ...
export const ZELENA_NAJMANJ_MS = 1500;   // ... a ne prej kot toliko po odlocitvi
export const ZELENA_NAJVEC_MS = 4000;    // najpozneje (z VIP ali guest list oznako: DOLGA)
export const ZELENA_NAJVEC_DOLGA_MS = 6000;
export const RDECA_NAJMANJ_MS = 6000;    // rdeca ostane vsaj toliko in dokler je koda prisotna

/** Pomen barve iz sklepa motorja: zelena | rdeca | rumena (ni odlocitve: rumeno in napaka strezniske poti). */
export const barvaOdlocitve = s => (s.barva === "zelena" ? "zelena" : s.barva === "rumena" || s.tip === "napaka" ? "rumena" : "rdeca");

export function ustvariZaslon() {
  const spom = new Map();   // koda -> { odl, barva, imetnik, sklep, zadnji, brez, prisotna, poskus }
  let obd = null;           // koda, ki jo trenutno preverja motor: { koda, zadnji, brez }
  let blokadaDo = 0;
  let kartica = null;       // { koda, barva, od, kaj: "odlocitev" | "ista" | "dvakrat" | "znova", sklep, dolga }
  let prejsnja = null;      // siva vrstica »Previous« po skriti zeleni: { sklep, imetnik, od }
  let namig = "";           // "" | "vec-kod" | "pavza"

  const poVrsti = (koda, e) => { spom.delete(koda); spom.set(koda, e); while (spom.size > POMNI_KOD) spom.delete(spom.keys().next().value); };
  const prisotnaPoPravilu = (brez, zadnji, zdaj) => !(brez >= ODSOTNA_BRANJ && zdaj - zadnji >= ODSOTNA_MS);

  function osveziPrisotnost(videne, zdaj) {
    for (const [k, e] of [...spom]) {
      if (zdaj - e.odl > POMNI_MS) { spom.delete(k); continue; }
      if (videne.has(k)) { if (e.prisotna) { e.zadnji = zdaj; e.brez = 0; } }
      else { e.brez++; if (e.prisotna && !prisotnaPoPravilu(e.brez, e.zadnji, zdaj)) e.prisotna = false; }
    }
    if (obd) { if (videne.has(obd.koda)) { obd.zadnji = zdaj; obd.brez = 0; } else obd.brez++; }
  }

  function vrnjena(koda, e, zdaj, kaj, sklep) {
    e.prisotna = true; e.zadnji = zdaj; e.brez = 0;
    e.barva = "rdeca"; e.sklep = sklep; e.odl = zdaj;   // naslednja vrnitev: ista rdeca (»Shown again«, ne steje)
    poVrsti(koda, e);
    kartica = { koda, barva: "rdeca", od: zdaj, kaj, sklep, dolga: false };
    prejsnja = null; blokadaDo = zdaj + BLOKADA_MS;
  }

  return {
    /** Eno branje kamere: `kode` = vsi zadetki v okvirju (lahko prazno). opts: { zaseden: bool (motor se preverja), pavza: bool }.
        Vrne akcijo: { tip: "nic" } | { tip: "motor", koda, ponovno } | { tip: "ista-zelena", koda, prej, sklep }
        | { tip: "znova-rdeca", koda, sklep } | { tip: "dvakrat", koda, sklep } | { tip: "vec-kod" }. */
    okvir(kode, zdaj, opts = {}) {
      const vse = (Array.isArray(kode) ? kode : []).filter(k => typeof k === "string" && k);
      const videne = new Set(vse);
      osveziPrisotnost(videne, zdaj);
      namig = "";
      if (opts.pavza) { namig = "pavza"; return { tip: "nic" }; }
      if (obd || opts.zaseden || zdaj < blokadaDo || !videne.size) return { tip: "nic" };
      if (videne.size > 1) { namig = "vec-kod"; return { tip: "vec-kod" }; }
      const [koda] = videne;
      const e = spom.get(koda);
      if (vse.length > 1) {   // ista koda dvakrat v istem okvirju
        if (e && e.prisotna && e.sklep && e.sklep.tip === "ista-vstopnica-dvakrat") return { tip: "nic" };
        const sklep = { tip: "ista-vstopnica-dvakrat", barva: "rdeca" };
        const nov = e || { imetnik: "", poskus: zdaj };
        nov.odl = zdaj; nov.barva = "rdeca"; nov.sklep = sklep; nov.zadnji = zdaj; nov.brez = 0; nov.prisotna = true;
        poVrsti(koda, nov);
        kartica = { koda, barva: "rdeca", od: zdaj, kaj: "dvakrat", sklep, dolga: false };
        prejsnja = null; blokadaDo = zdaj + BLOKADA_MS;
        return { tip: "dvakrat", koda, sklep };
      }
      if (!e) { obd = { koda, zadnji: zdaj, brez: 0 }; return { tip: "motor", koda, ponovno: false }; }
      if (e.prisotna) return { tip: "nic" };
      // vrnitev kode, ki je v pomnilniku
      if (e.barva === "zelena") {
        const prej = { odl: e.odl, imetnik: e.imetnik };
        const sklep = { tip: "ista-vstopnica", barva: "rdeca", prej, imetnik: e.imetnik };
        vrnjena(koda, e, zdaj, "ista", sklep);
        return { tip: "ista-zelena", koda, prej, sklep };
      }
      if (e.barva === "rdeca") {
        const sklep = e.sklep;
        vrnjena(koda, e, zdaj, "znova", sklep);
        return { tip: "znova-rdeca", koda, sklep };
      }
      if (zdaj - e.poskus < PONOVNI_POSKUS_MS) return { tip: "nic" };   // rumena: se prezgodaj; ostane odsotna, obdela se kasneje
      obd = { koda, zadnji: zdaj, brez: 0 };
      return { tip: "motor", koda, ponovno: true };
    },

    /** Motor je odlocil (ali ni: rumeno). rez = { barva: "zelena"|"rdeca"|"rumena", imetnik, dolga, sklep }. */
    odlocena(koda, zdaj, rez) {
      const ista = obd && obd.koda === koda;
      const zadnji = ista ? obd.zadnji : zdaj, brez = ista ? obd.brez : 0;
      obd = null;
      poVrsti(koda, { odl: zdaj, barva: rez.barva, imetnik: rez.imetnik || "", sklep: rez.sklep || null, zadnji, brez, prisotna: prisotnaPoPravilu(brez, zadnji, zdaj), poskus: zdaj });
      kartica = { koda, barva: rez.barva, od: zdaj, kaj: "odlocitev", sklep: rez.sklep || null, dolga: !!rez.dolga };
      prejsnja = null;
      if (rez.barva !== "zelena") blokadaDo = zdaj + BLOKADA_MS;
    },

    /** Motor ni odgovoril (izjema v klicu): odpri zaslon za naslednje branje. */
    prekini() { obd = null; },

    /** Ura: skrije zeleno / rdeco po pravilih. Vrne pogled za izris. */
    tik(zdaj) {
      if (kartica) {
        const c = kartica, e = spom.get(c.koda), starost = zdaj - c.od;
        const odsotna = !e || !e.prisotna;
        let skrij = false;
        if (c.barva === "zelena") {
          skrij = starost >= (c.dolga ? ZELENA_NAJVEC_DOLGA_MS : ZELENA_NAJVEC_MS)
            || (starost >= ZELENA_NAJMANJ_MS && odsotna && (!e || zdaj - e.zadnji >= ZELENA_SKRIJ_ODSOTNA_MS));
          if (skrij) prejsnja = { sklep: c.sklep, imetnik: e ? e.imetnik : "", od: c.od, dolga: c.dolga };
        } else if (c.barva === "rdeca") skrij = starost >= RDECA_NAJMANJ_MS && odsotna;
        else skrij = starost >= RDECA_NAJMANJ_MS;   // rumena: prisotna se ne ponavlja
        if (skrij) kartica = null;
      }
      return { kartica, prejsnja, namig };
    },

    /** Dotik / Close. */
    zapri() {
      if (kartica && kartica.barva === "zelena") prejsnja = { sklep: kartica.sklep, imetnik: (spom.get(kartica.koda) || {}).imetnik || "", od: kartica.od, dolga: kartica.dolga };
      kartica = null;
    },
    pozabi() { spom.clear(); obd = null; blokadaDo = 0; kartica = null; prejsnja = null; namig = ""; },
    get velikost() { return spom.size; }
  };
}
