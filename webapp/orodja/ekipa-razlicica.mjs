/* Dvigne razlicico kode ekipa.outly.si: doda ?v=<oznaka> vsem povezavam na nase JS/CSS datoteke (index.html in uvozi med moduli).
   Zakaj: Cloudflare kodo /js/* in /css/* hrani v brskalniku 4 h (povozi _headers), index.html pa ne. Brez nove oznake bi clan ekipe
   po objavi do 4 h videl staro ali mesano stran. POZENI PRED VSAKO OBJAVO, ki spremeni ekipa/js, ekipa/css ali ekipa/config.js:
     node webapp/orodja/ekipa-razlicica.mjs            nova oznaka (odtis vsebine)
     node webapp/orodja/ekipa-razlicica.mjs --preveri  samo preveri, ali je oznaka prava in povsod enaka (izhod 1 = ni) */
import { readFileSync, writeFileSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
const koren = fileURLToPath(new URL("../../ekipa/", import.meta.url));
const js = readdirSync(koren + "js").filter(f => f.endsWith(".js")).sort().map(f => "js/" + f);
const beri = f => readFileSync(koren + f, "utf8");
const UVOZ = /((?:from|import)\s*["']\.\/[\w-]+\.js)(?:\?v=\w+)?(["'])/g;
const VIR = /((?:src|href)="\/(?:js\/|css\/|config)[\w./-]*?\.(?:js|css))(?:\?v=\w+)?(")/g;
const oznaci = (f, v) => beri(f).replace(f === "index.html" ? VIR : UVOZ, (_, a, b) => a + (v ? "?v=" + v : "") + b);
const datoteke = ["index.html", ...js];
const odtis = createHash("sha256");
for (const f of [...datoteke.map(f => [f, oznaci(f, "")]), ...["css/ekipa.css", "config.js"].map(f => [f, beri(f)])]) odtis.update(f[0] + "\0" + f[1] + "\0");
const v = odtis.digest("hex").slice(0, 10);
const stare = datoteke.filter(f => beri(f) !== oznaci(f, v));
if (process.argv.includes("--preveri")) {
  if (stare.length) { console.error("Zastarela oznaka: " + stare.join(", ") + ". Pozeni: node webapp/orodja/ekipa-razlicica.mjs"); process.exit(1); }
  console.log("Oznaka je prava: " + v);
} else { for (const f of stare) writeFileSync(koren + f, oznaci(f, v)); console.log(`Oznaka ${v}, spremenjenih datotek: ${stare.length}`); }
