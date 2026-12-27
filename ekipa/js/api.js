/* Edina pot do backenda (outly-backend, pogodba #455): Bearer zeton iz seje, ob 401 ("token") enkrat osvezi sejo in ponovi,
   503 in omrezne napake NIKOLI ne odjavijo (izpad Supabase ne sme odjaviti uporabnika). Nalaganje slik na Cloudinary. */
import { supabase, imaShranjenoSejo, odjava } from "./seja.js?v=100e70dce4";

export const API_URL = "https://outly-backend-roy3.onrender.com";
const CAKANJE_MS = 30000;
export const SEJA_POTEKLA = "Seja je potekla. Prijavi se znova.";

export class ApiError extends Error {
  constructor(status, raw) { super(`API ${status}: ${raw}`); this.status = status; this.raw = raw || ""; }
}
export class NapakaDatoteke extends Error {}

export function koda(e) {
  if (!(e instanceof ApiError) || !e.raw || e.raw[0] !== "{") return "";
  try { const o = JSON.parse(e.raw); return o && typeof o.error === "string" ? o.error : ""; } catch { return ""; }
}
export function polje(e) {
  try { return String(JSON.parse(e.raw).field || ""); } catch { return ""; }
}

/* Supabase je sejo DOKONCNO zavrnil (kot webapp/js/api.js): samo to je razlog za odjavo. */
const DOKONCNO = /refresh.?token|session.?(?:not.?found|expired)|invalid.?grant|user.?(?:not.?found|banned)|banned/i;
const jeDokoncna = err => !!err && (err.name === "AuthSessionMissingError" || ([400, 401, 403, 404, 422].includes(err.status) && DOKONCNO.test(`${err.code || ""} ${err.message || ""}`)));

async function zeton() {
  let r;
  try { r = await supabase.auth.getSession(); } catch { throw new ApiError(-1, "No session."); }
  const z = (r.data && r.data.session && r.data.session.access_token) || "";
  if (!z && r.error && !jeDokoncna(r.error) && imaShranjenoSejo()) throw new ApiError(-1, "No session.");
  return z;
}

let osvezitev = null;
async function osveziSejo() {
  if (!osvezitev) {
    osvezitev = (async () => {
      let r;
      try { r = await supabase.auth.refreshSession(); } catch { return null; }
      if (r.error) return jeDokoncna(r.error) ? "" : null;
      return (r.data && r.data.session && r.data.session.access_token) || "";
    })().finally(() => { setTimeout(() => { osvezitev = null; }, 0); });
  }
  return osvezitev;
}

async function klic(pot, { method, body, z }) {
  const glave = {};
  if (z) glave.Authorization = "Bearer " + z;
  if (body !== undefined) glave["Content-Type"] = "application/json";
  const krmilnik = new AbortController();
  const casovnik = setTimeout(() => krmilnik.abort(), CAKANJE_MS);
  try {
    return await fetch(API_URL + pot, { method, headers: glave, signal: krmilnik.signal, body: body === undefined ? undefined : JSON.stringify(body) });
  } catch { throw new ApiError(-1, "No response."); } finally { clearTimeout(casovnik); }
}

export async function send(pot, { method = "GET", body } = {}) {
  const z = await zeton();
  if (!z) { await odjava(SEJA_POTEKLA); throw new ApiError(401, "Missing token."); }
  let odg = await klic(pot, { method, body, z });
  if (odg.status === 401) {
    const t = await odg.clone().text();
    if (/token/i.test(t)) {
      const nov = await osveziSejo();
      if (nov === null) throw new ApiError(-1, "No session.");
      if (nov === "") { await odjava(SEJA_POTEKLA); throw new ApiError(401, t); }
      odg = await klic(pot, { method, body, z: nov });
    }
    // 401 tudi po osvezitvi (ali 401 brez "token"): seja ni veljavna - nazaj na prijavo, ne v neskoncno vrtavko
    if (odg.status === 401) {
      const t2 = await odg.clone().text();
      await odjava(SEJA_POTEKLA);
      throw new ApiError(401, t2);
    }
  }
  const besedilo = await odg.text();
  let podatki = null;
  if (besedilo) { try { podatki = JSON.parse(besedilo); } catch { podatki = besedilo; } }
  if (!odg.ok) throw new ApiError(odg.status, typeof podatki === "string" ? podatki : JSON.stringify(podatki || {}));
  return podatki;
}

/* ---------- Cloudinary: podpis izda backend, datoteka gre neposredno (kot webapp/js/api.js naloziNaCloudinary) ---------- */
const NEPODPISANA = new Set(["signature", "apiKey", "api_key", "cloudName", "cloud_name", "resourceType", "resource_type"]);
const vSnake = k => k.replace(/[A-Z]/g, c => "_" + c.toLowerCase());
function parametriPodpisa(p) {
  const out = {};
  for (const [k, v] of Object.entries(p || {})) {
    if (NEPODPISANA.has(k) || v === undefined || v === null) continue;
    out[vSnake(k)] = Array.isArray(v) ? v.join(",") : String(v);
  }
  return out;
}
const pomanjsane = new WeakSet();
const NEPRIPRAVLJENA = "Slike ni bilo mogoče pripraviti. Izberi fotografijo JPEG ali PNG.";

/** Pomanjsa sliko v brskalniku (canvas odstrani EXIF/GPS); ob neuspehu izvirnika NIKOLI ne poslje. */
export async function pomanjsajSliko(datoteka, najvec = 1600) {
  const bitmap = await createImageBitmap(datoteka).catch(() => null);
  if (!bitmap) throw new NapakaDatoteke(NEPRIPRAVLJENA);
  const f = Math.min(1, najvec / Math.max(bitmap.width, bitmap.height));
  const c = document.createElement("canvas");
  c.width = Math.round(bitmap.width * f); c.height = Math.round(bitmap.height * f);
  const g = c.getContext("2d");
  g.fillStyle = "#ffffff"; g.fillRect(0, 0, c.width, c.height);
  g.drawImage(bitmap, 0, 0, c.width, c.height);
  bitmap.close && bitmap.close();
  const blob = await new Promise(res => { try { c.toBlob(res, "image/jpeg", 0.86); } catch { res(null); } });
  if (!blob) throw new NapakaDatoteke(NEPRIPRAVLJENA);
  pomanjsane.add(blob);
  return blob;
}

export async function naloziNaCloudinary(blob) {
  if (!pomanjsane.has(blob)) throw new NapakaDatoteke(NEPRIPRAVLJENA);
  const p = await send("/uploads/cloudinary-signature", { method: "POST" });
  if (!p || !p.signature || !p.apiKey || !p.cloudName) throw new ApiError(500, "Upload failed.");
  const f = new FormData();
  f.append("api_key", p.apiKey);
  for (const [k, v] of Object.entries(parametriPodpisa(p))) f.append(k, v);
  f.append("signature", p.signature);
  f.append("file", blob);
  let odg;
  try { odg = await fetch(`https://api.cloudinary.com/v1_1/${encodeURIComponent(p.cloudName)}/image/upload`, { method: "POST", body: f }); }
  catch { throw new ApiError(-1, "No response."); }
  const r = await odg.json().catch(() => ({}));
  if (!odg.ok || !r.secure_url) throw new ApiError(odg.status || 500, "Upload failed.");
  return r.secure_url;
}

/** Slovenska sporocila napak backenda (pogodba #455: JSON { error, field? }). */
export function sporocilo(e) {
  if (e instanceof NapakaDatoteke) return e.message;
  if (e instanceof ApiError) {
    const k = koda(e);
    if (e.status === 403 && k === "lead_only") return "To lahko naredi samo vodja razdelka.";
    if (e.status === 403 && k === "forbidden") return "To lahko naredi samo avtor ali vodja.";
    if (e.status === 400 && k === "assignee_no_access") return "Ena od izbranih oseb nima dostopa do tega razdelka. Odznači jo in poskusi znova.";
    if (e.status === 404) return "To ni več na voljo.";
    if (e.status === 400 && k === "invalid_input") {
      switch (polje(e)) {
        case "title": return "Vnesi naslov (največ 200 znakov).";
        case "body": return "Besedilo ima lahko največ 5000 znakov.";
        case "links": return "Preveri povezave: največ 5, vsaka se začne s http:// ali https://.";
        case "images": return "Preveri slike: največ 4.";
        case "due_date": case "starts_on": return "Vnesi veljaven datum.";
        case "ends_on": return "Zadnji dan mora biti po prvem, vnos pa lahko traja največ 90 dni.";
        case "start_time": return "Vnesi veljavno uro ali jo pusti prazno.";
        case "assignee_user_ids": return "Izberi lahko največ 10 različnih oseb.";
        case "priority": return "Izberi prioriteto: Nizka, Normalna, Visoka ali Nujno.";
        case "parent_task_id": return "Podnaloge ni mogoče dodati: glavna naloga ni več na voljo ali ima že največ 100 podnalog.";
        default: return "Preveri vnos in poskusi znova.";
      }
    }
    if (e.status === 401) return "Seja je potekla. Prijavi se znova.";
    if (e.status === 403) return "Za to nimaš dovoljenja.";
    if (e.status === 429) return "Preveč poskusov. Počakaj in poskusi znova.";
    if (e.status >= 500) return "Strežnik ima težave. Poskusi znova čez čas.";
    if (e.status === -1) return "Strežnik ne odgovarja. Preveri povezavo.";
  }
  return "Nekaj je šlo narobe. Poskusi znova.";
}
