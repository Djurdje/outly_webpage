/* Profil (ProfileView.swift): osebni obraz - glava z My Account, meni (klubi, prijatelji, vstopnice ...).
   Lastnik kluba (vloga business) vidi klubski profil (OwnerProfileView -> views/posel.js), dokler v Settings
   ne preklopi na osebni racun; izbira je shranjena v tem brskalniku (kot iOS profilObraz). */
import { html, useEffect } from "../lib.js";
import { t, useJezik } from "../i18n.js";
import { useSeja, odjava, naloziMe } from "../seja.js";
import { sporocilo } from "../napake.js";
import { navigiraj } from "../usmerjanje.js";
import { Avatar, Ikona, Nalaganje, Napaka } from "../ui.js";
import { MenijskaVrstica } from "./racun.js";
import { LastnikProfil } from "./posel.js";
import { useObraz } from "../posel.js";
import { VrsticaNamestitve } from "./namestitev.js";
import { oznakaPogojev } from "../pogoji.js";

export function Profil() {
  const { prijavljen, me, email, meNapaka } = useSeja(s => s);
  const obraz = useObraz();
  // Ob vsakem obisku sveze znacke (vabila, prosnje) - kot iOS onAppear.
  useEffect(() => { if (prijavljen) naloziMe(); }, [prijavljen]);
  if (!prijavljen) return html`<div class="zaslon">
    <h1 class="velik-naslov">${t("Profile")}</h1>
    <div class="prazno">
      <${Ikona} ime="user" velikost=${36} razred="modra" />
      <strong>${t("Sign in to Outly")}</strong>
      <span>${t("Your tickets, plans and friends - on the web and in the app, with one account.")}</span>
      <a class="gumb-glavni" href="/app/login?next=/app/profile">${t("Sign in")}</a>
      <a class="gumb-bel" href="/app/register?next=/app/profile">${t("Create an account")}</a>
    </div>
    <${MeniJezik} />
    <${PravneVrstice} />
    <${VrsticaNamestitve} />
  </div>`;
  // Streznik ali Supabase ne odgovarja (npr. 503): seja ostane, pokazemo napako in "Try again" (I10). Gumb Log out je izhod
  // za mrtvo sejo: trajna nedokoncna napaka osvezitve uporabnika ne sme zapreti v "Try again".
  if (!me && meNapaka) return html`<div class="zaslon"><h1 class="velik-naslov">${t("Profile")}</h1>
    <${Napaka} besedilo=${sporocilo(meNapaka)} znova=${naloziMe} />
    <button type="button" class="povezava-gumb rdeca" onClick=${async () => { await odjava(); navigiraj("/app", { zamenjaj: true }); }}>${t("Log out")}</button></div>`;
  if (!me) return html`<div class="zaslon"><${Nalaganje} /></div>`;
  if (me.role === "business" && obraz === "club") return html`<${LastnikProfil} me=${me} />`;

  return html`<div class="zaslon profil">
    <h1 class="skrito">${t("Profile")}</h1>
    <div class="profil-vrsta">
      <${Avatar} url=${me.avatar_url} ime=${me.username} velikost=${60} />
      <div class="kv-besedilo"><strong class="profil-ime">${me.username}</strong>
        <a class="povezava-modra" href="/app/account">${t("My Account")}</a></div>
    </div>
    <div class="seznam-kartica">
      <${MenijskaVrstica} href="/app/my-clubs" ikona="building" naslov=${t("My Clubs")} znacka=${me.pending_invites || 0} />
      <${MenijskaVrstica} href="/app/friends" ikona="users" naslov=${t("My Friends")} znacka=${me.pending_friend_requests || 0} />
      <${MenijskaVrstica} href="/app/tickets" ikona="ticket" naslov=${t("Tickets")} />
      <${MenijskaVrstica} href="/app/interested" ikona="thumbs-up" naslov=${t("Interested events")} />
      ${me.workspace_access === true ? html`<${MenijskaVrstica} href="/app/workspace" ikona="file-text" naslov=${t("Workspace")} />` : null}
      <${MenijskaVrstica} href="/app/payment" ikona="credit-card" naslov=${t("Payment")} />
      <${MenijskaVrstica} href="/app/help" ikona="circle-question-mark" naslov=${t("Support")} />
      <${MenijskaVrstica} href="/app/about" ikona="info" naslov=${t("About")} />
    </div>
    <${VrsticaNamestitve} />
    <button type="button" class="povezava-gumb rdeca" onClick=${async () => { await odjava(); navigiraj("/app", { zamenjaj: true }); }}>${t("Log out")}</button>
  </div>`;
}

/* Gost: stalna pot do pravnih in kontaktnih podatkov (ZEPT 5(1): podatki ponudnika stalno dostopni). Iste vrstice kot
   prijavljen (Support, About) + povezavi na pogoje in politiko zasebnosti (EN /privacy, SL /privacy-app kot pogoji.js). */
function PravneVrstice() {
  const zasebnost = useJezik() === "sl" ? "/privacy-app" : "/privacy";
  return html`<div class="seznam-kartica">
    <${MenijskaVrstica} href="/app/help" ikona="circle-question-mark" naslov=${t("Support")} />
    <${MenijskaVrstica} href="/app/about" ikona="info" naslov=${t("About")} />
    <a class="menijska-vrstica" href="/terms" target="_blank" rel="noopener"><${Ikona} ime="link" /><span>${oznakaPogojev()}</span></a>
    <a class="menijska-vrstica" href=${zasebnost} target="_blank" rel="noopener"><${Ikona} ime="lock" /><span>${t("Privacy Policy")}</span></a>
  </div>`;
}

function MeniJezik() {
  return html`<div class="seznam-kartica">
    <a class="menijska-vrstica" href="/app/language"><${Ikona} ime="globe" /><span>${t("Language")}</span></a>
  </div>`;
}
