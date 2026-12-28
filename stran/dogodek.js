/* Naslednji dogodek Outly na domaci strani. Prebere javni seznam dogodkov (isti backend kot aplikacija, naslov je v <link id="vir-dogodkov">)
   in ga vpise na prvi zaslon in na vstopnico. Kupi se v aplikaciji (/app/event/ID), tu ni prijave ne placila.
   Stanje strani je v <html data-stanje>: "neznano" (se ni podatkov, izpad ali brez JS), "brez" (nic ni objavljeno), "dogodek".
   Besedilo iz podatkov gre na stran SAMO prek textContent, povezava samo iz stevilke dogodka. */
(() => {
  const KLUB = 6, MEJA_CRK = 44, STARO = 5 * 60e3;   // klub 6 = uradni profil Outly
  const k = document.documentElement, sl = k.lang !== "en", B = JSON.parse(document.getElementById("besede").textContent), vir = document.getElementById("vir-dogodkov").href;
  const vsi = ime => [...document.querySelectorAll(`[data-d="${ime}"]`)];
  const vpisi = (ime, besedilo) => vsi(ime).forEach(e => { e.textContent = besedilo; e.hidden = !besedilo; });
  const z = (predloga, vrednosti) => predloga.replace(/\{(\w+)\}/g, (_, x) => vrednosti[x]);

  /* ---------- cas in cena (vedno po ljubljanski uri, ne po uri naprave) ---------- */
  const DELI = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Ljubljana", weekday: "short", day: "numeric", month: "numeric", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const cas = s => {
    const d = new Date(s); if (!s || isNaN(d)) return null;
    const p = Object.fromEntries(DELI.formatToParts(d).map(x => [x.type, x.value]));
    return { d, dan: +p.day, mesec: p.month - 1, leto: +p.year, vTednu: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(p.weekday), h: +p.hour % 24, min: p.minute };
  };
  const ura = t => (sl ? `${t.h}.${t.min}` : `${t.h % 12 || 12}${t.min === "00" ? "" : ":" + t.min}\u00a0${t.h < 12 ? "am" : "pm"}`);
  const kdaj = t => {
    const leto = t.leto === cas(Date.now()).leto ? "" : " " + t.leto;
    return sl ? `${B.dnevi[t.vTednu]}, ${t.dan}.\u00a0${B.meseci[t.mesec]}${leto}, ob\u00a0${ura(t)}` : `${B.dnevi[t.vTednu]}, ${t.dan}\u00a0${B.meseci[t.mesec]}${leto}, ${ura(t)}`;
  };
  const kdajKratko = t => (sl ? `${t.dan}.\u00a0${B.meseci_rod[t.mesec]} ob\u00a0${ura(t)}` : `${t.dan}\u00a0${B.meseci[t.mesec]}, ${ura(t)}`);
  const cena = (centi, valuta) => new Intl.NumberFormat(sl ? "sl-SI" : "en-IE", { style: "currency", currency: /^[A-Z]{3}$/.test(valuta) ? valuta : "EUR", minimumFractionDigits: centi % 100 ? 2 : 0, maximumFractionDigits: 2 }).format(centi / 100);

  /* ---------- velike crke: vrstice, raztegnjene cez vso sirino ---------- */
  const risar = document.createElement("canvas").getContext("2d"), NS = "http://www.w3.org/2000/svg";
  const mere = s => { risar.font = "400px Quickie"; const m = risar.measureText(s); return { l: m.actualBoundingBoxLeft, r: m.actualBoundingBoxRight, a: Math.max(280, m.actualBoundingBoxAscent), d: Math.max(0, m.actualBoundingBoxDescent) }; };
  const vrsta = (s, i, vse) => {
    const m = mere(s), g = document.createElementNS(NS, "svg"), t = document.createElementNS(NS, "text");
    if (i === vse.length - 1) m.d = 0;   // rep crke Q v zadnji vrstici visi pod vrstico kot na plakatu, v drugih dobi prostor
    g.setAttribute("class", "raz"); g.setAttribute("viewBox", `${-m.l} ${-m.a} ${m.l + m.r} ${m.a + m.d}`); g.setAttribute("preserveAspectRatio", "none"); g.setAttribute("aria-hidden", "true");
    g.style.flexGrow = (m.a + m.d) / 280;   // stresice (Č, Š, Ž) dobijo svoj prostor, crke ostanejo enako visoke
    t.setAttribute("font-family", "Quickie"); t.setAttribute("font-size", "400"); t.setAttribute("font-weight", "400"); t.textContent = s; g.append(t); return g;
  };
  // razdeli besede v najvec 4 vrstice tako, da so crke cim blizje obliki na plakatu (nekoliko visje kot sirse)
  const vrstice = (besede, w, h) => {
    let naj = null; const sirina = new Map(), s = v => { if (!sirina.has(v)) { const m = mere(v); sirina.set(v, (m.l + m.r) / 280); } return sirina.get(v); };
    const isci = (od, zbrane) => {
      if (od === besede.length) { const A = w / ((h - 9 * (zbrane.length - 1)) / zbrane.length), c = Math.max(...zbrane.map(v => Math.abs(Math.log(A / s(v) / .6)))) + zbrane.length * .01; if (!naj || c < naj.c) naj = { c, v: zbrane }; return; }
      if (zbrane.length < 4) for (let i = od + 1; i <= besede.length; i++) isci(i, [...zbrane, besede.slice(od, i).join(" ")]);
    };
    isci(0, []); return naj.v;
  };
  const napis = vsi("napis")[0], trak = vsi("trak")[0]; let glavni = "", crkeSo = false, narisano = null;
  const cisto = s => s.replace(/\p{Extended_Pictographic}|\p{Emoji_Modifier}|[\u200d\ufe0f]/gu, "").replace(/\s+/g, " ").trim().toLocaleUpperCase(sl ? "sl" : "en");
  const ZNAKI = /^[ A-Z0-9ÁÂÄÅÆÇČĆĐÉÈÊËÍÎÓÔÖØŠÚÛÜÝŽß!"#%&'()*+,\-./:;=?@–—’‘“”„…€]+$/;
  const narisi = () => {
    if (k.dataset.stanje !== "dogodek" || !napis.clientWidth) return;
    const s = cisto(glavni), raztegni = crkeSo && s.length <= MEJA_CRK && ZNAKI.test(s), v = raztegni ? vrstice(s.split(" "), napis.clientWidth, napis.clientHeight || 250) : [s || glavni];
    const kljuc = raztegni + v.join("|"); if (kljuc !== narisano) { narisano = kljuc; napis.classList.toggle("vst__napis--besedilo", !raztegni); napis.replaceChildren(...(raztegni ? v.map(vrsta) : v)); }
    // predolg naslov ali znaki, ki jih Quickie nima: navadno besedilo, najdaljsa beseda gre v eno vrstico
    napis.style.fontSize = raztegni ? "" : Math.min(.115, .97 / Math.max(...v[0].split(" ").map(b => { const m = mere(b); return (m.l + m.r) / 400; }))) * napis.clientWidth + "px";
    trak.style.fontSize = ""; const prostor = napis.clientWidth * .94 / (trak.offsetWidth || 1); if (prostor < 1) trak.style.fontSize = parseFloat(getComputedStyle(trak).fontSize) * prostor + "px";
  };
  document.fonts.load("400px Quickie", "AČŠŽ").then(f => { crkeSo = f.length > 0 && !!risar; narisi(); datum(); }, () => { });
  let dan = null; const datum = () => { if (dan && crkeSo) vsi("datum").forEach(e => e.replaceChildren(...[String(dan.dan), B.meseci[dan.mesec].slice(0, 3).toUpperCase()].map(vrsta))); };

  /* ---------- stanja ---------- */
  const opisProdaje = (e, zacetek) => {
    const odprtje = cas(e.sales_open_at), poteka = e.lifecycle === "live" || zacetek.d <= Date.now() ? B.poteka : "";
    if (e.availability === "sold_out") return { stanje: B.razprodano };
    if (e.ticket_price_cents == null) return { stanje: poteka };   // vstopnic ne prodajamo tu (na vratih ali drugje), pove stran dogodka
    if (e.sales_paused !== true && odprtje && odprtje.d > Date.now()) return { stanje: z(B.kmalu, { kdaj: kdajKratko(odprtje) }) };
    if (e.sales_paused === true || e.on_sale === false || e.payment_mode === "unavailable") return { stanje: B.zaprto };
    return { nakup: true, stanje: [poteka, e.availability === "few_left" ? B.malo : ""].filter(Boolean).join(" "), gumb: e.ticket_price_cents === 0 ? B.brezplacno : z(B.kupi, { cena: cena(e.ticket_price_cents, e.currency) }) };
  };
  const pokazi = seznam => {
    const dogodki = seznam.filter(e => e && Number.isInteger(e.id) && e.club_id === KLUB && e.is_demo !== true && e.lifecycle !== "ended" && cas(e.start_at) && String(e.title || "").trim()).sort((a, b) => new Date(a.start_at) - new Date(b.start_at)), e = dogodki[0];
    if (!e) { document.querySelectorAll("[data-brez]").forEach(x => { x.textContent = x.dataset.brez; }); return stanje("brez"); }
    const zacetek = cas(e.start_at), p = opisProdaje(e, zacetek), naslov = String(e.title).trim(), m = naslov.match(/^(.+?)(?:\s+[–—|-]\s+|:\s+)(.+)$/), pod = m ? m[2] : "", kratek = pod.length <= 30;
    glavni = m ? m[1] : naslov; dan = zacetek; narisano = null;
    vpisi("ime", naslov); vpisi("kdaj", kdaj(zacetek)); vpisi("stanje", p.stanje); vpisi("gumb", p.gumb || B.poglej); vpisi("opomba", p.nakup ? B.opomba : "");
    vpisi("trak", kratek ? pod : ""); vpisi("podnaslov", kratek ? "" : pod);
    vpisi("kje", [e.venue_club_name || e.venue_name, e.venue_address, e.venue_city].map(x => String(x || "").trim()).filter((x, i, a) => x && x !== "-" && a.indexOf(x) === i).join(", "));
    vpisi("starost", e.min_age > 0 ? e.min_age + "+" : ""); vpisi("vec", dogodki.length > 1 ? z(B.vec, { n: dogodki.length }) : "");
    vsi("gumb").forEach(a => { a.href = "/app/event/" + e.id; });
    stanje("dogodek"); narisi(); datum();
  };
  const stanje = s => { k.dataset.stanje = s; k.classList.remove("caka"); document.dispatchEvent(new Event("outly-stanje")); };

  /* ---------- branje: do 3 poskusi; ko se clovek vrne na odprto stran, znova (cena in zaloga se spreminjata) ---------- */
  let prebrano = 0, bere = false;
  const beri = async (poskus = 0) => {
    if (bere) return; bere = true; const c = new AbortController(), t = setTimeout(() => c.abort(), 9000);
    try {
      const r = await fetch(vir, { signal: c.signal }); if (!r.ok) throw Error(r.status);
      const d = await r.json(); if (!Array.isArray(d)) throw Error("oblika"); pokazi(d); prebrano = Date.now();
    } catch { if (poskus < 2) setTimeout(() => beri(poskus + 1), poskus ? 12000 : 3000); } finally { clearTimeout(t); bere = false; }
  };
  setTimeout(() => k.classList.remove("caka"), 2500);
  const osvezi = () => { if (document.visibilityState === "visible" && Date.now() - prebrano > STARO) beri(); };
  document.addEventListener("visibilitychange", osvezi); addEventListener("pageshow", e => { if (e.persisted) osvezi(); });
  new ResizeObserver(narisi).observe(napis); beri();
})();
