// Preizkus pravil skenerja (issue Djurdje/outly-backend#444, komentarji »A v2« in »A v3«, testne tocke T1-T15). Cista logika
// webapp/js/sken/zadrzek.js z vbrizganim casom: brez brskalnika, brez odvisnosti, brez skrivnosti.
//   node webapp/orodja/sken/test.mjs                    # preizkus trenutne kode
//   node webapp/orodja/sken/test.mjs --ref <commit>     # isti scenariji proti zadrzek.js s tega commita: 37d74c0 (stara pravila, fiksna kartica 4/6 s) ali
//                                                       # 6bc9708 (A v2): tam, kjer je bila luknja, morajo PASTI (izhod 1 je pricakovan)
// Izhod 0 = vsi scenariji kot pricakovano, 1 = vsaj eden ne.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const TU = path.dirname(fileURLToPath(import.meta.url));
const KOREN = path.resolve(TU, "../../..");
const iRef = process.argv.indexOf("--ref");
const ref = iRef >= 0 ? process.argv[iRef + 1] : null;

// Rezultati motorja (sklepi kot v motor.js): koda po prvi crki. Z... rdeca, R... rumena, V... VIP, sicer zelena.
const REZ = {
  ok: { tip: "dobrodosli", barva: "zelena", imetnik: "Ana" },
  vip: { tip: "dobrodosli", barva: "zelena", imetnik: "Vip", ticket: { is_vip: true } },
  rdeca: { tip: "vrnjeno", barva: "rdeca" },
  rumena: { tip: "potrebna-povezava", barva: "rumena" }
};
const motor = koda => (koda[0] === "Z" ? REZ.rdeca : koda[0] === "R" ? REZ.rumena : koda[0] === "V" ? REZ.vip : REZ.ok);

/* Modul zadrzek.js: trenutni ali s commita (--ref). Brez ustvariZaslon (37d74c0) = stari model zaslona. */
async function naloziModul() {
  if (!ref) return { mod: await import(pathToFileURL(path.join(KOREN, "webapp/js/sken/zadrzek.js")).href), stara: false };
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "sken-ref-"));
  const dat = path.join(tmp, "zadrzek.mjs");
  fs.writeFileSync(dat, execFileSync("git", ["show", `${ref}:webapp/js/sken/zadrzek.js`], { cwd: KOREN }));
  const mod = await import(pathToFileURL(dat).href);
  return { mod, stara: typeof mod.ustvariZaslon !== "function" };
}

/* ---------- model pravil: isti tok kot posel-skener.js ---------- */
function novModel(mod) {
  const z = mod.ustvariZaslon({ izidZZamikom: true });
  const st = { motor: [], refused: 0, noter: 0, kartice: [] };
  const odlociMotor = (t, koda) => {
    const s = motor(koda);
    z.odlocena(koda, t, { barva: mod.barvaOdlocitve(s), imetnik: s.imetnik, dolga: !!(s.ticket && s.ticket.is_vip), sklep: s });
    if (s.barva === "zelena") st.noter++;
    if (s.barva === "rdeca") st.refused++;
    st.kartice.push({ t, naslov: s.tip });
  };
  return {
    st,
    /** Okvir; motor odgovori takoj (razen odloceno = true: odlocitev sledi pozneje z dokoncaj). opts.trajanje = trajanje branja (ms). */
    okvir(t, kode, opts = {}) {
      const a = z.okvir(kode, t, opts);
      if (a.tip === "motor") { st.motor.push([t, a.koda]); if (!opts.odloceno) odlociMotor(t, a.koda); }
      else if (a.tip === "ista-zelena") { st.refused++; st.kartice.push({ t, naslov: a.sklep.tip }); }
      else if (a.tip === "dvakrat") { st.refused++; st.kartice.push({ t, naslov: a.sklep.tip }); }   // A v3.1 (4): steje enkrat na predstavitev; ni odlocitev motorja
      else if (a.tip === "ena-oseba-vrnitev") st.kartice.push({ t, naslov: "ena-oseba" });
      else if (a.tip === "znova-rdeca") st.kartice.push({ t, naslov: a.sklep.tip, znova: true });
      return a;
    },
    dokoncaj: odlociMotor,
    pogled: t => {
      const p = z.tik(t);
      return { kartica: p.kartica ? { barva: p.kartica.barva, kaj: p.kartica.kaj, naslov: p.kartica.sklep && p.kartica.sklep.tip, od: p.kartica.od, prejRdeca: !!p.kartica.prejRdeca } : null,
        zadnja: !!(p.zadnjaZelena || p.prejsnja), namig: p.namig };
    },
    novModel: true, z, mod
  };
}

/* ---------- model STARIH pravil (37d74c0): drseci zadrzek 3 s po kodi, kartica fiksno 4 s (VIP 6 s), rdeca/rumena 6 s ---------- */
function staraModel(mod) {
  const zad = mod.ustvariZadrzek();
  const st = { motor: [], refused: 0, noter: 0, kartice: [] };
  let kartica = null;
  return {
    st,
    okvir(t, kode) {
      const koda = kode[0];   // stara koda bere samo prvi zadetek
      if (!koda || zad.spregledana(koda, t)) return { tip: "nic" };
      st.motor.push([t, koda]);
      const s = motor(koda);
      zad.odlocena(koda, t, s.barva !== "rumena" && s.tip !== "napaka");
      if (s.barva === "zelena") st.noter++;
      if (s.barva === "rdeca") st.refused++;
      st.kartice.push({ t, naslov: s.tip });
      kartica = { barva: s.barva, naslov: s.tip, od: t, do: t + (s.barva === "zelena" ? (s.ticket && s.ticket.is_vip ? 6000 : 4000) : 6000) };
      return { tip: "motor" };
    },
    pogled: t => ({ kartica: kartica && t < kartica.do ? kartica : null, zadnja: false, namig: "" })
  };
}
const ustvariModel = async () => { const { mod, stara } = await naloziModul(); return stara ? staraModel(mod) : novModel(mod); };

/* ---------- pomozno ---------- */
const KORAK = 200;
/** Vrti ure od a do b (ms) na `korak`; kode(t) = zadetki v okvirju ob t; trajanje = trajanje branja (jsQR model). Po vsakem koraku tik (pogled). */
function vrti(m, kode, a, b, korak = KORAK, trajanje = 0) {
  m.snap ||= {};
  for (let t = a; t <= b; t += 50) {   // ura teče na 50 ms; branje vsakih `korak` (od a naprej)
    if ((t - a) % korak === 0) m.okvir(t, kode(t), { trajanje });
    m.snap[t] = m.pogled(t);
  }
}
/** Tik brez branj (ura teče, kamera stoji). */
function tikaj(m, a, b, korak = 100) { m.snap ||= {}; for (let t = a; t <= b; t += korak) m.snap[t] = m.pogled(t); }
const PRESKOCENO = Symbol("preskoceno");
const rezultati = [];
const preizkus = (ime, f) => rezultati.push({ ime, f });
const trdi = (c, sporocilo) => { if (!c) throw new Error(sporocilo); };
const naslovi = m => m.st.kartice.map(k => k.naslov);
const zelena = p => !!(p && p.kartica && p.kartica.barva === "zelena");
const zeleneMed = (m, a, b) => Object.entries(m.snap).filter(([t]) => +t >= a && +t <= b && zelena(m.snap[t])).map(([t]) => +t);
const rumenaKaj = (m, t) => (m.snap[t] && m.snap[t].kartica && m.snap[t].kartica.barva === "rumena" ? m.snap[t].kartica.kaj : "");

// T1 X ob 0 s -> zelena; ob 0,2/0,4/0,6 nic; odsoten od 0,6 s; ob 1,6 s RDECA »SAME TICKET AGAIN«, refused +1, »in« nespremenjen, motor ni klican
preizkus("T1 vrnitev zelene kode -> rdeca SAME TICKET AGAIN", async m => {
  vrti(m, t => (t <= 600 ? ["X"] : t >= 1600 && t <= 1800 ? ["X"] : []), 0, 2000);
  trdi(m.st.motor.length === 1, "motor klican " + m.st.motor.length + "x (pricakovano 1)");
  trdi(m.st.noter === 1, "in = " + m.st.noter);
  trdi(naslovi(m).includes("ista-vstopnica"), "ni rdece SAME TICKET AGAIN (kartice: " + naslovi(m) + ")");
  trdi(m.st.refused === 1, "refused = " + m.st.refused);
  const k = m.st.kartice.find(x => x.naslov === "ista-vstopnica");
  trdi(k && k.t === 1600, "rdeca ob " + (k && k.t) + " (pricakovano 1600)");
});
// T2 Z rdeca ob 0 s; veljavna X v kadru od 0,3 s -> do 2,0 s brez odlocitve; po 2,0 s X zelena; rdeca vidna >= 2 s
preizkus("T2 po rdeci 2 s brez nove odlocitve", async m => {
  vrti(m, t => (t === 0 ? ["Z1"] : t >= 300 ? ["X"] : []), 0, 3000, 100);
  const prva = m.st.motor.find(x => x[1] === "X");
  trdi(prva && prva[0] >= 2000, "X odlocen ob " + (prva && prva[0]) + " (pricakovano >= 2000)");
  const p = m.snap[1900];
  trdi(p && p.kartica && p.kartica.barva === "rdeca", "rdeca ob 1,9 s ni vec vidna");
});
// T3 X zelena ob 0 s, odsoten od 0,5 s -> zelena skrita ob 1,5 s (ne prej), vrstica »Last let in«
preizkus("T3 zelena se skrije ob 1,5 s + Last let in", async m => {
  vrti(m, t => (t < 500 ? ["X"] : []), 0, 1400, 100);
  trdi(m.snap[1400].kartica, "zelena skrita prezgodaj (< 1,5 s)");
  vrti(m, t => [], 1500, 1500, 100);
  const p = m.pogled(1500);
  trdi(!p.kartica, "zelena ob 1,5 s se ni skrita");
  trdi(p.zadnja, "ni vrstice Last let in");
});
// T4 (A v3) X zelena ob 0 s, v kadru neprekinjeno 10 s -> zelena skrita ob 2,5 s, nato rumena »still in frame«, nobene nove odlocitve, nobene rdece
preizkus("T4 prisotna koda: zelena 2,5 s, nato rumena still in frame, brez novih odlocitev", async m => {
  vrti(m, t => ["X"], 0, 10000, 100);
  trdi(m.st.motor.length === 1 && m.st.refused === 0, "motor " + m.st.motor.length + "x, refused " + m.st.refused);
  trdi(zelena(m.snap[2400]), "zelena skrita pred 2,5 s");
  trdi(!zelena(m.snap[2500]) && !zeleneMed(m, 2500, 10000).length, "zelena po 2,5 s: " + zeleneMed(m, 2500, 10000));
  trdi(rumenaKaj(m, 3000) === "se-v-kadru" && rumenaKaj(m, 9000) === "se-v-kadru", "ni rumene still in frame: " + rumenaKaj(m, 3000));
});
// T5 Z rdeca ob 0 s, odsotna od 1 s, spet ob 3 s -> ista rdeca znova, refused ostane +1
preizkus("T5 vrnitev rdece -> ista rdeca znova, ne steje", async m => {
  vrti(m, t => (t < 1000 || t >= 3000 ? ["Z1"] : []), 0, 3400);
  trdi(m.st.refused === 1, "refused = " + m.st.refused + " (pricakovano 1)");
  trdi(m.st.kartice.some(k => k.znova), "rdeca ni bila znova prikazana");
  trdi(m.st.motor.length === 1, "motor klican " + m.st.motor.length + "x");
});
// T6 X in Y v istem okvirju -> brez odlocitve, rumena »One ticket at a time«; X dvakrat -> RDECA »SAME TICKET TWICE« (A v3: brez refused)
preizkus("T6 vec kod v okvirju", async m => {
  const a = m.okvir(0, ["X", "Y"]);
  trdi(m.st.motor.length === 0, "odlocitev pri dveh razlicnih kodah");
  trdi(a.tip === "vec-kod" || a.tip === "nic", "pricakovan vec-kod");
  const p = m.pogled(0);
  trdi(p.kartica && p.kartica.kaj === "vec-kod" && p.kartica.barva === "rumena", "ni rumene One ticket at a time");
  m.okvir(1000, []); m.okvir(1200, []);
  m.okvir(3000, ["X", "X"]);
  trdi(naslovi(m).includes("ista-vstopnica-dvakrat"), "ni SAME TICKET TWICE");
  trdi(m.st.motor.length === 0 && m.st.refused === 1, "motor/refused: " + m.st.motor.length + "/" + m.st.refused + " (SAME TICKET TWICE steje enkrat, brez motorja)");
  m.okvir(3400, ["X"]);
  trdi(m.st.motor.length === 0, "X sam takoj po TWICE (< 0,8 s, blokada 2 s) ne sme v motor");
  m.okvir(5200, ["X"]);
  trdi(m.st.motor.length === 1, "X sam v kadru mora v motor po 0,8 s brez dvojnega branja in 2 s blokade");
});
// T7 X zelena; 10 drugih kod zapored; X spet -> normalen sken (motor)
preizkus("T7 izrinjena koda je normalen sken", async m => {
  let t = 0;
  m.okvir(t, ["X"]); for (let i = 0; i < 3; i++) { t += 200; m.okvir(t, []); }
  for (let i = 0; i < 10; i++) { t += 1000; m.okvir(t, ["K" + i]); t += 200; m.okvir(t, []); t += 200; m.okvir(t, []); t += 200; m.okvir(t, []); }
  const prej = m.st.motor.length;
  t += 1000; m.okvir(t, ["X"]);
  trdi(m.st.motor.length === prej + 1 && m.st.motor[m.st.motor.length - 1][1] === "X", "X ni sel v motor");
  trdi(!naslovi(m).includes("ista-vstopnica"), "napacno SAME TICKET AGAIN za izrinjeno kodo");
});
// T8 rumena ob 0 s; ista koda po odsotnosti ob 1 s -> motor ni klican do 2 s; po 2 s -> motor
preizkus("T8 rumena: ponoven poskus najprej po 2 s", async m => {
  vrti(m, t => (t < 200 || t >= 1000 ? ["R1"] : []), 0, 3000, 100);
  const klici = m.st.motor.filter(x => x[1] === "R1").map(x => x[0]);
  trdi(klici.length === 2, "motor klican ob " + klici.join(",") + " (pricakovana 2 klica)");
  trdi(klici[1] >= 2000, "ponoven poskus ob " + klici[1] + " (pricakovano >= 2000)");
});
// T9 jsQR (~0,8 s na branje): koda neprekinjeno v kadru z branji vsakih 0,8 s -> nikoli SAME TICKET AGAIN
preizkus("T9 pocasno branje prisotne kode", async m => {
  vrti(m, t => ["X"], 0, 20000, 800, 800);
  trdi(!naslovi(m).includes("ista-vstopnica") && m.st.motor.length === 1, "kartice: " + naslovi(m));
});
// T10 (jsQR 600 ms) A kaze X do 1,0 s, B kaze X od 1,5 s -> od 1,5 s nikoli zelena (rumena still in frame)
preizkus("T10 jsQR 600 ms: zamenjava pred odsotnostjo", async m => {
  vrti(m, t => (t <= 1000 || t >= 1500 ? ["X"] : []), 0, 6000, 600, 600);
  const z = zeleneMed(m, 1500, 6000);
  trdi(!z.length, "zelena ob " + z.slice(0, 6) + " (od 1,5 s nikoli zelena)");
  trdi(m.st.motor.length === 1, "motor " + m.st.motor.length + "x");
  trdi(Object.keys(m.snap).some(t => +t >= 1800 && rumenaKaj(m, t) === "se-v-kadru"), "ni rumene still in frame");
});
// T11 (jsQR 300 ms) veriga X/Y, 6 oseb, predaja 0,3 s -> P3-P5 nikoli zelena
preizkus("T11 jsQR 300 ms: veriga dveh vstopnic", async m => {
  const kode = ["X", "Y", "X", "Y", "X", "Y"];
  vrti(m, t => { const i = Math.round(t / 300); return i < 6 ? [kode[i]] : []; }, 0, 3000, 300, 300);
  const z = zeleneMed(m, 600, 3000);
  trdi(!z.length, "zelena za P3-P5 ob " + z.slice(0, 8));
  trdi(m.st.motor.length === 2, "motor " + m.st.motor.length + "x (pricakovano 2: X, Y)");
});
// T12 (BarcodeDetector / iOS) vrzel 0,5 s pri 1,0 s -> zelena se konca najpozneje ob 1,5 s; X se v kadru -> rumena
preizkus("T12 vrzel 0,5 s: zelena konca ob 1,5 s, nato rumena", async m => {
  vrti(m, t => (t >= 1000 && t < 1500 ? [] : ["X"]), 0, 4000, 100);
  trdi(zelena(m.snap[1400]) || true, "");
  trdi(!zelena(m.snap[1500]), "zelena ob 1,5 s se ni koncana");
  trdi(!zeleneMed(m, 1500, 4000).length, "zelena po 1,5 s");
  trdi(Object.keys(m.snap).some(t => +t >= 1500 && rumenaKaj(m, t) === "se-v-kadru"), "ni rumene still in frame");
  trdi(m.st.refused === 0, "refused " + m.st.refused);
});
// T13 zastoj branja 1,0-3,0 s, B kaze X od 2,0 s -> zelena ugasne, ob prvem branju po zastoju RDECA »SAME TICKET AGAIN«
preizkus("T13 zastoj branja", async m => {
  vrti(m, t => ["X"], 0, 800, 200);
  tikaj(m, 900, 2900, 100);   // kamera stoji: samo ura
  vrti(m, t => ["X"], 3000, 3400, 200);
  trdi(!zelena(m.snap[2000]), "zelena ob 2,0 s se ni ugasnila");
  trdi(naslovi(m).includes("ista-vstopnica"), "po zastoju ni rdece SAME TICKET AGAIN (kartice: " + naslovi(m) + ")");
  trdi(m.st.refused === 1 && m.st.motor.length === 1, "refused " + m.st.refused + ", motor " + m.st.motor.length);
});
// T14 A-jeva zelena X v kadru + nova Z1 -> Z1 se odloci normalno; dve neodloceni kodi -> rumena »One ticket at a time«, zelena ugasne
preizkus("T14 vec kod: nova koda ob spuscenih; dve neodloceni", async m => {
  m.okvir(0, ["X"]); m.okvir(200, ["X"]);
  m.okvir(400, ["X", "Z1"]);
  trdi(m.st.motor.some(x => x[1] === "Z1"), "Z1 se ni odlocil normalno");
  const m2 = await ustvariModel();
  m2.okvir(0, ["X"]); m2.okvir(200, ["X"]);
  m2.okvir(400, ["X", "Y1", "Y2"]);
  const p = m2.pogled(400);
  trdi(!zelena(p), "zelena po dveh neodlocenih kodah se ni ugasnila");
  trdi(p.kartica && p.kartica.kaj === "vec-kod", "ni rumene One ticket at a time");
  trdi(m2.st.motor.length === 1, "motor klican za neodloceni kodi: " + m2.st.motor.length);
});
// T15 zakonit gost drzi X 6 s brez vrzeli -> zelena 2,5 s, nato rumena still in frame, nikoli rdeca
preizkus("T15 zakonit gost: zelena 2,5 s, nato rumena", async m => {
  vrti(m, t => ["X"], 0, 6000, 200);
  trdi(zelena(m.snap[2400]) && !zelena(m.snap[2600]), "zelena ni 2,5 s");
  trdi(rumenaKaj(m, 3000) === "se-v-kadru" && rumenaKaj(m, 6000) === "se-v-kadru", "ni rumene still in frame");
  trdi(m.st.refused === 0 && !naslovi(m).some(n => /ista/.test(n)), "rdeca: " + naslovi(m));
});
// T16 (A v3.1 I3, spremenjeno s S3 / #125): X v motor ob 0 s (streznik 1,2 s), odsoten od 0,3 s, zelena ob 1,2 s. Vrnitev ob 1,3 s
// (manj kot 1,5 s po zeleni z zamikom) -> RUMENA »ONE GUEST ONLY« (ne steje); naslednja vrnitev -> RDECA »SAME TICKET AGAIN«.
// --ref pred #125: ze prva vrnitev je rdeca (tam ta preizkus pade - namenoma).
const doZelene = m => {
  m.okvir(0, ["X"], { odloceno: true });
  m.okvir(200, ["X"], { zaseden: true });
  for (let t = 400; t <= 1200; t += 200) m.okvir(t, [], { zaseden: true });
  m.dokoncaj(1200, "X");
};
preizkus("T16 vrnitev tik po zeleni z zamikom: rumena, nato rdeca", async m => {
  if (!m.dokoncaj) return PRESKOCENO;
  doZelene(m);
  m.okvir(1300, ["X"]);
  trdi(naslovi(m).includes("ena-oseba") && !naslovi(m).includes("ista-vstopnica") && m.st.refused === 0, "ob 1,3 s: " + naslovi(m));
  for (let t = 1400; t <= 2400; t += 200) m.okvir(t, []);
  m.okvir(2600, ["X"]);
  trdi(naslovi(m).includes("ista-vstopnica") && m.st.refused === 1 && m.st.noter === 1, "druga vrnitev: " + naslovi(m));
});
preizkus("T16b isto z jsQR branjem na 800 ms: rumena, nato rdeca", async m => {
  if (!m.dokoncaj) return PRESKOCENO;
  m.okvir(0, ["X"], { odloceno: true, trajanje: 800 });
  m.okvir(800, [], { zaseden: true, trajanje: 800 });
  m.dokoncaj(1200, "X");
  m.okvir(1600, ["X"], { trajanje: 800 });
  trdi(naslovi(m).includes("ena-oseba") && m.st.refused === 0, "ob 1,6 s: " + naslovi(m));
  m.okvir(2400, [], { trajanje: 800 }); m.okvir(3200, [], { trajanje: 800 }); m.okvir(4000, [], { trajanje: 800 });
  m.okvir(4800, ["X"], { trajanje: 800 });
  trdi(naslovi(m).includes("ista-vstopnica") && m.st.refused === 1, "druga vrnitev: " + naslovi(m));
});
preizkus("T16c vrnitev 1,6 s po zeleni z zamikom -> rdeca", async m => {
  if (!m.dokoncaj) return PRESKOCENO;
  doZelene(m);
  for (let t = 1400; t <= 2600; t += 200) m.okvir(t, []);
  m.okvir(2800, ["X"]);
  trdi(naslovi(m).includes("ista-vstopnica") && m.st.refused === 1, "ob 2,8 s: " + naslovi(m));
});
// 2 zelena pri pocasnem branju (>= 400 ms) najvec 1,5 s
preizkus("A31-2 jsQR >= 400 ms: zelena najvec 1,5 s", async m => {
  if (!m.dokoncaj) return PRESKOCENO;
  vrti(m, t => ["X"], 0, 4000, 600, 600);
  trdi(zelena(m.snap[1400]) && !zelena(m.snap[1500]) && !zeleneMed(m, 1500, 4000).length, "zelena ob 1,5 s: " + zelena(m.snap[1500]) + ", pozneje " + zeleneMed(m, 1500, 4000).slice(0, 3));
});
// T18 (brez povezave) A X do 1,0 s, B X od 1,31 s (vrzel 0,31 s; splet bere na 100 ms: 2+ branji brez kode) -> takoj rumena, 0 s zelene za B
preizkus("T18 vrzel 0,31 s: B takoj rumena, brez zelene", async m => {
  vrti(m, t => (t <= 1000 || t >= 1310 ? ["X"] : []), 0, 3000, 100);
  const z = zeleneMed(m, 1450, 3000);   // od prvega branja B (1,4 s)
  trdi(!z.length, "zelena za B ob " + z.slice(0, 6));
  trdi(Object.keys(m.snap).some(t => +t >= 1400 && +t <= 1500 && rumenaKaj(m, t) === "se-v-kadru"), "ni takojsnje rumene still in frame");
  trdi(m.st.motor.length === 1 && m.st.refused === 0, "motor " + m.st.motor.length + ", refused " + m.st.refused);
});
// T19 A drzi X 0-3,0 s (rumena), C pokaze Y ob 2,8 s (zelena), A umakne X ob 3,0 s, B pokaze X ob 3,3 s -> rumena still in frame (ali rdeca), C-jeva zelena se zamenja
preizkus("T19 B pod tujo zeleno: rumena zamenja zeleno drugega gosta", async m => {
  vrti(m, t => (t < 3000 ? (t >= 2800 ? ["X", "Y"] : ["X"]) : t < 3300 ? ["Y"] : t < 3900 ? ["X", "Y"] : ["Y"]), 0, 5000, 100);
  trdi(m.st.motor.some(x => x[1] === "Y"), "Y (C) se ni odlocil normalno");
  const prvaZelenaY = Object.keys(m.snap).map(Number).filter(t => t >= 2800 && zelena(m.snap[t]));
  trdi(prvaZelenaY.length > 0, "C ni dobil zelene");
  const zel = zeleneMed(m, 3350, 5000);
  trdi(!zel.length, "zelena (tuja) po vrnitvi X ob 3,3 s se do " + zel.slice(-1) + " (zamenjati jo mora rumena/rdeca)");
  trdi(Object.keys(m.snap).some(t => +t >= 3300 && +t <= 3500 && (rumenaKaj(m, t) === "se-v-kadru" || (m.snap[t].kartica && m.snap[t].kartica.barva === "rdeca"))), "ni rumene/rdece za X");
  trdi(m.st.refused === 0 || m.st.refused === 1, "");
});
// A v3.1 4 TWICE: steje enkrat na predstavitev, rdeca >= 2 s (blokada), koda ni zapisana kot rdeca, v motor sele po 0,8 s brez dvojnega branja
preizkus("A31-4 SAME TICKET TWICE: enkrat v refused, blokada, motor po 0,8 s", async m => {
  if (!m.dokoncaj) return PRESKOCENO;
  vrti(m, t => (t <= 1000 ? ["X", "X"] : ["X"]), 0, 3000, 100);
  trdi(m.st.refused === 1, "refused " + m.st.refused + " (enkrat na predstavitev)");
  trdi(naslovi(m).filter(n => n === "ista-vstopnica-dvakrat").length === 1, "TWICE kartic: " + naslovi(m));
  trdi(m.snap[1900].kartica && m.snap[1900].kartica.barva === "rdeca" && m.snap[1900].kartica.kaj === "dvakrat", "rdeca TWICE ni vidna do 2 s");
  const prva = m.st.motor[0];
  trdi(prva && prva[0] >= 2000 && prva[1] === "X", "motor ob " + (prva && prva[0]) + " (pricakovano >= 2000, po 0,8 s brez dvojnega branja)");
  const m2 = await ustvariModel();
  m2.okvir(0, ["X", "X"]); m2.okvir(100, ["X"]); m2.okvir(900, ["X"]); m2.okvir(1100, ["X"]); m2.okvir(2100, ["X"]);
  trdi(m2.st.motor.length === 1, "ponovno dvojno branje bi moralo ostati brez zapisa: motor " + m2.st.motor.length);
});
// A v3.1 5 vrnitev po odsotnosti ima prednost pred »vec kod«
preizkus("A31-5 vrnitev + nova koda: RDECA SAME TICKET AGAIN, ne One ticket at a time", async m => {
  vrti(m, t => (t < 400 ? ["X"] : []), 0, 1600, 100);   // X zelena, nato odsotna > 0,8 s in 3 branja
  m.okvir(1700, ["X", "Z9"]);
  trdi(naslovi(m).includes("ista-vstopnica"), "ni rdece SAME TICKET AGAIN (kartice: " + naslovi(m) + ")");
  const p = m.pogled(1700);
  trdi(p.kartica && p.kartica.kaj !== "vec-kod", "namesto rdece One ticket at a time");
  trdi(m.st.refused === 1 && !m.st.motor.some(x => x[1] === "Z9"), "refused " + m.st.refused + ", Z9 v motorju");
});

// S2 med preverjanjem (zaseden) se prisotnost osvezuje: koda, ki je bila v kadru ves cas, po odlocitvi ne izgleda odsotna
preizkus("S2 branje med preverjanjem osvezuje prisotnost", async m => {
  if (!m.dokoncaj) return PRESKOCENO;
  m.okvir(0, ["X"], { odloceno: true });
  for (let t = 200; t <= 3000; t += 200) m.okvir(t, ["X"], { zaseden: true });
  trdi(m.st.motor.length === 1, "odlocitev med preverjanjem");
  m.dokoncaj(3000, "X");
  for (let t = 3200; t <= 5000; t += 200) m.okvir(t, ["X"]);
  trdi(!naslovi(m).includes("ista-vstopnica"), "lazni SAME TICKET AGAIN po dolgem preverjanju");
});
// S4 pod odprtim listom (pavza) se kode ne odlocajo; po zaprtju normalno naprej
preizkus("S4 pavza: pod odprtim listom brez odlocitev", async m => {
  if (!m.dokoncaj) return PRESKOCENO;
  for (let t = 0; t <= 2000; t += 200) m.okvir(t, ["X"], { pavza: true });
  trdi(m.st.motor.length === 0, "odlocitev pod listom");
  m.okvir(2200, ["X"]);
  trdi(m.st.motor.length === 1, "po zaprtju lista koda ni sla v motor");
});
// A v3 (8) kartica v 6 s po rdeci ima vrstico »Previous scan«
preizkus("A3-8 kartica po rdeci ima Previous scan", async m => {
  if (!m.dokoncaj) return PRESKOCENO;
  vrti(m, t => (t === 0 ? ["Z1"] : t >= 2000 ? ["X"] : []), 0, 3000, 100);
  trdi(m.snap[2200] && m.snap[2200].kartica && m.snap[2200].kartica.prejRdeca, "zelena X ni dobila vrstice Previous scan");
});
// B2/B4/N3 zavrnjeni skeni (cista logika zavrnjeni.js; samo trenutna koda)
preizkus("B zavrnjeni: brez QR, NOT TODAY brez dogodka, brisanje po oknu in 24 h", async m => {
  if (ref) return PRESKOCENO;
  const Z = await import(pathToFileURL(path.join(KOREN, "webapp/js/sken/zavrnjeni.js")).href);
  const H = 3600e3, zdaj = Date.parse("2026-11-28T23:00:00Z");
  const e1 = { id: 1, title: "A", start_at: new Date(zdaj - 2 * H).toISOString(), end_at: new Date(zdaj + 4 * H).toISOString() };
  const e2 = { id: 2, title: "B", start_at: new Date(zdaj - 30 * H).toISOString(), end_at: new Date(zdaj - 20 * H).toISOString() };
  const r2 = { vrsta: "v2", serial: "abc12345-0000-4000-8000-000000000000", dogodek: 1 };
  const a = Z.zapisIzSklepa({ tip: "vrnjeno", barva: "rdeca" }, r2, zdaj, "a");
  trdi(a.serial === r2.serial && a.dogodek === 1 && !JSON.stringify(a).includes("o2."), "zapis vsebuje preveč / premalo");
  const b = Z.zapisIzSklepa({ tip: "ne-danes", barva: "rdeca" }, r2, zdaj, "b");
  trdi(b.dogodek === null, "NOT TODAY'S EVENT mora biti zapis brez dogodka (N3)");
  const c = Z.zapisIzSklepa({ tip: "neveljavna", barva: "rdeca" }, r2, zdaj, "c");
  trdi(c.serial === null && c.dogodek === null, "neveljaven podpis ne sme hraniti serial/dogodka");
  const zz = o => ({ id: Math.random() + "", cas: zdaj, dogodek: 1, tip: "vrnjeno", streznik: "", serial: null, imetnik: "", prvic: null, ...o });
  trdi(Z.ostane(zz({}), zdaj, [e1, e2]), "svež zapis mora ostati");
  trdi(!Z.ostane(zz({ dogodek: 2, cas: zdaj - H }), zdaj, [e1, e2]), "zapis dogodka z zaprtim oknom mora izginiti");
  trdi(!Z.ostane(zz({ cas: zdaj - 25 * H }), zdaj, [e1]), "zapis starejši od 24 h mora izginiti");
  trdi(Z.veljavniZaPrikaz([zz({ dogodek: null, cas: zdaj - 20 * H })], zdaj, [e1], [e1]).length === 0, "zapis brez dogodka pred oknom najzgodnejšega aktivnega dogodka se ne šteje");
  trdi(Z.veljavniZaPrikaz([zz({ dogodek: null })], zdaj, [e1], [e1]).length === 1, "zapis brez dogodka v oknu se šteje");
});

/* ---------- izid z zamikom (outly_webpage#125, P6/P7): odlocitev pride, ko je pred kamero ze nekaj drugega ---------- */
/** Kot vrti, a motor za prvo kodo odgovori po `zamik` ms s sklepom `rez` (naslednje kode takoj). */
function zZamikom(m, kode, zamik, rez, doMs, korak = 200) {
  let cakaj = null; m.snap = {};
  const s = { ...REZ[rez] };
  for (let t = 0; t <= doMs; t += 100) {
    if (cakaj && t >= cakaj.ob) { m.izid = m.z.odlocena(cakaj.koda, t, { barva: s.barva, imetnik: "Ana", sklep: s }); cakaj = null; }
    if (t % korak === 0) {
      const a = m.z.okvir(kode(t), t, { zaseden: !!cakaj });
      if (a.tip === "motor") {
        m.st.motor.push([t, a.koda]);
        if (m.st.motor.length === 1) cakaj = { koda: a.koda, ob: t + zamik };
        else m.z.odlocena(a.koda, t, { barva: "zelena", imetnik: "Bor", sklep: REZ.ok });
      } else if (a.tip === "ista-zelena") m.st.refused++;
    }
    const p = m.z.tik(t);
    m.snap[t] = { kartica: p.kartica && { barva: p.kartica.barva, kaj: p.kartica.kaj, koda: p.kartica.koda, naslov: p.kartica.sklep && p.kartica.sklep.tip }, zadnja: p.zadnjaZelena };
  }
}
const kartica = (m, t) => m.snap[t].kartica || {};
const zamik = (ime, f) => preizkus(ime, async m => { if (!m.z || !m.z.pozna) throw new Error("ta zadrzek.js ne pozna izida z zamikom"); await f(m); });
zamik("P6a umaknjena in vrnjena med cakanjem -> rumena ONE GUEST ONLY, nato SAME TICKET AGAIN", async m => {
  zZamikom(m, t => (t <= 400 || (t >= 1400 && t < 2600) || t >= 4000 ? ["X"] : []), 1600, "ok", 4400);
  trdi(kartica(m, 1600).naslov === "ena-oseba" && kartica(m, 1600).barva === "rumena" && m.izid.barva === "rumena", JSON.stringify(m.snap[1600]));
  trdi(!zeleneMed(m, 0, 4400).length && m.st.refused === 1, "zelena/refused " + zeleneMed(m, 0, 4400) + "/" + m.st.refused);
});
zamik("P6b ob zelenem izidu druga koda v kadru -> rumena PREVIOUS GUEST: LET IN, naslednja po 1,5 s", async m => {
  zZamikom(m, t => (t <= 400 ? ["X"] : t >= 1000 ? ["Y"] : []), 1600, "ok", 4000);
  trdi(kartica(m, 1600).naslov === "prejsnji-spuscen" && kartica(m, 1600).barva === "rumena", JSON.stringify(m.snap[1600]));
  const y = m.st.motor.find(x => x[1] === "Y");
  trdi(y && y[0] >= 3100, "Y v motor ob " + (y && y[0]));
  trdi(zeleneMed(m, 0, 3000).length === 0, "zelena pred Y");
});
zamik("D2 nasa in druga koda hkrati v zadnjem branju -> prejsnji gost, ne zelena", async m => {
  zZamikom(m, t => (t < 1400 ? ["X"] : ["X", "Y"]), 1600, "ok", 2600);
  trdi(kartica(m, 1600).naslov === "prejsnji-spuscen" && kartica(m, 2200).naslov === "prejsnji-spuscen", JSON.stringify([m.snap[1600], m.snap[2200]]));
});
zamik("P6c ob rdecem izidu druga koda -> PREVIOUS GUEST REFUSED", async m => {
  zZamikom(m, t => (t <= 400 ? ["X"] : t >= 1000 ? ["Y"] : []), 1600, "rdeca", 2600);
  trdi(kartica(m, 1600).naslov === "prejsnji-zavrnjen" && kartica(m, 1600).barva === "rdeca", JSON.stringify(m.snap[1600]));
});
zamik("P6d prazen kader ob izidu -> navadna zelena / rdeca", async m => {
  zZamikom(m, t => (t <= 400 ? ["X"] : []), 1600, "ok", 2000);
  trdi(kartica(m, 1600).barva === "zelena" && kartica(m, 1600).kaj === "odlocitev", JSON.stringify(m.snap[1600]));
});
zamik("P7 pozna zavrnitev: kartica tega skena / prazen zaslon / drug gost / starejse od 20 s; D5", async m => {
  const rez = { sklep: { tip: "streznik", streznik: { result: "already_used" } }, imetnik: "Ana", skenCas: 0 };
  const nov = () => { const z = m.mod.ustvariZaslon({ izidZZamikom: true }); z.okvir(["X"], 0); z.odlocena("X", 100, { barva: "zelena", imetnik: "Ana", sklep: REZ.ok }); return z; };
  let z = nov(); z.okvir(["X"], 300);
  trdi(z.pozna("X", 400, rez) && z.tik(400).kartica.barva === "rdeca" && z.tik(400).kartica.sklep.tip === "streznik", "kartica tega skena");
  trdi(z.tik(400).zadnjaZelena === null, "D5: Last let in mora izginiti");
  z = nov(); for (let t = 300; t <= 3000; t += 300) z.okvir([], t); z.tik(3000);
  trdi(z.pozna("X", 3000, rez) && z.tik(3000).kartica.sklep.tip === "prejsnji-zavrnjen", "prazen zaslon");
  z = nov(); z.okvir([], 300); z.okvir(["Y"], 600); z.odlocena("Y", 700, { barva: "zelena", imetnik: "Bor", sklep: REZ.ok });
  trdi(!z.pozna("X", 800, rez) && z.tik(800).kartica.koda === "Y" && z.tik(800).zadnjaZelena.imetnik === "Bor", "kartica drugega gosta ostane");
  z = nov(); z.okvir([], 300); z.okvir(["Y"], 600);
  trdi(!z.pozna("X", 700, rez), "med preverjanjem ne");
  z = nov(); for (let t = 300; t <= 3000; t += 300) z.okvir([], t); z.tik(3000);
  trdi(!z.pozna("X", 20001, rez), "starejse od 20 s ne");
});

zamik("S4 zgreseno branje tik pred izidom: izid ostane prejsnjemu gostu (N4a zelen, N4b rdec)", async m => {
  for (const [rez, naslov] of [["ok", "prejsnji-spuscen"], ["rdeca", "prejsnji-zavrnjen"]]) {
    const n = await ustvariModel();
    zZamikom(n, t => (t <= 400 ? ["X"] : t >= 1000 && t !== 1600 ? ["Y"] : []), 1700, rez, 2000);
    trdi(kartica(n, 1700).naslov === naslov, rez + ": " + JSON.stringify(n.snap[1700]));
  }
});
zamik("S5 ista koda na dveh telefonih med cakanjem -> nobene zelene, nato SAME TICKET TWICE", async m => {
  zZamikom(m, t => (t >= 400 && t <= 1000 ? ["X", "X"] : ["X"]), 1600, "ok", 2400);
  trdi(!zeleneMed(m, 0, 2400).length && kartica(m, 1600).naslov === "ena-oseba", "eden odide: " + JSON.stringify(m.snap[1600]));
  const n = await ustvariModel();
  zZamikom(n, t => (t >= 400 ? ["X", "X"] : ["X"]), 1600, "ok", 6000);
  trdi(!zeleneMed(n, 0, 6000).length && kartica(n, 3800).naslov === "ista-vstopnica-dvakrat", "oba ostaneta: " + JSON.stringify(n.snap[3800]));
});
zamik("S7 ura skoci -1 h / +1 h po rdeci, rumeni, zeleni: naslednja koda dobi sodbo", async m => {
  for (const skok of [-3600000, 3600000]) for (const rez of ["rdeca", "rumena", "ok"]) {
    const n = await ustvariModel(), t0 = 10000000, z = n.z;
    z.okvir(["X"], t0); z.odlocena("X", t0 + 100, { barva: rez === "ok" ? "zelena" : rez, imetnik: "", sklep: REZ[rez] });
    let kdaj = null;
    for (let d = 200; d <= 4000 && kdaj === null; d += 100) { const t = t0 + skok + d; z.tik(t); if (z.okvir(["Y"], t).tip === "motor") kdaj = d; }
    trdi(kdaj !== null && kdaj <= 2500, skok + " " + rez + ": " + kdaj);
    const k = z.tik(t0 + skok + 10000).kartica;
    trdi(!k || k.barva !== "zelena", "zelena ostane");
  }
});

(async () => {
  let pade = 0, preskocenih = 0;
  for (const p of rezultati) {
    try {
      const m = await ustvariModel();
      const r = await p.f(m);
      if (r === PRESKOCENO) { preskocenih++; console.log("PRESKOCENO " + p.ime + " (ni za ta --ref)"); } else console.log("OK     " + p.ime);
    } catch (e) { pade++; console.log("PADE   " + p.ime + " - " + e.message); }
  }
  console.log(pade ? `\n${pade} od ${rezultati.length} padlo` + (ref ? " (z --ref je to pricakovano, kjer je bila luknja)" : "") : `\nVSE OK (${rezultati.length - preskocenih}${preskocenih ? ", preskocenih " + preskocenih : ""})`);
  process.exit(pade ? 1 : 0);
})();
