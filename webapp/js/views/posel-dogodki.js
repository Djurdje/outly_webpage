/* Dogodki kluba (BusinessEventsView), obrazec dogodka (EventFormView) in vstopnice dogodka (EventTicketsView).
   GET /business/events vrne VSE dogodke kluba (tudi osnutke in odpovedane), ki jih javni /events ne vraca.
   Cena se vnese v evrih, poslje v CENTIH kot celo stevilo (nikoli plavajoca vejica).
   Vstopnice dogodka so na spletu SAMO za ogled: vstop na vratih (skener, "Check in") je samo v aplikaciji Outly
   (Martin, 29. 9. 2026). */
import { html, useEffect, useRef, useState } from "../lib.js";
import { t, locale } from "../i18n.js";
import { naloziNaCloudinary } from "../api.js";
import { sporocilo } from "../napake.js";
import { navigiraj, nazaj } from "../usmerjanje.js";
import * as P from "../podatki.js";
import { zanrIme, napisCene, seJeKoncal, normalizirajDogodek, koordinata, vSporu, prodajaZaprta, prodajaUstavljena, plakatKartice } from "../oblika.js";
import { GlavaNazaj, Ikona, Plakat, Nalaganje, List } from "../ui.js";
import { useSeja } from "../seja.js";
import { idKluba, poslovno, useKlub, normalizirajDogodke, centiIz, evriBesedilo, NAJVEC_VIDEA } from "../posel.js";
import { PoslovnaNapaka, IzbiraLokacije } from "./posel.js";
import { skenirajVstopnico, naslovRezultata, opisRezultata } from "./posel-skener.js";
import { jeAktiven } from "../sken/okno.js";
import { VipVrstica, OznakaGuestList } from "../vip.js";
import { UrejevalnikIzreza } from "./izrez.js";
import { VipDogodka, RezervacijeVip, RazporedDogodka } from "./posel-vip-dogodek.js";
import { AnalizaDogodka } from "./posel-analiza.js";

const NASLOV_NAJVEC = 200;   // backend NASLOV_NAJVEC (ARCHITECTURE »Naslov dogodka«)

/** Vsebina obrazca za primerjavo "neshranjeno" (zanri so Set). */
const vsebinaObrazca = p => JSON.stringify({ ...p, genres: [...p.genres].sort() });

const datumDogodka = d => (d ? new Intl.DateTimeFormat(locale(), { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false }).format(d) : "");

function stanje(e) {
  if (e.status === "cancelled") return { napis: t("Cancelled"), razred: "rdeca" };
  if (e.status === "draft") return { napis: t("Draft"), razred: "oranzna" };
  return seJeKoncal(e) ? { napis: t("Ended"), razred: "utisano" } : { napis: t("Upcoming"), razred: "zelena" };
}

/* Zakaj kupci ne morejo kupiti (backend 055 #327): pavza ali okno prodaje, ki ga nastavi Outly (admin). Samo objavljen se nekoncan
   dogodek z vstopnicami na Outlyju; star backend (brez polj) = nic. Datuma okna /business/events danes ne vraca. */
function prodajaLastniku(e) {
  if (e.status !== "published" || e.ticket_price_cents == null || seJeKoncal(e)) return "";
  if (prodajaUstavljena(e)) return t("Sales paused");
  return prodajaZaprta(e) ? t("Sales closed") : "";
}

/** Prihajajoci najprej (najblizji na vrhu), nato pretekli (najnovejsi na vrhu) - kot iOS. */
function uredi(seznam) {
  const zdaj = Date.now();
  const cas = e => (e._zacetek ? e._zacetek.getTime() : 0);
  const prihodnji = seznam.filter(e => cas(e) >= zdaj).sort((a, b) => cas(a) - cas(b));
  const pretekli = seznam.filter(e => cas(e) < zdaj).sort((a, b) => cas(b) - cas(a));
  return [...prihodnji, ...pretekli];
}

/* ---------- Seznam ---------- */
export function DogodkiKluba({ klub }) {
  const id = idKluba(klub);
  const [s, setS] = useState({ nalaga: true, napaka: null, dogodki: [] });
  const nalozi = () => {
    setS(x => ({ ...x, nalaga: true, napaka: null }));
    poslovno(id, "/business/events")
      .then(r => setS({ nalaga: false, napaka: null, dogodki: uredi(normalizirajDogodke(r)) }))
      .catch(e => setS({ nalaga: false, napaka: e, dogodki: [] }));
  };
  useEffect(() => { if (id) nalozi(); }, [id]);
  const baza = `/app/business/${id}`;
  return html`<div class="zaslon">
    <${GlavaNazaj} rezerva=${baza} />
    <div class="naslov-z-gumbom">
      <h1 class="velik-naslov">${t("Events")}</h1>
      <a class="gumb-glavni majhen" href=${baza + "/events/new"}><${Ikona} ime="plus" velikost=${16} /> ${t("Add event")}</a>
    </div>
    ${!id ? html`<${PoslovnaNapaka} napaka=${{ status: 404 }} />` : null}
    ${s.nalaga ? html`<${Nalaganje} />` : null}
    <${PoslovnaNapaka} napaka=${s.napaka} znova=${nalozi} />
    ${!s.nalaga && !s.napaka && !s.dogodki.length ? html`<div class="prazno">
      <${Ikona} ime="calendar-plus" velikost=${34} razred="modra" />
      <strong>${t("No events yet")}</strong><span>${t("Tap \"Add event\" to publish your first one.")}</span></div>` : null}
    <div class="seznam">
      ${s.dogodki.map(e => {
        const st = stanje(e);
        return html`<a class="vrstica-dogodka-kluba" key=${e.id} href=${`${baza}/events/${e.id}/edit`}>
          <span class="vdk-slika">${plakatKartice(e) ? html`<${Plakat} src=${plakatKartice(e)} rezerva=${e.poster_url} sirina=${240} alt="" />` : html`<${Ikona} ime="image" velikost=${22} razred="utisano" />`}</span>
          <span class="kv-besedilo">
            <strong>${e.title}</strong>
            <span class="vdk-datum">${datumDogodka(e._zacetek)}</span>
            <span class="vdk-meta"><span class=${st.razred}>${st.napis}</span>
              ${prodajaLastniku(e) ? html`<span class="oranzna" data-testid="prodaja-stanje">${prodajaLastniku(e)}</span>` : null}
              ${e.ticket_price_cents != null || e.ticket_url ? html`<span>${napisCene(e)}</span>` : null}
              ${e.recap_video_url ? html`<span class="modra"><${Ikona} ime="square-play" velikost=${12} /> ${t("Video")}</span>`
                : e.recap_allowed ? html`<span><${Ikona} ime="upload" velikost=${12} /> ${t("Add video")}</span>` : null}</span>
          </span>
          <span class="povezava-modra">${t("Edit")}</span>
        </a>`;
      })}
    </div>
  </div>`;
}

/* ---------- Obrazec ---------- */
const vLokalno = d => {
  const z = n => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}T${z(d.getHours())}:${z(d.getMinutes())}`;
};

export function ObrazecDogodka({ klub, dogodek }) {
  const id = idKluba(klub);
  const urejam = dogodek != null;
  const idDogodka = urejam ? idKluba(dogodek) : null;
  const baza = `/app/business/${id}`;
  const [obstojeci, setObstojeci] = useState(null);
  const [nalaga, setNalaga] = useState(urejam);
  const [napakaNalaganja, setNapakaNalaganja] = useState(null);
  const [vsiZanri, setVsiZanri] = useState(null);   // null = se nalaga / ni uspelo (glej naloziZanre)
  const [zanriNapaka, setZanriNapaka] = useState(false);
  const privzetZacetek = new Date(Date.now() + 7 * 24 * 3600e3);
  privzetZacetek.setSeconds(0, 0);
  const [p, setP] = useState({
    title: "", description: "", start: vLokalno(privzetZacetek), imaKonec: false,
    end: vLokalno(new Date(privzetZacetek.getTime() + 5 * 3600e3)), minAge: "18", genres: new Set(),
    price: "", capacity: "", ticketUrl: "", poster: "", posterCard: "", objavljen: true,
    // Prizorisce (obvezno za organizatorje): nacin "klub" (klub z Outlyja) ali "rocno" (ime, naslov, mesto, tocka na zemljevidu).
    nacin: "klub", gostitelj: null, vName: "", vAddress: "", vCity: "", vTocka: null
  });
  const k = useKlub(id);   // is_organizer: samo organizator mora podati prizorisce
  const organizator = !!(k.klub && k.klub.is_organizer);
  const [nalagaPlakat, setNalagaPlakat] = useState(false);
  const [nalagaVideo, setNalagaVideo] = useState(false);
  const [posnetek, setPosnetek] = useState("");
  const [shranjujem, setShranjujem] = useState(false);
  const [napaka, setNapaka] = useState("");
  const [brisem, setBrisem] = useState(false);
  const vnosPlakat = useRef(null), vnosKartica = useRef(null), vnosVideo = useRef(null);
  const [izrezDelam, setIzrezDelam] = useState(false);   // "Use" je pritisnjen: izrez/nalaganje tece, list se ne sme zapreti
  const [izrez, setIzrez] = useState(null);   // { datoteka, vrsta: "velik" | "majhen" } - izbrana slika caka na izrez, ni se nalozena
  const izhodisce = useRef(null);   // vsebina obrazca ob nalaganju/shranjevanju (urejanje); null = se ni nalozeno
  const nastavi = (k, v) => setP(x => ({ ...x, [k]: v }));

  const naloziZanre = () => { setZanriNapaka(false); P.zanri().then(setVsiZanri).catch(() => setZanriNapaka(true)); };
  useEffect(naloziZanre, []);
  const naloziDogodek = () => {
    setNalaga(true); setNapakaNalaganja(null);
    poslovno(id, "/business/events").then(r => {
      const e = normalizirajDogodke(r).find(x => x.id === idDogodka);
      if (!e) { setNapakaNalaganja({ status: 404 }); setNalaga(false); return; }
      setObstojeci(e);
      setPosnetek(e.recap_video_url || "");
      const np = {
        title: e.title, description: e.description,
        start: e._zacetek ? vLokalno(e._zacetek) : vLokalno(privzetZacetek),
        imaKonec: !!e._konec, end: e._konec ? vLokalno(e._konec) : vLokalno(new Date((e._zacetek || privzetZacetek).getTime() + 5 * 3600e3)),
        minAge: String(e.min_age), genres: new Set(e.genres),
        price: e.ticket_price_cents != null ? evriBesedilo(e.ticket_price_cents) : "",
        capacity: e.capacity != null ? String(e.capacity) : "", ticketUrl: e.ticket_url || "",
        poster: e.poster_url, posterCard: e.poster_card_url || "", objavljen: e.status === "published",
        nacin: e.venue_club_id == null && (e.venue_name || e.venue_city) ? "rocno" : "klub",
        gostitelj: e.venue_club_id != null ? { id: e.venue_club_id, name: e.venue_club_name || "", city: "" } : null,
        vName: e.venue_name, vAddress: e.venue_address, vCity: e.venue_city,
        vTocka: koordinata(e.venue_lat) != null && koordinata(e.venue_lng) != null ? { lat: e.venue_lat, lng: e.venue_lng } : null
      };
      setP(np);
      izhodisce.current = vsebinaObrazca(np);
      setNalaga(false);
    }).catch(e => { setNapakaNalaganja(e); setNalaga(false); });
  };
  useEffect(() => { if (urejam && id && idDogodka) naloziDogodek(); }, [id, idDogodka]);

  const naslov = urejam ? t("Edit event") : t("New event");
  if (!id || (urejam && !idDogodka)) return html`<div class="zaslon"><${GlavaNazaj} naslov=${naslov} rezerva=${baza + "/events"} /><${PoslovnaNapaka} napaka=${{ status: 404 }} /></div>`;
  if (nalaga) return html`<div class="zaslon"><${GlavaNazaj} naslov=${naslov} rezerva=${baza + "/events"} /><${Nalaganje} /></div>`;
  if (napakaNalaganja) return html`<div class="zaslon"><${GlavaNazaj} naslov=${naslov} rezerva=${baza + "/events"} />
    <${PoslovnaNapaka} napaka=${napakaNalaganja} znova=${naloziDogodek} rezerva=${baza + "/events"} /></div>`;

  // Izbira slike ne naloži ničesar: odpre se urejevalnik izreza (4:5 ali 3:4); naloži se šele izrezan JPEG ("Use").
  function izberiPlakat(vrsta) {
    return ev => {
      const d = ev.target.files && ev.target.files[0]; ev.target.value = "";
      if (!d) return;
      if (!/^image\//.test(d.type)) return setNapaka(t("Choose an image file."));
      setNapaka(""); setIzrez({ datoteka: d, vrsta });
    };
  }
  // Napaka nalaganja se vrne urejevalniku (ostane odprt, "Use" je spet na voljo); uspeh zapre list.
  async function nalozi(blob) {
    const vrsta = izrez.vrsta;
    setNalagaPlakat(true); setNapaka("");
    try { nastavi(vrsta === "velik" ? "poster" : "posterCard", await naloziNaCloudinary(blob)); setIzrez(null); }
    finally { setNalagaPlakat(false); setIzrezDelam(false); }
  }
  // Posnetek se shrani TAKOJ (loceno od Save): streznik ga sprejme samo na koncanem dogodku med prvimi tremi.
  async function shraniPosnetek(url) {
    setNapaka("");
    try { const e = normalizirajDogodek(await poslovno(id, `/events/${idDogodka}`, { method: "PATCH", body: { recapVideoUrl: url } })); setPosnetek(e.recap_video_url || ""); }
    catch (e) { setNapaka(sporocilo(e)); }
  }
  async function izberiVideo(ev) {
    const d = ev.target.files && ev.target.files[0]; ev.target.value = "";
    if (!d) return;
    if (!/^video\//.test(d.type)) return setNapaka(t("Choose a video file."));
    if (d.size > NAJVEC_VIDEA) return setNapaka(t("The video is larger than 100 MB. Please pick a shorter one."));
    setNalagaVideo(true); setNapaka("");
    try { await shraniPosnetek(await naloziNaCloudinary(d, "video")); }
    catch (e) { setNapaka(sporocilo(e)); }
    setNalagaVideo(false);
  }

  async function shrani() {
    setNapaka("");
    const title = p.title.trim();
    if (!title) return setNapaka(t("Enter a title."));
    // Najvec 200 znakov (backend, 23. 10. 2026): steje znake Unicode po trim() (emoji = 1), ne enot UTF-16 kot maxlength.
    // Star daljsi naslov, ki ga uporabnik ni spremenil, streznik sprejme (primerja po trim()), zato ga ne zavrnemo.
    if ([...title].length > NASLOV_NAJVEC && !(obstojeci && title === (obstojeci.title || "").trim())) return setNapaka(t("The title can have at most 200 characters."));
    const zacetek = new Date(p.start);
    if (!p.start || Number.isNaN(zacetek.getTime())) return setNapaka(t("Enter a valid start date."));
    const konec = p.imaKonec ? new Date(p.end) : null;
    if (p.imaKonec && (!p.end || Number.isNaN(konec.getTime()))) return setNapaka(t("Enter a valid end date."));
    if (konec && konec < zacetek) return setNapaka(t("End time must be after start time."));
    const starost = Number(p.minAge);
    if (!/^\d{1,2}$/.test(p.minAge.trim()) || starost < 0 || starost > 99) return setNapaka(t("Minimum age must be between 0 and 99."));
    const centi = centiIz(p.price);
    if (centi === undefined) return setNapaka(t("Enter the price as a number, e.g. 12.50."));
    const url = p.ticketUrl.trim();
    if (url && !/^https?:\/\/\S+$/i.test(url)) return setNapaka(t("Ticket link must start with http:// or https://."));
    let kapaciteta = null;
    if (p.capacity.trim()) {
      kapaciteta = Number(p.capacity.trim());
      if (!/^\d+$/.test(p.capacity.trim()) || kapaciteta < 1 || kapaciteta > 100000) return setNapaka(t("Capacity must be a whole number between 1 and 100000."));
    }
    let prizorisce = null;
    if (organizator) {
      if (p.nacin === "klub") {
        if (!p.gostitelj) return setNapaka(t("Choose the club where the event takes place."));
        prizorisce = { venueClubId: p.gostitelj.id };
      } else {
        if (!p.vName.trim() || !p.vCity.trim()) return setNapaka(t("Enter the venue name and city."));
        prizorisce = { venueClubId: null, venueName: p.vName.trim(), venueAddress: p.vAddress.trim(), venueCity: p.vCity.trim(),
          venueLat: p.vTocka ? p.vTocka.lat : null, venueLng: p.vTocka ? p.vTocka.lng : null };
      }
    }
    const body = {
      ...prizorisce,
      title, description: p.description, startAt: zacetek.toISOString(), endAt: konec ? konec.toISOString() : null,
      // Brez nalozenega seznama zanrov obdrzimo izbrane (sicer bi PATCH zanre izbrisal).
      minAge: starost, genres: vsiZanri ? vsiZanri.filter(g => p.genres.has(g)) : [...p.genres],
      status: obstojeci && obstojeci.status === "cancelled" ? "cancelled" : (p.objavljen ? "published" : "draft"),
      currency: "EUR", ticketUrl: url, posterUrl: p.poster, posterCardUrl: p.posterCard, ticketPriceCents: centi, capacity: kapaciteta
    };
    setShranjujem(true);
    try {
      if (urejam) await poslovno(id, `/events/${idDogodka}`, { method: "PATCH", body });
      else await poslovno(id, "/events", { method: "POST", body: { ...body, clubId: id } });
      navigiraj(baza + "/events", { zamenjaj: true });
    } catch (e) { setNapaka(sporocilo(e)); setShranjujem(false); }
  }
  async function izbrisi() {
    setBrisem(false); setShranjujem(true); setNapaka("");
    try { await poslovno(id, `/events/${idDogodka}`, { method: "DELETE" }); navigiraj(baza + "/events", { zamenjaj: true }); }
    catch (e) { setNapaka(sporocilo(e)); setShranjujem(false); }
  }

  const koncan = obstojeci && seJeKoncal(obstojeci);
  return html`<div class="zaslon">
    <${GlavaNazaj} naslov=${naslov} rezerva=${baza + "/events"} />
    <div class="obrazec-dogodka">
      <fieldset><legend>${t("Event")}</legend>
        <label class="polje-oznaceno">${t("Title")}<input value=${p.title} maxlength=${NASLOV_NAJVEC} onInput=${e => nastavi("title", e.target.value)} /></label>
        <label class="polje-oznaceno">${t("Description")}<textarea rows="4" maxlength="4000" value=${p.description} onInput=${e => nastavi("description", e.target.value)}></textarea></label>
      </fieldset>
      <fieldset><legend>${t("When")}</legend>
        <label class="polje-oznaceno">${t("Starts")}<input type="datetime-local" value=${p.start} onInput=${e => nastavi("start", e.target.value)} /></label>
        <label class="stikalo-vrstica"><span class="kv-besedilo"><strong>${t("Has end time")}</strong></span>
          <input type="checkbox" role="switch" class="stikalo" checked=${p.imaKonec} onChange=${e => nastavi("imaKonec", e.target.checked)} /></label>
        ${p.imaKonec ? html`<label class="polje-oznaceno">${t("Ends")}<input type="datetime-local" value=${p.end} min=${p.start} onInput=${e => nastavi("end", e.target.value)} /></label>` : null}
      </fieldset>
      ${k.napaka ? html`<div class="napaka-blok" role="alert"><p>${t("Could not load your club details, so the venue cannot be checked.")}</p>
        <button type="button" class="povezava-gumb" onClick=${k.nalozi}>${t("Try again")}</button></div>` : null}
      ${organizator ? html`<${PrizoriscaDogodka} p=${p} nastavi=${nastavi} lastniId=${id} />` : null}
      <fieldset><legend>${t("Who")}</legend>
        <label class="polje-oznaceno">${t("Minimum age")}<input type="number" inputmode="numeric" min="0" max="99" value=${p.minAge} onInput=${e => nastavi("minAge", e.target.value)} /></label>
        ${vsiZanri && vsiZanri.length ? html`<div class="mreza-cipov" role="group" aria-label=${t("Music genres")}>${vsiZanri.map(g => html`<button type="button" class=${"cip" + (p.genres.has(g) ? " izbran" : "")} aria-pressed=${p.genres.has(g)}
          onClick=${() => setP(x => { const n = new Set(x.genres); n.has(g) ? n.delete(g) : n.add(g); return { ...x, genres: n }; })}>${zanrIme(g)}</button>`)}</div>`
          : zanriNapaka ? html`<button type="button" class="povezava-gumb" onClick=${naloziZanre}>${t("Could not load genres.")} ${t("Try again")}</button>`
          : html`<span class="opomba">${t("Loading genres...")}</span>`}
      </fieldset>
      <fieldset><legend>${t("Tickets")}</legend>
        <label class="polje-oznaceno">${t("Price (EUR)")}<input inputmode="decimal" placeholder="0.00" value=${p.price} onInput=${e => nastavi("price", e.target.value)} /></label>
        <span class="opomba">${t("Leave empty if tickets are not sold on Outly. 0 = free entry.")}</span>
        <label class="polje-oznaceno">${t("Capacity")}<input inputmode="numeric" placeholder=${t("unlimited")} value=${p.capacity} onInput=${e => nastavi("capacity", e.target.value)} /></label>
        <span class="opomba">${t("Number of tickets available. Shows “N left” and “Sold out” to guests.")}</span>
        <label class="polje-oznaceno">${t("External ticket link (optional)")}<input type="url" inputmode="url" placeholder="https://" value=${p.ticketUrl} onInput=${e => nastavi("ticketUrl", e.target.value)} /></label>
      </fieldset>
      <fieldset><legend>${t("Banners")}</legend>
        <div class="banner-polje">
          <div class="banner-glava"><strong id="banner-velik-ime">${t("Main banner")}</strong>
            <span class="opomba">${t("Recommended 1080 × 1350 px (4:5)")}</span></div>
          <div class="vrsta-plakat">
            <span class="banner-slika velik">${p.poster ? html`<${Plakat} src=${p.poster} sirina=${240} alt=${t("Main banner")} />` : html`<${Ikona} ime="image" velikost=${22} />`}</span>
            <div class="banner-akcije">
            <button type="button" class="gumb-siv majhen" disabled=${nalagaPlakat} aria-describedby="banner-velik-ime" onClick=${() => vnosPlakat.current && vnosPlakat.current.click()}>
              ${p.poster ? t("Change main banner") : t("Choose main banner")}</button>
            </div>
            <input ref=${vnosPlakat} type="file" accept="image/*" class="skrito" onChange=${izberiPlakat("velik")} tabindex="-1" aria-hidden="true" />
          </div>
        </div>
        <div class="banner-polje">
          <div class="banner-glava"><strong id="banner-kartica-ime">${t("Card banner (optional)")}</strong>
            <span class="opomba">${t("Recommended 1080 × 1440 px (3:4)")}</span></div>
          <div class="vrsta-plakat">
            <span class="banner-slika majhen">${p.posterCard || p.poster ? html`<${Plakat} src=${p.posterCard || p.poster} sirina=${240} alt=${t("Card banner (optional)")} />` : html`<${Ikona} ime="image" velikost=${22} />`}</span>
            <div class="banner-akcije">
            <button type="button" class="gumb-siv majhen" disabled=${nalagaPlakat} aria-describedby="banner-kartica-ime" onClick=${() => vnosKartica.current && vnosKartica.current.click()}>
              ${p.posterCard ? t("Change card banner") : t("Choose card banner")}</button>
            ${p.posterCard ? html`<button type="button" class="povezava-gumb rdeca" disabled=${nalagaPlakat} onClick=${() => nastavi("posterCard", "")}>${t("Remove card banner")}</button>` : null}
            </div>
            <input ref=${vnosKartica} type="file" accept="image/*" class="skrito" onChange=${izberiPlakat("majhen")} tabindex="-1" aria-hidden="true" />
          </div>
          ${!p.posterCard && p.poster ? html`<span class="opomba">${t("Without a card banner, the centre of the main banner is shown on cards.")}</span>` : null}
        </div>
      </fieldset>
      ${koncan ? html`<fieldset><legend>${t("Event video")}</legend>
        ${obstojeci.recap_allowed ? html`
          <div class="vrsta-plakat">
            ${posnetek ? html`<${Ikona} ime="circle-check" velikost=${20} razred="modra" />` : null}
            <button type="button" class="gumb-siv majhen" disabled=${nalagaVideo} onClick=${() => vnosVideo.current && vnosVideo.current.click()}>
              ${nalagaVideo ? t("Uploading...") : posnetek ? t("Replace video") : t("Upload video")}</button>
            <input ref=${vnosVideo} type="file" accept="video/*" class="skrito" onChange=${izberiVideo} tabindex="-1" aria-hidden="true" />
          </div>
          <span class="opomba">${t("Guests see this video instead of the poster on your club page, so they can see how it was. Up to 100 MB.")}</span>
          ${posnetek ? html`<button type="button" class="povezava-gumb rdeca" onClick=${() => shraniPosnetek("")}>${t("Remove video")}</button>` : null}`
        : html`<span class="opomba">${t("Only your three most popular past events can have a video. This keeps your club page fast to open.")}</span>`}
      </fieldset>` : null}
      <fieldset><legend>${t("Visibility")}</legend>
        <label class="stikalo-vrstica"><span class="kv-besedilo"><strong>${t("Published (visible to everyone)")}</strong></span>
          <input type="checkbox" role="switch" class="stikalo" checked=${p.objavljen} onChange=${e => nastavi("objavljen", e.target.checked)} /></label>
        ${obstojeci && obstojeci.status === "cancelled" ? html`<p class="napaka-besedilo">${t("This event is cancelled.")}</p>` : null}
      </fieldset>
      ${!k.klub ? null   /* brez utripa: razlicico izberemo sele, ko vemo, ali je klub organizator */
        : organizator ? (urejam && obstojeci ? html`<${RazporedDogodka} klub=${id} dogodek=${idDogodka} neshranjeno=${vsebinaObrazca(p) !== izhodisce.current} />`
          : !urejam ? html`<fieldset><legend>${t("VIP tables")}</legend><span class="opomba">${t("Save the event first, then set up its VIP tables.")}</span></fieldset>` : null)
        : urejam && obstojeci ? html`<${VipDogodka} klub=${id} dogodek=${idDogodka} />` : null}
      ${napaka ? html`<p class="napaka-besedilo" role="alert">${napaka}</p>` : null}
      <button type="button" class="gumb-glavni" onClick=${shrani} disabled=${shranjujem || nalagaPlakat || k.nalaga || !!k.napaka || !p.title.trim()}>${shranjujem ? t("Saving...") : t("Save")}</button>
      ${urejam ? html`<button type="button" class="gumb-rdec" disabled=${shranjujem} onClick=${() => setBrisem(true)}>${t("Cancel or delete event")}</button>` : null}
    </div>
    <${List} odprt=${!!izrez} zapri=${() => { if (!nalagaPlakat && !izrezDelam) setIzrez(null); }} brezZapiranja=${nalagaPlakat || izrezDelam}
      naslov=${izrez && izrez.vrsta === "majhen" ? t("Crop card banner") : t("Crop main banner")}>
      ${izrez ? html`<${UrejevalnikIzreza} datoteka=${izrez.datoteka} vrsta=${izrez.vrsta} obUporabi=${nalozi} obPreklic=${() => setIzrez(null)} obDelam=${setIzrezDelam} />` : null}
    <//>
    <${List} odprt=${brisem} zapri=${() => setBrisem(false)} naslov=${t("Remove this event?")}>
      <p class="besedilo-opis">${t("If tickets were already sold, the event will be cancelled instead of deleted so buyers keep proof of purchase.")}</p>
      <button type="button" class="gumb-rdec" onClick=${izbrisi}>${t("Delete event")}</button>
      <button type="button" class="gumb-siv" onClick=${() => setBrisem(false)}>${t("Keep event")}</button>
    <//>
  </div>`;
}

/* ---------- Prizorisce dogodka organizatorja ---------- */
/* Klub z Outlyja (iskanje po imenu iz javnega seznama klubov, brez organizatorjev in brez sebe) ali rocni vnos
   (ime, naslov, mesto + klik na zemljevid za koordinate, kot pri klubu). Streznik sicer vrne 400 ("Organizer events need a venue"). */
function PrizoriscaDogodka({ p, nastavi, lastniId }) {
  const [klubi, setKlubi] = useState(null);   // null = nalaga; [] = ni uspelo / prazno
  const [napaka, setNapaka] = useState(false);
  const [iskanje, setIskanje] = useState("");
  const nalozi = () => { setNapaka(false); setKlubi(null); P.klubi().then(setKlubi).catch(() => { setKlubi([]); setNapaka(true); }); };
  useEffect(nalozi, []);
  const q = iskanje.trim().toLowerCase();
  const zadetki = (klubi || []).filter(c => !c.is_organizer && c.id !== lastniId && (!q || c.name.toLowerCase().includes(q))).slice(0, 6);
  return html`<fieldset class="prizorisce"><legend>${t("Venue")}</legend>
    <div class="vrsta-izbir" role="group" aria-label=${t("Venue")}>
      <button type="button" class=${"cip" + (p.nacin === "klub" ? " izbran" : "")} aria-pressed=${p.nacin === "klub"} onClick=${() => nastavi("nacin", "klub")}>${t("Club on Outly")}</button>
      <button type="button" class=${"cip" + (p.nacin === "rocno" ? " izbran" : "")} aria-pressed=${p.nacin === "rocno"} onClick=${() => nastavi("nacin", "rocno")}>${t("Enter manually")}</button>
    </div>
    ${p.nacin === "klub" ? html`
      ${p.gostitelj ? html`<div class="izbran-klub"><span class="kv-besedilo"><strong>${p.gostitelj.name}</strong>${p.gostitelj.city ? html`<span>${p.gostitelj.city}</span>` : null}</span>
        <button type="button" class="povezava-gumb" onClick=${() => nastavi("gostitelj", null)}>${t("Change")}</button></div>`
      : html`
        <label class="polje-oznaceno">${t("Search clubs")}<input type="search" value=${iskanje} maxlength="60" placeholder=${t("Club name")} onInput=${e => setIskanje(e.target.value)} /></label>
        ${klubi === null ? html`<span class="opomba">${t("Loading clubs...")}</span>`
          : napaka ? html`<button type="button" class="povezava-gumb" onClick=${nalozi}>${t("Could not load clubs.")} ${t("Try again")}</button>`
          : !zadetki.length ? html`<span class="opomba">${t("No clubs found.")}</span>`
          : html`<div class="seznam">${zadetki.map(c => html`<button type="button" class="kartica-vrstica" key=${c.id} onClick=${() => { nastavi("gostitelj", { id: c.id, name: c.name, city: c.city }); setIskanje(""); }}>
              <span class="kv-besedilo"><strong>${c.name}</strong>${c.city ? html`<span>${c.city}</span>` : null}</span>
              <${Ikona} ime="chevron-right" velikost=${16} razred="utisano" /></button>`)}</div>`}`}
      <span class="opomba">${t("Guests see the event as “at {club}” with a link to the club page.", { club: p.gostitelj ? p.gostitelj.name : t("the club") })}</span>`
    : html`
      <label class="polje-oznaceno">${t("Venue name")}<input value=${p.vName} maxlength="120" onInput=${e => nastavi("vName", e.target.value)} /></label>
      <label class="polje-oznaceno">${t("Venue address")}<input value=${p.vAddress} maxlength="160" placeholder=${t("Street and number")} autocomplete="off" onInput=${e => nastavi("vAddress", e.target.value)} /></label>
      <label class="polje-oznaceno">${t("Venue city")}<input value=${p.vCity} maxlength="60" placeholder=${t("e.g. Ljubljana")} autocomplete="off" onInput=${e => nastavi("vCity", e.target.value)} /></label>
      <div class="skupina-polj"><span class="oznaka-polja">${t("Location on the map")}</span>
        <${IzbiraLokacije} lat=${p.vTocka && p.vTocka.lat} lng=${p.vTocka && p.vTocka.lng} ob=${tocka => nastavi("vTocka", tocka)} visina=${220} />
        <span class="opomba">${p.vTocka ? t("Location set. Drag the pin or tap elsewhere to move it.") : t("Tap the map where the event takes place. Optional.")}</span>
      </div>`}
  </fieldset>`;
}

/* ---------- Vstopnice dogodka + rocni "Check in" (iOS EventTicketsView) ---------- */
export function VstopniceDogodkaKluba({ klub, dogodek }) {
  const id = idKluba(klub);
  const idDogodka = idKluba(dogodek);
  const [s, setS] = useState({ nalaga: true, napaka: null, vstopnice: [], naslov: "", dogodek: null });
  const [delujoc, setDelujoc] = useState(null);
  const [zadnji, setZadnji] = useState(null);   // zadnji odgovor skenerja (pasica nad seznamom)
  const [vstopi, setVstopi] = useState(0);   // stevec rocnih vstopov: osvezi "prisli X/N" pri VIP rezervacijah
  // Zavihka »Analysis« | »Door check-in« (D3v2, #444) samo za lastnika in managerja (analitika je njuna); vratar in bar vidita samo vrata.
  const me = useSeja(x => x.me);
  const vloga = me && Array.isArray(me.clubs) ? (me.clubs.find(c => Number(c.club_id) === id) || {}).role : null;
  // S5 (pregled #129): dokler /me ni znan, panela vrat NE izrisemo (vrtavka), da se seznam vrat nikoli ne premakne pod prstom (Check in). Ce /me ni
  // do ~3 s, pokazemo samo vrata brez zavihkov in zavihkov pozneje NE vrinemo (analiza ostane v zavihku samo, ce je bila vloga znana ob prvem izrisu).
  const meRef = useRef(null);
  meRef.current = me;
  const [mePozno, setMePozno] = useState(false);
  useEffect(() => { const id = setTimeout(() => { if (!meRef.current) setMePozno(true); }, 3000); return () => clearTimeout(id); }, []);
  const cakaMe = !me && !mePozno;
  const vidiAnalizo = !mePozno && (vloga === "owner" || vloga === "manager");
  const [zavihek, setZavihek] = useState(() => { try { return new URLSearchParams(location.search).get("tab") === "door" ? "door" : "analysis"; } catch { return "analysis"; } });
  const izberiZavihek = z => { setZavihek(z); try { const u = new URL(location.href); if (z === "door") u.searchParams.set("tab", "door"); else u.searchParams.delete("tab"); history.replaceState(history.state, "", u); } catch { /* brez */ } };
  const naVratih = !vidiAnalizo || zavihek === "door";
  const nalozi = () => {
    setS(x => ({ ...x, nalaga: !x.vstopnice.length, napaka: null }));
    return Promise.all([
      poslovno(id, `/business/events/${idDogodka}/tickets`),
      poslovno(id, "/business/events").catch(() => null)   // null = branje ni uspelo (N2: vstop brez znanega dogodka se ne dovoli)
    ]).then(([v, dogodki]) => {
      const e = (Array.isArray(dogodki) ? dogodki : []).find(x => x.id === idDogodka);
      // Obdrzimo samo, kar rabimo: podpisan QR za rocni vstop (kot iOS), brez celotne serijske in e-naslovov.
      const vstopnice = (Array.isArray(v) ? v : []).map(x => ({ id: x.id, status: x.status, qr: typeof x.qr === "string" ? x.qr : "",
        public_ref: x.public_ref || "", kratka: String(x.serial || "").slice(0, 8).toUpperCase(),
        is_vip: x.is_vip === true, table_label: x.table_label || "", package_name: x.package_name || "",
        payment_disputed: x.payment_disputed === true,   // polje na tej poti doda backend PR #233; do takrat false (rocni vstop zavrne streznik z 409)
        is_guest_list: x.is_guest_list === true, guest_list_host_username: x.guest_list_host_username || "" }));
      setS(x => ({ nalaga: false, napaka: null, vstopnice, naslov: e ? e.title : x.naslov,
        // Ob padlem branju obdrzimo prej znan dogodek (sicer bi po vsakem vstopu zgubili okno).
        dogodek: e ? { start_at: e.start_at, end_at: e.end_at, status: e.status } : (Array.isArray(dogodki) ? null : x.dogodek) }));
    }).catch(e => setS(x => ({ ...x, nalaga: false, napaka: e })));
  };
  useEffect(() => { if (id && idDogodka) nalozi(); }, [id, idDogodka]);

  async function vstop(v) {
    // Isto casovno okno kot skener (okno.js): rocni vstop samo za aktiven dogodek (12 h pred zacetkom do 6 h po koncu).
    // Ce dogodka ne poznamo (branje /business/events je padlo), vstopa NE dovolimo (fail-closed, N2): ponovno poskusimo prebrati.
    let dog = s.dogodek;
    if (!dog) {
      setDelujoc(v.id); setZadnji(null);
      try {
        const e = (await poslovno(id, "/business/events") || []).find(x => x.id === idDogodka);
        if (e) { dog = { start_at: e.start_at, end_at: e.end_at, status: e.status }; setS(x => ({ ...x, naslov: e.title || x.naslov, dogodek: dog })); }
      } catch { /* sporocilo spodaj */ }
      setDelujoc(null);
      if (!dog) { setZadnji({ napaka: t("Could not check the event time. Check your connection and try again.") }); return; }
    }
    if (!jeAktiven(dog)) { setZadnji({ result: "not_today", message: "This ticket is not for today's event." }); return; }
    setDelujoc(v.id); setZadnji(null);
    try {
      const r = await skenirajVstopnico(id, v.qr);
      setZadnji(r);
      // Takoj oznacimo lokalno (ce osvezitev seznama pade, gumb ne ostane).
      if (r.result === "ok" || r.result === "already_used") setS(x => ({ ...x, vstopnice: x.vstopnice.map(y => (y.id === v.id ? { ...y, status: "used" } : y)) }));
      await nalozi();
      setVstopi(n => n + 1);
    }
    catch (e) { setZadnji({ napaka: sporocilo(e) }); }
    finally { setDelujoc(null); }
  }

  const rezerva = `/app/business/${id}/dashboard`;
  if (!id || !idDogodka) return html`<div class="zaslon"><${GlavaNazaj} rezerva=${rezerva} /><${PoslovnaNapaka} napaka=${{ status: 404 }} /></div>`;
  const noter = s.vstopnice.filter(v => v.status === "used").length;
  const ok = zadnji && zadnji.result === "ok";
  return html`<div class="zaslon">
    <${GlavaNazaj} rezerva=${rezerva} />
    <h1 class="velik-naslov">${s.naslov || t("Tickets")}</h1>
    ${cakaMe ? html`<${Nalaganje} />` : null}
    ${!cakaMe && vidiAnalizo ? html`<div class="vrsta-cipov zavihki-dogodka" role="tablist" aria-label=${t("Event view")}>
      ${[["analysis", t("Analysis")], ["door", t("Door check-in")]].map(([k, n]) => html`<button type="button" role="tab" id=${"zavihek-" + k} aria-selected=${zavihek === k} aria-controls=${"plosca-" + k}
        class=${"cip-filtra" + (zavihek === k ? " izbran" : "")} onClick=${() => izberiZavihek(k)}>${n}</button>`)}</div>` : null}
    ${!cakaMe && vidiAnalizo ? html`<div role="tabpanel" id="plosca-analysis" aria-labelledby="zavihek-analysis" hidden=${zavihek !== "analysis"}>
      <${AnalizaDogodka} klub=${id} dogodek=${idDogodka} /></div>` : null}
    <div role=${vidiAnalizo ? "tabpanel" : null} id="plosca-door" aria-labelledby=${vidiAnalizo ? "zavihek-door" : null} hidden=${cakaMe || !naVratih} class="zavihek-vrat">
    ${s.nalaga ? html`<${Nalaganje} />` : null}
    <${PoslovnaNapaka} napaka=${s.napaka} znova=${nalozi} rezerva=${rezerva} />
    ${!s.nalaga && !s.napaka ? html`
      <div class="tri-stevilke">
        <div><strong>${s.vstopnice.length}</strong><span>${t("sold")}</span></div>
        <div><strong>${noter}</strong><span>${t("checked in")}</span></div>
        <div><strong>${s.vstopnice.length - noter}</strong><span>${t("expected")}</span></div>
      </div>
      <a class="gumb-siv" href=${`/app/business/${id}/scan?dogodek=${idDogodka}`}><${Ikona} ime="scan-line" velikost=${18} />${t("Scan tickets")}</a>
      <div aria-live="polite">${zadnji ? html`<div class=${"skener-pasica " + (ok ? "ok" : "ne")}>
        <${Ikona} ime=${ok ? "circle-check" : "circle-x"} velikost=${20} razred=${ok ? "zelena-besedilo" : "rdeca-besedilo"} />
        <span class="kv-besedilo"><strong>${zadnji.napaka ? t("Could not check the ticket") : naslovRezultata(zadnji.result)}</strong>
          <span>${zadnji.napaka || opisRezultata(zadnji)}</span></span>
        ${zadnji.ticket && zadnji.ticket.is_vip === true ? html`<div class="skener-vip"><${VipVrstica} v=${zadnji.ticket} velika=${true} /></div>` : null}
        ${zadnji.ticket && zadnji.ticket.is_guest_list === true ? html`<div class="skener-vip"><${OznakaGuestList} v=${zadnji.ticket} skener=${true} /></div>` : null}</div>` : null}</div>
      <${RezervacijeVip} klub=${id} dogodek=${idDogodka} osvezi=${vstopi} />
      <h2 class="podnaslov">${t("Door check-in")}</h2>
      ${!s.vstopnice.length ? html`<p class="opomba srednje">${t("No tickets sold for this event yet.")}</p>` : html`<div class="seznam">
        ${s.vstopnice.map(v => {
          const noterJe = v.status === "used";
          return html`<div class="vrstica-vstopnice" key=${v.id}>
            <span class="kv-besedilo"><strong class="mono">${v.kratka}</strong><span>${v.public_ref || ""}</span>
              ${v.is_vip ? html`<${VipVrstica} v=${v} />` : null}
              ${v.is_guest_list ? html`<${OznakaGuestList} v=${v} skener=${true} />` : null}</span>
            ${noterJe || !v.qr || vSporu(v) || v.status !== "valid"
              ? html`<span class=${"oznaka-vstopa" + (noterJe ? " noter" : vSporu(v) ? " spor" : "")} data-testid=${vSporu(v) && !noterJe ? "spor" : null}>${noterJe ? t("IN") : vSporu(v) ? t("Payment disputed") : v.status === "refunded" || v.status === "void" ? t("Cancelled") : t("Not yet")}</span>`
              : html`<button type="button" class="gumb-vstopa" disabled=${delujoc !== null} onClick=${() => vstop(v)}
                  aria-label=${t("Check in") + " " + v.kratka}>
                  ${delujoc === v.id ? html`<span class="vrtavka majhna" aria-hidden="true"></span>` : t("Check in")}</button>`}
          </div>`;
        })}
      </div>`}
      <p class="opomba">${t("The QR on each ticket is signed by the server; scanning it twice is refused. Use Scan tickets in your profile for the camera scanner.")}</p>` : null}
    </div>
  </div>`;
}
