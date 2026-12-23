/* Skupni gradniki. Vse vrednosti gredo v DOM prek htm predloge kot besedilo ali atribut - nikoli innerHTML. */
import { html, useEffect, useRef } from "./lib.js";
import { IKONE } from "./ikone.js";
import { prioriteta, imePrioritete, PRIORITETE, nosilci, ime, NAJVEC_NOSILCEV } from "./delo.js";

export function Ikona({ ime, velikost = 20, razred = "" }) {
  const vozlisca = IKONE[ime] || [];
  return html`<svg class=${"ikona " + razred} width=${velikost} height=${velikost} viewBox="0 0 24 24" fill="none" stroke="currentColor"
    stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">
    ${vozlisca.map(([el, atr]) => html`<${el} ...${atr} />`)}
  </svg>`;
}

/** Znacka prioritete: Nujno izstopa (rdeca), Visoka poudarjena, Normalna in Nizka umirjeni. Pomen nikoli samo z barvo (besedilo je vedno tu). */
export function ZnackaPrioritete({ naloga, vrednost }) {
  const p = vrednost || prioriteta(naloga);
  return html`<span class=${"znacka prio-" + p}><span class="skrito">Prioriteta: </span>${imePrioritete(p)}</span>`;
}

/** Nosilci v vrstici kartice: do 2 imeni + "+N", brez nosilcev "Nedodeljeno". */
export function ImenaNosilcev({ naloga }) {
  const v = nosilci(naloga);
  const ostali = v.length - 2;
  return html`<span>${v.length ? v.slice(0, 2).map(ime).join(", ") : "Nedodeljeno"}${ostali > 0 ? html` <span aria-hidden="true">+${ostali}</span><span class="skrito"> in še ${ostali}</span>` : null}</span>`;
}

/** Izbira vec oseb (clani razdelka): skupina potrditvenih polj z vidno oznako; izbrani = seznam id-jev kot nizov.
    refFn dobi objekt z focus(), ki fokusira prvo polje (fokus ob napaki). Najvec 10 oseb. */
export function IzbiraOseb({ oznaka = "Dodeli", clani, nalaga, napaka, izbrani, ob, refFn }) {
  const polni = izbrani.length >= NAJVEC_NOSILCEV;
  const preklopi = (id, vklop) => ob(vklop ? [...izbrani, id] : izbrani.filter(x => x !== id));
  return html`<fieldset class="izbira-oseb" ref=${el => { if (refFn) refFn(el && { focus: () => (el.querySelector("input:not(:disabled)") || el).focus() }); }} tabindex="-1">
    <legend>${oznaka}</legend>
    ${nalaga ? html`<p class="opomba">Nalagam člane …</p>` : null}
    ${!nalaga && !napaka && !clani.length ? html`<p class="opomba">V razdelku ni članov, ki bi jim lahko dodelil(-a) nalogo.</p>` : null}
    ${clani.length ? html`<ul class="izbira-oseb-seznam">${clani.map(c => {
      const id = String(c.user_id), vklopljen = izbrani.includes(id);
      return html`<li key=${id}><label class="oseba-vrstica"><input type="checkbox" checked=${vklopljen} disabled=${!vklopljen && polni}
        onChange=${e => preklopi(id, e.target.checked)} /><span class="oseba-ime">${ime(c)}</span>${c.brezDostopa ? html`<span class="oseba-vloga utisana">Nima več dostopa</span>` : c.level === "lead" ? html`<span class="oseba-vloga">Vodja</span>` : null}</label></li>`;
    })}</ul>` : null}
    <p class="opomba" role="status">${izbrani.length ? (izbrani.length >= NAJVEC_NOSILCEV ? `Izbranih: ${izbrani.length} (največ ${NAJVEC_NOSILCEV}).` : `Izbranih: ${izbrani.length}.`) : "Nedodeljeno"}</p>
  </fieldset>`;
}

/** Napredek podnalog: vrstica + "3/7". Pri 0 podnalogah ne izrise nicesar. */
export function Napredek({ skupaj, narejeno, razred = "" }) {
  if (!skupaj) return null;
  return html`<span class=${"napredek " + razred}><progress max=${skupaj} value=${narejeno} aria-label=${`Podnaloge: ${narejeno} od ${skupaj} narejenih`}></progress>
    <span class="napredek-stevilo" aria-hidden="true">${narejeno}/${skupaj}</span></span>`;
}

/** Prazno stanje: ikona, naslov, razlaga, kaj narediti (children = gumb ali povezava). */
export function Prazno({ ikona = "inbox", naslov, besedilo, children }) {
  return html`<div class="prazno"><span class="prazno-ikona"><${Ikona} ime=${ikona} velikost=${24} /></span>
    <strong>${naslov}</strong>${besedilo ? html`<span>${besedilo}</span>` : null}${children || null}</div>`;
}

/** Polje "Prioriteta" (select); vrstni red od najnizje do najvisje. */
export function PoljePrioritete({ vrednost, ob, refFn }) {
  return html`<label class="polje-oznaceno">Prioriteta
    <select value=${vrednost} ref=${refFn} onChange=${e => ob(e.target.value)}>
      ${[...PRIORITETE].reverse().map(k => html`<option key=${k} value=${k}>${imePrioritete(k)}</option>`)}
    </select></label>`;
}

export const Nalaganje = () => html`<div class="nalaganje" role="status" aria-label="Nalaganje"><span class="vrtavka"></span></div>`;

export function Napaka({ besedilo, znova }) {
  if (!besedilo) return null;
  return html`<div class="napaka-blok" role="alert"><p>${besedilo}</p>
    ${znova ? html`<button type="button" class="gumb gumb-sekundarni majhen" onClick=${znova}>Poskusi znova</button>` : null}</div>`;
}

/** Predal (list): nativni <dialog> - Escape zapre, fokus gre v list in se ob zaprtju vrne, ozadje je inert, Tab ne uide ven. */
export function List({ odprt, zapri, naslov, children }) {
  const ref = useRef(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (odprt && !d.open) d.showModal();
    else if (!odprt && d.open) d.close();
  }, [odprt]);
  return html`<dialog class="list" ref=${ref} aria-label=${naslov} onClose=${() => { if (odprt) zapri(); }}
    onClick=${e => { if (e.target === e.currentTarget) zapri(); }}>
    ${odprt ? html`<div class="list-notranjost">
      <div class="list-glava"><h2>${naslov}</h2>
        <button type="button" class="krog-gumb" onClick=${zapri} aria-label="Zapri"><${Ikona} ime="x" velikost=${18} /></button></div>
      <div class="list-vsebina">${children}</div>
    </div>` : null}
  </dialog>`;
}
