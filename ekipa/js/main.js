/* ekipa.outly.si - delovni prostor ekipe Outly (outly-backend#455). Samozadostna stran: brez uvozov iz /webapp ali korena.
   Hash usmerjanje (#/razdelek/3, #/naloga/12, #/moje). Po prijavi GET /me; brez workspace_access = zaslon brez dostopa. */
import { html, render, useEffect } from "./lib.js";
import { supabase, seja, useSeja, odjava, jeIzrecnaOdjava, imaShranjenoSejo } from "./seja.js";
import { send, sporocilo } from "./api.js";
import { Nalaganje, Napaka, Ikona } from "./ui.js";
import { Prijava } from "./prijava.js";
import { Domov, MojeNaloge, Razdelek, SeznamRazdelkov } from "./razdelek.js";
import { Naloga } from "./naloga.js";
import { Obvestila, PovezavaObvestil, Stevec, useObvestila, useZvoncek, izklopi, ugasniNapravo, pobrisiObvestila } from "./obvestila.js";
import { useRoute, useSirok, useKlic } from "./delo.js";

/* Odjava z gumbom: naprava se najprej odjavi od obvestil (skupen racunalnik), najvec 2 s; nato seja (do 3 s). Zelja ostane, da se po prijavi ISTEGA uporabnika vklopijo sama. */
async function odjavaZGumbom() {
  if (seja.get().odjavlja) return;
  seja.set({ odjavlja: true });
  await Promise.race([izklopi({ ohraniZeljo: true }), new Promise(r => setTimeout(r, 2000))]);
  await odjava();
}
/* Gumb Odjava: med odjavo onemogocen (odjava lahko traja do 5 s); onClick ne sme podati dogodka kot razloga. */
function GumbOdjava({ razred = "gumb gumb-tih", ikona = false }) {
  const { odjavlja } = useSeja();
  return html`<button type="button" class=${razred} disabled=${odjavlja} aria-busy=${odjavlja ? "true" : null} onClick=${() => { odjavaZGumbom(); }}>${ikona ? html`<${Ikona} ime="log-out" velikost=${16} /> ` : null}${odjavlja ? "Odjavljam …" : "Odjava"}</button>`;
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
    document.title = ({ domov: "Delovni prostor", moje: "Moje naloge", obvestila: "Obvestila", razdelek: "Razdelek", naloga: "Naloga" })[pot.ime] + " · Ekipa Outly";
  }, [pot.ime]);

  if (s.nalaga && !s.podatki) return html`<main class="okvir"><${Nalaganje} /></main>`;
  if (s.podatki && s.podatki.nedostopno) return html`<${BrezDostopa} />`;
  if (!s.podatki) return html`<main class="okvir"><${Napaka} besedilo=${s.napaka ? sporocilo(s.napaka) : ""} znova=${osvezi} />
    <${GumbOdjava} /></main>`;

  const aktivni = pot.ime === "razdelek" ? pot.id : "";
  const tiho = () => osvezi();
  const vsebina = pot.ime === "razdelek" ? html`<${Razdelek} key=${pot.id} id=${pot.id} sirok=${sirok} osvezi=${tiho} />`
    : pot.ime === "naloga" ? html`<${Naloga} key=${pot.id} id=${pot.id} osvezi=${tiho} />`
    : pot.ime === "moje" ? html`<${MojeNaloge} />`
    : pot.ime === "obvestila" ? html`<${Obvestila} sirok=${sirok} />`
    : html`<${Domov} razdelki=${razdelki} sirok=${sirok} obvestila=${html`<${PovezavaObvestil} />`} />`;

  return html`<div class=${"lupina" + (sirok ? " sirok" : "")}>
    ${sirok ? html`<nav class="stranska" aria-label="Razdelki">
      <a class="stranska-ime" href="#/">Ekipa Outly</a>
      <a class=${"stranska-moje" + (pot.ime === "moje" ? " aktiven" : "")} href="#/moje" aria-current=${pot.ime === "moje" ? "page" : null}><${Ikona} ime="circle-check" velikost=${18} /> Moje naloge</a>
      ${naVoljo ? html`<a class=${"stranska-moje" + (pot.ime === "obvestila" ? " aktiven" : "")} href="#/obvestila" aria-current=${pot.ime === "obvestila" ? "page" : null}><${Ikona} ime="bell" velikost=${18} /> Obvestila <${Stevec} n=${neprebranih} /></a>` : null}
      <p class="stranska-naslov">Razdelki</p>
      <${SeznamRazdelkov} razdelki=${razdelki} aktivni=${aktivni} />
      <div class="stranska-noga"><span class="utisano">${me && me.username ? "@" + me.username : ""}</span>
        <${GumbOdjava} ikona=${true} /></div>
    </nav>` : null}
    <main id="vsebina" class="okvir">${vsebina}
      ${sirok ? null : html`<div class="noga-telefon"><span class="utisano">${me && me.username ? "@" + me.username : ""}</span>
        <${GumbOdjava} /></div>`}</main>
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

const koren = document.getElementById("aplikacija");
koren.textContent = "";   // zacetna vrtavka iz index.html
render(html`<${App} />`, koren);
zacni();
if (typeof window.ekipaZagnano === "function") window.ekipaZagnano();
