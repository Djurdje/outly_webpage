/* Strani brez Supabase (support, navodila): zeton iz povezave v mailu ali iz tuje povezave ne sme ostati v naslovni vrstici in
   zgodovini. Seje tu ni; samo pobrisemo. Zunanja datoteka zaradi CSP. */
(function () {
  var KLJUCI = ["access_token", "refresh_token", "provider_token", "provider_refresh_token", "token_hash"];
  function pocisti() {
    var q = new URLSearchParams(location.search), h = new URLSearchParams(location.hash.slice(1));
    var je = function (p) { return KLJUCI.some(function (k) { return p.has(k); }); };
    var vPoizvedbi = je(q), vHashu = je(h);
    if (!vPoizvedbi && !vHashu) return;
    KLJUCI.forEach(function (k) { q.delete(k); });
    var poizvedba = vPoizvedbi ? (q.toString() ? "?" + q.toString() : "") : location.search;
    try { history.replaceState(history.state, "", location.pathname.replace(/^\/{2,}/, "/") + poizvedba + (vHashu ? "" : location.hash)); } catch (_) { /* brez */ }
  }
  pocisti();
  addEventListener("hashchange", pocisti);
})();
