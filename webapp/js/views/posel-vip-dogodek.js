/* VIP mize pri poslovnem dogodku. GET /business/events/:id/vip vidijo vse vloge (tudi vratar/bar mora videti,
   kaj pripraviti), PUT /business/events/:id/vip samo owner/manager (streznik uveljavi 403; vratar do obrazca
   dogodka sploh ne pride).
   - VipDogodka: razdelek v obrazcu dogodka - vklop prodaje mize, prepis cene ali izklop po mizi, seznam rezervacij.
   - RezervacijeVip: samo seznam rezervacij (zaslon vstopnic dogodka, ki je odprt vsem vlogam).
   Rezervacija po telefonu ("hold"): gost poklice klub, owner/manager oznaci mizo na dogodku kot rezervirano, da je prek
   Outly nihce ne more kupiti (placilo gre mimo Outly). POST/DELETE /business/events/:id/tables/:tableId/hold vrneta
   celoten odgovor kot GET .../vip. Vratar rezervacijo vidi, gumbov nima (vloge uveljavlja streznik, 403). Ime gosta in
   opomba sta prosto besedilo: v DOM samo kot besedilo htm predloge.
   - RazporedDogodka (organizator, issue outly-backend#175): izbira vira razporeda VIP miz za dogodek prek
     GET|PUT /business/events/:id/vip-layout - kopija tlorisa gostitelja, lasten razpored (urejevalnik v views/posel-vip.js)
     ali brez VIP miz. Pod njo se prikaze VipDogodka (prodaja, rezervacije). 404/403 (star backend) -> razdelka ni. */
import { html, useEffect, useRef, useState } from "../lib.js";
import { t, tn } from "../i18n.js";
import { sporocilo, ApiError } from "../napake.js";
import { Ikona, List, Nalaganje, Napaka } from "../ui.js";
import { navigiraj } from "../usmerjanje.js";
import { IKONE } from "../ikone.js";
import { poslovno, centiIz, evriBesedilo } from "../posel.js";
import {
  C, normalizirajTloris, normalizirajMize, sporociloVip, doOseb, TlorisPlatno, ElementTlorisa, OblikaMize
} from "../vip.js";

const NAJVEC_IME = 60, NAJVEC_OPOMBA = 200;

const celo = (v, d = 0) => { const n = Math.trunc(Number(v)); return Number.isFinite(n) ? n : d; };

export function normaliziraj(r) {
  const mize = normalizirajMize(r && r.tables).map(m => {
    const b = m.booking && typeof m.booking === "object" ? m.booking : null;
    // Rezervacija po telefonu; star backend polja nima -> null.
    const h = m.hold && typeof m.hold === "object" ? m.hold : null;
    return {
      ...m,
      podporaHold: Object.prototype.hasOwnProperty.call(m, "hold"),   // star backend polja nima: ponudbe rezervacije po telefonu ne kazemo (POST bi vrnil 404)
      disabled: m.disabled === true,
      archived: m.archived === true,   // arhivirana miza z rezervacijo na tem dogodku: samo v seznamu rezervacij
      default_price_cents: celo(m.default_price_cents, m.price_cents),
      // source (backend 23. 10. 2026): "app" = gost rezerviral v aplikaciji (placa na vratih), sicer telefon (tudi star backend brez polja).
      hold: h ? {
        guest_name: String(h.guest_name || ""), note: String(h.note || ""), created_at: h.created_at || null,
        source: h.source === "app" ? "app" : "phone", username: String(h.username || ""),
        package_name: String(h.package_name || ""), package_description: String(h.package_description || ""),
        price_cents: h.price_cents == null ? null : celo(h.price_cents, 0)
      } : null,
      booking: b ? { ...b, guests: celo(b.guests, 0), checked_in: celo(b.checked_in, 0), buyer_username: String(b.buyer_username || "") } : null
    };
  });
  // payment (backend 23. 10. 2026): "app" | "door"; podporaPlacila = backend polje pozna (star backend: izbire ne kazemo, PUT bi ga prezrl).
  const podporaPlacila = !!r && Object.prototype.hasOwnProperty.call(r, "payment");
  return { enabled: !!(r && r.enabled), valuta: (r && r.currency) || "EUR", plan: normalizirajTloris(r && r.plan), mize,
    placilo: r && r.payment === "door" ? "door" : "app", podporaPlacila };
}

/** ver = razlicica obrazca: poveca se ob nalaganju in po shranjevanju (obrazec se napolni iz odgovora), NE ob rezervaciji
    po telefonu (samoRez) - sicer bi odgovor streznika povozil se neshranjene cene in stikala. */
export function useVip(klub, dogodek) {
  const [s, setS] = useState({ nalaga: true, napaka: null, d: null, ver: 0 });
  const nalozi = () => {
    setS(x => ({ ...x, nalaga: !x.d, napaka: null }));
    return poslovno(klub, `/business/events/${dogodek}/vip`)
      .then(r => setS(x => ({ nalaga: false, napaka: null, d: normaliziraj(r), ver: x.ver + 1 })))
      .catch(e => setS(x => ({ ...x, nalaga: false, napaka: e })));
  };
  useEffect(() => { if (klub && dogodek) nalozi(); }, [klub, dogodek]);
  const nastavi = (r, samoRez = false) => setS(x => ({ nalaga: false, napaka: null, d: normaliziraj(r), ver: samoRez ? x.ver : x.ver + 1 }));
  /** Tiha osvezitev samo rezervacij (npr. po 409): obrazec ostane, kot je. */
  const osvezi = () => poslovno(klub, `/business/events/${dogodek}/vip`).then(r => nastavi(r, true)).catch(() => {});
  return { ...s, nalozi, nastavi, osvezi };
}

/** Kako je miza rezervirana brez placila v aplikaciji: gost v aplikaciji (placa na vratih) ali klub po telefonu. */
export const opisHold = h => (h && h.source === "app" ? t("Reserved in the app") : t("Reserved by phone"));

/** Star backend (404) ali vloga brez pravice (403): razdelka ni - ne motimo. */
const brezPodpore = e => !!e && (e.status === 404 || e.status === 403);

/** Rezervacije: miza, kupec, paket, prisli X/N. sprosti (owner/manager): Release tudi pri telefonski rezervaciji na
    arhivirani mizi, ki je drugje na zaslonu ni (aktivne mize imajo Release pod vrstico mize). */
function SeznamRezervacij({ mize, sprosti = null }) {
  const rez = mize.filter(m => m.booking || m.hold);
  if (!rez.length) return html`<p class="opomba srednje">${t("No reservations yet")}</p>`;
  return html`<div class="vip-rezervacije">${rez.map(m => m.booking ? html`<div class="vip-rez" key=${m.id}>
    <span class="vip-rez-miza">${m.label}</span>
    <span class="kv-besedilo"><strong>${m.booking.buyer_username || "-"}</strong>
      <span>${m.booking.package_name || t("Table")} ${m.booking.public_ref ? "· " + m.booking.public_ref : ""}</span></span>
    <span class="vip-rez-vstop"><strong>${m.booking.checked_in}/${m.booking.guests || m.seats}</strong><small>${t("Checked in")}</small></span>
  </div>` : html`<div class="vip-rez" key=${m.id}>
    <span class="vip-rez-miza">${m.label}</span>
    <span class="vip-hold-tekst"><strong>${m.hold.guest_name || "-"}</strong>
      ${m.hold.note ? html`<span>${m.hold.note}</span>` : null}</span>
    <span class="vip-rez-vstop vip-rez-tel"><${Ikona} ime=${m.hold.source === "app" ? "ticket" : "phone"} velikost=${18} /><small>${m.hold.source === "app" ? t("Pay at the door") : t("Phone")}</small>
      ${sprosti && m.archived ? html`<button type="button" class="vip-hold-gumb" onClick=${() => sprosti(m)}>${t("Release")}</button>` : null}</span>
  </div>`)}</div>`;
}

/** Samo rezervacije (zaslon vstopnic dogodka, vse vloge). Skrito, dokler dogodek nima VIP miz ali rezervacij.
    osvezi: stevec, ki ga starsi poveca, ko se stanje vstopov spremeni (prisli X/N). */
export function RezervacijeVip({ klub, dogodek, osvezi = 0 }) {
  const v = useVip(klub, dogodek);
  useEffect(() => { if (osvezi) v.nalozi(); }, [osvezi]);   // npr. po rocnem vstopu na istem zaslonu
  if (v.napaka) return brezPodpore(v.napaka) ? null : html`<${Napaka} besedilo=${sporocilo(v.napaka)} znova=${v.nalozi} />`;
  if (!v.d) return null;
  if (!v.d.enabled && !v.d.mize.some(m => m.booking || m.hold)) return null;
  return html`<section class="vip-razdelek">
    <h2 class="podnaslov">${t("VIP reservations")}</h2>
    <${SeznamRezervacij} mize=${v.d.mize} />
  </section>`;
}

/** Ikona telefona znotraj tlorisa (ugnezden SVG, paths iz nabora ikon). */
function IkonaTelefon({ x, y, velikost }) {
  return html`<svg class="tl-tel" x=${x} y=${y} width=${velikost} height=${velikost} viewBox="0 0 24 24" fill="none"
    stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">
    ${IKONE.phone.map(([el, atr]) => html`<${el} ...${atr} />`)}
  </svg>`;
}

/** Tloris dogodka samo za branje: prosta / prodana (dashed) / rezervirana po telefonu (polna + ikona telefona). */
function TlorisDogodka({ plan, mize }) {
  return html`<div class="vip-tloris-okvir"><${TlorisPlatno} plan=${plan} oznaka=${t("Floor plan")}>
    ${plan.elements.map((e, i) => html`<${ElementTlorisa} key=${"e" + i} e=${e} />`)}
    ${mize.filter(m => !m.archived).map(m => {
      const stanje = m.booking ? "prodana" : m.hold ? "telefon" : "prosta";
      const sir = m.w * C, vis = m.h * C, ik = Math.max(7, Math.min(12, Math.min(sir, vis) * 0.34));
      const okrogla = m.shape === "round";
      const ix = m.x * C + sir - ik - (okrogla ? sir * 0.14 : 2), iy = m.y * C + (okrogla ? vis * 0.14 : 2);
      return html`<g key=${m.id} class=${"tl-miza " + stanje} role="img"
        aria-label=${`${t("Table")} ${m.label}, ${m.booking ? t("Booked") : m.hold ? opisHold(m.hold) : t("Available")}`}>
        <${OblikaMize} m=${m} napis2=${m.booking ? t("Booked") : ""} />
        ${m.hold && m.hold.source !== "app" ? html`<${IkonaTelefon} x=${ix} y=${iy} velikost=${ik} />` : null}
      </g>`;
    })}
  <//></div>
  <div class="vip-legenda" aria-hidden="true">
    <span><i class="tl-pika prosta"></i>${t("Available")}</span>
    <span><i class="tl-pika prodana"></i>${t("Booked")}</span>
    <span><i class="tl-pika telefon"></i>${t("Reserved")}</span>
  </div>`;
}

/** Razdelek »Available« v Reservations > dogodek (owner, manager; issue outly-backend#444 C1): proste mize z gumbom »Mark as reserved«.
    Isti klic in obrazec kot rezerviraj() v VipDogodka (POST .../tables/:tableId/hold { guest_name, note }); po uspehu nova slika iz odgovora
    (nastavi), ob 409 sporocilo in ponovno nalaganje (osvezi). Prosta miza = ni arhivirana, brez nakupa in rezervacije; star backend brez
    polja hold: razdelka ni (POST bi vrnil 404). Ime gosta in opomba sta prosto besedilo: v DOM samo kot besedilo htm predloge. */
export function ProsteMize({ klub, dogodek, mize, nastavi, osvezi }) {
  const [rez, setRez] = useState(null);   // { id, gost, opomba, napaka, posiljam }
  const [obvestilo, setObvestilo] = useState("");
  const [fokus, setFokus] = useState(null);   // { k, n }: kam vrniti fokus po dejanju (gumb mize ali naslov razdelka)
  const gostRef = useRef(null), koren = useRef(null);
  const proste = mize.filter(m => !m.archived && !m.booking && !m.hold && m.podporaHold)
    .sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true }));
  const odprtaId = rez ? rez.id : null;
  useEffect(() => { if (odprtaId != null && gostRef.current) gostRef.current.focus(); }, [odprtaId]);
  useEffect(() => {
    if (!fokus) return undefined;
    const id = setTimeout(() => {
      const r = koren.current;
      if (!r) return;
      const el = r.querySelector(`[data-fokus="${fokus.k}"]`) || r.querySelector('[data-fokus="naslov"]');
      if (el) el.focus();
    }, 0);
    return () => clearTimeout(id);
  }, [fokus]);
  const fokusiraj = k => setFokus(f => ({ k, n: f ? f.n + 1 : 1 }));
  const urediRez = polje => e => { const vr = e.target.value; setRez(r => r && { ...r, [polje]: vr, napaka: "" }); };

  async function rezerviraj(m) {
    if (!rez || rez.posiljam) return;
    const ime = rez.gost.trim(), opomba = rez.opomba.trim();
    if (!ime) return setRez(r => r && { ...r, napaka: t("Enter the guest name.") });
    if ([...ime].length > NAJVEC_IME || [...opomba].length > NAJVEC_OPOMBA) return setRez(r => r && { ...r, napaka: t("The name or note is too long.") });
    setObvestilo("");
    setRez(r => r && { ...r, posiljam: true, napaka: "" });
    try {
      nastavi(await poslovno(klub, `/business/events/${dogodek}/tables/${m.id}/hold`, { method: "POST", body: { guest_name: ime, note: opomba || null } }));
      setRez(null);
      fokusiraj("naslov");
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) {
        await osvezi();   // medtem zasedena (kupec ali kolega): nova slika, obrazec zapri, sporocilo v razdelku
        setRez(null); setObvestilo(sporociloVip(e)); fokusiraj("naslov");
      } else setRez(r => r && { ...r, posiljam: false, napaka: sporociloVip(e) });
    }
  }

  if (!proste.length && !obvestilo) return null;
  return html`<section class="vip-razdelek" ref=${koren}>
    <h2 class="podnaslov" tabindex="-1" data-fokus="naslov">${t("Available")}</h2>
    ${obvestilo ? html`<p class="napaka-besedilo" role="alert">${obvestilo}</p>` : null}
    <div class="vip-mize-seznam" data-testid="proste-mize">${proste.map(m => {
      const odprta = !!rez && rez.id === m.id;
      return html`<div class="vip-miza-blok" key=${m.id}>
        <div class="vip-vrstica-mize">
          <span class="kv-besedilo"><strong>${m.label}</strong><span>${doOseb(m.seats)}</span></span>
        </div>
        ${!odprta ? html`<button type="button" class="vip-hold-gumb" data-fokus=${"mark-" + m.id} onClick=${() => { setObvestilo(""); setRez({ id: m.id, gost: "", opomba: "", napaka: "", posiljam: false }); }}>
          <${Ikona} ime="phone" velikost=${16} />${t("Mark as reserved")}</button>` : html`<form class="vip-hold-obrazec" onSubmit=${e => { e.preventDefault(); rezerviraj(m); }} noValidate>
          <label class="polje-oznaceno"><span>${t("Guest name")}</span>
            <input ref=${gostRef} value=${rez.gost} maxLength=${NAJVEC_IME} autocomplete="off" required onInput=${urediRez("gost")} /></label>
          <label class="polje-oznaceno"><span>${t("Note")}</span>
            <input value=${rez.opomba} maxLength=${NAJVEC_OPOMBA} autocomplete="off" placeholder=${t("6 guests, arriving 23:00")} onInput=${urediRez("opomba")} /></label>
          ${rez.napaka ? html`<p class="napaka-besedilo" role="alert">${rez.napaka}</p>` : null}
          <div class="vip-hold-gumbi">
            <button type="submit" class="gumb-siv majhen poudarjen" disabled=${rez.posiljam}>${rez.posiljam ? t("Saving...") : t("Reserve")}</button>
            <button type="button" class="gumb-siv majhen" disabled=${rez.posiljam} onClick=${() => { setRez(null); fokusiraj("mark-" + m.id); }}>${t("Cancel")}</button>
          </div>
        </form>`}
      </div>`;
    })}</div>
  </section>`;
}

/** Razdelek "VIP tables" v obrazcu dogodka (owner/manager). Ima svoj gumb Save (loceno od obrazca dogodka). */
export function VipDogodka({ klub, dogodek, organizator = false }) {
  const v = useVip(klub, dogodek);
  const [vklop, setVklop] = useState(false);
  const [placilo, setPlacilo] = useState("app");   // "app" | "door": placilo mize v aplikaciji ali z gotovino na VIP vratih
  const [cene, setCene] = useState({});
  const [izklopljene, setIzklopljene] = useState(new Set());
  const [shranjujem, setShranjujem] = useState(false);
  const [napaka, setNapaka] = useState("");
  const [shranjeno, setShranjeno] = useState(false);
  // Rezervacija po telefonu: odprt obrazec pri eni mizi, potrditev sprostitve v listu.
  const [rez, setRez] = useState(null);   // { id, gost, opomba, napaka, posiljam }
  const [sprosti, setSprosti] = useState(null);   // { miza, napaka, posiljam }
  const [obvestilo, setObvestilo] = useState("");   // npr. 409: miza je medtem zasedena
  const [fokus, setFokus] = useState(null);   // { k: kljuc elementa, n } - kam vrniti fokus po dejanju
  const gostRef = useRef(null), koren = useRef(null);
  const d = v.d;
  const baza = `/app/business/${klub}`;
  const aktivne = d ? d.mize.filter(m => !m.archived) : [];   // arhiviranih ne urejamo in ne posiljamo v PUT

  // Obrazec se napolni iz odgovora streznika (ob nalaganju in po shranjevanju).
  useEffect(() => {
    if (!d) return;
    setVklop(d.enabled);
    setPlacilo(d.placilo);
    setCene(Object.fromEntries(d.mize.map(m => [m.id, evriBesedilo(m.price_cents).replace(/\.00$/, "")])));
    setIzklopljene(new Set(d.mize.filter(m => m.disabled).map(m => m.id)));
  }, [v.ver]);

  const odprtaId = rez ? rez.id : null;
  useEffect(() => { if (odprtaId != null && gostRef.current) gostRef.current.focus(); }, [odprtaId]);   // fokus v polje "Guest name"
  // Po dejanju fokus na smiseln element (gumb iste mize, sicer naslov razdelka) - ne na body, ko element izgine.
  // setTimeout: List ob zaprtju vrne fokus na element, ki ga ni vec; nas klic mora priti za njim.
  useEffect(() => {
    if (!fokus) return undefined;
    const id = setTimeout(() => {
      const r = koren.current;
      if (!r) return;
      const el = r.querySelector(`[data-fokus="${fokus.k}"]`) || r.querySelector('[data-fokus="naslov"]');
      if (el) el.focus();
    }, 0);
    return () => clearTimeout(id);
  }, [fokus]);
  const fokusiraj = k => setFokus(f => ({ k, n: f ? f.n + 1 : 1 }));

  if (v.napaka && brezPodpore(v.napaka)) return null;
  const naslov = html`<legend tabindex="-1" data-fokus="naslov">${organizator ? t("Table sales and reservations") : t("VIP tables")}</legend>`;
  if (v.napaka) return html`<fieldset>${naslov}<${Napaka} besedilo=${sporocilo(v.napaka)} znova=${v.nalozi} /></fieldset>`;
  if (!d) return html`<fieldset>${naslov}<${Nalaganje} /></fieldset>`;

  async function shrani() {
    setNapaka(""); setShranjeno(false);
    const tables = [];
    for (const m of aktivne) {
      const c = centiIz(cene[m.id], 100000);
      if (c === undefined) { return setNapaka(t("Enter the price as a number, e.g. 12.50.")); }
      // Prazno ali enako privzeti = privzeta cena (izjema se pobrise).
      tables.push({ table_id: m.id, price_cents: c == null || c === m.default_price_cents ? null : c, disabled: izklopljene.has(m.id) });
    }
    setShranjujem(true);
    try {
      v.nastavi(await poslovno(klub, `/business/events/${dogodek}/vip`, { method: "PUT", body: d.podporaPlacila ? { enabled: vklop, payment: placilo, tables } : { enabled: vklop, tables } }));
      setShranjeno(true);
    } catch (e) { setNapaka(sporociloVip(e)); }
    setShranjujem(false);
  }
  const odpriRez = m => setRez({ id: m.id, gost: "", opomba: "", napaka: "", posiljam: false });
  const urediRez = polje => e => { const vr = e.target.value; setRez(r => r && { ...r, [polje]: vr, napaka: "" }); };
  async function rezerviraj(m) {
    if (!rez || rez.posiljam) return;
    const ime = rez.gost.trim(), opomba = rez.opomba.trim();
    if (!ime) return setRez(r => r && { ...r, napaka: t("Enter the guest name.") });
    if ([...ime].length > NAJVEC_IME || [...opomba].length > NAJVEC_OPOMBA) return setRez(r => r && { ...r, napaka: t("The name or note is too long.") });
    setObvestilo("");
    setRez(r => r && { ...r, posiljam: true, napaka: "" });
    try {
      v.nastavi(await poslovno(klub, `/business/events/${dogodek}/tables/${m.id}/hold`, { method: "POST", body: { guest_name: ime, note: opomba || null } }), true);
      setRez(null);
      fokusiraj("release-" + m.id);
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) {
        // Medtem zasedena (kupec ali kolega): osvezi stanje, obrazec zapri (miza ni vec prosta), napako pokazi v razdelku.
        await v.osvezi();
        setRez(null); setObvestilo(sporociloVip(e)); fokusiraj("naslov");
      } else setRez(r => r && { ...r, posiljam: false, napaka: sporociloVip(e) });
    }
  }
  async function sprostiMizo() {
    if (!sprosti || sprosti.posiljam) return;
    const miza = sprosti.miza;
    setObvestilo("");
    setSprosti(x => x && { ...x, posiljam: true, napaka: "" });
    try {
      v.nastavi(await poslovno(klub, `/business/events/${dogodek}/tables/${miza.id}/hold`, { method: "DELETE" }), true);
      setSprosti(null);
      fokusiraj("mark-" + miza.id);
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) { v.osvezi(); setSprosti(null); return fokusiraj("mark-" + miza.id); }   // rezervacije ze ni (kolega jo je sprostil)
      setSprosti(x => x && { ...x, posiljam: false, napaka: sporocilo(e) });
    }
  }
  const preklopi = id => setIzklopljene(s => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });

  // Organizator brez miz (razpored dogodka "No VIP tables"): razdelka ni, razen ce so ostale rezervacije arhiviranih miz.
  if (organizator && !aktivne.length && !d.mize.some(m => m.booking || m.hold)) return null;
  if (!aktivne.length) return html`<fieldset>${naslov}
    <p class="opomba">${t("Your club has no VIP tables yet. Draw the floor plan once and reuse it for every event.")}</p>
    <a class="gumb-siv" href=${baza + "/vip"}><${Ikona} ime="crown" velikost=${18} /> ${t("Set up VIP tables")}</a>
  </fieldset>`;

  // Telefonska rezervacija je mogoca tudi, ko prodaja prek Outly NI vklopljena (klub, ki mize prodaja samo po telefonu).
  // Cene in izklopi miz so samo pri vklopljeni prodaji. Prosta miza = ni arhivirana, brez booking, brez hold (tudi ce je za
  // ta dogodek izklopljena za spletno prodajo).
  const kazi = vklop || aktivne.some(m => m.podporaHold);
  const odpriSprosti = m => setSprosti({ miza: m, napaka: "", posiljam: false });
  return html`<fieldset class="vip-dogodek" ref=${koren}>${naslov}
    <label class="stikalo-vrstica"><span class="kv-besedilo"><strong>${t("Sell VIP tables for this event")}</strong>
      <span>${t("Guests book a table and choose a bottle package.")}</span></span>
      <input type="checkbox" role="switch" class="stikalo" checked=${vklop} onChange=${e => { setVklop(e.target.checked); setShranjeno(false); }} /></label>
    ${vklop && d.podporaPlacila ? html`<div class="vip-placilo" role="radiogroup" aria-label=${t("How do guests pay for a table?")}>
      <h3 class="nastavitev-naslov">${t("How do guests pay for a table?")}</h3>
      ${[["app", t("Pay in the app"), t("Guests pay by card and get VIP tickets with a QR code.")],
         ["door", t("Cash at the VIP door"), t("Guests reserve a table in the app and pay in cash at the VIP door. No payment in the app.")]].map(([vr, naslovP, opisP]) => html`
        <label class=${"vip-paket" + (placilo === vr ? " izbran" : "")} key=${vr}>
          <input type="radio" name="vip-placilo" value=${vr} checked=${placilo === vr} onChange=${() => { setPlacilo(vr); setShranjeno(false); }} />
          <span class="vip-radio" aria-hidden="true"></span>
          <span class="kv-besedilo"><strong>${naslovP}</strong><span>${opisP}</span></span>
        </label>`)}
      <span class="opomba">${t("Tables that are already paid or reserved stay as they are.")}</span>
    </div>` : null}
    ${obvestilo ? html`<p class="napaka-besedilo" role="alert">${obvestilo}</p>` : null}
    ${kazi ? html`${d.plan ? html`<${TlorisDogodka} plan=${d.plan} mize=${d.mize} />` : null}
    <div class="vip-mize-seznam">${aktivne.map(m => {
      const zasedena = !!m.booking || !!m.hold;
      const odprta = !!rez && rez.id === m.id && !zasedena;
      return html`<div class="vip-miza-blok" key=${m.id}>
      <div class=${"vip-vrstica-mize" + (zasedena ? " zasedena" : "")}>
        <span class="kv-besedilo"><strong>${m.label}</strong>
          <span>${m.booking ? t("Booked") : m.hold ? opisHold(m.hold) : doOseb(m.seats)}</span></span>
        ${vklop ? html`<label class="polje vip-cena-polje"><span class="skrito">${t("Price") + " " + m.label}</span>
          <input inputmode="decimal" value=${cene[m.id] == null ? "" : cene[m.id]} disabled=${zasedena}
            placeholder=${evriBesedilo(m.default_price_cents).replace(/\.00$/, "")}
            onInput=${e => { const vr = e.target.value; setCene(c => ({ ...c, [m.id]: vr })); setShranjeno(false); }} /></label>
        <span class="utisano">€</span>
        <label class="vip-stikalo"><span class="skrito">${t("On sale") + " " + m.label}</span>
          <input type="checkbox" role="switch" class="stikalo" checked=${!izklopljene.has(m.id)} disabled=${zasedena}
            onChange=${() => { preklopi(m.id); setShranjeno(false); }} /></label>` : null}
      </div>
      ${m.hold ? html`<div class="vip-hold">
        <${Ikona} ime=${m.hold.source === "app" ? "ticket" : "phone"} velikost=${18} />
        <span class="vip-hold-tekst"><strong>${m.hold.guest_name || "-"}</strong>${m.hold.note ? html`<span>${m.hold.note}</span>` : null}</span>
        <button type="button" class="vip-hold-gumb" data-fokus=${"release-" + m.id} onClick=${() => odpriSprosti(m)}>${t("Release")}</button>
      </div>` : m.podporaHold && !m.booking && !odprta ? html`<button type="button" class="vip-hold-gumb" data-fokus=${"mark-" + m.id} onClick=${() => odpriRez(m)}>
        <${Ikona} ime="phone" velikost=${16} />${t("Mark as reserved")}</button>` : null}
      ${odprta ? html`<form class="vip-hold-obrazec" onSubmit=${e => { e.preventDefault(); rezerviraj(m); }} noValidate>
        <label class="polje-oznaceno"><span>${t("Guest name")}</span>
          <input ref=${gostRef} value=${rez.gost} maxLength=${NAJVEC_IME} autocomplete="off" required onInput=${urediRez("gost")} /></label>
        <label class="polje-oznaceno"><span>${t("Note")}</span>
          <input value=${rez.opomba} maxLength=${NAJVEC_OPOMBA} autocomplete="off" placeholder=${t("6 guests, arriving 23:00")} onInput=${urediRez("opomba")} /></label>
        ${rez.napaka ? html`<p class="napaka-besedilo" role="alert">${rez.napaka}</p>` : null}
        <div class="vip-hold-gumbi">
          <button type="submit" class="gumb-siv majhen poudarjen" disabled=${rez.posiljam}>${rez.posiljam ? t("Saving...") : t("Reserve")}</button>
          <button type="button" class="gumb-siv majhen" disabled=${rez.posiljam} onClick=${() => { setRez(null); fokusiraj("mark-" + m.id); }}>${t("Cancel")}</button>
        </div>
      </form>` : null}
      </div>`;
    })}</div>
    ${vklop ? html`<span class="opomba">${t("The price is the default from the floor plan. Change it for this event only, or switch a table off.")}</span>` : null}` : null}
    ${napaka ? html`<p class="napaka-besedilo" role="alert">${napaka}</p>` : null}
    ${shranjeno ? html`<p class="uspeh-besedilo" role="status">${t("VIP settings saved.")}</p>` : null}
    <button type="button" class="gumb-siv" onClick=${shrani} disabled=${shranjujem}>${shranjujem ? t("Saving...") : t("Save VIP settings")}</button>
    <a class="povezava-modra" href=${baza + "/vip"}>${organizator ? t("Edit bottle packages") : t("Edit floor plan and bottle packages")}</a>
    <h3 class="nastavitev-naslov">${t("VIP reservations")}</h3>
    <${SeznamRezervacij} mize=${d.mize} sprosti=${odpriSprosti} />
    <${List} odprt=${!!sprosti} zapri=${() => setSprosti(null)} brezZapiranja=${!!sprosti && sprosti.posiljam} naslov=${t("Release this reservation?")}>
      ${sprosti ? html`<p class="besedilo-opis">${t("Table")} ${sprosti.miza.label} · ${sprosti.miza.hold ? sprosti.miza.hold.guest_name : ""}</p>` : null}
      ${sprosti && sprosti.napaka ? html`<p class="napaka-besedilo" role="alert">${sprosti.napaka}</p>` : null}
      <button type="button" class="gumb-rdec" disabled=${!!sprosti && sprosti.posiljam} onClick=${sprostiMizo}>${sprosti && sprosti.posiljam ? t("Saving...") : t("Release")}</button>
      <button type="button" class="gumb-siv" disabled=${!!sprosti && sprosti.posiljam} onClick=${() => setSprosti(null)}>${t("Keep it")}</button>
    <//>
  </fieldset>`;
}

/** Razpored VIP miz dogodka za organizatorja: kopija tlorisa gostitelja, lasten razpored ali brez VIP miz.
    Razdelek se pokaze samo, ko dogodek ze obstaja (pri novem: namig v obrazcu). */
export function RazporedDogodka({ klub, dogodek, neshranjeno = false }) {
  const [s, setS] = useState({ nalaga: true, napaka: null, d: null, ver: 0 });
  const [napaka, setNapaka] = useState("");
  const [posiljam, setPosiljam] = useState(false);
  const [potrdi, setPotrdi] = useState(null);   // "kopija" | "brez"
  const baza = `/app/business/${klub}`;
  const pot = `/business/events/${dogodek}/vip-layout`;
  const nalozi = () => {
    setS(x => ({ ...x, nalaga: !x.d, napaka: null }));
    return poslovno(klub, pot)
      .then(r => setS(x => ({ nalaga: false, napaka: null, d: r && typeof r === "object" ? r : {}, ver: x.ver + 1 })))
      .catch(e => setS(x => ({ ...x, nalaga: false, napaka: e })));
  };
  useEffect(() => { if (klub && dogodek) nalozi(); }, [klub, dogodek]);

  // Star backend (404) ali brez pravice (403): brez izbire razporeda, prodaja/rezervacije kot pri navadnem klubu.
  if (s.napaka && brezPodpore(s.napaka)) return html`<${VipDogodka} klub=${klub} dogodek=${dogodek} />`;
  const naslov = html`<legend>${t("VIP tables")}</legend>`;
  if (s.napaka) return html`<fieldset>${naslov}<${Napaka} besedilo=${sporocilo(s.napaka)} znova=${nalozi} /></fieldset>`;
  if (!s.d) return html`<fieldset>${naslov}<${Nalaganje} /></fieldset>`;

  const d = s.d;
  const lasten = d.source === "event";
  const gostitelj = String(d.venue_club_name || "");
  const imaGostitelja = d.venue_has_layout === true;
  const izvor = lasten && d.from_club_id != null;   // razpored je bil kopiran iz gostitelja
  const miz = Array.isArray(d.tables) ? d.tables.filter(m => m && m.archived !== true).length : 0;
  const urejevalnik = `${baza}/events/${dogodek}/vip`;

  async function poslji(body, potemOdpri) {
    setNapaka(""); setPosiljam(true);
    try {
      const r = await poslovno(klub, pot, { method: "PUT", body });
      setS(x => ({ nalaga: false, napaka: null, d: r && typeof r === "object" ? r : {}, ver: x.ver + 1 }));
      setPotrdi(null); setPosiljam(false);
      if (potemOdpri) navigiraj(urejevalnik);
    } catch (e) { setNapaka(sporociloVip(e)); setPosiljam(false); setPotrdi(null); }
  }
  const kopiraj = () => poslji({ source: "event", copy_from_venue: true }, true);
  const brez = () => poslji({ source: "club" }, false);
  // Neshranjen obrazec dogodka: odhod v urejevalnik bi izgubil spremembe (in kopija bi vzela staro prizorisce) - najprej Save.
  const izberiGostitelja = () => { if (lasten) setPotrdi("kopija"); else kopiraj(); };
  const izberiLastnega = () => navigiraj(urejevalnik);
  const izberiBrez = () => { if (lasten) setPotrdi("brez"); };

  const vir = (izbran, ob, naslovVira, opis, onemogoceno = false) => html`<button type="button" class=${"vip-vir" + (izbran ? " izbran" : "")}
    aria-pressed=${izbran} disabled=${posiljam || onemogoceno} onClick=${ob}>
    <span class="kv-besedilo"><strong>${naslovVira}</strong><span>${opis}</span></span>
    ${izbran ? html`<${Ikona} ime="circle-check" velikost=${20} />` : null}
  </button>`;

  return html`<fieldset class="vip-razpored"><legend>${t("VIP tables")}</legend>
    <div class="vip-viri" role="group" aria-label=${t("VIP tables")}>
      ${imaGostitelja ? vir(izvor, izberiGostitelja, t("Use {venue}'s layout", { venue: gostitelj || t("the venue") }),
        t("Copies the floor plan and tables. You can change prices and tables afterwards."), neshranjeno) : null}
      ${vir(lasten && !izvor, izberiLastnega, t("Own layout for this event"), t("Draw a floor plan and tables just for this event."), neshranjeno)}
      ${vir(!lasten, izberiBrez, t("No VIP tables"), t("Guests cannot book tables at this event."), !lasten)}
    </div>
    ${neshranjeno ? html`<p class="opomba oranzna" role="status">${t("Save changes first")}</p>` : null}
    ${lasten ? html`<div class="vip-razpored-stanje">
      <span class="opomba">${tn("1 table", "{n} tables", miz)}${izvor && d.from_club_name ? " · " + t("Copied from {club}", { club: String(d.from_club_name) }) : ""}</span>
      ${neshranjeno ? html`<button type="button" class="gumb-siv" disabled><${Ikona} ime="pencil" velikost=${16} /> ${t("Edit layout and tables")}</button>`
        : html`<a class="gumb-siv" href=${urejevalnik}><${Ikona} ime="pencil" velikost=${16} /> ${t("Edit layout and tables")}</a>`}
    </div>` : null}
    ${napaka ? html`<p class="napaka-besedilo" role="alert">${napaka}</p>` : null}
    <${List} odprt=${potrdi === "kopija"} zapri=${() => setPotrdi(null)} brezZapiranja=${posiljam}
      naslov=${t("Replace this event's tables?")}>
      <p class="besedilo-opis">${t("This event's current tables are replaced with a fresh copy of {venue}'s layout. Tables with orders are archived.", { venue: gostitelj || t("the venue") })}</p>
      <button type="button" class="gumb-rdec" disabled=${posiljam} onClick=${kopiraj}>${posiljam ? t("Saving...") : t("Replace with a copy")}</button>
      <button type="button" class="gumb-siv" disabled=${posiljam} onClick=${() => setPotrdi(null)}>${t("Keep it")}</button>
    <//>
    <${List} odprt=${potrdi === "brez"} zapri=${() => setPotrdi(null)} brezZapiranja=${posiljam}
      naslov=${t("Remove VIP tables from this event?")}>
      <p class="besedilo-opis">${t("The floor plan, tables and prices you drew for this event will be lost. Guests will not be able to book tables.")}</p>
      <p class="besedilo-opis">${t("Tables with orders stay archived and the orders remain valid. Phone reservations on these tables are released.")}</p>
      <p class="besedilo-opis">${t("If your club has its own floor plan, the event goes back to it. Otherwise it has no VIP tables.")}</p>
      <button type="button" class="gumb-rdec" disabled=${posiljam} onClick=${brez}>${posiljam ? t("Saving...") : t("Remove VIP tables")}</button>
      <button type="button" class="gumb-siv" disabled=${posiljam} onClick=${() => setPotrdi(null)}>${t("Keep it")}</button>
    <//>
  </fieldset>
  ${lasten ? html`<${VipDogodka} key=${s.ver} klub=${klub} dogodek=${dogodek} organizator=${true} />` : null}`;
}
