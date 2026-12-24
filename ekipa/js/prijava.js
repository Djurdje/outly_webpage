/* Prijava: e-naslov + geslo ali koda iz maila (6-10 stevk; racun mora ze obstajati - brez ustvarjanja). Napaka je v aria-live,
   fokus gre na polje. Brez registracije in brez Google/Apple prijave. */
import { html, useRef, useState } from "./lib.js?v=74096e61d0";
import { supabase, seja, sporociloPrijave } from "./seja.js?v=74096e61d0";

export function Prijava() {
  const [nacin, setNacin] = useState("geslo");   // geslo | koda
  const [korak, setKorak] = useState("mail");    // koda: mail -> koda
  const [email, setEmail] = useState("");
  const [geslo, setGeslo] = useState("");
  const [koda, setKoda] = useState("");
  const [tece, setTece] = useState(false);
  const [napaka, setNapaka] = useState("");
  const [info, setInfo] = useState("");
  const [sejaSporocilo] = useState(() => seja.get().sporocilo || "");   // npr. "Seja je potekla" po prisilni odjavi
  const poljeEmail = useRef(null), poljeGeslo = useRef(null), poljeKoda = useRef(null);

  const napakaNa = (besedilo, polje) => { setNapaka(besedilo); setTece(false); setTimeout(() => polje.current && polje.current.focus(), 0); };
  const veljavenMail = m => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(m);

  async function prijaviGeslo(ev) {
    ev.preventDefault();
    const m = email.trim();
    if (!veljavenMail(m)) return napakaNa("Vnesi veljaven e-naslov.", poljeEmail);
    if (!geslo) return napakaNa("Vnesi geslo.", poljeGeslo);
    setTece(true); setNapaka("");
    const { error } = await supabase.auth.signInWithPassword({ email: m, password: geslo });
    if (error) napakaNa(sporociloPrijave(error), error.code === "invalid_credentials" ? poljeGeslo : poljeEmail);
  }
  async function posljiKodo(ev) {
    ev.preventDefault();
    const m = email.trim();
    if (!veljavenMail(m)) return napakaNa("Vnesi veljaven e-naslov.", poljeEmail);
    setTece(true); setNapaka(""); setInfo("");
    const { error } = await supabase.auth.signInWithOtp({ email: m, options: { shouldCreateUser: false } });
    if (error) return napakaNa(sporociloPrijave(error), poljeEmail);
    setTece(false); setKorak("koda"); setInfo("Kodo smo poslali na " + m + ".");
    setTimeout(() => poljeKoda.current && poljeKoda.current.focus(), 0);
  }
  async function potrdiKodo(ev) {
    ev.preventDefault();
    const k = koda.replace(/\s/g, "");
    if (!/^\d{6,10}$/.test(k)) return napakaNa("Vnesi kodo iz maila (6 do 10 številk).", poljeKoda);
    setTece(true); setNapaka("");
    const { error } = await supabase.auth.verifyOtp({ email: email.trim(), token: k, type: "email" });
    if (error) napakaNa(sporociloPrijave(error), poljeKoda);
  }
  const preklopi = n => { setNacin(n); setKorak("mail"); setNapaka(""); setInfo(""); setKoda(""); };

  /* key na obrazcih je nujen: brez njega Preact isti <button> med klikom spremeni v type=submit in obrazec se takoj poslje. */
  return html`<main class="prijava">
    <div class="prijava-kartica">
      <h1>Ekipa Outly</h1>
      <p class="utisano">Prijavi se z istim računom kot v aplikaciji Outly.</p>
      ${sejaSporocilo ? html`<p class="opomba" role="alert">${sejaSporocilo}</p>` : null}
      ${nacin === "geslo" ? html`<form key="geslo" class="obrazec" onSubmit=${prijaviGeslo} noValidate>
        <label class="polje-oznaceno">E-naslov
          <input type="email" autocomplete="username" inputmode="email" autocapitalize="off" spellcheck="false" value=${email} ref=${poljeEmail} onInput=${e => setEmail(e.target.value)} /></label>
        <label class="polje-oznaceno">Geslo
          <input type="password" autocomplete="current-password" value=${geslo} ref=${poljeGeslo} onInput=${e => setGeslo(e.target.value)} /></label>
        <p class="napaka-besedilo" role="alert">${napaka}</p>
        <button type="submit" class="gumb gumb-glavni polna" disabled=${tece}>${tece ? "Prijavljam …" : "Prijava"}</button>
        <button type="button" class="gumb gumb-tih polna" onClick=${() => preklopi("koda")}>Nimam gesla ali sem ga pozabil(-a)</button>
      </form>` : korak === "mail" ? html`<form key="mail" class="obrazec" onSubmit=${posljiKodo} noValidate>
        <label class="polje-oznaceno">E-naslov
          <input type="email" autocomplete="email" inputmode="email" autocapitalize="off" spellcheck="false" value=${email} ref=${poljeEmail} onInput=${e => setEmail(e.target.value)} /></label>
        <p class="opomba">Na ta naslov ti pošljemo kodo, s katero se prijaviš brez gesla. Deluje tudi, če imaš račun prek Googla ali Appla.</p>
        <p class="napaka-besedilo" role="alert">${napaka}</p>
        <button type="submit" class="gumb gumb-glavni polna" disabled=${tece}>${tece ? "Pošiljam …" : "Pošlji mi kodo"}</button>
        <button type="button" class="gumb gumb-tih polna" onClick=${() => preklopi("geslo")}>Prijava z geslom</button>
      </form>` : html`<form key="koda" class="obrazec" onSubmit=${potrdiKodo} noValidate>
        <p class="opomba" role="status">${info}</p>
        <label class="polje-oznaceno">Koda iz maila
          <input type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="12" class="koda" value=${koda} ref=${poljeKoda} onInput=${e => setKoda(e.target.value)} /></label>
        <p class="napaka-besedilo" role="alert">${napaka}</p>
        <button type="submit" class="gumb gumb-glavni polna" disabled=${tece}>${tece ? "Preverjam …" : "Prijava"}</button>
        <button type="button" class="gumb gumb-tih polna" onClick=${() => { setKorak("mail"); setKoda(""); setNapaka(""); }}>Drug e-naslov ali nova koda</button>
      </form>`}
      <p class="opomba">Še nimaš računa? Ustvari ga v aplikaciji Outly.</p>
    </div>
  </main>`;
}
