/* Zagonski skript (navaden, NE modul; v index.html PRED modulom). Cloudflare "Browser Cache TTL" lahko /js/* po objavi do 4 h
   streze iz predpomnilnika, zato brskalnik pomesa stare in nove module ("does not provide an export named ...").
   Prvo varovalo je oznaka ?v=... (webapp/orodja/ekipa-razlicica.mjs); ta skript ujame, kar ji uide.
   Ce koda ne zazene (napaka modula, nalaganja ali 10 s brez odziva), pokaze sporocilo in gumb "Osvezi": ta vse module
   znova prenese MIMO predpomnilnika (cache: "reload") in stran enkrat osvezi. Brez samodejnega osvezevanja (brez zanke). */
(function () {
  "use strict";
  var zagnano = false, prikazano = false;
  window.ekipaZagnano = function () { zagnano = true; };

  function glavni() {   // naslov main.js z oznako razlicice, kot je v index.html
    var m = document.querySelector('script[type="module"]');
    return (m && m.getAttribute("src")) || "/js/main.js";
  }
  function modulOd(izvor, vir) {
    // relativni uvozi: from "./x.js?v=2c8e6049aa" / import "./x.js?v=2c8e6049aa"
    var re = /(?:from|import)\s*["'](\.\/[^"']+\.js(?:\?v=\w+)?)["']/g, r = [], m;
    while ((m = re.exec(vir))) { var u = new URL(m[1], izvor); r.push(u.pathname + u.search); }
    return r;
  }
  async function prenesiVse() {
    var videno = {}, cakaj = [glavni()];
    var css = document.querySelector('link[rel="stylesheet"]');
    while (cakaj.length) {
      var pot = cakaj.pop();
      if (videno[pot]) continue;
      videno[pot] = true;
      var odg = await fetch(pot, { cache: "reload" });
      if (!odg.ok) throw new Error(String(odg.status));
      modulOd(location.origin + pot, await odg.text()).forEach(function (p) { cakaj.push(p); });
    }
    // slogi nazadnje in brez izjeme: napaka pri njih ne sme ustaviti osvezitve modulov
    if (css) await fetch(css.getAttribute("href"), { cache: "reload" }).catch(function () {});
  }
  function prikazi() {
    if (zagnano || prikazano) return;
    prikazano = true;
    var koren = document.getElementById("aplikacija");
    if (!koren) return;
    koren.textContent = "";
    var okvir = document.createElement("main"); okvir.className = "okvir";
    var kartica = document.createElement("div"); kartica.className = "prazno"; kartica.setAttribute("role", "alert");
    var naslov = document.createElement("strong"); naslov.textContent = "Strani ni bilo mogoče naložiti.";
    var besedilo = document.createElement("span"); besedilo.textContent = "Po posodobitvi se je morda pomešala stara in nova koda. Osveži stran.";
    var gumb = document.createElement("button"); gumb.type = "button"; gumb.className = "gumb gumb-sekundarni"; gumb.textContent = "Osveži";
    gumb.addEventListener("click", function () {
      gumb.disabled = true; gumb.textContent = "Osvežujem …";
      prenesiVse().then(function () { location.reload(); }, function () { location.reload(); });
    });
    kartica.appendChild(naslov); kartica.appendChild(besedilo); kartica.appendChild(gumb);
    okvir.appendChild(kartica); koren.appendChild(okvir);
    gumb.focus();
  }
  // Napaka nase kode pred zagonom: nalaganje skripta (error na elementu) ali izjema modula (npr. manjkajoc izvoz).
  window.addEventListener("error", function (ev) {
    var t = ev.target;
    if (t && t.tagName === "SCRIPT" && t.type === "module") return prikazi();
    if (!zagnano && ev.filename && ev.filename.indexOf(location.origin + "/js/") === 0) prikazi();
    else if (!zagnano && /does not provide an export|Failed to fetch dynamically imported|error loading dynamically imported|Importing a module script failed/i.test(ev.message || "")) prikazi();
  }, true);
  window.addEventListener("unhandledrejection", function (ev) {
    if (!zagnano && ev.reason && /import|module/i.test(String(ev.reason && ev.reason.message || ev.reason))) prikazi();
  });
  setTimeout(prikazi, 10000);
})();
