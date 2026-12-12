/* Delovni prostor: ena naloga (outly-backend#455) - status, dodeljeni, rok, casovnica objav in sestavljalnik.
   Podatki gredo v DOM samo prek htm predloge; povezave samo http(s) (varnaPovezava), slike samo res.cloudinary.com (varnaSlika). */
import { html, useEffect, useRef, useState } from "../lib.js";
import { t } from "../i18n.js";
import { send, naloziNaCloudinary, pomanjsajSliko } from "../api.js";
import { prostorSporocilo } from "../napake.js";
import { navigiraj } from "../usmerjanje.js";
import { useSeja } from "../seja.js";
import { GlavaNazaj, Ikona, Nalaganje, Napaka, Slika, List } from "../ui.js";
import { STATUSI, imeStatusa, ime, idPoti, napisRoka, napisCasa, jePretecen, varnaPovezava, varnaSlika, domena, useKlic } from "../workspace.js";
import { ObrazecNaloge } from "./workspace.js";

const NAJVEC_POVEZAV = 5;
const NAJVEC_SLIK = 4;

export function NalogaProstora({ id }) {
  const me = useSeja(s => s.me);
  const [s, znova, nastavi] = useKlic(() => send(`/workspace/tasks/${idPoti(id)}`, { auth: true }), [id]);
  const d = s.podatki;
  const naloga = d && d.task;
  const objave = d && Array.isArray(d.posts) ? d.posts : [];
  const can = (d && d.can) || {};
  const [tece, setTece] = useState(false);
  const [napaka, setNapaka] = useState("");
  const [urejam, setUrejam] = useState(false);
  const [dodeljujem, setDodeljujem] = useState(false);
  const [brisem, setBrisem] = useState(false);
  const [brisemObjavo, setBrisemObjavo] = useState(null);
  const rezerva = naloga && naloga.section_id != null ? "/app/workspace/section/" + idPoti(naloga.section_id) : "/app/workspace";

  async function ukrep(klic) {
    setTece(true); setNapaka("");
    try { await klic(); } catch (e) { setNapaka(prostorSporocilo(e)); }
    setTece(false);
  }
  const spremeniStatus = status => ukrep(async () => {
    await send(`/workspace/tasks/${idPoti(id)}`, { method: "PATCH", auth: true, body: { status } });
    znova();
  });
  const dodeli = uid => ukrep(async () => {
    await send(`/workspace/tasks/${idPoti(id)}`, { method: "PATCH", auth: true, body: { assignee_user_id: uid } });
    setDodeljujem(false); znova();
  });
  const izbrisi = () => ukrep(async () => {
    await send(`/workspace/tasks/${idPoti(id)}`, { method: "DELETE", auth: true });
    setBrisem(false); navigiraj(rezerva, { zamenjaj: true });
  });
  const izbrisiObjavo = p => ukrep(async () => {
    await send(`/workspace/posts/${idPoti(p.id)}`, { method: "DELETE", auth: true });
    setBrisemObjavo(null);
    nastavi({ ...d, posts: objave.filter(x => x.id !== p.id) });
  });
  const jeMoja = p => !!me && !!p.author && String(p.author.user_id) === String(me.id);

  return html`<div class="zaslon dp">
    <${GlavaNazaj} rezerva=${rezerva} />
    ${s.nalaga && !d ? html`<${Nalaganje} />` : null}
    ${!d && s.napaka ? (s.napaka.status === 404
      ? html`<div class="prazno"><${Ikona} ime="file-text" velikost=${34} razred="modra" /><strong>${t("This is no longer available.")}</strong>
          <a class="gumb-siv" href="/app/workspace">${t("Back")}</a></div>`
      : html`<${Napaka} besedilo=${prostorSporocilo(s.napaka)} znova=${znova} />`) : null}
    ${naloga ? html`
      ${naloga.section_name ? html`<a class="povezava-modra dp-razdelek-povezava" href=${rezerva}>${naloga.section_name}</a>` : null}
      <h1 class="dp-h1">${naloga.title}</h1>

      <div class="dp-statusi" role="group" aria-label=${t("Status")}>
        ${STATUSI.map(k => html`<button type="button" key=${k} class="dp-izbira-statusa" aria-pressed=${naloga.status === k}
          disabled=${tece} onClick=${() => naloga.status !== k && spremeniStatus(k)}>${imeStatusa(k)}</button>`)}
      </div>

      <dl class="dp-podatki">
        <div><dt>${t("Assigned to")}</dt>
          <dd>${naloga.assignee ? ime(naloga.assignee) : t("Unassigned")}
            <button type="button" class="dp-uredi" onClick=${() => setDodeljujem(true)}>${t("Change")}</button></dd></div>
        <div><dt>${t("Due date")}</dt>
          <dd class=${jePretecen(naloga.due_date, naloga.status) ? "dp-pretecen" : ""}>${naloga.due_date ? napisRoka(naloga.due_date) + (jePretecen(naloga.due_date, naloga.status) ? " · " + t("Overdue") : "") : t("No due date")}</dd></div>
        ${naloga.created_by ? html`<div><dt>${t("Created by")}</dt><dd>${ime(naloga.created_by)}${naloga.created_at ? " · " + napisCasa(naloga.created_at) : ""}</dd></div>` : null}
      </dl>
      ${naloga.body ? html`<p class="dp-besedilo">${naloga.body}</p>` : null}
      ${napaka ? html`<p class="napaka-besedilo" role="alert">${napaka}</p>` : null}
      ${can.edit || can.delete ? html`<div class="dp-ukrepi">
        ${can.edit ? html`<button type="button" class="gumb-siv majhen" onClick=${() => setUrejam(true)}><${Ikona} ime="pencil" velikost=${16} /> ${t("Edit")}</button>` : null}
        ${can.delete ? html`<button type="button" class="gumb-siv majhen dp-rdec" onClick=${() => setBrisem(true)}><${Ikona} ime="trash" velikost=${16} /> ${t("Delete task")}</button>` : null}
      </div>` : null}

      <h2 class="dp-h2">${t("Activity")}</h2>
      ${objave.length ? html`<ul class="dp-casovnica">${objave.map(p => html`<li key=${p.id}>
        <${Objava} objava=${p} lahkoBrise=${p.kind !== "status" && (jeMoja(p) || can.note === true)} brisi=${() => setBrisemObjavo(p)} />
      </li>`)}</ul>` : html`<p class="utisano">${t("No activity yet.")}</p>`}
      <${Sestavljalnik} idNaloge=${id} lahkoOpomba=${can.note === true} ob=${p => {
        if (p && p.id != null) nastavi({ ...d, task: { ...naloga, posts_count: (Number(naloga.posts_count) || 0) + 1, has_note: naloga.has_note || p.kind === "note" }, posts: [...objave, p] });
        else znova();
      }} />

      <${ObrazecNaloge} odprt=${urejam} zapri=${() => setUrejam(false)} nacin="uredi" naloga=${naloga}
        ob=${() => { setUrejam(false); znova(); }} />
      <${IzbiraDodeljenega} odprt=${dodeljujem} zapri=${() => setDodeljujem(false)} razdelek=${naloga.section_id}
        trenutni=${naloga.assignee ? String(naloga.assignee.user_id) : ""} izberi=${dodeli} zaseden=${tece} />
      <${List} odprt=${brisem} zapri=${() => setBrisem(false)} naslov=${t("Delete this task?")}>
        <p class="besedilo-opis">${t("The task and its activity will be removed for everyone.")}</p>
        <button type="button" class="gumb-rdec" disabled=${tece} onClick=${izbrisi}>${t("Delete task")}</button>
        <button type="button" class="gumb-siv" onClick=${() => setBrisem(false)}>${t("Cancel")}</button>
      <//>
      <${List} odprt=${!!brisemObjavo} zapri=${() => setBrisemObjavo(null)} naslov=${t("Delete this post?")}>
        <button type="button" class="gumb-rdec" disabled=${tece} onClick=${() => brisemObjavo && izbrisiObjavo(brisemObjavo)}>${t("Delete post")}</button>
        <button type="button" class="gumb-siv" onClick=${() => setBrisemObjavo(null)}>${t("Cancel")}</button>
      <//>` : null}
  </div>`;
}

/* ---------- izbira dodeljenega: clani razdelka se nalozijo sele ob odprtju ---------- */
function IzbiraDodeljenega({ odprt, zapri, razdelek, trenutni, izberi, zaseden }) {
  const [s, setS] = useState({ nalaga: true, napaka: null, clani: [] });
  useEffect(() => {
    if (!odprt) return undefined;
    let zivo = true;
    setS({ nalaga: true, napaka: null, clani: [] });
    send(`/workspace/sections/${idPoti(razdelek)}`, { auth: true })
      .then(r => { if (zivo) setS({ nalaga: false, napaka: null, clani: Array.isArray(r && r.members) ? r.members : [] }); })
      .catch(e => { if (zivo) setS({ nalaga: false, napaka: e, clani: [] }); });
    return () => { zivo = false; };
  }, [odprt, razdelek]);
  const vrstica = (uid, besedilo, podnapis) => html`<button type="button" class=${"izbira-vloge" + (trenutni === (uid == null ? "" : String(uid)) ? " izbrana" : "")}
    aria-pressed=${trenutni === (uid == null ? "" : String(uid))} disabled=${zaseden} onClick=${() => izberi(uid)}>
    <span class="kv-besedilo"><strong>${besedilo}</strong>${podnapis ? html`<span>${podnapis}</span>` : null}</span>
    <${Ikona} ime=${trenutni === (uid == null ? "" : String(uid)) ? "circle-check" : "circle"} velikost=${20} razred=${trenutni === (uid == null ? "" : String(uid)) ? "modra" : "utisano"} /></button>`;
  return html`<${List} odprt=${odprt} zapri=${zapri} naslov=${t("Assign to")}>
    ${s.nalaga ? html`<${Nalaganje} />` : null}
    ${s.napaka ? html`<${Napaka} besedilo=${prostorSporocilo(s.napaka)} />` : null}
    ${!s.nalaga && !s.napaka ? html`${vrstica(null, t("Unassigned"))}
      ${s.clani.map(c => html`<div key=${c.user_id}>${vrstica(c.user_id, ime(c), c.level === "lead" ? t("Lead") : "")}</div>`)}` : null}
  <//>`;
}

/* ---------- ena objava casovnice ---------- */
function Priloge({ objava: p }) {
  const povezave = (Array.isArray(p.links) ? p.links : []).map(varnaPovezava).filter(Boolean);
  const slike = (Array.isArray(p.images) ? p.images : []).map(varnaSlika).filter(Boolean);
  if (!povezave.length && !slike.length) return null;
  return html`<div class="dp-priloge">
    ${povezave.length ? html`<ul class="dp-povezave">${povezave.map((h, i) => html`<li key=${i}>
      <a href=${h} target="_blank" rel="noopener noreferrer"><${Ikona} ime="link" velikost=${16} /><span>${domena(h)}</span></a></li>`)}</ul>` : null}
    ${slike.length ? html`<ul class="dp-slike">${slike.map((h, i) => html`<li key=${i}>
      <a href=${h} target="_blank" rel="noopener noreferrer" aria-label=${t("Open photo {n}", { n: i + 1 })}><${Slika} src=${h} sirina=${600} alt="" /></a></li>`)}</ul>` : null}
  </div>`;
}

function BrisiGumb({ objava: p, brisi }) {
  return html`<button type="button" class="dp-brisi" onClick=${brisi} aria-label=${t("Delete post by {name}", { name: ime(p.author) })}>
    <${Ikona} ime="trash" velikost=${16} /></button>`;
}

function Objava({ objava: p, lahkoBrise, brisi }) {
  const avtor = ime(p.author);
  const cas = napisCasa(p.created_at);
  if (p.kind === "status") {
    const m = p.meta || {};
    let vrstica;
    if (STATUSI.includes(m.to)) vrstica = t("{name} moved to {status}", { name: avtor, status: imeStatusa(m.to) });
    else if (Object.prototype.hasOwnProperty.call(m, "assignee") || m.assignee_username !== undefined || m.assignee_user_id !== undefined) {
      const komu = m.assignee && typeof m.assignee === "object" ? ime(m.assignee) : m.assignee_username ? "@" + m.assignee_username : "";
      vrstica = komu ? t("{name} assigned this to {assignee}", { name: avtor, assignee: komu }) : t("{name} removed the assignee", { name: avtor });
    } else vrstica = t("{name} updated the task", { name: avtor });
    return html`<div class="dp-sistem"><${Ikona} ime="refresh-cw" velikost=${13} /><span>${vrstica}</span><time dateTime=${p.created_at}>${cas}</time></div>`;
  }
  const oznaka = p.kind === "note" ? t("Note from lead · {name}", { name: avtor })
    : p.kind === "submission" ? t("Submitted work") : "";
  return html`<article class=${"dp-objava dp-" + (p.kind === "note" ? "opomba" : p.kind === "submission" ? "oddaja" : "komentar")}>
    ${oznaka ? html`<p class="dp-oznaka-objave">${p.kind === "note" ? html`<${Ikona} ime="flag" velikost=${14} />` : html`<${Ikona} ime="check" velikost=${14} />`}${oznaka}</p>` : null}
    <header class="dp-objava-glava">
      <strong>${avtor}</strong>
      ${p.author_level === "lead" && p.kind !== "note" ? html`<span class="oznaka-vloge-cip lastnik">${t("Lead")}</span>` : null}
      <time dateTime=${p.created_at}>${cas}</time>
      ${lahkoBrise ? html`<${BrisiGumb} objava=${p} brisi=${brisi} />` : null}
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
  const vrste = [["comment", t("Comment")], ["submission", t("Submit work")], ...(lahkoOpomba ? [["note", t("Note")]] : [])];
  useEffect(() => { if (!lahkoOpomba && vrsta === "note") setVrsta("comment"); }, [lahkoOpomba]);
  const fokus = k => { const el = polja.current[k]; if (el) el.focus(); };

  function dodajPovezavo() {
    let v = novaPovezava.trim();
    if (!v) return;
    if (!/^[a-z][a-z0-9+.-]*:/i.test(v)) v = "https://" + v;   // "example.com" -> https://example.com (druge sheme gredo skozi varnaPovezava in padejo)
    const h = varnaPovezava(v);
    if (!h || h.length > 500) { setNapaka(t("Enter a link starting with http:// or https://.")); return fokus("povezava"); }
    if (povezave.length >= NAJVEC_POVEZAV) { setNapaka(t("You can add up to {n} links.", { n: NAJVEC_POVEZAV })); return fokus("povezava"); }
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
        if (skupaj.length >= NAJVEC_SLIK) { setNapaka(t("You can add up to {n} photos.", { n: NAJVEC_SLIK })); break; }
        if (!/^image\//.test(f.type)) { setNapaka(t("Choose an image file.")); continue; }
        const url = await naloziNaCloudinary(await pomanjsajSliko(f, 1600));
        skupaj = [...skupaj, url];
        setSlike(skupaj);
      }
    } catch (e) { setNapaka(prostorSporocilo(e)); }
    setNalagam(false);
  }
  async function poslji(ev) {
    ev.preventDefault();
    if (tece || nalagam) return;
    const b = besedilo.trim();
    if (!b && !povezave.length && !slike.length) { setNapaka(t("Write something or add a link or photo.")); return fokus("besedilo"); }
    setTece(true); setNapaka("");
    const telo = { kind: vrsta };
    if (b) telo.body = b;
    if (povezave.length) telo.links = povezave;
    if (slike.length) telo.images = slike;
    try {
      const r = await send(`/workspace/tasks/${idPoti(idNaloge)}/posts`, { method: "POST", auth: true, body: telo });
      setBesedilo(""); setPovezave([]); setSlike([]); setNovaPovezava("");
      ob(r && r.post ? r.post : null);
    } catch (e) { setNapaka(prostorSporocilo(e)); fokus("besedilo"); }
    setTece(false);
  }
  const opisVrste = vrsta === "note" ? t("Your note is shown highlighted to everyone in this section.")
    : vrsta === "submission" ? t("Share what you finished: describe it and add links or photos.") : "";
  return html`<form class="dp-sestavljalnik dp-forma" onSubmit=${poslji} noValidate>
    <h2 class="dp-h2">${t("Add to this task")}</h2>
    <div class="dp-vrste" role="group" aria-label=${t("Type of post")}>
      ${vrste.map(([k, n]) => html`<button type="button" key=${k} class="dp-izbira-statusa" aria-pressed=${vrsta === k} onClick=${() => setVrsta(k)}>${n}</button>`)}
    </div>
    ${opisVrste ? html`<p class="opomba">${opisVrste}</p>` : null}
    <label class="polje-oznaceno">${t("Message")}
      <textarea maxlength="5000" value=${besedilo} ref=${el => { polja.current.besedilo = el; }} onInput=${e => setBesedilo(e.target.value)}></textarea></label>

    <div class="dp-skupina">
      <label class="polje-oznaceno">${t("Add a link")}
        <span class="dp-vrstica-vnosa">
          <input type="url" inputmode="url" autocapitalize="off" autocomplete="off" spellcheck="false" value=${novaPovezava} maxlength="500"
            ref=${el => { polja.current.povezava = el; }} onInput=${e => setNovaPovezava(e.target.value)}
            onKeyDown=${e => { if (e.key === "Enter") { e.preventDefault(); dodajPovezavo(); } }} />
          <button type="button" class="gumb-siv majhen" onClick=${dodajPovezavo} disabled=${povezave.length >= NAJVEC_POVEZAV}>${t("Add")}</button>
        </span></label>
      ${povezave.length ? html`<ul class="dp-dodano">${povezave.map(h => html`<li key=${h}>
        <span class="dp-dodano-besedilo">${domena(h)}</span>
        <button type="button" class="dp-brisi" aria-label=${t("Remove link {name}", { name: domena(h) })} onClick=${() => setPovezave(povezave.filter(x => x !== h))}><${Ikona} ime="x" velikost=${16} /></button></li>`)}</ul>` : null}
    </div>

    <div class="dp-skupina">
      <input type="file" accept="image/*" multiple hidden ref=${vnosSlike} onChange=${izberiSliko} />
      <button type="button" class="gumb-siv majhen dp-gumb-slika" disabled=${nalagam || slike.length >= NAJVEC_SLIK} onClick=${() => vnosSlike.current && vnosSlike.current.click()}>
        ${nalagam ? html`<span class="vrtavka majhna"></span>` : html`<${Ikona} ime="image" velikost=${16} />`} ${nalagam ? t("Uploading...") : t("Add a photo")}</button>
      ${slike.length ? html`<ul class="dp-slike dp-slike-dodane">${slike.map(h => html`<li key=${h}>
        <${Slika} src=${h} sirina=${300} alt=${t("Attached photo")} />
        <button type="button" class="dp-brisi dp-brisi-slika" aria-label=${t("Remove photo")} onClick=${() => setSlike(slike.filter(x => x !== h))}><${Ikona} ime="x" velikost=${16} /></button></li>`)}</ul>` : null}
    </div>

    <p class="napaka-besedilo" role="alert" aria-live="assertive">${napaka}</p>
    <button type="submit" class="gumb-glavni" disabled=${tece || nalagam}>${tece ? t("Sending...") : t("Post")}</button>
  </form>`;
}
