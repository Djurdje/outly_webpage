/* Vhod na domaco stran in podstrani. Do 28. 12. 2026 je koren samo preusmeril v aplikacijo (/app/) ali na /about; zdaj je tu spletna stran,
   stare povezave pa morajo se vedno delati. Navaden skript v <head> za apex.js in vstop.js, zunanja datoteka zaradi CSP.
   - /app/... (globoka povezava, ki jo je Cloudflare postregel s korensko stranjo): preusmeri ze vstop.js, tu nic;
   - ?ref=KODA (vabilo) in vse, kar v naslovu pusti prijava (Supabase vrne potrditveni mail in ponastavitev gesla na koren z
     #access_token=..., #type=recovery ali #error=...; auth.js in webapp/js/views/prijava.js), gre na /about, kjer to obdela auth.js;
   - #hash, ki ni razdelek domace strani (stare povezave outly.si/#waitlist, /#how ...), gre na /about;
   - razdelki, ki so se preselili na podstran (/#vstopnice, /#posnetek, /#quickie), gredo tja; /#dogodki, /#partnerji in /#kaj-delamo so se vedno sidra na domaci strani;
   - namescena aplikacija (ikona na zacetnem zaslonu, dodana s korena) odpre aplikacijo;
   - neznana pot (Cloudflare ji vrne koren s 200) gre na / oziroma /sl. Od 29. 12. 2026 je na korenu anglescina, slovenscina pod /sl (/en preusmeri _redirects); po jeziku brskalnika ne preusmerjamo.
   STRANI vpise stran/vir/zgradi.mjs. Nov razdelek domace strani = dodaj njegov id v RAZDELKI. replace(): Nazaj ne zanka. */
(function () {
  var STRANI = ["/", "/sl", "/team", "/sl/ekipa", "/tickets", "/sl/vstopnice", "/quickie", "/sl/quickie"];
  var RAZDELKI = ["vrh", "vsebina", "naslednji", "kaj-delamo", "events", "dogodki", "sodelovanja", "partnerji", "ekipa"];
  var PRESELJENI = { vstopnice: ["/tickets", "/sl/vstopnice", ""], posnetek: ["/quickie", "/sl/quickie", "#posnetek"], quickie: ["/quickie", "/sl/quickie", ""] };
  var PRIJAVA = ["ref", "code", "token_hash", "error", "error_code", "error_description"];
  var p = location.pathname, q = new URLSearchParams(location.search);
  function pojdi(kam) { document.documentElement.hidden = true; location.replace(kam); }   // stran naj ne blisne pred preusmeritvijo
  if (p.indexOf("/app/") === 0 && p !== "/app/") return;

  var pot = p.replace(/(\/index)?\.html$/, "").replace(/\/+$/, "") || "/", sl = pot === "/sl" || pot.indexOf("/sl/") === 0;
  var domov = pot === "/" || pot === "/sl" || STRANI.indexOf(pot) < 0;   // neznana pot ima domaco stran
  // kam gre #hash: "" = ostane tu
  function cilj(h) {
    if (!h) return "";
    if (/(^|&)(access_token|refresh_token|error|error_code|type)=/.test(h)) return "/about" + location.search + "#" + h;
    if (!domov || RAZDELKI.indexOf(h) >= 0) return "";
    if (Object.prototype.hasOwnProperty.call(PRESELJENI, h)) return PRESELJENI[h][sl ? 1 : 0] + location.search + PRESELJENI[h][2];
    return "/about" + location.search + "#" + h;
  }
  if (PRIJAVA.some(function (k) { return q.has(k); })) return pojdi("/about" + location.search + location.hash);
  var kam = cilj(location.hash.slice(1));
  if (kam) return pojdi(kam);
  try { if ((window.matchMedia && matchMedia("(display-mode: standalone)").matches) || navigator.standalone === true) return pojdi("/app/" + location.search); } catch (e) { /* brez */ }
  if (STRANI.indexOf(pot) < 0) return pojdi((sl ? "/sl" : "/") + location.search);
  // ista povezava, vpisana v zavihek, kjer je stran ze odprta: brskalnik je ne nalozi znova (brez hidden: Nazaj lahko stran vrne iz spomina)
  addEventListener("hashchange", function () { var k = cilj(location.hash.slice(1)); if (k) location.replace(k); });
  document.documentElement.classList.add("caka");   // naslednji dogodek se pokaze, ko so podatki tu (stran/dogodek.js; slog.css ima varovalo)
})();
