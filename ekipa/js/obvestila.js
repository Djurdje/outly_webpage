/* Obvestila ekipe: zvoncek (GET /workspace/notifications) in potisna obvestila na tej napravi (Web Push, /sw.js). Backend: workspace_obvestila.js, I76.
   iPhone/iPad: push dela samo, ce je stran dodana na zacetni zaslon (iOS 16.4+), zato tam najprej pokazemo navodila.
   Star backend brez teh poti (404): zvoncka in kartice ni. */
import { html, useEffect, useRef, useState } from "./lib.js?v=fe9e414a77";
import { koda, send, sporocilo } from "./api.js?v=fe9e414a77";
import { seja } from "./seja.js?v=fe9e414a77";
import { Glava, Ikona, Nalaganje, Napaka, Prazno } from "./ui.js?v=fe9e414a77";
import { idPoti, napisCasa, napisRoka } from "./delo.js?v=fe9e414a77";

const NASLOVI = { assigned: "Nova naloga zate", comment: "Nov komentar", submission: "Oddano delo", note: "Opomba vodje", review: "Naloga čaka na pregled", done: "Naloga je narejena", due: "Bliža se rok" };
const naslov = n => (n.kind === "due" && napisRoka(n.due_date) ? "Rok: " + napisRoka(n.due_date) : NASLOVI[n.kind] || "Obvestilo");
const IKONE_VRST = { assigned: "user", comment: "message", submission: "inbox", note: "flag", review: "circle-check", done: "check", due: "calendar" };
const OSVEZI_MS = 60000;
const PREVERI_NAPRAVO_MS = 3600000;   // telefon stran pogosto samo prikaze iz ozadja, brez novega nalaganja: takrat napravo prijavimo najvec enkrat na uro
const KLJUC_ZELJE = "ekipa-obvestila";   // id uporabnika, ki je na tej napravi vklopil obvestila (po ponovni prijavi ISTEGA uporabnika se vklopijo sama)

const iOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const namescena = () => navigator.standalone === true || window.matchMedia("(display-mode: standalone)").matches;
const podprto = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

/* ---------- trgovina ---------- */
const ZACETEK = { naVoljo: false, seznam: null, neprebranih: 0, napaka: null, kljuc: undefined, vklopljena: false, tece: false, napakaPush: "", najava: "", namestitev: null };
let st = ZACETEK;
const poslusalci = new Set();
const nastavi = d => { st = { ...st, ...d }; poslusalci.forEach(f => f()); };
export function useObvestila() {
  const [, osvezi] = useState(0);
  useEffect(() => { const f = () => osvezi(n => n + 1); poslusalci.add(f); f(); return () => poslusalci.delete(f); }, []);
  return st;
}
export function useVidna() {
  const [v, set] = useState(document.visibilityState === "visible");
  useEffect(() => { const f = () => set(document.visibilityState === "visible"); document.addEventListener("visibilitychange", f); f(); return () => document.removeEventListener("visibilitychange", f); }, []);
  return v;
}
/* Chrome/Edge/Android ponudijo namestitev s tem dogodkom (pride lahko pred prijavo). */
window.addEventListener("beforeinstallprompt", ev => { ev.preventDefault(); nastavi({ namestitev: ev }); });
window.addEventListener("appinstalled", () => nastavi({ namestitev: null }));

function znackaAplikacije(n) {
  try { const p = n ? navigator.setAppBadge && navigator.setAppBadge(n) : navigator.clearAppBadge && navigator.clearAppBadge(); if (p && p.catch) p.catch(() => {}); } catch { /* ni podprto */ }
}

/* ---------- zvoncek ---------- */
let zaporedje = 0;   // zakasnel odgovor ne povozi novejsega stanja
export async function osveziObvestila() {
  const z = ++zaporedje;
  try {
    const r = await send("/workspace/notifications");
    if (z !== zaporedje) return;
    nastavi({ naVoljo: true, seznam: Array.isArray(r.notifications) ? r.notifications : [], neprebranih: Number(r.unread) || 0, napaka: null });
    znackaAplikacije(st.neprebranih);
  } catch (e) { if (z === zaporedje) nastavi(e.status === 404 ? { seznam: [] } : { napaka: e }); }
}
async function preberi(body, ujema) {
  const prej = st.seznam || [];
  const z = ++zaporedje;   // vmes odjava ali novejsi seznam: ta odgovor (tudi napaka) ne sme vec nastaviti nicesar
  nastavi({ seznam: prej.map(n => (ujema(n) ? { ...n, read: true } : n)) });
  try { const r = await send("/workspace/notifications/read", { method: "POST", body }); if (z !== zaporedje) return false; nastavi({ neprebranih: Number(r.unread) || 0 }); znackaAplikacije(st.neprebranih); return true; }
  catch { if (z === zaporedje) nastavi({ seznam: prej }); return false; }   // brez takojsnjega klica: osvezi se ob vrnitvi na stran ali v minuti
}
/** Naloga je odprta: njena obvestila so prebrana. */
export function preberiNalogo(id) {
  const ujema = n => !n.read && String(n.task.id) === String(id);
  if ((st.seznam || []).some(ujema)) preberi({ task_id: Number(id) }, ujema);
}
const preberiVse = async () => { const n = st.seznam && st.seznam[0]; if (n && await preberi({ up_to_id: n.id }, () => true)) nastavi({ najava: "Vsa obvestila so prebrana." }); };

/* ---------- potisna obvestila na tej napravi ---------- */
const vBajte = b => Uint8Array.from(atob(b.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
const istiKljuc = (s, kljuc) => { const k = s.options && s.options.applicationServerKey; if (!k) return true; const a = new Uint8Array(k), b = vBajte(kljuc); return a.length === b.length && a.every((x, i) => x === b[i]); };
const zelja = { beri: () => { try { return localStorage.getItem(KLJUC_ZELJE); } catch { return null; } }, pisi: v => { try { if (v) localStorage.setItem(KLJUC_ZELJE, v); else localStorage.removeItem(KLJUC_ZELJE); } catch { /* shramba ni na voljo */ } } };
const mojId = () => { const me = seja.get().me; return me && me.id != null ? String(me.id) : ""; };

/* Lokalni izklop (brez streznika): narocnina in ze prikazana obvestila te naprave. Nikoli ne vrze. */
let ugasanje = Promise.resolve();
export function ugasniNapravo() {
  ugasanje = (async () => {
    try {
      const reg = "serviceWorker" in navigator && await navigator.serviceWorker.getRegistration("/");
      if (!reg) return null;
      if (reg.getNotifications) (await reg.getNotifications()).forEach(n => n.close());
      const s = reg.pushManager && await reg.pushManager.getSubscription();
      if (!s) return null;
      const endpoint = s.endpoint;
      await s.unsubscribe();
      return endpoint;
    } catch { return null; }
  })();
  return ugasanje;
}
/* Ena prijava naprave naenkrat: samodejna (odprtje strani) in klik »Vklopi« bi sicer druga drugi zavrgli pravkar narejen naslov. */
let prijava = Promise.resolve();
let izklopov = 0;   // »Izklopi« med prijavo, ki se tece: prijava ga ne sme razveljaviti
const prijaviNapravo = kljuc => {
  const uid = mojId(), n = izklopov, velja = () => !!uid && mojId() === uid && n === izklopov;
  const p = prijava.then(() => prijavi(kljuc, uid, velja)); prijava = p.catch(() => {}); return p;
};
async function prijavi(kljuc, uid, velja) {
  await Promise.race([ugasanje, new Promise(r => setTimeout(r, 2000))]);   // odjava prejsnjega uporabnika naj se konca prej
  await navigator.serviceWorker.register("/sw.js");   // brez registracije `ready` nikoli ne odgovori
  const reg = await navigator.serviceWorker.ready;
  let s = await reg.pushManager.getSubscription();
  if (s && !istiKljuc(s, kljuc)) { await s.unsubscribe(); s = null; }   // kljuc na strezniku je zamenjan
  for (let nova = !s; ; nova = true) {
    if (!velja()) { if (s) await s.unsubscribe(); throw new Error("preklicano"); }   // odjava ali izklop med prijavo naprave
    if (!s) s = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: vBajte(kljuc) });
    const j = s.toJSON();
    if (!velja()) { await s.unsubscribe(); throw new Error("preklicano"); }
    try { await send("/workspace/push/subscriptions", { method: "POST", body: { endpoint: j.endpoint, keys: { p256dh: j.keys.p256dh, auth: j.keys.auth } } }); break; }
    catch (e) {
      if (koda(e) !== "subscription_gone") throw e;
      // Apple/Google naslova ne pozna vec, brskalnik pa ga se vedno vraca: zavrzemo ga in enkrat naredimo novega.
      await s.unsubscribe(); s = null;
      if (nova) throw new Error("mrtva naprava");
    }
  }
  if (!velja()) { await s.unsubscribe(); throw new Error("preklicano"); }
  zelja.pisi(uid);
}
let zadnjaPriprava = 0, ponovi = false;   // ponovi = streznik ali omrezje ni delalo: poskusi ze ob naslednji vrnitvi na stran, ne sele cez uro
const zacasna = e => !!e && (e.status < 0 || e.status >= 500);
async function pripravi() {
  zadnjaPriprava = Date.now(); ponovi = false;
  if (zelja.beri() !== mojId()) await ugasniNapravo();   // narocnina drugega uporabnika (npr. seja je potekla, ko stran ni bila odprta)
  let kljuc = null;
  try { kljuc = (await send("/workspace/push")).public_key || null; } catch (e) { ponovi = zacasna(e); nastavi({ kljuc: st.kljuc || null }); return; }   // ze znan kljuc ostane
  nastavi({ kljuc });
  if (!kljuc || !podprto()) return;
  try {
    if (Notification.permission !== "granted" || zelja.beri() !== mojId()) { nastavi({ vklopljena: false }); return; }   // dovoljenje odvzeto v nastavitvah ali izklop v drugem zavihku
    await prijaviNapravo(kljuc);   // ob vsakem odprtju: naslov naprave se lahko zamenja, streznik ga tako vedno pozna
    nastavi({ vklopljena: true, napakaPush: "" });
  } catch (e) {
    if (e && e.status) ponovi = zacasna(e);   // odgovor streznika ali omrezje: naprave to ne razveljavi
    else nastavi({ vklopljena: false });      // naprava nima veljavnega naslova: kartica ponudi rocni vklop
  }
}
async function vklopi() {
  if (st.tece) return;
  const uid = mojId(), n = izklopov;
  nastavi({ tece: true, napakaPush: "" });
  try {
    const d = await Notification.requestPermission();   // mora biti neposredno v kliku (iOS)
    if (d === "granted") { await prijaviNapravo(st.kljuc); nastavi({ vklopljena: true, najava: "Obvestila so vklopljena." }); }
    else if (d === "default") nastavi({ napakaPush: "Dovoljenje ni bilo potrjeno. Tapni znova in izberi »Dovoli«." });
  } catch (e) { if (mojId() !== uid) return; if (n === izklopov) nastavi({ napakaPush: e && e.status ? sporocilo(e) : "Obvestil ni bilo mogoče vklopiti. Poskusi znova." }); }
  nastavi({ tece: false });
}
/** Izklop na tej napravi (gumb Izklopi in odjava). Najprej v brskalniku (deluje tudi brez streznika), nato vrstica na strezniku. */
export async function izklopi({ ohraniZeljo = false } = {}) {
  izklopov++;
  if (!ohraniZeljo) zelja.pisi(null);
  nastavi({ vklopljena: false, najava: ohraniZeljo ? "" : "Obvestila so izklopljena." });
  try {
    const endpoint = await ugasniNapravo();
    if (endpoint) await send("/workspace/push/unsubscribe", { method: "POST", body: { endpoint } });
  } catch { /* streznik napravo pobrise sam ob naslednjem posiljanju (410) */ }
}
export function pobrisiObvestila() { zaporedje++; nastavi({ ...ZACETEK, namestitev: st.namestitev }); znackaAplikacije(0); }

/* Klik na obvestilo: poslusamo ze od nalozitve modula, da pot pocaka tudi na prijavo ali pocasen zagon. */
if ("serviceWorker" in navigator) navigator.serviceWorker.addEventListener("message", ev => {
  const d = ev.data || {};
  if (d.tip === "odpri" && /^#\/(naloga\/\d+|obvestila)$/.test(d.pot)) location.hash = d.pot;
});

/** Klice jo Lupina (prijavljen clan ekipe): prvi prenos, osvezevanje ob vrnitvi na stran in vsako minuto, sporocila service workerja. */
export function useZvoncek() {
  useEffect(() => {
    osveziObvestila(); pripravi();
    const vidna = vrnitev => {
      if (document.visibilityState !== "visible") return;
      osveziObvestila();
      if (!st.tece && (Date.now() - zadnjaPriprava > PREVERI_NAPRAVO_MS || (vrnitev && ponovi))) pripravi();
    };
    const casovnik = setInterval(vidna, OSVEZI_MS, false);
    const obVrnitvi = () => vidna(true);
    const sporociloSW = () => osveziObvestila();   // »obvestilo« (nov push) in »odpri« (klik)
    document.addEventListener("visibilitychange", obVrnitvi);
    if ("serviceWorker" in navigator) navigator.serviceWorker.addEventListener("message", sporociloSW);
    return () => { clearInterval(casovnik); document.removeEventListener("visibilitychange", obVrnitvi); if ("serviceWorker" in navigator) navigator.serviceWorker.removeEventListener("message", sporociloSW); };
  }, []);
}

/* ---------- prikaz ---------- */
export const Stevec = ({ n }) => (n ? html`<span class="ob-stevec"><span aria-hidden="true">${n > 99 ? "99+" : n}</span><span class="skrito">Neprebranih: ${n}</span></span>` : null);

/** Vabilo pod Mojimi nalogami, dokler na tej napravi obvestila niso vklopljena (in jih je mogoce vklopiti). */
export function PovezavaObvestil() {
  const o = useObvestila();
  const lahko = iOS && !namescena() ? true : podprto() && Notification.permission !== "denied";
  if (!o.naVoljo || !o.kljuc || o.vklopljena || !lahko) return null;
  return html`<a class="dp-razdelek" href="#/obvestila"><${Ikona} ime="bell" velikost=${20} razred="utisano" />
    <span class="kv-besedilo"><strong>Vklopi obvestila</strong><span>Telefon ali računalnik te opozori, ko dobiš nalogo.</span></span>
    <${Ikona} ime="chevron-right" velikost=${20} razred="utisano" /></a>`;
}

/* Zgoraj je samo tisto, kar mora uporabnik se narediti; ko je vklopljeno, ostaneta izklop in namestitev tiho na dnu (`dno`). */
function KarticaPush({ fokus, dno }) {
  const o = useObvestila();
  if (o.kljuc === undefined || (!o.kljuc && !o.namestitev)) return null;   // undefined = streznik se ni odgovoril
  const kartica = (naslov, vsebina) => html`<section class="ob-kartica" aria-label=${naslov}><h2>${naslov}</h2>${vsebina}
    ${o.napakaPush ? html`<p class="napaka-besedilo" role="alert">${o.napakaPush}</p>` : null}</section>`;
  const namesti = o.namestitev ? html`<button type="button" class="gumb gumb-tih" onClick=${async () => { const n = o.namestitev; nastavi({ namestitev: null }); fokus(); try { await n.prompt(); } catch { /* zavrnjeno */ } }}>Namesti kot aplikacijo</button>` : null;
  if (dno && !o.vklopljena) return namesti ? kartica("Ekipa kot aplikacija", html`<p class="utisano">Dobiš svojo ikono in cel zaslon.</p><div class="vrsta-gumbov">${namesti}</div>`) : null;
  if (!dno && (o.vklopljena || !o.kljuc)) return null;
  if (o.kljuc && iOS && !namescena()) return kartica("Obvestila na iPhonu", html`<p class="utisano">iPhone pošilja obvestila samo strani, ki je na začetnem zaslonu. Naredi enkrat:</p>
    <ol class="ob-koraki"><li>To stran odpri v Safariju.</li><li>Tapni gumb za deljenje (kvadratek s puščico navzgor). Če ga ne vidiš, najprej tapni tri pikice.</li>
      <li>Izberi »Dodaj na začetni zaslon« (Add to Home Screen).</li><li>Odpri novo ikono »Ekipa« in se prijavi.</li><li>Tam odpri Obvestila in tapni »Vklopi obvestila«.</li></ol>`);
  if (o.kljuc && !podprto()) return kartica("Obvestila tukaj niso na voljo", html`<p class="utisano">${iOS ? "Posodobi iPhone na iOS 16.4 ali novejši." : "Ta brskalnik ne podpira obvestil. Uporabi Chrome, Edge, Firefox ali Safari."}</p>`);
  if (o.vklopljena) return kartica("Obvestila so vklopljena", html`<p class="utisano">Na to napravo prihajajo, tudi ko stran ni odprta.</p>
    <div class="vrsta-gumbov">${namesti}<button type="button" class="gumb gumb-tih" onClick=${() => { izklopi(); fokus(); }}>Izklopi na tej napravi</button></div>`);
  if (Notification.permission === "denied") return kartica("Obvestila so blokirana", html`<p class="utisano">${iOS ? "Dovoli jih v Nastavitve → Obvestila → Ekipa, nato se vrni sem." : "Dovoli jih v nastavitvah brskalnika za ekipa.outly.si (ikona ob naslovu strani), nato osveži stran."}</p>`);
  return kartica("Obvestila na tej napravi", html`<p class="utisano">Izveš takoj, ko dobiš nalogo, opombo ali oddano delo, in dan pred rokom.</p>
    <div class="vrsta-gumbov"><button type="button" class="gumb gumb-glavni" disabled=${o.tece} onClick=${() => vklopi().then(fokus)}>${o.tece ? "Vklapljam …" : "Vklopi obvestila"}</button></div>`);
}

export function Obvestila() {
  const o = useObvestila();
  const seznam = o.seznam || [];
  /* Kliknjen gumb izgine: fokus gre na zaslon, izid se najavi bralniku zaslona. */
  const okvir = useRef(null);
  const fokus = () => { if (okvir.current) okvir.current.focus({ preventScroll: true }); };
  return html`<div class="zaslon ob-zaslon" tabindex="-1" ref=${okvir}>
    <p class="skrito" role="status">${o.najava}</p>
    <${Glava} naslov="Obvestila" />
    <${KarticaPush} fokus=${fokus} />
    ${o.napaka ? html`<${Napaka} besedilo=${sporocilo(o.napaka)} znova=${osveziObvestila} />` : null}
    ${!o.seznam && !o.napaka ? html`<${Nalaganje} />` : null}
    ${o.neprebranih > 1 ? html`<button type="button" class="gumb gumb-tih gumb-levo" onClick=${() => { preberiVse(); fokus(); }}>Označi vse kot prebrano</button>` : null}
    ${seznam.length ? html`<ul class="dp-seznam">${seznam.map(n => html`<li key=${n.id}><a class=${"ob-vrstica" + (n.read ? "" : " neprebrano")} href=${"#/naloga/" + idPoti(n.task.id)}>
        <${Ikona} ime=${IKONE_VRST[n.kind] || "bell"} velikost=${20} razred="utisano" />
        <span class="ob-besedilo"><span class="ob-vrsta">${naslov(n)}${n.read ? null : html`<span class="ob-pika"></span><span class="skrito">Neprebrano</span>`}</span>
          <strong>${n.task.title}</strong>${n.excerpt ? html`<span class="ob-izsek">${n.excerpt}</span>` : null}
          <span class="ob-meta">${[n.actor ? (n.actor.username ? "@" + n.actor.username : "Izbrisan uporabnik") : "", n.section.name, napisCasa(n.created_at)].filter(Boolean).join(" · ")}</span></span></a></li>`)}</ul>`
      : o.seznam ? html`<${Prazno} ikona="bell" naslov="Ni obvestil." besedilo="Tu se pokaže, ko ti kdo dodeli nalogo, doda opombo ali odda delo, in dan pred rokom." />` : null}
    <${KarticaPush} fokus=${fokus} dno />
  </div>`;
}
