/* Obvestila ekipe: zvoncek (GET /workspace/notifications) in potisna obvestila na tej napravi (Web Push, /sw.js). Backend: workspace_obvestila.js, I76.
   iPhone/iPad: push dela samo, ce je stran dodana na zacetni zaslon (iOS 16.4+), zato tam najprej pokazemo navodila.
   Star backend brez teh poti (404): zvoncka in kartice ni. */
import { html, useEffect, useState } from "./lib.js";
import { send, sporocilo } from "./api.js";
import { seja } from "./seja.js";
import { Ikona, Nalaganje, Napaka, Prazno } from "./ui.js";
import { Glava } from "./razdelek.js";
import { idPoti, napisCasa } from "./delo.js";

const NASLOVI = { assigned: "Nova naloga zate", comment: "Nov komentar", submission: "Oddano delo", note: "Opomba vodje", review: "Naloga čaka na pregled", due: "Jutri poteče rok" };
const IKONE_VRST = { assigned: "user", comment: "message", submission: "inbox", note: "flag", review: "circle-check", due: "calendar" };
const OSVEZI_MS = 60000;
const KLJUC_ZELJE = "ekipa-obvestila";   // id uporabnika, ki je na tej napravi vklopil obvestila (po ponovni prijavi ISTEGA uporabnika se vklopijo sama)

const iOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const namescena = () => navigator.standalone === true || window.matchMedia("(display-mode: standalone)").matches;
const podprto = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

/* ---------- trgovina ---------- */
const ZACETEK = { naVoljo: false, seznam: null, neprebranih: 0, napaka: null, kljuc: null, vklopljena: false, tece: false, napakaPush: "", namestitev: null };
let st = ZACETEK;
const poslusalci = new Set();
const nastavi = d => { st = { ...st, ...d }; poslusalci.forEach(f => f()); };
export function useObvestila() {
  const [, osvezi] = useState(0);
  useEffect(() => { const f = () => osvezi(n => n + 1); poslusalci.add(f); f(); return () => poslusalci.delete(f); }, []);
  return st;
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
  } catch (e) { if (z === zaporedje && e.status !== 404) nastavi({ napaka: e }); }
}
async function preberi(body, ujema) {
  const prej = st.seznam || [];
  zaporedje++;
  nastavi({ seznam: prej.map(n => (ujema(n) ? { ...n, read: true } : n)) });
  try { const r = await send("/workspace/notifications/read", { method: "POST", body }); nastavi({ neprebranih: Number(r.unread) || 0 }); znackaAplikacije(st.neprebranih); }
  catch { osveziObvestila(); }
}
/** Naloga je odprta: njena obvestila so prebrana. */
export function preberiNalogo(id) {
  const ujema = n => !n.read && String(n.task.id) === String(id);
  if ((st.seznam || []).some(ujema)) preberi({ task_id: Number(id) }, ujema);
}
const preberiVse = () => { const n = st.seznam && st.seznam[0]; if (n) preberi({ up_to_id: n.id }, () => true); };

/* ---------- potisna obvestila na tej napravi ---------- */
const vBajte = b => Uint8Array.from(atob(b.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
const istiKljuc = (s, kljuc) => { const k = s.options && s.options.applicationServerKey; if (!k) return true; const a = new Uint8Array(k), b = vBajte(kljuc); return a.length === b.length && a.every((x, i) => x === b[i]); };
const zelja = { beri: () => { try { return localStorage.getItem(KLJUC_ZELJE); } catch { return null; } }, pisi: v => { try { if (v) localStorage.setItem(KLJUC_ZELJE, v); else localStorage.removeItem(KLJUC_ZELJE); } catch { /* shramba ni na voljo */ } } };
const mojId = () => { const me = seja.get().me; return me && me.id != null ? String(me.id) : ""; };

async function prijaviNapravo(kljuc) {
  const uid = mojId();
  await navigator.serviceWorker.register("/sw.js");   // brez registracije `ready` nikoli ne odgovori
  const reg = await navigator.serviceWorker.ready;
  let s = await reg.pushManager.getSubscription();
  if (s && !istiKljuc(s, kljuc)) { await s.unsubscribe(); s = null; }   // kljuc na strezniku je zamenjan
  if (!s) s = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: vBajte(kljuc) });
  const j = s.toJSON();
  if (!uid || mojId() !== uid) { await s.unsubscribe(); throw new Error("odjavljen"); }   // odjava med prijavo naprave
  await send("/workspace/push/subscriptions", { method: "POST", body: { endpoint: j.endpoint, keys: { p256dh: j.keys.p256dh, auth: j.keys.auth } } });
  zelja.pisi(uid);
}
async function pripravi() {
  let kljuc = null;
  try { kljuc = (await send("/workspace/push")).public_key || null; } catch { return; }
  nastavi({ kljuc });
  if (!kljuc || !podprto()) return;
  try {
    if (Notification.permission !== "granted" || zelja.beri() !== mojId()) return;
    await prijaviNapravo(kljuc);   // ob vsakem odprtju: naslov naprave se lahko zamenja, streznik ga tako vedno pozna
    nastavi({ vklopljena: true });
  } catch { /* naslednjic; kartica ponudi rocni vklop */ }
}
async function vklopi() {
  if (st.tece) return;
  nastavi({ tece: true, napakaPush: "" });
  try {
    const d = await Notification.requestPermission();   // mora biti neposredno v kliku (iOS)
    if (d === "granted") { await prijaviNapravo(st.kljuc); nastavi({ vklopljena: true }); }
  } catch (e) { nastavi({ napakaPush: e && e.status ? sporocilo(e) : "Obvestil ni bilo mogoče vklopiti. Poskusi znova." }); }
  nastavi({ tece: false });
}
/** Izklop na tej napravi (gumb Izklopi in odjava). Najprej v brskalniku (deluje tudi brez streznika), nato vrstica na strezniku. */
export async function izklopi({ ohraniZeljo = false } = {}) {
  if (!ohraniZeljo) zelja.pisi(null);
  nastavi({ vklopljena: false });
  if (!podprto()) return;
  try {
    const reg = await navigator.serviceWorker.getRegistration("/");
    const s = reg && await reg.pushManager.getSubscription();
    if (!s) return;
    const endpoint = s.endpoint;
    await s.unsubscribe();
    await send("/workspace/push/unsubscribe", { method: "POST", body: { endpoint } });
  } catch { /* streznik napravo pobrise sam ob naslednjem posiljanju (410) */ }
}
export function pobrisiObvestila() { zaporedje++; nastavi({ ...ZACETEK, namestitev: st.namestitev }); znackaAplikacije(0); }

/** Klice jo Lupina (prijavljen clan ekipe): prvi prenos, osvezevanje ob vrnitvi na stran in vsako minuto, sporocila service workerja. */
export function useZvoncek() {
  useEffect(() => {
    osveziObvestila(); pripravi();
    const vidna = () => { if (document.visibilityState === "visible") osveziObvestila(); };
    const casovnik = setInterval(vidna, OSVEZI_MS);
    const sporociloSW = ev => {
      const d = ev.data || {};
      if (d.tip === "obvestilo") osveziObvestila();
      else if (d.tip === "odpri" && /^#\/(naloga\/\d+|obvestila)$/.test(d.pot)) { location.hash = d.pot; osveziObvestila(); }
    };
    document.addEventListener("visibilitychange", vidna);
    if ("serviceWorker" in navigator) navigator.serviceWorker.addEventListener("message", sporociloSW);
    return () => { clearInterval(casovnik); document.removeEventListener("visibilitychange", vidna); if ("serviceWorker" in navigator) navigator.serviceWorker.removeEventListener("message", sporociloSW); };
  }, []);
}

/* ---------- prikaz ---------- */
export const Stevec = ({ n }) => (n ? html`<span class="ob-stevec"><span aria-hidden="true">${n > 99 ? "99+" : n}</span><span class="skrito">Neprebranih: ${n}</span></span>` : null);

/** Povezava na domacem zaslonu (telefon). */
export function PovezavaObvestil() {
  const o = useObvestila();
  if (!o.naVoljo) return null;
  const vklop = o.kljuc && !o.vklopljena;
  return html`<a class="dp-moje" href="#/obvestila">
    <span class="ikona-krog"><${Ikona} ime="bell" velikost=${20} /></span>
    <span class="kv-besedilo"><strong>Obvestila</strong><span>${vklop ? "Vklopi obvestila na tej napravi." : o.neprebranih ? "Imaš neprebrana obvestila." : "Nič novega."}</span></span>
    <${Stevec} n=${o.neprebranih} /><${Ikona} ime="chevron-right" velikost=${16} razred="utisano" />
  </a>`;
}

function KarticaPush() {
  const o = useObvestila();
  if (!o.kljuc) return null;
  const kartica = (naslov, vsebina) => html`<section class="ob-kartica" aria-label="Obvestila na tej napravi"><h2>${naslov}</h2>${vsebina}
    ${o.napakaPush ? html`<p class="napaka-besedilo" role="alert">${o.napakaPush}</p>` : null}</section>`;
  if (iOS && !namescena()) return kartica("Obvestila na iPhonu", html`<p class="utisano">iPhone pošilja obvestila samo strani, ki je na začetnem zaslonu. Naredi enkrat:</p>
    <ol class="ob-koraki"><li>To stran odpri v Safariju.</li><li>Tapni gumb za deljenje (kvadratek s puščico navzgor). Če ga ne vidiš, najprej tapni tri pikice.</li>
      <li>Izberi »Dodaj na začetni zaslon« (Add to Home Screen).</li><li>Odpri novo ikono »Ekipa« in se prijavi.</li><li>Tam odpri Obvestila in tapni »Vklopi obvestila«.</li></ol>`);
  if (!podprto()) return kartica("Obvestila tukaj niso na voljo", html`<p class="utisano">${iOS ? "Posodobi iPhone na iOS 16.4 ali novejši." : "Ta brskalnik ne podpira obvestil. Uporabi Chrome, Edge, Firefox ali Safari."}</p>`);
  const namesti = o.namestitev ? html`<button type="button" class="gumb gumb-sekundarni" onClick=${async () => { const n = o.namestitev; nastavi({ namestitev: null }); try { await n.prompt(); } catch { /* zavrnjeno */ } }}>Namesti kot aplikacijo</button>` : null;
  if (o.vklopljena) return kartica("Obvestila so vklopljena", html`<p class="utisano">Na to napravo prihajajo, tudi ko stran ni odprta.</p>
    <div class="dp-ukrepi">${namesti}<button type="button" class="gumb gumb-tih" onClick=${() => izklopi()}>Izklopi na tej napravi</button></div>`);
  if (Notification.permission === "denied") return kartica("Obvestila so blokirana", html`<p class="utisano">${iOS ? "Dovoli jih v Nastavitve → Obvestila → Ekipa, nato se vrni sem." : "Dovoli jih v nastavitvah brskalnika za ekipa.outly.si (ikona ob naslovu strani), nato osveži stran."}</p>`);
  return kartica("Obvestila na tej napravi", html`<p class="utisano">Izveš takoj, ko dobiš nalogo, opombo ali oddano delo, in dan pred rokom.</p>
    <div class="dp-ukrepi"><button type="button" class="gumb gumb-glavni" disabled=${o.tece} onClick=${vklopi}>${o.tece ? "Vklapljam …" : "Vklopi obvestila"}</button>${namesti}</div>`);
}

export function Obvestila({ sirok }) {
  const o = useObvestila();
  const seznam = o.seznam || [];
  return html`<div class="zaslon naloga">
    <${Glava} naslov="Obvestila" nazaj=${sirok ? null : "#/"} />
    <${KarticaPush} />
    ${o.napaka ? html`<${Napaka} besedilo=${sporocilo(o.napaka)} znova=${osveziObvestila} />` : null}
    ${!o.seznam && !o.napaka ? html`<${Nalaganje} />` : null}
    ${o.neprebranih ? html`<div class="dp-ukrepi"><button type="button" class="gumb gumb-sekundarni majhen" onClick=${preberiVse}><${Ikona} ime="check" velikost=${16} /> Označi vse kot prebrano</button></div>` : null}
    ${seznam.length ? html`<ul class="dp-seznam">${seznam.map(n => html`<li key=${n.id}><a class=${"ob-vrstica" + (n.read ? "" : " neprebrano")} href=${"#/naloga/" + idPoti(n.task.id)}>
        <span class="ikona-krog"><${Ikona} ime=${IKONE_VRST[n.kind] || "bell"} velikost=${18} /></span>
        <span class="ob-besedilo"><span class="ob-vrsta">${NASLOVI[n.kind] || "Obvestilo"}${n.read ? null : html`<span class="ob-pika"></span><span class="skrito">Neprebrano</span>`}</span>
          <strong>${n.task.title}</strong>${n.excerpt ? html`<span class="ob-izsek">${n.excerpt}</span>` : null}
          <span class="ob-meta">${[n.actor ? (n.actor.username ? "@" + n.actor.username : "Izbrisan uporabnik") : "", n.section.name, napisCasa(n.created_at)].filter(Boolean).join(" · ")}</span></span></a></li>`)}</ul>`
      : o.seznam ? html`<${Prazno} ikona="bell" naslov="Ni obvestil." besedilo="Tu se pokaže, ko ti kdo dodeli nalogo, doda opombo ali odda delo, in dan pred rokom." />` : null}
  </div>`;
}
