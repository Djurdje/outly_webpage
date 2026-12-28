/* Vhod na domaco stran (/ in /en). Do 28. 12. 2026 je koren samo preusmeril v aplikacijo (/app/) ali na /about; zdaj je tu spletna stran,
   stare povezave pa morajo se vedno delati. Navaden skript v <head> za apex.js in vstop.js, zunanja datoteka zaradi CSP.
   - /app/... (globoka povezava, ki jo je Cloudflare postregel s korensko stranjo): preusmeri ze vstop.js, tu nic;
   - ?ref=KODA (vabilo) in vse, kar v naslovu pusti prijava (Supabase vrne potrditveni mail in ponastavitev gesla na koren z
     #access_token=..., #type=recovery ali #error=...; auth.js in webapp/js/views/prijava.js), gre na /about, kjer to obdela auth.js;
   - #hash, ki ni razdelek te strani (stare povezave outly.si/#waitlist, /#how ...), gre na /about;
   - namescena aplikacija (ikona na zacetnem zaslonu, dodana s korena) odpre aplikacijo;
   - neznana pot (Cloudflare ji vrne koren s 200) gre na /.
   Nov razdelek v stran/vir/stran.html = dodaj njegov id v RAZDELKI. replace(): Nazaj ne zanka. */
(function () {
  var RAZDELKI = ["vrh", "vsebina", "naslednji", "dogodki", "posnetek", "kaj-delamo", "partnerji", "vstopnice"];
  var PRIJAVA = ["ref", "code", "token_hash", "error", "error_code", "error_description"];
  var p = location.pathname, h = location.hash.slice(1), q = new URLSearchParams(location.search);
  function pojdi(kam) { document.documentElement.hidden = true; location.replace(kam); }   // stran naj ne blisne pred preusmeritvijo

  if (p.indexOf("/app/") === 0 && p !== "/app/") return;
  if ((h && RAZDELKI.indexOf(h) < 0) || PRIJAVA.some(function (k) { return q.has(k); })) return pojdi("/about" + location.search + location.hash);
  try { if ((window.matchMedia && matchMedia("(display-mode: standalone)").matches) || navigator.standalone === true) return pojdi("/app/" + location.search); } catch (e) { /* brez */ }
  if (["/", "/index.html", "/en", "/en/", "/en.html"].indexOf(p) < 0) return pojdi("/" + location.search);
  document.documentElement.classList.add("caka");   // naslednji dogodek se pokaze, ko so podatki tu (stran/dogodek.js; slog.css ima varovalo)
})();
