/* Pravila skenerja v3 (issue Djurdje/outly-backend#444, komentarja »A v2« in »A v3«: prisotnost kode, ponovni pojav, kratka zelena). Cista datoteka
   brez uvozov in brez ure (cas vbrizga klicatelj: preizkus webapp/orodja/sken/test.mjs); odlocanje o vstopnici (motor.js sken) se tu NE dotika.
   Kode ostanejo samo v pomnilniku strani (nikoli na disku).
   Za vsako ODLOCENO kodo (zadnjih 10, ne starejso od 10 min) se pomni cas odlocitve, barva (zelena | rdeca | rumena: ni odlocitve), imetnik in
   cas zadnjega pojava.
   - PRISOTNA koda; odsotna je sele, ko je ni bilo vsaj 0,8 s IN vsaj 3 zaporedna branja. Vrnitev po odsotnosti: prej zelena -> RDECA »SAME TICKET AGAIN«
     (brez motorja, steje refused); prej rdeca -> ista rdeca znova (»Shown again«, ne steje); prej rumena -> motor najprej 2 s po prejsnjem poskusu.
   - ZELENA traja najvec 2,5 s (pri branju >= 400 ms, jsQR, najvec 1,5 s, dokler #447 ne doda geometrije kode). Konca se prej ob prvi VRZELI njene kode (2 zaporedni branji brez nje; pri branju >= 400 ms 1 branje), a ne prej kot 1,5 s;
     takoj, ko branje vrne DRUGO kodo, njene pa ni (zamenjava), ali ko je v kadru vec kod. Dokler je ista koda po zeleni se prisotna: RUMENA
     »SAME TICKET STILL IN FRAME« (ne steje, brez vibracije, brez motorja).
   - Vec kod: ze spuscene (zelene) prisotne kode se ne stejejo; dve neodlocene -> RUMENA »One ticket at a time« (zelena ugasne); prisotna RDECA koda
     ustavi odlocanje drugih. Ista koda dvakrat v okvirju: RDECA »SAME TICKET TWICE« (steje v refused enkrat na predstavitev; NI odlocitev motorja: koda se ne zapise kot rdeca in se ne pomni).
   - Zastoj branja (> 1 s brez branja; branje > 2 s): vse odlocene kode so odsotne, zelena ugasne.
   - Izid, ki pride z zamikom (streznik, outly_webpage#125): zelena samo, ce potrjena koda med cakanjem ni bila odsotna in se vrnila
     (sicer RUMENA »ONE GUEST ONLY«) in ce ob izidu v zadnjem branju ni druge, se neodlocene kode (sicer izid PREJSNJEGA gosta:
     zelen kot RUMENA »PREVIOUS GUEST: LET IN«, rdec kot »PREVIOUS GUEST REFUSED«).
   - Pozna zavrnitev (po zeleni): kartico tega skena (ali prazen zaslon) obarva rdece, ce je sken mlajsi od 20 s in se nic ne preverja.
   - Po rdeci ali rumeni (motor) se 2 s ne odloci nobena nova koda; med preverjanjem in pod odprtim listom se okvirji berejo naprej (osvezuje se PRISOTNOST). */

/* Razlicica pravil (posel-skener.js jo uvozi po imenu: mesanica stare in nove datoteke = napaka povezovanja, ne tihi izpad pravil). */
export const RAZLICICA_ZASLONA = 4;

export const ODSOTNA_MS = 800;           // koda je odsotna najprej po toliko brez pojava ...
export const ODSOTNA_BRANJ = 3;          // ... in po toliko zaporednih branjih brez nje
export const POMNI_KOD = 10;             // koliko zadnjih odlocenih kod se pomni
export const POMNI_MS = 10 * 60000;      // in kako dolgo
export const BLOKADA_MS = 2000;          // po rdeci ali rumeni se toliko casa ne odloci nobena nova koda
export const PONOVNI_POSKUS_MS = 2000;   // rumena/napaka: motor spet najprej 2 s po prejsnjem poskusu
export const ZELENA_NAJMANJ_MS = 1500;   // zelena se zakljuci ob vrzeli, a ne prej kot toliko po odlocitvi
export const ZELENA_NAJVEC_MS = 2500;    // zelena najdlje (tudi VIP / guest list)
export const ZELENA_NAJVEC_POCASNO_MS = 1500;   // ... pri branju >= 400 ms (jsQR): najdlje toliko
export const VRZEL_BRANJ = 2;            // vrzel = toliko zaporednih branj brez kode ...
export const VRZEL_CAS_MS = 300;         // ob odlocitvi: zadnji pojav je bil vsaj toliko prej = vrzel (kot iOS)
export const POCASNO_BRANJE_MS = 400;    // ... ali 1 branje, ce traja vsaj toliko
export const ZASTOJ_MS = 1000;           // zastoj: toliko casa med branji (brez trajanja samega branja)
export const ZASTOJ_BRANJE_MS = 2000;    // ali eno samo branje, ki traja dlje
export const RDECA_NAJMANJ_MS = 6000;    // rdeca ostane vsaj toliko in dokler je koda prisotna
export const BLOKADA_PREJSNJI_MS = 1500; // po »PREVIOUS GUEST: LET IN« se naslednja koda odloci po toliko (da se kartica prebere)
export const VRNITEV_PO_ZAMIKU_MS = 1500;   // zelena z zamikom: vrnitev prej kot toliko = »ONE GUEST ONLY«, ne »SAME TICKET AGAIN«
export const POZNA_MS = 20000;           // pozna zavrnitev zamenja kartico samo, ce je od skena minilo manj
export const PREJSNJA_RDECA_MS = 6000;   // kartica v tolikem casu po rdeci ima vrstico »Previous scan«

/** Pomen barve iz sklepa motorja: zelena | rdeca | rumena (ni odlocitve: rumeno in napaka strezniske poti). */
export const barvaOdlocitve = s => (s.barva === "zelena" ? "zelena" : s.barva === "rumena" || s.tip === "napaka" ? "rumena" : "rdeca");

/* izidZZamikom: zaslon zna izrisati kartice P6 ("ena-oseba", "prejsnji-..."). Star posel-skener.js iz predpomnilnika tega ne poslje
   in dobi staro vedenje (sicer bi »prejsnji gost je spuscen« izpisal kot REFUSED). */
export function ustvariZaslon({ izidZZamikom = false } = {}) {
  const spom = new Map();   // koda -> { odl, barva, imetnik, sklep, zadnji, brez, brezTr, prisotna, poskus, zelenaKoncana, rumenaZaprta, vrzelBila }
  let obd = null;           // koda, ki jo trenutno preverja motor: { koda, zadnji, brez }
  let blokadaDo = 0;
  let kartica = null;       // { koda, barva, od, kaj: "odlocitev" | "ista" | "znova" | "dvakrat" | "se-v-kadru" | "vec-kod", sklep, dolga, prejRdeca }
  let zadnjaZelena = null;  // vrstica »Last let in«: { sklep, imetnik, od, dolga } do naslednje zelene odlocitve
  let zadnjaRdeca = null;   // { sklep, od }: za vrstico »Previous scan« na naslednji kartici
  let namig = "";           // "" | "pavza"
  let zadnjiOkvir = null, zadnjeTrajanje = 0, zadnjiVec = 0, zadnjiDvakrat = -Infinity, dvakratKoda = "";
  let cakajoca = "";       // zelena koda, ki se je vrnila po vrzeli, a je zaslon zaseden (rdeca ...): rumena se pokaze, ko se sprosti
  let povratkiVrzel = [];   // kode, ki so se v tem branju vrnile po vrzeli

  /* Ura telefona skoci nazaj (vratar jo popravi): vse shranjene case premaknemo z njo, sicer bi blokada in roki drzali uro dni. */
  let zadnjaUra = null;
  function uskladiUro(zdaj) {
    if (zadnjaUra !== null && zdaj < zadnjaUra) {
      const d = zdaj - zadnjaUra;
      const premakni = (o, ...polja) => { if (o) for (const p of polja) if (typeof o[p] === "number") o[p] += d; };
      for (const e of spom.values()) premakni(e, "odl", "zadnji", "poskus");
      premakni(obd, "od", "zadnji", "tujaZadnjic");
      premakni(kartica, "od"); premakni(zadnjaZelena, "od"); premakni(zadnjaRdeca, "od");
      blokadaDo += d; zadnjiDvakrat += d; zadnjiVec += d;
      if (zadnjiOkvir !== null) zadnjiOkvir += d;
    }
    zadnjaUra = zdaj;
  }

  const poVrsti = (koda, e) => { spom.delete(koda); spom.set(koda, e); while (spom.size > POMNI_KOD) spom.delete(spom.keys().next().value); };
  const prisotnaPoPravilu = (brez, zadnji, zdaj) => !(brez >= ODSOTNA_BRANJ && zdaj - zadnji >= ODSOTNA_MS);
  /** Vrzel kode (A v3 1): 2 zaporedni branji brez nje, ali 1 branje, ce traja >= 400 ms. */
  const vrzel = e => !!e && (e.brez >= VRZEL_BRANJ || (e.brez >= 1 && e.brezTr >= POCASNO_BRANJE_MS));
  const prejRdeca = zdaj => (zadnjaRdeca && zdaj - zadnjaRdeca.od <= PREJSNJA_RDECA_MS ? zadnjaRdeca : null);

  /** Zelena kartica je koncala (cas, vrzel, zamenjava, vec kod, zastoj ali nova odlocitev): koda ostane »spuscena«. */
  function koncajZeleno() {
    if (kartica && kartica.barva === "zelena") { const e = spom.get(kartica.koda); if (e) e.zelenaKoncana = true; kartica = null; }
  }
  function rumenaVKadru(koda, e, zdaj) {
    kartica = { koda, barva: "rumena", od: zdaj, kaj: "se-v-kadru", dolga: false,
      sklep: { tip: "ista-vstopnica-v-kadru", barva: "rumena", prej: { odl: e.odl, imetnik: e.imetnik }, imetnik: e.imetnik } };
  }
  /** Rumena »still in frame« ob vrnitvi spuscene kode po vrzeli: zamenja zeleno (tudi tujo), rumeno in »vec kod«; rdeca / rumena iz motorja
      se ne izgubi: koda caka, da se zaslon sprosti. */
  function pokaziRumeno(koda, e, zdaj) {
    e.rumenaZaprta = false;
    const prost = !kartica || kartica.barva === "zelena" || kartica.kaj === "se-v-kadru" || kartica.kaj === "vec-kod";
    if (prost) { koncajZeleno(); rumenaVKadru(koda, e, zdaj); cakajoca = ""; return true; }
    cakajoca = koda;
    return false;
  }
  function zastoj() {
    for (const e of spom.values()) e.prisotna = false;
    koncajZeleno();
  }

  function osveziPrisotnost(videne, zdaj, trajanje) {
    for (const [k, e] of [...spom]) {
      if (zdaj - e.odl > POMNI_MS) { spom.delete(k); continue; }
      if (videne.has(k)) {
        if (e.prisotna) {
          if (e.vrzelTeku && e.barva === "zelena") povratkiVrzel.push(k);   // vrnitev spuscene kode po vrzeli (A v3.1 I2/I4)
          e.zadnji = zdaj; e.brez = 0; e.vrzelTeku = false;
        }
      } else {
        e.brez++; e.brezTr = trajanje;
        if (vrzel(e)) { e.vrzelBila = true; e.vrzelTeku = true; }
        if (e.prisotna && !prisotnaPoPravilu(e.brez, e.zadnji, zdaj)) e.prisotna = false;
      }
    }
    // I3: koda, ki jo preverja motor, ima svoje PRAVO zadnje branje (tudi med »Checking...«); odlocitev ga ne osvezi.
    if (obd) {
      if (videne.has(obd.koda)) {
        if (!prisotnaPoPravilu(obd.brez, obd.zadnji, zdaj)) obd.vrnila = true;   // umaknjena in vrnjena MED cakanjem
        obd.zadnji = zdaj; obd.brez = 0;
      } else { obd.brez++; obd.brezTr = trajanje; }
      // Druga, se neodlocena koda v TEM (zadnjem) branju - tudi ce je nasa hkrati v kadru. Ce zadnje branje ne vidi nicesar od
      // naju (zgreseno branje), velja se zadnji pojav druge kode.
      const tuja = [...videne].some(k => { const e = spom.get(k); return k !== obd.koda && !(e && e.barva === "zelena" && e.prisotna); });
      if (tuja) obd.tujaZadnjic = zdaj;
      obd.druga = tuja || (!videne.has(obd.koda) && obd.tujaZadnjic >= obd.zadnji && zdaj - obd.tujaZadnjic < ODSOTNA_MS);
    }
  }

  function vrnjena(koda, e, zdaj, kaj, sklep) {
    const prej = prejRdeca(zdaj);
    e.prisotna = true; e.zadnji = zdaj; e.brez = 0; e.zelenaKoncana = false;
    e.barva = "rdeca"; e.sklep = sklep; e.odl = zdaj;   // naslednja vrnitev: ista rdeca (»Shown again«, ne steje)
    poVrsti(koda, e);
    kartica = { koda, barva: "rdeca", od: zdaj, kaj, sklep, dolga: false, prejRdeca: prej };
    zadnjaRdeca = { sklep, od: zdaj };
    blokadaDo = zdaj + BLOKADA_MS;
  }

  return {
    /** Eno branje kamere: `kode` = vsi zadetki v okvirju (lahko prazno). opts: { zaseden (motor se preverja), pavza, trajanje (ms branja) }.
        Vrne akcijo: { tip: "nic" } | { tip: "motor", koda, ponovno } | { tip: "ista-zelena", koda, prej, sklep } | { tip: "znova-rdeca", koda, sklep }
        | { tip: "dvakrat", koda, sklep } | { tip: "vec-kod" }. */
    okvir(kode, zdaj, opts = {}) {
      const trajanje = opts.trajanje || 0;
      uskladiUro(zdaj);
      if (zadnjiOkvir !== null && (zdaj - trajanje - zadnjiOkvir > ZASTOJ_MS || trajanje > ZASTOJ_BRANJE_MS)) zastoj();
      zadnjiOkvir = zdaj; zadnjeTrajanje = trajanje;
      const vse = (Array.isArray(kode) ? kode : []).filter(k => typeof k === "string" && k);
      const videne = new Set(vse);
      povratkiVrzel = [];
      osveziPrisotnost(videne, zdaj, trajanje);
      if (obd && vse.indexOf(obd.koda) !== vse.lastIndexOf(obd.koda)) obd.dvakrat = true;   // ista koda na dveh telefonih med cakanjem
      namig = "";
      // Zelena: zamenjava (drugo kodo vidimo, njene ne) ali vec kod takoj ugasneta zeleno.
      if (kartica && kartica.barva === "zelena" && videne.size > 0 && (!videne.has(kartica.koda) || videne.size > 1)) koncajZeleno();
      if (kartica && kartica.kaj === "vec-kod" && videne.size < 2) kartica = null;
      if (opts.pavza) { namig = "pavza"; return { tip: "nic" }; }
      // Ze spuscene (zelene) prisotne kode se pri stetju ne stejejo; prisotna rdeca koda ustavi odlocanje drugih.
      const nove = [...videne].filter(k => { const e = spom.get(k); return !(e && e.barva === "zelena" && e.prisotna); });
      const rdecaPrisotna = [...videne].some(k => { const e = spom.get(k); return e && e.barva === "rdeca" && e.prisotna; });
      const smeOdlociti = !obd && !opts.zaseden && zdaj >= blokadaDo && !rdecaPrisotna && zdaj - zadnjiDvakrat >= ODSOTNA_MS;
      // Vrnitev po ODSOTNOSTI ima prednost pred »vec kod« in pred vsem ostalim (A v3.1 5): RDECA »SAME TICKET AGAIN« / ista rdeca znova.
      if (smeOdlociti) {
        for (const k of videne) {
          const e = spom.get(k);
          if (!e || e.prisotna) continue;
          if (e.barva === "zelena" && e.kratkaVrnitev && zdaj - e.odl < VRNITEV_PO_ZAMIKU_MS) {   // ne steje, brez motorja
            e.kratkaVrnitev = false; e.prisotna = true; e.zadnji = zdaj; e.brez = 0; e.zelenaKoncana = true; e.rumenaZaprta = true;
            koncajZeleno();
            kartica = { koda: k, barva: "rumena", od: zdaj, kaj: "ena-oseba", dolga: false, sklep: { tip: "ena-oseba", barva: "rumena", imetnik: e.imetnik, ticket: null } };
            return { tip: "ena-oseba-vrnitev", koda: k };
          }
          if (e.barva === "zelena") {
            const prej = { odl: e.odl, imetnik: e.imetnik };
            const sklep = { tip: "ista-vstopnica", barva: "rdeca", prej, imetnik: e.imetnik };
            koncajZeleno();
            vrnjena(k, e, zdaj, "ista", sklep);
            return { tip: "ista-zelena", koda: k, prej, sklep };
          }
          if (e.barva === "rdeca") { const sklep = e.sklep; vrnjena(k, e, zdaj, "znova", sklep); return { tip: "znova-rdeca", koda: k, sklep }; }
        }
      }
      // Vrnitev po VRZELI (I2/I4): rumena »still in frame« TAKOJ (tudi pred 1,5 s zelene), ob vsaki vrnitvi, zamenja tudi tujo zeleno.
      let rumenaPravkar = false;
      for (const k of povratkiVrzel) { if (videne.has(k) && pokaziRumeno(k, spom.get(k), zdaj)) rumenaPravkar = true; }
      if (cakajoca && !rumenaPravkar && videne.has(cakajoca)) { const e = spom.get(cakajoca); if (e && e.prisotna && pokaziRumeno(cakajoca, e, zdaj)) rumenaPravkar = true; }
      if (videne.size > 1 && !(nove.length === 1 && smeOdlociti)) {
        zadnjiVec = zdaj;
        koncajZeleno();   // vec kod v kadru: zelena takoj ugasne
        if (rumenaPravkar) return { tip: "nic" };   // vrnitev ima prednost pred »One ticket at a time«
        if (nove.length === 1) return { tip: "nic" };   // ena nova koda, a se ne sme odlociti (blokada, preverjanje, prisotna rdeca)
        // dve ali vec neodlocenih kod (ali samo ze spuscene): rumena »One ticket at a time«; rdeca / rumena iz motorja ostane
        if (!kartica || kartica.kaj === "se-v-kadru") kartica = { koda: "", barva: "rumena", od: zdaj, kaj: "vec-kod", sklep: { tip: "vec-kod", barva: "rumena" }, dolga: false };
        return { tip: "vec-kod" };
      }
      if (!videne.size) return { tip: "nic" };
      const koda = videne.size === 1 ? [...videne][0] : nove[0];   // vec kod: ena nova (ostale so ze spuscene)
      if (videne.size === 1 && vse.length > 1) {   // ista koda dvakrat v istem okvirju: steje v refused ENKRAT na predstavitev, NI zapisana kot rdeca
        const nova = !(zdaj - zadnjiDvakrat <= ODSOTNA_MS && dvakratKoda === koda);
        if (nova && !smeOdlociti) return { tip: "nic" };
        zadnjiDvakrat = zdaj; dvakratKoda = koda;
        if (!nova) return { tip: "nic" };
        koncajZeleno();
        const sklep = { tip: "ista-vstopnica-dvakrat", barva: "rdeca" };
        kartica = { koda, barva: "rdeca", od: zdaj, kaj: "dvakrat", sklep, dolga: false, prejRdeca: prejRdeca(zdaj) };
        zadnjaRdeca = { sklep, od: zdaj };
        blokadaDo = zdaj + BLOKADA_MS;   // kot po rdeci
        return { tip: "dvakrat", koda, sklep };
      }
      const e = spom.get(koda);
      if (e && e.prisotna) {
        // Zelena je koncala, koda je se v kadru: rumeno »still in frame« (samo ce ni druge kartice).
        if (e.barva === "zelena" && e.zelenaKoncana && !e.rumenaZaprta && !kartica) rumenaVKadru(koda, e, zdaj);
        return { tip: "nic" };
      }
      if (!smeOdlociti) return { tip: "nic" };
      if (!e) { obd = { koda, od: zdaj, zadnji: zdaj, brez: 0 }; return { tip: "motor", koda, ponovno: false }; }
      // vrnitev zelene / rdece kode je ze obdelana zgoraj; tu ostane rumena (ni odlocitve): ponoven poskus
      if (zdaj - e.poskus < PONOVNI_POSKUS_MS) return { tip: "nic" };   // rumena: se prezgodaj; ostane odsotna, obdela se kasneje
      obd = { koda, od: zdaj, zadnji: zdaj, brez: 0 };
      return { tip: "motor", koda, ponovno: true };
    },

    /** Motor je odlocil (ali ni: rumeno). rez = { barva: "zelena"|"rdeca"|"rumena", imetnik, dolga, sklep }. */
    odlocena(koda, zdaj, rez) {
      uskladiUro(zdaj);
      // I3: odlocitev NE osvezi prisotnosti: zadnji pojav je pravo zadnje branje s kodo (obd.zadnji), vrzel in odsotnost se izracunata iz njega.
      const ista = obd && obd.koda === koda;
      const zadnji = ista ? obd.zadnji : zdaj, brez = ista ? obd.brez : 0, brezTr = ista ? (obd.brezTr || 0) : 0;
      // S1: ob odlocitvi se prisotnost oceni samo po CASU od pravega zadnjega pojava (kot iOS): >= 0,8 s = odsotna (naslednji pojav je vrnitev),
      // >= 0,3 s = vrzel, < 0,3 s = ista predstavitev (brez prenesenih oznak vrzeli).
      const razlika = zdaj - zadnji;
      // Zamik (P6): kateremu gostu pripada izid? Druga koda pred kamero ima prednost pred vrnitvijo.
      let posebno = "";
      if (izidZZamikom && ista && rez.barva !== "rumena") {
        if (obd.dvakrat && rez.barva === "zelena") posebno = "ena-oseba";
        else if (obd.druga) posebno = rez.barva === "zelena" ? "prejsnji-spuscen" : "prejsnji-zavrnjen";
        else if (obd.vrnila && rez.barva === "zelena") posebno = "ena-oseba";
      }
      const skenCas = ista ? obd.od : zdaj;
      obd = null;
      koncajZeleno();
      const prej = prejRdeca(zdaj);
      const novE = { odl: zdaj, barva: rez.barva, imetnik: rez.imetnik || "", sklep: rez.sklep || null, zadnji, brez, brezTr, prisotna: razlika < ODSOTNA_MS, poskus: zdaj, zelenaKoncana: false, rumenaZaprta: false, vrzelBila: false, vrzelTeku: false };
      if (razlika >= VRZEL_CAS_MS) { novE.vrzelBila = true; novE.vrzelTeku = true; } else { novE.brez = 0; }
      // Zelena z zamikom, kode pa takrat ni v kadru: prva hitra vrnitev je lahko isti gost (glej okvir).
      if (izidZZamikom && ista && !posebno && rez.barva === "zelena" && zdaj - skenCas >= ODSOTNA_MS && !novE.prisotna) novE.kratkaVrnitev = true;
      poVrsti(koda, novE);
      const barva = posebno && rez.barva === "zelena" ? "rumena" : rez.barva;
      const sklep = !posebno ? rez.sklep || null
        : { tip: posebno, barva, izvirni: rez.sklep || null, imetnik: rez.imetnik || "", skenCas, ticket: (rez.barva === "zelena" && rez.sklep && rez.sklep.ticket) || null };
      kartica = { koda, barva, od: zdaj, kaj: !posebno ? "odlocitev" : posebno === "ena-oseba" ? "ena-oseba" : "prejsnji", sklep, dolga: !!rez.dolga, prejRdeca: prej };
      if (rez.barva === "zelena") zadnjaZelena = { koda, sklep: rez.sklep || null, imetnik: rez.imetnik || "", od: zdaj, dolga: !!rez.dolga };
      if (rez.barva === "rdeca") zadnjaRdeca = { sklep: rez.sklep || null, od: zdaj };
      if (barva !== "zelena") blokadaDo = zdaj + (posebno === "prejsnji-spuscen" ? BLOKADA_PREJSNJI_MS : BLOKADA_MS);
      return { barva, kaj: kartica.kaj };
    },

    /** Pozna zavrnitev streznika za ze spusceno vstopnico (P7). rez = { sklep, imetnik, skenCas }. true = kartica je zdaj rdeca
        (klicatelj zavibrira); false = na zaslonu je drug gost, nekaj se preverja ali je sken prestar (ostane samo znacka konfliktov). */
    pozna(qr, zdaj, rez) {
      uskladiUro(zdaj);
      const ujema = k => k === qr || (typeof k === "string" && k.trim() === qr);
      if (!(zdaj - rez.skenCas < POZNA_MS) || obd || (kartica && !ujema(kartica.koda))) return false;
      const koda = kartica ? kartica.koda : [...spom.keys()].find(ujema) || qr;
      const e = spom.get(koda) || { zadnji: rez.skenCas, brez: ODSOTNA_BRANJ, prisotna: false, poskus: zdaj };
      koncajZeleno();
      Object.assign(e, { odl: zdaj, barva: "rdeca", imetnik: rez.imetnik || "", sklep: rez.sklep, zelenaKoncana: false, vrzelTeku: false });
      poVrsti(koda, e);
      const sklep = e.prisotna ? rez.sklep : { tip: "prejsnji-zavrnjen", barva: "rdeca", izvirni: rez.sklep, imetnik: rez.imetnik || "", skenCas: rez.skenCas };
      kartica = { koda, barva: "rdeca", od: zdaj, kaj: "pozna", sklep, dolga: false, prejRdeca: null };
      zadnjaRdeca = { sklep: rez.sklep, od: zdaj };
      blokadaDo = zdaj + BLOKADA_MS;
      if (cakajoca === koda) cakajoca = "";
      if (zadnjaZelena && ujema(zadnjaZelena.koda)) zadnjaZelena = null;   // »Last let in« ne sme trditi, da je bil spuscen
      return true;
    },

    /** Motor ni odgovoril (izjema v klicu): odpri zaslon za naslednje branje. */
    prekini() { obd = null; },

    /** Ura: skrije kartice po pravilih. Vrne pogled za izris. */
    tik(zdaj) {
      uskladiUro(zdaj);
      // Zastoj: od zadnjega branja mine > 1 s (+ trajanje enega branja: pocasno jsQR branje samo po sebi ni zastoj).
      if (zadnjiOkvir !== null && zdaj - zadnjiOkvir > ZASTOJ_MS + Math.min(zadnjeTrajanje, ZASTOJ_BRANJE_MS)) { zastoj(); if (kartica && kartica.kaj === "se-v-kadru") kartica = null; }
      if (kartica) {
        const c = kartica, e = spom.get(c.koda), starost = zdaj - c.od;
        const odsotna = !e || !e.prisotna;
        if (c.barva === "zelena") {
          if (starost >= (zadnjeTrajanje >= POCASNO_BRANJE_MS ? ZELENA_NAJVEC_POCASNO_MS : ZELENA_NAJVEC_MS) || (starost >= ZELENA_NAJMANJ_MS && e && (e.vrzelBila || vrzel(e)))) {
            koncajZeleno();
            if (e && e.prisotna && e.brez === 0 && !e.rumenaZaprta) rumenaVKadru(c.koda, e, zdaj);   // koda je se v kadru (T15)
          }
        } else if (c.kaj === "se-v-kadru") { if (odsotna) kartica = null; }
        else if (c.kaj === "vec-kod") { if (zdaj - zadnjiVec > ZASTOJ_MS) kartica = null; }
        else if (c.kaj === "dvakrat") { if (starost >= RDECA_NAJMANJ_MS && zdaj - zadnjiDvakrat > ZASTOJ_MS) kartica = null; }
        else if (c.barva === "rdeca") { if (starost >= RDECA_NAJMANJ_MS && odsotna) kartica = null; }
        else if (starost >= RDECA_NAJMANJ_MS) kartica = null;   // rumena iz motorja: prisotna se ne ponavlja
      }
      // Rumena, ki je zaradi rdece kartice cakala (A v3.1 I4): pokaze se, ko se zaslon sprosti in je koda se v kadru.
      if (cakajoca && (!kartica || kartica.barva === "zelena" || kartica.kaj === "se-v-kadru")) {
        const e = spom.get(cakajoca);
        if (!e || !e.prisotna) cakajoca = "";
        else if (e.brez === 0) pokaziRumeno(cakajoca, e, zdaj);
      }
      return { kartica, zadnjaZelena, namig };
    },

    /** Dotik / Close: kartica se zapre; rumena »still in frame« se zaradi iste kode ne vrne. */
    zapri() {
      if (kartica) { const e = spom.get(kartica.koda); if (e && (kartica.barva === "zelena" || kartica.kaj === "se-v-kadru")) { e.zelenaKoncana = true; e.rumenaZaprta = true; } }
      kartica = null;
    },
    pozabi() { zadnjaUra = null; spom.clear(); obd = null; cakajoca = ""; zadnjiDvakrat = -Infinity; blokadaDo = 0; kartica = null; zadnjaZelena = null; zadnjaRdeca = null; namig = ""; zadnjiOkvir = null; },
    get velikost() { return spom.size; }
  };
}
