/* Ena naloga: opis, podatki (dotik na vrstico = sprememba), "Oznaci kot narejeno", podnaloge, pogovor in zgodovina.
   Podatki gredo v DOM samo prek htm predloge; povezave samo http(s), slike samo https://res.cloudinary.com. */
import { html, useEffect, useRef, useState } from "./lib.js?v=2c8e6049aa";
import { send, sporocilo, polje as poljeNapake, naloziNaCloudinary, pomanjsajSliko } from "./api.js?v=2c8e6049aa";
import { useSeja } from "./seja.js?v=2c8e6049aa";
import { Glava, Besedilo, Ikona, Nalaganje, Napaka, List, Prazno, VrsticaNaloge, IzbiraOseb, IzbiraEne, useClani, useKljukica, pocakajDvoklik } from "./ui.js?v=2c8e6049aa";
import { ObrazecNaloge } from "./razdelek.js?v=2c8e6049aa";
import { preberiNalogo, useObvestila, useVidna } from "./obvestila.js?v=2c8e6049aa";
import { STATUSI, PRIORITETE, imeStatusa, imePrioritete, prioriteta, nadrejena, nosilci, idjiNosilcev, ime, idPoti, potNazaj, rokZBesedami, napisCasa, jePretecen, datumNepopoln, varnaPovezava, varnaSlika, domena, manjsa, useKlic } from "./delo.js?v=2c8e6049aa";

const NAJVEC_SLIK = 4;
const OPISI_STANJ = { todo: "Nihče še ni začel.", doing: "Nekdo to že dela.", review: "Vodja naj pogleda.", done: "Končano." };
const OPISI_PRIORITET = { urgent: "Zdaj, pred vsem drugim.", high: "Pred navadnimi nalogami.", normal: "Običajen vrstni red.", low: "Ko je čas." };

/* Vrstica podatka: cela je tipka, ce jo uporabnik sme spremeniti; sicer samo besedilo. */
function Podatek({ ikona, oznaka, vrednost, razred = "", ob }) {
  const vsebina = html`<${Ikona} ime=${ikona} velikost=${20} razred="utisano" /><span class="podatek-oznaka">${oznaka}</span><span class=${"podatek-vrednost " + razred}>${vrednost}</span>`;
  return html`<li>${ob ? html`<button type="button" class="podatek" onClick=${ob}><span class="skrito">Spremeni: </span>${vsebina}<${Ikona} ime="chevron-right" velikost=${18} razred="utisano" /></button>`
    : html`<div class="podatek">${vsebina}</div>`}</li>`;
}

export function Naloga({ id, osvezi }) {
  const { me } = useSeja();
  const [s, znova, nastavi] = useKlic(() => send(`/workspace/tasks/${idPoti(id)}`), [id]);
  const d = s.podatki;
  const naloga = d && d.task;
  const objave = d && Array.isArray(d.posts) ? d.posts : [];
  const podnaloge = d && Array.isArray(d.subtasks) ? d.subtasks : [];
  const can = (d && d.can) || {};
  /* Odprta naloga = njena obvestila so prebrana. Ob novem obvestilu za to nalogo (sodelavec je pravkar kaj dodal) se vsebina osvezi. */
  const { seznam } = useObvestila();
  const novo = (seznam || []).find(n => !n.read && String(n.task.id) === String(id));
  const vidna = useVidna();      // obvestilo, ki pride, ko je stran v ozadju, se obdela ob vrnitvi
  const gledam = useRef(null);   // id naloge, katere vsebina je ze na zaslonu (obvestilo ob odprtju je ze v njej)
  const obdelano = useRef(null); // vsako obvestilo samo ENKRAT: ce oznacevanje pada, je obvestilo spet neprebrano in bi klici tekli v neskoncnost
  useEffect(() => {
    if (!d) return;
    if (novo && vidna && obdelano.current !== novo.id) { obdelano.current = novo.id; preberiNalogo(id); if (gledam.current === id) znova(); }
    gledam.current = id;
  }, [!!d, id, novo && novo.id, vidna]);
  const [tece, setTece] = useState(false);
  const [napaka, setNapaka] = useState("");
  const [odprto, setOdprto] = useState("");   // odprt list: stanje | osebe | rok | prioriteta | uredi | izbris | izbrisObjave
  const [objavaZaIzbris, setObjavaZaIzbris] = useState(null);
  /* Zakljucek zamujenega PATCH-a ne sme zapreti na novo odprtega lista. */
  const odpiranje = useRef(0);
  const odpri = k => { odpiranje.current++; setNapaka(""); setOdprto(k); };
  const zapri = () => { odpiranje.current++; setOdprto(""); };
  /* Podnaloga ima nadrejeno (parent: { id, title }); glavna (ali star backend brez polj) je glavna. */
  const jePodnaloga = !!naloga && naloga.parent_task_id != null;
  const glavna = naloga ? (nadrejena(d) || nadrejena(naloga) || (jePodnaloga ? { id: naloga.parent_task_id, title: "Glavna naloga" } : null)) : null;
  const nazaj = naloga ? potNazaj(naloga, glavna) : { href: "#/", ime: "Moje naloge" };

  async function ukrep(klic) {
    if (tece) return;
    setTece(true); setNapaka("");
    try { await klic(); } catch (e) { setNapaka(sporocilo(e)); }
    setTece(false);
  }
  /* Vsaka sprememba podatka: PATCH, zapri list, osvezi. Napako pokaze list, ki je klical. */
  const popravi = async body => {
    const o = odpiranje.current;
    const r = await send(`/workspace/tasks/${idPoti(id)}`, { method: "PATCH", body });
    if (o === odpiranje.current) setOdprto("");
    if (r && r.task) nastavi(z => z && ({ ...z, task: { ...z.task, ...r.task } }));   // novo stanje je vidno takoj, tudi ce osvezitev ne uspe
    znova(); osvezi();
  };
  /* Glavni gumb in njegov preklic: isti prostor na zaslonu, zato varovalo pred dvoklikom; fokus gre na gumb, ki zamenja kliknjenega. */
  const dejanje = useRef(null);
  const predKoncem = useRef("");   // stanje ob kliku na "Oznaci kot narejeno": zgodovina ga dobi sele z osvezitvijo
  const naZaslonu = useRef(true);
  useEffect(() => { naZaslonu.current = true; return () => { naZaslonu.current = false; }; }, []);
  const nastaviNarejeno = status => ukrep(async () => {
    const prej = naloga.status;
    await pocakajDvoklik(popravi({ status }).then(() => { predKoncem.current = status === "done" ? prej : ""; }));
    const gumb = dejanje.current && dejanje.current.querySelector("button");
    if (gumb && (document.activeElement === document.body || !document.activeElement)) gumb.focus({ preventScroll: true });
  });
  const izbrisi = () => ukrep(async () => {
    await send(`/workspace/tasks/${idPoti(id)}`, { method: "DELETE" });
    osvezi();
    if (naZaslonu.current) { zapri(); location.hash = nazaj.href; }   // po odhodu drugam uporabnika ne prestavi
  });
  const izbrisiObjavo = p => ukrep(async () => {
    await send(`/workspace/posts/${idPoti(p.id)}`, { method: "DELETE" });
    zapri();
    nastavi(z => z && ({ ...z, posts: (Array.isArray(z.posts) ? z.posts : []).filter(x => x.id !== p.id) }));
  });
  const jeMoja = p => !!me && !!p.author && String(p.author.user_id) === String(me.id);

  if (s.nalaga && !d) return html`<div class="zaslon"><${Glava} nazaj=${nazaj} /><${Nalaganje} /></div>`;
  if (!d) return html`<div class="zaslon"><${Glava} nazaj=${nazaj} />${s.napaka && s.napaka.status === 404
    ? html`<${Prazno} naslov="To ni več na voljo." besedilo="Naloga je bila izbrisana ali nimaš več dostopa." />`
    : html`<${Napaka} besedilo=${s.napaka ? sporocilo(s.napaka) : ""} znova=${znova} />`}</div>`;
  const gotova = naloga.status === "done";
  const osebe = nosilci(naloga);
  const sporocila = objave.filter(p => p.kind !== "status"), spremembe = objave.filter(p => p.kind === "status");
  const vrsta = jePodnaloga ? "podnalogo" : "nalogo";
  /* "Ni se narejeno" vrne stanje, iz katerega je bila naloga koncana (iz zgodovine). */
  const konec = [...spremembe].reverse().find(p => p.meta && p.meta.field === "status" && p.meta.to === "done");
  const prejsnje = predKoncem.current ? predKoncem.current : konec && STATUSI.includes(konec.meta.from) && konec.meta.from !== "done" ? konec.meta.from : "todo";
  /* Kam naloga spada, kadar tega ne pove ze gumb nazaj. */
  const spada = glavna ? ["Del naloge: ", glavna.title, "#/naloga/" + idPoti(glavna.id)] : naloga.section_name ? ["Razdelek: ", naloga.section_name, "#/razdelek/" + idPoti(naloga.section_id)] : null;

  return html`<div class="zaslon">
    <${Glava} nazaj=${nazaj} desno=${can.edit ? html`<button type="button" class="gumb gumb-tih gumb-uredi" onClick=${() => odpri("uredi")}><${Ikona} ime="pencil" velikost=${18} /> Uredi</button>` : null} />
    <h1 class=${"naslov-strani" + (gotova ? " gotov-naslov" : "")}>${naloga.title}</h1>
    ${spada && spada[2] !== nazaj.href ? html`<a class="spada" href=${spada[2]}><span>${spada[0]}</span><span class="spada-ime">${spada[1]}</span></a>` : null}
    ${naloga.body ? html`<${Besedilo} besedilo=${naloga.body} />` : null}

    <ul class="podatki">
      <${Podatek} ikona="circle-check" oznaka="Stanje" vrednost=${imeStatusa(naloga.status)} ob=${() => odpri("stanje")} />
      <${Podatek} ikona="user" oznaka="Kdo" vrednost=${osebe.length ? osebe.map(ime).join(", ") : "Izberi osebo"} razred=${osebe.length ? "" : "utisano"} ob=${() => odpri("osebe")} />
      <${Podatek} ikona="calendar" oznaka="Rok" vrednost=${naloga.due_date ? rokZBesedami(naloga.due_date, naloga.status) : "Brez roka"}
        razred=${jePretecen(naloga.due_date, naloga.status) ? "dp-pretecen" : naloga.due_date ? "" : "utisano"} ob=${can.edit ? () => odpri("rok") : null} />
      <${Podatek} ikona="flag" oznaka="Prioriteta" vrednost=${imePrioritete(prioriteta(naloga))} razred=${prioriteta(naloga) === "urgent" && !gotova ? "dp-pretecen" : ""} ob=${can.edit && naloga.priority !== undefined ? () => odpri("prioriteta") : null} />
    </ul>

    <div ref=${dejanje}>${gotova ? html`<div class="gotovo"><span class="gotovo-napis"><${Ikona} ime="circle-check" velikost=${22} /> Narejeno</span>
        <button type="button" class="gumb gumb-tih" aria-disabled=${tece ? "true" : null} onClick=${() => nastaviNarejeno(prejsnje)}>Ni še narejeno</button></div>`
      : html`<button type="button" class="gumb gumb-glavni polna" aria-disabled=${tece ? "true" : null} onClick=${() => nastaviNarejeno("done")}><${Ikona} ime="check" velikost=${20} /> Označi kot narejeno</button>`}</div>
    ${napaka && !odprto ? html`<p class="napaka-besedilo" role="alert">${napaka}</p>` : null}

    ${jePodnaloga || !(Array.isArray(d.subtasks) || naloga.subtasks_total !== undefined) ? null : html`<${Podnaloge} glavna=${naloga} podnaloge=${podnaloge} nastavi=${nastavi} znova=${znova} osvezi=${osvezi} />`}

    <section class="dp-skupina" aria-labelledby="dp-pogovor">
      <h2 class="dp-h2" id="dp-pogovor">Pogovor</h2>
      ${sporocila.length ? html`<ul class="dp-seznam">${sporocila.map(p => html`<li key=${p.id}>
        <${Objava} objava=${p} lahkoBrise=${jeMoja(p) || can.note === true} brisi=${() => { setObjavaZaIzbris(p); odpri("izbrisObjave"); }} /></li>`)}</ul>` : null}
      <${NovoSporocilo} idNaloge=${id} lahkoOpomba=${can.note === true} ob=${p => {
        if (p && p.id != null) { nastavi(z => z && ({ ...z, task: { ...z.task, posts_count: (Number(z.task && z.task.posts_count) || 0) + 1, has_note: (z.task && z.task.has_note) || p.kind === "note" }, posts: [...(Array.isArray(z.posts) ? z.posts : []), p] })); osvezi(); }
        else znova();
      }} />
    </section>

    <details class="zlozi"><summary><span>Zgodovina</span></summary><ul class="zgodovina">
      ${naloga.created_by ? html`<li><span>${ime(naloga.created_by)} je dodal(-a) ${vrsta}.</span><time dateTime=${naloga.created_at}>${napisCasa(naloga.created_at)}</time></li>` : null}
      ${spremembe.map(p => html`<li key=${p.id}><span>${opisSpremembe(p)}</span><time dateTime=${p.created_at}>${napisCasa(p.created_at)}</time></li>`)}
    </ul></details>

    <${IzbiraEne} odprt=${odprto === "stanje"} zapri=${zapri} naslov="Stanje" trenutna=${naloga.status}
      moznosti=${STATUSI.map(k => [k, imeStatusa(k), OPISI_STANJ[k]])} izberi=${status => popravi({ status })} />
    <${IzbiraEne} odprt=${odprto === "prioriteta"} zapri=${zapri} naslov="Prioriteta" trenutna=${prioriteta(naloga)}
      moznosti=${PRIORITETE.map(k => [k, imePrioritete(k), OPISI_PRIORITET[k]])} izberi=${priority => popravi({ priority })} />
    <${UrediOsebe} odprt=${odprto === "osebe"} zapri=${zapri} razdelek=${naloga.section_id} trenutni=${osebe}
      shrani=${ids => popravi({ assignee_user_ids: idjiNosilcev(ids) })} />
    <${UrediRok} odprt=${odprto === "rok"} zapri=${zapri} rok=${String(naloga.due_date || "").slice(0, 10)} shrani=${due_date => popravi({ due_date })} />
    <${ObrazecNaloge} odprt=${odprto === "uredi"} zapri=${zapri} naloga=${naloga} izbrisi=${can.delete ? () => odpri("izbris") : null} ob=${() => { znova(); osvezi(); }} />
    <${List} odprt=${odprto === "izbris"} zapri=${zapri} naslov=${"Izbrišem to " + vrsta + "?"}>
      <p>${podnaloge.length ? `Izbrisale se bodo tudi vse njene podnaloge (${podnaloge.length}) in sporočila, in to za vse v ekipi.` : "Izbrisala se bo s sporočili vred, in to za vse v ekipi."} Tega ni mogoče razveljaviti.</p>
      <p class="napaka-besedilo" role="alert">${napaka}</p>
      <button type="button" class="gumb gumb-nevaren polna" disabled=${tece} onClick=${izbrisi}>Izbriši ${vrsta}</button>
      <button type="button" class="gumb gumb-sekundarni polna" onClick=${zapri}>Prekliči</button>
    <//>
    <${List} odprt=${odprto === "izbrisObjave"} zapri=${zapri} naslov="Izbrišem to sporočilo?">
      <p class="napaka-besedilo" role="alert">${napaka}</p>
      <button type="button" class="gumb gumb-nevaren polna" disabled=${tece} onClick=${() => objavaZaIzbris && izbrisiObjavo(objavaZaIzbris)}>Izbriši sporočilo</button>
      <button type="button" class="gumb gumb-sekundarni polna" onClick=${zapri}>Prekliči</button>
    <//>
  </div>`;
}

/* ---------- podnaloge glavne naloge: seznam s kljukicami, dodajanje na mestu ---------- */
function Podnaloge({ glavna, podnaloge, nastavi, znova, osvezi }) {
  const [dodajam, setDodajam] = useState(false);
  const gumbDodaj = useRef(null), vrniFokus = useRef(false);
  useEffect(() => { if (!dodajam && vrniFokus.current && gumbDodaj.current) gumbDodaj.current.focus(); vrniFokus.current = dodajam; }, [dodajam]);
  const { kljukni, zasedene, plast } = useKljukica((id, status) => nastavi(z => z && ({ ...z, subtasks: (Array.isArray(z.subtasks) ? z.subtasks : []).map(x => (x.id === id ? { ...x, status } : x)) })), osvezi);
  const narejeno = podnaloge.filter(p => p.status === "done").length;
  return html`<section class="dp-skupina" aria-label="Podnaloge">
    ${podnaloge.length ? html`<h2 class="dp-h2">Podnaloge <span class="dp-stevilo">${narejeno} od ${podnaloge.length} narejenih</span></h2>
      <ul class="dp-seznam">${podnaloge.map(p => html`<li key=${p.id}><${VrsticaNaloge} naloga=${p} stanje kljukni=${kljukni} zasedena=${zasedene.includes(p.id)} /></li>`)}</ul>` : null}
    ${plast}
    ${dodajam ? html`<${DodajPodnalogo} glavna=${glavna} zapri=${() => setDodajam(false)}
      ob=${p => { if (p && p.id != null) nastavi(z => z && ({ ...z, subtasks: [...(Array.isArray(z.subtasks) ? z.subtasks : []), p] })); osvezi(); znova(); }} />`
      : html`<button type="button" class="gumb gumb-sekundarni gumb-levo" ref=${gumbDodaj} onClick=${() => setDodajam(true)}><${Ikona} ime="plus" velikost=${18} /> Dodaj podnalogo</button>`}
  </section>`;
}

/* Na mestu: kaj, kdo, do kdaj. Po dodajanju ostane odprto (z istimi osebami in rokom) za naslednjo. */
function DodajPodnalogo({ glavna, zapri, ob }) {
  const [naslov, setNaslov] = useState("");
  const [dodeljeni, setDodeljeni] = useState([]);
  const [rok, setRok] = useState("");
  const [tece, setTece] = useState(false);
  const [napaka, setNapaka] = useState("");
  const [dodano, setDodano] = useState("");
  const polja = useRef({});
  const clani = useClani(glavna.section_id, true);
  const fokus = k => { const el = polja.current[k]; if (el) el.focus(); };
  useEffect(() => fokus("naslov"), []);
  async function poslji(ev) {
    ev.preventDefault();
    if (tece) return;
    const n = naslov.trim();
    setDodano("");
    if (!n) { setNapaka("Napiši, kaj je treba narediti."); return fokus("naslov"); }
    if (datumNepopoln(polja.current.rok)) { setNapaka("Vnesi cel datum ali ga pusti praznega."); return fokus("rok"); }
    setTece(true); setNapaka("");
    const body = { title: n, parent_task_id: glavna.id };
    if (idjiNosilcev(dodeljeni).length) body.assignee_user_ids = idjiNosilcev(dodeljeni);
    if (rok) body.due_date = rok;
    try {
      const r = await send(`/workspace/sections/${idPoti(glavna.section_id)}/tasks`, { method: "POST", body });
      setNaslov(""); setDodano(`Dodano: ${n}`);
      ob(r && r.task ? { assignee: null, posts_count: 0, has_note: false, status: "todo", priority: "normal", ...r.task } : null);
      fokus("naslov");
    } catch (e) {
      setNapaka(sporocilo(e));
      fokus(({ title: "naslov", due_date: "rok", assignee_user_ids: "dodeljen", assignee_user_id: "dodeljen" })[poljeNapake(e)] || "naslov");
    }
    setTece(false);
  }
  return html`<form class="obrazec okvirjen" onSubmit=${poslji} noValidate aria-label="Nova podnaloga">
    <label class="polje-oznaceno">Kaj je treba narediti?
      <input type="text" maxlength="200" autocomplete="off" value=${naslov} ref=${el => { polja.current.naslov = el; }} onInput=${e => setNaslov(e.target.value)} /></label>
    <${IzbiraOseb} oznaka="Kdo naj to naredi?" clani=${clani.clani} nalaga=${clani.nalaga} napaka=${clani.napaka} izbrani=${dodeljeni} ob=${setDodeljeni} refFn=${el => { polja.current.dodeljen = el; }} />
    <label class="polje-oznaceno">Do kdaj? (neobvezno)
      <input type="date" value=${rok} ref=${el => { polja.current.rok = el; }} onInput=${e => setRok(e.target.value)} /></label>
    <p class="napaka-besedilo" role="alert">${napaka}</p>
    <p class="opomba dp-dodano-sporocilo" role="status">${dodano}</p>
    <div class="vrsta-gumbov">
      <button type="submit" class="gumb gumb-sekundarni" disabled=${tece}>${tece ? "Dodajam …" : "Dodaj podnalogo"}</button>
      <button type="button" class="gumb gumb-tih" onClick=${zapri}>${dodano ? "Končaj" : "Prekliči"}</button>
    </div>
  </form>`;
}

/* ---------- osebe: clani razdelka se nalozijo sele ob odprtju; Shrani poslje cel nov seznam ---------- */
function UrediOsebe({ odprt, zapri, razdelek, trenutni, shrani }) {
  const s = useClani(razdelek, odprt);
  const [izbrani, setIzbrani] = useState([]);
  const [tece, setTece] = useState(false);
  const [napaka, setNapaka] = useState("");
  const polje = useRef(null);
  const gen = useRef(0);   // zamujen odgovor prejsnjega odpiranja ne sme posegati v novo
  useEffect(() => { gen.current++; if (odprt) { setIzbrani(trenutni.filter(u => u.user_id != null).map(u => String(u.user_id))); setNapaka(""); setTece(false); } }, [odprt]);
  /* Sedanji nosilec, ki ni (vec) med clani, ostane na seznamu, da ga shranjevanje ne odstrani brez vednosti uporabnika. */
  const clani = [...s.clani, ...trenutni.filter(u => u.user_id != null && !s.clani.some(c => String(c.user_id) === String(u.user_id))).map(u => ({ ...u, brezDostopa: true }))];
  async function poslji() {
    const g = gen.current;
    setTece(true); setNapaka("");
    try { await shrani(izbrani); }
    catch (e) { if (g === gen.current) { setNapaka(sporocilo(e)); if (polje.current && /assignee_user_ids|assignee_user_id/.test(String(e && e.raw))) polje.current.focus(); } }
    if (g === gen.current) setTece(false);
  }
  return html`<${List} odprt=${odprt} zapri=${zapri} naslov="Kdo naj to naredi?">
    ${s.nalaga ? html`<${Nalaganje} />` : s.napaka ? html`<${Napaka} besedilo=${sporocilo(s.napaka)} />`
      : html`<${IzbiraOseb} oznaka="Izbereš lahko več oseb." clani=${clani} izbrani=${izbrani} ob=${setIzbrani} refFn=${el => { polje.current = el; }} />
      <p class="napaka-besedilo" role="alert">${napaka}</p>
      <button type="button" class="gumb gumb-glavni polna" disabled=${tece} onClick=${poslji}>${tece ? "Shranjujem …" : "Shrani"}</button>`}
  <//>`;
}

function UrediRok({ odprt, zapri, rok, shrani }) {
  const [v, setV] = useState("");
  const [tece, setTece] = useState(false);
  const [napaka, setNapaka] = useState("");
  const polje = useRef(null), gen = useRef(0);
  useEffect(() => { gen.current++; if (odprt) { setV(rok); setNapaka(""); setTece(false); } }, [odprt]);
  async function poslji(nov) {
    if ((nov || "") === rok) return zapri();
    const g = gen.current;
    setTece(true); setNapaka("");
    try { await shrani(nov || null); } catch (e) { if (g === gen.current) setNapaka(sporocilo(e)); }
    if (g === gen.current) setTece(false);
  }
  /* Rok izbrise samo gumb "Odstrani rok": prazno ali nepopolno polje ga ne sme tiho. */
  function shraniVpisano(ev) {
    ev.preventDefault();
    if (tece) return;
    if (!v || datumNepopoln(polje.current)) { setNapaka("Vnesi cel datum."); if (polje.current) polje.current.focus(); return; }
    poslji(v);
  }
  return html`<${List} odprt=${odprt} zapri=${zapri} naslov="Do kdaj?">
    <form class="obrazec" onSubmit=${shraniVpisano} noValidate>
      <label class="polje-oznaceno">Datum <input type="date" value=${v} ref=${polje} onInput=${e => setV(e.target.value)} /></label>
      <p class="napaka-besedilo" role="alert">${napaka}</p>
      <button type="submit" class="gumb gumb-glavni polna" disabled=${tece}>${tece ? "Shranjujem …" : "Shrani"}</button>
      ${rok ? html`<button type="button" class="gumb gumb-tih polna" disabled=${tece} onClick=${() => poslji("")}>Odstrani rok</button>` : null}
    </form>
  <//>`;
}

/* ---------- pogovor ---------- */
function Priloge({ objava: p }) {
  const povezave = (Array.isArray(p.links) ? p.links : []).map(varnaPovezava).filter(Boolean);
  const slike = (Array.isArray(p.images) ? p.images : []).map(varnaSlika).filter(Boolean);
  if (!povezave.length && !slike.length) return null;
  return html`<div class="dp-priloge">
    ${povezave.length ? html`<ul class="dp-povezave">${povezave.map((h, i) => html`<li key=${i}>
      <a href=${h} target="_blank" rel="noopener noreferrer"><${Ikona} ime="link" velikost=${16} /><span>${domena(h)}</span></a></li>`)}</ul>` : null}
    ${slike.length ? html`<ul class="dp-slike">${slike.map((h, i) => html`<li key=${i}>
      <a href=${h} target="_blank" rel="noopener noreferrer" aria-label=${"Odpri sliko " + (i + 1)}><img src=${manjsa(h, 600)} alt=${"Priložena slika " + (i + 1)} loading="lazy" decoding="async" /></a></li>`)}</ul>` : null}
  </div>`;
}

/* Pogodba (outly-backend#456): meta = { field:"status", from, to } ali { field:"assignee", from, to (uporabnisko ime | null), from_user_id, to_user_id }; od #466 ena objava na osebo (dodan: from=null, odstranjen: to=null). */
function opisSpremembe(p) {
  const avtor = ime(p.author), m = p.meta || {};
  if (m.field === "status" && STATUSI.includes(m.to)) return `${avtor}: stanje je zdaj »${imeStatusa(m.to)}«.`;
  if (m.field === "priority" && PRIORITETE.includes(m.to)) return `${avtor}: prioriteta je zdaj »${imePrioritete(m.to)}«.`;
  if (m.field === "assignee") {
    /* Smer doloca id (izbrisan racun ima id, ime je null); brez id-jev (star zapis) odloca ime. */
    const imaTo = m.to_user_id != null || !!m.to, imaFrom = m.from_user_id != null || !!m.from;
    const kdo = u => (u ? "@" + u : "izbrisanega uporabnika");
    return imaTo ? `${avtor} je za nalogo določil(-a) ${kdo(m.to)}.` : imaFrom ? `${avtor} je z naloge odstranil(-a) ${kdo(m.from)}.` : `${avtor} je z naloge odstranil(-a) osebo.`;
  }
  return `${avtor} je spremenil(-a) nalogo.`;
}

function Objava({ objava: p, lahkoBrise, brisi }) {
  const avtor = ime(p.author);
  const oznaka = p.kind === "note" ? ["opomba", "flag", "Opomba vodje"] : p.kind === "submission" ? ["oddaja", "check", "Oddano delo"] : null;
  return html`<article class=${"dp-objava" + (oznaka ? " dp-" + oznaka[0] : "")}>
    <header class="dp-objava-glava">
      <span class="dp-objava-kdo"><strong>${avtor}</strong> <time dateTime=${p.created_at}>${napisCasa(p.created_at)}</time>
        ${oznaka ? html`<span class="dp-oznaka-objave"><${Ikona} ime=${oznaka[1]} velikost=${15} />${oznaka[2]}</span>` : null}</span>
      ${lahkoBrise ? html`<button type="button" class="dp-brisi" onClick=${brisi} aria-label=${"Izbriši sporočilo uporabnika " + avtor}><${Ikona} ime="trash" velikost=${17} /></button>` : null}
    </header>
    ${p.body ? html`<${Besedilo} besedilo=${p.body} />` : null}
    <${Priloge} objava=${p} />
  </article>`;
}

/* Eno polje, slika in Poslji. Povezavo uporabnik prilepi kar v besedilo. Kljukica pove, ali je to oddano delo ali opomba vodje. */
function NovoSporocilo({ idNaloge, lahkoOpomba, ob }) {
  const [vrsta, setVrsta] = useState("comment");
  const [besedilo, setBesedilo] = useState("");
  const [slike, setSlike] = useState([]);
  const [nalagam, setNalagam] = useState(false);
  const [tece, setTece] = useState(false);
  const [napaka, setNapaka] = useState("");
  const polje = useRef(null), vnosSlike = useRef(null);
  useEffect(() => { if (!lahkoOpomba && vrsta === "note") setVrsta("comment"); }, [lahkoOpomba]);

  async function izberiSliko(ev) {
    const datoteke = Array.from(ev.target.files || []);
    ev.target.value = "";
    if (!datoteke.length) return;
    setNalagam(true); setNapaka("");
    let skupaj = slike;
    try {
      for (const f of datoteke) {
        if (skupaj.length >= NAJVEC_SLIK) { setNapaka(`Dodaš lahko največ ${NAJVEC_SLIK} slike.`); break; }
        if (!/^image\//.test(f.type)) { setNapaka("Izberi datoteko s sliko."); continue; }
        const url = await naloziNaCloudinary(await pomanjsajSliko(f, 1600));
        skupaj = [...skupaj, url];
        setSlike(skupaj);
      }
    } catch (e) { setNapaka(sporocilo(e)); }
    setNalagam(false);
  }
  async function poslji(ev) {
    ev.preventDefault();
    if (tece || nalagam) return;
    const fokus = () => polje.current && polje.current.focus();
    const b = besedilo.trim();
    if (!b && !slike.length) { setNapaka("Napiši sporočilo ali dodaj sliko."); return fokus(); }
    setTece(true); setNapaka("");
    const telo = { kind: vrsta };
    if (b) telo.body = b;
    if (slike.length) telo.images = slike;
    try {
      const r = await send(`/workspace/tasks/${idPoti(idNaloge)}/posts`, { method: "POST", body: telo });
      setBesedilo(""); setSlike([]); setVrsta("comment");
      ob(r && r.post ? r.post : null);
    } catch (e) { setNapaka(sporocilo(e)); fokus(); }
    setTece(false);
  }
  const kljukica = (k, napis) => html`<label class="potrdi"><input type="checkbox" checked=${vrsta === k} onChange=${e => setVrsta(e.target.checked ? k : "comment")} /><span>${napis}</span></label>`;
  return html`<form class="obrazec okvirjen" onSubmit=${poslji} noValidate>
    <label class="polje-oznaceno">Novo sporočilo
      <textarea maxlength="5000" rows="3" value=${besedilo} ref=${polje} onInput=${e => setBesedilo(e.target.value)}></textarea></label>
    ${slike.length ? html`<ul class="dp-slike">${slike.map((h, i) => html`<li key=${h}>
      <img src=${manjsa(h, 300)} alt=${"Priložena slika " + (i + 1)} />
      <button type="button" class="dp-brisi dp-brisi-slika" aria-label=${"Odstrani sliko " + (i + 1)} onClick=${() => setSlike(slike.filter(x => x !== h))}><${Ikona} ime="x" velikost=${16} /></button></li>`)}</ul>` : null}
    <div>${kljukica("submission", "To je moje končano delo")}${lahkoOpomba ? kljukica("note", "Izpostavi kot opombo vodje") : null}</div>
    <p class="napaka-besedilo" role="alert">${napaka}</p>
    <div class="vrsta-gumbov narazen">
      <input type="file" accept="image/*" multiple hidden ref=${vnosSlike} onChange=${izberiSliko} />
      <button type="button" class="gumb gumb-tih gumb-slika" disabled=${nalagam || slike.length >= NAJVEC_SLIK} onClick=${() => vnosSlike.current && vnosSlike.current.click()}>
        ${nalagam ? html`<span class="vrtavka majhna"></span>` : html`<${Ikona} ime="image" velikost=${20} />`} ${nalagam ? "Nalagam …" : "Dodaj sliko"}</button>
      <button type="submit" class="gumb gumb-sekundarni" disabled=${tece || nalagam}>${tece ? "Pošiljam …" : "Pošlji"}</button>
    </div>
  </form>`;
}
