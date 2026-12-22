/* Seznam razdelkov, Moje naloge, razdelek (telefon: filtri + seznam; racunalnik: kanban s 4 stolpci) in obrazec naloge.
   Besedilo iz podatkov je vedno besedilo/atribut v htm predlogi; white-space: pre-wrap (brez markdowna). */
import { html, useEffect, useRef, useState } from "./lib.js";
import { send, sporocilo, polje as poljeNapake } from "./api.js";
import { Ikona, Nalaganje, Napaka, List, Prazno, ZnackaPrioritete, Napredek, PoljePrioritete } from "./ui.js";
import { STATUSI, imeStatusa, ime, idPoti, napisRoka, jePretecen, useKlic, prioriteta, poPrioriteti, napredek, nadrejena } from "./delo.js";

export const mnozina = (n, ena, dve, vec) => (n % 100 === 1 ? ena : n % 100 === 2 ? dve : n % 100 === 3 || n % 100 === 4 ? vec[0] : vec[1]);

export function Glava({ naslov, nazaj, desno }) {
  return html`<header class="glava">
    ${nazaj ? html`<a class="krog-gumb" href=${nazaj} aria-label="Nazaj"><${Ikona} ime="chevron-left" velikost=${22} /></a>` : null}
    ${naslov ? html`<h1 class="glava-naslov">${naslov}</h1>` : null}${desno || null}
  </header>`;
}

/** Vrstica naloge (telefon) / kartica (kanban, s izbiro statusa): prioriteta, napredek podnalog, rok, dodeljeni.
    Podnaloga (Moje naloge) ima nad naslovom ime glavne naloge. Star backend brez polj: prioriteta Normalna, brez napredka. */
export function KarticaNaloge({ naloga: n, razdelek, spremeniStatus, kanban = false }) {
  const pretecen = jePretecen(n.due_date, n.status);
  const objav = Number(n.posts_count) || 0;
  const [tece, setTece] = useState(false);
  const glavna = nadrejena(n);
  const { skupaj, narejeno } = napredek(n);
  return html`<div class=${"dp-naloga" + (n.has_note ? " ima-opombo" : "") + (prioriteta(n) === "urgent" ? " je-nujno" : "")}>
    <a class="dp-naloga-povezava" href=${"#/naloga/" + idPoti(n.id)}>
      ${glavna ? html`<span class="dp-nadrejena"><${Ikona} ime="corner-down-right" velikost=${14} /><span class="skrito">Podnaloga naloge: </span><span class="dp-nadrejena-ime">${glavna.title}</span></span>` : null}
      <span class="dp-naloga-vrh"><strong class="dp-naslov-naloge">${n.title}</strong><${ZnackaPrioritete} naloga=${n} /></span>
      <${Napredek} skupaj=${skupaj} narejeno=${narejeno} />
      <span class="dp-meta">
        ${kanban ? null : html`<span class=${"dp-status dp-status-" + n.status}>${imeStatusa(n.status)}</span>`}
        ${n.has_note ? html`<span class="dp-znacka-opombe"><${Ikona} ime="flag" velikost=${12} />Opomba vodje</span>` : null}
        ${razdelek ? html`<span>${razdelek}</span>` : null}
        <span class="dp-meta-vrstica"><${Ikona} ime="user" velikost=${13} />${n.assignee ? ime(n.assignee) : "Nedodeljeno"}</span>
        ${n.due_date ? html`<span class=${"dp-meta-vrstica" + (pretecen ? " dp-pretecen" : "")}><${Ikona} ime="calendar" velikost=${13} />${pretecen ? "Zamuja · " : "Rok "}${napisRoka(n.due_date)}</span>` : null}
        ${objav ? html`<span>${objav} ${mnozina(objav, "objava", "objavi", ["objave", "objav"])}</span>` : null}
      </span>
    </a>
    ${spremeniStatus ? html`<label class="dp-na-kartici">
      <span class="skrito">Status naloge ${n.title}</span>
      <select value=${n.status} disabled=${tece} onChange=${async e => { setTece(true); await spremeniStatus(n, e.target.value); setTece(false); }}>
        ${STATUSI.map(k => html`<option key=${k} value=${k}>${imeStatusa(k)}</option>`)}
      </select></label>` : null}
  </div>`;
}

/* ---------- domov: razdelki ---------- */
export function SeznamRazdelkov({ razdelki, aktivni }) {
  return html`<ul class="dp-seznam" aria-label="Razdelki">
    ${razdelki.map(r => {
      const c = r.counts || {}, moje = Number(r.my_open) || 0;
      return html`<li key=${r.id}><a class=${"dp-razdelek" + (String(r.id) === aktivni ? " aktiven" : "")} href=${"#/razdelek/" + idPoti(r.id)} aria-current=${String(r.id) === aktivni ? "page" : null}>
        <span class="dp-razdelek-glava"><strong>${r.name}</strong>${r.level === "lead" ? html`<span class="oznaka-vloge-cip lastnik">Vodja</span>` : null}</span>
        ${r.description ? html`<span class="dp-opis-kratek">${r.description}</span>` : null}
        <span class="dp-stevci">${STATUSI.map(k => html`<span key=${k} class="dp-stevec"><b>${Number(c[k]) || 0}</b> ${imeStatusa(k)}</span>`)}</span>
        ${moje ? html`<span class="dp-moje-odprte">Tebi dodeljeno: ${moje}</span>` : null}
      </a></li>`;
    })}
  </ul>`;
}

export function Domov({ razdelki, sirok, obvestila }) {
  const n = razdelki.reduce((a, r) => a + (Number(r.my_open) || 0), 0);
  useEffect(() => { if (sirok && razdelki.length) location.replace("#/razdelek/" + idPoti(razdelki[0].id)); }, [sirok, razdelki.length]);
  return html`<div class="zaslon">
    <${Glava} naslov="Delovni prostor" />
    ${razdelki.length ? html`<a class="dp-moje" href="#/moje">
      <span class="ikona-krog"><${Ikona} ime="circle-check" velikost=${20} /></span>
      <span class="kv-besedilo"><strong>Moje naloge</strong><span>${n ? `Odprtih nalog in podnalog, dodeljenih tebi: ${n}` : "Trenutno ti ni dodeljeno nič."}</span></span>
      <${Ikona} ime="chevron-right" velikost=${16} razred="utisano" />
    </a>` : null}
    ${obvestila || null}
    <${SeznamRazdelkov} razdelki=${razdelki} />
    ${!razdelki.length ? html`<${Prazno} ikona="list-checks" naslov="Do nobenega razdelka še nimaš dostopa." besedilo="Dostop do razdelkov ti nastavi administrator. Ko ga dobiš, se tu pokažejo razdelki in njihove naloge." />` : null}
  </div>`;
}

/* ---------- moje naloge ---------- */
export function MojeNaloge() {
  const [s, znova] = useKlic(() => send("/workspace/mine"), []);
  const naloge = s.podatki && Array.isArray(s.podatki.tasks) ? poPrioriteti(s.podatki.tasks) : [];
  return html`<div class="zaslon">
    <${Glava} naslov="Moje naloge" nazaj="#/" />
    ${s.nalaga && !s.podatki ? html`<${Nalaganje} />` : null}
    ${s.napaka && !s.podatki ? html`<${Napaka} besedilo=${sporocilo(s.napaka)} znova=${znova} />` : null}
    ${s.podatki ? (naloge.length ? html`<p class="opomba">Odprte naloge in podnaloge, dodeljene tebi. Najprej tiste z višjo prioriteto.</p>
        <ul class="dp-seznam">${naloge.map(n => html`<li key=${n.id}><${KarticaNaloge} naloga=${n} razdelek=${n.section_name} /></li>`)}</ul>`
      : html`<${Prazno} ikona="circle-check" naslov="Trenutno ti ni dodeljeno nič." besedilo="Ko ti vodja ali sodelavec dodeli nalogo ali podnalogo, se pokaže tukaj. Lahko pa sam ustvariš nalogo v enem od razdelkov.">
          <a class="gumb gumb-sekundarni" href="#/">Odpri razdelke</a><//>`) : null}
  </div>`;
}

/* ---------- razdelek: GLAVNE naloge (podnaloge so v podrobnosti glavne) ---------- */
export function Razdelek({ id, sirok, osvezi }) {
  const [s, znova, nastavi] = useKlic(() => send(`/workspace/sections/${idPoti(id)}`), [id]);
  const [filter, setFilter] = useState("all");
  const [odprto, setOdprto] = useState(false);
  const [nova, setNova] = useState(false);
  const [napakaStatusa, setNapakaStatusa] = useState("");
  const d = s.podatki;
  const razdelek = d && d.section;
  /* Pogodba #461: GET sections vrne samo glavne naloge. Star backend lahko vrne tudi podnaloge - te tu ne kazemo. */
  const naloge = d && Array.isArray(d.tasks) ? d.tasks.filter(n => n.parent_task_id == null) : [];
  const clani = d && Array.isArray(d.members) ? d.members : [];
  const stevila = Object.fromEntries(STATUSI.map(k => [k, naloge.filter(n => n.status === k).length]));
  const nacela = razdelek && razdelek.principles ? String(razdelek.principles).split(/\r?\n/).map(x => x.trim()).filter(Boolean) : [];
  const prikaz = naloge.filter(n => filter === "all" || n.status === filter)
    .map((n, i) => [n, i]).sort((a, b) => (a[0].status === "done") - (b[0].status === "done") || a[1] - b[1]).map(x => x[0]);

  async function spremeniStatus(n, status) {
    setNapakaStatusa("");
    try {
      await send(`/workspace/tasks/${idPoti(n.id)}`, { method: "PATCH", body: { status } });
      nastavi(z => z && ({ ...z, tasks: (Array.isArray(z.tasks) ? z.tasks : []).map(x => (x.id === n.id ? { ...x, status } : x)) }));
      osvezi();
    } catch (e) { setNapakaStatusa(sporocilo(e)); znova(); }
  }

  if (s.nalaga && !d) return html`<div class="zaslon"><${Glava} nazaj="#/" /><${Nalaganje} /></div>`;
  if (!d) return html`<div class="zaslon"><${Glava} nazaj="#/" />${s.napaka && s.napaka.status === 404
    ? html`<${Prazno} naslov="To ni več na voljo." besedilo="Razdelek je bil odstranjen ali nimaš več dostopa."><a class="gumb gumb-sekundarni" href="#/">Nazaj</a><//>`
    : html`<${Napaka} besedilo=${s.napaka ? sporocilo(s.napaka) : ""} znova=${znova} />`}</div>`;

  const gumbNova = html`<button type="button" class=${"gumb gumb-glavni" + (sirok ? "" : " polna")} onClick=${() => setNova(true)}><${Ikona} ime="plus" velikost=${18} /> Nova naloga</button>`;
  const lead = razdelek.level === "lead" ? html`<span class="oznaka-vloge-cip lastnik">Vodja</span>` : null;

  return html`<div class=${"zaslon" + (sirok ? " siroko" : "")}>
    <${Glava} nazaj=${sirok ? null : "#/"} naslov=${razdelek.name} desno=${html`${lead}${sirok ? gumbNova : null}`} />
    <section class="dp-o-razdelku">
      <button type="button" class="dp-zlozi" aria-expanded=${odprto} aria-controls="dp-o-razdelku" onClick=${() => setOdprto(!odprto)}>
        <span>O tem razdelku</span><${Ikona} ime=${odprto ? "chevron-down" : "chevron-right"} velikost=${18} razred="utisano" /></button>
      <div id="dp-o-razdelku" class="dp-o-vsebina" hidden=${!odprto}>
        ${razdelek.description ? html`<p class="dp-besedilo">${razdelek.description}</p>` : null}
        ${nacela.length ? html`<h2 class="podnaslov-sekcije">Načela</h2><ul class="dp-nacela">${nacela.map((x, i) => html`<li key=${i}>${x}</li>`)}</ul>` : null}
        ${!razdelek.description && !nacela.length ? html`<p class="utisano">Opisa še ni.</p>` : null}
      </div>
    </section>
    ${sirok ? null : html`<div class="dp-vrstica-ukrepov">${gumbNova}</div>`}
    ${sirok ? null : html`<div class="dp-filtri" role="group" aria-label="Filter po statusu">
      <button type="button" class="dp-filter" aria-pressed=${filter === "all"} onClick=${() => setFilter("all")}>Vse <b>${naloge.length}</b></button>
      ${STATUSI.map(k => html`<button type="button" key=${k} class="dp-filter" aria-pressed=${filter === k} onClick=${() => setFilter(k)}>${imeStatusa(k)} <b>${stevila[k]}</b></button>`)}
    </div>`}
    ${s.napaka || napakaStatusa ? html`<p class="napaka-besedilo" role="alert">${napakaStatusa || sporocilo(s.napaka)}</p>` : null}
    ${!naloge.length ? html`<${Prazno} ikona="list-checks" naslov="V tem razdelku še ni nalog."
        besedilo="Ustvari glavno nalogo, na primer dogodek ali projekt. V njej jo razdeliš na podnaloge, vsaki določiš nosilca, rok in prioriteto, glavna naloga pa kaže napredek.">
        <button type="button" class="gumb gumb-sekundarni" onClick=${() => setNova(true)}><${Ikona} ime="plus" velikost=${18} /> Ustvari prvo nalogo</button><//>`
      : sirok
      ? html`<div class="dp-kanban">${STATUSI.map(k => html`<section key=${k} class="dp-stolpec" aria-label=${imeStatusa(k)}>
          <h2>${imeStatusa(k)} <b>${stevila[k]}</b></h2>
          ${stevila[k] ? html`<ul class="dp-seznam">${naloge.filter(n => n.status === k).map(n => html`<li key=${n.id}><${KarticaNaloge} kanban naloga=${n} spremeniStatus=${spremeniStatus} /></li>`)}</ul>`
            : html`<p class="dp-stolpec-prazen">Ni nalog</p>`}
        </section>`)}</div>`
      : prikaz.length ? html`<ul class="dp-seznam">${prikaz.map(n => html`<li key=${n.id}><${KarticaNaloge} naloga=${n} /></li>`)}</ul>`
        : html`<${Prazno} ikona="inbox" naslov="Ni nalog s tem statusom." besedilo="Izberi drug status ali pokaži vse naloge v razdelku.">
            <button type="button" class="gumb gumb-sekundarni" onClick=${() => setFilter("all")}>Pokaži vse</button><//>`}
    <${ObrazecNaloge} odprt=${nova} zapri=${() => setNova(false)} nacin="nova" razdelek=${razdelek.id} clani=${clani}
      ob=${n => { setNova(false); osvezi(); if (n && n.id != null) nastavi(z => z && ({ ...z, tasks: [n, ...(Array.isArray(z.tasks) ? z.tasks : [])] })); else znova(); }} />
  </div>`;
}

/* ---------- obrazec naloge (nova: naslov, opis, prioriteta, dodeli, rok, status; urejanje: naslov, opis, rok) ---------- */
export function ObrazecNaloge({ odprt, zapri, nacin, razdelek, clani = [], naloga, ob }) {
  const uredi = nacin === "uredi";
  const podnaloga = uredi && !!naloga && naloga.parent_task_id != null;
  const [naslov, setNaslov] = useState("");
  const [opis, setOpis] = useState("");
  const [dodeljen, setDodeljen] = useState("");
  const [rok, setRok] = useState("");
  const [status, setStatus] = useState("todo");
  const [prio, setPrio] = useState("normal");
  const [tece, setTece] = useState(false);
  const [napaka, setNapaka] = useState("");
  const polja = useRef({});
  useEffect(() => {
    if (!odprt) return;
    setNaslov(uredi ? naloga.title || "" : ""); setOpis(uredi ? naloga.body || "" : "");
    setRok(uredi ? String(naloga.due_date || "").slice(0, 10) : ""); setDodeljen(""); setStatus("todo"); setPrio("normal"); setNapaka(""); setTece(false);
  }, [odprt]);
  const fokus = k => { const el = polja.current[k]; if (el) el.focus(); };
  async function poslji(ev) {
    ev.preventDefault();
    if (tece) return;
    const n = naslov.trim();
    if (!n) { setNapaka("Vnesi naslov (največ 200 znakov)."); return fokus("title"); }
    setTece(true); setNapaka("");
    try {
      if (uredi) {
        const r = await send(`/workspace/tasks/${idPoti(naloga.id)}`, { method: "PATCH", body: { title: n, body: opis.trim(), due_date: rok || null } });
        ob(r && r.task ? r.task : null);
      } else {
        const body = { title: n, status };
        if (opis.trim()) body.body = opis.trim();
        if (dodeljen) body.assignee_user_id = Number(dodeljen);
        if (rok) body.due_date = rok;
        if (prio !== "normal") body.priority = prio;   // privzeto je normal: star backend ne dobi neznanega polja po nepotrebnem
        const r = await send(`/workspace/sections/${idPoti(razdelek)}/tasks`, { method: "POST", body });
        ob(r && r.task ? { assignee: null, posts_count: 0, has_note: false, priority: "normal", parent_task_id: null, ...r.task } : null);
      }
    } catch (e) {
      setNapaka(sporocilo(e)); setTece(false);
      fokus(({ title: "title", body: "body", due_date: "rok", assignee_user_id: "dodeljen", status: "status", priority: "prioriteta" })[poljeNapake(e)] || "title");
    }
  }
  return html`<${List} odprt=${odprt} zapri=${zapri} naslov=${uredi ? (podnaloga ? "Uredi podnalogo" : "Uredi nalogo") : "Nova naloga"}>
    <form class="obrazec" onSubmit=${poslji} noValidate>
      <label class="polje-oznaceno">Naslov
        <input type="text" maxlength="200" value=${naslov} ref=${el => { polja.current.title = el; }} onInput=${e => setNaslov(e.target.value)} autocomplete="off" /></label>
      <label class="polje-oznaceno">Opis
        <textarea maxlength="5000" value=${opis} ref=${el => { polja.current.body = el; }} onInput=${e => setOpis(e.target.value)}></textarea></label>
      ${uredi ? null : html`<${PoljePrioritete} vrednost=${prio} ob=${setPrio} refFn=${el => { polja.current.prioriteta = el; }} />`}
      ${uredi ? null : html`<label class="polje-oznaceno">Dodeli
        <select value=${dodeljen} ref=${el => { polja.current.dodeljen = el; }} onChange=${e => setDodeljen(e.target.value)}>
          <option value="">Nedodeljeno</option>
          ${clani.map(c => html`<option key=${c.user_id} value=${String(c.user_id)}>${ime(c)}</option>`)}
        </select></label>`}
      <label class="polje-oznaceno">Rok
        <input type="date" value=${rok} ref=${el => { polja.current.rok = el; }} onInput=${e => setRok(e.target.value)} /></label>
      ${uredi ? null : html`<label class="polje-oznaceno">Status
        <select value=${status} ref=${el => { polja.current.status = el; }} onChange=${e => setStatus(e.target.value)}>
          ${STATUSI.map(k => html`<option key=${k} value=${k}>${imeStatusa(k)}</option>`)}
        </select></label>`}
      <p class="napaka-besedilo" role="alert">${napaka}</p>
      <button type="submit" class="gumb gumb-glavni polna" disabled=${tece}>${tece ? "Shranjujem …" : uredi ? "Shrani" : "Ustvari nalogo"}</button>
    </form>
  <//>`;
}
