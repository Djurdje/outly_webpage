/* Delovni prostor ekipe Outly (outly-backend#455): skupni pomocniki zaslonov views/workspace*.js.
   Vsi klici gredo prek api.js send(). Podatki iz streznika so besedilo/atribut v htm predlogi - nikoli innerHTML. */
import { useEffect, useState } from "./lib.js";
import { t, locale } from "./i18n.js";

export const STATUSI = ["todo", "doing", "review", "done"];

export function imeStatusa(s) {
  switch (s) {
    case "todo": return t("To do");
    case "doing": return t("In progress");
    case "review": return t("In review");
    // "Done" je v i18n-sl.js ze "Koncano" (gumb); status naloge je "Narejeno": locen kljuc, v anglescini pade nazaj na "Done".
    case "done": { const p = t("Done (task)"); return p === "Done (task)" ? t("Done") : p; }
    default: return "";
  }
}

export const ime = u => (u && u.username ? "@" + u.username : "");
export const idPoti = id => encodeURIComponent(String(id));

/* Povezave iz podatkov: samo http(s) (nikoli javascript:, data: ...). Neveljavno -> null. */
export function varnaPovezava(v) {
  const s = String(v || "").trim();
  if (!s) return null;
  try { const u = new URL(s); return u.protocol === "https:" || u.protocol === "http:" ? u.href : null; } catch { return null; }
}

/* Slike samo z Cloudinaryja nase domene (res.cloudinary.com, https). */
export function varnaSlika(v) {
  try { const u = new URL(String(v || "")); return u.protocol === "https:" && u.hostname === "res.cloudinary.com" ? u.href : null; } catch { return null; }
}

/* Domena povezave za prikaz (www. skrit); cel naslov ostane v atributu. */
export function domena(href) {
  try { return new URL(href).hostname.replace(/^www\./, ""); } catch { return href; }
}

const dolzinaDneva = 86400e3;
const danes = () => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate()); };
const razcleniDatum = v => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v || ""));
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null;
};

/* Rok "YYYY-MM-DD" -> "12 Dec" (brez casovnega pasu: lokalni datum). */
export function napisRoka(v) {
  const d = razcleniDatum(v);
  if (!d) return "";
  return new Intl.DateTimeFormat(locale(), { day: "numeric", month: "short", year: d.getFullYear() === new Date().getFullYear() ? undefined : "numeric" }).format(d);
}
export function jePretecen(rok, status) {
  const d = razcleniDatum(rok);
  return !!d && status !== "done" && d.getTime() < danes().getTime();
}
export const jeDanes = rok => { const d = razcleniDatum(rok); return !!d && Math.round((d - danes()) / dolzinaDneva) === 0; };

/* Cas objave: "12 Dec, 14:05" (lokalni cas). */
export function napisCasa(iso) {
  const d = new Date(iso);
  if (!iso || Number.isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat(locale(), { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(d);
}

/** Nalaganje enega vira: { nalaga, napaka, podatki } + znova() (ohrani stare podatke) + nastavi(podatki). Zakasnel odgovor
    prejsnjega zahtevka ne povozi novega (zivo). */
export function useKlic(klic, kljuci) {
  const [s, setS] = useState({ nalaga: true, napaka: null, podatki: null });
  const [stevec, setStevec] = useState(0);
  useEffect(() => {
    let zivo = true;
    setS(x => ({ ...x, nalaga: true, napaka: null }));
    klic().then(p => { if (zivo) setS({ nalaga: false, napaka: null, podatki: p }); })
      .catch(e => { if (zivo) setS(x => ({ nalaga: false, napaka: e, podatki: x.podatki })); });
    return () => { zivo = false; };
  }, [...kljuci, stevec]);
  return [s, () => setStevec(n => n + 1), podatki => setS(x => ({ ...x, podatki }))];
}
