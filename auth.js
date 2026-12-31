/* =====================================================================
   Outly — racun na spletni strani: prijava, registracija, profil
   ---------------------------------------------------------------------
   Supabase Auth (e-mail + geslo). Plosca se odpre cez stran iz desnega
   zgornjega kota (ikona profila v glavi), ozadje se zamegli.
   Baza: supabase-schema-10-accounts.sql (sync_my_account, my_profile,
   set_username). Brisanje racuna gre prek backenda (DELETE /me), ta sam pokliče Supabase.

   Odjemalec Supabase se ustvari TUKAJ in je na voljo kot
   window.OUTLY_CLIENT — waitlist.js, confirm.js in creator.js ga
   uporabijo, da ni vec odjemalcev z isto sejo.

   Javni vmesnik: window.OutlyAuth = { open(view), close(), user(), profile() }
   ===================================================================== */

(() => {
  "use strict";

  /* Povezava NE sme ustvariti, zamenjati ali izbrisati seje (#114): kdorkoli lahko poslje outly.si/#access_token=<svoj zeton>.
     Zato detectSessionInUrl: false (spodaj). Tu zeton ali napako samo takoj pobrisemo iz naslovne vrstice in si zapomnimo vrsto
     povezave, da stari povezavi iz maila pokazemo, kako naprej. Pred preverbo knjiznice: pobrisati ga je treba tudi brez nje. */
  function pocistiNaslov() {
    const h = new URLSearchParams(location.hash.slice(1)), q = new URLSearchParams(location.search);
    const zetonAliNapaka = ["access_token", "refresh_token", "provider_token", "provider_refresh_token", "error", "error_code", "error_description"];
    const je = (p) => zetonAliNapaka.some((k) => p.has(k)) || p.get("type") === "recovery";
    const vHashu = je(h), vPoizvedbi = je(q);
    if (!vHashu && !vPoizvedbi) return null;
    const vrsta = [h, q].some((p) => p.has("error") || p.has("error_code") || p.has("error_description")) ? "napaka"
      : [h, q].some((p) => p.get("type") === "recovery") ? "geslo" : "prijava";
    let poizvedba = location.search;
    if (vPoizvedbi) {   // ostalo (?ref=, ?token= na /confirm) ostane
      zetonAliNapaka.concat("expires_in", "expires_at", "token_type", "type").forEach((k) => q.delete(k));
      poizvedba = q.toString() ? "?" + q.toString() : "";
    }
    // //about (Cloudflare vrne 200): pot z dvema posevnicama bi bila naslov drugega gostitelja in replaceState vrze SecurityError.
    try { history.replaceState(history.state, "", location.pathname.replace(/^\/{2,}/, "/") + poizvedba + (vHashu ? "" : location.hash)); } catch (_) { /* brez */ }
    return vrsta;
  }
  const POVEZAVA = pocistiNaslov();
  window.addEventListener("hashchange", pocistiNaslov);   // # spremenjen v ze odprtem zavihku: samo pobrisemo

  const cfg = window.OUTLY_SUPABASE;
  if (!(cfg && cfg.url && cfg.anonKey && window.supabase)) return;

  // seja-fetch.js: neuspela osvezitev zetona, ki ni dokoncna zavrnitev seje, seje ne izbrise (glej datoteko).
  const client = window.supabase.createClient(cfg.url, cfg.anonKey, {
    ...(window.outlySejaFetch ? { global: { fetch: window.outlySejaFetch } } : {}),
    realtime: { params: { eventsPerSecond: 5 } },
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false }
  });
  window.OUTLY_CLIENT = client;

  const EMAIL_RE = /^[^@\s]+@[^@\s.]+\.[^@\s]+$/;
  // Isto pravilo kot v aplikaciji (backend PATCH /me): crke, stevilke, podcrtaj.
  const USER_RE  = /^[A-Za-z0-9_]{3,20}$/;
  // Razlicica Pogojev uporabe, ki jo uporabnik sprejme ob registraciji (terms.html).
  const TERMS_VERSION = "1.1.5";
  // Backend aplikacije: en profil (username, avatar) za stran in aplikacijo.
  // Sprejme Supabasov zeton; ob prvem klicu ustvari racun v aplikaciji.
  const API      = "https://outly-backend-roy3.onrender.com";
  const REF_KEY  = "outly_ref";
  // HOME = koren (https://outly.si/): ostane naslov za povratek iz maila (emailRedirectTo/redirectTo) - Supabase ga ima na
  // seznamu dovoljenih URL-jev; koren (stran/vhod.js) tak hash in ?ref= preusmeri na /about. ABOUT = stran aplikacije (landing).
  const HOME     = new URL("./", location.href).href;   // https://outly.si/ ali podmapa
  const ABOUT    = new URL("about", HOME).href;          // https://outly.si/about

  let user    = null;
  let profile = null;
  let busy    = false;

  /* ---------------------------------------------------------------
     Markup plosce (enkrat, na vseh straneh)
  ---------------------------------------------------------------- */
  const ICON = {
    close:  '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" d="M6 6l12 12M18 6L6 18"/></svg>',
    back:   '<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" d="M15 5l-7 7 7 7"/></svg>',
    person: '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" d="M12 12.2a4.1 4.1 0 1 0 0-8.2 4.1 4.1 0 0 0 0 8.2Zm-7.5 8c.6-3.6 3.7-5.7 7.5-5.7s6.9 2.1 7.5 5.7"/></svg>',
    lock:   '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" d="M7 10.5V8a5 5 0 0 1 10 0v2.5M6.5 10.5h11a1.5 1.5 0 0 1 1.5 1.5v6a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 5 18v-6a1.5 1.5 0 0 1 1.5-1.5Z"/></svg>',
    logout: '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" d="M14 5h4a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1h-4M10 8l-4 4 4 4M6 12h10"/></svg>',
    trash:  '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" d="M5 7h14M9 7V5h6v2M8 7l.7 12h6.6L16 7M10 11v5M14 11v5"/></svg>'
  };

  const html = `
<div class="drawer" id="authDrawer" role="dialog" aria-modal="true" aria-labelledby="drawerTitle" hidden>
  <div class="drawer__backdrop" data-close></div>
  <div class="drawer__panel" tabindex="-1">
    <button class="drawer__close" type="button" aria-label="Close" data-close>${ICON.close}</button>

    <!-- nalaganje -->
    <div class="drawer__view" data-view="loading"><div class="drawer__spin" aria-label="Loading"></div></div>

    <!-- prijava -->
    <div class="drawer__view" data-view="login">
      <p class="kicker">WELCOME BACK</p>
      <h2 id="drawerTitle">Log in to Outly.</h2>
      <p class="drawer__lead">Your invite link and points live here.</p>
      <form data-form="login" novalidate>
        <label class="field"><span>Email</span><input type="email" name="email" autocomplete="email" placeholder="you@domain.com" required></label>
        <label class="field"><span>Password</span><input type="password" name="password" autocomplete="current-password" placeholder="Your password" required></label>
        <p class="formMsg" data-msg aria-live="polite"></p>
        <button class="btn btn--primary btn--ring btn--block" type="submit">Log in</button>
      </form>
      <p class="drawer__switch"><button class="linklike" type="button" data-go="forgot">Forgot your password?</button></p>
      <p class="drawer__switch">New here? <button class="linklike" type="button" data-go="register">Create an account</button></p>
    </div>

    <!-- registracija -->
    <div class="drawer__view" data-view="register">
      <p class="kicker">GET IN EARLY</p>
      <h2>Create your account.</h2>
      <p class="drawer__lead">Registered members get a personal invite link and collect a point for every friend who joins.</p>
      <form data-form="register" novalidate>
        <label class="field"><span>Email</span><input type="email" name="email" autocomplete="email" placeholder="you@domain.com" required></label>
        <label class="field"><span>Password</span><input type="password" name="password" autocomplete="new-password" placeholder="At least 8 characters" minlength="8" required></label>
        <label class="consent"><input type="checkbox" name="terms" required><span>I am at least 18 and accept the <a href="terms.html" target="_blank" rel="noopener">Terms of Use</a> and <a href="privacy.html" target="_blank" rel="noopener">Privacy Policy</a>.</span></label>
        <p class="formMsg" data-msg aria-live="polite"></p>
        <button class="btn btn--primary btn--ring btn--block" type="submit">Create account</button>
      </form>
      <p class="drawer__fine">One account for the website and the Outly app. We store your email and a hashed password so you can log in and we can tell you when Outly launches.</p>
      <p class="drawer__switch">Already have an account? <button class="linklike" type="button" data-go="login">Log in</button></p>
    </div>

    <!-- preveri posto -->
    <div class="drawer__view" data-view="checkmail">
      <p class="kicker">ONE LAST STEP</p>
      <h2>Check your inbox.</h2>
      <p class="drawer__lead">We sent a confirmation link to <strong data-mail></strong>. Tap it and you're in — your account isn't active until you do.</p>
      <p class="drawer__fine">Nothing there? Look in spam or Promotions. It comes from luka@outly.si.</p>
      <p class="drawer__switch"><button class="linklike" type="button" data-go="login">Back to log in</button></p>
    </div>

    <!-- pozabljeno geslo -->
    <div class="drawer__view" data-view="forgot">
      <button class="drawer__back" type="button" data-go="login">${ICON.back} Back</button>
      <p class="kicker">RESET</p>
      <h2>Forgot your password?</h2>
      <p class="drawer__lead">Enter your email and we'll send you a link to set a new one.</p>
      <form data-form="forgot" novalidate>
        <label class="field"><span>Email</span><input type="email" name="email" autocomplete="email" placeholder="you@domain.com" required></label>
        <p class="formMsg" data-msg aria-live="polite"></p>
        <button class="btn btn--primary btn--block" type="submit">Send reset link</button>
      </form>
    </div>

    <!-- novo geslo (iz maila) -->
    <div class="drawer__view" data-view="reset">
      <p class="kicker">RESET</p>
      <h2>Choose a new password.</h2>
      <form data-form="reset" novalidate>
        <label class="field"><span>New password</span><input type="password" name="password" autocomplete="new-password" placeholder="At least 8 characters" minlength="8" required></label>
        <p class="formMsg" data-msg aria-live="polite"></p>
        <button class="btn btn--primary btn--ring btn--block" type="submit">Save password</button>
      </form>
    </div>

    <!-- izbira uporabniskega imena -->
    <div class="drawer__view" data-view="username">
      <p class="kicker">ALMOST DONE</p>
      <h2>Pick a username.</h2>
      <p class="drawer__lead">This is how you'll show up on the waitlist and in the Outly app.</p>
      <form data-form="username" novalidate>
        <label class="field"><span>Username</span><input type="text" name="username" autocomplete="nickname" placeholder="e.g. sefika" maxlength="20" required></label>
        <p class="formMsg" data-msg aria-live="polite"></p>
        <button class="btn btn--primary btn--ring btn--block" type="submit">Save</button>
      </form>
      <p class="drawer__fine">3–20 characters: letters, numbers and underscores.</p>
    </div>

    <!-- profil -->
    <div class="drawer__view" data-view="profile">
      <div class="profile__head">
        <span class="profile__avatar" data-avatar aria-hidden="true">?</span>
        <p class="profile__name" data-name></p>
        <p class="profile__mail" data-mail></p>
      </div>
      <p class="formMsg" data-msg aria-live="polite"></p>

      <div class="points">
        <div class="points__row">
          <img class="points__coin" src="./assets/points-coin.png" alt="" width="48" height="48">
          <span class="points__num" data-points>0</span>
        </div>
        <p class="points__label" data-points-label></p>
        <button class="points__more" type="button" data-toggle-more aria-expanded="false" aria-controls="pointsMore">
          <span data-more-text>What are points for?</span>
          <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="m6 9 6 6 6-6"/></svg>
        </button>

        <!-- Razsiritev kartice s tockami: kaj so ugodnosti in kako se tocke dobi.
             Prej samostojen razdelek #points na strani; tu je, ker so tu tudi tocke. -->
        <div class="pointsMore" id="pointsMore" data-more hidden>
          <p class="pointsMore__title">What you get</p>
          <ul class="perks">
            <li class="perk">
              <span class="perk__icon" aria-hidden="true"><svg viewBox="0 0 24 24" width="18" height="18"><path fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" d="M3 9V7a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v2a2.5 2.5 0 0 0 0 5v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-3a2.5 2.5 0 0 0 0-5Z"/><path fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" d="M14 5v14"/></svg></span>
              <span class="perk__text"><strong>Discounts on tickets</strong><small>Use your points for special prices.</small></span>
            </li>
            <li class="perk">
              <span class="perk__icon" aria-hidden="true"><svg viewBox="0 0 24 24" width="18" height="18"><path fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" d="M4 17 2.8 7.6 8 11l4-6 4 6 5.2-3.4L20 17Z"/><path fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" d="M4.5 20.5h15"/></svg></span>
              <span class="perk__text"><strong>Build your Outly career</strong><small>Level up and unlock new status.</small></span>
            </li>
            <li class="perk">
              <span class="perk__icon" aria-hidden="true"><svg viewBox="0 0 24 24" width="18" height="18"><path fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round" d="m12 3.2 2.7 5.6 6.1.8-4.5 4.3 1.1 6.1L12 17.1 6.6 20l1.1-6.1L3.2 9.6l6.1-.8Z"/></svg></span>
              <span class="perk__text"><strong>Exclusive access</strong><small>Get invites to special events.</small></span>
            </li>
            <li class="perk">
              <span class="perk__icon" aria-hidden="true"><svg viewBox="0 0 24 24" width="18" height="18"><path fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" d="M3.5 11h17v9.5h-17zM2.5 7.5h19V11h-19zM12 7.5v13M12 7.5c-1.4-2.6-3.6-4.2-5.2-3.1S6.8 7.5 9 7.5M12 7.5c1.4-2.6 3.6-4.2 5.2-3.1S17.2 7.5 15 7.5"/></svg></span>
              <span class="perk__text"><strong>And more</strong><small>New rewards coming soon.</small></span>
            </li>
          </ul>

          <p class="pointsMore__title">How to get them</p>
          <ol class="pointsSteps">
            <li><span class="pointsSteps__n">1</span><span>Tap Invite friends and share your link.</span></li>
            <li><span class="pointsSteps__n">2</span><span>Your friend joins through it and confirms their email.</span></li>
            <li><span class="pointsSteps__n">3</span><span>You get 1 point for every friend who confirms.</span></li>
            <li><span class="pointsSteps__n">4</span><span>Redeem your points in the Outly app after launch.</span></li>
          </ol>
        </div>

        <button class="btn btn--primary btn--ring" type="button" data-toggle-invite>Invite friends</button>

        <div class="invitePanel" data-invite hidden>
          <div class="invite__row">
            <input class="invite__link" type="text" readonly value="" aria-label="Your invite link" data-invite-link>
          </div>
          <!-- Martin, 13. 9.: dva gumba — moder Share (sistemski meni za deljenje) in siv Copy;
               WhatsApp in Message umaknjena. -->
          <div class="invite__share">
            <button class="btn btn--primary" type="button" data-share-native>Share</button>
            <button class="btn" type="button" data-copy>Copy</button>
          </div>
          <p class="invite__stats">One point for every friend who joins through your link and confirms their email.</p>
        </div>
      </div>

      <div class="menu">
        <button class="menu__item" type="button" data-go="personal">${ICON.person} Personal info</button>
        <button class="menu__item" type="button" data-go="password">${ICON.lock} Password and security</button>
        <button class="menu__item" type="button" data-action="logout">${ICON.logout} Log out</button>
        <button class="menu__item menu__item--danger" type="button" data-go="delete">${ICON.trash} Delete account</button>
      </div>
    </div>

    <!-- osebni podatki -->
    <div class="drawer__view" data-view="personal">
      <button class="drawer__back" type="button" data-go="profile">${ICON.back} Profile</button>
      <p class="kicker">PERSONAL INFO</p>
      <h2>Your details.</h2>
      <form data-form="personal" novalidate>
        <label class="field"><span>Username</span><input type="text" name="username" autocomplete="nickname" maxlength="20" required></label>
        <label class="field"><span>Email</span><input type="email" name="email" readonly></label>
        <p class="formMsg" data-msg aria-live="polite"></p>
        <button class="btn btn--primary btn--block" type="submit">Save changes</button>
      </form>
      <p class="drawer__fine">Want to change your email or have your data deleted? Write to <a href="mailto:luka@outly.si">luka@outly.si</a>.</p>
    </div>

    <!-- geslo -->
    <div class="drawer__view" data-view="password">
      <button class="drawer__back" type="button" data-go="profile">${ICON.back} Profile</button>
      <p class="kicker">SECURITY</p>
      <h2>Change your password.</h2>
      <form data-form="password" novalidate>
        <label class="field"><span>New password</span><input type="password" name="password" autocomplete="new-password" placeholder="At least 8 characters" minlength="8" required></label>
        <label class="field"><span>Repeat new password</span><input type="password" name="password2" autocomplete="new-password" placeholder="Same again" required></label>
        <p class="formMsg" data-msg aria-live="polite"></p>
        <button class="btn btn--primary btn--block" type="submit">Update password</button>
      </form>
    </div>

    <!-- brisanje -->
    <div class="drawer__view" data-view="delete">
      <button class="drawer__back" type="button" data-go="profile">${ICON.back} Profile</button>
      <p class="kicker">DELETE ACCOUNT</p>
      <h2>Are you sure?</h2>
      <p class="drawer__lead">This removes your account, your spot on the waitlist and your points. Friends you invited keep theirs. Tickets you already bought stay valid, but are no longer linked to you. There is no undo.</p>
      <p class="drawer__lead" data-delete-oauth hidden>You sign in with Google or Apple, so there is no password to confirm. To delete this account, confirm it with a fresh sign-in in the Outly web app: <a href="/app/account/delete">Delete account in the Outly app</a>.</p>
      <form data-form="delete" novalidate>
        <label class="field"><span>Password</span><input type="password" name="password" autocomplete="current-password" placeholder="Enter your password to confirm" required></label>
        <p class="formMsg" data-msg aria-live="polite"></p>
        <button class="btn btn--danger btn--block" type="submit">Yes, delete my account</button>
      </form>
      <p class="drawer__switch"><button class="linklike" type="button" data-go="profile">Keep my account</button></p>
    </div>
  </div>
</div>`;

  const wrap = document.createElement("div");
  wrap.innerHTML = html;
  const drawer = wrap.firstElementChild;
  document.body.appendChild(drawer);

  const panel   = drawer.querySelector(".drawer__panel");
  const views   = Array.from(drawer.querySelectorAll(".drawer__view"));
  const avatarBtn = document.getElementById("profileBtn");

  /* ---------------------------------------------------------------
     Prijava z Googlom / Applom
     Gumbi so v plosci SAMO za ponudnike, ki so vklopljeni (OAUTH_PONUDNIKI; vklopljena za vse 15. 11. 2026).
     Prijavo opravi spletna aplikacija: ta stran sproži tok (Google: neposredno, scope openid email, id_token; Apple: PKCE) in vrne na
     /app/auth-callback, kjer webapp/js/oauth.js dokonca prijavo, zapise terms_version in vrne na /about (loadProfile poslje outly_ref).
     Isti kljuci (KLJUC_OAUTH, KLJUC_TOKA, KLJUC_GOOGLE) in konstante (OAUTH_PONUDNIKI, GOOGLE_CLIENT_ID) kot tam.
  ---------------------------------------------------------------- */
  const OAUTH_PONUDNIKI = ["google", "apple"];     // vklopljena za vse 15. 11. 2026 (Martin); enako kot webapp/js/oauth.js; izklop = odstrani ime
  const GOOGLE_CLIENT_ID = "897518826706-67cffn2n5225a179tctv85jgdu4qpnec.apps.googleusercontent.com";                    // spletni Google client ID (javen); PRAZEN = gumba Google ni (enako kot webapp/js/oauth.js)
  const OAUTH_ZNANI = ["google", "apple"];
  const KLJUC_STIKALA = "outly_oauth";              // ekipni preklop ?oauth=1 (sessionStorage, ta zavihek; enako kot v /app)
  const KLJUC_OAUTH = "sb-outly-oauth";
  const KLJUC_TOKA = "outly_oauth_tok";
  const KLJUC_GOOGLE = "outly_oauth_google";

  function oauthPonudniki() {
    try {
      const q = new URLSearchParams(location.search).get("oauth");
      if (q !== null) {
        if (q === "0") sessionStorage.removeItem(KLJUC_STIKALA);
        else sessionStorage.setItem(KLJUC_STIKALA, q === "1" ? OAUTH_ZNANI.join(",") : q.split(",").filter((p) => OAUTH_ZNANI.includes(p)).join(","));
      }
    } catch (_) { /* brez */ }
    let ekipa = [];
    try { ekipa = (sessionStorage.getItem(KLJUC_STIKALA) || "").split(","); } catch (_) { /* brez */ }
    return OAUTH_ZNANI.filter((p) => (OAUTH_PONUDNIKI.includes(p) || ekipa.includes(p)) && (p !== "google" || !!GOOGLE_CLIENT_ID));
  }

  const nakljucno = () => Array.from(crypto.getRandomValues(new Uint8Array(32))).map((x) => x.toString(16).padStart(2, "0")).join("");
  async function sha256hex(niz) {
    const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(niz));
    return Array.from(new Uint8Array(d)).map((x) => x.toString(16).padStart(2, "0")).join("");
  }

  let oauthOdjemalec = null;   // en pomozni PKCE odjemalec (Apple), ne nov ob vsakem kliku
  async function oauthZacni(ponudnik) {
    // Cilj po prijavi: /about (tam loadProfile ob SIGNED_IN/INITIAL_SESSION poklice sync_my_account z outly_ref: tocka povabitelju).
    try { sessionStorage.setItem(KLJUC_TOKA, JSON.stringify({ next: "/about", soglasje: new Date().toISOString(), izbris: false })); } catch (_) { /* brez */ }
    if (ponudnik === "google") {
      // Neposredno na Google (scope openid email: BREZ profile; Martin 14. 11.), povratek /app/auth-callback#id_token=...
      const nonce = nakljucno(), state = nakljucno();
      sessionStorage.setItem(KLJUC_GOOGLE, JSON.stringify({ nonce, state }));
      const u = new URL("https://accounts.google.com/o/oauth2/v2/auth");
      u.search = new URLSearchParams({ client_id: GOOGLE_CLIENT_ID, redirect_uri: location.origin + "/app/auth-callback", response_type: "id_token",
        scope: "openid email", nonce: await sha256hex(nonce), state, prompt: "select_account" }).toString();
      location.assign(u.href);
      return;
    }
    // Apple: locen odjemalec s PKCE; glavni odjemalec (implicitni tok) ostane nespremenjen; seja gre prek /app/auth-callback.
    if (!oauthOdjemalec) {
      oauthOdjemalec = window.supabase.createClient(cfg.url, cfg.anonKey, {
        auth: { flowType: "pkce", storageKey: KLJUC_OAUTH, persistSession: true, autoRefreshToken: false, detectSessionInUrl: false }
      });
    }
    const { data, error } = await oauthOdjemalec.auth.signInWithOAuth({
      provider: ponudnik,
      options: { redirectTo: location.origin + "/app/auth-callback", skipBrowserRedirect: true }
    });
    if (error) throw error;
    const u = new URL(data.url);   // beli seznam: samo Supabasov /authorize
    if (u.origin !== new URL(cfg.url).origin || u.pathname !== "/auth/v1/authorize") throw new Error("unexpected url");
    location.assign(u.href);
  }

  (function () {
    const ponudniki = oauthPonudniki();
    if (!ponudniki.length) return;
    const gumbi = {
      google: '<button class="oauthBtn oauthBtn--google" type="button" data-oauth="google"><img src="assets/google-g.svg" alt="" width="20" height="20"><span>Continue with Google</span></button>',
      apple: '<button class="oauthBtn oauthBtn--apple" type="button" data-oauth="apple"><img src="assets/apple-logo.svg" alt="" width="20" height="20"><span>Sign in with Apple</span></button>'
    };
    const stavek = '<p class="drawer__fine">By continuing, you confirm you are 18 or older, agree to the <a href="terms.html" target="_blank" rel="noopener">Terms of Use</a> and acknowledge the <a href="privacy.html" target="_blank" rel="noopener">Privacy Policy</a>.</p>';
    ["login", "register"].forEach((ime) => {
      const v = drawer.querySelector('.drawer__view[data-view="' + ime + '"]');
      const sw = v && v.querySelectorAll(".drawer__switch").length ? Array.from(v.querySelectorAll(".drawer__switch")).pop() : null;   // zadnja vrstica: »Forgot your password?« ostane ob polju za geslo
      if (!sw) return;
      // Prijava: stavek o pogojih PRED gumboma; registracija: kljukica v obrazcu (preveri se ob kliku).
      sw.insertAdjacentHTML("beforebegin", '<div class="oauth" data-oauth-for="' + ime + '"><p class="oauth__or" aria-hidden="true"><span>or</span></p>' +
        (ime === "login" ? stavek : "") + ponudniki.map((p) => gumbi[p]).join("") + "</div>");
    });
    drawer.addEventListener("click", async (e) => {
      const b = e.target.closest("[data-oauth]");
      if (!b || b.disabled) return;
      const blok = b.closest("[data-oauth-for]");
      const form = blok.closest(".drawer__view").querySelector("form");
      if (blok.dataset.oauthFor === "register" && form.elements.terms && !form.elements.terms.checked) {
        setMsg(form, "Please confirm you are at least 18 and accept the Terms of Use.", "error"); form.elements.terms.focus(); return;
      }
      setMsg(form, "");
      const vsi = Array.from(drawer.querySelectorAll("[data-oauth]"));
      vsi.forEach((x) => { x.disabled = true; });
      try { await oauthZacni(b.dataset.oauth); }
      catch (_) { vsi.forEach((x) => { x.disabled = false; }); setMsg(form, "Something went wrong. Please try again in a moment.", "error"); }
    });
    // Nazaj iz Googla/Appla (bfcache): gumbi spet delujejo.
    window.addEventListener("pageshow", (e) => { if (e.persisted) drawer.querySelectorAll("[data-oauth]").forEach((x) => { x.disabled = false; }); });
  })();

  /* ---------------------------------------------------------------
     Pomozno
  ---------------------------------------------------------------- */
  const $ = (sel, root) => (root || drawer).querySelector(sel);

  // Sporocilo pogleda, ki ga zapuscamo ali zapiramo, ne sme pocakati na naslednji racun (sporocila, nastavljena na cilju pred view(), ostanejo).
  const pocisti = (seznam) => seznam.forEach((v) => { const m = v.querySelector("[data-msg]"); if (m) { m.textContent = ""; m.classList.remove("is-error", "is-ok"); } });

  function view(name) {
    pocisti(views.filter((v) => v.classList.contains("is-active") && v.dataset.view !== name));
    if (name !== "delete") { const df = drawer.querySelector('form[data-form="delete"]'); if (df) { df.reset(); setMsg(df, ""); } }
    if (name === "delete") {   // racun iz Googla/Appla gesla nima: namesto polja za geslo povezava na izbris v /app (ponovna prijava pri ponudniku)
      const oa = !!(user && user.app_metadata && user.app_metadata.provider && user.app_metadata.provider !== "email");
      const dv = drawer.querySelector('.drawer__view[data-view="delete"]');
      dv.querySelector("[data-delete-oauth]").hidden = !oa;
      dv.querySelector('form[data-form="delete"]').hidden = oa;
    }
    views.forEach((v) => v.classList.toggle("is-active", v.dataset.view === name));
    const first = $('.drawer__view.is-active input:not([readonly])');
    if (first && !("ontouchstart" in window)) setTimeout(() => first.focus(), 60);
    panel.scrollTop = 0;
  }

  function setMsg(form, text, kind) {
    const el = form.querySelector("[data-msg]") || form.closest(".drawer__view").querySelector("[data-msg]");
    if (!el) return;
    el.textContent = text || "";
    el.classList.remove("is-error", "is-ok");
    if (kind) el.classList.add(kind === "error" ? "is-error" : "is-ok");
  }

  function working(form, on, label) {
    const btn = form.querySelector('button[type="submit"], button[data-action]');
    if (!btn) return;
    if (on) { btn.dataset.label = btn.dataset.label || btn.textContent; btn.disabled = true; btn.textContent = label || "Working…"; }
    else { btn.disabled = false; btn.textContent = btn.dataset.label || btn.textContent; }
  }

  function friendly(err) {
    const m = (err && err.message) || "";
    if (/invalid login credentials/i.test(m))   return "Wrong email or password.";
    if (/email not confirmed/i.test(m))         return "Confirm your email first — check your inbox.";
    if (/already registered|already exists/i.test(m)) return "This email already has an account. Log in instead.";
    if (/rate limit|too many/i.test(m))         return "Too many attempts. Give it a minute and try again.";
    if (/password/i.test(m) && /short|least/i.test(m)) return "Password must be at least 8 characters.";
    if (/network|fetch/i.test(m))               return "Can't reach our servers. Check your connection.";
    return "Something went wrong. Please try again in a moment.";
  }

  function refCode() {
    try {
      const r = (localStorage.getItem(REF_KEY) || "").toUpperCase();
      return /^[A-Z0-9]{4,12}$/.test(r) ? r : null;
    } catch (_) { return null; }
  }

  /* ---------------------------------------------------------------
     Odpiranje / zapiranje
  ---------------------------------------------------------------- */
  let lastFocus = null;
  let zapiralniCas = null;   // casovnik iz close(): open() ga mora preklicati, sicer ponovno odprto plosco skrije (in ozadje ostane inert)
  let zaprtoOzadje = [];   // elementi strani, ki smo jim ob odprtju plošče nastavili inert (modalno okno: Tab ne uide v ozadje)

  function open(target) {
    if (zapiralniCas !== null) {   // plosca se je ravnokar zapirala: preklici skrivanje in animacijo zapiranja
      clearTimeout(zapiralniCas);
      zapiralniCas = null;
      drawer.classList.remove("is-closing");
    }
    if (drawer.hidden) lastFocus = document.activeElement;   // sprozilec ob prvem odprtju; ponoven open() (tudi med zapiranjem) ga ne sme povoziti (med zapiranjem je fokus ze v plosci ali na body)
    drawer.hidden = false;
    document.body.classList.add("drawer-open");
    if (avatarBtn) avatarBtn.setAttribute("aria-expanded", "true");
    if (!zaprtoOzadje.length) {
      zaprtoOzadje = Array.from(document.body.children).filter((el) => el !== drawer && el.tagName !== "SCRIPT" && !el.inert);
      zaprtoOzadje.forEach((el) => { el.inert = true; });
    }
    // dva okvirja, da animacija steče iz začetnega stanja
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (!document.body.classList.contains("drawer-open")) return;   // medtem zaprta: is-open ne sme ostati na skriti plosci
      drawer.classList.add("is-open");
      // Fokus v ploščo (ne na gumb Close: ta ima prehod, zato je prvih ~120 ms še visibility:hidden in fokus ne uspe).
      // Pogledi z vnosom ga nato premaknejo na prvo polje (view()).
      if (!drawer.hidden && !drawer.contains(document.activeElement)) panel.focus({ preventScroll: true });
    }));
    return route(target);
  }

  function close() {
    if (drawer.hidden || zapiralniCas !== null) return;   // ze skrita ali ze v zapiranju
    zaprtoOzadje.forEach((el) => { el.inert = false; });   // pred vrnitvijo fokusa (lastFocus je bil v inertnem ozadju)
    zaprtoOzadje = [];
    pocisti(views);
    drawer.classList.remove("is-open");
    drawer.classList.add("is-closing");
    document.body.classList.remove("drawer-open");
    if (avatarBtn) avatarBtn.setAttribute("aria-expanded", "false");
    zapiralniCas = setTimeout(() => {
      zapiralniCas = null;
      // Dvojna varovalka: ce je bila plosca medtem znova odprta, je ne skrijemo (open() sicer preklice casovnik).
      if (drawer.classList.contains("is-open") || document.body.classList.contains("drawer-open")) return;
      drawer.classList.remove("is-closing");
      drawer.hidden = true;
      if (lastFocus && lastFocus.focus) lastFocus.focus();
    }, 320);
  }

  // Kam naj gre plosca glede na stanje racuna.
  async function route(target) {
    // Med ponastavitvijo gesla (povezava iz maila) je uporabnik ze prijavljen,
    // a mora najprej izbrati novo geslo — vse poti vodijo na "reset".
    if (pendingRecovery || target === "reset") { view("reset"); return; }
    if (!user) {
      // Neprijavljen: dovoljeni pogledi so login, register, forgot in reset;
      // vse drugo pelje na prijavo. ("forgot" je manjkal -> gumb "Forgot your
      // password?" ni naredil nic; popravljeno 11. 9. 2026.)
      view(["register", "forgot"].includes(target) ? target : "login");
      return;
    }
    view("loading");
    if (!profile) await loadProfile();
    if (!profile) { view("login"); return; }

    if (!profile.username) {
      // Predlog iz aplikacije (backend ga izpelje iz e-naslova ali registracije).
      const uf = $('[data-form="username"]');
      if (uf && !uf.elements.username.value && profile.app_username) uf.elements.username.value = profile.app_username;
      view("username"); return;
    }

    renderProfile();
    if (target === "invite") toggleInvite(true);
    view(["personal", "password", "delete"].includes(target) ? target : "profile");
  }

  /* ---------------------------------------------------------------
     Profil
  ---------------------------------------------------------------- */
  async function backend(path, method, body) {
    const { data } = await client.auth.getSession();
    const token = data && data.session && data.session.access_token;
    if (!token) throw new Error("not signed in");
    const r = await fetch(API + path, {
      method: method || "GET",
      headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body)
    });
    const text = await r.text();
    let json = null; try { json = JSON.parse(text); } catch (_) {}
    return { ok: r.ok, status: r.status, text, json };
  }

  async function loadProfile() {
    const { data, error } = await client.rpc("sync_my_account", { p_ref: refCode() });
    if (error) {
      console.warn("[auth] sync_my_account:", error.message);
      profile = null;
      return;
    }
    profile = data || null;

    // En profil s aplikacijo: username in avatar iz backenda (GET /me). Backend
    // je vir resnice; waitlist se mu prilagodi. Ce backend ne odgovori, stran
    // dela naprej s podatki z waitliste.
    if (profile) {
      try {
        const me = await backend("/me");
        if (me.ok && me.json) {
          profile.avatar_url = me.json.avatar_url || null;
          profile.app_username = me.json.username || null;
          if (profile.username && me.json.username && me.json.username !== profile.username) {
            profile.username = me.json.username;
            client.rpc("set_username", { p_username: me.json.username }).then(({ data: st }) => {
              if (st && st !== "ok") console.warn("[auth] waitlist username sync:", st);
            });
          }
        } else if (!me.ok) console.warn("[auth] backend /me:", me.status, me.text);
      } catch (err) { console.warn("[auth] backend /me:", err.message); }
    }
    paintAvatar();
  }

  function initial() {
    const src = (profile && profile.username) || (user && user.email) || "?";
    return src.charAt(0).toUpperCase();
  }

  function paintAvatar() {
    if (!avatarBtn) return;
    const icon = avatarBtn.querySelector(".avatarBtn__icon");
    const init = avatarBtn.querySelector(".avatarBtn__initial");
    const on = !!user;
    avatarBtn.classList.toggle("is-user", on);
    if (icon) icon.hidden = on;
    if (init) { init.hidden = !on; init.textContent = on ? initial() : ""; }
    avatarBtn.setAttribute("aria-label", on ? "Your profile" : "Log in or create an account");
  }

  function renderProfile() {
    const v = $('[data-view="profile"]');
    const av = $("[data-avatar]", v);
    if (profile.avatar_url) {
      av.textContent = "";
      const img = document.createElement("img");
      img.src = profile.avatar_url; img.alt = ""; img.loading = "lazy";
      img.style.cssText = "width:100%;height:100%;border-radius:50%;object-fit:cover;display:block";
      av.appendChild(img);
    } else av.textContent = initial();
    $("[data-name]", v).textContent   = profile.username || "";
    $("[data-mail]", v).textContent   = profile.email || (user && user.email) || "";

    const pts = Number(profile.points || 0), pend = Number(profile.pending || 0);
    $("[data-points]", v).textContent = String(pts);
    $("[data-points-label]", v).textContent =
      pts === 0
        ? (pend > 0 ? pend + " invited — waiting for them to confirm." : "No points yet. Invite a friend to get your first.")
        : (pts === 1 ? "1 point" : pts + " points") + (pend > 0 ? " · " + pend + " still to confirm" : "");

    const link = ABOUT + "?ref=" + profile.ref_code;
    const text = "Where should we go tonight? Get on the Outly list with me: " + link;
    $("[data-invite-link]", v).value = link;
    const nat = $("[data-share-native]", v);
    // Brskalnik brez Web Share (namizje) -> Share skopira povezavo in to pove.
    nat.onclick = async () => {
      if (navigator.share) {
        // iOS Safari (15. 9.): ob odprtju sistemskega menija za deljenje je stran padla
        // ("A problem repeatedly occurred") — cel zaslon z backdrop-filter: blur + animacije
        // je za WebKit ob zajemu strani prevec. Med deljenjem zameglitev izklopimo.
        const drawer = document.getElementById("authDrawer");
        if (drawer) drawer.classList.add("is-sharing");
        await new Promise(r => requestAnimationFrame(() => setTimeout(r, 60)));
        try { await navigator.share({ title: "Outly", text, url: link }); } catch (_) {}
        if (drawer) drawer.classList.remove("is-sharing");
        return;
      }
      try { await navigator.clipboard.writeText(link); } catch (_) {}
      nat.textContent = "Link copied";
      setTimeout(() => { nat.textContent = "Share"; }, 1800);
    };

    // osebni podatki
    const pf = $('[data-form="personal"]');
    pf.elements.username.value = profile.username || "";
    pf.elements.email.value    = profile.email || (user && user.email) || "";
  }

  function toggleInvite(force) {
    const box = $("[data-invite]");
    const on = typeof force === "boolean" ? force : box.hidden;
    box.hidden = !on;
    if (on) setTimeout(() => $("[data-invite-link]").select(), 50);
  }

  /* ---------------------------------------------------------------
     Dogodki v plosci
  ---------------------------------------------------------------- */
  drawer.addEventListener("click", async (e) => {
    const t = e.target.closest("[data-close],[data-go],[data-action],[data-toggle-invite],[data-toggle-more],[data-copy]");
    if (!t) return;

    if (t.hasAttribute("data-close")) { close(); return; }
    if (t.hasAttribute("data-go"))    { route(t.dataset.go); return; }
    if (t.hasAttribute("data-toggle-invite")) { toggleInvite(); return; }
    if (t.hasAttribute("data-toggle-more")) {
      // Kartica s tockami se razsiri navzdol: ugodnosti + kako do tock.
      const box = $("[data-more]"), on = box.hidden;
      box.hidden = !on;
      t.setAttribute("aria-expanded", String(on));
      $("[data-more-text]", t).textContent = on ? "Show less" : "What are points for?";
      return;
    }

    if (t.hasAttribute("data-copy")) {
      const input = $("[data-invite-link]");
      try { await navigator.clipboard.writeText(input.value); }
      catch (_) { input.select(); document.execCommand && document.execCommand("copy"); }
      t.textContent = "Copied";
      setTimeout(() => { t.textContent = "Copy"; }, 1800);
      return;
    }

    if (t.dataset.action === "logout") {
      // scope local: odjava na tej strani NE sme odjaviti vseh naprav (iOS, PWA, drugi brskalniki). Global je samo pri
      // brisanju racuna (spodaj) - racun je takrat ze izbrisan in vse seje tako ali tako ne obstajajo vec.
      await client.auth.signOut({ scope: "local" });
      close();
      return;
    }
  });

  drawer.addEventListener("submit", async (e) => {
    const form = e.target;
    if (!form.matches("form[data-form]")) return;
    e.preventDefault();
    if (busy) return;

    const kind = form.dataset.form;
    const f = form.elements;

    // validacija pred klicem
    if (f.email && !f.email.readOnly && !EMAIL_RE.test((f.email.value || "").trim())) {
      setMsg(form, "Please enter a valid email address.", "error"); f.email.focus(); return;
    }
    if (f.password && (f.password.value || "").length < 8 && kind !== "login" && kind !== "delete") {
      setMsg(form, "Password must be at least 8 characters.", "error"); f.password.focus(); return;
    }
    if (kind === "login" && !(f.password.value || "")) {
      setMsg(form, "Please enter your password.", "error"); f.password.focus(); return;
    }
    if (kind === "delete" && !(f.password.value || "")) {
      setMsg(form, "Enter your password to continue.", "error"); f.password.focus(); return;
    }
    if (kind === "password" && f.password.value !== f.password2.value) {
      setMsg(form, "The two passwords don't match.", "error"); f.password2.focus(); return;
    }
    if (kind === "register" && f.terms && !f.terms.checked) {
      setMsg(form, "Please confirm you are at least 18 and accept the Terms of Use.", "error"); f.terms.focus(); return;
    }
    if (f.username && !USER_RE.test((f.username.value || "").trim())) {
      setMsg(form, "3–20 characters: letters, numbers and underscores.", "error"); f.username.focus(); return;
    }

    // Med brisanjem se pogled ne sme zapustiti (napaka bi se zapisala na skrit obrazec): vrni/nazaj sta onemogocena.
    const zaklep = kind === "delete" ? Array.from(form.closest(".drawer__view").querySelectorAll("[data-go]")) : [];
    zaklep.forEach((x) => { x.disabled = true; });
    busy = true;
    working(form, true, kind === "login" ? "Logging in…" : kind === "forgot" ? "Sending…" : kind === "delete" ? "Deleting…" : "Saving…");
    setMsg(form, "");

    try {
      if (kind === "login") {
        const prej = user && user.id;
        const { data, error } = await client.auth.signInWithPassword({
          email: f.email.value.trim().toLowerCase(), password: f.password.value
        });
        if (error) {
          if (/email not confirmed/i.test(error.message)) {
            $('[data-view="checkmail"] [data-mail]').textContent = f.email.value.trim().toLowerCase();
            view("checkmail");
          } else setMsg(form, friendly(error), "error");
          return;
        }
        form.reset();
        // onAuthStateChange(SIGNED_IN) nadaljuje: profil ali izbira usernama. Ponovna prijava ISTEGA uporabnika (profil se prej
        // ni nalozil) zanj ni nova: plosco, ki je se na prijavi, preusmerimo tu.
        if (prej && data && data.user && data.user.id === prej && !drawer.hidden && form.closest(".drawer__view").classList.contains("is-active")) {
          await route("profile");
          if (!profile) setMsg(form, "We couldn't load your account right now. Try again in a moment.", "error");
        }
      }

      else if (kind === "register") {
        const email = f.email.value.trim().toLowerCase();
        const { data, error } = await client.auth.signUp({
          email, password: f.password.value,
          options: {
            emailRedirectTo: HOME,
            // Dokaz privolitve: katera razlicica pogojev je bila sprejeta in kdaj.
            data: { ref: refCode(), terms_version: TERMS_VERSION, terms_accepted_at: new Date().toISOString() }
          }
        });
        if (error) { setMsg(form, friendly(error), "error"); return; }
        // Supabase pri ze obstojecem naslovu ne vrne napake (da se ne razkrije,
        // kdo je registriran), ampak uporabnika brez identitet.
        if (data && data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
          setMsg(form, "This email already has an account. Log in instead.", "error");
          return;
        }
        form.reset();
        if (data && data.session) return;      // potrjevanje izklopljeno → ze prijavljen
        $('[data-view="checkmail"] [data-mail]').textContent = email;
        view("checkmail");
      }

      else if (kind === "forgot") {
        const { error } = await client.auth.resetPasswordForEmail(
          f.email.value.trim().toLowerCase(), { redirectTo: HOME }
        );
        if (error) { setMsg(form, friendly(error), "error"); return; }
        setMsg(form, "If that address has an account, a reset link is on its way.", "ok");
      }

      else if (kind === "reset" || kind === "password") {
        const { error } = await client.auth.updateUser({ password: f.password.value });
        if (error) { setMsg(form, friendly(error), "error"); return; }
        form.reset();
        if (kind === "reset") {
          pendingRecovery = false;
          history.replaceState(null, "", location.pathname + location.search);
          await loadProfile();
          route("profile");
        }
        else setMsg(form, "Password updated.", "ok");
      }

      else if (kind === "delete") {
        // Brisanje prek backenda (kot /app): preveri geslo, anonimizira narocila, izbrise racun in Supabase prijavo.
        let r;
        try { r = await backend("/me", "DELETE", { password: f.password.value }); }
        catch (err) {
          setMsg(form, err && err.message === "not signed in"
            ? "Your session has expired. Log in again."
            : "No response from the server. Log in again to check whether the account still exists.", "error");
          return;
        }
        if (r.ok) {
          form.reset();
          profile = null;
          await client.auth.signOut().catch(() => {});
          close();
          return;
        }
        // 401 tu pomeni napacno geslo (streznik: "Invalid credentials."), ne potekle seje.
        let msg;
        if (r.status === 401 && /credentials/i.test(r.text)) msg = "Wrong password.";
        else if (r.status === 401) msg = "Your session has expired. Log in again.";
        else if (r.status === 400) msg = "Enter your password to continue.";
        else if (r.status === 409) msg = (r.json && r.json.message) || "Your club has sold tickets. Transfer club ownership before deleting your account.";
        else if (r.status === 429) msg = "Too many attempts. Try again later.";
        else if (r.status === 502 || r.status === 503) msg = "We couldn't delete the account right now. Please try again.";
        else msg = "Something went wrong. Please try again.";
        setMsg(form, msg, "error");
        return;
      }

      else if (kind === "username" || kind === "personal") {
        const name = f.username.value.trim();
        // 1. aplikacija (backend preveri, da ime ni zasedeno v aplikaciji)
        let me;
        try { me = await backend("/me", "PATCH", { username: name }); }
        catch (err) { setMsg(form, "Can't reach our servers. Check your connection.", "error"); return; }
        if (me.status === 409) { setMsg(form, "That username is taken — try another.", "error"); return; }
        if (me.status === 400) {
          // Backend #218: prepovedano ime = JSON { error: "username_not_allowed" }; drugi 400 ostanejo pri obliki imena.
          const prepovedano = me.json && me.json.error === "username_not_allowed";
          setMsg(form, prepovedano ? "That username isn't allowed. Choose another." : "3–20 characters: letters, numbers and underscores.", "error");
          return;
        }
        if (!me.ok)            { setMsg(form, "Something went wrong. Please try again.", "error"); return; }
        // 2. waitlist (javni seznam); ce je tam zasedeno, aplikacija ima prednost
        const { data: st, error } = await client.rpc("set_username", { p_username: name });
        if (error) console.warn("[auth] set_username:", error.message);
        else if (st !== "ok") console.warn("[auth] set_username:", st);
        profile = Object.assign({}, profile, { username: name, app_username: name });
        paintAvatar();
        renderProfile();
        if (kind === "username") { form.reset(); view("profile"); }
        else setMsg(form, "Saved.", "ok");
      }
    } catch (err) {
      setMsg(form, friendly(err), "error");
    } finally {
      busy = false;
      zaklep.forEach((x) => { x.disabled = false; });
      working(form, false);
    }
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !drawer.hidden) close();
  });

  // Klik med zapiranjem (~320 ms) plosco znova odpre (sicer bi se namen uporabnika izgubil; pregled #97, 2. krog).
  if (avatarBtn) avatarBtn.addEventListener("click", () => (drawer.hidden || zapiralniCas !== null ? open("profile") : close()));

  /* ---------------------------------------------------------------
     Stanje seje
  ---------------------------------------------------------------- */
  // Iz naslova se ne nastavi vec (#114). PASSWORD_RECOVERY se pride iz drugega zavihka (BroadcastChannel: /app/forgot potrdi
  // KODO iz maila v glavnem odjemalcu; povezavo ?token_hash potrdi locen odjemalec, ki nicesar ne sporoci), takrat je treba
  // najprej izbrati novo geslo.
  let pendingRecovery = false;

  // supabase-js za obnovljeno sejo sprozi SIGNED_IN PRED INITIAL_SESSION: to ni nova prijava (#114, tekma s POVEZAVA).
  let povezavaCaka = !!POVEZAVA;   // dokler blok POVEZAVA spodaj se lahko odpre plosco
  let zaceto = false;
  client.auth.onAuthStateChange(async (event, session) => {
    const obnovljena = !zaceto, cakaPovezava = povezavaCaka;   // oboje ob dogodku, ne po await
    if (event === "INITIAL_SESSION") zaceto = true;
    // Znamenje ponovne prijave za izbris racuna (webapp/js/oauth.js) ne preživi odjave ali nove prijave.
    if (event === "SIGNED_OUT" || event === "SIGNED_IN") { try { sessionStorage.removeItem("outly_oauth_izbris" /* enako kot KLJUC_IZBRIS v webapp/js/supabase.js (klasicen skript ne more uvoziti) */); } catch (_) { /* brez */ } }
    const before = user && user.id;
    user = session ? session.user : null;

    if (event === "PASSWORD_RECOVERY") {
      pendingRecovery = true;
      paintAvatar();
      history.replaceState(null, "", location.pathname + location.search);
      open("reset");
      return;
    }

    if (event === "SIGNED_OUT") {
      pocisti(views.filter((v) => ["profile", "personal", "password", "username"].includes(v.dataset.view)));
      profile = null;
      paintAvatar();
      document.dispatchEvent(new CustomEvent("outly:auth", { detail: { user: null, profile: null } }));
      return;
    }

    if (user && (event === "SIGNED_IN" || event === "INITIAL_SESSION" || event === "USER_UPDATED")) {
      if (event === "USER_UPDATED" && profile) return;
      paintAvatar();
      if (pendingRecovery) { open("reset"); return; }   // najprej novo geslo
      await loadProfile();
      document.dispatchEvent(new CustomEvent("outly:auth", { detail: { user, profile } }));

      // Nova prijava: brez usernama → vprasaj zanj.
      const fresh = event === "SIGNED_IN" && before !== user.id;
      // Ob prihodu s povezavo za obnovljeno sejo plosco odpre SAMO blok POVEZAVA spodaj, sicer povozi obrazec in sporocilo.
      if (fresh && !(cakaPovezava && obnovljena)) {
        if (!drawer.hidden) route("profile");
        else if (profile && !profile.username) open("username");
      }
    } else {
      paintAvatar();
    }
  });

  // Prihod s povezavo (stara povezava iz maila): seja ostane, kakrsna je; povemo, kako naprej. Ce seje v 5 s ne dobimo
  // (potekel zeton, Supabase ne odgovarja) ali ob napaki, plosce ne odpremo: cez pol minute bi skocila cez stran.
  if (POVEZAVA) Promise.race([client.auth.getSession(), new Promise((_, ne) => setTimeout(() => ne(new Error("timeout")), 5000))]).then(async ({ data, error }) => {
    if (error) throw error;
    user = data && data.session ? data.session.user : null;
    await open(user ? (POVEZAVA === "geslo" ? "password" : "profile") : POVEZAVA === "geslo" ? "forgot" : "login");
    const pogled = drawer.querySelector(".drawer__view.is-active"), ime = pogled.dataset.view;   // besedilo po pogledu, ki se res pokaze
    const besedilo = user
      ? (ime === "password" ? "That link didn't change your account. You're still logged in, so you can set a new password here."
        : ime === "login" ? "We couldn't load your account right now. Try again in a moment."
        : "That link didn't change anything. You're still logged in with this account.")
      : POVEZAVA === "geslo" ? "For your security, this link no longer works. Enter your email and we'll send you a new reset link."
      : POVEZAVA === "napaka" ? "That link has expired or was already used. Log in, or tap “Forgot your password?” to get a new one."
      : "For your security, email links don't log you in. If you were confirming your email, log in with your password.";
    setMsg(pogled, besedilo);
    povezavaCaka = false;
  }).catch(() => { povezavaCaka = false; });

  window.OutlyAuth = {
    open, close,
    user: () => user,
    profile: () => profile
  };
})();
