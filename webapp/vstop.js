/* Globoke povezave spletne aplikacije (outly.si/app/event/12 ...). VAROVALO: streze jih pravilo "/app/* /app/ 200" iz _redirects.
   Do 28. 12. 2026 je bil cilj pravila /app/index.html, tako pravilo pa Cloudflare zavrze (29. 9. 2026: osvezitev /app/map je
   vrnila domaco stran) - za neznano pot vrne korensko index.html (nacin SPA, ker ni 404.html). Ce pravilo spet kdaj ne dela, pomaga to.
   Ta skript je prvi v index.html (takoj za webapp/apex.js, ki preusmeri www.outly.si na outly.si; na outly.si ne naredi nic): ce se domaca stran nalozi na poti /app/..., takoj preusmeri v
   lupino aplikacije, ki pot prebere iz ?pot= (usmerjanje.js). Zunanja datoteka zaradi CSP. */
(function () {
  var p = location.pathname;
  if (p.indexOf("/app/") === 0 && p !== "/app/") {
    document.documentElement.hidden = true;   // domaca stran naj ne blisne pred preusmeritvijo
    // #fragment ostane v brskalniku (ne gre v ?pot na streznik).
    location.replace("/app/?pot=" + encodeURIComponent(p + location.search) + location.hash);
  }
})();
