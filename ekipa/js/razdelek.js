/* Seznam razdelkov, Moje naloge, razdelek (telefon: filtri + seznam; racunalnik: kanban s 4 stolpci) in obrazec naloge.
   Besedilo iz podatkov je vedno besedilo/atribut v htm predlogi; white-space: pre-wrap (brez markdowna). */
import { html, useEffect, useRef, useState } from "./lib.js";
import { send, sporocilo, polje as poljeNapake } from "./api.js";
import { Ikona, Nalaganje, Napaka, List } from "./ui.js";
import { STATUSI, imeStatusa, ime, idPoti, napisRoka, jePretecen, useKlic } from "./delo.js";

export const mnozina = (n, ena, dve, vec) => (n % 100 === 1 ? ena : n % 100 === 2 ? dve : n % 100 === 3 || n % 100 === 4 ? vec[0] : vec[1]);

export function Glava({ naslov, nazaj, desno }) {
  return html`<header class="glava">
    ${nazaj ? html`<a class="krog-gumb" href=${nazaj} aria-label="Nazaj"><${Ikona} ime="chevron-left" velikost=${22} /></a>` : null}
    ${naslov ? html`<h1 class="glava-naslov">${naslov}</h1>` : null}${desno || null}
  </header>`;
}

/** Vrstica naloge (telefon) / kartica (kanban, s izbiro statusa). */
export function KarticaNaloge({ naloga: n, razdelek, spremeniStatus, kanban = false }) {
  const pretecen = jePretecen(n.due_date, n.status);
  const objav = Number(n.posts_count) || 0;
  const [tece, setTece] = useState(false);
  return html`<div class=${"dp-naloga" + (n.has_note ? " ima-opombo" : "")}>
    <a class="dp-naloga-povezava" href=${"#/naloga/" + idPoti(n.id)}>
      <strong class="dp-naslov-naloge">${n.title}</strong>
      <span class="dp-meta">
        ${kanban ? null : html`<span class=${"dp-status dp-status-" + n.status}>${imeStatusa(n.status)}</span>`}
        ${n.has_note ? html`<span class="dp-znacka-opombe"><${Ikona} ime="flag" velikost=${12} />Opomba vodje</span>` : null}
        ${razdelek ? html`<span>${razdelek}</span>` : null}
        <span>${n.assignee ? ime(n.assignee) : "Nedodeljeno"}</span>
        ${n.due_date ? html`<span class=${pretecen ? "dp-pretecen" : ""}>${pretecen ? "Zamuja · " : "Rok "}${napisRoka(n.due_date)}</span>` : null}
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

export function Domov({ razdelki, sirok }) {
  const n = razdelki.reduce((a, r) => a + (Number(r.my_open) || 0), 0);
  useEffect(() => { if (sirok && razdelki.length) location.replace("#/razdelek/" + idPoti(razdelki[0].id)); }, [sirok, razdelki.length]);
  return html`<div class="zaslon">
    <${Glava} naslov="Delovni prostor" />
    ${razdelki.length ? html`<a class="dp-moje" href="#/moje">
      <${Ikona} ime="circle-check" velikost=${20} />
      <span class="kv-besedilo"><strong>Moje naloge</strong><span>${n ? `Odprtih nalog, dodeljenih tebi: ${n}` : "Trenutno ti ni dodeljeno nič."}</span></span>
      <${Ikona} ime="chevron-right" velikost=${16} razred="utisano" />
    </a>` : null}
    <${SeznamRazdelkov} razdelki=${razdelki} />
    ${!razdelki.length ? html`<div class="prazno"><strong>Do nobenega razdelka še nimaš dostopa.</strong><span>Dostop ureja administrator.</span></div>` : null}
  </div>`;
}

/* ---------- moje naloge ---------- */
export function MojeNaloge() {
  const [s, znova] = useKlic(() => send("/workspace/mine"), []);
  const naloge = s.podatki && Array.isArray(s.podatki.tasks) ? s.podatki.tasks : [];
  return html`<div class="zaslon">
    <${Glava} naslov="Moje naloge" nazaj="#/" />
    ${s.nalaga && !s.podatki ? html`<${Nalaganje} />` : null}
    ${s.napaka && !s.podatki ? html`<${Napaka} besedilo=${sporocilo(s.napaka)} znova=${znova} />` : null}
    ${s.podatki ? (naloge.length ? html`<ul class="dp-seznam">${naloge.map(n => html`<li key=${n.id}><${KarticaNaloge} naloga=${n} razdelek=${n.section_name} /></li>`)}</ul>`
      : html`<div class="prazno"><strong>Trenutno ti ni dodeljeno nič.</strong><span>Tu se bodo pokazale odprte naloge, dodeljene tebi.</span></div>`) : null}
  </div>`;
}

/* ---------- razdelek ---------- */
export function Razdelek({ id, sirok, osvezi }) {
  const [s, znova, nastavi] = useKlic(() => send(`/workspace/sections/${idPoti(id)}`), [id]);
  const [filter, setFilter] = useState("all");
  const [odprto, setOdprto] = useState(false);
  const [nova, setNova] = useState(false);
  const [napakaStatusa, setNapakaStatusa] = useState("");
  const d = s.podatki;
  const razdelek = d && d.section;
  const naloge = d && Array.isArray(d.tasks) ? d.tasks : [];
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
    ? html`<div class="prazno"><strong>To ni več na voljo.</strong><a class="gumb-siv" href="#/">Nazaj</a></div>`
    : html`<${Napaka} besedilo=${s.napaka ? sporocilo(s.napaka) : ""} znova=${znova} />`}</div>`;

  return html`<div class=${"zaslon" + (sirok ? " siroko" : "")}>
    <${Glava} nazaj=${sirok ? null : "#/"} naslov=${razdelek.name} desno=${razdelek.level === "lead" ? html`<span class="oznaka-vloge-cip lastnik">Vodja</span>` : null} />
    <section class="dp-o-razdelku">
      <button type="button" class="dp-zlozi" aria-expanded=${odprto} aria-controls="dp-o-razdelku" onClick=${() => setOdprto(!odprto)}>
        <span>O tem razdelku</span><${Ikona} ime=${odprto ? "chevron-down" : "chevron-right"} velikost=${18} razred="utisano" /></button>
      <div id="dp-o-razdelku" class="dp-o-vsebina" hidden=${!odprto}>
        ${razdelek.description ? html`<p class="dp-besedilo">${razdelek.description}</p>` : null}
        ${nacela.length ? html`<h2 class="podnaslov-sekcije">Načela</h2><ul class="dp-nacela">${nacela.map((x, i) => html`<li key=${i}>${x}</li>`)}</ul>` : null}
        ${!razdelek.description && !nacela.length ? html`<p class="utisano">Opisa še ni.</p>` : null}
      </div>
    </section>
    <div class="dp-vrstica-ukrepov">
      <button type="button" class="gumb-glavni" onClick=${() => setNova(true)}><${Ikona} ime="plus" velikost=${18} /> Nova naloga</button>
    </div>
    ${sirok ? null : html`<div class="dp-filtri" role="group" aria-label="Filter po statusu">
      <button type="button" class="dp-filter" aria-pressed=${filter === "all"} onClick=${() => setFilter("all")}>Vse <b>${naloge.length}</b></button>
      ${STATUSI.map(k => html`<button type="button" key=${k} class="dp-filter" aria-pressed=${filter === k} onClick=${() => setFilter(k)}>${imeStatusa(k)} <b>${stevila[k]}</b></button>`)}
    </div>`}
    ${s.napaka || napakaStatusa ? html`<p class="napaka-besedilo" role="alert">${napakaStatusa || sporocilo(s.napaka)}</p>` : null}
    ${sirok
      ? html`<div class="dp-kanban">${STATUSI.map(k => html`<section key=${k} class="dp-stolpec" aria-label=${imeStatusa(k)}>
          <h2>${imeStatusa(k)} <b>${stevila[k]}</b></h2>
          <ul class="dp-seznam">${naloge.filter(n => n.status === k).map(n => html`<li key=${n.id}><${KarticaNaloge} kanban naloga=${n} spremeniStatus=${spremeniStatus} /></li>`)}</ul>
        </section>`)}</div>`
      : prikaz.length ? html`<ul class="dp-seznam">${prikaz.map(n => html`<li key=${n.id}><${KarticaNaloge} naloga=${n} /></li>`)}</ul>`
        : html`<div class="prazno"><strong>${naloge.length ? "Ni nalog s tem statusom." : "Nalog še ni."}</strong>${naloge.length ? null : html`<span>Ustvari prvo nalogo za ta razdelek.</span>`}</div>`}
    <${ObrazecNaloge} odprt=${nova} zapri=${() => setNova(false)} nacin="nova" razdelek=${razdelek.id} clani=${clani}
      ob=${n => { setNova(false); osvezi(); if (n && n.id != null) nastavi(z => z && ({ ...z, tasks: [n, ...(Array.isArray(z.tasks) ? z.tasks : [])] })); else znova(); }} />
  </div>`;
}

/* ---------- obrazec naloge (nova: naslov, opis, dodeli, rok, status; urejanje: naslov, opis, rok) ---------- */
export function ObrazecNaloge({ odprt, zapri, nacin, razdelek, clani = [], naloga, ob }) {
  const uredi = nacin === "uredi";
  const [naslov, setNaslov] = useState("");
  const [opis, setOpis] = useState("");
  const [dodeljen, setDodeljen] = useState("");
  const [rok, setRok] = useState("");
  const [status, setStatus] = useState("todo");
  const [tece, setTece] = useState(false);
  const [napaka, setNapaka] = useState("");
  const polja = useRef({});
  useEffect(() => {
    if (!odprt) return;
    setNaslov(uredi ? naloga.title || "" : ""); setOpis(uredi ? naloga.body || "" : "");
    setRok(uredi ? String(naloga.due_date || "").slice(0, 10) : ""); setDodeljen(""); setStatus("todo"); setNapaka(""); setTece(false);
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
        const r = await send(`/workspace/sections/${idPoti(razdelek)}/tasks`, { method: "POST", body });
        ob(r && r.task ? { assignee: null, posts_count: 0, has_note: false, ...r.task } : null);
      }
    } catch (e) {
      setNapaka(sporocilo(e)); setTece(false);
      fokus(({ title: "title", body: "body", due_date: "rok", assignee_user_id: "dodeljen", status: "status" })[poljeNapake(e)] || "title");
    }
  }
  return html`<${List} odprt=${odprt} zapri=${zapri} naslov=${uredi ? "Uredi nalogo" : "Nova naloga"}>
    <form class="obrazec" onSubmit=${poslji} noValidate>
      <label class="polje-oznaceno">Naslov
        <input type="text" maxlength="200" value=${naslov} ref=${el => { polja.current.title = el; }} onInput=${e => setNaslov(e.target.value)} autocomplete="off" /></label>
      <label class="polje-oznaceno">Opis
        <textarea maxlength="5000" value=${opis} ref=${el => { polja.current.body = el; }} onInput=${e => setOpis(e.target.value)}></textarea></label>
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
      <button type="submit" class="gumb-glavni" disabled=${tece}>${tece ? "Shranjujem …" : uredi ? "Shrani" : "Ustvari nalogo"}</button>
    </form>
  <//>`;
}
