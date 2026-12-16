/* Skupni gradniki. Vse vrednosti gredo v DOM prek htm predloge kot besedilo ali atribut - nikoli innerHTML. */
import { html, useEffect, useRef } from "./lib.js";
import { IKONE } from "./ikone.js";
import { prioriteta, imePrioritete, PRIORITETE } from "./delo.js";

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
