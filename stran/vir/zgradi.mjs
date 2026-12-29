// Zgradi domaco stran: stran/vir/{stran.html, besedilo.json, deli/*.html, crke.json} -> index.html (slovensko, /) in en.html (anglesko, /en).
// Raba (iz korena repozitorija, brez odvisnosti):
//   node stran/vir/zgradi.mjs            zgradi obe strani
//   node stran/vir/zgradi.mjs --preveri  samo preveri, da sta strani zgrajeni iz trenutnega vira (izhod 1 = nista)
// Poženi po VSAKI spremembi v stran/ (tudi slog.css in *.js): Cloudflare kodo hrani do 4 h, zato imajo nase datoteke iz stran/ (*.js, *.css) v HTML oznako ?v=.
//
// Znacke v stran.html:  {{kljuc}} besedilo, {{povezave.x}} naslov, {{>del}} datoteka iz deli/, {{#sl}}...{{/sl}} samo za jezik,
//   {{raz:@kljuc}} / {{vrste:@kljuc}} / {{odmev:BESEDA}} velike crke Quickie kot SVG (vrstice loci |), {{json:kljuc}} podatki za skript.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";

const vir = fileURLToPath(new URL("./", import.meta.url)), koren = fileURLToPath(new URL("../../", import.meta.url));
const beri = f => readFileSync(f, "utf8");
const napake = [], napaka = s => { napake.push(s); return ""; };

const { povezave, ...jeziki } = JSON.parse(beri(vir + "besedilo.json"));
const crke = JSON.parse(beri(vir + "crke.json"));
const POT = { sl: "/", en: "/en" }, DATOTEKA = { sl: "index.html", en: "en.html" };

// oba jezika morata imeti iste kljuce
const kljuci = (o, p = "") => Object.entries(o).flatMap(([k, v]) => (v && typeof v === "object" && !Array.isArray(v) ? kljuci(v, p + k + ".") : [p + k]));
const ks = kljuci(jeziki.sl), ke = kljuci(jeziki.en);
for (const k of ks) if (!ke.includes(k)) napaka(`besedilo.json: v "en" manjka ${k}`);
for (const k of ke) if (!ks.includes(k)) napaka(`besedilo.json: v "sl" manjka ${k}`);

let predloga = beri(vir + "stran.html");
for (let i = 0; i < 3; i++) predloga = predloga.replace(/\{\{>([a-z-]+)\}\}/g, (_, d) => beri(`${vir}deli/${d}.html`).trim());

const varno = s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
// stvari, ki se ne smejo prelomiti: telefon, datum, cena, kratek predlog pred imenom
const nedeljivo = s => String(s).replace(/\+386 40 650 224/g, "+386\u00a040\u00a0650\u00a0224").replace(/(\d{1,2}\.) (?=novemb)/g, "$1\u00a0")
  .replace(/(\d{1,2}) (?=Novemb)/g, "$1\u00a0").replace(/(novembra) (2026)/g, "$1\u00a0$2").replace(/(\d) €/g, "$1\u00a0€")
  .replace(/ v Popupu/g, " v\u00a0Popupu").replace(/ at Popup/g, " at\u00a0Popup");

const manjkajoce = new Set();
const svg = (beseda, razred = "") => {
  const c = crke[beseda]; if (!c) { manjkajoce.add(beseda); return ""; }
  return `<svg class="raz${razred}" viewBox="${c.b[0]} 0 ${c.b[2] - c.b[0]} 700" preserveAspectRatio="none" aria-hidden="true" focusable="false"><path d="${c.d}"/></svg>`;
};
const odtis = pot => {
  const f = koren + pot.slice(1); if (!existsSync(f)) return napaka("ni datoteke " + pot);
  return createHash("sha256").update(readFileSync(f)).digest("hex").slice(0, 10);
};

const rabljeni = new Set();
function zgradi(j) {
  const b = jeziki[j], drugi = j === "sl" ? "en" : "sl";
  const vgrajeno = { lang: j, pot: POT[j], drugi, drugi_href: POT[drugi] };
  let t = predloga.replace(/\{\{#(sl|en)\}\}([\s\S]*?)\{\{\/\1\}\}/g, (_, l, x) => (l === j ? x : ""));
  t = t.replace(/\{\{(raz|vrste|odmev):([^}]+)\}\}/g, (_, vrsta, a) => {
    let besede = a;
    if (a[0] === "@") { const k = a.slice(1); if (!(k in b)) return napaka(`${j}: ni kljuca ${k}`); rabljeni.add(k); besede = b[k]; }
    return besede.toUpperCase().split("|").map(w => (vrsta === "odmev"
      ? `<span class="odmev">${[4, 3, 2, 1].map(n => svg(w, " o" + n)).join("")}${svg(w, " o0")}</span>` : svg(w))).join("");
  });
  t = t.replace(/\{\{([a-zA-Z0-9_.]+)\}\}/g, (_, k) => {
    if (k in vgrajeno) return vgrajeno[k];
    if (k.startsWith("povezave.")) return k.slice(9) in povezave ? varno(povezave[k.slice(9)]) : napaka("ni povezave " + k);
    if (!(k in b)) return napaka(`${j}: ni kljuca ${k}`);
    rabljeni.add(k); return varno(nedeljivo(b[k]));
  });
  // »e-naslov«, »e-pošta«, »PDF-ju« in »line-up« se ne prelomijo za vezajem
  t = t.replace(/(?<=>[^<]*)(?<![\p{L}-])(?:e-(?:naslov|pošt)\p{L}*|PDF-\p{L}+|[Ll]ine-up)/gu, '<span class="nl">$&</span>');
  // podatki za skript (zadnji, da jih nic od zgoraj ne spremeni); U+2060 = »e-posta« se ne prelomi za vezajem
  t = t.replace(/\{\{json:([a-z_]+)\}\}/g, (_, k) => { rabljeni.add(k); return JSON.stringify(b[k]).replace(/\be-(?=naslov|pošt)/g, "e-\u2060").replace(/</g, "\\u003c"); });
  // oznaka razlicice na nasi kodi
  t = t.replace(/((?:src|href)=")(\/stran\/[a-z0-9.-]+\.(?:js|css))"/g, (_, a, pot) => `${a}${pot}?v=${odtis(pot)}"`);
  const ostanek = t.match(/.{0,40}\{\{.{0,60}/); if (ostanek) napaka(`${j}: ostala je znacka: ${ostanek[0]}`);
  for (const m of t.matchAll(/<script type="application\/(?:ld\+)?json"[^>]*>([\s\S]*?)<\/script>/g)) try { JSON.parse(m[1]); } catch (e) { napaka(`${j}: pokvarjen JSON v strani: ${e.message}`); }
  if (/ style="|<style|<script>|\son[a-z]+="/.test(t)) napaka(`${j}: vgrajen slog ali skript (CSP v _headers ga ustavi)`);
  // naslovi morajo biti absolutni: relativna pot bi na /en vrnila domaco stran namesto slike
  for (const [, n] of t.matchAll(/\s(?:src|href|poster|data-lezece|data-pokoncno)="([^"]*)"/g)) {
    if (!/^(?:\/|#|https:\/\/|mailto:|tel:)/.test(n)) napaka(`${j}: relativen naslov ${n}`);
    else if (/^\/(?:stran|assets|webapp)\//.test(n) && !existsSync(koren + n.slice(1).split("?")[0])) napaka(`${j}: ni datoteke ${n}`);
  }
  return t;
}

const strani = Object.keys(DATOTEKA).map(j => [DATOTEKA[j], zgradi(j)]);
for (const k of Object.keys(jeziki.sl)) if (!rabljeni.has(k)) napaka("neuporabljen kljuc " + k);
if (manjkajoce.size) napaka(`v crke.json manjka: ${[...manjkajoce].join(", ")}\n  dodaj: python3 stran/vir/crke.py ${[...manjkajoce].map(w => `"${w}"`).join(" ")}`);
if (napake.length) { console.error("NAPAKA\n- " + napake.join("\n- ")); process.exit(1); }

if (process.argv.includes("--preveri")) {
  const stare = strani.filter(([f, t]) => !existsSync(koren + f) || beri(koren + f) !== t).map(([f]) => f);
  if (stare.length) { console.error(`Ni zgrajeno iz trenutnega vira: ${stare.join(", ")}. Pozeni: node stran/vir/zgradi.mjs`); process.exit(1); }
  console.log("Domaca stran je zgrajena iz trenutnega vira.");
} else {
  for (const [f, t] of strani) { writeFileSync(koren + f, t); console.log(`${f}  ${(Buffer.byteLength(t) / 1024).toFixed(0)} KB`); }
}
