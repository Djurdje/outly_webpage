/* Skupni gradniki. Vse vrednosti gredo v DOM prek htm predloge kot besedilo ali atribut - nikoli innerHTML. */
import { html, useEffect, useRef } from "./lib.js";
import { IKONE } from "./ikone.js";

export function Ikona({ ime, velikost = 20, razred = "" }) {
  const vozlisca = IKONE[ime] || [];
  return html`<svg class=${"ikona " + razred} width=${velikost} height=${velikost} viewBox="0 0 24 24" fill="none" stroke="currentColor"
    stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">
    ${vozlisca.map(([el, atr]) => html`<${el} ...${atr} />`)}
  </svg>`;
}

export const Nalaganje = () => html`<div class="nalaganje" role="status" aria-label="Nalaganje"><span class="vrtavka"></span></div>`;

export function Napaka({ besedilo, znova }) {
  if (!besedilo) return null;
  return html`<div class="napaka-blok" role="alert"><p>${besedilo}</p>
    ${znova ? html`<button type="button" class="povezava-gumb" onClick=${znova}>Poskusi znova</button>` : null}</div>`;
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
