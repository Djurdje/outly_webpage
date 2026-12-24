/* Skupni gradniki. Vse vrednosti gredo v DOM prek htm predloge kot besedilo ali atribut - nikoli innerHTML. */
import { html, useEffect, useRef, useState } from "./lib.js?v=74096e61d0";
import { IKONE } from "./ikone.js?v=74096e61d0";
import { send, sporocilo } from "./api.js?v=74096e61d0";
import { useSeja } from "./seja.js?v=74096e61d0";
import { prioriteta, imePrioritete, imeStatusa, nosilci, nadrejena, napredek, ime, idPoti, rokZBesedami, jePretecen, kosiBesedila, NAJVEC_NOSILCEV } from "./delo.js?v=74096e61d0";

export function Ikona({ ime, velikost = 20, razred = "" }) {
  const vozlisca = IKONE[ime] || [];
  return html`<svg class=${"ikona " + razred} width=${velikost} height=${velikost} viewBox="0 0 24 24" fill="none" stroke="currentColor"
    stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">
    ${vozlisca.map(([el, atr]) => html`<${el} ...${atr} />`)}
  </svg>`;
}

/** Glava zaslona: povezava nazaj Z IMENOM cilja, naslov, eno dejanje desno. */
export function Glava({ naslov, nazaj, desno }) {
  return html`<header class="glava">
    ${nazaj ? html`<a class="nazaj" href=${nazaj.href}><${Ikona} ime="chevron-left" velikost=${20} /><span class="skrito">Nazaj: </span><span class="nazaj-ime">${nazaj.ime}</span></a>` : null}
    ${naslov ? html`<h1 class="naslov-strani">${naslov}</h1>` : null}${desno || null}
  </header>`;
}

/** Besedilo uporabnika; spletni naslovi v njem so povezave (glej kosiBesedila). */
export function Besedilo({ besedilo }) {
  return html`<p class="dp-besedilo">${kosiBesedila(besedilo).map((k, i) => (k.href
    ? html`<a key=${i} href=${k.href} target="_blank" rel="noopener noreferrer">${k.t.length > 60 ? k.t.slice(0, 57) + "…" : k.t}</a>` : k.t))}</p>`;
}

/** Vrstica naloge, enaka povsod (Moje naloge, razdelek, podnaloge): kljukica = narejeno, dotik na naslov = odpri.
    Pokaze samo, kar izstopa: navadna prioriteta in stanje "Za narediti" se ne izpiseta. */
export function VrsticaNaloge({ naloga: n, kljukni, zasedena, vMojih = false, stanje = false }) {
  const gotova = n.status === "done";
  const p = prioriteta(n), glavna = vMojih ? nadrejena(n) : null, { skupaj, narejeno } = napredek(n);
  const v = nosilci(n), ostali = v.length - 2;
  const pretecen = jePretecen(n.due_date, n.status);
  return html`<div class=${"dp-naloga" + (gotova ? " gotova" : "")}>
    <button type="button" role="checkbox" aria-checked=${gotova ? "true" : "false"} class="kljukica" aria-disabled=${zasedena ? "true" : null}
      aria-label=${"Narejeno: " + n.title} onClick=${() => kljukni(n)}><span class="kljukica-polje"><${Ikona} ime="check" velikost=${18} /></span></button>
    <a class="dp-naloga-povezava" href=${"#/naloga/" + idPoti(n.id)}>
      <strong class="dp-naslov-naloge">${n.title}</strong>
      <span class="dp-meta">
        ${!gotova && p === "urgent" ? html`<span class="znacka nujno">Nujno</span>` : null}
        ${!gotova && p === "high" ? html`<span class="znacka">Visoka prioriteta</span>` : null}
        ${stanje && (n.status === "doing" || n.status === "review") ? html`<span class="znacka">${imeStatusa(n.status)}</span>` : null}
        ${n.due_date && !gotova ? html`<span class=${"dp-meta-vrstica" + (pretecen ? " dp-pretecen" : "")}><${Ikona} ime="calendar" velikost=${15} /><span class="skrito">Rok: </span>${rokZBesedami(n.due_date, n.status)}</span>` : null}
        ${vMojih ? html`<span>${n.section_name}${glavna ? " · " + glavna.title : ""}</span>`
          : html`<span class="dp-meta-vrstica"><${Ikona} ime="user" velikost=${15} /><span>${v.length ? v.slice(0, 2).map(ime).join(", ") : "Nedodeljeno"}${ostali > 0 ? html` <span aria-hidden="true">+${ostali}</span><span class="skrito"> in še ${ostali}</span>` : null}</span></span>`}
        ${skupaj ? html`<span class="dp-meta-vrstica"><${Ikona} ime="list-checks" velikost=${15} /><span class="skrito">Narejene podnaloge: </span>${narejeno}/${skupaj}</span>` : null}
        ${n.has_note && !gotova ? html`<span class="dp-meta-vrstica dp-ima-opombo"><${Ikona} ime="flag" velikost=${15} />Opomba vodje</span>` : null}
      </span>
    </a>
  </div>`;
}

/** Kljukica: takoj prikaze novo stanje, ob napaki ga vrne. Odkljukana naloga ostane na mestu (precrtana); se en dotik jo vrne v PREJSNJE stanje.
    spremeni(id, status) zamenja status v podatkih zaslona. */
const DVOKLIK_MS = 700;   // dvojni klik ne sme narejenega takoj spet razveljaviti
export const pocakajDvoklik = klic => Promise.all([klic, new Promise(r => setTimeout(r, DVOKLIK_MS))]).then(v => v[0]);
export function useKljukica(spremeni, osvezi) {
  const [zasedene, setZasedene] = useState([]);
  const [napaka, setNapaka] = useState("");
  const prej = useRef({}), vTeku = useRef(new Set());
  async function kljukni(n) {
    if (vTeku.current.has(n.id)) return;
    const nov = n.status === "done" ? prej.current[n.id] || "todo" : "done";
    if (nov === "done") prej.current[n.id] = n.status;
    vTeku.current.add(n.id); setZasedene([...vTeku.current]); setNapaka("");
    spremeni(n.id, nov);
    try { await pocakajDvoklik(send(`/workspace/tasks/${idPoti(n.id)}`, { method: "PATCH", body: { status: nov } }).then(() => spremeni(n.id, nov))); osvezi(); }
    catch (e) { spremeni(n.id, n.status); setNapaka(sporocilo(e)); }
    vTeku.current.delete(n.id); setZasedene([...vTeku.current]);
  }
  return { kljukni, zasedene, plast: html`<${PlastNapake} besedilo=${napaka} pocisti=${() => setNapaka("")} />` };
}
/* Napaka kljukice je vidna ne glede na to, kje na dolgem seznamu je uporabnik. */
function PlastNapake({ besedilo, pocisti }) {
  useEffect(() => { if (!besedilo) return undefined; const t = setTimeout(pocisti, 8000); return () => clearTimeout(t); }, [besedilo]);
  return html`<div class="plast-napake" role="alert">${besedilo ? html`<p>${besedilo}</p>` : null}</div>`;
}

/** Clani razdelka za izbiro oseb; `odprt` = nalozi sele, ko je obrazec viden. */
export function useClani(razdelek, odprt) {
  const zacetek = { razdelek: null, nalaga: true, napaka: null, clani: [] };
  const [s, setS] = useState(zacetek);
  useEffect(() => {
    if (!odprt || razdelek == null || razdelek === "") return undefined;
    let zivo = true;
    setS(zacetek);
    send(`/workspace/sections/${idPoti(razdelek)}`)
      .then(r => { if (zivo) setS({ razdelek, nalaga: false, napaka: null, clani: Array.isArray(r && r.members) ? r.members : [] }); })
      .catch(e => { if (zivo) setS({ razdelek, nalaga: false, napaka: e, clani: [] }); });
    return () => { zivo = false; };
  }, [razdelek, odprt]);
  return String(s.razdelek) === String(razdelek) ? s : zacetek;   // nikoli clani prejsnjega razdelka
}

/** Izbira vec oseb: imena kot velike tipke (potrditvena polja), prijavljeni je prvi kot "Jaz". izbrani = seznam id-jev kot nizov.
    refFn dobi objekt z focus(), ki fokusira prvo polje (fokus ob napaki). Najvec 10 oseb. */
export function IzbiraOseb({ oznaka, clani, nalaga, napaka, izbrani, ob, refFn }) {
  const { me } = useSeja();
  const mojId = me && me.id != null ? String(me.id) : "";
  const polni = izbrani.length >= NAJVEC_NOSILCEV;
  const vrsta = [...clani].sort((a, b) => (String(b.user_id) === mojId) - (String(a.user_id) === mojId));
  return html`<fieldset class="izbira-oseb" ref=${el => { if (refFn) refFn(el && { focus: () => (el.querySelector("input:not(:disabled)") || el).focus() }); }} tabindex="-1">
    <legend>${oznaka}</legend>
    ${nalaga ? html`<p class="opomba">Nalagam imena …</p>` : null}
    ${napaka ? html`<p class="opomba">Imen ni bilo mogoče naložiti. Osebo lahko izbereš pozneje, ko odpreš nalogo.</p>` : null}
    ${!nalaga && !napaka && !clani.length ? html`<p class="opomba">V tem razdelku še ni nikogar, ki bi mu lahko dal(-a) nalogo.</p>` : null}
    ${clani.length ? html`<div class="osebe">${vrsta.map(c => {
      const id = String(c.user_id), vklopljen = izbrani.includes(id);
      return html`<label key=${id} class="oseba"><input type="checkbox" checked=${vklopljen} disabled=${!vklopljen && polni}
        onChange=${e => ob(e.target.checked ? [...izbrani, id] : izbrani.filter(x => x !== id))} /><span class="oseba-cip">${vklopljen ? html`<${Ikona} ime="check" velikost=${16} />` : null}<span>${id === mojId ? `Jaz (${ime(c)})` : ime(c)}${c.brezDostopa ? " · nima več dostopa" : ""}</span></span></label>`;
    })}</div>` : null}
    ${polni ? html`<p class="opomba" role="status">Izbranih je največ ${NAJVEC_NOSILCEV} oseb.</p>` : null}
  </fieldset>`;
}

/** List z eno izbiro (stanje, prioriteta): moznosti = [[kljuc, ime, razlaga]]. Napaka ostane v listu. */
export function IzbiraEne({ odprt, zapri, naslov, moznosti, trenutna, izberi }) {
  const [tece, setTece] = useState(false);
  const [napaka, setNapaka] = useState("");
  const gen = useRef(0);   // zamujen odgovor prejsnjega odpiranja ne sme posegati v novo
  useEffect(() => { gen.current++; if (odprt) { setNapaka(""); setTece(false); } }, [odprt]);
  async function klik(k) {
    if (k === trenutna) return zapri();
    const g = gen.current;
    setTece(true); setNapaka("");
    try { await izberi(k); } catch (e) { if (g === gen.current) setNapaka(sporocilo(e)); }
    if (g === gen.current) setTece(false);
  }
  return html`<${List} odprt=${odprt} zapri=${zapri} naslov=${naslov}>
    ${moznosti.map(([k, n, opis]) => html`<button type="button" key=${k} class=${"moznost" + (k === trenutna ? " izbrana" : "")} aria-pressed=${k === trenutna ? "true" : "false"} disabled=${tece} onClick=${() => klik(k)}>
      <span class="kv-besedilo"><strong>${n}</strong><span>${opis}</span></span>
      ${k === trenutna ? html`<${Ikona} ime="check" velikost=${22} />` : null}</button>`)}
    <p class="napaka-besedilo" role="alert">${napaka}</p>
  <//>`;
}

/** Prazno stanje: ikona, naslov, razlaga (children = gumb ali povezava). */
export function Prazno({ ikona = "inbox", naslov, besedilo, children }) {
  return html`<div class="prazno"><${Ikona} ime=${ikona} velikost=${28} razred="utisano" />
    <strong>${naslov}</strong>${besedilo ? html`<span>${besedilo}</span>` : null}${children || null}</div>`;
}

export const Nalaganje = () => html`<div class="nalaganje" role="status" aria-label="Nalaganje"><span class="vrtavka"></span></div>`;

export function Napaka({ besedilo, znova }) {
  if (!besedilo) return null;
  return html`<div class="napaka-blok" role="alert"><p>${besedilo}</p>
    ${znova ? html`<button type="button" class="gumb gumb-sekundarni" onClick=${znova}>Poskusi znova</button>` : null}</div>`;
}

/** Predal (list): nativni <dialog> - Escape zapre, fokus gre v list in se ob zaprtju vrne, ozadje je inert, Tab ne uide ven. */
export function List({ odprt, zapri, naslov, children }) {
  const ref = useRef(null);
  const odprtOb = useRef(0), pritisk = useRef(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (odprt && !d.open) { odprtOb.current = Date.now(); d.showModal(); }
    else if (!odprt && d.open) d.close();
  }, [odprt]);
  return html`<dialog class="list" ref=${ref} aria-label=${naslov} onClose=${() => { if (odprt) zapri(); }}
    onClickCapture=${e => { if (e.detail > 1 && Date.now() - odprtOb.current < 500) { e.preventDefault(); e.stopPropagation(); } /* drugi klik dvoklika, ki je list odprl */ }}
    onPointerDown=${e => { pritisk.current = e.target; }}
    onClick=${e => { if (e.target === e.currentTarget && pritisk.current === e.currentTarget) zapri(); /* ne ob izbiri besedila, spusceni na ozadju */ }}>
    ${odprt ? html`<div class="list-notranjost">
      <div class="list-glava"><h2>${naslov}</h2>
        <button type="button" class="krog-gumb" onClick=${zapri} aria-label="Zapri"><${Ikona} ime="x" velikost=${20} /></button></div>
      <div class="list-vsebina">${children}</div>
    </div>` : null}
  </dialog>`;
}
