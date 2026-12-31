/* Usmerjanje z zgodovino brskalnika: vsak zaslon ima svoj URL (/app/event/12 ...), gumb Nazaj
   v brskalniku dela, povezave se lahko delijo. Cloudflare Pages vse /app/* streze z app/index.html
   (_redirects), zato je vsak URL tudi vstopna tocka. */
import { ustvariTrgovino, useStore } from "./store.js";

const POTI = [
  ["/app", "home"],
  ["/app/search", "search"],
  ["/app/map", "map"],
  ["/app/profile", "profile"],
  ["/app/events", "events"],
  ["/app/interested", "interested"],
  ["/app/genre/:genre", "genre"],
  ["/app/event/:id", "event"],
  ["/app/club/:id", "club"],
  ["/app/soon/:slug", "soon"],   // klub "Coming soon" (brez vrstice v clubs; podatki iz GET /coming-soon)
  ["/app/tickets", "tickets"],
  ["/app/guest-lists/:id", "guest-list"],   // guest lista (gostitelj): QR, povabljeni, povabi prijatelje
  ["/app/guest/order", "guest-order"],   // vstopnice, kupljene brez racuna (#t=<zeton> iz maila / Stripove vrnitve)
  ["/app/guest/ticket", "guest-ticket"],   // vstopnica, prejeta po e-naslovu brez racuna (#t=<zeton> iz maila)
  ["/app/login", "login"],
  ["/app/register", "register"],
  ["/app/verify", "verify"],
  ["/app/forgot", "forgot"],
  ["/app/auth-callback", "oauth"],   // povratek s Googla/Appla (?code=... ali ?error=...), views/prijava.js OAuthPovratek
  ["/app/onboarding", "onboarding"],
  ["/app/language", "language"],
  ["/app/account", "account"],
  ["/app/account/personal", "personal"],
  ["/app/account/security", "security"],
  ["/app/account/preferences", "preferences"],
  ["/app/account/my-preferences", "my-preferences"],
  ["/app/account/blocked", "blocked"],
  ["/app/account/delete", "delete"],
  ["/app/account/creator", "creator"],
  ["/app/payment", "payment"],
  ["/app/help", "help"],
  ["/app/help/:id", "article"],
  ["/app/about", "about"],
  ["/app/friends", "friends"],
  ["/app/friends-plans", "friends-plans"],
  ["/app/my-clubs", "my-clubs"],
  ["/app/invites", "invites"],
  // Poslovni del (faza 4): klub je v poti, vsak klic ga poslje v glavi X-Outly-Club.
  ["/app/business/:klub", "biz"],
  ["/app/business/:klub/settings", "biz-settings"],
  ["/app/business/:klub/dashboard", "biz-dashboard"],
  ["/app/business/:klub/staff/:clan", "biz-staff"],
  ["/app/business/:klub/events", "biz-events"],
  ["/app/business/:klub/events/new", "biz-event-new"],
  ["/app/business/:klub/events/:dogodek/edit", "biz-event-edit"],
  ["/app/business/:klub/events/:dogodek/tickets", "biz-event-tickets"],
  ["/app/business/:klub/events/:dogodek/vip", "biz-event-vip"],   // lasten razpored VIP miz dogodka (organizator)
  ["/app/business/:klub/team", "biz-team"],
  ["/app/business/:klub/info", "biz-info"],
  ["/app/business/:klub/location", "biz-location"],
  ["/app/business/:klub/bar-prices", "biz-bar-prices"],
  ["/app/business/:klub/scan", "biz-scan"],
  ["/app/business/:klub/vip", "biz-vip"],
  ["/app/business/:klub/reservations", "biz-reservations"],   // Rezervacije miz (owner, manager; vratar samo ogled): seznam dogodkov
  ["/app/business/:klub/reservations/:dogodek", "biz-reservation-event"]
].map(([vzorec, ime]) => {
  const imena = [];
  const re = new RegExp("^" + vzorec.replace(/:(\w+)/g, (m, k) => { imena.push(k); return "([^/]+)"; }) + "/?$");
  return { re, imena, ime };
});

export function razcleni(pathname) {
  for (const p of POTI) {
    const m = p.re.exec(pathname);
    if (m) {
      const params = {};
      p.imena.forEach((k, i) => { params[k] = decodeURIComponent(m[i + 1]); });
      return { ime: p.ime, params };
    }
  }
  return { ime: "notfound", params: {} };
}

/* Enkratni zeton iz povezave v mailu (?token_hash=...&type=...). Povezava naj vodi sem, ne na Supabase /verify:
   stran samo pokaze gumb in potrdi sele ob kliku, zato je Googlov pregled povezave ne porabi. */
export const TIPI_POTRDITVE = ["signup", "email"];
export function zetonPovezave(pot, tipi) {
  const zeton = pot.iskanje.get("token_hash") || "";
  const tip = pot.iskanje.get("type") || "";
  return zeton && tipi.includes(tip) ? { token_hash: zeton, type: tip } : null;
}

/* Globoka povezava prek preusmeritve (webapp/vstop.js): /app/?pot=/app/event/12 -> /app/event/12.
   Samo poti znotraj aplikacije. */
(function () {
  const pot = new URLSearchParams(location.search).get("pot");
  if (!pot) return;
  try {
    // Normaliziran URL (../, %2e ...) mora ostati na istem izvoru IN pod /app/.
    const u = new URL(pot, location.origin);
    if (u.origin === location.origin && u.pathname.startsWith("/app/")) {
      history.replaceState(history.state, "", u.pathname + u.search + location.hash);
    }
  } catch { /* neveljavna pot - ostanemo na /app/ */ }
})();

/* Zetona seje iz naslova aplikacija nikoli ne prevzame (supabase.js: detectSessionInUrl false, #114) - takoj ven iz naslovne vrstice
   in zgodovine, tudi ce se # spremeni v ze odprtem zavihku. #id_token in ?code (Google, Apple: webapp/js/oauth.js) ter ?token_hash ostanejo. */
function pocistiZetonSeje() {
  const kljuci = ["access_token", "refresh_token", "provider_token", "provider_refresh_token"];
  const q = new URLSearchParams(location.search), h = new URLSearchParams(location.hash.slice(1));
  const vPoizvedbi = kljuci.some(k => q.has(k)), vHashu = kljuci.some(k => h.has(k));
  if (!vPoizvedbi && !vHashu) return;
  kljuci.forEach(k => q.delete(k));
  const poizvedba = vPoizvedbi ? (q.toString() ? "?" + q.toString() : "") : location.search;
  // //app/...: pot z dvema posevnicama bi bila naslov drugega gostitelja (SecurityError).
  try { history.replaceState(history.state, "", location.pathname.replace(/^\/{2,}/, "/") + poizvedba + (vHashu ? "" : location.hash)); } catch { /* brez */ }
}
pocistiZetonSeje();
window.addEventListener("hashchange", pocistiZetonSeje);

/* /app brez posevnice ni v obsegu service workerja (/app/) - kanonicni naslov je /app/ (sicer brez povezave ne dela). */
if (location.pathname === "/app") history.replaceState(history.state, "", "/app/" + location.search + location.hash);

let stevec = (history.state && history.state.k) || 0;
let globina = (history.state && history.state.g) || 0;
const drsenja = new Map();   // kljuc vnosa -> scrollY

function trenutno(smer) {
  const { ime, params } = razcleni(location.pathname);
  return {
    ime, params, smer,
    pot: location.pathname,
    iskanje: new URLSearchParams(location.search),
    kljuc: (history.state && history.state.k) || 0
  };
}

if (!history.state || history.state.k === undefined) {
  history.replaceState({ k: stevec, g: globina }, "", location.href);
}

export const usmerjanje = ustvariTrgovino(trenutno("zacetek"));
export const usePot = () => useStore(usmerjanje);

/* Varovalo odhoda (urejevalnik VIP tlorisa): zaslon z neshranjenimi spremembami nastavi funkcijo, ki vrne false,
   ce uporabnik ostane. Velja za povezave in gumb Nazaj v aplikaciji ter za gumb Nazaj brskalnika. */
let varovalo = null;
export function nastaviVarovalo(fn) { varovalo = typeof fn === "function" ? fn : null; }

export function navigiraj(url, { zamenjaj = false } = {}) {
  const cilj = new URL(url, location.origin);
  if (cilj.pathname === "/app") cilj.pathname = "/app/";
  if (cilj.origin !== location.origin || !cilj.pathname.startsWith("/app")) { location.href = cilj.href; return; }
  if (cilj.pathname + cilj.search === location.pathname + location.search && !zamenjaj) return;
  if (varovalo && !varovalo()) return;
  drsenja.set(usmerjanje.get().kljuc, window.scrollY);
  stevec += 1;
  if (zamenjaj) history.replaceState({ k: stevec, g: globina }, "", cilj.pathname + cilj.search);
  else { globina += 1; history.pushState({ k: stevec, g: globina }, "", cilj.pathname + cilj.search); }
  usmerjanje.set(trenutno(zamenjaj ? "zamenjava" : "naprej"));
}

/** Nazaj v aplikaciji: ce smo prisli od drugod (deljena povezava), gremo na Home. */
export function nazaj(rezerva = "/app") {
  if (varovalo && !varovalo()) return;
  if (globina > 0) history.back();
  else navigiraj(rezerva, { zamenjaj: true });
}

let vracam = false;   // popstate zaradi nase razveljavitve (uporabnik je ostal na zaslonu)
window.addEventListener("popstate", () => {
  if (vracam) { vracam = false; return; }
  if (varovalo && !varovalo()) {
    // Gumb Nazaj brskalnika: URL se je ze spremenil - vrnemo se na zaslon, kjer smo bili.
    vracam = true;
    history.go(((history.state && history.state.k) || 0) < usmerjanje.get().kljuc ? 1 : -1);
    return;
  }
  drsenja.set(usmerjanje.get().kljuc, window.scrollY);
  globina = (history.state && history.state.g) || 0;
  usmerjanje.set(trenutno("nazaj"));
});

/** Po izrisu zaslona: ob "nazaj" obnovi drsenje (podatki pridejo asinhrono - poskusa do 1,5 s). */
export function obnoviDrsenje(pot) {
  if (pot.smer !== "nazaj") { window.scrollTo(0, 0); return; }
  const cilj = drsenja.get(pot.kljuc) || 0;
  const zacetek = performance.now();
  const poskusi = () => {
    const najvec = document.documentElement.scrollHeight - window.innerHeight;
    if (najvec >= cilj || performance.now() - zacetek > 1500) { window.scrollTo(0, Math.min(cilj, Math.max(0, najvec))); return; }
    requestAnimationFrame(poskusi);
  };
  requestAnimationFrame(poskusi);
}

/* Klik na <a href="/app/..."> ne nalozi strani znova. */
document.addEventListener("click", e => {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  const a = e.target.closest && e.target.closest("a[href]");
  if (!a || a.target === "_blank" || a.hasAttribute("download")) return;
  const href = a.getAttribute("href");
  if (!href || !href.startsWith("/app")) return;
  e.preventDefault();
  navigiraj(href);
});
