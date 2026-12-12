/* Delovni prostor ekipe Outly (outly-backend#455): seznam razdelkov, moje naloge, razdelek z nalogami in obrazec nove/urejene naloge.
   Vsi podatki gredo v DOM prek htm predloge (besedilo/atribut); besedilo z white-space: pre-wrap (brez markdowna).
   Star backend (brez /workspace) = 404 -> prazno stanje. Dostop in vloge uveljavlja streznik. */
import { html, useEffect, useRef, useState } from "../lib.js";
import { t, tn } from "../i18n.js";
import { send } from "../api.js";
import { prostorSporocilo } from "../napake.js";
import { GlavaNazaj, Ikona, Nalaganje, Napaka, List } from "../ui.js";
import { STATUSI, imeStatusa, ime, idPoti, napisRoka, jePretecen, useKlic } from "../workspace.js";

/* ---------- skupni gradniki ---------- */
function Prazno({ ikona = "file-text", naslov, besedilo, rezerva = "/app/profile" }) {
  return html`<div class="prazno">
    <${Ikona} ime=${ikona} velikost=${34} razred="modra" />
    <strong>${naslov}</strong>
    ${besedilo ? html`<span>${besedilo}</span>` : null}
    <a class="gumb-siv" href=${rezerva}>${t("Back")}</a>
  </div>`;
}

/** Napaka nalaganja: 404 = ni dostopa ali ne obstaja (streznik obstoja ne razkrije), ostalo "Try again". */
function NapakaProstora({ napaka, znova, rezerva }) {
  if (!napaka) return null;
  if (napaka.status === 404) return html`<${Prazno} naslov=${t("This is no longer available.")} rezerva=${rezerva} />`;
  return html`<${Napaka} besedilo=${prostorSporocilo(napaka)} znova=${znova} />`;
}

/** Znacka statusa: besedilo (barva ni edini nosilec pomena). */
export const StatusZnacka = ({ status }) => html`<span class=${"dp-status dp-status-" + status}>${imeStatusa(status)}</span>`;

/** Vrstica naloge (seznam razdelka in Moje naloge): cela vrstica je povezava. */
export function VrsticaNaloge({ naloga: n, razdelek }) {
  const pretecen = jePretecen(n.due_date, n.status);
  const objav = Number(n.posts_count) || 0;
  return html`<a class="dp-naloga" href=${"/app/workspace/task/" + idPoti(n.id)}>
    <strong class="dp-naslov-naloge">${n.title}</strong>
    <span class="dp-meta">
      <${StatusZnacka} status=${n.status} />
      ${n.has_note ? html`<span class="dp-znacka-opombe"><${Ikona} ime="flag" velikost=${12} />${t("Note")}</span>` : null}
      ${razdelek ? html`<span>${razdelek}</span>` : null}
      <span>${n.assignee ? ime(n.assignee) : t("Unassigned")}</span>
      ${n.due_date ? html`<span class=${pretecen ? "dp-pretecen" : ""}>${pretecen ? t("Overdue · {date}", { date: napisRoka(n.due_date) }) : t("Due {date}", { date: napisRoka(n.due_date) })}</span>` : null}
      ${objav ? html`<span>${tn("1 post", "{n} posts", objav)}</span>` : null}
    </span>
  </a>`;
}

/* ---------- /app/workspace ---------- */
export function Workspace() {
  const [s, znova] = useKlic(() => send("/workspace", { auth: true }).catch(e => { if (e && e.status === 404) return { sections: [] }; throw e; }), []);
  const razdelki = s.podatki && Array.isArray(s.podatki.sections) ? s.podatki.sections : [];
  return html`<div class="zaslon dp">
    <${GlavaNazaj} naslov=${t("Workspace")} rezerva="/app/profile" />
    ${s.nalaga && !s.podatki ? html`<${Nalaganje} />` : null}
    ${s.napaka && !s.podatki ? html`<${Napaka} besedilo=${prostorSporocilo(s.napaka)} znova=${znova} />` : null}
    ${s.podatki ? html`
      ${razdelki.length ? html`<a class="dp-moje" href="/app/workspace/mine">
        <${Ikona} ime="circle-check" velikost=${20} />
        <span class="kv-besedilo"><strong>${t("My tasks")}</strong>
          <span>${(() => { const n = razdelki.reduce((a, r) => a + (Number(r.my_open) || 0), 0); return n ? tn("1 open task assigned to you", "{n} open tasks assigned to you", n) : t("Nothing assigned to you right now."); })()}</span></span>
        <${Ikona} ime="chevron-right" velikost=${16} razred="utisano" />
      </a>` : null}
      <ul class="dp-seznam" aria-label=${t("Sections")}>
        ${razdelki.map(r => html`<li key=${r.id}><${KarticaRazdelka} razdelek=${r} /></li>`)}
      </ul>
      ${!razdelki.length ? html`<div class="prazno"><${Ikona} ime="file-text" velikost=${34} razred="modra" />
        <strong>${t("You don't have access to any section yet.")}</strong></div>` : null}` : null}
  </div>`;
}

function KarticaRazdelka({ razdelek: r }) {
  const c = r.counts || {};
  const moje = Number(r.my_open) || 0;
  return html`<a class="dp-razdelek" href=${"/app/workspace/section/" + idPoti(r.id)}>
    <span class="dp-razdelek-glava">
      <strong>${r.name}</strong>
      ${r.level === "lead" ? html`<span class="oznaka-vloge-cip lastnik">${t("Lead")}</span>` : null}
    </span>
    ${r.description ? html`<span class="dp-opis-kratek">${r.description}</span>` : null}
    <span class="dp-stevci">
      ${STATUSI.map(k => html`<span key=${k} class="dp-stevec"><b>${Number(c[k]) || 0}</b> ${imeStatusa(k)}</span>`)}
    </span>
    ${moje ? html`<span class="dp-moje-odprte">${tn("1 assigned to you", "{n} assigned to you", moje)}</span>` : null}
  </a>`;
}

/* ---------- /app/workspace/mine ---------- */
export function MojeNaloge() {
  const [s, znova] = useKlic(() => send("/workspace/mine", { auth: true }).catch(e => { if (e && e.status === 404) return { tasks: [] }; throw e; }), []);
  const naloge = s.podatki && Array.isArray(s.podatki.tasks) ? s.podatki.tasks : [];
  return html`<div class="zaslon dp">
    <${GlavaNazaj} naslov=${t("My tasks")} rezerva="/app/workspace" />
    ${s.nalaga && !s.podatki ? html`<${Nalaganje} />` : null}
    ${s.napaka && !s.podatki ? html`<${Napaka} besedilo=${prostorSporocilo(s.napaka)} znova=${znova} />` : null}
    ${s.podatki ? html`
      ${naloge.length ? html`<ul class="dp-seznam">${naloge.map(n => html`<li key=${n.id}><${VrsticaNaloge} naloga=${n} razdelek=${n.section_name} /></li>`)}</ul>`
        : html`<div class="prazno"><${Ikona} ime="circle-check" velikost=${34} razred="modra" />
          <strong>${t("Nothing assigned to you right now.")}</strong>
          <span>${t("Open tasks assigned to you will show up here.")}</span></div>`}` : null}
  </div>`;
}

/* ---------- /app/workspace/section/:id ---------- */
export function RazdelekProstora({ id }) {
  const [s, znova, nastavi] = useKlic(() => send(`/workspace/sections/${idPoti(id)}`, { auth: true }), [id]);
  const [filter, setFilter] = useState("all");
  const [odprto, setOdprto] = useState(false);
  const [nova, setNova] = useState(false);
  const d = s.podatki;
  const razdelek = d && d.section;
  const naloge = d && Array.isArray(d.tasks) ? d.tasks : [];
  const clani = d && Array.isArray(d.members) ? d.members : [];
  const stevila = Object.fromEntries(STATUSI.map(k => [k, naloge.filter(n => n.status === k).length]));
  // Odprte naloge najprej, narejene na koncu (stabilno: vrstni red streznika ostane znotraj skupine).
  const prikaz = naloge.filter(n => filter === "all" || n.status === filter)
    .map((n, i) => [n, i]).sort((a, b) => (a[0].status === "done") - (b[0].status === "done") || a[1] - b[1]).map(x => x[0]);
  const nacela = razdelek && razdelek.principles ? String(razdelek.principles).split(/\r?\n/).map(x => x.trim()).filter(Boolean) : [];

  return html`<div class="zaslon dp">
    <${GlavaNazaj} rezerva="/app/workspace" />
    ${s.nalaga && !d ? html`<${Nalaganje} />` : null}
    <${NapakaProstora} napaka=${d ? null : s.napaka} znova=${znova} rezerva="/app/workspace" />
    ${razdelek ? html`
      <div class="dp-glava">
        <h1 class="dp-h1">${razdelek.name}</h1>
        ${razdelek.level === "lead" ? html`<span class="oznaka-vloge-cip lastnik">${t("Lead")}</span>` : null}
      </div>
      <section class="dp-o-razdelku">
        <button type="button" class="dp-zlozi" aria-expanded=${odprto} aria-controls="dp-o-razdelku" onClick=${() => setOdprto(!odprto)}>
          <span>${t("About this section")}</span>
          <${Ikona} ime=${odprto ? "chevron-down" : "chevron-right"} velikost=${18} razred="utisano" />
        </button>
        <div id="dp-o-razdelku" class="dp-o-vsebina" hidden=${!odprto}>
          ${razdelek.description ? html`<p class="dp-besedilo">${razdelek.description}</p>` : null}
          ${nacela.length ? html`<h2 class="podnaslov-sekcije">${t("Principles")}</h2>
            <ul class="dp-nacela">${nacela.map((x, i) => html`<li key=${i}>${x}</li>`)}</ul>` : null}
          ${!razdelek.description && !nacela.length ? html`<p class="utisano">${t("No description yet.")}</p>` : null}
        </div>
      </section>
      <button type="button" class="gumb-glavni" onClick=${() => setNova(true)}><${Ikona} ime="plus" velikost=${18} /> ${t("New task")}</button>
      <div class="dp-filtri" role="group" aria-label=${t("Filter by status")}>
        <button type="button" class="dp-filter" aria-pressed=${filter === "all"} onClick=${() => setFilter("all")}>${t("All")} <b>${naloge.length}</b></button>
        ${STATUSI.map(k => html`<button type="button" key=${k} class="dp-filter" aria-pressed=${filter === k} onClick=${() => setFilter(k)}>${imeStatusa(k)} <b>${stevila[k]}</b></button>`)}
      </div>
      ${s.napaka ? html`<p class="napaka-besedilo" role="alert">${prostorSporocilo(s.napaka)}</p>` : null}
      ${prikaz.length ? html`<ul class="dp-seznam">${prikaz.map(n => html`<li key=${n.id}><${VrsticaNaloge} naloga=${n} /></li>`)}</ul>`
        : html`<div class="prazno"><strong>${naloge.length ? t("No tasks with this status.") : t("No tasks yet.")}</strong>
          ${naloge.length ? null : html`<span>${t("Create the first task for this section.")}</span>`}</div>`}
      <${ObrazecNaloge} odprt=${nova} zapri=${() => setNova(false)} nacin="nova" razdelek=${razdelek.id} clani=${clani}
        ob=${n => { setNova(false); if (n && n.id != null) nastavi({ ...d, tasks: [n, ...naloge] }); else znova(); }} />` : null}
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
    if (!n) { setNapaka(t("Enter a title of up to 200 characters.")); return fokus("title"); }
    setTece(true); setNapaka("");
    try {
      if (uredi) {
        const r = await send(`/workspace/tasks/${idPoti(naloga.id)}`, { method: "PATCH", auth: true, body: { title: n, body: opis.trim(), due_date: rok || null } });
        ob(r && r.task ? r.task : null);
      } else {
        const body = { title: n, status };
        if (opis.trim()) body.body = opis.trim();
        if (dodeljen) body.assignee_user_id = Number(dodeljen);
        if (rok) body.due_date = rok;
        const r = await send(`/workspace/sections/${idPoti(razdelek)}/tasks`, { method: "POST", auth: true, body });
        ob(r && r.task ? { assignee: null, posts_count: 0, has_note: false, ...r.task } : null);
      }
    } catch (e) {
      setNapaka(prostorSporocilo(e));
      let polje = "";
      try { polje = String(JSON.parse(e.raw).field || ""); } catch { /* brez */ }
      setTece(false);
      fokus(({ title: "title", body: "body", due_date: "rok", assignee_user_id: "dodeljen", status: "status" })[polje] || "title");
    }
  }
  return html`<${List} odprt=${odprt} zapri=${zapri} naslov=${uredi ? t("Edit task") : t("New task")}>
    <form class="obrazec dp-forma" onSubmit=${poslji} noValidate>
      <label class="polje-oznaceno">${t("Title")}
        <input type="text" maxlength="200" value=${naslov} ref=${el => { polja.current.title = el; }} onInput=${e => setNaslov(e.target.value)} autocomplete="off" required /></label>
      <label class="polje-oznaceno">${t("Description")}
        <textarea maxlength="5000" value=${opis} ref=${el => { polja.current.body = el; }} onInput=${e => setOpis(e.target.value)}></textarea></label>
      ${uredi ? null : html`<label class="polje-oznaceno">${t("Assign to")}
        <select value=${dodeljen} ref=${el => { polja.current.dodeljen = el; }} onChange=${e => setDodeljen(e.target.value)}>
          <option value="">${t("Unassigned")}</option>
          ${clani.map(c => html`<option key=${c.user_id} value=${String(c.user_id)}>${ime(c)}</option>`)}
        </select></label>`}
      <label class="polje-oznaceno">${t("Due date")}
        <input type="date" value=${rok} ref=${el => { polja.current.rok = el; }} onInput=${e => setRok(e.target.value)} /></label>
      ${uredi ? null : html`<label class="polje-oznaceno">${t("Status")}
        <select value=${status} ref=${el => { polja.current.status = el; }} onChange=${e => setStatus(e.target.value)}>
          ${STATUSI.map(k => html`<option key=${k} value=${k}>${imeStatusa(k)}</option>`)}
        </select></label>`}
      <p class="napaka-besedilo" role="alert" aria-live="assertive">${napaka}</p>
      <button type="submit" class="gumb-glavni" disabled=${tece}>${tece ? t("Saving...") : uredi ? t("Save") : t("Create task")}</button>
    </form>
  <//>`;
}
