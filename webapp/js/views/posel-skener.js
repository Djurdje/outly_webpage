/* QR skener vstopnic na vratih (iOS QRScannerView). Dodan 29. 9. 2026 (Martin): vratar z Androidom ne more
   namestiti aplikacije Outly, zato skener dela tudi v brskalniku. Dostop imajo vse vloge v klubu (tudi vratar).
   Od 1. 10. 2026 (issue Djurdje/outly-backend#86) skener dela TUDI BREZ POVEZAVE: vstopnice preveri telefon sam
   (jedro je v ../sken/motor.js - podpis Ed25519, seznam dogodka, trajna vrsta skenov, sinhronizacija), ta datoteka je
   samo izris in kamera. Vedno vidno: povezava da/ne, koliko skenov caka, cas zadnjega prenosa seznama.
   Kamera: getUserMedia (zadnja kamera). Dekodiranje: BarcodeDetector, kjer ga brskalnik ima (Chrome Android),
   sicer jsQR (vendor/, nalozi se leno). Slike kamere ostanejo na napravi - streznik dobi samo vsebino kode QR. */
import { html, useEffect, useRef, useState, useMemo } from "../lib.js";
import { t, locale } from "../i18n.js";
import { GlavaNazaj, Ikona, List } from "../ui.js";
import { idKluba } from "../posel.js";
import { useStore } from "../store.js";
import { danInUra, steviloDogodkov } from "../oblika.js";
import { VipVrstica, OznakaGuestList } from "../vip.js";
import { skenirajVstopnico, ustvariMotor, RAZLICICA_MOTORJA } from "../sken/motor.js";
import { odpreSeOb } from "../sken/okno.js";
import { ustvariZaslon, barvaOdlocitve, RAZLICICA_ZASLONA } from "../sken/zadrzek.js";

export { skenirajVstopnico };

export const naslovRezultata = r => {
  switch (r) {
    case "ok": return t("WELCOME IN");
    case "already_used": return t("ALREADY SCANNED");
    case "wrong_club": return t("WRONG CLUB");
    case "unknown": return t("UNKNOWN TICKET");
    case "unpaid": return t("NOT PAID");
    case "not_today": return t("NOT TODAY'S EVENT");
    case "payment_disputed": return t("Payment disputed");
    case "transferred": return t("TICKET TRANSFERRED");
    case "refunded": return t("REFUNDED");
    case "void": return t("CANCELLED");
    case "event_cancelled": return t("EVENT CANCELLED");
    case "invalid": return t("INVALID CODE");
    default: return t("NOT ACCEPTED");
  }
};

/* Razlog po `result` (scan-batch nima `message`). Neznan rezultat: splosno besedilo, nikoli surova koda. */
export const razlogRezultata = r => {
  switch (r) {
    case "already_used": return t("This ticket was already used.");
    case "wrong_club": return t("This ticket is for another club.");
    case "unknown": return t("Server does not know this ticket");
    case "unpaid": return t("The order for this ticket is not paid.");
    case "not_today": return t("This ticket is not for today's event.");
    case "payment_disputed": return t("Ticket not valid. Send the guest to the club manager.");
    case "transferred": return t("The holder passed this ticket on and has a new code. Ask for the new one.");
    case "refunded": return t("This ticket was refunded.");
    case "void": return t("This ticket was cancelled.");
    case "event_cancelled": return t("This event was cancelled.");
    case "invalid": return t("Code rejected by the server");
    default: return t("The server did not accept this ticket. Send the guest to the club manager.");
  }
};

/* Oblikovalci casa: en Intl.DateTimeFormat na jezik (ustvarjanje je drago, izris lista pa bi ga klical za vsako vrstico). */
let oblikovalci = { jezik: "", minute: null, sekunde: null, dan: null };
const oblikovalec = vrsta => {
  const j = locale();
  if (oblikovalci.jezik !== j) {
    oblikovalci = { jezik: j, minute: new Intl.DateTimeFormat(j, { hour: "2-digit", minute: "2-digit" }),
      sekunde: new Intl.DateTimeFormat(j, { hour: "2-digit", minute: "2-digit", second: "2-digit" }),
      dan: new Intl.DateTimeFormat(j, { day: "numeric", month: "short" }) };
  }
  return oblikovalci[vrsta];
};
const uraMinute = d => oblikovalec("minute").format(d);
const uraSekunde = d => oblikovalec("sekunde").format(d);
/** "12 s ago" / "3 min ago"; do 10 min (starejse: prazno), kadar je omejitev pomembna (ALREADY SCANNED). */
function kajPrej(ms, zdaj = Date.now(), najvec = Infinity) {
  const s = Math.max(0, Math.floor((zdaj - ms) / 1000));
  if (s >= najvec) return "";
  return s < 60 ? t("{n} s ago", { n: s }) : t("{n} min ago", { n: Math.floor(s / 60) });
}
const DESET_MIN_S = 600;

/** Sporocilo streznika (angl.) -> prevod, ce ga imamo; used_at doda uro prvega skena. */
export function opisRezultata(r) {
  // Spor (chargeback): vedno nase besedilo za vratarja (streznikovo sporocilo je angleski opis za razvijalca).
  if (r.result === "payment_disputed") return t("Ticket not valid. Send the guest to the club manager.");
  const deli = [r.message ? t(String(r.message)) : r.result === "ok" ? "" : razlogRezultata(r.result)];
  if (r.result === "already_used" && r.used_at) {
    const d = new Date(r.used_at);
    if (!isNaN(d)) deli.push(t("Scanned at {cas}", { cas: uraMinute(d) }) + (kajPrej(d.getTime(), Date.now(), DESET_MIN_S) ? " · " + kajPrej(d.getTime(), Date.now(), DESET_MIN_S) : ""));
  }
  return deli.filter(Boolean).join(" ");
}

/* Sklep motorja -> besedilo. Barve: zelena (spusti), rdeca (ne spusti), rumena (ni odlocitve - potrebna povezava). */
function besedilaSklepa(s) {
  const prej = s.cas ? kajPrej(s.cas, Date.now(), DESET_MIN_S) : "";
  const kdaj = s.cas ? t("Scanned at {cas}", { cas: uraMinute(new Date(s.cas)) }) + (prej ? " · " + prej : "") : t("This ticket was already used.");
  switch (s.tip) {
    case "dobrodosli": return [t("WELCOME IN"), s.imetnik ? t("Ticket holder: {ime}", { ime: s.imetnik }) : ""];
    case "dobrodosli-ni-na-seznamu": return [t("WELCOME IN"), s.brezSeznama
      ? t("The ticket list is not on this phone yet. The code is genuine; the server will check it as soon as you are online.")
      : t("Genuine code, but not on the list (maybe bought after the last download). The server checks it once you are online.")];
    case "ze-skenirano": return [t("ALREADY SCANNED"), kdaj];
    case "ista-vstopnica": return [t("SAME TICKET AGAIN"), s.prej ? [t("Let in {ago}", { ago: kajPrej(s.prej.odl) }), uraSekunde(new Date(s.prej.odl)), s.prej.imetnik].filter(Boolean).join(" · ") : ""];
    case "ista-vstopnica-v-kadru": return [t("SAME TICKET STILL IN FRAME"), s.prej ? [t("Let in {ago}", { ago: kajPrej(s.prej.odl) }), uraSekunde(new Date(s.prej.odl)), s.prej.imetnik].filter(Boolean).join(" · ") : ""];
    case "vec-kod": return [t("One ticket at a time"), ""];
    case "ista-vstopnica-dvakrat": return [t("SAME TICKET TWICE"), t("The same code is in the frame twice.")];
    case "preneseno": return [t("TICKET TRANSFERRED"), t("The holder passed this ticket on and has a new code. Ask for the new one.")];
    case "vrnjeno": return [t("REFUNDED"), t("This ticket was refunded.")];
    case "preklicano": return [t("CANCELLED"), t("This ticket was cancelled.")];
    case "ne-danes": return [t("NOT TODAY'S EVENT"), t("This ticket is not for today's event.")];
    case "neveljavna": return [t("INVALID CODE"), t("The signature does not match. Outly did not issue this code.")];
    case "ni-vstopnica": return [t("NOT A TICKET"), t("This is not an Outly ticket code.")];
    case "neplacano": return [t("NOT PAID"), t("The order for this ticket is not paid.")];
    case "placilo-v-sporu": return [t("Payment disputed"), t("Ticket not valid. Send the guest to the club manager.")];
    case "stara-potrebna-povezava": return [t("OLD CODE - CONNECTION NEEDED"), s.mogoceVpisana
      ? t("The server did not answer in time. The ticket may already be checked in: scan it again - if it says Already scanned with the time just now, let the guest in.")
      : t("This ticket was issued before offline scanning. Only the server can check it. Try again when the connection is back.")];
    case "potrebna-povezava": return [t("CONNECTION NEEDED"), s.mogoceVpisana
      ? t("The server did not answer in time. The ticket may already be checked in: scan it again - if it says Already scanned with the time just now, let the guest in.")
      : t("This phone cannot check the code yet. Connect once to download the key, then scan again.")];
    case "streznik": return [naslovRezultata(s.streznik.result), opisRezultata(s.streznik)];
    /* Izid z zamikom (zadrzek.js P6/P7): pred kamero je ze nekaj drugega. */
    case "ena-oseba": return [t("ONE GUEST ONLY"), [s.imetnik ? t("Ticket holder: {ime}", { ime: s.imetnik }) : "", t("This ticket lets in one guest.")].filter(Boolean).join(" · ")];
    case "prejsnji-spuscen": return [t("PREVIOUS GUEST: LET IN"), [s.imetnik, uraSekunde(new Date(s.skenCas))].filter(Boolean).join(" · ")];
    case "prejsnji-zavrnjen": {
      const [naslov, opis] = besedilaSklepa(s.izvirni || { tip: "" });
      return [t("PREVIOUS GUEST REFUSED"), [naslov, opis, s.imetnik, uraSekunde(new Date(s.skenCas))].filter(Boolean).join(" · ")];
    }
    case "napaka": return [t("Could not check the ticket"), s.opis || ""];
    default: return [t("REFUSED"), ""];
  }
}

const RAZLOG_KONFLIKTA = {
  event_cancelled: "This event was cancelled.",
  not_today: "This ticket is not for today's event.",
  already_used: "Already scanned on another phone",
  transferred: "Ticket was transferred",
  refunded: "Ticket was refunded",
  void: "Ticket was cancelled",
  unpaid: "Order not paid",
  payment_disputed: "Payment disputed",
  unknown: "Server does not know this ticket",
  wrong_club: "Ticket belongs to another club",
  invalid: "Code rejected by the server"
};

/* jsQR (~130 KB) samo, ce brskalnik nima BarcodeDetector (Safari, Firefox).
   M2 (pregled PR #24): dekodiranje sumne slike 1280 px traja ~1 s in bi blokiralo glavno nit (vrtavka, tipke, shranjevanje
   skenov). Zato jsQR tece v Web Workerju (webapp/js/sken/jsqr-delavec.js; modul, CSP worker-src 'self'). Ce delavca ni
   (starejsi brskalnik, napaka), jsQR tece na glavni niti, a samo na sredini slike (okvir, v polni locljivosti). */
let jsqr = null;
const naloziJsQR = () => (jsqr ||= import("/vendor/jsqr-1.4.0.mjs").then(m => m.default).catch(e => { jsqr = null; throw e; }));

function ustvariDelavca() {
  try {
    const d = new Worker("/webapp/js/sken/jsqr-delavec.js", { type: "module" });
    const cakajo = new Map();
    let st = 0, mrtev = false;
    const umri = () => { mrtev = true; try { d.terminate(); } catch { /* brez */ } for (const f of cakajo.values()) f(undefined); cakajo.clear(); };
    d.onmessage = e => { const f = cakajo.get(e.data && e.data.id); if (f) { cakajo.delete(e.data.id); f(e.data.koda); } };
    d.onerror = umri;
    return {
      beri: (data, w, h) => new Promise(ok => {
        if (mrtev) { ok(undefined); return; }
        const id = ++st;
        const rok = setTimeout(() => { cakajo.delete(id); umri(); ok(undefined); }, 6000);   // delavec obvisel: nazaj na glavno nit
        cakajo.set(id, v => { clearTimeout(rok); ok(v); });
        d.postMessage({ id, data, w, h }, [data.buffer]);
      }),
      ustavi: () => { if (!mrtev) umri(); }
    };
  } catch { return null; }
}

/* P8 (#125): BarcodeDetector, ki tiho ne dela, preklopi na jsQR: en klic brez odgovora v DETECT_ROK_MS takoj, sicer po
   zaporednih izjemah (10, ali 3 v dobrih 2,5 s). Posamezna napaka ne preklopi (stevec se ob uspehu ponastavi). */
const DETECT_ROK_MS = 3000;
const DETECT_NAPAK = 10;

/** Bralnik kode QR iz <video>: { beri(video) -> Promise<niz[]> (vse kode v okvirju; jsQR vrne najvec eno), ustavi() }.
    beri() vrze napako z .brezBralnika, ce tudi jsQR ni na voljo (zaslon to pove, nikoli tih mrtev skener). */
async function ustvariBralnik() {
  let d = null;
  try {
    if ("BarcodeDetector" in window) {
      const f = await window.BarcodeDetector.getSupportedFormats();
      if (Array.isArray(f) && f.includes("qr_code")) d = new window.BarcodeDetector({ formats: ["qr_code"] });
    }
  } catch { /* pademo na jsQR */ }
  if (!d) return bralnikJsQR();
  let rezerva = null, napak = 0, prvaNapaka = 0;
  return {
    // VSI zadetki v okvirju (ne samo prvi): dve razlicni kodi ali ista dvakrat sta posebna primera (sken/zadrzek.js).
    async beri(video) {
      if (rezerva) return rezerva.beri(video);
      let t = 0;
      try {
        const r = await Promise.race([d.detect(video), new Promise((_, n) => { t = setTimeout(() => n(Object.assign(new Error("detect"), { rok: true })), DETECT_ROK_MS); })]);
        napak = 0;
        return Array.isArray(r) ? r.map(x => x && x.rawValue).filter(Boolean) : [];
      } catch (e) {
        if (!napak) prvaNapaka = performance.now();
        napak++;
        if (e && e.rok || napak >= DETECT_NAPAK || (napak >= 3 && performance.now() - prvaNapaka >= 2500)) rezerva = bralnikJsQR();
        throw e;
      } finally { clearTimeout(t); }
    },
    ustavi() { if (rezerva) rezerva.ustavi(); }
  };
}

function bralnikJsQR() {
  const platno = document.createElement("canvas");
  const ctx = platno.getContext("2d", { willReadFrequently: true });
  let delavec = ustvariDelavca();
  let beriGlavna = null;
  return {
    async beri(video) {
      const w = video.videoWidth, h = video.videoHeight;
      if (!w || !h) return [];
      // Koda v2 (~210 znakov, 57 modulov) je gostejsa od stare v1 (~120): s pomanjsavo na 640 px jsQR kode v obicajni razdalji
      // ne prebere (preizkus 1. 10. 2026) - slike ne manjsamo pod 1280 px (toliko tudi zahtevamo od kamere).
      const k = Math.min(1, 1280 / Math.max(w, h));
      const sw = Math.round(w * k), sh = Math.round(h * k);
      if (delavec) {
        if (platno.width !== sw) platno.width = sw;
        if (platno.height !== sh) platno.height = sh;
        ctx.drawImage(video, 0, 0, sw, sh);
        const slika = ctx.getImageData(0, 0, sw, sh);
        const r = await delavec.beri(slika.data, sw, sh);
        if (r !== undefined) return r ? [r] : [];        // null = brez kode, niz = koda
        delavec = null;                       // delavec odpovedal: ta in naslednji okvirji na glavni niti
      }
      // Glavna nit: samo sredina (okvir ~62 % vidnega polja + rob), v polni locljivosti.
      try { beriGlavna ||= await Promise.race([naloziJsQR(), new Promise((_, n) => setTimeout(() => n(new Error("jsQR: cas")), 10000))]); }
      catch (e) { throw Object.assign(new Error("jsQR"), { brezBralnika: true, vzrok: e }); }
      const stranica = Math.round(Math.min(sw, sh) * 0.75);
      const ox = Math.round((sw - stranica) / 2), oy = Math.round((sh - stranica) / 2);
      if (platno.width !== stranica) platno.width = stranica;
      if (platno.height !== stranica) platno.height = stranica;
      ctx.drawImage(video, ox / k, oy / k, stranica / k, stranica / k, 0, 0, stranica, stranica);
      const slika = ctx.getImageData(0, 0, stranica, stranica);
      const r = beriGlavna(slika.data, stranica, stranica, { inversionAttempts: "dontInvert" });
      return r && r.data ? [r.data] : [];
    },
    ustavi() { if (delavec) delavec.ustavi(); delavec = null; }
  };
}

const PREMOR = 200;   // ms med poskusi branja (varcuje baterijo na starejsih telefonih)

/** "pravkar", "pred 2 minutama" ... (jezik aplikacije). */
function kdajBesedilo(ms, zdaj) {
  const min = Math.max(0, Math.floor((zdaj - ms) / 60000));
  try {
    const rtf = new Intl.RelativeTimeFormat(locale(), { numeric: "auto" });
    if (min < 1) return rtf.format(0, "second");
    if (min < 120) return rtf.format(-min, "minute");
    return rtf.format(-Math.floor(min / 60), "hour");
  } catch { return min < 1 ? "0 min" : `${min} min`; }
}

/* ---------- skener kluba (brez izbire dogodka) ----------
   Od 8. 10. 2026 (Martin) vratar dogodka NE izbira: motor sam ugotovi aktivne dogodke kluba (okno.js: 12 h pred zacetkom do
   6 h po koncu, tudi brez povezave iz shranjenih dogodkov in ure naprave), dogodek vstopnice pa se prebere iz kode QR.
   Povezava ?dogodek= (stari zaznamki, gumb pri vstopnicah dogodka) se ignorira. */

export function Skener({ klub }) {
  const id = idKluba(klub);
  const rezerva = id ? `/app/business/${id}` : "/app/profile";
  if (!id) return html`<div class="zaslon"><${GlavaNazaj} naslov=${t("Scan tickets")} rezerva=${rezerva} /></div>`;
  return html`<${SkenerKluba} key=${id} klub=${id} rezerva=${rezerva} />`;
}

function SkenerKluba({ klub, rezerva }) {
  const [motor] = useState(() => ustvariMotor({ klub }));
  const ms = useStore(motor.stanje);
  const [zdaj, setZdaj] = useState(Date.now());
  useEffect(() => {
    motor.zacni();
    const ura = setInterval(() => setZdaj(Date.now()), 15000);
    return () => { clearInterval(ura); motor.ustavi(); };
  }, [motor]);

  if (!ms.dogodkiPripravljeni) return html`<div class="zaslon"><${GlavaNazaj} naslov=${t("Scan tickets")} rezerva=${rezerva} />
    <div class="skener-stanje-prazno"><span class="vrtavka" aria-hidden="true"></span></div></div>`;
  if (!ms.aktivni.length) return html`<${NiDogodka} motor=${motor} ms=${ms} zdaj=${zdaj} rezerva=${rezerva} />`;
  return html`<${SkenerDogodkov} motor=${motor} ms=${ms} zdaj=${zdaj} rezerva=${rezerva} />`;
}

/* "No event right now": namesto izbire dogodka (+ naslednji dogodek, ce ga imamo). */
function NiDogodka({ motor, ms, zdaj, rezerva }) {
  const n = ms.naslednji;
  const naslov = n ? (n.title || t("Event {n}", { n: n.id })) : "";
  return html`<div class="zaslon skener-zaslon">
    <${GlavaNazaj} naslov=${t("Scan tickets")} rezerva=${rezerva} />
    <div class="skener-glava"><${StatusVrstica} ms=${ms} motor=${motor} zdaj=${zdaj} brezSeznama=${true} /></div>
    <${UraOpozorilo} ms=${ms} />
    <div class="prazno" data-testid="ni-dogodka"><strong>${t("No event right now")}</strong>
      <p class="opomba">${t("Scanning opens 12 hours before the event starts.")}</p>
      ${n ? html`<p class="opomba" data-testid="naslednji">${t("Next: {naslov} · scanning from {cas}", { naslov, cas: danInUra(new Date(odpreSeOb(n))) })}</p>` : null}
      ${ms.dogodkiOmrezje === "napaka" ? html`<p class="opomba oranzna">${ms.dogodkov > 0 ? t("No connection - showing the events saved on this phone.") : t("Connect to the internet once to download the events.")}</p>` : null}
    </div>
    <button type="button" class="gumb-siv" disabled=${ms.nalagamDogodke} onClick=${() => motor.znovuNaloziDogodke()}>
      ${ms.nalagamDogodke ? html`<span class="vrtavka majhna" aria-hidden="true"></span>` : html`<${Ikona} ime="refresh-cw" velikost=${16} />`}${t("Reload events")}</button>
    ${ms.napakaSinh ? html`<p class="opomba-okvir ne" id="skener-neposlano" tabindex="-1" role="alert"><${Ikona} ime="circle-alert" velikost=${16} /><span>${t("Could not send scans: {napaka}", { napaka: ms.napakaSinh })}</span></p>` : null}
    <${Konflikti} ms=${ms} motor=${motor} />
  </div>`;
}

/* Ura telefona se razlikuje od strezniske (> 5 min): okno skeniranja bi bilo napacno. Samo opozorilo. */
function UraOpozorilo({ ms }) {
  return ms.uraNapacna ? html`<p class="opomba-okvir ne" role="alert" data-testid="ura"><${Ikona} ime="circle-alert" velikost=${16} /><span>${t("The time on this phone is wrong — check date and time settings.")}</span></p>` : null;
}

/* Dotik znacke: pomik in fokus na besedilo (tudi s tipkovnico). */
function pokazi(id) {
  const e = document.getElementById(id);
  if (!e) return;
  e.scrollIntoView({ block: "center" });
  e.focus({ preventScroll: true });
}

/* Povezava, cakajoci skeni, cas zadnjega prenosa seznama (najstarejsi med aktivnimi). */
function StatusVrstica({ ms, motor, zdaj, brezSeznama }) {
  const seznamBesedilo = ms.seznamCas
    ? t("List: {n} · {kdaj}", { n: ms.seznamStevilo, kdaj: kdajBesedilo(ms.seznamCas, zdaj) })
    : t("List: not downloaded");
  const seznamStar = !ms.seznamCas || zdaj - ms.seznamCas > 15 * 60000;
  return html`<div class="skener-stanje-vrstica" aria-live="polite" data-testid="stanje">
    <span class=${"znacka-stanja " + (ms.povezava ? "online" : "offline")} data-testid="povezava"><i class="pika" aria-hidden="true"></i>${ms.povezava ? t("Online") : t("Offline")}</span>
    <span class=${"znacka-stanja" + (ms.caka > 0 ? (ms.povezava ? " caka" : " opozorilo") : "")} data-testid="caka">${t("Waiting: {n}", { n: ms.caka })}</span>
    ${ms.caka > 0 ? html`<button type="button" class="gumb-vstopa" disabled=${ms.sinhroniziram || !ms.povezava} onClick=${() => motor.takojPoslji()}>
      ${ms.sinhroniziram ? html`<span class="vrtavka majhna" aria-hidden="true"></span>` : html`<${Ikona} ime="refresh-cw" velikost=${14} />`}${t("Send now")}</button>` : null}
    ${brezSeznama ? null : html`<span class=${"znacka-stanja" + (seznamStar ? " opozorilo" : "")} data-testid="seznam">${seznamBesedilo}</span>`}
    ${brezSeznama ? null : html`<button type="button" class="znacka-stanja gumb-znacka" data-testid="znova-dogodki" disabled=${ms.nalagamDogodke} onClick=${() => motor.znovuNaloziDogodke()}>
      ${ms.nalagamDogodke ? html`<span class="vrtavka majhna" aria-hidden="true"></span>` : html`<${Ikona} ime="refresh-cw" velikost=${13} />`}${t("Reload events")}</button>`}
    ${ms.konflikti.length ? html`<button type="button" class="znacka-stanja gumb-znacka nevarnost" data-testid="znacka-konflikti"
      aria-label=${t("Conflicts: {n}", { n: ms.konflikti.length }) + " - " + t("show the list")} onClick=${() => pokazi("skener-konflikti")}>
      <${Ikona} ime="circle-alert" velikost=${13} />${t("Conflicts: {n}", { n: ms.konflikti.length })}</button>` : null}
    ${ms.napakaSinh ? html`<button type="button" class="znacka-stanja gumb-znacka nevarnost" data-testid="znacka-neposlano" onClick=${() => pokazi("skener-neposlano")}>
      <${Ikona} ime="circle-alert" velikost=${13} />${t("Scans not sent")}</button>` : null}
    ${brezSeznama || !ms.znovuNapaka ? null : html`<span class="znacka-stanja opozorilo" role="status" data-testid="znova-napaka">${t("Could not reload events")}</span>`}
  </div>`;
}

/* Glava: en aktivni dogodek -> njegov naslov in cas; vec -> "2 events" in naslovi. */
function GlavaDogodkov({ aktivni }) {
  const ime = e => (e.title || t("Event {n}", { n: e.id }));
  if (aktivni.length === 1) {
    const e = aktivni[0];
    return html`<span class="kv-besedilo" data-testid="dogodki"><strong>${ime(e)}</strong>${e.start_at ? html`<span>${danInUra(new Date(e.start_at))}</span>` : null}</span>`;
  }
  return html`<span class="kv-besedilo" data-testid="dogodki"><strong>${steviloDogodkov(aktivni.length)}</strong><span>${aktivni.map(ime).join(" · ")}</span></span>`;
}

/* List "Refused scans" (B3, #444): rdece odlocitve na tem telefonu, najnovejse zgoraj. Naslov razloga je isti kot na kartici (besedilaSklepa).
   Ime imetnika je podatek: samo kot besedilo htm predloge. Pri vec aktivnih dogodkih tudi naslov dogodka. */
function ZavrnjeniList({ odprt, zapri, ms }) {
  // Vrstice se gradijo samo, ko je list odprt (S3): brez tega bi se ob vsakem izrisu skenerja (150 ms) gradilo do 200 vrstic.
  const zapisi = ms.zavrnjeni || [];
  let telo = null;
  if (odprt) {
    const vec = ms.aktivni.length > 1;
    const danes = oblikovalec("dan").format(new Date());
    telo = !zapisi.length ? html`<p class="opomba srednje" data-testid="zavrnjeni-prazno">${t("No refused scans")}</p>` : html`<div class="zavrnjeni-seznam" data-testid="zavrnjeni">
      ${zapisi.map(z => {
        const sklep = { tip: z.tip, streznik: z.tip === "streznik" ? { result: z.streznik } : undefined, cas: z.prvic, imetnik: z.imetnik };
        const [naslovZ] = besedilaSklepa(sklep);
        const dog = vec && z.dogodek !== null ? ms.aktivni.find(e => e.id === z.dogodek) : null;
        const prvic = z.prvic ? t("First scanned at {cas}", { cas: uraMinute(new Date(z.prvic)) }) : "";
        const dan = oblikovalec("dan").format(new Date(z.cas));
        return html`<div class="skener-konflikt" key=${z.id} data-testid="zavrnjen">
          <span class="kv-besedilo">
            <strong>${naslovZ}</strong>
            ${z.tip === "streznik" ? html`<span>${razlogRezultata(z.streznik)}</span>` : null}
            <span>${[dan !== danes ? dan : "", uraMinute(new Date(z.cas)), prvic, z.serial ? z.serial.slice(0, 8).toUpperCase() : "", z.imetnik, dog ? (dog.title || t("Event {n}", { n: dog.id })) : ""].filter(Boolean).join(" · ")}</span>
          </span>
        </div>`;
      })}
    </div>`;
  }
  return html`<${List} odprt=${odprt} zapri=${zapri} naslov=${t("Refused scans")}>${telo}<//>`;
}

/* Konflikti: gost spusten s tega telefona, streznik pa se ne strinja (viden tudi, ko dogodka ni vec). */
function Konflikti({ ms, motor }) {
  if (!ms.konflikti.length) return null;
  return html`<section class="skener-konflikti" id="skener-konflikti" tabindex="-1" role="alert" data-testid="konflikti">
    <div class="skener-konflikti-glava"><${Ikona} ime="circle-alert" velikost=${18} />
      <strong>${t("Conflicts: {n}", { n: ms.konflikti.length })}</strong></div>
    <p class="opomba">${t("These guests were let in from this phone, but the server disagrees - for example another phone scanned the same ticket first.")}</p>
    ${ms.konflikti.slice(0, 20).map(k => html`<div class="skener-konflikt" key=${k.id}>
      <span class="kv-besedilo">
        <strong class="mono">${k.serial.slice(0, 8).toUpperCase()}${k.imetnik ? " · " + k.imetnik : ""}</strong>
        <span>${t(RAZLOG_KONFLIKTA[k.rezultat] || "Code rejected by the server")} · ${t("Scanned at {cas}", { cas: uraMinute(new Date(k.scanned_at)) })}${k.rezultat === "already_used" && k.used_at_streznik ? " · " + t("Server: {cas}", { cas: uraMinute(new Date(k.used_at_streznik)) }) : ""}</span>
      </span>
      <button type="button" class="gumb-siv majhen" onClick=${() => motor.potrdiKonflikt(k.id)}>${t("Got it")}</button>
    </div>`)}
  </section>`;
}

/* ---------- kamera in rezultat (vsaj en aktiven dogodek) ---------- */

function SkenerDogodkov({ motor, ms, zdaj, rezerva }) {
  const video = useRef(null);
  // faza: prosim | dela | zavrnjeno | ni-kamere | ni-podpore | ni-bralnika | napaka
  const [faza, setFaza] = useState("prosim");
  const [poskus, setPoskus] = useState(0);
  const [preverjam, setPreverjam] = useState(false);
  const [pogled, setPogled] = useState({ kartica: null, zadnjaZelena: null, namig: "" });   // kartica, »Last let in« in namig iz sken/zadrzek.js (A v2/v3, #444)
  const [sek, setSek] = useState(Date.now());   // »N s ago« se osvezuje vsako sekundo
  useEffect(() => { const id = setInterval(() => setSek(Date.now()), 1000); return () => clearInterval(id); }, []);
  const [zavrnjeniOdprt, setZavrnjeniOdprt] = useState(false);   // list "Refused scans" (B3)
  // Stanje, ki ga bere zanka branja (ne sme cakati na izris). zaslon = pravila A v2 (prisotnost kode, ponovni pojav, kartica);
  // pavza = odprt list nad skenerjem (S4): kode se ne odlocajo, okvirji se berejo naprej.
  const zanka = useRef({ zaseden: false, zaslon: ustvariZaslon({ izidZZamikom: true }) });
  const pavzaRef = useRef(false);
  pavzaRef.current = zavrnjeniOdprt;

  useEffect(() => {
    // zagon: vsak zagon kamere dobi svojo stevilko; ustavi() jo poveca, zato zamujen getUserMedia/zanka starega
    // zagona ve, da ne velja vec (dva toka hkrati, kamera prizgana po odhodu - QA).
    let zivo = true, tok = null, casovnik = 0, bralnik = null, budnost = null, zagon = 0;
    zanka.current = { zaseden: false, zaslon: ustvariZaslon({ izidZZamikom: true }) };
    setPogled({ kartica: null, zadnjaZelena: null, namig: "" }); setPreverjam(false);
    // Pogled (kartica, »Previous«, namig) se osvezi po vsaki odlocitvi in ob uri (skrivanje po pravilih); setPogled samo ob spremembi.
    const osveziPogled = () => {
      const p = zanka.current.zaslon.tik(Date.now());
      setPogled(prej => (prej.kartica === p.kartica && prej.zadnjaZelena === p.zadnjaZelena && prej.namig === p.namig ? prej : { kartica: p.kartica, zadnjaZelena: p.zadnjaZelena, namig: p.namig }));
    };
    const uraPogleda = setInterval(osveziPogled, 150);

    const ustavi = () => {
      zagon++;
      clearTimeout(casovnik);
      if (tok) tok.getTracks().forEach(s => s.stop());
      tok = null;
      if (video.current) video.current.srcObject = null;
      if (budnost) budnost.release().catch(() => {});
      budnost = null;
      if (bralnik) bralnik.ustavi();
      bralnik = null;
    };

    const vibriraj = zelena => {
      // Chrome zavrne vibriranje (in zapise napako v konzolo), dokler uporabnik ni nikoli tapnil strani.
      try { if (navigator.vibrate && (!navigator.userActivation || navigator.userActivation.hasBeenActive)) navigator.vibrate(zelena ? 80 : [60, 60, 60]); } catch { /* brez */ }
    };
    /* Sklep brez motorja (ponovni pojav, ista koda dvakrat): pogled + vibracija PRED zapisom zavrnitve, ki je v try (S1). */
    const zavrni = (koda, sklep, steje) => {
      osveziPogled(); vibriraj(false);
      if (steje) { try { motor.zabeleziZavrnitev(sklep, koda); } catch { /* zapis zavrnitve ne sme podreti skenerja */ } }
    };

    /* Koda gre v motor. NI await-ana iz zanke branja (S2): zanka bere okvirje naprej in osvezuje prisotnost kod, odloci se nobena. */
    async function izvediMotor(koda) {
      const z = zanka.current;
      z.zaseden = true;
      // Lokalno preverjanje je takojsnje; vrtavka samo, ce se motor ustavi pri streznikovi poti (koda v1).
      const vrtavka = setTimeout(() => { if (zivo) setPreverjam(true); }, 350);
      try {
        const s = await motor.sken(koda);
        if (!zivo || s.neviden) { z.zaslon.prekini(); return; }   // neviden: zaslon je ugasnil med cakanjem (S8)
        const pokazano = z.zaslon.odlocena(koda, Date.now(), { barva: barvaOdlocitve(s), imetnik: s.imetnik || "", dolga: !!(s.ticket && (s.ticket.is_vip === true || s.ticket.is_guest_list === true)), sklep: s });
        osveziPogled();   // najprej kartica in vibracija, sele nato zapisi (v try)
        // »PREVIOUS GUEST: LET IN« je brez vibracije: zelena bi veljala za novega gosta, zavrnitvena zanj ni.
        if (!(pokazano && pokazano.kaj === "prejsnji" && pokazano.barva === "rumena")) vibriraj(pokazano ? pokazano.barva === "zelena" : s.barva === "zelena");
        try { motor.zabeleziStreznikVstop(s); } catch { /* brez */ }   // zelena, ki jo je dal streznik (koda v1): steje v "N in", dokler je seznam ne dobi
        try { motor.zabeleziZavrnitev(s, koda); } catch { /* brez */ }  // rdeca: zapis na telefonu (B2); samo razlog, cas, dogodek, serial, ime - ne koda
      } catch { z.zaslon.prekini(); }
      finally {
        clearTimeout(vrtavka);
        z.zaseden = false;
        if (zivo) setPreverjam(false);
      }
    }

    /* Eno branje: pravila A v2 (sken/zadrzek.js) odlocijo, kaj z zadetki v okvirju. Predolg niz ni vstopnica (tuj QR, npr. plakat) - se ne posilja. */
    function obravnavaj(kode, trajanje) {
      const z = zanka.current;
      const a = z.zaslon.okvir((kode || []).filter(k => k.length <= 2000), Date.now(), { zaseden: z.zaseden, pavza: pavzaRef.current, trajanje });
      if (a.tip === "motor") izvediMotor(a.koda);
      else if (a.tip === "ista-zelena") zavrni(a.koda, a.sklep, true);
      else if (a.tip === "dvakrat") zavrni(a.koda, a.sklep, true);   // SAME TICKET TWICE: steje v refused enkrat na predstavitev (sled poskusa); koda NI zapisana kot rdeca
      else if (a.tip === "znova-rdeca") zavrni(a.koda, a.sklep, false);   // ista rdeca znova: ne steje
      else if (a.tip === "ena-oseba-vrnitev") { osveziPogled(); vibriraj(false); }   // S3
      else osveziPogled();
    }

    async function beri(moj) {
      if (!zivo || !tok || moj !== zagon) return;
      const v = video.current;
      if (v && v.readyState >= 2) {
        // Trajanje branja (jsQR ~0,3-1 s) pove pravilom, kaj je vrzel in kaj zastoj (A v3); izjema ali readyState < 2 = branja ni (zastoj > 1 s).
        try { const t0 = performance.now(); const kode = await bralnik.beri(v); if (moj !== zagon) return; obravnavaj(kode, performance.now() - t0); }
        catch (e) { if (e && e.brezBralnika && zivo && moj === zagon) { ustavi(); setFaza("ni-bralnika"); return; } /* sicer posamezen okvir */ }
      }
      if (zivo && tok && moj === zagon) casovnik = setTimeout(() => beri(moj), PREMOR);
    }

    /* Zaslon ne sme ugasniti: sistem lahko zaklep sprosti tudi, ko je stran vidna (npr. varcevanje z baterijo) - zahtevamo ga znova
       (najvec 1x na 5 s, da zavrnitev ne naredi zanke). */
    async function drziBudnost(moj) {
      try {
        if (!navigator.wakeLock) return;
        const l = await navigator.wakeLock.request("screen");
        if (!zivo || moj !== zagon) { l.release().catch(() => {}); return; }
        budnost = l;
        const od = performance.now();
        l.addEventListener?.("release", () => {
          if (budnost !== l) return;
          budnost = null;
          setTimeout(() => { if (zivo && moj === zagon && !budnost && document.visibilityState === "visible") drziBudnost(moj); }, Math.max(0, 5000 - (performance.now() - od)));
        });
      } catch { /* brez */ }
    }

    async function zacni() {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { setFaza("ni-podpore"); return; }
      ustavi();
      const moj = zagon;
      setFaza("prosim");
      try {
        const [t0, b] = await Promise.all([
          navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } } }),
          ustvariBralnik()
        ]);
        if (!zivo || moj !== zagon || document.visibilityState === "hidden") { t0.getTracks().forEach(s => s.stop()); return; }
        tok = t0; bralnik = b;
        const v = video.current;
        v.srcObject = tok;
        await v.play().catch(() => {});
        if (moj !== zagon) return;
        setFaza("dela");
        drziBudnost(moj);
        beri(moj);
      } catch (e) {
        if (!zivo || moj !== zagon) return;
        const ime = e && e.name;
        setFaza(ime === "NotAllowedError" || ime === "SecurityError" ? "zavrnjeno"
          : ime === "NotFoundError" || ime === "OverconstrainedError" ? "ni-kamere" : "napaka");
      }
    }

    // Telefon v zepu / drug zavihek: kamero ugasnemo in ob vrnitvi znova prizgemo.
    const vidnost = () => {
      if (document.visibilityState === "hidden") ustavi();
      else if (!tok) zacni();
    };
    document.addEventListener("visibilitychange", vidnost);
    // Pozna zavrnitev (P7): kartica tega skena postane rdeca; sicer ostane znacka "Conflicts" v statusni vrstici.
    // (?. = mesanica s starim motor.js / zadrzek.js iz predpomnilnika: ostane staro vedenje.)
    const odjavi = motor.obKonfliktu?.(k => {
      const sklep = { tip: "streznik", barva: "rdeca", streznik: { result: k.rezultat, used_at: k.used_at }, ticket: null, imetnik: k.imetnik };
      if (!zanka.current.zaslon.pozna?.(k.qr, Date.now(), { sklep, imetnik: k.imetnik, skenCas: k.skenCas })) return;
      osveziPogled(); vibriraj(false);
    });
    zacni();
    return () => { if (odjavi) odjavi(); zivo = false; clearInterval(uraPogleda); document.removeEventListener("visibilitychange", vidnost); ustavi(); };
  }, [poskus, motor]);

  // Kartica ostane po pravilih A v2 (sken/zadrzek.js tik): zelena, dokler je koda prisotna (1,5-4 s, VIP / guest list do 6 s), rdeca >= 6 s
  // in dokler je koda prisotna. Dotik kartice (ali gumb Close) jo zapre takoj.
  const zapriKartico = () => { zanka.current.zaslon.zapri(); setPogled(zanka.current.zaslon.tik(Date.now())); };
  const kartica = pogled.kartica, zelena = pogled.zadnjaZelena;
  const rezultat = kartica ? kartica.sklep : null;
  // Besedilo kartice (aria-live) se po izrisu ne spreminja: »N s ago« velja ob odlocitvi (S10), sicer ga bralnik zaslona bere vsako sekundo.
  const [naslovR, opisR] = useMemo(() => (rezultat ? besedilaSklepa(rezultat) : ["", ""]), [kartica]);
  // »Last let in: imetnik · VIP/miza · HH:MM:SS (N s ago)« pri stevcih (A v3 3): brez besede sodbe, do naslednje zelene odlocitve.
  const tipZ = zelena && zelena.sklep && zelena.sklep.ticket;
  const zadnjaVrstica = zelena ? t("Last let in: {kaj}", { kaj: [zelena.imetnik, tipZ && tipZ.is_vip ? (tipZ.table_label ? "VIP " + tipZ.table_label : "VIP") : "", tipZ && tipZ.is_guest_list ? t("Guest list") : "",
    uraSekunde(new Date(zelena.od)) + " (" + kajPrej(zelena.od, sek) + ")"].filter(Boolean).join(" · ") }) : "";
  // Kartica v 6 s po rdeci: »Previous scan: REFUSED (razlog) N s ago« (A v3 8).
  const prejRdeca = kartica && kartica.prejRdeca ? t("Previous scan: REFUSED ({razlog}) {ago}", { razlog: besedilaSklepa(kartica.prejRdeca.sklep || { tip: "" })[0], ago: kajPrej(kartica.prejRdeca.od, kartica.od) }) : "";
  const namigBesedilo = pogled.namig === "pavza" ? t("Scanning paused") : t("Point the camera at the ticket's QR code");

  return html`<div class="zaslon skener-zaslon">
    <${GlavaNazaj} naslov=${t("Scan tickets")} rezerva=${rezerva} />
    <div class="skener-glava">
      <div class="skener-dogodek"><${GlavaDogodkov} aktivni=${ms.aktivni} /></div>
      <${StatusVrstica} ms=${ms} motor=${motor} zdaj=${zdaj} />
    </div>
    <${UraOpozorilo} ms=${ms} />
    <div class="skener">
      <video ref=${video} class=${"skener-video" + (faza === "dela" ? "" : " skrito-video")} playsinline muted autoplay aria-hidden="true"></video>
      ${faza === "dela" ? html`<div class="skener-plast" aria-hidden="true">
        <span class="skener-namig">${namigBesedilo}</span>
        <span class="skener-okvir"></span>
      </div>` : null}
      ${faza === "prosim" ? html`<div class="skener-stanje"><span class="vrtavka" aria-hidden="true"></span>
        <span>${t("Asking for camera access…")}</span></div>` : null}
      ${faza !== "dela" && faza !== "prosim" ? html`<div class="skener-stanje" role="alert">
        <${Ikona} ime="camera" velikost=${40} razred="modra" />
        <strong>${faza === "zavrnjeno" ? t("Camera access is off")
          : faza === "ni-kamere" ? t("No camera found")
          : faza === "ni-podpore" ? t("This browser cannot use the camera")
          : faza === "ni-bralnika" ? t("The code reader could not start")
          : t("The camera could not start")}</strong>
        <span>${faza === "zavrnjeno" ? t("Allow the camera for outly.si in your browser settings to scan tickets at the door.")
          : faza === "ni-podpore" ? t("Open outly.si/app in Chrome or Safari to scan tickets.")
          : faza === "ni-bralnika" ? t("Tickets cannot be read right now. Check the connection and try again.")
          : t("Close other apps that use the camera and try again.")}</span>
        <button type="button" class="gumb-siv majhen" onClick=${() => setPoskus(p => p + 1)}>${t("Try again")}</button>
      </div>` : null}
      <div class="skener-rezultat-mesto" aria-live="assertive" data-razlicica=${RAZLICICA_MOTORJA + "." + RAZLICICA_ZASLONA}>
        ${preverjam ? html`<div class="skener-rezultat"><span class="vrtavka" aria-hidden="true"></span><span>${t("Checking…")}</span></div>` : null}
        ${!preverjam && rezultat ? html`<div class=${"skener-rezultat " + (rezultat.barva === "zelena" ? "ok" : rezultat.barva === "rumena" ? "opozorilo" : "ne") + " nova"} data-testid="rezultat" data-tip=${rezultat.tip} data-kaj=${kartica.kaj} key=${kartica.od} onClick=${zapriKartico}>
          <${Ikona} ime=${rezultat.barva === "zelena" ? "circle-check" : rezultat.barva === "rumena" ? "circle-alert" : "circle-x"} velikost=${34} />
          <div class="kv-besedilo">
            <strong>${naslovR}</strong>
            ${opisR ? html`<span>${opisR}</span>` : null}
            <span class="skener-ura" data-testid="ura-odlocitve">${uraSekunde(new Date(kartica.od)) + (kartica.kaj === "znova" ? " · " + t("Shown again") : "")}</span>
            ${prejRdeca ? html`<span class="skener-prejsnji-sken" data-testid="prejsnji-sken">${prejRdeca}</span>` : null}
          </div>
          <button type="button" class="krog-gumb majhen skener-zapri" onClick=${e => { e.stopPropagation(); zapriKartico(); }} aria-label=${t("Close")}><${Ikona} ime="x" velikost=${16} /></button>
          ${rezultat.ticket && rezultat.ticket.is_vip === true ? html`<div class="skener-vip"><${VipVrstica} v=${rezultat.ticket} velika=${true} /></div>` : null}
          ${rezultat.ticket && rezultat.ticket.is_guest_list === true ? html`<div class="skener-vip"><${OznakaGuestList} v=${rezultat.ticket} skener=${true} /></div>` : null}
        </div>` : null}
      </div>
    </div>

    ${zelena ? html`<p class="skener-zadnja" data-testid="zadnja-zelena">${zadnjaVrstica}</p>` : null}
    <div class="skener-stevci" aria-live="polite">
      <span class="zelena-besedilo" data-testid="stevec-noter">${t("{n} in", { n: ms.vstopilo })}</span>
      <button type="button" class="rdeca-besedilo stevec-gumb" data-testid="stevec-zavrnjenih" aria-haspopup="dialog" onClick=${() => setZavrnjeniOdprt(true)}>${t("{n} refused", { n: ms.zavrnjenih || 0 })}</button>
    </div>
    <${ZavrnjeniList} odprt=${zavrnjeniOdprt} zapri=${() => setZavrnjeniOdprt(false)} ms=${ms} />
    ${ms.preverjanje === "ni" ? html`<p class="opomba-okvir"><${Ikona} ime="info" velikost=${16} /><span>${t("This browser cannot check codes without the server. Scanning works only with a connection - use a newer Chrome, Safari or Firefox.")}</span></p>` : null}
    ${ms.pripravljen && !ms.imaKljuc && ms.preverjanje !== "ni" ? html`<p class="opomba-okvir"><${Ikona} ime="info" velikost=${16} /><span>${t("The check key is not on this phone yet. Codes are checked by the server until it is downloaded.")}</span></p>` : null}
    ${ms.pripravljen && ms.seznamManjka.length ? html`<p class="opomba-okvir" data-testid="manjka-seznam"><${Ikona} ime="info" velikost=${16} /><span>${ms.seznamManjka.length === 1
      ? t("The ticket list for {naslov} is not on this phone yet. Codes are checked by signature only until it is downloaded.", { naslov: ms.seznamManjka[0].title || t("Event {n}", { n: ms.seznamManjka[0].id }) })
      : t("The ticket lists for {naslovi} are not on this phone yet. Codes are checked by signature only until they are downloaded.", { naslovi: ms.seznamManjka.map(e => e.title || t("Event {n}", { n: e.id })).join(", ") })}</span></p>` : null}
    ${ms.nacinShrambe === "pomnilnik" || ms.shranjevanjeNapaka ? html`<p class="opomba-okvir ne" role="alert"><${Ikona} ime="circle-alert" velikost=${16} /><span>${t("This phone cannot save scans. If you close or reload this page, scans that are still waiting are lost.")}</span></p>` : null}
    ${ms.napakaSinh ? html`<p class="opomba-okvir ne" id="skener-neposlano" tabindex="-1" role="alert"><${Ikona} ime="circle-alert" velikost=${16} /><span>${t("Could not send scans: {napaka}", { napaka: ms.napakaSinh })}</span></p>` : null}
    ${ms.napakaSeznama ? html`<p class="opomba-okvir ne" role="alert"><${Ikona} ime="circle-alert" velikost=${16} /><span>${t("Could not download the ticket list: {napaka}", { napaka: ms.napakaSeznama })}</span></p>` : null}

    <${Konflikti} ms=${ms} motor=${motor} />
  </div>`;
}

