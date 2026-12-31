/* Skupni koledar ekipe (backend workspace_koledar.js, I77): mesec, izbrani dan in njegovi vnosi, roki nalog, dodajanje in urejanje.
   Dan je vedno niz YYYY-MM-DD v lokalnem casu (brez casovnega pasu). Besedilo gre v DOM samo prek htm predloge. */
import { html, useEffect, useLayoutEffect, useRef, useState } from "./lib.js?v=fe9e414a77";
import { send, sporocilo, polje as poljeNapake } from "./api.js?v=fe9e414a77";
import { Glava, Besedilo, Ikona, Nalaganje, Napaka, List } from "./ui.js?v=fe9e414a77";
import { danesIso, dodajDni, razcleni, idPoti, ime, mnozina, useKlic, napisRoka, datumNepopoln } from "./delo.js?v=fe9e414a77";

const DNEVI = ["pon", "tor", "sre", "čet", "pet", "sob", "ned"];
const NAJVEC_NASLEDNJIH = 5;
const oblika = o => { const f = new Intl.DateTimeFormat("sl-SI", o); return v => { const d = razcleni(v); return d ? f.format(d) : ""; }; };
const imeMeseca = oblika({ month: "long", year: "numeric" });
const dolgDan = oblika({ weekday: "long", day: "numeric", month: "long" });
const kratekDan = oblika({ weekday: "short", day: "numeric", month: "short" });
const velika = s => s.charAt(0).toUpperCase() + s.slice(1);
const naslovDneva = v => { const d = danesIso(); return (v === d ? "Danes, " + dolgDan(v) : v === dodajDni(d, 1) ? "Jutri, " + dolgDan(v) : velika(dolgDan(v))); };
const prviVMesecu = v => v.slice(0, 8) + "01";
const drugMesec = (v, n) => { const d = razcleni(prviVMesecu(v)); return danesIso(new Date(d.getFullYear(), d.getMonth() + n, 1)); };
/* Cela mreza meseca: od ponedeljka pred prvim do nedelje po zadnjem dnevu. */
function mreza(mesec) {
  const od = dodajDni(mesec, -((razcleni(mesec).getDay() + 6) % 7)), zadnji = dodajDni(drugMesec(mesec, 1), -1);
  const v = [];
  for (let d = od; d <= zadnji || v.length % 7; d = dodajDni(d, 1)) v.push(d);
  return v;
}
const napis = e => ({ k: "v" + e.id, t: e.title });   // v celici: enodnevni vnosi, roki, nazadnje vecdnevni (dolg dopust ne sme prekriti ostalega)
const konec = e => e.ends_on || e.starts_on;
const kdaj = e => [e.ends_on ? `${napisRoka(e.starts_on)} – ${napisRoka(e.ends_on)}` : velika(dolgDan(e.starts_on)), e.start_time ? `ob ${e.start_time}` : ""].filter(Boolean).join(", ");

/* Klik na rok odpre nalogo; vrnitev iz nje pokaze isti dan (enkrat). Vsak drug obisk koledarja se zacne z danes. */
let vrnitev = null;

export function Koledar({ sirok }) {
  const danes = danesIso();
  const [dan, nastaviDan] = useState(() => { const v = vrnitev; vrnitev = null; return v && v.danes === danes ? v.dan : danes; });
  const mesec = prviVMesecu(dan), dnevi = mreza(mesec);
  const od = dnevi[0], doo = dnevi[dnevi.length - 1];
  const [s, znova] = useKlic(() => send(`/workspace/calendar?from=${od}&to=${doo}`).then(r => ({ ...r, od })), [od]);
  const [odprto, setOdprto] = useState("");      // dodaj | vnos | uredi | izbris
  const [vnos, setVnos] = useState(null);
  const [sporociloOk, setSporociloOk] = useState(""), [neuspeh, setNeuspeh] = useState("");
  const mrezaRef = useRef(null), fokus = useRef(false);
  const naIzbraniDan = () => { const el = mrezaRef.current && mrezaRef.current.querySelector('[tabindex="0"]'); if (el) el.focus(); };
  /* Listi si sledijo (vnos -> uredi -> izbris), zato fokus po zadnjem vrnemo sami: gumbu, ki je odprl prvega, ali izbranemu dnevu. */
  const sprozil = useRef(null);
  const odpri = k => { if (!odprto) sprozil.current = document.activeElement; setSporociloOk(""); setNeuspeh(""); setOdprto(k); };
  const zapri = () => setOdprto("");
  useEffect(() => {
    if (odprto || !sprozil.current) return;
    const el = sprozil.current; sprozil.current = null;
    if (el.isConnected && el !== document.body) el.focus(); else naIzbraniDan();
  }, [odprto]);
  /* Vrnitev na stran (telefon v zepu, zavihek v ozadju): sveze podatke; ce je medtem nov dan, se izbrani »danes« premakne z njim. */
  const danesOb = useRef(danes);
  useEffect(() => {
    const f = () => {
      if (document.visibilityState !== "visible") return;
      const prej = danesOb.current, zdaj = danesIso();
      if (zdaj !== prej) { danesOb.current = zdaj; nastaviDan(x => (x === prej ? zdaj : x)); }
      znova();
    };
    document.addEventListener("visibilitychange", f);
    return () => document.removeEventListener("visibilitychange", f);
  }, []);

  const d = s.podatki && s.podatki.od === od ? s.podatki : null;   // podatki prejsnjega meseca med nalaganjem ne veljajo
  const vnosi = d && Array.isArray(d.events) ? d.events : [], roki = d && Array.isArray(d.tasks) ? d.tasks : [];
  const naDan = v => vnosi.filter(e => e.starts_on <= v && konec(e) >= v), rokiNaDan = v => roki.filter(n => n.due_date === v);

  const izberi = v => nastaviDan(v);
  /* Sporocili sta v fiksni plasti nad menijem (vidni na vsakem zaslonu, vsebine ne premikata). Cas tece sele, ko ni odprt noben list. */
  useEffect(() => { if (!sporociloOk || odprto) return undefined; const t = setTimeout(() => setSporociloOk(""), 5000); return () => clearTimeout(t); }, [sporociloOk, odprto]);
  useEffect(() => { if (!neuspeh || odprto) return undefined; const t = setTimeout(() => setNeuspeh(""), 12000); return () => clearTimeout(t); }, [neuspeh, odprto]);
  /* Funkcijska oblika: hitri zaporedni kliki in drzana puscica stejejo od zadnjega dneva, ne od zadnjega izrisa. */
  const mesecNaprej = n => izberi(x => { const m = drugMesec(x, n); return m === prviVMesecu(danes) ? danes : m; });
  /* Puscice po dnevih (Tab gre v mrezo samo enkrat, na izbrani dan). */
  function tipka(ev) {
    const n = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[ev.key];
    if (!n || ev.altKey || ev.ctrlKey || ev.metaKey) return;
    ev.preventDefault(); fokus.current = true; izberi(x => dodajDni(x, n));
  }
  /* Layout: fokus se premakne pred naslednjim pritiskom tipke (z useEffect bi ob drzani puscici zaostal). */
  useLayoutEffect(() => { if (!fokus.current) return; fokus.current = false; naIzbraniDan(); }, [dan]);

  function shranjeno(e, besedilo, zamujen) {   // zamujen: uporabnik je obrazec medtem zaprl in morda gleda drug dan
    if (e && !zamujen) izberi(e.starts_on);
    setSporociloOk(besedilo); znova();
  }
  const odpriVnos = e => { setVnos(e); odpri("vnos"); };
  const naNalogo = () => { vrnitev = { danes, dan }; };
  const zamujenaNapaka = besedilo => { setNeuspeh(besedilo); znova(); };   // obrazec je ze zaprt: napaka mora biti vidna na zaslonu
  const danasnji = naDan(dan), danasnjiRoki = rokiNaDan(dan);
  /* Kaj pride po izbranem dnevu (v prikazanem mesecu), da ni treba klikati po dnevih. */
  const naslednji = [...vnosi.filter(e => e.starts_on > dan).map(e => ({ dan: e.starts_on, ura: e.start_time || "", vnos: e })), ...roki.filter(n => n.due_date > dan).map(n => ({ dan: n.due_date, ura: "", rok: n }))]
    .sort((a, b) => (a.dan < b.dan ? -1 : a.dan > b.dan ? 1 : a.ura < b.ura ? -1 : a.ura > b.ura ? 1 : 0)).slice(0, NAJVEC_NASLEDNJIH);

  return html`<div class="zaslon">
    <${Glava} naslov="Koledar" desno=${html`<button type="button" class="gumb gumb-glavni gumb-nova" onClick=${() => odpri("dodaj")}><${Ikona} ime="plus" velikost=${20} /> Dodaj</button>`} />
    <div class="plast-napake kol-plast"><div role="alert">${neuspeh ? html`<p>${neuspeh}</p>` : null}</div><div role="status">${sporociloOk ? html`<p class="uspeh">${sporociloOk}</p>` : null}</div></div>
    <section class="kol" aria-label="Mesec">
      <div class="kol-glava">
        <button type="button" class="krog-gumb" data-ponovi aria-label="Prejšnji mesec" onClick=${() => mesecNaprej(-1)}><${Ikona} ime="chevron-left" velikost=${22} /></button>
        <h2 class="kol-mesec" aria-live="polite">${velika(imeMeseca(mesec))}</h2>
        <button type="button" class="krog-gumb" data-ponovi aria-label="Naslednji mesec" onClick=${() => mesecNaprej(1)}><${Ikona} ime="chevron-right" velikost=${22} /></button>
      </div>
      <div class="kol-dnevi" aria-hidden="true">${DNEVI.map(x => html`<span key=${x}>${x}</span>`)}</div>
      <div class=${"kol-mreza" + (sirok ? " siroka" : "")} role="group" aria-label="Dnevi v mesecu" ref=${mrezaRef} onKeyDown=${tipka}>${dnevi.map(v => {
        const e = naDan(v), r = rokiNaDan(v), n = e.length + r.length;
        const oznaka = [velika(dolgDan(v)), v === danes ? "danes" : "", e.length ? `${e.length} ${mnozina(e.length, "vnos", "vnosa", ["vnosi", "vnosov"])}` : "", r.length ? `${r.length} ${mnozina(r.length, "rok", "roka", ["roki", "rokov"])}` : ""].filter(Boolean).join(", ");
        return html`<button type="button" key=${v} class=${"kol-dan" + (v.slice(0, 7) === mesec.slice(0, 7) ? "" : " drug") + (v === danes ? " danes" : "") + (v === dan ? " izbran" : "")}
          aria-label=${oznaka} aria-pressed=${v === dan ? "true" : "false"} aria-current=${v === danes ? "date" : null} tabindex=${v === dan ? "0" : "-1"} onClick=${() => izberi(v)}>
          <span class="kol-stevilka">${Number(v.slice(8))}</span>
          ${sirok ? html`<span class="kol-napisi">${[...e.filter(x => !x.ends_on).map(napis), ...r.map(x => ({ k: "r" + x.id, t: x.title, rok: true })), ...e.filter(x => x.ends_on).map(napis)].slice(0, n > 2 ? 1 : 2).map(x => html`<span key=${x.k} class=${"kol-napis" + (x.rok ? " rok" : "")}>${x.t}</span>`)}${n > 2 ? html`<span class="kol-vec">še ${n - 1}</span>` : null}</span>`
            : html`<span class="kol-pike">${e.length ? html`<span class="kol-pika"></span>` : null}${r.length ? html`<span class="kol-pika rok"></span>` : null}</span>`}
        </button>`;
      })}</div>
      <div class="kol-noga">
        <p class="kol-legenda" aria-hidden="true"><span><span class="kol-pika"></span> Vnos</span><span><span class="kol-pika rok"></span> Rok naloge</span></p>
        ${dan === danes ? null : html`<button type="button" class="gumb gumb-tih" onClick=${() => { fokus.current = true; izberi(danes); }}>Pojdi na danes</button>`}
      </div>
    </section>
    ${s.napaka ? html`<${Napaka} besedilo=${sporocilo(s.napaka)} znova=${znova} />` : null}
    <section class="dp-skupina">
      <h2 class="dp-h2">${naslovDneva(dan)}</h2>
      ${d ? danasnji.length || danasnjiRoki.length ? html`<ul class="dp-seznam">
        ${danasnji.map(e => html`<li key=${"v" + e.id}><${VrsticaVnosa} vnos=${e} ob=${() => odpriVnos(e)} /></li>`)}
        ${danasnjiRoki.map(n => html`<li key=${"r" + n.id}><${VrsticaRoka} naloga=${n} ob=${naNalogo} /></li>`)}</ul>` : html`<p class="utisano">Ta dan ni ničesar.</p>`
        : s.napaka ? null : html`<${Nalaganje} />`}
    </section>
    ${naslednji.length ? html`<section class="dp-skupina"><h2 class="dp-h2">Potem</h2><ul class="dp-seznam">
      ${naslednji.map(x => html`<li key=${x.vnos ? "v" + x.vnos.id : "r" + x.rok.id}>${x.vnos ? html`<${VrsticaVnosa} vnos=${x.vnos} zDnem ob=${() => odpriVnos(x.vnos)} />` : html`<${VrsticaRoka} naloga=${x.rok} zDnem ob=${naNalogo} />`}</li>`)}</ul></section>` : null}

    <${ObrazecVnosa} odprt=${odprto === "dodaj"} zapri=${zapri} dan=${dan} ob=${(e, z) => shranjeno(e, "Dodano v koledar.", z)} padlo=${zamujenaNapaka} />
    <${ObrazecVnosa} odprt=${odprto === "uredi"} zapri=${zapri} vnos=${vnos} dan=${dan} izbrisi=${() => setOdprto("izbris")} ob=${(e, z) => shranjeno(e, "Shranjeno.", z)} padlo=${zamujenaNapaka} niVec=${znova} />
    <${List} odprt=${odprto === "vnos"} zapri=${zapri} naslov=${vnos ? vnos.title : ""}>${vnos ? html`
      <p class="kol-kdaj"><${Ikona} ime="calendar" velikost=${20} razred="utisano" /><span>${kdaj(vnos)}</span></p>
      ${vnos.body ? html`<${Besedilo} besedilo=${vnos.body} />` : null}
      <p class="opomba">Dodal(-a) ${ime(vnos.created_by)}</p>
      ${vnos.can_edit ? html`<button type="button" class="gumb gumb-sekundarni polna" onClick=${() => setOdprto("uredi")}><${Ikona} ime="pencil" velikost=${18} /> Uredi</button>` : null}` : null}<//>
    <${Izbris} odprt=${odprto === "izbris"} zapri=${zapri} vnos=${vnos} ob=${zamujen => { if (!zamujen) sprozil.current = document.body; setSporociloOk("Izbrisano."); znova(); }} padlo=${zamujenaNapaka} />
  </div>`;
}

function VrsticaVnosa({ vnos: e, zDnem = false, ob }) {
  return html`<button type="button" class="kol-vrstica" onClick=${ob}>
    <span class="kol-pika"></span>
    <span class="kv-besedilo"><strong>${e.title}</strong><span>${velika([e.ends_on ? `${napisRoka(e.starts_on)} – ${napisRoka(e.ends_on)}` : zDnem ? kratekDan(e.starts_on) : "", e.start_time ? "ob " + e.start_time : e.ends_on ? "" : "cel dan"].filter(Boolean).join(" · "))}</span></span>
    <${Ikona} ime="chevron-right" velikost=${20} razred="utisano" /></button>`;
}
function VrsticaRoka({ naloga: n, zDnem = false, ob }) {
  return html`<a class="kol-vrstica" href=${"#/naloga/" + idPoti(n.id)} onClick=${ob}>
    <span class="kol-pika rok"></span>
    <span class="kv-besedilo"><strong>${n.title}</strong><span>${[zDnem ? velika(kratekDan(n.due_date)) : "", "Rok naloge", n.section_name].filter(Boolean).join(" · ")}</span></span>
    <${Ikona} ime="chevron-right" velikost=${20} razred="utisano" /></a>`;
}

function Izbris({ odprt, zapri, vnos, ob, padlo }) {
  const [tece, setTece] = useState(false), [napaka, setNapaka] = useState("");
  const gen = useRef(0);   // zamujen odgovor (list je medtem zaprt z Escape ali X) ne sme zapreti drugega lista
  useEffect(() => () => { gen.current++; }, []);
  useEffect(() => { gen.current++; if (odprt) { setNapaka(""); setTece(false); } }, [odprt]);
  async function izbrisi() {
    if (tece) return;
    const g = gen.current, naslov_ = vnos.title;
    setTece(true); setNapaka("");
    try { await send(`/workspace/calendar/${idPoti(vnos.id)}`, { method: "DELETE" }); }
    catch (e) { if (e.status !== 404) { if (g === gen.current) { setNapaka(sporocilo(e)); setTece(false); } else padlo(`»${naslov_}« ni izbrisano. ${sporocilo(e)}`); return; } }   // 404: nekdo ga je ze izbrisal
    ob(g !== gen.current); if (g === gen.current) zapri();
  }
  return html`<${List} odprt=${odprt} zapri=${zapri} naslov="Izbrišem ta vnos?">
    <p class="utisano">»${vnos ? vnos.title : ""}« bo izginil iz koledarja za vse.</p>
    <p class="napaka-besedilo" role="alert">${napaka}</p>
    <button type="button" class="gumb gumb-nevaren polna" aria-disabled=${tece ? "true" : null} onClick=${izbrisi}>Izbriši vnos</button>
    <button type="button" class="gumb gumb-sekundarni polna" disabled=${tece} onClick=${zapri}>Prekliči</button><//>`;
}

/* Dodaj ali uredi: kaj, kdaj, ura (neobvezno), vec dni (odpre se na dotik), opis (neobvezno). */
function ObrazecVnosa({ odprt, zapri, dan, vnos, izbrisi, ob, padlo, niVec }) {
  const uredi = !!vnos;
  const [naslov, setNaslov] = useState(""), [prvi, setPrvi] = useState(""), [ura, setUra] = useState(""), [vec, setVec] = useState(false), [zadnji, setZadnji] = useState(""), [opis, setOpis] = useState("");
  const [tece, setTece] = useState(false), [napaka, setNapaka] = useState({ polje: "", besedilo: "" });   // napaka stoji ob polju, sicer nad gumbom
  const polja = useRef({});
  const gen = useRef(0);   // zamujen odgovor zaprtega obrazca ne sme zapreti novega
  useEffect(() => () => { gen.current++; }, []);
  useEffect(() => {
    gen.current++;
    if (!odprt) return;
    setNaslov(uredi ? vnos.title : ""); setPrvi(uredi ? vnos.starts_on : dan); setUra(uredi ? vnos.start_time || "" : ""); setVec(uredi && !!vnos.ends_on); setZadnji(uredi ? vnos.ends_on || "" : ""); setOpis(uredi ? vnos.body || "" : "");
    setNapaka({ polje: "", besedilo: "" }); setTece(false);
  }, [odprt]);
  const ref = k => el => { polja.current[k] = el; };
  const javi = (besedilo, k) => { const el = polja.current[k]; setNapaka({ polje: el ? k : "", besedilo }); if (el) el.focus(); };
  const napakaOb = k => html`<p class="napaka-besedilo kol-napaka" role="alert">${napaka.polje === k ? napaka.besedilo : ""}</p>`;
  async function poslji(ev) {
    ev.preventDefault();
    if (tece) return;
    const n = naslov.trim(), g = gen.current;
    if (!n) return javi("Napiši, kaj se bo dogajalo.", "title");
    if (!prvi || datumNepopoln(polja.current.starts_on)) return javi("Izberi dan.", "starts_on");
    if (datumNepopoln(polja.current.start_time)) return javi("Vnesi celo uro ali jo pusti prazno.", "start_time");
    if (vec && (!zadnji || datumNepopoln(polja.current.ends_on))) return javi("Izberi zadnji dan.", "ends_on");
    if (vec && zadnji < prvi) return javi("Zadnji dan mora biti po prvem.", "ends_on");
    setTece(true); setNapaka({ polje: "", besedilo: "" });
    const body = { title: n, body: opis.trim(), starts_on: prvi, ends_on: vec ? zadnji : null, start_time: ura || null };
    try {
      const r = await send(uredi ? `/workspace/calendar/${idPoti(vnos.id)}` : "/workspace/calendar", { method: uredi ? "PATCH" : "POST", body });
      const zamujen = g !== gen.current;
      if (!zamujen) zapri();
      ob(r && r.event ? r.event : null, zamujen);
    } catch (e) {
      if (g !== gen.current) return padlo(`»${n}« ni shranjeno. ${sporocilo(e)}`);
      if (uredi && e.status === 404) niVec();
      setTece(false); javi(sporocilo(e), poljeNapake(e));
    }
  }
  return html`<${List} odprt=${odprt} zapri=${zapri} naslov=${uredi ? "Uredi" : "Dodaj v koledar"}>
    <form class="obrazec" onSubmit=${poslji} noValidate>
      <label class="polje-oznaceno">Kaj se bo dogajalo?
        <input type="text" maxlength="200" value=${naslov} ref=${ref("title")} onInput=${e => setNaslov(e.target.value)} autocomplete="off" /></label>
      ${napakaOb("title")}
      <div class="kol-dvoje">
        <label class="polje-oznaceno">${vec ? "Prvi dan" : "Kateri dan?"}
          <input type="date" value=${prvi} ref=${ref("starts_on")} onInput=${e => setPrvi(e.target.value)} /></label>
        <label class="polje-oznaceno">Ura (neobvezno)
          <input type="time" value=${ura} ref=${ref("start_time")} onInput=${e => setUra(e.target.value)} /></label>
      </div>
      ${napakaOb("starts_on")}${napakaOb("start_time")}
      <label class="potrdi"><input type="checkbox" checked=${vec} onChange=${e => setVec(e.target.checked)} /><span>Traja več dni</span></label>
      ${vec ? html`<label class="polje-oznaceno">Zadnji dan
        <input type="date" value=${zadnji} min=${prvi || null} ref=${ref("ends_on")} onInput=${e => setZadnji(e.target.value)} /></label>${napakaOb("ends_on")}` : null}
      <label class="polje-oznaceno">Opis (neobvezno)
        <textarea maxlength="5000" rows="3" value=${opis} ref=${ref("body")} onInput=${e => setOpis(e.target.value)}></textarea></label>
      ${napakaOb("body")}${napakaOb("")}
      <button type="submit" class="gumb gumb-glavni polna" aria-disabled=${tece ? "true" : null}>${tece ? "Shranjujem …" : uredi ? "Shrani" : "Dodaj v koledar"}</button>
      ${uredi && izbrisi ? html`<button type="button" class="gumb gumb-tih rdec polna" onClick=${izbrisi}><${Ikona} ime="trash" velikost=${18} /> Izbriši vnos</button>` : null}
    </form>
  <//>`;
}
