/* Ena naloga: status, dodeljeni, rok, casovnica objav (opomba vodje / oddano delo / status / komentar) in sestavljalnik.
   Podatki gredo v DOM samo prek htm predloge; povezave samo http(s), slike samo https://res.cloudinary.com. */
import { html, useEffect, useRef, useState } from "./lib.js";
import { send, sporocilo, naloziNaCloudinary, pomanjsajSliko } from "./api.js";
import { useSeja } from "./seja.js";
import { Ikona, Nalaganje, Napaka, List } from "./ui.js";
import { Glava, ObrazecNaloge } from "./razdelek.js";
import { STATUSI, imeStatusa, ime, idPoti, napisRoka, napisCasa, jePretecen, varnaPovezava, varnaSlika, domena, manjsa, useKlic } from "./delo.js";

const NAJVEC_POVEZAV = 5;
const NAJVEC_SLIK = 4;

export function Naloga({ id, osvezi }) {
  const { me } = useSeja();
  const [s, znova, nastavi] = useKlic(() => send(`/workspace/tasks/${idPoti(id)}`), [id]);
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
  const nazaj = naloga && naloga.section_id != null ? "#/razdelek/" + idPoti(naloga.section_id) : "#/";

  async function ukrep(klic) {
    setTece(true); setNapaka("");
    try { await klic(); } catch (e) { setNapaka(sporocilo(e)); }
    setTece(false);
  }
  const spremeniStatus = status => ukrep(async () => { await send(`/workspace/tasks/${idPoti(id)}`, { method: "PATCH", body: { status } }); znova(); osvezi(); });
  const dodeli = uid => ukrep(async () => { await send(`/workspace/tasks/${idPoti(id)}`, { method: "PATCH", body: { assignee_user_id: uid } }); setDodeljujem(false); znova(); osvezi(); });
  const izbrisi = () => ukrep(async () => { await send(`/workspace/tasks/${idPoti(id)}`, { method: "DELETE" }); setBrisem(false); osvezi(); location.hash = nazaj; });
  const izbrisiObjavo = p => ukrep(async () => {
    await send(`/workspace/posts/${idPoti(p.id)}`, { method: "DELETE" });
    setBrisemObjavo(null);
    nastavi(z => z && ({ ...z, posts: (Array.isArray(z.posts) ? z.posts : []).filter(x => x.id !== p.id) }));
  });
  const jeMoja = p => !!me && !!p.author && String(p.author.user_id) === String(me.id);

  if (s.nalaga && !d) return html`<div class="zaslon"><${Glava} nazaj="#/" /><${Nalaganje} /></div>`;
  if (!d) return html`<div class="zaslon"><${Glava} nazaj="#/" />${s.napaka && s.napaka.status === 404
    ? html`<div class="prazno"><strong>To ni več na voljo.</strong><a class="gumb-siv" href="#/">Nazaj</a></div>`
    : html`<${Napaka} besedilo=${s.napaka ? sporocilo(s.napaka) : ""} znova=${znova} />`}</div>`;
  const pretecen = jePretecen(naloga.due_date, naloga.status);

  return html`<div class="zaslon naloga">
    <${Glava} nazaj=${nazaj} />
    ${naloga.section_name ? html`<a class="povezava-modra" href=${nazaj}>${naloga.section_name}</a>` : null}
    <h1 class="dp-h1">${naloga.title}</h1>

    <div class="dp-vrste dp-statusi" role="group" aria-label="Status">
      ${STATUSI.map(k => html`<button type="button" key=${k} class="dp-izbira" aria-pressed=${naloga.status === k}
        disabled=${tece} onClick=${() => naloga.status !== k && spremeniStatus(k)}>${imeStatusa(k)}</button>`)}
    </div>

    <dl class="dp-podatki">
      <div><dt>Dodeljeno</dt><dd>${naloga.assignee ? ime(naloga.assignee) : "Nedodeljeno"}
        <button type="button" class="dp-uredi" onClick=${() => setDodeljujem(true)}>Spremeni</button></dd></div>
      <div><dt>Rok</dt><dd class=${pretecen ? "dp-pretecen" : ""}>${naloga.due_date ? napisRoka(naloga.due_date) + (pretecen ? " · Zamuja" : "") : "Brez roka"}</dd></div>
      ${naloga.created_by ? html`<div><dt>Ustvaril(-a)</dt><dd>${ime(naloga.created_by)}${naloga.created_at ? " · " + napisCasa(naloga.created_at) : ""}</dd></div>` : null}
    </dl>
    ${naloga.body ? html`<p class="dp-besedilo">${naloga.body}</p>` : null}
    ${napaka ? html`<p class="napaka-besedilo" role="alert">${napaka}</p>` : null}
    ${can.edit || can.delete ? html`<div class="dp-ukrepi">
      ${can.edit ? html`<button type="button" class="gumb-siv majhen" onClick=${() => setUrejam(true)}><${Ikona} ime="pencil" velikost=${16} /> Uredi</button>` : null}
      ${can.delete ? html`<button type="button" class="gumb-siv majhen dp-rdec" onClick=${() => setBrisem(true)}><${Ikona} ime="trash" velikost=${16} /> Izbriši nalogo</button>` : null}
    </div>` : null}

    <h2 class="dp-h2">Dejavnost</h2>
    ${objave.length ? html`<ul class="dp-casovnica">${objave.map(p => html`<li key=${p.id}>
      <${Objava} objava=${p} lahkoBrise=${p.kind === "status" ? can.note === true : (jeMoja(p) || can.note === true)} brisi=${() => setBrisemObjavo(p)} /></li>`)}</ul>`
      : html`<p class="utisano">Dejavnosti še ni.</p>`}
    <${Sestavljalnik} idNaloge=${id} lahkoOpomba=${can.note === true} ob=${p => {
      if (p && p.id != null) { nastavi(z => z && ({ ...z, task: { ...z.task, posts_count: (Number(z.task && z.task.posts_count) || 0) + 1, has_note: (z.task && z.task.has_note) || p.kind === "note" }, posts: [...(Array.isArray(z.posts) ? z.posts : []), p] })); osvezi(); }
      else znova();
    }} />

    <${ObrazecNaloge} odprt=${urejam} zapri=${() => setUrejam(false)} nacin="uredi" naloga=${naloga} ob=${() => { setUrejam(false); znova(); }} />
    <${IzbiraDodeljenega} odprt=${dodeljujem} zapri=${() => setDodeljujem(false)} razdelek=${naloga.section_id}
      trenutni=${naloga.assignee ? String(naloga.assignee.user_id) : ""} izberi=${dodeli} zaseden=${tece} />
    <${List} odprt=${brisem} zapri=${() => setBrisem(false)} naslov="Izbrišem to nalogo?">
      <p class="besedilo-opis">Naloga in njene objave bodo odstranjene za vse.</p>
      <button type="button" class="gumb-rdec" disabled=${tece} onClick=${izbrisi}>Izbriši nalogo</button>
      <button type="button" class="gumb-siv" onClick=${() => setBrisem(false)}>Prekliči</button>
    <//>
    <${List} odprt=${!!brisemObjavo} zapri=${() => setBrisemObjavo(null)} naslov="Izbrišem to objavo?">
      <button type="button" class="gumb-rdec" disabled=${tece} onClick=${() => brisemObjavo && izbrisiObjavo(brisemObjavo)}>Izbriši objavo</button>
      <button type="button" class="gumb-siv" onClick=${() => setBrisemObjavo(null)}>Prekliči</button>
    <//>
  </div>`;
}

/* ---------- izbira dodeljenega: clani razdelka se nalozijo sele ob odprtju ---------- */
function IzbiraDodeljenega({ odprt, zapri, razdelek, trenutni, izberi, zaseden }) {
  const [s, setS] = useState({ nalaga: true, napaka: null, clani: [] });
  useEffect(() => {
    if (!odprt) return undefined;
    let zivo = true;
    setS({ nalaga: true, napaka: null, clani: [] });
    send(`/workspace/sections/${idPoti(razdelek)}`)
      .then(r => { if (zivo) setS({ nalaga: false, napaka: null, clani: Array.isArray(r && r.members) ? r.members : [] }); })
      .catch(e => { if (zivo) setS({ nalaga: false, napaka: e, clani: [] }); });
    return () => { zivo = false; };
  }, [odprt, razdelek]);
  const vrstica = (uid, besedilo, podnapis) => {
    const izbran = trenutni === (uid == null ? "" : String(uid));
    return html`<button type="button" class=${"izbira-vloge" + (izbran ? " izbrana" : "")} aria-pressed=${izbran} disabled=${zaseden} onClick=${() => izberi(uid)}>
      <span class="kv-besedilo"><strong>${besedilo}</strong>${podnapis ? html`<span>${podnapis}</span>` : null}</span>
      <${Ikona} ime=${izbran ? "circle-check" : "circle"} velikost=${20} razred=${izbran ? "modra" : "utisano"} /></button>`;
  };
  return html`<${List} odprt=${odprt} zapri=${zapri} naslov="Dodeli">
    ${s.nalaga ? html`<${Nalaganje} />` : null}
    ${s.napaka ? html`<${Napaka} besedilo=${sporocilo(s.napaka)} />` : null}
    ${!s.nalaga && !s.napaka ? html`${vrstica(null, "Nedodeljeno")}
      ${s.clani.map(c => html`<div key=${c.user_id}>${vrstica(c.user_id, ime(c), c.level === "lead" ? "Vodja" : "")}</div>`)}` : null}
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
    // Pogodba (outly-backend#456): meta = { field:"status", from, to } ali { field:"assignee", from, to (uporabnisko ime | null), from_user_id, to_user_id }.
    const m = p.meta || {};
    let vrstica;
    if (m.field === "status" && STATUSI.includes(m.to)) vrstica = `${avtor} je premaknil(-a) nalogo v: ${imeStatusa(m.to)}`;
    else if (m.field === "assignee") vrstica = m.to ? `${avtor} je nalogo dodelil(-a): @${m.to}` : `${avtor} je odstranil(-a) dodeljenega`;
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
          <button type="button" class="gumb-siv majhen" onClick=${dodajPovezavo} disabled=${povezave.length >= NAJVEC_POVEZAV}>Dodaj</button>
        </span></label>
      ${povezave.length ? html`<ul class="dp-dodano">${povezave.map(h => html`<li key=${h}>
        <span class="dp-dodano-besedilo">${domena(h)}</span>
        <button type="button" class="dp-brisi" aria-label=${"Odstrani povezavo " + domena(h)} onClick=${() => setPovezave(povezave.filter(x => x !== h))}><${Ikona} ime="x" velikost=${16} /></button></li>`)}</ul>` : null}
    </div>

    <div class="dp-skupina">
      <input type="file" accept="image/*" multiple hidden ref=${vnosSlike} onChange=${izberiSliko} />
      <button type="button" class="gumb-siv majhen dp-gumb-slika" disabled=${nalagam || slike.length >= NAJVEC_SLIK} onClick=${() => vnosSlike.current && vnosSlike.current.click()}>
        ${nalagam ? html`<span class="vrtavka majhna"></span>` : html`<${Ikona} ime="image" velikost=${16} />`} ${nalagam ? "Nalagam …" : "Dodaj sliko"}</button>
      ${slike.length ? html`<ul class="dp-slike dp-slike-dodane">${slike.map((h, i) => html`<li key=${h}>
        <img src=${manjsa(h, 300)} alt=${"Priložena slika " + (i + 1)} />
        <button type="button" class="dp-brisi dp-brisi-slika" aria-label=${"Odstrani sliko " + (i + 1)} onClick=${() => setSlike(slike.filter(x => x !== h))}><${Ikona} ime="x" velikost=${16} /></button></li>`)}</ul>` : null}
    </div>

    <p class="napaka-besedilo" role="alert">${napaka}</p>
    <button type="submit" class="gumb-glavni" disabled=${tece || nalagam}>${tece ? "Pošiljam …" : "Objavi"}</button>
  </form>`;
}
