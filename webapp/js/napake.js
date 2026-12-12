/* Razumljiva sporocila napak - prevod iOS APIErrorMessages.swift in SupabaseAuthError.
   Surovega besedila streznika uporabnik nikoli ne vidi (razen izjeme "you must be at least",
   kot na iOS). Pravila so podnizi v besedilu odgovora, v istem vrstnem redu kot na iOS. */
import { t, tn } from "./i18n.js";

export class ApiError extends Error {
  constructor(status, raw, retryAfter = 0) {
    super(`API ${status}: ${raw}`);
    this.status = status;   // -1 = ni odgovora (omrezje)
    this.raw = raw || "";
    this.retryAfter = retryAfter;   // sekunde iz glave Retry-After (0 = ni znana)
  }
}

/* Datoteka (slika/video) ni primerna za nalaganje ali je ne moremo ocistiti metapodatkov (lokacija): nalaganje se zavrne,
   izvirnika NIKOLI ne posljemo (outly_webpage#79). `message` je ze preveden, uporabnik ga vidi tak, kot je (sporocilo()). */
export class NapakaDatoteke extends Error {
  constructor(sporocilo, vzrok) { super(sporocilo); this.name = "NapakaDatoteke"; this.vzrok = vzrok; }
}

/* Semafor nakupov (backend #111): POST .../orders vrne 503 + Retry-After, ko hkrati kupuje preveliko ljudi.
   Nakupa NE ponavljamo samodejno: uporabnik ponovno pritisne gumb, zaslon pa pri ponovitvi ISTEGA nakupa
   poslje ISTI Idempotency-Key (api.js kljucNakupa; backend #123), zato ponovni klik ne ustvari drugega narocila.
   Gumb za nakup je pri VSAKEM 503 na nakupu nekaj sekund onemogocen (jeNakup503), sporocilo o navalu pa se
   pokaze samo, ko telo 503 vsebuje "too many purchases", "server busy" ali "service temporarily unavailable"
   (jeNakupZaseden; usklajeno z iOS, outly-app #51). Vsak drug 503 (HTML ob izpadu, payments, auth) dobi svoje ali
   splosno sporocilo (sporocilo()).
   Retry-After brskalnik cez CORS vidi, odkar ga backend razkrije (#123, exposedHeaders); do takrat (in ce glave
   ni) velja privzeto: 5 s za 503, 2 s za 409 request_in_progress. */
export const NAKUP_PREMOR_S = 5;
export const jeNakup503 = e => e instanceof ApiError && e.status === 503;
export function jeNakupZaseden(e) {
  return jeNakup503(e) && /too many purchases|server busy|service temporarily unavailable/i.test(e.raw);
}
export function nakupPocakajS(e, privzeto = NAKUP_PREMOR_S) {
  const s = e instanceof ApiError ? Number(e.retryAfter) : 0;
  return s >= 1 ? Math.min(Math.ceil(s), 30) : privzeto;
}

/* Napake idempotentnega kljuca (backend #123) in 409 demo_club (backend #243) so JSON { error, message }; ostali odgovori nakupa so navadno besedilo.
   Koda se bere iz `raw` (ApiError hrani telo kot besedilo). */
export function kodaNapake(e) {
  if (!(e instanceof ApiError) || !e.raw || e.raw[0] !== "{") return "";
  try { const o = JSON.parse(e.raw); return o && typeof o.error === "string" ? o.error : ""; } catch { return ""; }
}
/* 409 request_in_progress: isti nakup se se obdeluje - pocakaj Retry-After (privzeto 2 s) in pritisni znova z ISTIM kljucem. */
export const jeNakupVObdelavi = e => e instanceof ApiError && e.status === 409 && kodaNapake(e) === "request_in_progress";
export const NAKUP_V_OBDELAVI_S = 2;
/* 422 idempotency_key_reused: isti kljuc z drugo vsebino - zaslon zamenja kljuc (nov nakup), uporabnik pritisne znova. */
export const jeKljucPonovljen = e => e instanceof ApiError && e.status === 422 && kodaNapake(e) === "idempotency_key_reused";
/* 409 order_not_active: kljuc je se vezan na narocilo, ki ni vec aktivno (refunded/cancelled/...). Zaslon kljuc ZAVRZE
   (nov ob naslednjem kliku); razlocujemo samo po kodi `error`, drugi 409 ("already booked", request_in_progress) so svoji. */
export const jeNarociloNeaktivno = e => e instanceof ApiError && e.status === 409 && kodaNapake(e) === "order_not_active";
/* Osvezitev seje ni uspela (api.js trenutniZeton / osveziSejo): zahtevek na nakupu NI odsel (ali je dobil 401), torej
   narocilo ni nastalo - "may have gone through" bi bilo napacno. */
export const jeOsvezitevSeje = e => e instanceof ApiError && e.status === -1 && e.raw === "Could not refresh session.";
/* 400 invalid_idempotency_key: kljuc je strezniku neveljaven - zavrzi, naslednji klik dobi nov. */
export const jeKljucNeveljaven = e => e instanceof ApiError && e.status === 400 && kodaNapake(e) === "invalid_idempotency_key";
/* Nerazresen izid: narocilo je morda nastalo (brez odgovora, timeout, prekinjena povezava, 409 request_in_progress).
   Neuspela osvezitev seje to NI (zahtevek ni odsel). Samo po takem izidu se list ob ponovnem odprtju predizpolni. */
export const jeNerazresenIzid = e => jeNakupVObdelavi(e) || (e instanceof ApiError && e.status === -1 && !jeOsvezitevSeje(e));
/* Napake, po katerih se kljuc zavrze (nov nakup): 422, 400 neveljaven kljuc, 409 order_not_active, 409 free_limit,
   409 seller_incomplete, 409 demo_club (narocila ni nastalo). */
export const jeKljucZavrzen = e => jeKljucPonovljen(e) || jeKljucNeveljaven(e) || jeNarociloNeaktivno(e) || jeMejaBrezplacnih(e) || jeProdajalecNepopoln(e) || jeDemoKlub(e);
/* Izid napake nakupa za shrambo kljucev (api.js oznaciIzidNakupa): "zavrzen" (nov nakup), "neposlan" (zahtevek ni odsel),
   "nerazresen" (narocilo je morda nastalo) ali "dokoncen". */
export function izidNakupa(e) {
  if (jeKljucZavrzen(e)) return "zavrzen";
  if (jeOsvezitevSeje(e)) return "neposlan";
  return jeNerazresenIzid(e) ? "nerazresen" : "dokoncen";
}
/* Brez odgovora (timeout, izgubljena povezava): narocilo je morda nastalo; ponovni klik z istim kljucem je varen. */
export function nakupBrezOdgovoraSporocilo() {
  return t("Your purchase may have gone through — tap the button again to check (you won't be charged twice).");
}
/* Sporocilo napake pri nakupu (vstopnice, VIP): loci "ni odgovora na nakupu" od neuspele osvezitve seje. */
export function nakupNapakaSporocilo(e) {
  if (jeOsvezitevSeje(e)) return sporocilo(e);   // status -1: "No response from the server. Check your connection."
  if (e && e.status === -1) return nakupBrezOdgovoraSporocilo();
  return sporocilo(e);
}
/* Stripova seja je potekla (checkout_expired, ali 409 order_not_active pri ponovitvi): povezave ne odpiramo, naslednji pritisk je nov nakup. */
export function potekloPlacilo() {
  return t("The payment session expired. Please try again.");
}
/* Odlozeno placilo (order.payment_processing, backend krog 2): kupec je placal, banka denarja se ni potrdila. Ni potekla seja. */
export function placiloVObdelavi() {
  return t("Your payment is being processed by your bank. We'll update your tickets when it's confirmed.");
}
/* pending brez povezave, brez poteka in brez obdelave: Stripova seja se ustvarja. */
export function placiloNepripravljeno() {
  return t("The payment page isn't ready yet. Please try again.");
}
/* 409 free_limit: brezplacnih vstopnic za ta dogodek je na osebo omejeno (backend 2c). Narocilo ni nastalo: kljuc se zavrze. */
export const jeMejaBrezplacnih = e => e instanceof ApiError && e.status === 409 && kodaNapake(e) === "free_limit";
/* 409 seller_incomplete (backend #219): klub (v zivem Stripu) se nima popolnih podatkov prodajalca. Narocilo NI nastalo, zato izid ni
   "nerazresen" (list se ne predizpolni, ni napotka "may have gone through"); kljuc se zavrze (kot free_limit), da se po dopolnitvi
   podatkov nakup ne veze na zavrnjen poskus. Velja za POST /events/:id/orders, .../tables/:id/orders in /guest/events/:id/orders. */
export const jeProdajalecNepopoln = e => e instanceof ApiError && e.status === 409 && kodaNapake(e) === "seller_incomplete";
/* 409 "The ticket price has changed." (backend #277 N2, nakup vstopnic z expected_price_cents): narocila ni; zaslon dogodek prebere znova.
   VIP ima svoje besedilo ("The table price has changed."), zato preverjamo "ticket price". */
export const jeCenaVstopniceSpremenjena = e => e instanceof ApiError && e.status === 409 && /ticket price has changed/i.test(e.raw);
/* 409 demo_club (backend #243): klub je demo, nakup ni mogoc (razen adminu). Narocilo NI nastalo: kljuc se zavrze, izbira ostane. */
export const jeDemoKlub = e => e instanceof ApiError && e.status === 409 && kodaNapake(e) === "demo_club";
/* 400 promo_code_invalid (backend, samo statistika): neznana, neaktivna ali za ta dogodek neveljavna promo koda. Narocila NI; kljuc
   nakupa ostane (koda ni del identitete kljuca, 400 ne ustvari narocila ne zapisa kljuca), kupec kodo popravi ali izbrise in kupi znova. */
export const jePromoKodaNeveljavna = e => e instanceof ApiError && e.status === 400 && kodaNapake(e) === "promo_code_invalid";
export function nakupZasedenoSporocilo() {
  return t("Lots of people are buying right now. Please try again in a few seconds.");
}

export class AuthError extends Error {
  constructor(status, code, message) {
    super(message || code || "auth error");
    this.status = status;
    this.code = code || "";
  }
}

const PRAVILA = [
  // Meje nakupa (backend krog 2): golo besedilo 409, tudi za prijavljenega kupca (gostSporocilo jih ima ze prej za goste).
  ["you have too many payments still processing", "You have too many payments still processing. Wait for your bank to confirm them."],
  ["you already have an unfinished payment", "You already have an unfinished payment for this event. Please wait up to 30 minutes for it to expire, then try again."],
  ["you have too many unfinished payments", "You have too many unfinished payments. Please wait up to 30 minutes for them to expire, then try again."],
  ["invalid or expired code", "The code is wrong or has expired. Request a new one."],
  ["too many attempts", "Too many wrong attempts. Request a new code."],
  ["code must be 6 digits", "Enter the code from the email."],
  ["password too short", "Password must be at least 8 characters."],
  ["email not verified", "Your email is not verified yet."],
  ["locked", "Too many failed logins. Try again in 15 minutes."],
  ["invalid credentials", "Wrong email or password."],
  ["username too short", "Username must be at least 3 characters."],
  ["username too long", "Username can have at most 20 characters."],
  ["username invalid", "Username can contain only letters, numbers and underscore."],
  ["username already in use", "That username is already taken."],
  ["phone must be", "Enter the phone number with country code, e.g. +386 41 123 456."],
  ["phone number already in use", "That phone number is already used by another account."],
  ["refresh token", "Your session has expired. Please log in again."],
  ["invalid token", "Your session has expired. Please log in again."],
  ["missing token", "Your session has expired. Please log in again."],
  ["auth service unavailable", "Sign-in service is temporarily unavailable. Please try again."],
  // Meja racuna je 18 (Martin, 19. 10. 2026). "15 years" = backend pred svojo objavo te spremembe (odjemalec ze preveri 18).
  ["at least 18 years", "You must be at least 18 years old to use Outly."],
  ["at least 15 years", "You must be at least 18 years old to use Outly."],
  // Poslovni del (faza 4) - kot iOS APIErrorMessages
  ["club name is required", "Enter the club name."],
  ["lat and lng", "Location could not be saved. Try again."],
  ["invalid club data", "Some club data is out of range. Check the values and try again."],
  ["invalid value type", "Please check what you entered and try again."],
  ["title is required", "Enter a title."],
  // Naslov dogodka najvec 200 znakov (backend, 23. 10. 2026): 400 golo besedilo "Title is too long (max 200 characters)."
  ["title is too long", "The title can have at most 200 characters."],
  ["title must be a string", "Enter a title."],
  ["startat must be", "Enter a valid start date."],
  ["endat must be", "Enter a valid end date."],
  ["ticketpricecents", "Enter the price as a number, e.g. 12.50."],
  ["minage must be", "Minimum age must be between 0 and 99."],
  ["capacity must be", "Capacity must be a whole number between 1 and 100000."],
  ["status must be", "Invalid event status."],
  ["own club", "You can only manage events of your own club."],
  ["not_top_event", "Only your three most popular past events can have a video. This keeps your club page fast to open."],
  ["recap video can only be added", "A video can only be added after the event has ended."],
  ["barprices", "Check the bar prices: each item needs a name (max 60) and a price up to 1000 €."],
  ["galleryurls", "Photo upload failed. Please try again."],
  ["your role in the club does not allow", "You do not have permission to do that."],
  ["not in a club team", "You are not in a club team."],
  ["event not found", "This event no longer exists."],
  ["club not found", "This club is not available."],
  ["country must be", "Choose your country."],
  ["unknown_genres", "One of the selected genres is not available. Reload and try again."],
  ["genres must be", "Select at least one genre."],
  ["nothing to update", "Nothing to save."],
  ["event_ended", "This event has already ended."],
  ["already used", "This ticket was already used."],
  ["ticket not found", "This ticket is not available anymore."],
  ["no longer valid", "This ticket is no longer valid."],
  ["quantity must be", "Choose between 1 and 10 tickets."],
  // Pavza prodaje (backend 055): "Ticket sales are paused. This event is not on sale right now." - pred splosnim "not on sale".
  ["sales are paused", "Ticket sales are paused. Check back later."],
  ["not on sale", "This event is not on sale."],
  ["no tickets on outly", "Tickets for this event are not sold on Outly."],
  ["already started", "This event has already started."],
  ["already ended", "This event has already ended."],
  ["have not opened", "Ticket sales have not opened yet."],
  ["sales are closed", "Ticket sales are closed."],
  ["tickets left", "Not enough tickets left."],
  ["not enough tickets", "Not enough tickets left."],
  // VIP mize (kupec): mizo je vmes kupil nekdo drug / paket ni izbran ali ni od tega kluba
  ["already booked", "This table is already booked."],
  // Nakup vstopnic (backend #277 N2) pred splosnim "price has changed", ki je VIP.
  ["ticket price has changed", "The ticket price has changed. Check the new price and try again."],
  ["price has changed", "The table price has changed. Check the new price and try again."],
  ["table not found", "This table is not available anymore."],
  ["choose a bottle package", "Choose a bottle for your table."],
  ["package does not belong", "Choose a bottle for your table."],
  ["payments are not available", "Payments are not available yet."],
  ["does not accept online payments", "This club does not accept online payments yet."],
  ["already exists", "An account with this email or username already exists."],
  ["already registered", "An account with this email or username already exists."]
];

/* Pravila, ki morajo pred splosnim "date of birth" (prenos vstopnice govori o prijateljevem datumu). */
const PREDNOSTNA = [
  // Nakup brez datuma rojstva (403, backend preveriStarostKupca): pred splosnim "date of birth" spodaj, sicer bi kupec dobil "Enter a valid date of birth".
  ["add your date of birth", "Add your date of birth in Personal info to buy tickets."],
  ["you can only invite friends", "You can only invite friends."],
  ["guest list is closed", "This guest list is closed."],
  ["already checked in", "Already checked in."],
  ["guest list tickets can't be transferred", "Guest list tickets can't be transferred."],
  ["valid email is required", "Enter your friend's email address."],
  ["no outly account with this email", "No Outly account with this email. Ask your friend to sign up first."],
  ["no outly account with this username", "No Outly account with this username."],
  ["already hold this ticket", "That is your own email."],
  ["not verified yet", "Your friend's account is not verified yet."],
  ["must add a date of birth", "Your friend must add a date of birth in the app before receiving this ticket."],
  ["friend must be at least", "Your friend is too young for this event."],
  ["club_has_orders", "Your club has sold tickets. Transfer club ownership before deleting your account."],
  ["already_invited", "This person already has a pending invitation from your club."],
  ["already_member", "You are already in this club's team."],
  ["is_owner", "You own a club, so you can't join another team."],
  ["invitation not found", "This invitation is no longer available."],
  ["already_friends", "You are already friends."],
  ["already_requested", "A friend request is already pending."],
  ["already pending", "You already have an application waiting for review."],
  ["can't add yourself", "You can't add yourself."],
  ["businessname is required", "Enter the business name (at least 2 characters)."],
  ["contactname is required", "Enter the contact person's name."],
  ["phone must contain", "Enter a valid phone number, e.g. +386 41 123 456."]
];

function prevediApi(e) {
  // Najprej kode novih primerov (JSON { error, message }): njihovo besedilo ne sme zadeti splosnih pravil spodaj.
  switch (kodaNapake(e)) {
    // PATCH /me complete_onboarding brez datuma rojstva (backend, 23. 10. 2026): 400 { error, message }. Datum rojstva ostane obvezen.
    case "date_of_birth_required": if (e.status === 400) return t("Date of birth is required."); break;
    case "request_in_progress": return t("Your previous attempt is still being processed. Please try again in a moment.");
    case "promo_code_invalid": if (e.status === 400) return t("This promo code is not valid for this event."); break;
    case "idempotency_key_reused":
    case "invalid_idempotency_key": return t("Something changed, please try again.");
    // order_not_active = naroilo ni vec aktivno: potek seje, preklic, zavrnjeno placilo (SEPA) ali vracilo - ne trdimo, da je potekla seja.
    case "order_not_active": return t("Your previous payment is no longer active. Please try again.");
    // Podatki prodajalca kluba (backend #94): spreminja jih samo lastnik, manager dobi 403 owner_only.
    case "owner_only": return t("Only the club owner can change seller details.");
    case "free_limit": return t("You've reached the limit of free tickets for this event.");
    // Nakup pri klubu brez popolnih podatkov prodajalca (backend #219, 409 JSON). Isto besedilo kot iOS; gumb za nakup ostane viden.
    case "seller_incomplete": if (e.status === 409) return t("Purchases aren't available yet: the organizer hasn't completed their seller details."); break;
    // 409 demo_club (backend #243; demo klubov v produkciji ni vec): nevtralno besedilo, isto kot iOS.
    case "demo_club": if (e.status === 409) return t("Tickets aren't on sale in the app yet."); break;
    // Rezervacija VIP mize za placilo na vratih (backend, 23. 10. 2026; 409 JSON { error, message }).
    case "reservation_limit": if (e.status === 409) return t("You already have a table reserved for this event."); break;
    case "vip_pay_in_app": if (e.status === 409) return t("Tables for this event are paid in the app."); break;
    case "vip_pay_at_door": if (e.status === 409) return t("Tables for this event are now paid in cash at the door. Choose a table again."); break;
    case "event_started": if (e.status === 409) return t("This event has already started."); break;
    // Prenos vstopnice prijatelju brez racuna (POST /tickets/:id/transfer z allow_guest)
    case "age_confirmation_required": {
      let n = 0;
      try { n = Number(JSON.parse(e.raw).min_age) || 0; } catch { /* brez */ }
      return n > 0 ? t("Please confirm that the person you are sending this ticket to is at least {n} years old.", { n }) : t("Please confirm the age of the person you are sending this ticket to.");
    }
    case "guest_transfer_disabled": return t("Sending a ticket to someone without an Outly account is not available yet.");
    case "guest_transfer_limit": return t("You have sent too many tickets to people without an Outly account today. Try again later.");
    case "invalid_email": return t("Enter your friend's email address.");
    // PATCH /me: prepovedano/neprimerno uporabnisko ime (backend #218, 400 JSON). Pred splosnim 400; drugi 400 pri imenu ostanejo po besedilu.
    case "username_not_allowed": if (e.status === 400) return t("That username isn't allowed. Choose another."); break;
    // URL polja (backend #269, 400 { error: "invalid_url", field }): besedilo po polju.
    case "invalid_url": if (e.status === 400) {
      let polje = "";
      try { polje = String(JSON.parse(e.raw).field || ""); } catch { /* brez */ }
      if (polje === "ticket_url") return t("Ticket link must start with http:// or https://.");
      if (polje === "website") return t("Enter a valid website link, e.g. https://club.si.");
      if (polje === "instagram") return t("Enter an Instagram username or a link starting with https://.");
      return t("The image link is not valid. Upload the image again.");
    } break;
    // Minil dogodek (backend #255, I42, 409 { error: "event_finished", message }): odpovedi ali spremembe datuma ni, vracila uredi Outly.
    case "event_finished": if (e.status === 409) return /date/i.test(e.raw)
      ? t("This event has already started or taken place, so its date can't be changed. Contact Outly.")
      : t("This event has already taken place. Outly handles refunds."); break;
    // Kapaciteta pod prodanim (backend 055, 400 { error: "capacity_below_sold", sold }).
    case "capacity_below_sold": if (e.status === 400) {
      let n = null;
      try { const v = JSON.parse(e.raw).sold; n = v == null ? null : Number(v); } catch { /* brez */ }
      return Number.isFinite(n) ? t("Capacity can't be lower than the number of tickets already sold ({n}).", { n }) : t("Capacity can't be lower than the number of tickets already sold.");
    } break;
  }
  const s = e.raw.toLowerCase();
  // Guest lista (pogodba 8. 10. 2026): besedila s spremenljivko (stevilo mest, uporabnisko ime) pred splosnimi pravili.
  const mesta = /only (\d+) spots? left/.exec(s);
  if (mesta) return tn("Only 1 spot left.", "Only {n} spots left.", Number(mesta[1]));
  const ze = /^"?(.+?) is already on your guest list/i.exec(e.raw.trim());
  if (ze) return t("{name} is already on your guest list.", { name: ze[1] });
  const mlad = /^"?(.+?) is under (\d+)/i.exec(e.raw.trim());
  if (mlad) return t("{name} is under {n}.", { name: mlad[1], n: mlad[2] });
  for (const [podniz, sporocilo] of PREDNOSTNA) if (s.includes(podniz)) return t(sporocilo);
  if (s.includes("dateofbirth") || s.includes("date of birth")) {
    if (s.includes("future")) return t("Date of birth cannot be in the future.");
    if (s.includes("plausible")) return t("That date of birth does not look right.");
    return t("Enter a valid date of birth.");
  }
  // Nakup za 18+ (backend preveriStarostKupca): "You must be at least 18 to buy tickets for this event." / "... to buy a table with a
  // bottle package." Meja je v besedilu, zato prevod z mejo ({n}); neznano besedilo (druga zahteva) streznik pove sam, kot na iOS.
  const starost = /you must be at least (\d+) to buy (tickets for this event|a table with a bottle package)/.exec(s);
  if (starost) {
    return starost[2].startsWith("a table")
      ? t("You must be at least {n} to buy a table with a bottle package.", { n: starost[1] })
      : t("You must be at least {n} to buy tickets for this event.", { n: starost[1] });
  }
  if (s.includes("you must be at least") && !/at least 1[58] years/.test(s)) return e.raw;
  for (const [podniz, sporocilo] of PRAVILA) if (s.includes(podniz)) return t(sporocilo);
  switch (true) {
    case e.status === 400: return t("Please check what you entered and try again.");
    case e.status === 401: return t("Your session has expired. Please log in again.");
    case e.status === 403: return t("You do not have permission to do that.");
    case e.status === 404: return t("Not found.");
    case e.status === 409: return t("This is already in use.");
    case e.status === 429: return t("Too many attempts. Please wait a while and try again.");
    case e.status >= 500: return t("The server is having trouble. Please try again later.");
    case e.status === -1: return t("No response from the server. Check your connection.");
    default: return t("Something went wrong. Please try again.");
  }
}

function prevediAuth(e) {
  switch (e.code) {
    case "invalid_credentials": return t("Wrong email or password.");
    case "email_not_confirmed": return t("Your email is not verified yet.");
    case "user_already_exists":
    case "email_exists": return t("That email is already registered. Sign in instead.");
    case "weak_password": return t("Password must be at least 8 characters.");
    case "otp_expired":
    case "otp_disabled": return t("The code is wrong or has expired. Request a new one.");
    case "over_email_send_rate_limit":
    case "over_request_rate_limit": return t("Too many attempts. Please wait a minute and try again.");
    case "same_password": return t("New password must be different from the current one.");
    case "session_expired":
    case "refresh_token_not_found":
    case "refresh_token_already_used":
    case "bad_jwt": return t("Your session has expired. Please log in again.");
    case "user_not_found": return t("No account with this email.");
    case "validation_failed": return t("Please check what you entered and try again.");
    // Prijava z Googlom/Applom (PKCE): koda poteka (10 min), je ze porabljena ali preverjevalnika ni v tem brskalniku.
    case "flow_state_expired":
    case "flow_state_not_found":
    case "bad_code_verifier":
    case "bad_id_token":
    case "provider_disabled": return t("Sign-in could not be completed. Please try again.");
    case "user_banned": return t("You do not have permission to do that.");
  }
  const m = (e.message || "").toLowerCase();
  if (e.status >= 500) return t("The server is having trouble. Please try again later.");
  if (m.includes("invalid login credentials")) return t("Wrong email or password.");
  if (m.includes("already registered")) return t("That email is already registered. Sign in instead.");
  if (m.includes("failed to fetch") || m.includes("network")) return t("No internet connection. Check your network and try again.");
  return t("Something went wrong. Please try again.");
}

/** Napaka, s katero nas Supabase vrne s Googla/Appla (?error=...&error_code=...&error_description=... v URL-ju): uporabnik
    prekine prijavo (access_denied) ali ponudnik/streznik odpove. Surovega besedila (error_description) ne kazemo. */
export function sporociloOAuthPovratka(koda) {
  if (koda === "access_denied") return t("Sign-in was cancelled.");
  if (koda === "drug_racun") return t("This is a different account than the one you are signed in with.");
  if (koda === "server_error" || koda === "temporarily_unavailable") return t("The server is having trouble. Please try again later.");
  return t("Sign-in could not be completed. Please try again.");
}

/** Sporocilo za uporabnika iz katerekoli napake. */
export function sporocilo(e) {
  if (e instanceof NapakaDatoteke) return e.message;
  if (e instanceof ApiError) return prevediApi(e);
  if (e instanceof AuthError) return prevediAuth(e);
  if (e && e.name === "BrezSeje") return t("Your session has expired. Please log in again.");   // oauth.js: izbris brez seje
  if (e && e.name === "AuthPKCECodeVerifierMissingError") return t("Sign-in could not be completed. Please try again.");
  if (e && e.name === "AuthApiError") return prevediAuth(new AuthError(e.status, e.code, e.message));
  if (e && (e.name === "TypeError" || e.name === "AbortError" || e.name === "AuthRetryableFetchError")) return t("No internet connection. Check your network and try again.");
  return t("Something went wrong. Please try again.");
}

/** Sporocilo za Delovni prostor (outly-backend#455): napake so JSON { error, field? }; kode imajo svoje besedilo, vse drugo gre
    skozi sporocilo(). Posebej, da splosna 404 "not_found" in 403 "forbidden" ne spremenita sporocil drugih zaslonov. */
export function prostorSporocilo(e) {
  if (e instanceof ApiError) {
    const koda = kodaNapake(e);
    if (e.status === 403 && koda === "lead_only") return t("Only the section lead can do that.");
    if (e.status === 403 && koda === "forbidden") return t("Only the author or the section lead can do that.");
    if (e.status === 400 && koda === "assignee_no_access") return t("That person doesn't have access to this section.");
    if (e.status === 404 && koda === "not_found") return t("This is no longer available.");
    if (e.status === 400 && koda === "invalid_input") {
      let polje = "";
      try { polje = String(JSON.parse(e.raw).field || ""); } catch { /* brez */ }
      if (polje === "title") return t("Enter a title of up to 200 characters.");
      if (polje === "body") return t("The text can have at most 5000 characters.");
      if (polje === "links") return t("Check the links: up to 5, each starting with http:// or https://.");
      if (polje === "images") return t("Check the images: up to 4 photos.");
      if (polje === "due_date") return t("Enter a valid date.");
      return t("Please check what you entered and try again.");
    }
  }
  return sporocilo(e);
}

/** Sporocilo za Report / Block (backend #189): 404 s kodo not_found = cilj ni vec javen; 404 brez kode = star backend brez poti
    ("Cannot POST /reports"); 429 = omejitev prijav. Ostalo kot sporocilo(). */
export function zlorabaSporocilo(e) {
  if (e instanceof ApiError) {
    const koda = kodaNapake(e);
    if (e.status === 404) return koda === "not_found" ? t("This is no longer available.") : t("Not available yet.");
    if (e.status === 429) return t("Try again later.");
    if (e.status === 409 && koda === "blocks_limit") return t("You can't block more people. Unblock someone first.");
  }
  return sporocilo(e);
}

/** Sporocilo za napako nakupa brez racuna (POST /guest/events/:id/orders): iste prevode kot sporocilo(), razen ob splosnih
    sporocilih, ki bi pri gostu zavajala ("Enter your friend's email", "You do not have permission", "This is already in use"). */
export function gostSporocilo(e) {
  if (e instanceof ApiError) {
    if (e.status === 400 && /e-?mail/i.test(e.raw) && !kodaNapake(e)) return t("Enter a valid email address.");
    if (/guest checkout is not available/i.test(e.raw) && (e.status === 409 || e.status === 503)) return t("Guest checkout is not available yet.");
    if (e.status === 409 && /too many unfinished payments/i.test(e.raw)) return t("Too many unfinished payments for this event right now, try again in a few minutes.");
    if (/quantity must be/i.test(e.raw)) {
      const k = /between (\d+) and (\d+)/i.exec(e.raw);
      return t("Choose between {a} and {b} tickets.", { a: k ? k[1] : 1, b: k ? k[2] : 6 });
    }
    if (e.status === 409 && /unfinished payment/i.test(e.raw)) {
      return t("You already have an unfinished payment for this event. Please wait up to 30 minutes for it to expire, then try again.");
    }
    if (e.status === 409 && /does not accept online payments/i.test(e.raw)) return t("This club does not accept online payments yet.");
    if (e.status === 403 && /date of birth/i.test(e.raw)) return t("Enter your date of birth to buy tickets for this event.");
    if (e.status === 400 && /accept the terms/i.test(e.raw)) return t("Please confirm you are at least 15 and accept the Terms of Use.");   // gost: meja nakupa brez racuna ostane 15 (Martin 19. 10. 2026), racun 18
    const s = sporocilo(e);
    if (e.status === 403 && s === t("You do not have permission to do that.")) return t("You do not meet the age requirement for this event.");
    if (e.status === 409 && s === t("This is already in use.")) {
      return t("These tickets cannot be bought right now. You may already have an unpaid order for this event - try again in a few minutes.");
    }
    return s;
  }
  return sporocilo(e);
}
