/* ekipa.outly.si - delovni prostor ekipe Outly (outly-backend#455). Samozadostna stran: brez uvozov iz /webapp ali korena.
   Hash usmerjanje (#/ = Moje naloge, #/razdelki, #/koledar, #/razdelek/3, #/naloga/12, #/obvestila). Po prijavi GET /me; brez workspace_access = zaslon brez dostopa. */
import { html, render, useEffect } from "./lib.js?v=30ef62fd93";
import { supabase, seja, useSeja, odjava, jeIzrecnaOdjava, imaShranjenoSejo } from "./seja.js?v=30ef62fd93";
import { send, sporocilo } from "./api.js?v=30ef62fd93";
import { Nalaganje, Napaka, Ikona } from "./ui.js?v=30ef62fd93";
import { Prijava } from "./prijava.js?v=30ef62fd93";
import { MojeNaloge, Razdelki, Razdelek, SeznamRazdelkov } from "./razdelek.js?v=30ef62fd93";
import { Naloga } from "./naloga.js?v=30ef62fd93";
import { Koledar } from "./koledar.js?v=30ef62fd93";
import { Obvestila, PovezavaObvestil, Stevec, useObvestila, useZvoncek, izklopi, ugasniNapravo, pobrisiObvestila } from "./obvestila.js?v=30ef62fd93";
import { useRoute, useSirok, useKlic } from "./delo.js?v=30ef62fd93";

/* Odjava z gumbom: naprava se najprej odjavi od obvestil (skupen racunalnik), najvec 2 s; nato seja (do 3 s). Zelja ostane, da se po prijavi ISTEGA uporabnika vklopijo sama. */
async function odjavaZGumbom() {
  if (seja.get().odjavlja) return;
  seja.set({ odjavlja: true });
  await Promise.race([izklopi({ ohraniZeljo: true }), new Promise(r => setTimeout(r, 2000))]);
  await odjava();
}
/* Gumb Odjava: med odjavo onemogocen (odjava lahko traja do 5 s); onClick ne sme podati dogodka kot razloga. */
function GumbOdjava({ razred = "gumb gumb-tih" }) {
  const { odjavlja } = useSeja();
  return html`<button type="button" class=${razred} disabled=${odjavlja} aria-busy=${odjavlja ? "true" : null} onClick=${() => { odjavaZGumbom(); }}>${odjavlja ? "Odjavljam …" : "Odjava"}</button>`;
}

async function naloziMe() {
  try { seja.set({ me: await send("/me"), meNapaka: null }); }
  catch (e) { if (e.status !== 401) seja.set({ meNapaka: e }); }
}

async function zacni() {
  const { data } = await supabase.auth.getSession().catch(() => ({ data: null }));
  const imaSejo = !!(data && data.session);
  seja.set({ pripravljena: true, prijavljen: imaSejo });
  if (imaSejo) naloziMe();
  supabase.auth.onAuthStateChange((_ev, sejaS) => {
    // Ne klicemo Supabase znotraj poslusalca (zaklep): odlozeno.
    setTimeout(() => {
      const s = seja.get();
      if (sejaS && !s.prijavljen) {
        if (jeIzrecnaOdjava() && _ev !== "SIGNED_IN") return;   // zakasnel dogodek osvezitve po odjavi (prava nova prijava je SIGNED_IN)
        seja.set({ prijavljen: true, me: null, meNapaka: null, sporocilo: "" }); naloziMe();
      }
      else if (!sejaS && s.prijavljen) seja.set({ prijavljen: false, me: null, meNapaka: null });
    }, 0);
  });
}

function BrezDostopa() {
  return html`<main class="prijava"><div class="prijava-kartica">
    <h1>Ekipa Outly</h1>
    <p class="prazno-sporocilo" role="alert">Nimaš dostopa do delovnega prostora. Dostop ureja administrator.</p>
    <${GumbOdjava} razred="gumb gumb-sekundarni polna" />
  </div></main>`;
}

function Lupina({ me }) {
  const sirok = useSirok();
  const pot = useRoute();
  const [s, osvezi] = useKlic(() => send("/workspace").catch(e => { if (e && e.status === 404) return { nedostopno: true }; throw e; }), []);
  const razdelki = s.podatki && Array.isArray(s.podatki.sections) ? s.podatki.sections : [];

  const { naVoljo, neprebranih } = useObvestila();
  useZvoncek();

  useEffect(() => {
    document.title = ({ moje: "Moje naloge", razdelki: "Razdelki", koledar: "Koledar", obvestila: "Obvestila", razdelek: "Razdelek", naloga: "Naloga" })[pot.ime] + " · Ekipa Outly";
  }, [pot.ime]);

  if (s.nalaga && !s.podatki) return html`<main class="okvir"><${Nalaganje} /></main>`;
  if (s.podatki && s.podatki.nedostopno) return html`<${BrezDostopa} />`;
  if (!s.podatki) return html`<main class="okvir"><${Napaka} besedilo=${s.napaka ? sporocilo(s.napaka) : ""} znova=${osvezi} />
    <${GumbOdjava} /></main>`;

  const tiho = () => osvezi();
  const kdo = html`<span class="utisano">${me && me.username ? "@" + me.username : ""}</span>`;
  const vsebina = pot.ime === "razdelek" ? html`<${Razdelek} key=${pot.id} id=${pot.id} sirok=${sirok} osvezi=${tiho} />`
    : pot.ime === "naloga" ? html`<${Naloga} key=${pot.id} id=${pot.id} osvezi=${tiho} />`
    : pot.ime === "razdelki" ? html`<${Razdelki} razdelki=${razdelki} noga=${sirok ? null : html`<div class="noga">${kdo}<${GumbOdjava} /></div>`} />`
    : pot.ime === "koledar" ? html`<${Koledar} sirok=${sirok} />`
    : pot.ime === "obvestila" ? html`<${Obvestila} />`
    : html`<${MojeNaloge} razdelki=${razdelki} osvezi=${tiho} obvestila=${html`<${PovezavaObvestil} />`} />`;

  /* Ista navigacija na obeh sirinah: Moje naloge, Razdelki, Koledar, Obvestila (telefon spodaj, racunalnik ob strani z odprtim seznamom razdelkov). */
  const zavihek = (ime, href, ikona, napis, stevec) => {
    const je = pot.ime === ime || (!sirok && ime === "razdelki" && pot.ime === "razdelek");
    return html`<a class=${(sirok ? "stranska-vrstica" : "zavihek") + (je ? " aktiven" : "")} href=${href} aria-current=${pot.ime === ime ? "page" : null}>
      <span class="zavihek-ikona"><${Ikona} ime=${ikona} velikost=${sirok ? 18 : 24} />${sirok ? null : stevec}</span><span class="stranska-besedilo">${napis}</span>${sirok ? stevec : null}</a>`;
  };
  const moje = zavihek("moje", "#/", "circle-check", "Moje naloge");
  const kol = zavihek("koledar", "#/koledar", "calendar", "Koledar");
  const obv = naVoljo ? zavihek("obvestila", "#/obvestila", "bell", "Obvestila", html`<${Stevec} n=${neprebranih} />`) : null;

  return html`<div class=${"lupina" + (sirok ? " sirok" : "")}>
    ${sirok ? html`<nav class="stranska" aria-label="Meni">
      <p class="stranska-ime">Ekipa Outly</p>
      ${moje}${kol}${obv}
      <p class="stranska-naslov">Razdelki</p>
      <${SeznamRazdelkov} razdelki=${razdelki} aktivni=${pot.ime === "razdelek" ? pot.id : ""} />
      <div class="noga">${kdo}<${GumbOdjava} /></div>
    </nav>` : null}
    <main id="vsebina" class="okvir">${vsebina}</main>
    ${sirok ? null : html`<nav class="zavihki" aria-label="Meni">${moje}${zavihek("razdelki", "#/razdelki", "folder", "Razdelki")}${kol}${obv}</nav>`}
  </div>`;
}

function App() {
  const { pripravljena, prijavljen, me, meNapaka } = useSeja();
  useEffect(() => { if (!prijavljen) { document.title = "Prijava · Ekipa Outly"; pobrisiObvestila(); } }, [prijavljen]);
  /* VSAK prehod v odjavljeno stanje (gumb, potekla ali preklicana seja, drug zavihek, zagon brez seje) ugasne potisna obvestila te naprave: naslednji ne sme brati obvestil prejsnjega.
     Seja je se shranjena = samo izpad Supabase, ne odjava: obvestila ostanejo (tujo narocnino ob prijavi drugega ugasne `pripravi`). */
  useEffect(() => { if (pripravljena && !prijavljen && !imaShranjenoSejo()) ugasniNapravo(); }, [pripravljena, prijavljen]);
  if (!pripravljena) return html`<main class="okvir"><${Nalaganje} /></main>`;
  if (!prijavljen) return html`<${Prijava} />`;
  if (!me) return meNapaka
    ? html`<main class="okvir"><${Napaka} besedilo=${sporocilo(meNapaka)} znova=${() => { seja.set({ meNapaka: null }); naloziMe(); }} />
        <${GumbOdjava} /></main>`
    : html`<main class="okvir"><${Nalaganje} /></main>`;
  if (me.workspace_access !== true) return html`<${BrezDostopa} />`;
  return html`<${Lupina} me=${me} />`;
}

/* Drugi klik dvoklika ali dvojnega dotika ne sme zadeti gumba, ki se je medtem pojavil na istem mestu (naslov naloge -> "Oznaci kot narejeno").
   Cas in lega poleg e.detail: dotik na nekaterih napravah detail ne steje. Tipkovnica (detail 0) in vnosna polja niso omejeni. */
const zadnjiKlik = { ob: -1e9, x: 0, y: 0 };
document.addEventListener("click", e => {
  if (!e.detail || (e.target.closest && e.target.closest("input,textarea,select,[data-ponovi]"))) return;   // data-ponovi: gumba za mesec, ki ostaneta na mestu in ju je normalno hitro klikati
  const ponovljen = e.detail > 1 || (e.timeStamp - zadnjiKlik.ob < 500 && Math.hypot(e.clientX - zadnjiKlik.x, e.clientY - zadnjiKlik.y) < 24);
  zadnjiKlik.ob = e.timeStamp; zadnjiKlik.x = e.clientX; zadnjiKlik.y = e.clientY;
  if (ponovljen) { e.preventDefault(); e.stopPropagation(); }
}, true);

const koren = document.getElementById("aplikacija");
koren.textContent = "";   // zacetna vrtavka iz index.html
render(html`<${App} />`, koren);
zacni();
if (typeof window.ekipaZagnano === "function") window.ekipaZagnano();
