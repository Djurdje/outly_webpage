/* Pomocniki delovnega prostora (pogodba outly-backend#455). Samo slovenscina. */
import { useEffect, useRef, useState } from "./lib.js?v=30ef62fd93";

export const mnozina = (n, ena, dve, vec) => (n % 100 === 1 ? ena : n % 100 === 2 ? dve : n % 100 === 3 || n % 100 === 4 ? vec[0] : vec[1]);

export const STATUSI = ["todo", "doing", "review", "done"];
const IMENA = { todo: "Za narediti", doing: "V delu", review: "V pregledu", done: "Narejeno" };
export const imeStatusa = s => IMENA[s] || "";

/* Prioriteta (pogodba outly-backend#461): low | normal | high | urgent; manjkajoce ali neznano (star backend) = normal. */
export const PRIORITETE = ["urgent", "high", "normal", "low"];
const IMENA_PRIORITET = { low: "Nizka", normal: "Normalna", high: "Visoka", urgent: "Nujno" };
export const prioriteta = n => { const p = n && n.priority; return Object.prototype.hasOwnProperty.call(IMENA_PRIORITET, p) ? p : "normal"; };
export const imePrioritete = p => IMENA_PRIORITET[p] || IMENA_PRIORITET.normal;
const utezPrioritete = n => PRIORITETE.indexOf(prioriteta(n));
/* Stabilno razvrscanje: nujno najprej (ostalo ohrani vrstni red backenda). */
export const poPrioriteti = naloge => naloge.map((n, i) => [n, i]).sort((a, b) => utezPrioritete(a[0]) - utezPrioritete(b[0]) || a[1] - b[1]).map(x => x[0]);
/* Napredek glavne naloge: { skupaj, narejeno }; manjkajoca polja (star backend) = 0/0. */
export function napredek(n) {
  const skupaj = Math.max(0, Number(n && n.subtasks_total) || 0);
  return { skupaj, narejeno: Math.min(skupaj, Math.max(0, Number(n && n.subtasks_done) || 0)) };
}
/* Nadrejena naloga podnaloge ({ id, title }) ali null (glavna naloga, star backend). */
export const nadrejena = n => { const p = n && n.parent; return p && p.id != null && p.title ? p : null; };

/* Uporabnik brez imena (izbrisan racun: { user_id: null, username: "" }) ali manjkajoc objekt -> "Izbrisan uporabnik". */
/* Nosilci naloge (outly-backend#466): `assignees` [{ user_id, username }]; star backend ima samo `assignee` (objekt | null). */
export const NAJVEC_NOSILCEV = 10;
export const nosilci = n => (n && Array.isArray(n.assignees) ? n.assignees : n && n.assignee ? [n.assignee] : []);
/* Id-ji za posiljanje: samo cela stevila (izbrisan nosilec ima user_id null, ne sme v seznam kot NaN/null). */
export const idjiNosilcev = ids => ids.map(Number).filter(Number.isInteger);
export const ime = u => (u && u.username ? "@" + u.username : "Izbrisan uporabnik");
export const idPoti = id => encodeURIComponent(String(id));

/* Povezave iz podatkov: samo http(s) (nikoli javascript:, data: ...), brez uporabnika/gesla (https://google.com@zlo.si zavaja; enako backend). Neveljavno -> null. */
export function varnaPovezava(v) {
  const s = String(v || "").trim();
  if (!s) return null;
  try { const u = new URL(s); return (u.protocol === "https:" || u.protocol === "http:") && !u.username && !u.password ? u.href : null; } catch { return null; }
}
/* Besedilo -> kosi [{ t }] ali [{ t, href }]: naslovi http(s):// in www. postanejo povezave (zato ni locenega polja "Dodaj povezavo").
   Izris je v ui.js (Besedilo) prek htm predloge; href gre vedno skozi varnaPovezava. Locilo na koncu ni del naslova. */
export function kosiBesedila(v) {
  const s = String(v || ""), out = [];
  let i = 0;
  for (const m of s.matchAll(/(?:https?:\/\/|www\.)[^\s<>"']+/gi)) {
    let u = m[0].replace(/[.,;:!?…»«]+$/, "");
    if (u.endsWith(")") && !u.includes("(")) u = u.replace(/[).,;:!?]+$/, "");
    const href = varnaPovezava(/^www\./i.test(u) ? "https://" + u : u);
    if (!href) continue;
    if (m.index > i) out.push({ t: s.slice(i, m.index) });
    out.push({ t: u, href });
    i = m.index + u.length;
  }
  if (i < s.length) out.push({ t: s.slice(i) });
  return out;
}
/* Slike samo z Cloudinaryja: https, gostitelj res.cloudinary.com, privzeta vrata, brez uporabnika/gesla, pot /<cloud>/image/upload/...
   (ime racuna "cloud" v repu ni potrjeno, zato ga ne preverjamo - ce nastavis window.OUTLY_CLOUDINARY_CLOUD v config.js, se preveri tudi ta del poti). */
export function varnaSlika(v) {
  try {
    const u = new URL(String(v || ""));
    if (u.protocol !== "https:" || u.hostname !== "res.cloudinary.com" || u.port !== "" || u.username || u.password) return null;
    const cloud = window.OUTLY_CLOUDINARY_CLOUD;
    const re = cloud ? new RegExp("^/" + String(cloud).replace(/[^\w-]/g, "") + "/image/upload/[^/]") : /^\/[\w-]+\/image\/upload\/[^/]/;
    return re.test(u.pathname) ? u.href : null;
  } catch { return null; }
}
export function domena(href) {
  try { return new URL(href).hostname.replace(/^www\./, ""); } catch { return href; }
}
/* Cloudinary: manjsa slika (f_auto,q_auto,c_limit,w_N). */
export const manjsa = (url, sirina) => (url.includes("/upload/") ? url.replace("/upload/", `/upload/f_auto,q_auto,c_limit,w_${sirina}/`) : url);

const danes = () => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate()); };
export const razcleni = v => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v || "")); return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null; };

/* Dan kot niz YYYY-MM-DD v lokalnem casu (toISOString bi ponoci dal vcerajsnji dan). */
export const danesIso = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const dodajDni = (v, n) => { const d = razcleni(v); return danesIso(new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)); };

export function napisRoka(v) {
  const d = razcleni(v);
  if (!d) return "";
  return new Intl.DateTimeFormat("sl-SI", { day: "numeric", month: "short", year: d.getFullYear() === new Date().getFullYear() ? undefined : "numeric" }).format(d);
}
/* Rok z besedami za seznam: Danes, Jutri, "28. dec."; pretecen: "Zamuja · 22. dec.". */
export function rokZBesedami(v, status) {
  const d = razcleni(v);
  if (!d) return "";
  if (jePretecen(v, status)) return "Zamuja · " + napisRoka(v);
  const dni = Math.round((d.getTime() - danes().getTime()) / 864e5);
  return dni === 0 ? "Danes" : dni === 1 ? "Jutri" : napisRoka(v);
}
/* Naloga, ki gre na vrh Mojih nalog: nujna, zamuja ali ima rok danes ali jutri. */
export function jeNajprej(n) {
  const d = razcleni(n.due_date);
  return prioriteta(n) === "urgent" || (!!d && Math.round((d.getTime() - danes().getTime()) / 864e5) <= 1);
}
/* Delno vpisan datum: brskalnik vrne prazno vrednost, zato bi naloga tiho ostala brez roka. */
export const datumNepopoln = el => !!(el && el.validity && el.validity.badInput);
export const jePretecen = (rok, status) => { const d = razcleni(rok); return !!d && status !== "done" && d.getTime() < danes().getTime(); };
export function napisCasa(iso) {
  const d = new Date(iso);
  if (!iso || Number.isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat("sl-SI", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(d);
}

/** { nalaga, napaka, podatki } + znova() (ohrani stare podatke) + nastavi(podatki | funkcija). Zakasnel odgovor ne povozi novega. */
export function useKlic(klic, kljuci) {
  const [s, setS] = useState({ nalaga: true, napaka: null, podatki: null });
  const [stevec, setStevec] = useState(0);
  const verzija = useRef(0);   // lokalna sprememba med prenosom: odgovor je morda starejsi od nje, zato ga zavrzemo in prenesemo znova
  useEffect(() => {
    let zivo = true;
    const v = verzija.current;
    setS(x => ({ ...x, nalaga: true, napaka: null }));
    klic().then(p => { if (!zivo) return; if (v !== verzija.current) setStevec(n => n + 1); else setS({ nalaga: false, napaka: null, podatki: p }); })
      .catch(e => { if (zivo) setS(x => ({ nalaga: false, napaka: e, podatki: x.podatki })); });
    return () => { zivo = false; };
  }, [...kljuci, stevec]);
  /* nastavi(podatki) ali nastavi(stari => novi): funkcija dobi VEDNO najnovejse podatke (hitri zaporedni klici ne povozijo drug drugega) */
  return [s, () => setStevec(n => n + 1), p => { verzija.current++; setS(x => ({ ...x, podatki: typeof p === "function" ? p(x.podatki) : p })); }];
}

/* Hash usmerjanje: #/ (Moje naloge; tudi #/moje)  #/razdelki  #/koledar  #/obvestila  #/razdelek/3  #/naloga/12 */
export function razcleniHash(h) {
  const m = /^#\/([a-z]+)(?:\/([0-9A-Za-z_-]{1,40}))?\/?$/.exec(h || "");
  if (!m) return { ime: "moje" };
  if (["razdelki", "koledar", "obvestila"].includes(m[1]) && !m[2]) return { ime: m[1] };
  if ((m[1] === "razdelek" || m[1] === "naloga") && m[2]) return { ime: m[1], id: m[2] };
  return { ime: "moje" };
}
/* Gumb nazaj na nalogi vrne tja, od koder je bila odprta (Moje naloge, razdelek, Obvestila), ne vedno v razdelek. */
let zadnja = null, seznam = null, izSeznama = null;   // zadnja pot, zadnji seznam, naloga, odprta neposredno iz njega
function zabelezi(r) {
  if (r.ime !== "naloga") { seznam = r; izSeznama = null; }
  else if (zadnja && zadnja.ime !== "naloga") izSeznama = r.id;
  zadnja = r;
  return r;
}
const IMENA_SEZNAMOV = { moje: ["#/", "Moje naloge"], razdelki: ["#/razdelki", "Razdelki"], koledar: ["#/koledar", "Koledar"], obvestila: ["#/obvestila", "Obvestila"] };
export function potNazaj(naloga, glavna) {
  if (glavna && izSeznama !== String(naloga.id)) return { href: "#/naloga/" + idPoti(glavna.id), ime: glavna.title };
  if (seznam && IMENA_SEZNAMOV[seznam.ime]) { const [href, ime] = IMENA_SEZNAMOV[seznam.ime]; return { href, ime }; }
  return naloga.section_id != null ? { href: "#/razdelek/" + idPoti(naloga.section_id), ime: naloga.section_name || "Razdelek" } : { href: "#/", ime: "Moje naloge" };
}
export function useRoute() {
  const [r, setR] = useState(() => zabelezi(razcleniHash(location.hash)));
  useEffect(() => {
    const f = () => { setR(zabelezi(razcleniHash(location.hash))); window.scrollTo(0, 0); };
    window.addEventListener("hashchange", f);
    return () => window.removeEventListener("hashchange", f);
  }, []);
  return r;
}
export function useSirok() {
  const mq = window.matchMedia("(min-width: 1024px)");
  const [s, setS] = useState(mq.matches);
  useEffect(() => { const f = e => setS(e.matches); mq.addEventListener("change", f); return () => mq.removeEventListener("change", f); }, []);
  return s;
}
