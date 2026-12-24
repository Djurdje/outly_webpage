/* Moje naloge (prvi zaslon), seznam razdelkov, razdelek (ena sama oblika za telefon in racunalnik: seznam po stanju) in obrazec naloge.
   Besedilo iz podatkov je vedno besedilo/atribut v htm predlogi; white-space: pre-wrap (brez markdowna). */
import { html, useEffect, useRef, useState } from "./lib.js?v=2c8e6049aa";
import { send, sporocilo, polje as poljeNapake } from "./api.js?v=2c8e6049aa";
import { useSeja } from "./seja.js?v=2c8e6049aa";
import { Glava, Besedilo, Ikona, Nalaganje, Napaka, List, Prazno, VrsticaNaloge, IzbiraOseb, useClani, useKljukica } from "./ui.js?v=2c8e6049aa";
import { STATUSI, imeStatusa, idjiNosilcev, idPoti, useKlic, poPrioriteti, jeNajprej, nosilci, datumNepopoln, mnozina } from "./delo.js?v=2c8e6049aa";

const zamenjajStatus = (id, status) => z => z && ({ ...z, tasks: (Array.isArray(z.tasks) ? z.tasks : []).map(x => (x.id === id ? { ...x, status } : x)) });
const GumbNova = ({ ob }) => html`<button type="button" class="gumb gumb-glavni gumb-nova" onClick=${ob}><${Ikona} ime="plus" velikost=${20} /> Nova naloga</button>`;

/* ---------- moje naloge = prvi zaslon ---------- */
export function MojeNaloge({ razdelki, osvezi, obvestila }) {
  const { me } = useSeja();
  const [s, znova, nastavi] = useKlic(() => send("/workspace/mine"), []);
  const [nova, setNova] = useState(false);
  const naloge = s.podatki && Array.isArray(s.podatki.tasks) ? poPrioriteti(s.podatki.tasks) : [];
  const { kljukni, zasedene, plast } = useKljukica((id, st) => nastavi(zamenjajStatus(id, st)), osvezi);
  const najprej = naloge.filter(jeNajprej), potem = naloge.filter(n => !jeNajprej(n));
  const seznam = v => html`<ul class="dp-seznam">${v.map(n => html`<li key=${n.id}><${VrsticaNaloge} naloga=${n} vMojih stanje kljukni=${kljukni} zasedena=${zasedene.includes(n.id)} /></li>`)}</ul>`;
  function ustvarjena(n, zamujena) {
    osvezi();
    /* Naloga za nekoga drugega se v Mojih nalogah ne pokaze: odpremo jo, da uporabnik vidi, da je shranjena. */
    if (!zamujena && n && n.id != null && !nosilci(n).some(u => String(u.user_id) === String(me && me.id))) location.hash = "#/naloga/" + idPoti(n.id);
    else znova();
  }
  if (!razdelki.length) return html`<div class="zaslon"><${Glava} naslov="Moje naloge" />
    <${Prazno} ikona="folder" naslov="Nimaš še dostopa do nobenega razdelka." besedilo="Dostop ti uredi administrator. Potem se tukaj pokažejo tvoje naloge." /></div>`;
  return html`<div class="zaslon">
    <${Glava} naslov="Moje naloge" desno=${html`<${GumbNova} ob=${() => setNova(true)} />`} />
    ${s.nalaga && !s.podatki ? html`<${Nalaganje} />` : null}
    ${s.napaka ? html`<${Napaka} besedilo=${sporocilo(s.napaka)} znova=${znova} />` : null}
    ${s.podatki && !naloge.length ? html`<${Prazno} ikona="circle-check" naslov="Nimaš odprtih nalog." besedilo="Ko ti kdo dodeli nalogo, se pokaže tukaj." />` : null}
    ${najprej.length ? html`<section class="dp-skupina"><h2 class="dp-h2">Najprej</h2>${seznam(najprej)}</section>` : null}
    ${potem.length ? html`<section class="dp-skupina">${najprej.length ? html`<h2 class="dp-h2">Potem</h2>` : null}${seznam(potem)}</section>` : null}
    ${s.podatki ? obvestila || null : null}
    ${plast}
    <${ObrazecNaloge} odprt=${nova} zapri=${() => setNova(false)} razdelki=${razdelki} zame ob=${ustvarjena} />
  </div>`;
}

/* ---------- razdelki ---------- */
const odprtih = r => { const c = r.counts || {}; return ["todo", "doing", "review"].reduce((a, k) => a + (Number(c[k]) || 0), 0); };
/** Stranska vrstica na racunalniku: ime in stevilo odprtih nalog. */
export function SeznamRazdelkov({ razdelki, aktivni }) {
  return html`<ul class="stranska-seznam">${razdelki.map(r => {
    const n = odprtih(r), je = String(r.id) === aktivni;
    return html`<li key=${r.id}><a class=${"stranska-vrstica" + (je ? " aktiven" : "")} href=${"#/razdelek/" + idPoti(r.id)} aria-current=${je ? "page" : null}>
      <${Ikona} ime="folder" velikost=${18} /><span class="stranska-besedilo">${r.name}</span>${n ? html`<span class="stranska-stevilo"><span class="skrito">Odprtih nalog: </span>${n}</span>` : null}</a></li>`;
  })}</ul>`;
}
export function Razdelki({ razdelki, noga }) {
  return html`<div class="zaslon">
    <${Glava} naslov="Razdelki" />
    ${razdelki.length ? html`<ul class="dp-seznam">${razdelki.map(r => {
      const n = odprtih(r);
      return html`<li key=${r.id}><a class="dp-razdelek" href=${"#/razdelek/" + idPoti(r.id)}>
        <span class="kv-besedilo"><strong>${r.name}</strong><span>${n ? `${n} ${mnozina(n, "odprta naloga", "odprti nalogi", ["odprte naloge", "odprtih nalog"])}` : "Ni odprtih nalog"}</span></span>
        <${Ikona} ime="chevron-right" velikost=${20} razred="utisano" /></a></li>`;
    })}</ul>` : html`<${Prazno} ikona="folder" naslov="Nimaš še dostopa do nobenega razdelka." besedilo="Dostop ti uredi administrator." />`}
    ${noga || null}
  </div>`;
}

/* ---------- razdelek: GLAVNE naloge po stanju (podnaloge so v podrobnosti glavne) ---------- */
export function Razdelek({ id, sirok, osvezi }) {
  const [s, znova, nastavi] = useKlic(() => send(`/workspace/sections/${idPoti(id)}`), [id]);
  const [nova, setNova] = useState(false);
  const d = s.podatki;
  const razdelek = d && d.section;
  /* Pogodba #461: GET sections vrne samo glavne naloge. Star backend lahko vrne tudi podnaloge - te tu ne kazemo. */
  const naloge = d && Array.isArray(d.tasks) ? d.tasks.filter(n => n.parent_task_id == null) : [];
  /* Odkljukana naloga ostane do odhoda s strani v svoji skupini, da ne izgine izpod prsta. */
  const drzi = useRef({});
  const { kljukni, zasedene, plast } = useKljukica((nid, st) => nastavi(zamenjajStatus(nid, st)), osvezi);
  const klik = n => { if (!drzi.current[n.id]) drzi.current[n.id] = n.status; return kljukni(n); };
  const skupina = k => naloge.filter(n => (drzi.current[n.id] || n.status) === k);
  const seznam = v => html`<ul class="dp-seznam">${v.map(n => html`<li key=${n.id}><${VrsticaNaloge} naloga=${n} kljukni=${klik} zasedena=${zasedene.includes(n.id)} /></li>`)}</ul>`;
  const nazaj = sirok ? null : { href: "#/razdelki", ime: "Razdelki" };

  if (s.nalaga && !d) return html`<div class="zaslon"><${Glava} nazaj=${nazaj} /><${Nalaganje} /></div>`;
  if (!d) return html`<div class="zaslon"><${Glava} nazaj=${nazaj} />${s.napaka && s.napaka.status === 404
    ? html`<${Prazno} naslov="To ni več na voljo." besedilo="Razdelek je bil odstranjen ali nimaš več dostopa."><a class="gumb gumb-sekundarni" href="#/">Moje naloge</a><//>`
    : html`<${Napaka} besedilo=${s.napaka ? sporocilo(s.napaka) : ""} znova=${znova} />`}</div>`;

  const nacela = razdelek.principles ? String(razdelek.principles).split(/\r?\n/).map(x => x.trim()).filter(Boolean) : [];
  const odprte = STATUSI.filter(k => k !== "done").map(k => [k, skupina(k)]).filter(([, v]) => v.length);
  const narejene = skupina("done");
  return html`<div class="zaslon">
    <${Glava} nazaj=${nazaj} naslov=${razdelek.name} desno=${html`<${GumbNova} ob=${() => setNova(true)} />`} />
    ${razdelek.description || nacela.length ? html`<details class="zlozi"><summary><span>Kaj sodi v ta razdelek</span></summary>
      ${razdelek.description ? html`<${Besedilo} besedilo=${razdelek.description} />` : null}
      ${nacela.length ? html`<ul class="dp-nacela" aria-label="Načela">${nacela.map((x, i) => html`<li key=${i}>${x}</li>`)}</ul>` : null}</details>` : null}
    ${s.napaka ? html`<p class="napaka-besedilo" role="alert">${sporocilo(s.napaka)}</p>` : null}
    ${!odprte.length ? html`<${Prazno} ikona="circle-check" naslov=${narejene.length ? "Vse je narejeno." : "Tukaj še ni nalog."} besedilo=${narejene.length ? "" : "Dodaj prvo z gumbom »Nova naloga«."} />` : null}
    ${odprte.map(([k, v]) => html`<section key=${k} class="dp-skupina"><h2 class="dp-h2">${imeStatusa(k)} <span class="dp-stevilo">${v.length}</span></h2>${seznam(v)}</section>`)}
    ${narejene.length ? html`<details class="zlozi"><summary><span>Narejeno <span class="dp-stevilo">${narejene.length}</span></span></summary>${seznam(narejene)}</details>` : null}
    ${plast}
    <${ObrazecNaloge} odprt=${nova} zapri=${() => setNova(false)} razdelki=${[razdelek]}
      ob=${n => { osvezi(); if (n && n.id != null) nastavi(z => z && ({ ...z, tasks: [n, ...(Array.isArray(z.tasks) ? z.tasks : [])] })); else znova(); }} />
  </div>`;
}

/* ---------- obrazec: nova (naslov, kdo, rok, opis, nujno) ali uredi (naslov, opis, izbris). Stanje, osebe, rok in prioriteto spremenis na nalogi. ---------- */
export function ObrazecNaloge({ odprt, zapri, razdelki = [], zame = false, naloga, izbrisi, ob }) {
  const uredi = !!naloga;
  const { me } = useSeja();
  const mojId = me && me.id != null ? String(me.id) : "";
  const [razdelek, setRazdelek] = useState("");
  const [naslov, setNaslov] = useState("");
  const [opis, setOpis] = useState("");
  const [dodeljeni, setDodeljeni] = useState([]);
  const [rok, setRok] = useState("");
  const [nujno, setNujno] = useState(false);
  const [tece, setTece] = useState(false);
  const [napaka, setNapaka] = useState("");
  const polja = useRef({});
  const clani = useClani(razdelek, odprt && !uredi);
  const cakaClane = !uredi && !!razdelek && clani.nalaga;   // "Jaz" je izbran sele, ko so imena nalozena
  const gen = useRef(0);   // zamujen odgovor zaprtega obrazca ne sme zapreti novega ali uporabnika premakniti drugam
  useEffect(() => () => { gen.current++; }, []);
  useEffect(() => {
    gen.current++;
    if (!odprt) return;
    setRazdelek(razdelki.length === 1 ? String(razdelki[0].id) : ""); setNaslov(uredi ? naloga.title || "" : ""); setOpis(uredi ? naloga.body || "" : "");
    setDodeljeni([]); setRok(""); setNujno(false); setNapaka(""); setTece(false);
  }, [odprt]);
  /* Iz Mojih nalog je nova naloga najprej zame (samo, ce sem med clani razdelka: admin brez vrstice dostopa je backend ne sprejme). */
  useEffect(() => { if (zame && clani.razdelek) setDodeljeni(clani.clani.some(c => String(c.user_id) === mojId) ? [mojId] : []); }, [clani.razdelek]);
  const fokus = k => { const el = polja.current[k]; if (el) el.focus(); };
  async function poslji(ev) {
    ev.preventDefault();
    if (tece || cakaClane) return;
    const n = naslov.trim(), g = gen.current;
    const koncaj = r => { const zamujen = g !== gen.current; if (!zamujen) zapri(); ob(r, zamujen); };
    if (!n) { setNapaka("Napiši, kaj je treba narediti."); return fokus("title"); }
    if (datumNepopoln(polja.current.rok)) { setNapaka("Vnesi cel datum ali ga pusti praznega."); return fokus("rok"); }
    if (!uredi && !razdelek) { setNapaka("Izberi razdelek."); return fokus("razdelek"); }
    setTece(true); setNapaka("");
    try {
      if (uredi) {
        const r = await send(`/workspace/tasks/${idPoti(naloga.id)}`, { method: "PATCH", body: { title: n, body: opis.trim() } });
        koncaj(r && r.task ? r.task : null);
      } else {
        const body = { title: n };
        if (opis.trim()) body.body = opis.trim();
        if (idjiNosilcev(dodeljeni).length) body.assignee_user_ids = idjiNosilcev(dodeljeni);
        if (rok) body.due_date = rok;
        if (nujno) body.priority = "urgent";
        const r = await send(`/workspace/sections/${idPoti(razdelek)}/tasks`, { method: "POST", body });
        koncaj(r && r.task ? { assignee: null, posts_count: 0, has_note: false, status: "todo", priority: "normal", parent_task_id: null, ...r.task } : null);
      }
    } catch (e) {
      if (g !== gen.current) return;
      setNapaka(sporocilo(e)); setTece(false);
      fokus(({ title: "title", body: "body", due_date: "rok", assignee_user_ids: "dodeljen", assignee_user_id: "dodeljen", priority: "nujno" })[poljeNapake(e)] || "title");
    }
  }
  return html`<${List} odprt=${odprt} zapri=${zapri} naslov=${uredi ? "Uredi" : "Nova naloga"}>
    <form class="obrazec" onSubmit=${poslji} noValidate>
      <label class="polje-oznaceno">Kaj je treba narediti?
        <input type="text" maxlength="200" value=${naslov} ref=${el => { polja.current.title = el; }} onInput=${e => setNaslov(e.target.value)} autocomplete="off" /></label>
      ${!uredi && razdelki.length > 1 ? html`<label class="polje-oznaceno">Razdelek
        <select value=${razdelek} ref=${el => { polja.current.razdelek = el; }} onChange=${e => { setDodeljeni([]); setNapaka(""); setRazdelek(e.target.value); }}>
          <option value="" disabled>Izberi …</option>
          ${razdelki.map(r => html`<option key=${r.id} value=${String(r.id)}>${r.name}</option>`)}
        </select></label>` : null}
      ${!uredi && razdelek ? html`<${IzbiraOseb} oznaka="Kdo naj to naredi?" clani=${clani.clani} nalaga=${clani.nalaga} napaka=${clani.napaka} izbrani=${dodeljeni} ob=${setDodeljeni} refFn=${el => { polja.current.dodeljen = el; }} />` : null}
      ${uredi ? null : html`<label class="polje-oznaceno">Do kdaj? (neobvezno)
        <input type="date" value=${rok} ref=${el => { polja.current.rok = el; }} onInput=${e => setRok(e.target.value)} /></label>`}
      <label class="polje-oznaceno">${uredi ? "Opis" : "Opis (neobvezno)"}
        <textarea maxlength="5000" rows=${uredi ? 6 : 3} value=${opis} ref=${el => { polja.current.body = el; }} onInput=${e => setOpis(e.target.value)}></textarea></label>
      ${uredi ? null : html`<label class="potrdi"><input type="checkbox" checked=${nujno} ref=${el => { polja.current.nujno = el; }} onChange=${e => setNujno(e.target.checked)} /><span>Nujno</span></label>`}
      <p class="napaka-besedilo" role="alert">${napaka}</p>
      <button type="submit" class="gumb gumb-glavni polna" disabled=${tece || cakaClane}>${tece ? "Shranjujem …" : uredi ? "Shrani" : "Dodaj nalogo"}</button>
      ${uredi && izbrisi ? html`<button type="button" class="gumb gumb-tih rdec polna" onClick=${izbrisi}><${Ikona} ime="trash" velikost=${18} /> Izbriši nalogo</button>` : null}
    </form>
  <//>`;
}
