/* Analiza dogodka (issue Djurdje/outly-backend#444, D3): razdelek »Event analysis« na vrhu vstopnic dogodka (owner, manager).
   GET /business/events/:id/analytics (samo agregati; imena kupcev ni). Star backend (404), brez pravice (403) ali napaka: razdelka ni.
   Polje, ki ga odgovor nima, skrije svoj del. Grafi so SVG kot graf prodaje na Dashboardu (posel-plosca.js GrafProdaje).
   Uporabniska imena clanov ekipe (vstopi po clanu) so podatek: v DOM samo kot besedilo htm predloge. */
import { html, useEffect, useMemo, useState } from "../lib.js";
import { t, tn, locale } from "../i18n.js";
import { denar } from "../oblika.js";
import { poslovno } from "../posel.js";
import { useSeja } from "../seja.js";
import { osY, pot } from "./posel-plosca.js";

const stevilka = n => new Intl.NumberFormat(locale()).format(n || 0);
const jeSt = v => typeof v === "number" && Number.isFinite(v);
const odstotek = (a, b) => (jeSt(a) && jeSt(b) && b > 0 ? Math.round((a / b) * 100) : null);
const ura = ms => new Intl.DateTimeFormat(locale(), { hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(ms));
const S = 340, V = 200, LEVO = 44, SPODAJ = 22, ZGORAJ = 10, DESNO = 8;

function Kartica({ naslov, vrednost, opis, modra }) {
  return html`<div class="kartica-stevilke"><span class="ks-naslov">${naslov}</span>
    <strong class=${modra ? "modra" : ""}>${vrednost}</strong>${opis ? html`<span class="ks-opis">${opis}</span>` : null}</div>`;
}

function Vrstica({ naslov, vrednost }) {
  return html`<div class="an-vrstica"><span>${naslov}</span><strong>${vrednost}</strong></div>`;
}

/** Prodaja po dnevih (gladka krivulja kot GrafProdaje); vrednosti v evrih. */
function GrafDnevi({ dnevi }) {
  const g = useMemo(() => {
    if (!dnevi.length || !dnevi.some(d => d.gross > 0)) return null;
    const os = osY(Math.max(...dnevi.map(d => d.gross)));
    const vrh = Math.max(os[os.length - 1], 1);
    const sirina = S - LEVO - DESNO, visina = V - ZGORAJ - SPODAJ;
    const x = i => LEVO + (dnevi.length === 1 ? sirina / 2 : (i / (dnevi.length - 1)) * sirina);
    const y = v => ZGORAJ + visina - (v / vrh) * visina;
    const tocke = dnevi.map((d, i) => [x(i), y(d.gross)]);
    const crta = pot(tocke);
    const ploskev = `${crta} L${tocke[tocke.length - 1][0].toFixed(1)},${ZGORAJ + visina} L${tocke[0][0].toFixed(1)},${ZGORAJ + visina} Z`;
    const oznakeY = [];
    for (const v of os) if (!oznakeY.length || Math.abs(y(v) - y(oznakeY[oznakeY.length - 1])) >= 14) oznakeY.push(v);
    const korak = Math.max(1, Math.ceil(dnevi.length / 6));
    return { oznakeY, y, x, crta, ploskev, korak };
  }, [dnevi]);
  if (!g) return null;
  const vsota = dnevi.reduce((a, d) => a + d.gross, 0) * 100;
  return html`<section class="graf-prodaje" data-testid="an-dnevi">
    <div class="gp-glava"><h2>${t("Sales by day")}</h2><strong class="modra">${denar(Math.round(vsota))}</strong></div>
    <div class="gp-platno">
      <svg viewBox=${`0 0 ${S} ${V}`} role="img" aria-label=${t("Sales by day: {sum}", { sum: denar(Math.round(vsota)) })}>
        <defs><linearGradient id="an-preliv" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#4C76FF" stop-opacity=".55" /><stop offset=".45" stop-color="#4C76FF" stop-opacity=".18" /><stop offset="1" stop-color="#4C76FF" stop-opacity="0" />
        </linearGradient></defs>
        ${g.oznakeY.map(v => html`<text x=${LEVO - 6} y=${g.y(v) + 3} text-anchor="end" class="gp-os">${v === 0 ? "0 €" : `${Math.round(v)} €`}</text>`)}
        ${dnevi.map((d, i) => (i % g.korak === 0 ? html`<text x=${g.x(i)} y=${V - 6} text-anchor="middle" class="gp-os">${d.oznaka}</text>` : null))}
        <path d=${g.ploskev} fill="url(#an-preliv)" />
        <path d=${g.crta} fill="none" stroke="#4C76FF" stroke-opacity=".35" stroke-width="7" stroke-linecap="round" stroke-linejoin="round" />
        <path d=${g.crta} fill="none" stroke="#4C76FF" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" />
      </svg>
    </div>
  </section>`;
}

/** Vstopi po 15 min (stolpci); vrh je oznacen z besedilom (ne samo z barvo). */
function GrafVstopov({ reze, vrh }) {
  const g = useMemo(() => {
    if (!reze.length) return null;
    const najvec = Math.max(...reze.map(r => r.count), 1);
    const os = osY(najvec);
    const zgoraj = Math.max(os[os.length - 1], 1);
    const sirina = S - LEVO - DESNO, visina = V - ZGORAJ - SPODAJ;
    const korak = sirina / reze.length;
    const y = v => ZGORAJ + visina - (v / zgoraj) * visina;
    const oznakeY = [];
    for (const v of os) if (!oznakeY.length || Math.abs(y(v) - y(oznakeY[oznakeY.length - 1])) >= 14) oznakeY.push(v);
    return { korak, y, oznakeY, zdruzi: Math.max(1, Math.ceil(reze.length / 6)), visina };
  }, [reze]);
  if (!g) return null;
  const skupaj = reze.reduce((a, r) => a + r.count, 0);
  return html`<section class="graf-prodaje" data-testid="an-vstopi">
    <div class="gp-glava"><h2>${t("Entries by time")}</h2><strong class="modra">${stevilka(skupaj)}</strong></div>
    <div class="gp-platno">
      <svg viewBox=${`0 0 ${S} ${V}`} role="img" aria-label=${t("Entries every 15 minutes: {n} in total", { n: stevilka(skupaj) })}>
        ${g.oznakeY.map(v => html`<text x=${LEVO - 6} y=${g.y(v) + 3} text-anchor="end" class="gp-os">${stevilka(v)}</text>`)}
        ${reze.map((r, i) => html`<rect key=${r.od} x=${(LEVO + i * g.korak + g.korak * 0.12).toFixed(1)} y=${g.y(r.count).toFixed(1)} width=${(g.korak * 0.76).toFixed(1)}
          height=${Math.max(0, ZGORAJ + g.visina - g.y(r.count)).toFixed(1)} rx="1.5" fill="#4C76FF" fill-opacity=${vrh && r.od === vrh.od ? 1 : 0.45} />`)}
        ${reze.map((r, i) => (i % g.zdruzi === 0 ? html`<text x=${(LEVO + i * g.korak + g.korak / 2).toFixed(1)} y=${V - 6} text-anchor="middle" class="gp-os">${ura(r.od)}</text>` : null))}
      </svg>
    </div>
    ${vrh ? html`<p class="opomba an-vrh" data-testid="an-vrh">${t("Peak: {n} entries at {cas}", { n: stevilka(vrh.count), cas: ura(vrh.od) })}</p>` : null}
  </section>`;
}

/** Odgovor -> samo polja, ki jih znamo prikazati (manjkajoce ostane null). */
export function razclenjenaAnaliza(d) {
  if (!d || typeof d !== "object") return null;
  const obj = v => (v && typeof v === "object" && !Array.isArray(v) ? v : null);
  const n = v => (jeSt(v) ? v : null);
  const tv = obj(d.tickets), pr = obj(d.revenue);
  const dnevi = (Array.isArray(d.sales_by_day) ? d.sales_by_day : []).filter(x => x && typeof x.day === "string" && jeSt(x.gross_cents)).slice(-60).map(x => {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(x.day);
    return { gross: x.gross_cents / 100, oznaka: m ? `${Number(m[3])}. ${Number(m[2])}.` : x.day };
  });
  const es = obj(d.entries_by_slot);
  const minute = es && jeSt(es.slot_minutes) && es.slot_minutes > 0 ? es.slot_minutes : 15;
  const surove = es && Array.isArray(es.slots) ? es.slots.filter(x => x && jeSt(x.count) && Number.isFinite(Date.parse(x.from))).map(x => ({ od: Date.parse(x.from), count: x.count })) : [];
  surove.sort((a, b) => a.od - b.od);
  const reze = [];   // zvezno od prvega do zadnjega vstopa (manjkajoce reze = 0)
  if (surove.length) {
    const po = new Map(surove.map(r => [r.od, r.count]));
    const kor = minute * 60000;
    const meja = Math.min(300, Math.floor((surove[surove.length - 1].od - surove[0].od) / kor) + 1);
    for (let i = 0; i < meja; i++) { const od = surove[0].od + i * kor; reze.push({ od, count: po.get(od) || 0 }); }
  }
  const vrhSurov = obj(d.peak_entry);
  const vrh = vrhSurov && jeSt(vrhSurov.count) && Number.isFinite(Date.parse(vrhSurov.from)) ? { od: Date.parse(vrhSurov.from), count: vrhSurov.count } : null;
  const osebje = (Array.isArray(d.entries_by_staff) ? d.entries_by_staff : []).filter(x => x && typeof x.username === "string" && jeSt(x.count));
  return {
    sold: tv ? n(tv.sold) : null, capacity: tv ? n(tv.capacity) : null, checkedIn: tv ? n(tv.checked_in) : null, refunded: tv ? n(tv.refunded) : null,
    gross: pr ? n(pr.gross_cents) : null, ticketsGross: pr ? n(pr.tickets_gross_cents) : null, tablesGross: pr ? n(pr.tables_gross_cents) : null,
    refundedCents: pr ? n(pr.refunded_cents) : null, net: pr ? n(pr.net_cents) : null,
    dnevi, reze, vrh: reze.length ? vrh : null, osebje,
    vip: obj(d.vip), guestList: obj(d.guest_list), interest: obj(d.interest), promo: obj(d.promo)
  };
}

export function AnalizaDogodka({ klub, dogodek }) {
  const [d, setD] = useState(null);
  const me = useSeja(x => x.me);
  const vloga = me && Array.isArray(me.clubs) ? (me.clubs.find(c => Number(c.club_id) === klub) || {}).role : null;
  const smeVideti = vloga === "owner" || vloga === "manager";   // vratar in bar: brez klica (strezniku 403 bi samo zapolnil konzolo)
  useEffect(() => {
    let zivo = true;
    setD(null);
    if (!smeVideti) return undefined;
    // Tiho: 404 (star backend), 403 (vloga) ali napaka = razdelka ni.
    poslovno(klub, `/business/events/${dogodek}/analytics`).then(r => { if (zivo) setD(razclenjenaAnaliza(r)); }).catch(() => {});
    return () => { zivo = false; };
  }, [klub, dogodek, smeVideti]);
  if (!d || !smeVideti) return null;
  const zasedenost = odstotek(d.sold, d.capacity), prihod = odstotek(d.checkedIn, d.sold);
  const vip = d.vip, gl = d.guestList, zan = d.interest, promo = d.promo;
  const vipPrikaz = vip && ((jeSt(vip.tables_total) && vip.tables_total > 0) || vip.booked_in_app > 0 || vip.reserved > 0);
  const vrstice = [];
  if (vipPrikaz) {
    const deli = [jeSt(vip.booked_in_app) ? t("{n} booked in the app", { n: stevilka(vip.booked_in_app) }) : "", jeSt(vip.reserved) ? t("{n} reserved", { n: stevilka(vip.reserved) }) : "",
      jeSt(vip.tables_total) ? t("of {n} tables", { n: stevilka(vip.tables_total) }) : ""].filter(Boolean);
    vrstice.push(html`<${Vrstica} key="vip" naslov=${t("VIP tables")} vrednost=${deli.join(" · ")} />`);
    if (jeSt(vip.gross_cents) && vip.gross_cents > 0) vrstice.push(html`<${Vrstica} key="vipg" naslov=${t("VIP revenue")} vrednost=${denar(vip.gross_cents)} />`);
  }
  if (gl && jeSt(gl.tickets) && gl.tickets > 0) vrstice.push(html`<${Vrstica} key="gl" naslov=${t("Guest list")} vrednost=${t("{in} of {n} checked in", { in: stevilka(gl.checked_in), n: stevilka(gl.tickets) })} />`);
  if (zan && jeSt(zan.interested) && zan.interested > 0) {
    const p = odstotek(zan.interested_bought, zan.interested);
    vrstice.push(html`<${Vrstica} key="zan" naslov=${t("I'm in")} vrednost=${[t("{n} interested", { n: stevilka(zan.interested) }), jeSt(zan.interested_bought) ? t("{n} bought", { n: stevilka(zan.interested_bought) }) + (p !== null ? ` (${p} %)` : "") : ""].filter(Boolean).join(" · ")} />`);
  }
  if (d.refunded > 0 || d.refundedCents > 0) vrstice.push(html`<${Vrstica} key="vr" naslov=${t("Refunds")} vrednost=${[jeSt(d.refunded) && d.refunded > 0 ? tn("1 ticket", "{n} tickets", d.refunded) : "", jeSt(d.refundedCents) && d.refundedCents > 0 ? denar(d.refundedCents) : ""].filter(Boolean).join(" · ")} />`);
  if (promo && jeSt(promo.orders) && promo.orders > 0) vrstice.push(html`<${Vrstica} key="pr" naslov=${t("Promo codes")} vrednost=${[t("{n} orders", { n: stevilka(promo.orders) }), jeSt(promo.discount_cents) && promo.discount_cents > 0 ? t("{sum} off", { sum: denar(promo.discount_cents) }) : ""].filter(Boolean).join(" · ")} />`);
  const kartice = [];
  if (d.sold !== null) kartice.push(html`<${Kartica} key="s" naslov=${t("Sold")} vrednost=${d.capacity > 0 ? `${stevilka(d.sold)}/${stevilka(d.capacity)}` : stevilka(d.sold)} opis=${zasedenost !== null ? t("{p} % full", { p: zasedenost }) : ""} />`);
  if (d.checkedIn !== null) kartice.push(html`<${Kartica} key="c" naslov=${t("Checked in")} vrednost=${stevilka(d.checkedIn)} opis=${prihod !== null ? t("{p} % arrived", { p: prihod }) : ""} />`);
  if (d.gross !== null) kartice.push(html`<${Kartica} key="g" naslov=${t("Gross")} vrednost=${denar(d.gross)} opis=${d.ticketsGross !== null && d.tablesGross !== null && d.tablesGross > 0 ? t("{a} tickets · {b} tables", { a: denar(d.ticketsGross), b: denar(d.tablesGross) }) : ""} />`);
  if (d.net !== null) kartice.push(html`<${Kartica} key="n" naslov=${t("Net")} vrednost=${denar(d.net)} opis=${t("after fee and refunds")} modra=${true} />`);
  if (!kartice.length && !d.dnevi.length && !d.reze.length && !vrstice.length && !d.osebje.length) return null;
  return html`<section class="analiza" data-testid="analiza" aria-labelledby="an-naslov">
    <h2 class="podnaslov" id="an-naslov">${t("Event analysis")}</h2>
    ${kartice.length ? html`<div class="mreza-stevilk">${kartice}</div>` : null}
    <${GrafDnevi} dnevi=${d.dnevi} />
    <${GrafVstopov} reze=${d.reze} vrh=${d.vrh} />
    ${vrstice.length ? html`<div class="an-seznam">${vrstice}</div>` : null}
    ${d.osebje.length ? html`<div class="an-seznam" data-testid="an-osebje"><h3 class="nastavitev-naslov">${t("Entries by staff")}</h3>
      ${d.osebje.map(o => html`<${Vrstica} key=${o.username} naslov=${o.username} vrednost=${stevilka(o.count)} />`)}</div>` : null}
  </section>`;
}
