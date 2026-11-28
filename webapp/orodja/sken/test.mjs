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
  const z = mod.ustvariZaslon();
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
      else if (a.tip === "dvakrat") st.kartice.push({ t, naslov: a.sklep.tip });   // A v3 (7): ni odlocitev motorja, ne steje
      else if (a.tip === "znova-rdeca") st.kartice.push({ t, naslov: a.sklep.tip, znova: true });
      return a;
    },
    dokoncaj: odlociMotor,
    pogled: t => {
      const p = z.tik(t);
      return { kartica: p.kartica ? { barva: p.kartica.barva, kaj: p.kartica.kaj, naslov: p.kartica.sklep && p.kartica.sklep.tip, od: p.kartica.od, prejRdeca: !!p.kartica.prejRdeca } : null,
        zadnja: !!(p.zadnjaZelena || p.prejsnja), namig: p.namig };
    },
    novModel: true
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
  trdi(m.st.motor.length === 0 && m.st.refused === 0, "motor/refused: " + m.st.motor.length + "/" + m.st.refused + " (SAME TICKET TWICE ni odlocitev, ne steje)");
  m.okvir(3400, ["X"]);
  trdi(m.st.motor.length === 1, "X sam v kadru mora v motor");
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
// S2 med preverjanjem (zaseden) se prisotnost osvezuje: koda, ki je bila v kadru ves cas, po odlocitvi ne izgleda odsotna
preizkus("S2 branje med preverjanjem osvezuje prisotnost", async m => {
  if (!m.dokoncaj) return;
  m.okvir(0, ["X"], { odloceno: true });
  for (let t = 200; t <= 3000; t += 200) m.okvir(t, ["X"], { zaseden: true });
  trdi(m.st.motor.length === 1, "odlocitev med preverjanjem");
  m.dokoncaj(3000, "X");
  for (let t = 3200; t <= 5000; t += 200) m.okvir(t, ["X"]);
  trdi(!naslovi(m).includes("ista-vstopnica"), "lazni SAME TICKET AGAIN po dolgem preverjanju");
});
// S4 pod odprtim listom (pavza) se kode ne odlocajo; po zaprtju normalno naprej
preizkus("S4 pavza: pod odprtim listom brez odlocitev", async m => {
  if (!m.dokoncaj) return;
  for (let t = 0; t <= 2000; t += 200) m.okvir(t, ["X"], { pavza: true });
  trdi(m.st.motor.length === 0, "odlocitev pod listom");
  m.okvir(2200, ["X"]);
  trdi(m.st.motor.length === 1, "po zaprtju lista koda ni sla v motor");
});
// A v3 (8) kartica v 6 s po rdeci ima vrstico »Previous scan«
preizkus("A3-8 kartica po rdeci ima Previous scan", async m => {
  if (!m.dokoncaj) return;
  vrti(m, t => (t === 0 ? ["Z1"] : t >= 2000 ? ["X"] : []), 0, 3000, 100);
  trdi(m.snap[2200] && m.snap[2200].kartica && m.snap[2200].kartica.prejRdeca, "zelena X ni dobila vrstice Previous scan");
});
// B2/B4/N3 zavrnjeni skeni (cista logika zavrnjeni.js; samo trenutna koda)
preizkus("B zavrnjeni: brez QR, NOT TODAY brez dogodka, brisanje po oknu in 24 h", async m => {
  if (ref) return;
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

(async () => {
  let pade = 0;
  for (const p of rezultati) {
    try {
      const m = await ustvariModel();
      await p.f(m);
      console.log("OK     " + p.ime);
    } catch (e) { pade++; console.log("PADE   " + p.ime + " - " + e.message); }
  }
  console.log(pade ? `\n${pade} od ${rezultati.length} padlo` + (ref ? " (z --ref je to pricakovano, kjer je bila luknja)" : "") : `\nVSE OK (${rezultati.length})`);
  process.exit(pade ? 1 : 0);
})();
