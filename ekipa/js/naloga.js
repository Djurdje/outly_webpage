/* Ena naloga: status, dodeljeni, rok, casovnica objav (opomba vodje / oddano delo / status / komentar) in sestavljalnik.
   Podatki gredo v DOM samo prek htm predloge; povezave samo http(s), slike samo https://res.cloudinary.com. */
import { html, useEffect, useRef, useState } from "./lib.js";
import { send, sporocilo, polje as poljeNapake, naloziNaCloudinary, pomanjsajSliko } from "./api.js";
import { useSeja } from "./seja.js";
import { Ikona, Nalaganje, Napaka, List, Prazno, ZnackaPrioritete, Napredek, PoljePrioritete, ImenaNosilcev, IzbiraOseb } from "./ui.js";
import { Glava, ObrazecNaloge, mnozina } from "./razdelek.js";
import { preberiNalogo, useObvestila, useVidna } from "./obvestila.js";
import { STATUSI, PRIORITETE, imeStatusa, imePrioritete, prioriteta, napredek, nadrejena, nosilci, idjiNosilcev, ime, idPoti, napisRoka, napisCasa, jePretecen, varnaPovezava, varnaSlika, domena, manjsa, useKlic } from "./delo.js";

const NAJVEC_POVEZAV = 5;
const NAJVEC_SLIK = 4;
const OPISI_PRIORITET = { urgent: "Zdaj, pred vsem drugim.", high: "Pred navadnimi nalogami.", normal: "Običajen vrstni red.", low: "Ko je čas." };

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
  const [urejam, setUrejam] = useState(false);
  const [dodeljujem, setDodeljujem] = useState(false);
  const [prioritetaOdprta, setPrioritetaOdprta] = useState(false);
  const [brisem, setBrisem] = useState(false);
  const [brisemObjavo, setBrisemObjavo] = useState(null);
  /* Podnaloga ima nadrejeno (parent: { id, title }); glavna (ali star backend brez polj) je glavna. */
  const jePodnaloga = !!naloga && naloga.parent_task_id != null;
  const glavna = naloga ? (nadrejena(d) || nadrejena(naloga) || (jePodnaloga ? { id: naloga.parent_task_id, title: "Glavna naloga" } : null)) : null;
  const nazaj = glavna ? "#/naloga/" + idPoti(glavna.id) : naloga && naloga.section_id != null ? "#/razdelek/" + idPoti(naloga.section_id) : "#/";

  async function ukrep(klic) {
    setTece(true); setNapaka("");
    try { await klic(); } catch (e) { setNapaka(sporocilo(e)); }
    setTece(false);
  }
  const spremeniStatus = status => ukrep(async () => { await send(`/workspace/tasks/${idPoti(id)}`, { method: "PATCH", body: { status } }); znova(); osvezi(); });
  const odpiranje = useRef(0);   // stevec odpiranj lista: zakljucek zamujenega PATCH-a ne sme zapreti na novo odprtega lista
  const odpriDodeli = () => { odpiranje.current++; setDodeljujem(true); };
  const zapriDodeli = () => { odpiranje.current++; setDodeljujem(false); };
  const dodeli = async ids => {
    const o = odpiranje.current;
    await send(`/workspace/tasks/${idPoti(id)}`, { method: "PATCH", body: { assignee_user_ids: idjiNosilcev(ids) } });
    if (o === odpiranje.current) setDodeljujem(false);
    znova(); osvezi();
  };
  const spremeniPrioriteto = async p => { await send(`/workspace/tasks/${idPoti(id)}`, { method: "PATCH", body: { priority: p } }); setPrioritetaOdprta(false); znova(); osvezi(); };
  const izbrisi = () => ukrep(async () => { await send(`/workspace/tasks/${idPoti(id)}`, { method: "DELETE" }); setBrisem(false); osvezi(); location.hash = nazaj; });
  const izbrisiObjavo = p => ukrep(async () => {
    await send(`/workspace/posts/${idPoti(p.id)}`, { method: "DELETE" });
    setBrisemObjavo(null);
    nastavi(z => z && ({ ...z, posts: (Array.isArray(z.posts) ? z.posts : []).filter(x => x.id !== p.id) }));
  });
  const jeMoja = p => !!me && !!p.author && String(p.author.user_id) === String(me.id);

  if (s.nalaga && !d) return html`<div class="zaslon"><${Glava} nazaj="#/" /><${Nalaganje} /></div>`;
  if (!d) return html`<div class="zaslon"><${Glava} nazaj="#/" />${s.napaka && s.napaka.status === 404
    ? html`<${Prazno} naslov="To ni več na voljo." besedilo="Naloga je bila izbrisana ali nimaš več dostopa."><a class="gumb gumb-sekundarni" href="#/">Nazaj</a><//>`
    : html`<${Napaka} besedilo=${s.napaka ? sporocilo(s.napaka) : ""} znova=${znova} />`}</div>`;
  const pretecen = jePretecen(naloga.due_date, naloga.status);
  const vrsta = jePodnaloga ? "podnalogo" : "nalogo";

  return html`<div class="zaslon naloga">
    <${Glava} nazaj=${nazaj} />
    ${glavna ? html`<a class="povezava-modra drobtinica" href=${nazaj}><${Ikona} ime="arrow-left" velikost=${16} /><span>${glavna.title}</span></a>`
      : naloga.section_name ? html`<a class="povezava-modra drobtinica" href=${nazaj}>${naloga.section_name}</a>` : null}
    <h1 class="dp-h1">${naloga.title}</h1>
    <p class="dp-vrsta-naloge">${jePodnaloga ? "Podnaloga" : "Glavna naloga"}${jePodnaloga && naloga.section_name ? " · " + naloga.section_name : ""}</p>

    <div class="dp-vrste dp-statusi" role="group" aria-label="Status">
      ${STATUSI.map(k => html`<button type="button" key=${k} class="dp-izbira" aria-pressed=${naloga.status === k}
        disabled=${tece} onClick=${() => naloga.status !== k && spremeniStatus(k)}>${imeStatusa(k)}</button>`)}
    </div>

    <dl class="dp-podatki">
      <div><dt>Prioriteta</dt><dd><${ZnackaPrioritete} naloga=${naloga} />
        ${can.edit && naloga.priority !== undefined ? html`<button type="button" class="gumb gumb-tih majhen modro" aria-label="Spremeni prioriteto" onClick=${() => setPrioritetaOdprta(true)}>Spremeni</button>` : null}</dd></div>
      <div><dt>Dodeljeno</dt><dd>${nosilci(naloga).length ? html`<ul class="dp-nosilci">${nosilci(naloga).map((u, i) => html`<li key=${i}>${ime(u)}</li>`)}</ul>` : "Nedodeljeno"}
        <button type="button" class="gumb gumb-tih majhen modro" aria-label="Spremeni nosilce" onClick=${odpriDodeli}>Spremeni</button></dd></div>
      <div><dt>Rok</dt><dd class=${pretecen ? "dp-pretecen" : ""}>${naloga.due_date ? napisRoka(naloga.due_date) + (pretecen ? " · Zamuja" : "") : "Brez roka"}</dd></div>
      ${naloga.created_by ? html`<div><dt>Ustvaril(-a)</dt><dd>${ime(naloga.created_by)}${naloga.created_at ? " · " + napisCasa(naloga.created_at) : ""}</dd></div>` : null}
    </dl>
    ${naloga.body ? html`<p class="dp-besedilo">${naloga.body}</p>` : null}
    ${napaka ? html`<p class="napaka-besedilo" role="alert">${napaka}</p>` : null}
    ${can.edit || can.delete ? html`<div class="dp-ukrepi">
      ${can.edit ? html`<button type="button" class="gumb gumb-sekundarni majhen" onClick=${() => setUrejam(true)}><${Ikona} ime="pencil" velikost=${16} /> Uredi</button>` : null}
      ${can.delete ? html`<button type="button" class="gumb gumb-tih majhen dp-rdec" onClick=${() => setBrisem(true)}><${Ikona} ime="trash" velikost=${16} /> Izbriši ${vrsta}</button>` : null}
    </div>` : null}

    ${jePodnaloga || !(Array.isArray(d.subtasks) || naloga.subtasks_total !== undefined) ? null : html`<${Podnaloge} glavna=${naloga} podnaloge=${podnaloge} nastavi=${nastavi} znova=${znova} osvezi=${osvezi} />`}

    <h2 class="dp-h2">Dejavnost</h2>
    ${objave.length ? html`<ul class="dp-casovnica">${objave.map(p => html`<li key=${p.id}>
      <${Objava} objava=${p} lahkoBrise=${p.kind === "status" ? can.note === true : (jeMoja(p) || can.note === true)} brisi=${() => setBrisemObjavo(p)} /></li>`)}</ul>`
      : html`<p class="utisano">Dejavnosti še ni.</p>`}
    <${Sestavljalnik} idNaloge=${id} lahkoOpomba=${can.note === true} ob=${p => {
      if (p && p.id != null) { nastavi(z => z && ({ ...z, task: { ...z.task, posts_count: (Number(z.task && z.task.posts_count) || 0) + 1, has_note: (z.task && z.task.has_note) || p.kind === "note" }, posts: [...(Array.isArray(z.posts) ? z.posts : []), p] })); osvezi(); }
      else znova();
    }} />

    <${ObrazecNaloge} odprt=${urejam} zapri=${() => setUrejam(false)} nacin="uredi" naloga=${naloga} ob=${() => { setUrejam(false); znova(); osvezi(); }} />
    <${IzbiraDodeljenega} odprt=${dodeljujem} zapri=${zapriDodeli} razdelek=${naloga.section_id}
      trenutni=${nosilci(naloga)} izberi=${dodeli} />
    <${IzbiraPrioritete} odprt=${prioritetaOdprta} zapri=${() => setPrioritetaOdprta(false)} trenutna=${prioriteta(naloga)} izberi=${spremeniPrioriteto} />
    <${List} odprt=${brisem} zapri=${() => setBrisem(false)} naslov=${jePodnaloga ? "Izbrišem to podnalogo?" : "Izbrišem to nalogo?"}>
      <p class="besedilo-opis">${jePodnaloga ? "Podnaloga in njene objave bodo odstranjene za vse."
        : podnaloge.length ? `Naloga, njene podnaloge (${podnaloge.length}) in vse objave bodo odstranjene za vse.` : "Naloga in njene objave bodo odstranjene za vse."}</p>
      <button type="button" class="gumb gumb-nevaren polna" disabled=${tece} onClick=${izbrisi}>Izbriši ${vrsta}</button>
      <button type="button" class="gumb gumb-sekundarni polna" onClick=${() => setBrisem(false)}>Prekliči</button>
    <//>
    <${List} odprt=${!!brisemObjavo} zapri=${() => setBrisemObjavo(null)} naslov="Izbrišem to objavo?">
      <button type="button" class="gumb gumb-nevaren polna" disabled=${tece} onClick=${() => brisemObjavo && izbrisiObjavo(brisemObjavo)}>Izbriši objavo</button>
      <button type="button" class="gumb gumb-sekundarni polna" onClick=${() => setBrisemObjavo(null)}>Prekliči</button>
    <//>
  </div>`;
}

/* ---------- podnaloge glavne naloge: seznam, hiter preklop done <-> todo, dodajanje na mestu ---------- */
function Podnaloge({ glavna, podnaloge, nastavi, znova, osvezi }) {
  const [zasedene, setZasedene] = useState([]);
  const [napaka, setNapaka] = useState("");
  const [dodajam, setDodajam] = useState(false);
  /* Seznam je vir resnice (preklop se pokaze takoj); ce ga ni (star backend), se uporabijo stevci iz glavne naloge. */
  const iz = napredek(glavna);
  const skupaj = podnaloge.length || iz.skupaj;
  const narejeno = podnaloge.length ? podnaloge.filter(p => p.status === "done").length : iz.narejeno;

  async function preklopi(p) {
    if (zasedene.includes(p.id)) return;
    const nov = p.status === "done" ? "todo" : "done";
    setNapaka(""); setZasedene(z => [...z, p.id]);
    nastavi(z => z && ({ ...z, subtasks: (Array.isArray(z.subtasks) ? z.subtasks : []).map(x => (x.id === p.id ? { ...x, status: nov } : x)) }));
    try { await send(`/workspace/tasks/${idPoti(p.id)}`, { method: "PATCH", body: { status: nov } }); osvezi(); }
    catch (e) { setNapaka(sporocilo(e)); znova(); }
    setZasedene(z => z.filter(x => x !== p.id));
  }

  return html`<section class="dp-podnaloge" aria-labelledby="dp-podnaloge-naslov">
    <div class="dp-podnaloge-glava">
      <h2 class="dp-h2" id="dp-podnaloge-naslov">Podnaloge</h2>
      ${skupaj ? html`<span class="dp-podnaloge-stevilo">${narejeno} od ${skupaj} narejenih</span>` : null}
    </div>
    <${Napredek} skupaj=${skupaj} narejeno=${narejeno} razred="velik" />
    ${napaka ? html`<p class="napaka-besedilo" role="alert">${napaka}</p>` : null}
    ${podnaloge.length ? html`<ul class="dp-podnaloge-seznam">${podnaloge.map(p => {
      const gotova = p.status === "done";
      const pretecena = jePretecen(p.due_date, p.status);
      const objav = Number(p.posts_count) || 0;
      return html`<li key=${p.id} class=${"dp-podnaloga" + (gotova ? " gotova" : "")}>
        <button type="button" role="checkbox" aria-checked=${gotova} class="kljukica" disabled=${zasedene.includes(p.id)}
          aria-label=${(gotova ? "Vrni med nedokončane: " : "Označi kot narejeno: ") + p.title} onClick=${() => preklopi(p)}><span class="kljukica-polje"><${Ikona} ime="check" velikost=${16} /></span></button>
        <a class="dp-podnaloga-povezava" href=${"#/naloga/" + idPoti(p.id)}>
          <span class="dp-podnaloga-naslov">${p.title}</span>
          <span class="dp-meta">
            <${ZnackaPrioritete} naloga=${p} />
            ${gotova ? null : html`<span class=${"dp-status dp-status-" + p.status}>${imeStatusa(p.status)}</span>`}
            <span class="dp-meta-vrstica"><${Ikona} ime="user" velikost=${13} /><${ImenaNosilcev} naloga=${p} /></span>
            ${p.due_date ? html`<span class=${"dp-meta-vrstica" + (pretecena ? " dp-pretecen" : "")}><${Ikona} ime="calendar" velikost=${13} />${pretecena ? "Zamuja · " : "Rok "}${napisRoka(p.due_date)}</span>` : null}
            ${objav ? html`<span>${objav} ${mnozina(objav, "objava", "objavi", ["objave", "objav"])}</span>` : null}
          </span>
        </a>
      </li>`; })}</ul>` : null}
    ${!podnaloge.length && !dodajam ? html`<${Prazno} ikona="list-checks" naslov="Ta naloga še nima podnalog."
        besedilo="Razdeli jo na manjše korake. Vsaka podnaloga ima svojega nosilca, rok, prioriteto in objave, glavna naloga pa kaže napredek.">
        <button type="button" class="gumb gumb-sekundarni" onClick=${() => setDodajam(true)}><${Ikona} ime="plus" velikost=${16} /> Dodaj podnalogo</button><//>` : null}
    ${dodajam ? html`<${DodajPodnalogo} glavna=${glavna} zapri=${() => setDodajam(false)}
      ob=${p => { if (p && p.id != null) nastavi(z => z && ({ ...z, subtasks: [...(Array.isArray(z.subtasks) ? z.subtasks : []), p] })); osvezi(); znova(); }} />`
      : podnaloge.length ? html`<button type="button" class="gumb gumb-sekundarni dp-dodaj-podnalogo" onClick=${() => setDodajam(true)}><${Ikona} ime="plus" velikost=${16} /> Dodaj podnalogo</button>` : null}
  </section>`;
}

/* Obrazec na mestu: naslov, dodeljeni, prioriteta, rok. Clani razdelka se nalozijo sele ob odprtju. Ostane odprt za hitro dodajanje vec podnalog. */
function DodajPodnalogo({ glavna, zapri, ob }) {
  const [naslov, setNaslov] = useState("");
  const [dodeljeni, setDodeljeni] = useState([]);
  const [prio, setPrio] = useState("normal");
  const [rok, setRok] = useState("");
  const [clani, setClani] = useState({ nalaga: true, napaka: false, seznam: [] });
  const [tece, setTece] = useState(false);
  const [napaka, setNapaka] = useState("");
  const [dodano, setDodano] = useState("");
  const polja = useRef({});
  useEffect(() => {
    let zivo = true;
    send(`/workspace/sections/${idPoti(glavna.section_id)}`)
      .then(r => { if (zivo) setClani({ nalaga: false, napaka: false, seznam: Array.isArray(r && r.members) ? r.members : [] }); })
      .catch(() => { if (zivo) setClani({ nalaga: false, napaka: true, seznam: [] }); });
    if (polja.current.naslov) polja.current.naslov.focus();
    return () => { zivo = false; };
  }, [glavna.id]);
  const fokus = k => { const el = polja.current[k]; if (el) el.focus(); };
  async function poslji(ev) {
    ev.preventDefault();
    if (tece) return;
    const n = naslov.trim();
    setDodano("");
    if (!n) { setNapaka("Vnesi naslov podnaloge (največ 200 znakov)."); return fokus("naslov"); }
    setTece(true); setNapaka("");
    const body = { title: n, parent_task_id: glavna.id };
    if (idjiNosilcev(dodeljeni).length) body.assignee_user_ids = idjiNosilcev(dodeljeni);
    if (prio !== "normal") body.priority = prio;
    if (rok) body.due_date = rok;
    try {
      const r = await send(`/workspace/sections/${idPoti(glavna.section_id)}/tasks`, { method: "POST", body });
      setNaslov(""); setDodano(`Podnaloga »${n}« je dodana.`);
      ob(r && r.task ? { assignee: null, posts_count: 0, has_note: false, status: "todo", priority: "normal", ...r.task } : null);
      fokus("naslov");
    } catch (e) {
      setNapaka(sporocilo(e));
      fokus(({ title: "naslov", due_date: "rok", assignee_user_ids: "dodeljen", assignee_user_id: "dodeljen", priority: "prioriteta" })[poljeNapake(e)] || "naslov");
    }
    setTece(false);
  }
  return html`<form class="dp-nova-podnaloga" onSubmit=${poslji} noValidate aria-label="Nova podnaloga">
    <label class="polje-oznaceno">Naslov podnaloge
      <input type="text" maxlength="200" autocomplete="off" value=${naslov} ref=${el => { polja.current.naslov = el; }} onInput=${e => setNaslov(e.target.value)} /></label>
    <div class="polji-vrsta">
      <${PoljePrioritete} vrednost=${prio} ob=${setPrio} refFn=${el => { polja.current.prioriteta = el; }} />
      <label class="polje-oznaceno">Rok
        <input type="date" value=${rok} ref=${el => { polja.current.rok = el; }} onInput=${e => setRok(e.target.value)} /></label>
    </div>
    <${IzbiraOseb} clani=${clani.seznam} nalaga=${clani.nalaga} izbrani=${dodeljeni} ob=${setDodeljeni} napaka=${clani.napaka} refFn=${el => { polja.current.dodeljen = el; }} />
    ${clani.napaka ? html`<p class="opomba">Članov razdelka ni bilo mogoče naložiti. Podnalogo lahko dodaš brez nosilca.</p>` : null}
    <p class="napaka-besedilo" role="alert">${napaka}</p>
    <p class="opomba dp-dodano-sporocilo" role="status">${dodano}</p>
    <div class="dp-ukrepi">
      <button type="submit" class="gumb gumb-sekundarni" disabled=${tece}>${tece ? "Dodajam …" : "Dodaj podnalogo"}</button>
      <button type="button" class="gumb gumb-tih" onClick=${zapri}>Zapri</button>
    </div>
  </form>`;
}

/* ---------- izbira prioritete (avtor ali vodja): napaka ostane v listu ---------- */
function IzbiraPrioritete({ odprt, zapri, trenutna, izberi }) {
  const [tece, setTece] = useState(false);
  const [napaka, setNapaka] = useState("");
  useEffect(() => { if (odprt) { setNapaka(""); setTece(false); } }, [odprt]);
  async function izberiP(p) {
    if (p === trenutna) return zapri();
    setTece(true); setNapaka("");
    try { await izberi(p); } catch (e) { setNapaka(sporocilo(e)); }
    setTece(false);
  }
  return html`<${List} odprt=${odprt} zapri=${zapri} naslov="Prioriteta">
    ${PRIORITETE.map(p => html`<button type="button" key=${p} class=${"izbira-vloge" + (p === trenutna ? " izbrana" : "")} aria-pressed=${p === trenutna} disabled=${tece} onClick=${() => izberiP(p)}>
      <span class="kv-besedilo"><strong>${imePrioritete(p)}</strong><span>${OPISI_PRIORITET[p]}</span></span>
      <${Ikona} ime=${p === trenutna ? "circle-check" : "circle"} velikost=${20} razred=${p === trenutna ? "modra" : "utisano"} /></button>`)}
    <p class="napaka-besedilo" role="alert">${napaka}</p>
  <//>`;
}

/* ---------- izbira nosilcev (vec oseb): clani razdelka se nalozijo sele ob odprtju; Shrani poslje cel nov seznam ---------- */
function IzbiraDodeljenega({ odprt, zapri, razdelek, trenutni, izberi }) {
  const [s, setS] = useState({ nalaga: true, napaka: null, clani: [] });
  const [izbrani, setIzbrani] = useState([]);
  const [tece, setTece] = useState(false);
  const [napaka, setNapaka] = useState("");
  const polje = useRef(null);
  const gen = useRef(0);   // zamujen odgovor prejsnjega odpiranja ne sme posegati v novo
  useEffect(() => {
    gen.current++;
    if (!odprt) return undefined;
    let zivo = true;
    setS({ nalaga: true, napaka: null, clani: [] }); setIzbrani(trenutni.filter(u => u.user_id != null).map(u => String(u.user_id))); setNapaka(""); setTece(false);
    send(`/workspace/sections/${idPoti(razdelek)}`)
      .then(r => { if (zivo) setS({ nalaga: false, napaka: null, clani: Array.isArray(r && r.members) ? r.members : [] }); })
      .catch(e => { if (zivo) setS({ nalaga: false, napaka: e, clani: [] }); });
    return () => { zivo = false; };
  }, [odprt, razdelek]);
  /* Sedanji nosilec, ki ni (vec) med clani, ostane na seznamu, da ga shranjevanje ne odstrani brez vednosti uporabnika. */
  const clani = [...s.clani, ...trenutni.filter(u => u.user_id != null && !s.clani.some(c => String(c.user_id) === String(u.user_id))).map(u => ({ ...u, brezDostopa: true }))];
  async function shrani() {
    const g = gen.current;
    setTece(true); setNapaka("");
    try { await izberi(izbrani); }
    catch (e) { if (g === gen.current) { setNapaka(sporocilo(e)); if (polje.current && /assignee_user_ids|assignee_user_id/.test(String(e && e.raw))) polje.current.focus(); } }
    if (g === gen.current) setTece(false);
  }
  return html`<${List} odprt=${odprt} zapri=${zapri} naslov="Dodeli">
    ${s.nalaga ? html`<${Nalaganje} />` : null}
    ${s.napaka ? html`<${Napaka} besedilo=${sporocilo(s.napaka)} />` : null}
    ${!s.nalaga && !s.napaka ? html`<${IzbiraOseb} oznaka="Nosilci naloge" clani=${clani} izbrani=${izbrani} ob=${setIzbrani} refFn=${el => { polje.current = el; }} />
      <p class="napaka-besedilo" role="alert">${napaka}</p>
      <button type="button" class="gumb gumb-glavni polna" disabled=${tece} onClick=${shrani}>${tece ? "Shranjujem …" : "Shrani"}</button>
      <button type="button" class="gumb gumb-sekundarni polna" onClick=${zapri}>Prekliči</button>` : null}
  <//>`;
}

/* ---------- objave ---------- */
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

function Objava({ objava: p, lahkoBrise, brisi }) {
  const avtor = ime(p.author);
  const cas = napisCasa(p.created_at);
  if (p.kind === "status") {
    // Pogodba (outly-backend#456): meta = { field:"status", from, to } ali { field:"assignee", from, to (uporabnisko ime | null), from_user_id, to_user_id }; od #466 ena objava na osebo (dodan: from=null, odstranjen: to=null).
    const m = p.meta || {};
    let vrstica;
    if (m.field === "status" && STATUSI.includes(m.to)) vrstica = `${avtor} je premaknil(-a) nalogo v: ${imeStatusa(m.to)}`;
    else if (m.field === "priority" && PRIORITETE.includes(m.from) && PRIORITETE.includes(m.to)) vrstica = `Prioriteta: ${imePrioritete(m.from)} → ${imePrioritete(m.to)} · ${avtor}`;
    else if (m.field === "assignee") {
      /* Smer doloca id (izbrisan racun ima id, ime je null); brez id-jev (star zapis) odloca ime. */
      const imaTo = m.to_user_id != null || !!m.to, imaFrom = m.from_user_id != null || !!m.from;
      const kdo = u => (u ? "@" + u : "izbrisanega uporabnika");
      vrstica = imaTo ? `${avtor} je nalogo dodelil(-a): ${kdo(m.to)}` : imaFrom ? `${avtor} je odstranil(-a) ${kdo(m.from)}` : `${avtor} je odstranil(-a) dodeljenega`;
    }
    else vrstica = `${avtor} je posodobil(-a) nalogo`;
    return html`<div class="dp-sistem"><${Ikona} ime="refresh-cw" velikost=${13} /><span>${vrstica}</span><time dateTime=${p.created_at}>${cas}</time>
      ${lahkoBrise ? html`<button type="button" class="dp-brisi" onClick=${brisi} aria-label="Izbriši sistemsko objavo"><${Ikona} ime="trash" velikost=${16} /></button>` : null}</div>`;
  }
  const vrsta = p.kind === "note" ? "opomba" : p.kind === "submission" ? "oddaja" : "komentar";
  return html`<article class=${"dp-objava dp-" + vrsta}>
    ${p.kind === "note" ? html`<p class="dp-oznaka-objave"><${Ikona} ime="flag" velikost=${14} />Opomba vodje · ${avtor}</p>`
      : p.kind === "submission" ? html`<p class="dp-oznaka-objave"><${Ikona} ime="check" velikost=${14} />Oddano delo</p>` : null}
    <header class="dp-objava-glava">
      <strong>${avtor}</strong>
      ${p.author_level === "lead" && p.kind !== "note" ? html`<span class="oznaka-vloge-cip lastnik">Vodja</span>` : null}
      <time dateTime=${p.created_at}>${cas}</time>
      ${lahkoBrise ? html`<button type="button" class="dp-brisi" onClick=${brisi} aria-label=${"Izbriši objavo uporabnika " + avtor}><${Ikona} ime="trash" velikost=${16} /></button>` : null}
    </header>
    ${p.body ? html`<p class="dp-besedilo">${p.body}</p>` : null}
    <${Priloge} objava=${p} />
  </article>`;
}

/* ---------- sestavljalnik: komentar / oddaja dela / opomba vodje ---------- */
function Sestavljalnik({ idNaloge, lahkoOpomba, ob }) {
  const [vrsta, setVrsta] = useState("comment");
  const [besedilo, setBesedilo] = useState("");
  const [povezave, setPovezave] = useState([]);
  const [novaPovezava, setNovaPovezava] = useState("");
  const [slike, setSlike] = useState([]);
  const [nalagam, setNalagam] = useState(false);
  const [tece, setTece] = useState(false);
  const [napaka, setNapaka] = useState("");
  const polja = useRef({});
  const vnosSlike = useRef(null);
  const vrste = [["comment", "Komentar"], ["submission", "Oddaj delo"], ...(lahkoOpomba ? [["note", "Opomba"]] : [])];
  useEffect(() => { if (!lahkoOpomba && vrsta === "note") setVrsta("comment"); }, [lahkoOpomba]);
  const fokus = k => { const el = polja.current[k]; if (el) el.focus(); };

  function dodajPovezavo() {
    let v = novaPovezava.trim();
    if (!v) return;
    if (!/^[a-z][a-z0-9+.-]*:/i.test(v)) v = "https://" + v;   // "example.com" -> https://example.com; druge sheme pade varnaPovezava
    const h = varnaPovezava(v);
    if (!h || h.length > 500) { setNapaka("Vnesi povezavo, ki se začne s http:// ali https://."); return fokus("povezava"); }
    if (povezave.length >= NAJVEC_POVEZAV) { setNapaka(`Dodaš lahko največ ${NAJVEC_POVEZAV} povezav.`); return fokus("povezava"); }
    if (!povezave.includes(h)) setPovezave([...povezave, h]);
    setNovaPovezava(""); setNapaka("");
  }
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
    const b = besedilo.trim();
    if (!b && !povezave.length && !slike.length) { setNapaka("Napiši kaj ali dodaj povezavo ali sliko."); return fokus("besedilo"); }
    setTece(true); setNapaka("");
    const telo = { kind: vrsta };
    if (b) telo.body = b;
    if (povezave.length) telo.links = povezave;
    if (slike.length) telo.images = slike;
    try {
      const r = await send(`/workspace/tasks/${idPoti(idNaloge)}/posts`, { method: "POST", body: telo });
      setBesedilo(""); setPovezave([]); setSlike([]); setNovaPovezava("");
      ob(r && r.post ? r.post : null);
    } catch (e) { setNapaka(sporocilo(e)); fokus("besedilo"); }
    setTece(false);
  }
  const opisVrste = vrsta === "note" ? "Tvoja opomba je vsem v tem razdelku prikazana izpostavljeno."
    : vrsta === "submission" ? "Pokaži, kaj si naredil(-a): opiši in dodaj povezave ali slike." : "";
  return html`<form class="dp-sestavljalnik" onSubmit=${poslji} noValidate>
    <h2 class="dp-h2">Dodaj k tej nalogi</h2>
    <div class="dp-vrste" role="group" aria-label="Vrsta objave">
      ${vrste.map(([k, n]) => html`<button type="button" key=${k} class="dp-izbira" aria-pressed=${vrsta === k} onClick=${() => setVrsta(k)}>${n}</button>`)}
    </div>
    ${opisVrste ? html`<p class="opomba">${opisVrste}</p>` : null}
    <label class="polje-oznaceno">Sporočilo
      <textarea maxlength="5000" value=${besedilo} ref=${el => { polja.current.besedilo = el; }} onInput=${e => setBesedilo(e.target.value)}></textarea></label>

    <div class="dp-skupina">
      <label class="polje-oznaceno">Dodaj povezavo
        <span class="dp-vrstica-vnosa">
          <input type="url" inputmode="url" autocapitalize="off" autocomplete="off" spellcheck="false" value=${novaPovezava} maxlength="500"
            ref=${el => { polja.current.povezava = el; }} onInput=${e => setNovaPovezava(e.target.value)}
            onKeyDown=${e => { if (e.key === "Enter") { e.preventDefault(); dodajPovezavo(); } }} />
          <button type="button" class="gumb gumb-sekundarni majhen" onClick=${dodajPovezavo} disabled=${povezave.length >= NAJVEC_POVEZAV}>Dodaj</button>
        </span></label>
      ${povezave.length ? html`<ul class="dp-dodano">${povezave.map(h => html`<li key=${h}>
        <span class="dp-dodano-besedilo">${domena(h)}</span>
        <button type="button" class="dp-brisi" aria-label=${"Odstrani povezavo " + domena(h)} onClick=${() => setPovezave(povezave.filter(x => x !== h))}><${Ikona} ime="x" velikost=${16} /></button></li>`)}</ul>` : null}
    </div>

    <div class="dp-skupina">
      <input type="file" accept="image/*" multiple hidden ref=${vnosSlike} onChange=${izberiSliko} />
      <button type="button" class="gumb gumb-sekundarni majhen dp-gumb-slika" disabled=${nalagam || slike.length >= NAJVEC_SLIK} onClick=${() => vnosSlike.current && vnosSlike.current.click()}>
        ${nalagam ? html`<span class="vrtavka majhna"></span>` : html`<${Ikona} ime="image" velikost=${16} />`} ${nalagam ? "Nalagam …" : "Dodaj sliko"}</button>
      ${slike.length ? html`<ul class="dp-slike dp-slike-dodane">${slike.map((h, i) => html`<li key=${h}>
        <img src=${manjsa(h, 300)} alt=${"Priložena slika " + (i + 1)} />
        <button type="button" class="dp-brisi dp-brisi-slika" aria-label=${"Odstrani sliko " + (i + 1)} onClick=${() => setSlike(slike.filter(x => x !== h))}><${Ikona} ime="x" velikost=${16} /></button></li>`)}</ul>` : null}
    </div>

    <p class="napaka-besedilo" role="alert">${napaka}</p>
    <button type="submit" class="gumb gumb-glavni polna" disabled=${tece || nalagam}>${tece ? "Pošiljam …" : "Objavi"}</button>
  </form>`;
}
