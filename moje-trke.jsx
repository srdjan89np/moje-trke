import React, { useState, useEffect, useMemo, useCallback, useContext, useRef } from "react";

/* ------------------------------------------------------------------
   TRKE — trail & city race tracker for Serbia and the region
   Seed calendar, 2026 season, transcribed from published calendars:
     RS / BA / ME  — trci.rs (dates, distances, elevation)
     SI            — hac.si running calendar (dates and places;
                     most organisers have not published courses yet)
     MK            — trci.rs, plus skopskimaraton.com.mk
     HR            — trci.rs, plus zagreb-marathon.com and utrka.com
     ME upcoming   — podgorica.run and bokamarathon.com
     2027 + fixes  — mountain-race.rs
     Ljubljana marathon date from ljubljanskimaraton.si
   gain: 0 means the organiser has published no figure. Distances are
   omitted entirely where the course is not out. Nothing is estimated.
   2027: the first confirmed dates are in, from mountain-race.rs.
   The rest of the 2027 season is not published yet.
-------------------------------------------------------------------*/

const STORE_KEY = "trke-srb:v2";
// Language lives under its own key so "Erase all" never flips the UI language.
const LANG_KEY = "trke-lang";

// Srpski je podrazumevani jezik. Engleski dobija samo telefon koji je jasno
// podešen na jezik van regiona; region i nepoznat jezik ostaju na srpskom.
function detectLang() {
  try {
    const nav = ((navigator.languages && navigator.languages[0]) || navigator.language || "").toLowerCase();
    if (!nav) return "sr";
    return /^(sr|hr|bs|sh|cnr|me|mk|sl)\b/.test(nav) ? "sr" : "en";
  } catch {
    return "sr";
  }
}

// Zastava iz koda zemlje (RS → 🇷🇸).
const flagOf = (cc) => String.fromCodePoint(...[...String(cc).toUpperCase()].map((c) => 127397 + c.charCodeAt(0)));

// BANNER (slika u zaglavlju, base64) je u assets/banner.js — build.js ga ubacuje pre ovog fajla.

const COUNTRIES = {
  RS: "Srbija", BA: "Bosna i Hercegovina", ME: "Crna Gora",
  AL: "Albanija", AD: "Andora", AM: "Jermenija", AT: "Austrija", AZ: "Azerbejdžan",
  BE: "Belgija", BG: "Bugarska", BY: "Belorusija", CH: "Švajcarska", CY: "Kipar",
  CZ: "Češka", DE: "Nemačka", DK: "Danska", EE: "Estonija", ES: "Španija",
  FI: "Finska", FR: "Francuska", GB: "Velika Britanija", GE: "Gruzija", GR: "Grčka",
  HR: "Hrvatska", HU: "Mađarska", IE: "Irska", IS: "Island", IT: "Italija",
  LI: "Lihtenštajn", LT: "Litvanija", LU: "Luksemburg", LV: "Letonija",
  MC: "Monako", MD: "Moldavija", MK: "Severna Makedonija", MT: "Malta",
  NL: "Holandija", NO: "Norveška", PL: "Poljska", PT: "Portugal", RO: "Rumunija",
  RU: "Rusija", SE: "Švedska", SI: "Slovenija", SK: "Slovačka", SM: "San Marino",
  TR: "Turska", UA: "Ukrajina", VA: "Vatikan",
};

// Long names crowd the card badge and the filter chips.
const SHORT_NAMES = { BA: "BiH", MK: "S. Makedonija", GB: "V. Britanija" };
// Nazivi zemalja iz kalendara (races.json / data/seed.js → "countries"). Zemlja koja nije u
// COUNTRIES dobija naziv odatle, pa nova zemlja u kalendaru ne traži novu verziju aplikacije.
// Poslednja rezerva je Intl.DisplayNames, pa tek onda sam kod.
let CAL_COUNTRIES = {};
const cleanCountries = (m) => {
  const out = {};
  if (!m || typeof m !== "object" || Array.isArray(m)) return out;
  for (const [cc, v] of Object.entries(m)) {
    if (!/^[A-Z]{2}$/.test(cc) || !v || typeof v !== "object") continue;
    const e = {};
    for (const k of ["sr", "en", "srShort", "enShort"]) if (typeof v[k] === "string" && v[k] && v[k].length <= 60) e[k] = v[k];
    if (e.sr || e.en) out[cc] = e;
  }
  return out;
};
const setCalCountries = (m) => { CAL_COUNTRIES = { ...CAL_COUNTRIES, ...cleanCountries(m) }; };
const INTL_NAMES = {};
const intlName = (c, lang) => {
  const key = lang + ":" + c;
  if (!(key in INTL_NAMES)) {
    let n = "";
    try {
      if (/^[A-Z]{2}$/.test(c) && typeof Intl !== "undefined" && Intl.DisplayNames) {
        n = new Intl.DisplayNames([lang === "en" ? "en" : "sr-Latn"], { type: "region" }).of(c) || "";
        if (n === c) n = "";
      }
    } catch {}
    INTL_NAMES[key] = n;
  }
  return INTL_NAMES[key];
};
/* ---- rok za prijavu, u blizini, prijatelji ---- */
const isDayS = (x) => typeof x === "string" && /^\d{4}-\d{2}-\d{2}$/.test(x);
// Rok za prijavu i poskupljenje kotizacije (data/data-rokovi.js): samo dok trka nije prošla.
function regInfo(race) {
  if (!race || daysUntil(race.date) < 0) return null;
  const end = isDayS(race.regEnd) && race.regEnd <= race.date ? race.regEnd : null;
  const fee = isDayS(race.feeUp) && race.feeUp <= race.date ? race.feeUp : null;
  const endIn = end ? daysUntil(end) : null, feeIn = fee ? daysUntil(fee) : null;
  if ((endIn === null || endIn < 0) && (feeIn === null || feeIn < 0)) return null;
  return { end: endIn !== null && endIn >= 0 ? end : null, endIn: endIn !== null && endIn >= 0 ? endIn : null, fee: feeIn !== null && feeIn >= 0 ? fee : null, feeIn: feeIn !== null && feeIn >= 0 ? feeIn : null };
}
const dmLabel = (day, lang) => { const d = parseDate(day); return lang === "sr" ? `${d.getDate()}. ${MONTHS.sr[d.getMonth()]}` : `${d.getDate()} ${MONTHS.en[d.getMonth()]}`; };
const NEAR_KEY = "trke-blizu-1";
const NEAR_CITIES = [["Beograd", "Belgrade", 44.8176, 20.4633, "RS"], ["Novi Sad", "Novi Sad", 45.2671, 19.8335, "RS"], ["Niš", "Niš", 43.3209, 21.8958, "RS"], ["Kragujevac", "Kragujevac", 44.0128, 20.9114, "RS"], ["Subotica", "Subotica", 46.1003, 19.6656, "RS"], ["Zrenjanin", "Zrenjanin", 45.3816, 20.3686, "RS"], ["Pančevo", "Pančevo", 44.8708, 20.6403, "RS"], ["Čačak", "Čačak", 43.8914, 20.3497, "RS"], ["Kraljevo", "Kraljevo", 43.7258, 20.6894, "RS"], ["Novi Pazar", "Novi Pazar", 43.1367, 20.5122, "RS"], ["Šabac", "Šabac", 44.7489, 19.6908, "RS"], ["Valjevo", "Valjevo", 44.2751, 19.8982, "RS"], ["Užice", "Užice", 43.8586, 19.8488, "RS"], ["Zlatibor", "Zlatibor", 43.7297, 19.7006, "RS"], ["Leskovac", "Leskovac", 42.9981, 21.9461, "RS"], ["Vranje", "Vranje", 42.5514, 21.9003, "RS"], ["Sombor", "Sombor", 45.7742, 19.1122, "RS"], ["Smederevo", "Smederevo", 44.6656, 20.9281, "RS"], ["Stara Pazova", "Stara Pazova", 44.9853, 20.1606, "RS"], ["Kruševac", "Kruševac", 43.58, 21.3339, "RS"], ["Jagodina", "Jagodina", 43.9772, 21.2611, "RS"], ["Požarevac", "Požarevac", 44.6197, 21.1869, "RS"], ["Pirot", "Pirot", 43.1531, 22.5861, "RS"], ["Zaječar", "Zaječar", 43.9036, 22.2786, "RS"], ["Bor", "Bor", 44.075, 22.0958, "RS"], ["Loznica", "Loznica", 44.5333, 19.2236, "RS"], ["Sremska Mitrovica", "Sremska Mitrovica", 44.9764, 19.6122, "RS"], ["Ruma", "Ruma", 45.0081, 19.8222, "RS"], ["Inđija", "Inđija", 45.0481, 20.0819, "RS"], ["Šid", "Šid", 45.1275, 19.2264, "RS"], ["Vršac", "Vršac", 45.1167, 21.3036, "RS"], ["Kikinda", "Kikinda", 45.8297, 20.4653, "RS"], ["Bečej", "Bečej", 45.6164, 20.0486, "RS"], ["Vrbas", "Vrbas", 45.5714, 19.6406, "RS"], ["Bačka Palanka", "Bačka Palanka", 45.2506, 19.3919, "RS"], ["Senta", "Senta", 45.9275, 20.0772, "RS"], ["Sremski Karlovci", "Sremski Karlovci", 45.2036, 19.9344, "RS"], ["Aranđelovac", "Aranđelovac", 44.3069, 20.56, "RS"], ["Gornji Milanovac", "Gornji Milanovac", 44.0247, 20.4614, "RS"], ["Paraćin", "Paraćin", 43.8606, 21.4078, "RS"], ["Prokuplje", "Prokuplje", 43.2342, 21.5881, "RS"], ["Knjaževac", "Knjaževac", 43.5664, 22.2572, "RS"], ["Sokobanja", "Sokobanja", 43.6436, 21.87, "RS"], ["Negotin", "Negotin", 44.2264, 22.5306, "RS"], ["Vrnjačka Banja", "Vrnjačka Banja", 43.6233, 20.8933, "RS"], ["Kopaonik", "Kopaonik", 43.2858, 20.8106, "RS"], ["Divčibare", "Divčibare", 44.105, 20.0, "RS"], ["Arilje", "Arilje", 43.7531, 20.0956, "RS"], ["Bajina Bašta", "Bajina Bašta", 43.9708, 19.5675, "RS"], ["Prijepolje", "Prijepolje", 43.39, 19.6481, "RS"], ["Lazarevac", "Lazarevac", 44.3853, 20.2557, "RS"], ["Obrenovac", "Obrenovac", 44.655, 20.2, "RS"], ["Mladenovac", "Mladenovac", 44.4381, 20.695, "RS"], ["Smederevska Palanka", "Smederevska Palanka", 44.3656, 20.9589, "RS"], ["Sarajevo", "Sarajevo", 43.8563, 18.4131, "BA"], ["Banja Luka", "Banja Luka", 44.7722, 17.191, "BA"], ["Mostar", "Mostar", 43.3438, 17.8078, "BA"], ["Tuzla", "Tuzla", 44.5384, 18.6763, "BA"], ["Bijeljina", "Bijeljina", 44.7569, 19.2144, "BA"], ["Trebinje", "Trebinje", 42.7117, 18.3439, "BA"], ["Podgorica", "Podgorica", 42.4304, 19.2594, "ME"], ["Budva", "Budva", 42.2864, 18.84, "ME"], ["Nikšić", "Nikšić", 42.7731, 18.9445, "ME"], ["Kotor", "Kotor", 42.4247, 18.7712, "ME"], ["Zagreb", "Zagreb", 45.815, 15.9819, "HR"], ["Split", "Split", 43.5081, 16.4402, "HR"], ["Rijeka", "Rijeka", 45.3271, 14.4422, "HR"], ["Osijek", "Osijek", 45.555, 18.6955, "HR"], ["Zadar", "Zadar", 44.1194, 15.2314, "HR"], ["Dubrovnik", "Dubrovnik", 42.6507, 18.0944, "HR"], ["Ljubljana", "Ljubljana", 46.0569, 14.5058, "SI"], ["Maribor", "Maribor", 46.5547, 15.6459, "SI"], ["Skoplje", "Skopje", 41.9981, 21.4254, "MK"], ["Ohrid", "Ohrid", 41.1172, 20.8016, "MK"], ["Bitolj", "Bitola", 41.0297, 21.3292, "MK"], ["London", "London", 51.5072, -0.1276, "GB"], ["Manchester", "Manchester", 53.4808, -2.2426, "GB"], ["Birmingham", "Birmingham", 52.4862, -1.8904, "GB"], ["Edinburg", "Edinburgh", 55.9533, -3.1883, "GB"], ["Glasgow", "Glasgow", 55.8642, -4.2518, "GB"], ["Liverpool", "Liverpool", 53.4084, -2.9916, "GB"], ["Leeds", "Leeds", 53.8008, -1.5491, "GB"], ["Sheffield", "Sheffield", 53.3811, -1.4701, "GB"], ["Newcastle", "Newcastle", 54.9783, -1.6178, "GB"], ["Bristol", "Bristol", 51.4545, -2.5879, "GB"], ["Cardiff", "Cardiff", 51.4816, -3.1791, "GB"], ["Belfast", "Belfast", 54.5973, -5.9301, "GB"], ["Brighton", "Brighton", 50.8225, -0.1372, "GB"], ["Oxford", "Oxford", 51.752, -1.2577, "GB"], ["Cambridge", "Cambridge", 52.2053, 0.1218, "GB"], ["York", "York", 53.96, -1.0873, "GB"], ["Nottingham", "Nottingham", 52.9548, -1.1581, "GB"], ["Southampton", "Southampton", 50.9097, -1.4044, "GB"], ["Inverness", "Inverness", 57.4778, -4.2247, "GB"]];
// Gradovi po državama, abecedno (Č/Š/Ž po srpskom redu); prvo Srbija (SR) odnosno UK (EN).
function nearGroups(lang) {
  const col = new Intl.Collator(lang === "sr" ? "sr-Latn" : "en-GB", { sensitivity: "base" });
  const by = {};
  for (const c of NEAR_CITIES) (by[c[4]] = by[c[4]] || []).push(c);
  const first = lang === "sr" ? ["RS", "GB"] : ["GB", "RS"];
  const rest = Object.keys(by).filter((k) => !first.includes(k)).sort((a, b) => col.compare(countryName(a, lang), countryName(b, lang)));
  const order = [first[0], ...rest, first[1]].filter((k) => by[k]);
  return order.map((k) => [k, by[k].slice().sort((a, b) => col.compare(lang === "sr" ? a[0] : a[1], lang === "sr" ? b[0] : b[1]))]);
}
function nearLoad() { try { const o = JSON.parse(localStorage.getItem(NEAR_KEY) || "null"); if (o && [0, 25, 50, 100].includes(o.r)) return { r: o.r, at: o.at && typeof o.at.lat === "number" && typeof o.at.lon === "number" ? o.at : null }; } catch {} return { r: 0, at: null }; }
function nearSave(o) { try { localStorage.setItem(NEAR_KEY, JSON.stringify(o)); } catch {} }
function distKm(a, b) {
  const R = 6371, rad = Math.PI / 180;
  const dLat = (b[0] - a[0]) * rad, dLon = (b[1] - a[1]) * rad;
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * rad) * Math.cos(b[0] * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(x)));
}
const NearCtx = React.createContext(null);
// Prijatelji: koje predstojeće trke je korisnik prijavio — deli se samo sa članovima njegovih izazova.
const FR_SHARE_KEY = "trke-deli-trke";
const frShareOn = () => { try { return localStorage.getItem(FR_SHARE_KEY) !== "0"; } catch { return true; } };
function myUpRaces(races, tracking) {
  if (!frShareOn()) return "";
  return races.filter((r) => tracking[r.id]?.status === "registered" && daysUntil(r.date) >= 0).sort((a, b) => a.date.localeCompare(b.date)).slice(0, 15).map((r) => r.id).join(",").slice(0, 1200);
}
const CYR = { а: "a", б: "b", в: "v", г: "g", д: "d", ђ: "dj", е: "e", ж: "z", з: "z", и: "i", ј: "j", к: "k", л: "l", љ: "lj", м: "m", н: "n", њ: "nj", о: "o", п: "p", р: "r", с: "s", т: "t", ћ: "c", у: "u", ф: "f", х: "h", ц: "c", ч: "c", џ: "dz", ш: "s" };
// Mala slova, bez kvačica (š→s, č/ć→c, ž→z, đ→dj), ćirilica u latinicu, samo slova i brojevi.
const searchFold = (x) => String(x || "").toLowerCase().replace(/[\u0400-\u04ff]/g, (ch) => CYR[ch] ?? ch).replace(/đ/g, "dj").replace(/dž/g, "dz")
  .normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/ł/g, "l").replace(/ø/g, "o").replace(/ß/g, "ss").replace(/[^a-z0-9]+/g, " ").trim();
const HAY = new WeakMap();
// Naziv, mesto i zemlja (srpski i engleski); „dj" i „d" za đ oba rade.
function searchHay(r) {
  let h = HAY.get(r);
  if (h === undefined) {
    const base = searchFold(`${r.name} ${r.city} ${countryName(countryOf(r), "sr")} ${countryName(countryOf(r), "en")}`);
    h = ` ${base} ${base.includes("dj") ? base.replace(/dj/g, "d") : ""} `;
    HAY.set(r, h);
  }
  return h;
}
const countryName = (c, lang = "sr") =>
  (lang === "en"
    ? COUNTRY_EN[c] || CAL_COUNTRIES[c]?.en || intlName(c, "en")
    : COUNTRIES[c] || CAL_COUNTRIES[c]?.sr || intlName(c, "sr")) ||
  COUNTRIES[c] || CAL_COUNTRIES[c]?.sr || CAL_COUNTRIES[c]?.en || c;
const countryShort = (c, lang = "sr") =>
  (lang === "en"
    ? SHORT_EN[c] || COUNTRY_EN[c] || CAL_COUNTRIES[c]?.enShort
    : SHORT_NAMES[c] || COUNTRIES[c] || CAL_COUNTRIES[c]?.srShort) || countryName(c, lang);
// Sve poznate zemlje (ugrađene + iz kalendara) — za izbor zemlje pri ručnom dodavanju trke.
const allCountryCodes = () => [...new Set([...Object.keys(COUNTRIES), ...Object.keys(CAL_COUNTRIES)])];

const REGIONS = {
  BG: { label: "Beograd", c: "RS" },
  VOJ: { label: "Vojvodina", c: "RS" },
  ZAP: { label: "Zapadna Srbija", c: "RS" },
  IST: { label: "Istočna Srbija", c: "RS" },
  JUG: { label: "Južna Srbija", c: "RS" },
  BA_SA: { label: "Sarajevo i okolina", c: "BA" },
  BA_KR: { label: "Krajina", c: "BA" },
  BA_CB: { label: "Centralna Bosna", c: "BA" },
  BA_IS: { label: "Istočna Bosna", c: "BA" },
  BA_HE: { label: "Hercegovina", c: "BA" },
  ME_PRI: { label: "Primorje", c: "ME" },
  ME_CEN: { label: "Centralni region", c: "ME" },
  ME_SJE: { label: "Sjever", c: "ME" },
};

const countryOf = (race) => race.country || REGIONS[race.region]?.c || "RS";

// Kalendar sa interneta: aplikacija pri pokretanju povlači races.json sa GitHub-a i koristi ga
// ako je noviji od ugrađenog (SEED_GENERATED). Bez mreže ostaje poslednji sačuvani ili ugrađeni.
const REMOTE_URL = "https://raw.githubusercontent.com/srdjan89np/moje-trke/main/races.json";
const REMOTE_KEY = "trke-kalendar-v1";
// SEED_GENERATED i SEED_RACES (ugrađeni kalendar) su u data/seed.js — generiše ih `node scripts/build.js seed`.

function cleanRemote(data) {
  if (!data || typeof data.generated !== "string" || !Array.isArray(data.races)) return null;
  const races = data.races.filter(
    (r) =>
      r && typeof r.id === "string" && typeof r.name === "string" && typeof r.city === "string" &&
      /^\d{4}-\d{2}-\d{2}$/.test(r.date) && (r.type === "trail" || r.type === "city") &&
      Array.isArray(r.distances) && r.distances.every((d) => d && d.km > 0 && d.gain >= 0) &&
      (r.reg === undefined || /^https?:\/\/\S+$/.test(r.reg))
  );
  return races.length >= 50 ? { generated: data.generated, races, countries: cleanCountries(data.countries) } : null;
}
/* ------------------------------- jezik -------------------------------
   Nazivi trka i mesta se ne prevode — to su vlastita imena.
   Prevodi se samo interfejs.
---------------------------------------------------------------------*/

const MONTHS = {
  sr: ["jan", "feb", "mar", "apr", "maj", "jun", "jul", "avg", "sep", "okt", "nov", "dec"],
  en: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
};

const COUNTRY_EN = {
  RS: "Serbia", BA: "Bosnia and Herzegovina", ME: "Montenegro", HR: "Croatia",
  SI: "Slovenia", MK: "North Macedonia",
  AL: "Albania", AD: "Andorra", AM: "Armenia", AT: "Austria", AZ: "Azerbaijan",
  BE: "Belgium", BG: "Bulgaria", BY: "Belarus", CH: "Switzerland", CY: "Cyprus",
  CZ: "Czechia", DE: "Germany", DK: "Denmark", EE: "Estonia", ES: "Spain",
  FI: "Finland", FR: "France", GB: "United Kingdom", GE: "Georgia", GR: "Greece",
  HU: "Hungary", IE: "Ireland", IS: "Iceland", IT: "Italy",
  LI: "Liechtenstein", LT: "Lithuania", LU: "Luxembourg", LV: "Latvia",
  MC: "Monaco", MD: "Moldova", MT: "Malta",
  NL: "Netherlands", NO: "Norway", PL: "Poland", PT: "Portugal", RO: "Romania",
  RU: "Russia", SE: "Sweden", SK: "Slovakia", SM: "San Marino",
  TR: "Turkey", UA: "Ukraine", VA: "Vatican City",
};
const SHORT_EN = { BA: "Bosnia", MK: "N. Macedonia", GB: "UK" };

const STR = {
  sr: {
    appTitle: "Moje trke",
    heroAlt: "Moje trke — trail i gradske trke na jednom mestu",
    next: "Sledeća na redu:",
    inDays: (n) => (n === 0 ? "danas" : `za ${n} ${n === 1 ? "dan" : "dana"}`),
    emptyLead: "Napravi svoj trkački kalendar. Obeleži šta te zanima, prijavi se, upiši vreme kad završiš.",
    addRace: "+ Dodaj trku",
    statDone: "istrčano", statReg: "prijave", statKm: "kilometara", statGain: "uspon",
    statRaces: (n) => `${n} ${srPl(n, "trka", "trke", "trka")}`,
    search: "Traži trku…", searchAria: "Traži trku ili mesto",
    country: "Zemlja", allCountries: "Sve zemlje",
    month: "Mesec", allMonths: "Svi meseci",
    filters: "Filteri", all: "Sve", trail: "Trail", city: "Asfalt",
    mine: "Moja sezona", interested: "Zanima me", past: "Prošle trke",
    resetFilters: "✕ Poništi filtere",
    noResults: "Nema trka po ovim filterima",
    noResultsHint: "Promeni unete parametre u polju ili dodaj trku koju znaš a nije u kalendaru.",
    tagTrail: "Trail", tagCity: "Asfalt", tagEdited: "Ispravljeno", tagUnc: "Nepotvrđeno",
    uncTitle: "Datum i deonice su procenjeni — proveri kod organizatora.",
    pastRace: "prošla", distTbd: "staze uskoro",
    chipInterested: "Zanima me", chipRegistered: "Prijavljen", chipDone: "Istrčano",
    remove: "Poništi status", fix: "Izmeni podatke", signUp: "Prijava ↗",
    status: "Status trke", logTime: "Upiši vreme", editTime: "Izmeni vreme",
    timePh: "č:mm:ss", timeHint: "Upisuj samo cifre, npr. 41230 je 4:12:30.",
    pickLeg: "Odaberi deonicu", errLeg: "Odaberi deonicu.",
    monthN: (n) => `${n} ${srPl(n, "trka", "trke", "trka")}`,
    back: "Nazad", openDetails: (n) => `Otvori detalje: ${n}`,
    legPickHint: "Dodirni deonicu koju trčiš — vidi se na početnoj, u podsetniku i pri upisu rezultata.", legYours: "Tvoja", yourStatus: "Tvoj status", statusHint: "„Zanima me\" i „Prijavljen\" donose podsetnik nedelju dana i dan pre trke.",
    resultH: "Tvoj rezultat", logResult: "Upiši rezultat", editResult: "Izmeni rezultat",
    resultEmpty: "Označio si trku kao istrčanu. Upiši vreme da se računa u tvoju statistiku.",
    placing: "Plasman", placingPh: "Primer: 57", note: "Beleška", notePh: "Primer: vrućina, dobar tempo do 30. km",
    paceL: "Tempo", paceAuto: "računa se samo iz deonice i vremena",
    errPlace: "Plasman mora biti ceo broj veći od 0.",
    placeShort: (n) => `${n}. mesto`, pr: (km) => `Lični rekord na ${km} km`,
    onMap: "Prikaži na mapi ↗", detailsH: "O trci", legsH: "Deonice",
    tabHome: "Početna", tabRaces: "Trke", tabStats: "Statistika", tabProfile: "Profil",
    hcH: "Povezane aplikacije", hcP: "Poveži Health Connect i aplikacija će posle trke sama pronaći tvoje trčanje i ponuditi da upiše vreme i kilometre.", hcConnect: "Poveži Health Connect", hcPriv: "Čita samo trčanja (datum, km, vreme). Trčanja se ne šalju na server — u izazovu „Sva trčanja” deli se samo zbir kilometara.", hcNeed: "Za povezivanje treba besplatna aplikacija Health Connect (Google). Instaliraj je, pa se vrati i dodirni „Poveži Health Connect“.", hcGet: "Instaliraj Health Connect",
    hcOn: "Povezano sa Health Connect", hcAuto: "Predloži rezultat posle trke", hcAutoP: "Na dan trke traži trčanje iz povezanih aplikacija", hcLast: "Poslednje trčanje", hcNone: "Nema trčanja u poslednjih 30 dana.", hcOff: "Prekini vezu",
    toastHcOn: "Health Connect je povezan.", toastHcOff: "Veza je prekinuta. Dozvolu možeš da ukloniš i u Health Connect-u.", hcInstall: "Instaliraj Health Connect sa Google Play-a, pa pokušaj ponovo.", hcDenied: "Dozvola nije data.", hcErr: "Health Connect trenutno ne odgovara.",
    hcImport: "Uvezi iz Health Connect", hcTake: "Uzmi", hcNoRuns: "Za taj dan nema trčanja u Health Connect-u. Proveri da li aplikacija kojom snimaš (Samsung Health, Strava…) upisuje vežbanje u Health Connect.", hcReadErr: "Health Connect nije dao podatke. Proveri dozvole: Health Connect › Dozvole aplikacija › Moje trke › Vežbanje i Razdaljina.", hcOpenSet: "Otvori Health Connect", hcChk: "Proveri Health Connect", hcChkPerm: "Dozvola za vežbanje", hcChkYes: "data", hcChkNo: "nije data", hcChkErr: "Greška", hcChkN: (n) => `Aktivnosti u poslednjih 30 dana: ${n}`, hcChkNone: "Health Connect nije vratio nijednu aktivnost. Otvori Health Connect › Podaci i pristup › Vežbanje i proveri da li se trčanje tamo vidi — ako ne, uključi upis u Health Connect u aplikaciji kojom snimaš (Samsung Health › Podešavanja › Health Connect, Strava › Podešavanja › Health Connect).", hcRun: "Trčanje", hcActT: { RUNNING: "Trčanje", RUNNING_TREADMILL: "Traka", HIKING: "Planinarenje", WALKING: "Hodanje", OTHER: "Aktivnost", HIGH_INTENSITY_INTERVAL_TRAINING: "Intervalni trening", BIKING: "Vožnja bicikla" }, hcFound: "Pronađeno trčanje", hcTimeL: "vreme", hcLegIn: "Deonica u aplikaciji:", hcLog: "Upiši rezultat", hcNot: "Nije to",
    rateH: "Sviđa ti se aplikacija?", rateP: "Ocena na Google Play-u mnogo pomaže — tako i drugi trkači pronalaze aplikaciju. Traje 10 sekundi.", rateYes: "Oceni", rateNo: "Imam predlog", rateLater: "Kasnije",
    wxH: "Vreme na dan trke", wxUpd: "Prognoza se osvežava svakog dana · Open-Meteo", wxRain: (p) => `Kiša ${p}%`, wxWind: (w) => `Vetar ${w} km/h`,
    wxTipHot: "Biće toplo — pij vodu i kreni lakše.", wxTipCold: "Hladno na startu — slojevi, kapa i rukavice.", wxTipRain: "Moguća kiša — kapa i suva odeća za posle trke.", wxTipWind: "Jak vetar — čuvaj snagu na otvorenim delovima.", wxTipOk: "Idealno za trčanje.",
    goalH: (y) => `Cilj ${y}`, goalSet: "Postavi cilj", goalEmptyP: (y) => `Koliko kilometara želiš da istrčiš u ${y}?`, goalLeft: (n) => `još ${n} km`, goalAhead: (n) => `u planu si (+${n} km)`, goalBehind: (n) => `${n} km iza plana`, goalDone: "Cilj je ispunjen! 🎉",
    goalSrc: "Trke i treninzi iz Health Connect-a", goalSrcRaces: "Računaju se upisani rezultati trka", goalSheetH: (y) => `Godišnji cilj ${y}`, goalSheetP: "Koliko kilometara želiš da istrčiš ove godine? Računaju se upisani rezultati trka, a uz Health Connect i svi treninzi.", goalKm: "Kilometara", goalSave: "Sačuvaj cilj", goalRemove: "Ukloni cilj", goalBad: "Upiši broj između 10 i 20.000.", toastGoal: "Cilj je sačuvan.", toastGoalOff: "Cilj je uklonjen.",
    chalTeaseH: "Izazovi prijatelje", chalTeaseP: "Ko istrči više kilometara ili je brži na istoj trci? Do 10 prijatelja, napredak se osvežava sam.", chalTeaseBtn: "Prijavi se i izazovi prijatelje", chalSample: "Primer izazova",
    chalPerks: ["Izazovi do 10 prijatelja sa rang listom", "„Sva trčanja” — računaju se i treninzi iz Health Connect-a", "Tvoje trke i rezultati čuvaju se na nalogu"], chalSignCode: "Imam kod",
    chalPendH: "Imam kod izazova", chalPendP: "Upiši kod koji si dobio. Za izazov treba Google nalog — posle prijave te sami ubacujemo u izazov.", chalPendGo: "Prijavi se i pridruži", chalPendBad: "Kod ima 6 znakova (slova i brojevi).", toastChalPendFail: "Kod izazova nije pronađen.",
    dAll: "Sve", d5: "5K", d10: "10K", dHalf: "Polumaraton", dMar: "Maraton", dUltra: "Ultra", fDist: "Distanca",
    pkH: "Spisak za trku", pkItems: ["Startni broj i čip", "Patike i čarape za trku", "Majica i šorts", "Gelovi i voda", "Sat i telefon napunjeni", "Vazelin i flasteri", "Odeća za posle trke"], pkAdd: "Dodaj stavku", pkAddPh: "npr. kapa", pkDone: (a, b) => `${a} / ${b} spakovano`, pkDel: "Ukloni stavku",
    remCheck: "Proveri spisak za trku.",
    nfH: "Javi mi za nove trke", nfP: (c) => `Jednom nedeljno, za nove trke u zemlji: ${c}.`, nfType: "Tip", nfDist: "Distanca", nfAny: "Sve", nfTitle: (n) => n === 1 ? "Nova trka po tvojoj meri" : `${n} ${srPl(n, "nova trka", "nove trke", "novih trka")} po tvojoj meri`,
    vList: "Lista", vMap: "Mapa", mapAria: "Mapa trka", mapZoomIn: "Uvećaj", mapZoomOut: "Umanji", mapHome: "Prikaži sve trke na mapi", mapHint: "Dodirni krug da uvećaš ili vidiš trke.", mapNoGeo: (n) => `${n} ${srPl(n, "trka nije", "trke nisu", "trka nije")} na mapi (nepoznato mesto).`, mapArea: (n) => `${n} ${srPl(n, "trka", "trke", "trka")} na ovom mestu`, mapClose: "Zatvori spisak", mapEmpty: "Nema trka za ove filtere.",
    tgtH: "Ciljno vreme", tgtPickLeg: "Izaberi svoju deonicu iznad i dobićeš predlog vremena i tempa.", tgtSug: "Predlog:", tgtFromRace: (n, km, tm) => `Iz tvoje trke ${n} (${km} km za ${tm}).`, tgtFromHc: (km, tm, d) => `Iz tvog trčanja ${d}: ${km} km za ${tm} (Health Connect).`, tgtTake: "Uzmi predlog", tgtNoData: "Kad upišeš vreme sa neke trke ili istrčiš bar 5 km, ovde dobijaš predlog.", tgtNoDataHc: "Upiši vreme sa neke trke ili poveži Health Connect u Profilu i dobićeš predlog vremena.", tgtYours: "Tvoj cilj", tgtSplits: "Međuvremena", tgtFinish: "Cilj", tgtNote: "Predlog je procena iz tvojih rezultata (Riegelova formula), ne savet trenera. Na trail trkama uspon menja tempo.", tgtVs: (g, d) => `Cilj ${g} · razlika ${d}`, plH: "Plan do trke", plWeeks: (n) => n === 1 ? "još 1 nedelja" : `još ${n} ${srPl(n, "nedelja", "nedelje", "nedelja")}`, plSrc: "Nedeljni kilometri: plan (okvir) i pretrčano iz Health Connect-a", plSrcNo: "Okvirni nedeljni kilometri do trke", plNow: "Ova nedelja", plLeft: (k) => `još ${k} km`, plDone: "Nedeljni plan je ispunjen", plLong: (k) => `Najduže trčanje ove nedelje: oko ${k} km`, plRaceWk: "Nedelja trke — lagano, odmor pred start.", plLevel: "Nivo plana", plLv: { beg: "Početni", mid: "Srednji", adv: "Napredni" }, plNoHc: "Poveži Health Connect u Profilu i pretrčani kilometri se upisuju sami.", plNote: "Okvirni plan — prilagodi ga sebi; nije savet trenera.", plStart: "sada", plRace: (d) => `trka ${d}`, plTaper: "smanjenje pred trku",
    chalShareBtn: "Podeli kao sliku", chalShareQ: "Ko istrči više kilometara?", chalShareRaceQ: "Ko je brži na trci?", chalShareText: "Izazov u aplikaciji Moje trke", chalShareLeft: (n) => n === 0 ? "poslednji dan" : `još ${n} ${srPl(n, "dan", "dana", "dana")}`,
    newMapH: "Mapa trka", newMapP: "U Trkama izaberi „Mapa” i vidi gde su trke — od Srbije do Tokija. Filteri važe i na mapi.", newMapBtn: "Otvori mapu",
    newPlanH: "Plan do trke", newPlanP: "Za trku na koju si prijavljen: okvirni nedeljni kilometri do starta, a sa Health Connect-om i koliko si pretrčao.", newPlanBtn: "Pronađi trku",
    newShareChalH: "Izazov kao slika", newShareChalP: "Rang lista izazova kao slika za Instagram, Facebook ili WhatsApp — Profil › Dostignuća › Izazovi.", newShareChalBtn: "Moji izazovi",
    achTab: "Dostignuća", profTab: "Profil", achH: "Dostignuća", achP: "Značke se otključavaju same kad upišeš rezultat.", achLv: "Nivoi",
    achN: { first: "Prvi start", k5: "Petica", k10: "Desetka", half: "Polumaratonac", full: "Maratonac", ultra: "Ultra", goat: "Planinska koza", trav: "Putnik", both: "Asfalt i trail", pb: "Novi rekord", chal: "Pobednik izazova", plan: "Planer", km: "Kilometri u sezoni", races: "Broj trka", gain: "Uspon ukupno" },
    achD: { first: "Upiši rezultat svoje prve trke.", k5: "Istrči trku od 5 km ili dužu.", k10: "Istrči trku od 10 km ili dužu.", half: "Istrči polumaraton (21,1 km).", full: "Istrči maraton (42,2 km).", ultra: "Istrči trku dužu od maratona.", goat: "Istrči trail trku sa usponom od 1000 m ili više.", trav: "Istrči trke u 3 različite zemlje.", both: "Istrči i asfaltnu i trail trku.", pb: "Obori svoj lični rekord na nekoj deonici.", chal: "Pobedi u izazovu prijatelja.", plan: "Označi 5 trka kao Prijavljen.", km: "Kilometri sa upisanih trka u ovoj godini.", races: "Sve trke sa upisanim rezultatom.", gain: "Ukupan uspon sa upisanih trka." },
    achLvN: ["Bronza", "Srebro", "Zlato"], achLvTo: ["bronze", "srebra", "zlata"], achUnit: { km: "km", races: "trka", gain: "m" },
    achTierTxt: (cur, next, unit, left, to) => `${cur} / ${next} ${unit} · još ${left} do ${to}`, achMax: "Zlato je osvojeno",
    achNew: "Novo dostignuće", achOne: "Dostignuće", achGot: "Otključano", achNext: "Sledeće:", achHome: "Sledeće dostignuće",
    achShareTxt: (n) => `Novo dostignuće u aplikaciji Moje trke: ${n} 🏅`, achAll: "Sva dostignuća →", toastAchCopied: "Tekst je kopiran.",
    noAdsH: "Bez reklama", noAdsP: "Jednokratna kupovina: baner sa dna ekrana nestaje zauvek, na svakom telefonu sa istim Google nalogom.",
    noAdsBuy: (p) => `Ukloni reklame · ${p}`, noAdsOn: "✓ Reklame su isključene. Hvala što podržavaš Moje trke!", restoreBuy: "Obnovi kupovinu",
    supPaidH: "Ili jednokratna podrška",
    toastNoAds: "Reklame su isključene. Hvala!", toastRestored: "Kupovina je obnovljena.", toastNothingRestored: "Nema kupovina za obnovu na ovom Google nalogu.",
    errBuy: "Kupovina nije uspela. Pokušaj ponovo.",
    updH: "Dostupna je nova verzija", updP: (v) => `Moje trke ${v} je spremna na Google Play-u.`, updGo: "Ažuriraj", updLater: "Kasnije",
    profPhoto: "Dodaj sliku", profPhotoChange: "Promeni sliku", profPhotoDel: "Ukloni sliku", profName: "Ime", profNamePh: "Kako da te zovemo?",
    profYear: (y, km, n) => `Sezona ${y}: ${km} km · ${n} ${srPl(n, "trka", "trke", "trka")}`, profNoRuns: "Još nema upisanih rezultata.",
    profLocal: "Slika i ime čuvaju se samo na ovom telefonu.", errPhoto: "Slika nije mogla da se učita. Probaj drugu.",
    nextLbl: "Tvoja sledeća trka · prijavljen", daysToStart: (n) => `${srPl(n, "dan", "dana", "dana")} do starta`,
    yourPb: "tvoj rekord", details: "Detalji",
    welcomeLbl: "Dobro došao", welcomeH: "Napravi svoj trkački kalendar",
    welcomeP: () => `1700+ trka iz više od 70 zemalja. Označi šta te zanima i dobićeš podsetnik pred start.`,
    noNextLbl: "Sledeća trka", noNextH: "Nemaš prijavu za sledeću trku",
    noNextP: "Pronađi trku i označi „Prijavljen\" — ovde ćeš videti odbrojavanje do starta.",
    findRace: "Pronađi trku", addOwn: "+ Dodaj svoju",
    soonIn: "Uskoro", allRaces: "Sve trke →", weekend: "Ovog vikenda",
    seasonH: (y) => `Tvoja sezona ${y}`, statsLink: "Statistika →", yourRaces: (n) => `Tvoje trke (${n})`,
    total: "Ukupno", season: (y) => `Sezona ${y}`, onCourse: "na stazi",
    kmByMonth: "Kilometri po mesecima", kmByYear: "Kilometri po godinama",
    prsH: "Lični rekordi", finishedH: (n) => `Istrčane trke (${n})`,
    statsEmpty: "Kad upišeš rezultat trke, ovde vidiš kilometre, uspon, lične rekorde i istoriju trka.",
    newH: "Šta je novo", newSub: "Mapa trka i plan do trke", newBadge: "Novo",
    newAchH: "Dostignuća", newAchP: "Značke za prvu trku, polumaraton, maraton, trke u više zemalja i nivoi za kilometre i uspon. Otključavaju se same kad upišeš rezultat — Profil › Dostignuća.", newAchBtn: "Pogledaj dostignuća",
    newPubH: "Javni mesečni izazov", newPubP: "Svakog meseca novi izazov za sve trkače iz aplikacije: pobeđuje ko istrči najviše kilometara do kraja meseca, a cilj je 100 km. Uključi se jednim dodirom, bez koda i prijatelja, i prati rang listu. Prvih 7 dana narednog meseca vidiš konačnu listu i pobednika.", newPubBtn: "Pogledaj izazov",
    newChalH: "Grupni izazovi", newChalP: "Izazovi celu ekipu — do 10 prijatelja u jednom izazovu, sa rang listom: ko istrči više kilometara do roka ili je najbrži na istoj trci. Napredak se osvežava sam za sve.", newChalBtn: "Napravi izazov",
    newGuideH: "Uputstvo", newGuideP: "Kratak uvod kroz aplikaciju: kako da pronađeš trku, označiš je i upišeš rezultat.", newGuideBtn: "Otvori uputstvo",
    newStatsH: "Statistika", newStatsP: "Novi tab sa kilometrima po mesecima, usponom, vremenom na stazi i ličnim rekordima po dužini.", newStatsBtn: "Otvori statistiku",
    share: "Podeli", shareStats: "Podeli statistiku", shareH: "Podeli na mrežama", shareRaceBtn: "Podeli trku",
    shareHint: "Slika se deli preko Instagrama, Facebooka, WhatsAppa ili bilo koje aplikacije.",
    yearH: (y) => `Moja sezona ${y}`, yearP: "Pregled godine spreman za deljenje: kilometri, uspon, najduža trka i najbrži tempo.", yearBtn: "Podeli moju sezonu",
    yearLongest: "Najduža trka", yearBest: "Najbrži tempo", yearCountries: "Zemlje", yearMix: "Trail · asfalt",
    shareTextYear: (y, km, n) => `Moja sezona ${y}: ${km} km na ${n} ${srPl(n, "trci", "trke", "trka")} 🏃`,
    addCal: "Dodaj u kalendar ↗", calNote: "Dodato iz aplikacije Moje trke",
    newRacesTitle: (n, c) => `${n} ${srPl(n, "nova trka", "nove trke", "novih trka")} — ${c}`, newRacesMore: (n) => ` i još ${n}`,
    shareSeason: (y) => `Moja sezona ${y}`, shareAll: "Moja trkačka statistika", shareNext: "Moja sledeća trka",
    shareRace: "Trka", shareResult: "Moj rezultat", shareRaces: "trka", shareGain: "uspon", shareCourse: "na stazi",
    shareDays: (n) => `${srPl(n, "dan", "dana", "dana")} do starta`, shareToday: "Danas je trka!",
    shareFoot: "Moje trke · kalendar trka za trkače", shareGet: "Besplatno na Google Play",
    shareTextStats: (lbl, km, n) => `${lbl}: ${km} km, ${n} ${srPl(n, "trka", "trke", "trka")} 🏃 #MojeTrke`,
    shareTextNext: (name, d) => `${name} — ${d} 🏃 #MojeTrke`,
    shareTextRes: (name, time) => `${name}: ${time} 🏅 #MojeTrke`,
    errShare: "Deljenje nije uspelo. Pokušaj ponovo.", shareMaking: "Pravim sliku…",
    fbRow: "Pošalji utisak", fbRowSub: "Predlog, greška ili trka koja fali",
    fbH: "Tvoj utisak", fbIntro: "Pomozi da Moje trke budu bolje. Poruka se šalje iz tvoje aplikacije za email.",
    fbRate: "Kako ti se sviđa aplikacija?", fbRateAria: (n) => `Ocena ${n} od 5`,
    fbType: "O čemu se radi?", fbTypes: { idea: "Predlog", bug: "Greška", race: "Trka koja fali", other: "Drugo" },
    fbText: "Poruka", fbTextPh: "Primer: Fali Zlatarski trail 12. juna, Nova Varoš, 21 km.",
    fbSend: "Pošalji", errFb: "Napiši poruku.", fbNote: "Otvara se email sa popunjenom porukom — samo pritisni „Pošalji”.",
    fbSubject: "Moje trke – utisak", fbCardP: "Napiši šta ti se dopada, šta fali ili koju trku da dodamo.", fbCardBtn: "Pošalji utisak",
    toastFb: "Otvoren email sa porukom.",
    onbSkip: "Preskoči", onbNext: "Dalje", onbStart: "Počni", onbAgain: "Prikaži uvod ponovo",
    onb1H: "Dobro došao u Moje trke",
    onb1P: () => `Kalendar trčanja: 1700+ trka iz više od 70 zemalja — asfalt, trail, ultra, OCR trke sa preprekama, triatlon i dečje trke. Kalendar se sam osvežava svake nedelje.`,
    onb2H: "Pronađi svoju trku",
    onb2P: "Na Početnoj vidiš šta je uskoro u tvojoj zemlji. U tabu Trke pretražuj, filtriraj po zemlji, mesecu i podlozi i sortiraj po datumu ili dužini.",
    onb3H: "Označi i ne propusti start",
    onb3P: "Dodirni trku i označi „Zanima me\" ili „Prijavljen\". Podsetnik stiže nedelju dana i dan pre trke.",
    onb4H: "Beleži rezultate",
    onb4P: "Posle trke upiši vreme — tempo se računa sam, a u Statistici vidiš kilometre i lične rekorde. Bez naloga: sve ostaje na tvom telefonu.",
    dataH: "Podaci", noSoon: "Nema predstojećih trka u ovoj zemlji.", homeCountry: "Zemlja za početnu",
    leg: "Deonica", time: "Vreme", hms: "č : m : s",
    hours: "Sati", minutes: "Minuti", seconds: "Sekunde",
    save: "Sačuvaj",
    reminders: "Podsetnici", next7: "Trke u narednih 7 dana",
    bellEmpty: "Nema ničega na redu. Podsetnik stiže za trke koje si označio sa „Zanima me\" ili „Prijavljen\".",
    today: "danas", tomorrow: "sutra", inNDays: (n) => `${n} dana`,
    stEntered: "prijavljen", stInterested: "zanima me",
    bellAsk: "Uključi obaveštenja",
    bellGranted: "Obaveštenje stiže kad otvoriš aplikaciju, jednom dnevno po trci.",
    bellNative: "Podsetnik stiže u 9 ujutru, nedelju dana i dan pre trke, i kad je aplikacija zatvorena.",
    inAWeek: "za nedelju dana",
    bellDefault: "Podsetnik se vidi ovde svaki put kad otvoriš aplikaciju.",
    backToTop: "Nazad na vrh",
    loadMore: "Učitaj još",
    calUpdated: "Kalendar trka ažuriran",
    adPrivacy: "Podešavanja privatnosti za oglase",
    addTitle: "Dodaj trku", name: "Naziv", place: "Mesto", date: "Datum",
    regLink: "Link za prijavu", regHint: "Dugme „Prijava\" se prikazuje do dana trke.",
    pick: "Odaberi…", pickDate: "Izaberi datum", errType: "Odaberi podlogu.", errCountry: "Odaberi zemlju.",
    phName: "Primer: Zlatarski trail", phCity: "Primer: Nova Varoš",
    pubLbl: (m) => `Javni izazov · ${m}`, pubH: (g, m) => `Ko istrči najviše u ${m}?`, pubP: "Svi trkači iz aplikacije. Pobeđuje ko istrči najviše kilometara do kraja meseca, a ko pređe 100 km ispunio je cilj. Računaju se trke i trčanja iz Health Connect-a.", pubWinner: (n) => `Prvo mesto: ${n}`, pubYouWon: "Pobeda je tvoja!", pubResP: (km, ok, n, g) => `Najviše: ${km} km. Cilj od ${g} km ispunilo je ${ok} od ${n} učesnika.`, pubResMe: (km, r, n) => `Ti: ${km} km · ${r}. mesto od ${n}`, pubGoalOk: "cilj ispunjen", pubFinal: "Konačna lista", pubCount: (n) => n === 0 ? "Budi prvi koji se uključio." : `Učesnika: ${n}`, pubJoin: "Uključi se", pubSignIn: "Prijavi se i uključi se", pubBoard: "Rang lista", pubBoardH: (m) => `Rang lista · ${m}`, pubPrivacy: "Tvoje ime i kilometri biće vidljivi svim učesnicima.", pubMe: (km, g, r, n) => `Ti: ${km} / ${g} km · ${r}. mesto od ${n}`, pubDone: "Cilj ispunjen — svaka čast!", pubRunner: "Trkač", pubJoined: "Uključen si u javni izazov!", pubErr: "Javni izazov trenutno nije dostupan. Pokušaj kasnije.", chalWaitP: "Niko se još nije pridružio. Izazov je zabavniji sa bar jednim prijateljem.", chalInvBtn: "Pošalji poziv", chalInvCopied: "Poziv je kopiran", chalInvH: "Izazov još čeka prijatelje", chalInvBody: (l) => `Niko se nije pridružio izazovu „${l}“. Pošalji poziv prijateljima.`, chalInvText: (l, code, url) => `Pridruži mi se u izazovu „${l}“ u aplikaciji Moje trke! U Profilu › Dostignuća izaberi „Imam kod“ i upiši: ${code}\n${url}`, reqNote: "Polja sa * su obavezna.", close: "Zatvori",
    legKm: "Dužina (km)", legGain: "Uspon (m)", helpAria: "Objašnjenje",
    legsHelp: "Deonica je jedna od trka na događaju, npr. polumaraton 21,1 km i trka na 5 km. Unesi bar jednu. Uspon je ukupna visinska razlika staze u metrima i nije obavezan.",
    sort: "Sortiranje", sortDate: "Po datumu", sortKmDesc: "Po dužini, najduže prvo", sortKmAsc: "Po dužini, najkraće prvo", sortCountry: "Po zemlji",
    surfaceLbl: "Podloga", showLbl: "Prikaz", clearAll: "Poništi sve",
    showN: (n) => `Prikaži ${n} ${srPl(n, "trku", "trke", "trka")}`,
    errUrl: "Link mora da počinje sa http:// ili https://.",
    surface: "Podloga", surfaceTrail: "Trail", surfaceCity: "Asfalt",
    legs: "Deonice", addLeg: "+ Dodaj deonicu", km: "km", gainM: "uspon m",
    cancel: "Otkaži", submitAdd: "Dodaj trku",
    region: "Region", restOfEurope: "Ostale zemlje",
    editTitle: "Ispravi podatke", saveEdit: "Sačuvaj ispravku", restore: "Vrati original",
    deleteRace: "Obriši ovu trku",
    deleteAsk: (n) => `Obrisati „${n}" zauvek?`,
    distAria: (i) => `Dužina deonice ${i}`, gainAria: (i) => `Uspon deonice ${i}`,
    removeLegAria: (i) => `Ukloni deonicu ${i}`,
    saveResult: "Sačuvaj rezultat",
    wipeTitle: "Obrisati sve?",
    wipeBody: "Briše sve oznake, prijave i upisana vremena. Kalendar trka ostaje.",
    wipeWarn: "Ovo se ne može poništiti. Kalendar trka ostaje.",
    wipeNo: "Ne", wipeYes: "Obriši", wipeAll: "Obriši sve", wipeMine: "Obriši moje podatke",
    storageOff: "Čuvanje nije dostupno u ovom prikazu.",
    storageOffBody: "Sve u aplikaciji radi normalno, ali oznake i vremena nestaju kad zatvoriš stranicu. Otvori artefakt u punom prikazu da bi se podaci čuvali.",
    errName: "Unesi naziv trke.", errDate: "Izaberi datum trke.",
    errOneLeg: "Unesi bar jednu deonicu.",
    errKm: (i) => `Dužina ${i}. deonice mora biti između 0 i 500 km.`,
    errGain: (i) => `Uspon ${i}. deonice mora biti između 0 i 20000 m.`,
    errKmAll: "Dužina svake deonice mora biti između 0 i 500 km.",
    errGainAll: "Uspon mora biti između 0 i 20000 m.",
    errDigits: "Unesi samo cifre.", errMinSec: "Minuti i sekunde idu do 59.",
    errNoTime: "Unesi vreme trke.", errTooLong: "Vreme mora biti kraće od 60 sati.",
    errNoDist: "Staze još nisu objavljene.",
    toastSaved: (t) => `Rezultat sačuvan: ${t}`,
    toastAdded: "Trka dodata u kalendar.", toastFixed: "Podaci ispravljeni.",
    toastRestored: "Vraćeni originalni podaci.", toastDeleted: "Trka obrisana.",
    toastCleared: "Uklonjeno iz tvoje sezone.", undo: "Vrati", regDo: (d, n) => n === 0 ? `Prijave se zatvaraju danas (${d})` : n === 1 ? `Prijave do ${d} — još 1 dan` : `Prijave do ${d} — još ${n} dana`, feeUpL: (d) => `Kotizacija raste ${d}`, regSoonH: (n) => n === 0 ? "Prijava se zatvara danas" : n === 1 ? "Prijava se zatvara sutra" : `Prijava se zatvara za ${n} dana`, feeSoonH: (n) => n <= 0 ? "Kotizacija raste od danas" : n === 1 ? "Kotizacija raste sutra" : `Kotizacija raste za ${n} dana`, regSoonMore: (n) => `+ još ${n}`, regSignUp: "Prijavi se ↗", regNoteTitle: "Rok za prijavu", regNoteBody: (name, d, n) => `${name} — prijave do ${d}${n === 1 ? " (sutra)" : n > 1 ? ` (još ${n} dana)` : ""}.`, feeNoteBody: (name, d) => `${name} — kotizacija raste ${d}.`, nearLbl: "U blizini", nearMe: "Moja lokacija", nearMeLbl: "tvoje lokacije", nearPick: "ili izaberi grad…", nearFrom: (r, l, gps) => gps ? `Trke do ${r} km od ${l}.` : `Trke do ${r} km · ${l}`, nearNeed: "Dozvoli lokaciju ili izaberi grad.", nearDenied: "Lokacija nije dostupna — izaberi grad.", nearOff: "Uključi lokaciju (GPS) na telefonu ili izaberi grad.", nearNoPerm: "Dozvoli aplikaciji pristup lokaciji u podešavanjima telefona ili izaberi grad.", nearKm: (k) => `${k} km od tebe`, frH: "Prijatelji na trkama", frP: "Trke na koje su se prijavili prijatelji iz tvojih izazova.", frShare: "Prikaži prijateljima na koje trke sam prijavljen", frShareP: "Vide ih samo članovi tvojih izazova.", frGoing: (names) => `Idu i: ${names}`, frTogether: "Idemo zajedno", frNone: "Kad se prijatelji iz izazova prijave na trku, videćeš ih ovde.", frYou: "i ti", toastWiped: "Sve obrisano.",
    supTitle: "Podrži autora",
    supBody: "Moje trke su besplatne i bez pretplate. Ako ti aplikacija pomaže, pogledaj kratku reklamu — nema ograničenja, možeš koliko god puta želiš.",
    supBtn: "Pogledaj reklamu",
    supLoading: "Učitavam reklamu…",
    supCount: (n) => `Bodovi podrške: ${n}. Hvala!`,
    toastThanks: "Hvala na podršci!",
    chalH: "Izazovi prijatelja", chalP: "Ko istrči više kilometara ili je brži na istoj trci? Napredak se osvežava sam za sve učesnike.",
    chalSignP: "Prijavi se preko Google-a i izazovi do 10 prijatelja — napredak se osvežava sam za sve učesnike.",
    chalNew: "Novi izazov", chalHaveCode: "Imam kod", chalReady: "Izazov je spreman", chalCreate: "Napravi izazov", chalSend: "Pošalji",
    chalKind: "Vrsta izazova", chalKindKm: "Kilometri", chalKindKmP: "Ko istrči više kilometara do roka", chalKindRace: "Ista trka", chalKindRaceP: "Ko je brži na trci na koju ste prijavljeni",
    chalUntil: "Do kada", chalEnd: { month: "Kraj meseca", d30: "30 dana", year: "Kraj godine" }, chalWhichRace: "Trka",
    chalNoRaces: "Prvo označi trku kao „Prijavljen” ili „Zanima me”.", chalPickRace: "Izaberi trku.", chalErr: "Izazov nije napravljen. Proveri internet i pokušaj ponovo.",
    chalCodeP: "Pošalji ovaj kod prijateljima — do 10 učesnika. Upisuju ga u Profil › Dostignuća › Imam kod.",
    chalKmMsg: (d) => `Ko istrči više kilometara na trkama do ${d}`, chalRaceMsg: (n) => `Ko je brži na trci ${n}`,
    chalMsg: (what, code) => `Izazivam te u aplikaciji Moje trke! ${what}. Otvori Profil › Dostignuća › Imam kod i upiši: ${code}`,
    chalEnterCode: "Kod izazova", chalAccept: "Prihvati izazov", chalBad: "Kod nije pronađen. Proveri da li je dobro prepisan.", chalFull: "Ovaj izazov je pun (10 učesnika).",
    chalKmLbl: (d) => `Kilometri · do ${d}`, chalAllLbl: (d) => `Sva trčanja · do ${d}`, chalAllMsg: (d) => `Ko istrči više kilometara — trke i treninzi — do ${d}`, chalSrc: "Šta se računa", chalSrcRaces: "Samo trke", chalSrcRacesP: "Rezultati upisani za trke", chalSrcAll: "Sva trčanja", chalSrcAllP: "Trke i treninzi iz Strave, Garmina, Samsung Health… (Health Connect)", chalAllP: "Računaju se sva trčanja iz Health Connect-a (Strava, Garmin, Samsung Health…) i trke iz kalendara.", chalHcHint: "Poveži Health Connect u Profilu da ti se računaju i treninzi — sada se broje samo trke.", chalRuns: (n) => `${n} ${n % 10 === 1 && n % 100 !== 11 ? "trčanje" : "trčanja"}`, chalRaceLbl: (n) => `Ista trka · ${n}`,
    chalDaysLeft: (n) => (n <= 0 ? "poslednji dan" : `još ${n} ${srPl(n, "dan", "dana", "dana")}`), chalOpen: (c) => `čeka prijatelje · ${c}`, chalDone: "završeno",
    chalWaiting: "čeka", chalAfterRace: "posle trke", chalNoTime: "bez vremena", chalWon: "Pobeda! Ti si pobednik izazova.", chalLost: (n) => `Prvo mesto: ${n}`, chalEnded: (n) => `Završeni izazovi (${n})`, chalMore: (n) => `+ još ${n} ${n % 10 === 1 && n % 100 !== 11 ? "izazov" : "izazova"}`, chalCrew: (n, c) => `Učesnika: ${n}/10 · kod ${c}`, chalCopy: "Kopiraj kod", chalDel: "Obriši izazov", chalDelSure: "Sigurno obriši?", chalDelP: "Niko se još nije pridružio — izazov možeš da obrišeš.", toastChalCopied: "Kod izazova je kopiran.", toastChalDeleted: "Izazov je obrisan.", chalTie: "Nerešeno!",
    chalWins: (n) => `Pobede u izazovima: ${n}`, chalHomeH: "Izazovi", chalAll: "Svi izazovi →", toastChalJoined: "Izazov je prihvaćen!",
    badge: { bronze: "Bronzani podržavalac", silver: "Srebrni podržavalac", gold: "Zlatni podržavalac" },
    badgeShort: { bronze: "bronzane", silver: "srebrne", gold: "zlatne" },
    badgeNext: (k, b) => `Još ${k} ${srPl(k, "bod", "boda", "bodova")} do ${b} značke.`,
    badgeTop: "Imaš najvišu značku — hvala što si uz Moje trke!",
    cmpH: "Uporedi sa prijateljem",
    cmpP: "Pošalji svoj kod prijatelju, a on tebi svoj — uporedite sezonu i lične rekorde. Kod ide samo porukom koju ti pošalješ.",
    cmpSend: "Pošalji svoj kod", cmpEnter: "Unesi kod prijatelja", cmpPaste: "Nalepi poruku ili kod koji si dobio",
    cmpGo: "Uporedi", cmpBad: "Ovo nije ispravan kod iz aplikacije Moje trke.", cmpYou: "Ti", cmpFriend: "Prijatelj", cmpRaces: "Trke", cmpKm: "Kilometri", cmpGain: "Uspon", cmpTime: "Na stazi", cmpPR: (k) => `Rekord ${k} km`,
    cmpMsg: (code) => `Uporedi svoju trkačku sezonu sa mnom u aplikaciji Moje trke 🏃\nOtvori Statistika › Uporedi sa prijateljem i nalepi ovu poruku.\n\n${code}`,
    cmpSeason: (y) => `Sezona ${y}`, cmpPRs: "Lični rekordi", cmpLast: (n) => `Poslednje poređenje: ${n}`, cmpShow: "Prikaži",
    cmpScore: (a, b) => `${a} : ${b}`, cmpName: "Tvoje ime u kodu (opciono)", toastCodeCopied: "Kod je kopiran — nalepi ga u poruku prijatelju.",

    errRewardAd: "Reklama trenutno nije dostupna. Pokušaj malo kasnije.",
    acctTitle: "Nalog i sinhronizacija",
    acctBody: "Prijavi se Google nalogom i tvoje oznake, vremena i dodate trke čuvaće se i na nalogu — ne gube se kad promeniš telefon, a vide se na svakom uređaju gde se prijaviš.",
    acctSignIn: "Prijavi se preko Google-a",
    acctAs: (e) => `Nalog: ${e}`,
    acctSynced: (d) => `Sinhronizovano u ${d}`, acctSyncing: "Sinhronizujem…",
    acctSyncErr: "Sinhronizacija nije uspela — proveri internet.",
    acctSyncNow: "Sinhronizuj sada", acctSignOut: "Odjavi se", acctDelete: "Obriši nalog",
    acctDelTitle: "Brisanje naloga",
    acctDelBody: "Brišemo tvoj nalog i sve podatke sačuvane na njemu. Podaci na ovom telefonu ostaju. Ovo ne može da se poništi.",
    toastSignedIn: "Prijavljen si — podaci se sinhronizuju.", toastSignedOut: "Odjavljen si. Podaci ostaju na telefonu.",
    toastAcctDeleted: "Nalog i podaci na njemu su obrisani.",
    errSignIn: "Prijava nije uspela. Pokušaj ponovo.", errAcctDelete: "Brisanje naloga nije uspelo. Pokušaj ponovo.",
    backupTitle: "Rezervna kopija",
    backupBody: "Sačuvaj oznake, vremena i trke koje si dodao u fajl, pa ih vrati na novom telefonu.",
    exportBtn: "Izvezi podatke", importBtn: "Uvezi podatke",
    importTitle: "Uvoz podataka",
    importInfo: (n, c, d) => `Fajl sadrži oznake za ${n} ${srPl(n, "trku", "trke", "trka")} i ${c} ${srPl(c, "tvoju trku", "tvoje trke", "tvojih trka")}${d ? ` (sačuvano ${d})` : ""}.`,
    importHow: "„Spoji” dodaje podatke iz fajla uz postojeće. „Zameni sve” briše sadašnje podatke i ostavlja samo one iz fajla.",
    importMerge: "Spoji", importReplace: "Zameni sve",
    toastExported: "Rezervna kopija je sačuvana.", toastExportedDocs: "Rezervna kopija je sačuvana u telefonu: Dokumenti › Moje trke.", toastImported: "Podaci su uvezeni.",
    errImport: "Ovaj fajl nije rezervna kopija aplikacije Moje trke.", errExport: "Izvoz nije uspeo. Pokušaj ponovo.",
    nothingToWipe: "Nemaš ništa sačuvano — nema šta da se obriše.",
    wipeCount: (n) => `Brišeš oznake i vremena za ${n} ${n === 1 ? "trku" : "trka"}, zajedno sa trkama koje si sam dodao i ispravkama koje si uneo.`,
    giveUp: "Odustani",
    credit: "Svaki kilometar se računa. Trčite pametno, živite zdravo.",
    langLabel: "Jezik", langOther: "EN", langSwitch: "Switch to English",
    errStorageNA: "Skladište nije dostupno u ovom prikazu.", errReadBack: "Zapis se ne čita nazad.",
  },
  en: {
    appTitle: "My Races",
    heroAlt: "My Races — trail and road races in one place",
    next: "Up next:",
    inDays: (n) => (n === 0 ? "today" : `in ${n} ${n === 1 ? "day" : "days"}`),
    emptyLead: "Build your race calendar. Mark what interests you, sign up, log your time when you finish.",
    addRace: "+ Add race",
    statDone: "finished", statReg: "entries", statKm: "kilometres", statGain: "climbed",
    statRaces: (n) => `${n} ${n === 1 ? "race" : "races"}`,
    search: "Search races…", searchAria: "Search race or place",
    country: "Country", allCountries: "All countries",
    month: "Month", allMonths: "All months",
    filters: "Filters", all: "All", trail: "Trail", city: "Road",
    mine: "My season", interested: "Interested", past: "Past races",
    resetFilters: "✕ Clear filters",
    noResults: "No races match these filters",
    noResultsHint: "Change the filters above, or add a race you know about that isn't in the calendar.",
    tagTrail: "Trail", tagCity: "Road", tagEdited: "Edited", tagUnc: "Unconfirmed",
    uncTitle: "Date and distances are estimates — check with the organiser.",
    pastRace: "past", distTbd: "courses TBA",
    chipInterested: "Interested", chipRegistered: "Entered", chipDone: "Finished",
    remove: "Clear status", fix: "Edit details", signUp: "Sign up ↗",
    status: "Race status", logTime: "Log time", editTime: "Edit time",
    timePh: "h:mm:ss", timeHint: "Type digits only, e.g. 41230 is 4:12:30.",
    pickLeg: "Choose a distance", errLeg: "Choose a distance.",
    monthN: (n) => `${n} ${n === 1 ? "race" : "races"}`,
    back: "Back", openDetails: (n) => `Open details: ${n}`,
    legPickHint: "Tap the distance you're running — it shows on Home, in reminders and when you log your result.", legYours: "Yours", yourStatus: "Your status", statusHint: "Interested and Entered bring a reminder a week and a day before the race.",
    resultH: "Your result", logResult: "Log result", editResult: "Edit result",
    resultEmpty: "You marked this race as finished. Log your time so it counts in your stats.",
    placing: "Place", placingPh: "Example: 57", note: "Note", notePh: "Example: hot day, good pace until km 30",
    paceL: "Pace", paceAuto: "worked out from the distance and time",
    errPlace: "Place must be a whole number above 0.",
    placeShort: (n) => `Place ${n}`, pr: (km) => `Personal best over ${km} km`,
    onMap: "Show on map ↗", detailsH: "About the race", legsH: "Distances",
    tabHome: "Home", tabRaces: "Races", tabStats: "Stats", tabProfile: "Profile",
    hcH: "Connected apps", hcP: "Connect Health Connect and after a race the app finds your run by itself and offers to log your time and distance.", hcConnect: "Connect Health Connect", hcPriv: "Reads runs only (date, km, time). Runs are not sent to a server — an “All runs” challenge shares only your kilometre total.", hcNeed: "Connecting needs the free Health Connect app (by Google). Install it, then come back and tap “Connect Health Connect”.", hcGet: "Install Health Connect",
    hcOn: "Connected to Health Connect", hcAuto: "Suggest a result after a race", hcAutoP: "On race day, looks for a run from your connected apps", hcLast: "Last run", hcNone: "No runs in the last 30 days.", hcOff: "Disconnect",
    toastHcOn: "Health Connect connected.", toastHcOff: "Disconnected. You can also remove the permission in Health Connect.", hcInstall: "Install Health Connect from Google Play, then try again.", hcDenied: "Permission not granted.", hcErr: "Health Connect isn't responding right now.",
    hcImport: "Import from Health Connect", hcTake: "Use", hcNoRuns: "No runs in Health Connect on that day. Check that the app you record with (Samsung Health, Strava…) writes exercise to Health Connect.", hcReadErr: "Health Connect returned no data. Check permissions: Health Connect › App permissions › Moje trke › Exercise and Distance.", hcOpenSet: "Open Health Connect", hcChk: "Check Health Connect", hcChkPerm: "Exercise permission", hcChkYes: "granted", hcChkNo: "not granted", hcChkErr: "Error", hcChkN: (n) => `Activities in the last 30 days: ${n}`, hcChkNone: "Health Connect returned no activities. Open Health Connect › Data and access › Exercise and check the run is there — if not, turn on writing to Health Connect in the app you record with (Samsung Health › Settings › Health Connect, Strava › Settings › Health Connect).", hcRun: "Run", hcActT: { RUNNING: "Run", RUNNING_TREADMILL: "Treadmill", HIKING: "Hike", WALKING: "Walk", OTHER: "Activity", HIGH_INTENSITY_INTERVAL_TRAINING: "Intervals", BIKING: "Ride" }, hcFound: "Run found", hcTimeL: "time", hcLegIn: "Distance in the app:", hcLog: "Log result", hcNot: "Not this one",
    rateH: "Enjoying the app?", rateP: "A rating on Google Play helps a lot — it's how other runners find the app. It takes 10 seconds.", rateYes: "Rate it", rateNo: "I have a suggestion", rateLater: "Later",
    wxH: "Race-day weather", wxUpd: "Forecast updates every day · Open-Meteo", wxRain: (p) => `Rain ${p}%`, wxWind: (w) => `Wind ${w} km/h`,
    wxTipHot: "It'll be warm — drink and start easy.", wxTipCold: "Cold at the start — layers, hat and gloves.", wxTipRain: "Rain likely — a cap and dry clothes for after.", wxTipWind: "Strong wind — save energy on exposed parts.", wxTipOk: "Ideal running weather.",
    goalH: (y) => `${y} goal`, goalSet: "Set a goal", goalEmptyP: (y) => `How many kilometres do you want to run in ${y}?`, goalLeft: (n) => `${n} km to go`, goalAhead: (n) => `on track (+${n} km)`, goalBehind: (n) => `${n} km behind plan`, goalDone: "Goal reached! 🎉",
    goalSrc: "Races and training from Health Connect", goalSrcRaces: "Counts your logged race results", goalSheetH: (y) => `${y} running goal`, goalSheetP: "How many kilometres do you want to run this year? Logged race results count, and with Health Connect every training run too.", goalKm: "Kilometres", goalSave: "Save goal", goalRemove: "Remove goal", goalBad: "Enter a number from 10 to 20,000.", toastGoal: "Goal saved.", toastGoalOff: "Goal removed.",
    chalTeaseH: "Challenge your friends", chalTeaseP: "Who runs more kilometres, or who's faster at the same race? Up to 10 friends, progress updates by itself.", chalTeaseBtn: "Sign in and challenge friends", chalSample: "Example challenge",
    chalPerks: ["Challenges for up to 10 friends with a leaderboard", "“All runs” — training from Health Connect counts too", "Your races and results are saved to your account"], chalSignCode: "I have a code",
    chalPendH: "I have a challenge code", chalPendP: "Enter the code you got. Challenges need a Google account — after you sign in we add you to the challenge.", chalPendGo: "Sign in and join", chalPendBad: "The code has 6 characters (letters and digits).", toastChalPendFail: "Challenge code not found.",
    dAll: "All", d5: "5K", d10: "10K", dHalf: "Half", dMar: "Marathon", dUltra: "Ultra", fDist: "Distance",
    pkH: "Race checklist", pkItems: ["Race number and chip", "Racing shoes and socks", "Top and shorts", "Gels and water", "Watch and phone charged", "Anti-chafe and plasters", "Clothes for after"], pkAdd: "Add item", pkAddPh: "e.g. cap", pkDone: (a, b) => `${a} / ${b} packed`, pkDel: "Remove item",
    remCheck: "Check your race checklist.",
    nfH: "Tell me about new races", nfP: (c) => `Once a week, for new races in ${c}.`, nfType: "Type", nfDist: "Distance", nfAny: "All", nfTitle: (n) => n === 1 ? "A new race for you" : `${n} new races for you`,
    vList: "List", vMap: "Map", mapAria: "Race map", mapZoomIn: "Zoom in", mapZoomOut: "Zoom out", mapHome: "Show all races on the map", mapHint: "Tap a circle to zoom in or see the races.", mapNoGeo: (n) => `${n} ${n === 1 ? "race is" : "races are"} not on the map (unknown place).`, mapArea: (n) => `${n} ${n === 1 ? "race" : "races"} here`, mapClose: "Close list", mapEmpty: "No races for these filters.",
    tgtH: "Target time", tgtPickLeg: "Pick your distance above to get a suggested time and pace.", tgtSug: "Suggested:", tgtFromRace: (n, km, tm) => `From your race ${n} (${km} km in ${tm}).`, tgtFromHc: (km, tm, d) => `From your run on ${d}: ${km} km in ${tm} (Health Connect).`, tgtTake: "Use suggestion", tgtNoData: "Log a race time or run at least 5 km and you'll get a suggestion here.", tgtNoDataHc: "Log a race time or connect Health Connect in Profile to get a suggested time.", tgtYours: "Your target", tgtSplits: "Splits", tgtFinish: "Finish", tgtNote: "The suggestion is an estimate from your results (Riegel formula), not coaching advice. On trail races, climbing changes the pace.", tgtVs: (g, d) => `Target ${g} · difference ${d}`, plH: "Plan to race day", plWeeks: (n) => n === 1 ? "1 week to go" : `${n} weeks to go`, plSrc: "Weekly kilometres: plan (outline) and run from Health Connect", plSrcNo: "Rough weekly kilometres to race day", plNow: "This week", plLeft: (k) => `${k} km to go`, plDone: "Weekly plan done", plLong: (k) => `Longest run this week: about ${k} km`, plRaceWk: "Race week — keep it easy and rest before the start.", plLevel: "Plan level", plLv: { beg: "Beginner", mid: "Intermediate", adv: "Advanced" }, plNoHc: "Connect Health Connect in Profile and your kilometres fill in by themselves.", plNote: "A rough plan — adjust it to you; not coaching advice.", plStart: "now", plRace: (d) => `race ${d}`, plTaper: "taper",
    chalShareBtn: "Share as image", chalShareQ: "Who runs more kilometres?", chalShareRaceQ: "Who's faster at the race?", chalShareText: "A challenge in Moje trke", chalShareLeft: (n) => n === 0 ? "last day" : `${n} ${n === 1 ? "day" : "days"} left`,
    newMapH: "Race map", newMapP: "In Races choose “Map” and see where the races are — from London to Tokyo. Filters work on the map too.", newMapBtn: "Open the map",
    newPlanH: "Plan to race day", newPlanP: "For a race you're registered for: rough weekly kilometres to the start and, with Health Connect, how much you've run.", newPlanBtn: "Find a race",
    newShareChalH: "Challenge as an image", newShareChalP: "Your challenge leaderboard as an image for Instagram, Facebook or WhatsApp — Profile › Achievements › Challenges.", newShareChalBtn: "My challenges",
    achTab: "Achievements", profTab: "Profile", achH: "Achievements", achP: "Badges unlock by themselves when you log a result.", achLv: "Levels",
    achN: { first: "First start", k5: "5K", k10: "10K", half: "Half marathoner", full: "Marathoner", ultra: "Ultra", goat: "Mountain goat", trav: "Traveller", both: "Road and trail", pb: "New PB", chal: "Challenge winner", plan: "Planner", km: "Season kilometres", races: "Races", gain: "Total climb" },
    achD: { first: "Log the result of your first race.", k5: "Run a race of 5 km or longer.", k10: "Run a race of 10 km or longer.", half: "Run a half marathon (21.1 km).", full: "Run a marathon (42.2 km).", ultra: "Run a race longer than a marathon.", goat: "Run a trail race with 1000 m or more of climbing.", trav: "Run races in 3 different countries.", both: "Run both a road race and a trail race.", pb: "Beat your personal best at a distance.", chal: "Win a challenge against a friend.", plan: "Mark 5 races as Entered.", km: "Kilometres from races logged this year.", races: "All races with a logged result.", gain: "Total climbing from logged races." },
    achLvN: ["Bronze", "Silver", "Gold"], achLvTo: ["bronze", "silver", "gold"], achUnit: { km: "km", races: "races", gain: "m" },
    achTierTxt: (cur, next, unit, left, to) => `${cur} / ${next} ${unit} · ${left} to ${to}`, achMax: "Gold reached",
    achNew: "New achievement", achOne: "Achievement", achGot: "Unlocked", achNext: "Next:", achHome: "Next achievement",
    achShareTxt: (n) => `New achievement in the Moje trke app: ${n} 🏅`, achAll: "All achievements →", toastAchCopied: "Text copied.",
    noAdsH: "Ad-free", noAdsP: "One-time purchase: the banner at the bottom disappears for good, on every phone with the same Google account.",
    noAdsBuy: (p) => `Remove ads · ${p}`, noAdsOn: "✓ Ads are off. Thanks for supporting Moje trke!", restoreBuy: "Restore purchase",
    supPaidH: "Or a one-time tip",
    toastNoAds: "Ads are off. Thank you!", toastRestored: "Purchases restored.", toastNothingRestored: "No purchases to restore on this Google account.",
    errBuy: "The purchase didn't go through. Please try again.",
    updH: "A new version is available", updP: (v) => `Moje trke ${v} is ready on Google Play.`, updGo: "Update", updLater: "Later",
    profPhoto: "Add photo", profPhotoChange: "Change photo", profPhotoDel: "Remove photo", profName: "Name", profNamePh: "What should we call you?",
    profYear: (y, km, n) => `${y} season: ${km} km · ${n} ${n === 1 ? "race" : "races"}`, profNoRuns: "No results logged yet.",
    profLocal: "Your photo and name are kept on this phone only.", errPhoto: "That picture couldn't be loaded. Try another one.",
    nextLbl: "Your next race · entered", daysToStart: (n) => `${n === 1 ? "day" : "days"} to start`,
    yourPb: "your best", details: "Details",
    welcomeLbl: "Welcome", welcomeH: "Build your race calendar",
    welcomeP: () => `1,700+ races from over 70 countries. Mark the ones you like and get a reminder before the start.`,
    noNextLbl: "Next race", noNextH: "No entry for an upcoming race",
    noNextP: "Find a race and mark it Entered — the countdown to the start shows up here.",
    findRace: "Find a race", addOwn: "+ Add your own",
    soonIn: "Coming up", allRaces: "All races →", weekend: "This weekend",
    seasonH: (y) => `Your ${y} season`, statsLink: "Stats →", yourRaces: (n) => `Your races (${n})`,
    total: "All time", season: (y) => `${y} season`, onCourse: "on course",
    kmByMonth: "Kilometres by month", kmByYear: "Kilometres by year",
    prsH: "Personal bests", finishedH: (n) => `Finished races (${n})`,
    statsEmpty: "Log a race result and you'll see your kilometres, climbing, personal bests and race history here.",
    newH: "What's new", newSub: "Race map and plan to race day", newBadge: "New",
    newAchH: "Achievements", newAchP: "Badges for your first race, half marathon, marathon, races in several countries, plus levels for kilometres and climbing. They unlock by themselves when you log a result — Profile › Achievements.", newAchBtn: "See achievements",
    newPubH: "Public monthly challenge", newPubP: "A new challenge every month for every runner in the app: whoever runs the most kilometres by the end of the month wins, and the goal is 100 km. Join with one tap, no code or friends needed, and follow the leaderboard. For the first 7 days of the next month you'll see the final standings and the winner.", newPubBtn: "See the challenge",
    newChalH: "Group challenges", newChalP: "Challenge your whole crew — up to 10 friends in one challenge, with a leaderboard: who runs the most kilometres by a deadline, or who's fastest at the same race. Progress updates by itself for everyone.", newChalBtn: "Create a challenge",
    newGuideH: "Guide", newGuideP: "A short tour of the app: how to find a race, mark it and log your result.", newGuideBtn: "Open the guide",
    newStatsH: "Stats", newStatsP: "A new tab with kilometres by month, climbing, time on course and personal bests by distance.", newStatsBtn: "Open stats",
    share: "Share", shareStats: "Share stats", shareH: "Share", shareRaceBtn: "Share race",
    shareHint: "Share the picture to Instagram, Facebook, WhatsApp or any other app.",
    yearH: (y) => `My ${y} season`, yearP: "Your year, ready to share: kilometres, climbing, longest race and fastest pace.", yearBtn: "Share my season",
    yearLongest: "Longest race", yearBest: "Fastest pace", yearCountries: "Countries", yearMix: "Trail · road",
    shareTextYear: (y, km, n) => `My ${y} season: ${km} km over ${n} ${n === 1 ? "race" : "races"} 🏃`,
    addCal: "Add to calendar ↗", calNote: "Added from the Moje trke app",
    newRacesTitle: (n, c) => `${n} new ${n === 1 ? "race" : "races"} — ${c}`, newRacesMore: (n) => ` and ${n} more`,
    shareSeason: (y) => `My ${y} season`, shareAll: "My running stats", shareNext: "My next race",
    shareRace: "Race", shareResult: "My result", shareRaces: "races", shareGain: "climbed", shareCourse: "on course",
    shareDays: (n) => `${n === 1 ? "day" : "days"} to go`, shareToday: "Race day!",
    shareFoot: "Moje trke · the race calendar for runners", shareGet: "Free on Google Play",
    shareTextStats: (lbl, km, n) => `${lbl}: ${km} km, ${n} ${n === 1 ? "race" : "races"} 🏃 #MojeTrke`,
    shareTextNext: (name, d) => `${name} — ${d} 🏃 #MojeTrke`,
    shareTextRes: (name, time) => `${name}: ${time} 🏅 #MojeTrke`,
    errShare: "Sharing failed. Please try again.", shareMaking: "Making the picture…",
    fbRow: "Send feedback", fbRowSub: "An idea, a bug or a missing race",
    fbH: "Your feedback", fbIntro: "Help make Moje trke better. The message is sent from your email app.",
    fbRate: "How do you like the app?", fbRateAria: (n) => `Rating ${n} of 5`,
    fbType: "What is it about?", fbTypes: { idea: "Idea", bug: "Bug", race: "Missing race", other: "Other" },
    fbText: "Message", fbTextPh: "Example: Zlatar Trail on 12 June is missing, Nova Varoš, 21 km.",
    fbSend: "Send", errFb: "Write a message.", fbNote: "An email opens with your message filled in — just tap Send.",
    fbSubject: "Moje trke – feedback", fbCardP: "Tell us what you like, what's missing or which race to add.", fbCardBtn: "Send feedback",
    toastFb: "Email with your message opened.",
    onbSkip: "Skip", onbNext: "Next", onbStart: "Get started", onbAgain: "Show the intro again",
    onb1H: "Welcome to Moje trke",
    onb1P: () => `A running calendar: 1,700+ races from over 70 countries — road, trail, ultra, OCR obstacle races, triathlon and kids' races. It updates itself every week.`,
    onb2H: "Find your race",
    onb2P: "Home shows what's coming up in your country. In the Races tab you can search, filter by country, month and surface, and sort by date or length.",
    onb3H: "Mark it, don't miss the start",
    onb3P: "Tap a race and mark it Interested or Entered. A reminder arrives a week and a day before the race.",
    onb4H: "Log your results",
    onb4P: "After the race, log your time — pace is worked out for you, and Stats shows your kilometres and personal bests. No account: everything stays on your phone.",
    dataH: "Data", noSoon: "No upcoming races in this country.", homeCountry: "Country for home",
    leg: "Distance", time: "Time", hms: "h : m : s",
    hours: "Hours", minutes: "Minutes", seconds: "Seconds",
    save: "Save",
    reminders: "Reminders", next7: "Races in the next 7 days",
    bellEmpty: "Nothing coming up. Reminders appear for races you marked Interested or Entered.",
    today: "today", tomorrow: "tomorrow", inNDays: (n) => `${n} days`,
    stEntered: "entered", stInterested: "interested",
    bellAsk: "Turn on notifications",
    bellGranted: "A notification arrives when you open the app, once a day per race.",
    bellNative: "Reminders arrive at 9 am a week and a day before the race, even when the app is closed.",
    inAWeek: "in a week",
    bellDefault: "Reminders show up here every time you open the app.",
    backToTop: "Back to top",
    loadMore: "Load more",
    calUpdated: "Race calendar updated",
    adPrivacy: "Ad privacy settings",
    addTitle: "Add race", name: "Name", place: "Place", date: "Date",
    regLink: "Registration link", regHint: "The sign-up button shows until race day.",
    pick: "Choose…", pickDate: "Pick a date", errType: "Choose the surface.", errCountry: "Choose the country.",
    phName: "Example: Zlatar Trail", phCity: "Example: Nova Varoš",
    pubLbl: (m) => `Public challenge · ${m}`, pubH: (g, m) => `Who runs the most in ${m}?`, pubP: "Every runner in the app. Whoever runs the most kilometres by the end of the month wins, and passing 100 km means you hit the goal. Races and Health Connect runs count.", pubWinner: (n) => `Winner: ${n}`, pubYouWon: "You won!", pubResP: (km, ok, n, g) => `Most: ${km} km. ${ok} of ${n} runners hit the ${g} km goal.`, pubResMe: (km, r, n) => `You: ${km} km · ${r} of ${n}`, pubGoalOk: "goal reached", pubFinal: "Final standings", pubCount: (n) => n === 0 ? "Be the first to join." : `Runners taking part: ${n}`, pubJoin: "Join", pubSignIn: "Sign in and join", pubBoard: "Leaderboard", pubBoardH: (m) => `Leaderboard · ${m}`, pubPrivacy: "Your name and kilometres will be visible to everyone taking part.", pubMe: (km, g, r, n) => `You: ${km} / ${g} km · ${r} of ${n}`, pubDone: "Goal reached — well done!", pubRunner: "Runner", pubJoined: "You've joined the public challenge!", pubErr: "The public challenge isn't available right now. Try again later.", chalWaitP: "Nobody has joined yet. A challenge is more fun with at least one friend.", chalInvBtn: "Send invite", chalInvCopied: "Invite copied", chalInvH: "Your challenge is waiting for friends", chalInvBody: (l) => `Nobody has joined “${l}” yet. Send your friends an invite.`, chalInvText: (l, code, url) => `Join my challenge “${l}” in Moje trke! In Profile › Achievements tap “I have a code” and enter: ${code}\n${url}`, reqNote: "Fields marked * are required.", close: "Close",
    legKm: "Length (km)", legGain: "Climb (m)", helpAria: "Explanation",
    legsHelp: "A distance is one of the races at the event, e.g. a 21.1 km half marathon and a 5 km run. Enter at least one. Climb is the total elevation gain in metres and is optional.",
    sort: "Sort", sortDate: "By date", sortKmDesc: "By length, longest first", sortKmAsc: "By length, shortest first", sortCountry: "By country",
    surfaceLbl: "Surface", showLbl: "Show", clearAll: "Clear all",
    showN: (n) => `Show ${n} ${n === 1 ? "race" : "races"}`,
    errUrl: "The link must start with http:// or https://.",
    surface: "Surface", surfaceTrail: "Trail", surfaceCity: "Road",
    legs: "Distances", addLeg: "+ Add distance", km: "km", gainM: "climb m",
    cancel: "Cancel", submitAdd: "Add race",
    region: "Region", restOfEurope: "Other countries",
    editTitle: "Edit details", saveEdit: "Save changes", restore: "Restore original",
    deleteRace: "Delete this race",
    deleteAsk: (n) => `Delete "${n}" for good?`,
    distAria: (i) => `Length of distance ${i}`, gainAria: (i) => `Climb on distance ${i}`,
    removeLegAria: (i) => `Remove distance ${i}`,
    saveResult: "Save result",
    wipeTitle: "Erase everything?",
    wipeBody: "Erases every mark, entry and logged time. The race calendar stays.",
    wipeWarn: "This cannot be undone. The race calendar stays.",
    wipeNo: "No", wipeYes: "Erase", wipeAll: "Erase all", wipeMine: "Erase my data",
    storageOff: "Saving is unavailable in this view.",
    storageOffBody: "Everything works normally, but marks and times disappear when you close the page. Open the artifact in full view to keep your data.",
    errName: "Enter the race name.", errDate: "Pick the race date.",
    errOneLeg: "Enter at least one distance.",
    errKm: (i) => `Distance ${i} must be between 0 and 500 km.`,
    errGain: (i) => `Climb on distance ${i} must be between 0 and 20000 m.`,
    errKmAll: "Every distance must be between 0 and 500 km.",
    errGainAll: "Climb must be between 0 and 20000 m.",
    errDigits: "Digits only.", errMinSec: "Minutes and seconds go up to 59.",
    errNoTime: "Enter your race time.", errTooLong: "Time must be under 60 hours.",
    errNoDist: "Courses have not been published yet.",
    toastSaved: (t) => `Result saved: ${t}`,
    toastAdded: "Race added to the calendar.", toastFixed: "Details updated.",
    toastRestored: "Original details restored.", toastDeleted: "Race deleted.",
    toastCleared: "Removed from your season.", undo: "Undo", regDo: (d, n) => n === 0 ? `Entries close today (${d})` : n === 1 ? `Entries until ${d} — 1 day left` : `Entries until ${d} — ${n} days left`, feeUpL: (d) => `Entry fee goes up ${d}`, regSoonH: (n) => n === 0 ? "Entries close today" : n === 1 ? "Entries close tomorrow" : `Entries close in ${n} days`, feeSoonH: (n) => n <= 0 ? "Entry fee goes up today" : n === 1 ? "Entry fee goes up tomorrow" : `Entry fee goes up in ${n} days`, regSoonMore: (n) => `+ ${n} more`, regSignUp: "Sign up ↗", regNoteTitle: "Entry deadline", regNoteBody: (name, d, n) => `${name} — entries until ${d}${n === 1 ? " (tomorrow)" : n > 1 ? ` (${n} days left)` : ""}.`, feeNoteBody: (name, d) => `${name} — entry fee goes up ${d}.`, nearLbl: "Nearby", nearMe: "My location", nearMeLbl: "your location", nearPick: "or pick a city…", nearFrom: (r, l) => `Races within ${r} km of ${l}.`, nearNeed: "Allow location or pick a city.", nearDenied: "Location not available — pick a city.", nearOff: "Turn on location (GPS) on your phone or pick a city.", nearNoPerm: "Allow location access for the app in phone settings or pick a city.", nearKm: (k) => `${k} km away`, frH: "Friends at races", frP: "Races your challenge friends have entered.", frShare: "Show friends which races I've entered", frShareP: "Only members of your challenges see them.", frGoing: (names) => `Also going: ${names}`, frTogether: "Let's go together", frNone: "When friends from your challenges enter a race, you'll see them here.", frYou: "you too", toastWiped: "Everything erased.",
    supTitle: "Support the author",
    supBody: "Moje trke is free with no subscription. If the app helps you, watch a short ad — there's no limit, watch as many as you like.",
    supBtn: "Watch an ad",
    supLoading: "Loading ad…",
    supCount: (n) => `Support points: ${n}. Thank you!`,
    toastThanks: "Thanks for your support!",
    chalH: "Challenge a friend", chalP: "Who runs more kilometres, or who's faster at the same race? Progress updates by itself for everyone.",
    chalSignP: "Sign in with Google and challenge up to 10 friends — progress updates by itself for everyone.",
    chalNew: "New challenge", chalHaveCode: "I have a code", chalReady: "Your challenge is ready", chalCreate: "Create challenge", chalSend: "Send",
    chalKind: "Challenge type", chalKindKm: "Kilometres", chalKindKmP: "Who runs more kilometres by the deadline", chalKindRace: "Same race", chalKindRaceP: "Who's fastest at a race you're entered in",
    chalUntil: "Until", chalEnd: { month: "End of month", d30: "30 days", year: "End of year" }, chalWhichRace: "Race",
    chalNoRaces: "First mark a race as “Entered” or “Interested”.", chalPickRace: "Choose a race.", chalErr: "The challenge wasn't created. Check your connection and try again.",
    chalCodeP: "Send this code to your friends — up to 10 people. They enter it in Profile › Achievements › I have a code.",
    chalKmMsg: (d) => `Who runs more race kilometres by ${d}`, chalRaceMsg: (n) => `Who's faster at ${n}`,
    chalMsg: (what, code) => `I challenge you on Moje trke! ${what}. Open Profile › Achievements › I have a code and enter: ${code}`,
    chalEnterCode: "Challenge code", chalAccept: "Accept challenge", chalBad: "Code not found. Check it was copied correctly.", chalFull: "This challenge is full (10 people).",
    chalKmLbl: (d) => `Kilometres · by ${d}`, chalAllLbl: (d) => `All runs · by ${d}`, chalAllMsg: (d) => `Who runs more kilometres — races and training — by ${d}`, chalSrc: "What counts", chalSrcRaces: "Races only", chalSrcRacesP: "Results logged for races", chalSrcAll: "All runs", chalSrcAllP: "Races and training from Strava, Garmin, Samsung Health… (Health Connect)", chalAllP: "Every run from Health Connect (Strava, Garmin, Samsung Health…) counts, plus races from the calendar.", chalHcHint: "Connect Health Connect in Profile so your training counts too — only races count right now.", chalRuns: (n) => `${n} ${n === 1 ? "run" : "runs"}`, chalRaceLbl: (n) => `Same race · ${n}`,
    chalDaysLeft: (n) => (n <= 0 ? "last day" : `${n} ${n === 1 ? "day" : "days"} left`), chalOpen: (c) => `waiting for friends · ${c}`, chalDone: "finished",
    chalWaiting: "waiting", chalAfterRace: "after the race", chalNoTime: "no time yet", chalWon: "You won the challenge!", chalLost: (n) => `${n} won this time.`, chalEnded: (n) => `Finished challenges (${n})`, chalMore: (n) => `+ ${n} more ${n === 1 ? "challenge" : "challenges"}`, chalCrew: (n, c) => `${n}/10 people · code ${c}`, chalCopy: "Copy code", chalDel: "Delete challenge", chalDelSure: "Delete for sure?", chalDelP: "Nobody has joined yet — you can delete the challenge.", toastChalCopied: "Challenge code copied.", toastChalDeleted: "Challenge deleted.", chalTie: "It's a tie!",
    chalWins: (n) => `Challenges won: ${n}`, chalHomeH: "Challenges", chalAll: "All challenges →", toastChalJoined: "Challenge accepted!",
    badge: { bronze: "Bronze supporter", silver: "Silver supporter", gold: "Gold supporter" },
    badgeShort: { bronze: "bronze", silver: "silver", gold: "gold" },
    badgeNext: (k, b) => `${k} more ${k === 1 ? "point" : "points"} to the ${b} badge.`,
    badgeTop: "You have the top badge — thanks for backing Moje trke!",
    cmpH: "Compare with a friend",
    cmpP: "Send your code to a friend and get theirs — compare your season and personal bests. The code only travels in the message you send.",
    cmpSend: "Send my code", cmpEnter: "Enter a friend's code", cmpPaste: "Paste the message or code you received",
    cmpGo: "Compare", cmpBad: "This isn't a valid Moje trke code.", cmpYou: "You", cmpFriend: "Friend", cmpRaces: "Races", cmpKm: "Kilometres", cmpGain: "Climbed", cmpTime: "On course", cmpPR: (k) => `PB ${k} km`,
    cmpMsg: (code) => `Compare your running season with mine in the Moje trke app 🏃\nOpen Stats › Compare with a friend and paste this message.\n\n${code}`,
    cmpSeason: (y) => `${y} season`, cmpPRs: "Personal bests", cmpLast: (n) => `Last compared: ${n}`, cmpShow: "Show",
    cmpScore: (a, b) => `${a} : ${b}`, cmpName: "Your name in the code (optional)", toastCodeCopied: "Code copied — paste it into a message to your friend.",

    errRewardAd: "No ad available right now. Please try again later.",
    acctTitle: "Account & sync",
    acctBody: "Sign in with Google and your marks, times and added races are also saved to your account — nothing is lost when you change phones, and they show up on every device you sign in on.",
    acctSignIn: "Sign in with Google",
    acctAs: (e) => `Account: ${e}`,
    acctSynced: (d) => `Synced at ${d}`, acctSyncing: "Syncing…",
    acctSyncErr: "Sync failed — check your connection.",
    acctSyncNow: "Sync now", acctSignOut: "Sign out", acctDelete: "Delete account",
    acctDelTitle: "Delete account",
    acctDelBody: "This deletes your account and all data stored in it. Data on this phone stays. This can't be undone.",
    toastSignedIn: "Signed in — your data is syncing.", toastSignedOut: "Signed out. Your data stays on this phone.",
    toastAcctDeleted: "Your account and its data were deleted.",
    errSignIn: "Sign-in failed. Please try again.", errAcctDelete: "Couldn't delete the account. Please try again.",
    backupTitle: "Backup",
    backupBody: "Save your marks, times and the races you added to a file, then restore them on a new phone.",
    exportBtn: "Export data", importBtn: "Import data",
    importTitle: "Import data",
    importInfo: (n, c, d) => `The file has marks for ${n} ${n === 1 ? "race" : "races"} and ${c} ${c === 1 ? "race" : "races"} you added${d ? ` (saved ${d})` : ""}.`,
    importHow: "“Merge” adds the file's data to what you have. “Replace all” erases your current data and keeps only the file's.",
    importMerge: "Merge", importReplace: "Replace all",
    toastExported: "Backup saved.", toastExportedDocs: "Backup saved on your phone: Documents › Moje trke.", toastImported: "Data imported.",
    errImport: "This file is not a Moje trke backup.", errExport: "Export failed. Please try again.",
    nothingToWipe: "Nothing saved yet — nothing to erase.",
    wipeCount: (n) => `This erases marks and times for ${n} ${n === 1 ? "race" : "races"}, along with races you added and corrections you made.`,
    giveUp: "Keep it",
    credit: "Every kilometre counts. Run smart, live well.",
    langLabel: "Language", langOther: "SR", langSwitch: "Prebaci na srpski",
    errStorageNA: "Storage is unavailable in this view.", errReadBack: "Saved data does not read back.",
  },
};

// Srpska množina: 1 trku, 2–4 trke, 5+ trka (11–14 uvek „trka”).
const srPl = (n, one, few, many) => (n % 10 === 1 && n % 100 !== 11 ? one : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? few : many);

const LangCtx = React.createContext("sr");
const useT = () => STR[useContext(LangCtx)];
const useLang = () => useContext(LangCtx);

/* ---------------------------- helpers ---------------------------- */


function parseDate(iso) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d);
}

function fmtDate(iso, lang = "sr") {
  const d = parseDate(iso);
  return { day: String(d.getDate()).padStart(2, "0"), mon: MONTHS[lang][d.getMonth()], year: d.getFullYear() };
}

function fmtDay(isoTime, lang = "sr") {
  const d = new Date(isoTime);
  if (isNaN(d)) return "";
  return `${d.getDate()}. ${MONTHS[lang][d.getMonth()].toLowerCase()} ${d.getFullYear()}.`;
}

function daysUntil(iso) {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((parseDate(iso) - today) / 86400000);
}

function hash(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

// Android aplikacija (Capacitor) postavlja window.__nativeLN — lokalna obaveštenja
// koja stižu i kad je aplikacija zatvorena. U pregledaču ga nema.
function nativeLN() {
  return (typeof window !== "undefined" && window.__nativeLN) || null;
}
const lnPerm = (r) => (r && r.display === "granted" ? "granted" : r && r.display === "denied" ? "denied" : "default");

function mulberry32(a) {
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Deterministic ridgeline derived from the hardest distance on offer.
function ridgeline(seed, steepness, w = 220, h = 46) {
  const rand = mulberry32(hash(seed));
  const n = 18;
  const amp = Math.max(0.08, Math.min(1, steepness));
  let y = 0.45;
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const drift = (rand() - 0.48) * amp * 0.85;
    y = Math.max(0.05, Math.min(0.95, y + drift));
    const arch = Math.sin((i / n) * Math.PI) * amp * 0.3;
    pts.push([(i / n) * w, (1 - (y * 0.6 + arch)) * h * 0.86 + h * 0.1]);
  }
  // Glatka linija: kvadratne krive kroz sredine susednih tačaka.
  let line = `M0,${pts[0][1].toFixed(1)}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const mx = (pts[i][0] + pts[i + 1][0]) / 2, my = (pts[i][1] + pts[i + 1][1]) / 2;
    line += ` Q${pts[i][0].toFixed(1)},${pts[i][1].toFixed(1)} ${mx.toFixed(1)},${my.toFixed(1)}`;
  }
  const last = pts[pts.length - 1];
  line += ` L${last[0].toFixed(1)},${last[1].toFixed(1)}`;
  return { line, area: `${line} L${w},${h} L0,${h} Z` };
}

function fmtSecs(s) {
  const hh = Math.floor(s / 3600);
  const mm = Math.floor((s % 3600) / 60);
  const ss = s % 60;
  return `${hh}:${String(mm).padStart(2, "0")}:${String(ss).padStart(2, "0")}`;
}

function pace(secs, km) {
  if (!secs || !km) return "—";
  const p = Math.round(secs / km);
  return `${Math.floor(p / 60)}:${String(p % 60).padStart(2, "0")} /km`;
}

/* --------------------------- storage ----------------------------- */

const hasStorage = () =>
  typeof window !== "undefined" && window.storage && typeof window.storage.set === "function";

// The storage wrapper can throw on a response it can't parse even when the write
// landed, so a write is only judged by reading the value back.
async function writeVerified(key, payload) {
  if (!hasStorage()) return { ok: false, reason: "errStorageNA" };
  let thrown = null;
  try {
    await window.storage.set(key, payload, false);
  } catch (e) {
    thrown = e;
  }
  try {
    const back = await window.storage.get(key, false);
    if (back && back.value === payload) return { ok: true, reason: "" };
  } catch (e) {
    if (!thrown) thrown = e;
  }
  const msg = thrown && thrown.message ? thrown.message : thrown ? String(thrown) : "errReadBack";
  return { ok: false, reason: String(msg).slice(0, 160) };
}

const EMPTY_STATE = { tracking: {}, custom: [], edits: {}, notified: {} };

async function loadState() {
  if (!hasStorage()) return EMPTY_STATE;
  try {
    const res = await window.storage.get(STORE_KEY, false);
    if (!res || !res.value) return EMPTY_STATE;
    const parsed = JSON.parse(res.value);
    return {
      tracking: parsed.tracking && typeof parsed.tracking === "object" ? parsed.tracking : {},
      custom: Array.isArray(parsed.custom) ? parsed.custom : [],
      edits: parsed.edits && typeof parsed.edits === "object" ? parsed.edits : {},
      notified: parsed.notified && typeof parsed.notified === "object" ? parsed.notified : {},
    };
  } catch {
    return EMPTY_STATE;
  }
}

/* --------------------- rezervna kopija (izvoz / uvoz) --------------------- */

const BACKUP_APP = "moje-trke";

function buildBackup(state) {
  const { tracking, custom, edits, notified } = state;
  return JSON.stringify({ app: BACKUP_APP, version: 1, exported: new Date().toISOString(), data: { tracking, custom, edits, notified } }, null, 2);
}

const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);

// Link za prijavu iz uvezenih podataka: samo http(s), inače se odbacuje (nema javascript: i sl.).
const safeReg = (u) => (typeof u === "string" && /^https?:\/\/\S+$/i.test(u) ? u : undefined);
// Ispravka trke iz fajla/naloga: samo polja očekivanog tipa.
function cleanEdit(v) {
  const e = {};
  if (typeof v.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v.date)) e.date = v.date;
  if (typeof v.city === "string" && v.city) e.city = v.city.slice(0, 80);
  if (Array.isArray(v.distances)) e.distances = v.distances.filter((x) => isObj(x) && typeof x.km === "number" && x.km > 0 && (x.gain === undefined || typeof x.gain === "number"));
  if (v.reg === "" || safeReg(v.reg)) e.reg = v.reg;
  return e;
}
// Vraća očišćene podatke iz fajla ili null ako fajl nije rezervna kopija.
function parseBackup(text) {
  let raw;
  try { raw = JSON.parse(text); } catch { return null; }
  if (!isObj(raw)) return null;
  const d = isObj(raw.data) ? raw.data : raw;
  const known = raw.app === BACKUP_APP || "tracking" in d || "custom" in d;
  if (!known) return null;
  const tracking = {};
  if (isObj(d.tracking)) for (const [k, v] of Object.entries(d.tracking)) if (isObj(v)) tracking[k] = v;
  const custom = Array.isArray(d.custom)
    ? d.custom
        .filter((r) => isObj(r) && typeof r.id === "string" && typeof r.name === "string" && /^\d{4}-\d{2}-\d{2}$/.test(String(r.date)))
        .map((r) => ({
          ...r,
          reg: safeReg(r.reg),
          city: typeof r.city === "string" && r.city ? r.city : "—",
          country: typeof r.country === "string" ? r.country : "RS",
          type: r.type === "trail" ? "trail" : "city",
          distances: Array.isArray(r.distances)
            ? r.distances.filter((x) => isObj(x) && typeof x.km === "number" && x.km > 0)
            : [],
        }))
    : [];
  const edits = {};
  if (isObj(d.edits)) for (const [k, v] of Object.entries(d.edits)) if (isObj(v)) edits[k] = cleanEdit(v);
  const notified = isObj(d.notified) ? d.notified : {};
  return { data: { tracking, custom, edits, notified }, exported: typeof raw.exported === "string" ? raw.exported : "" };
}

function mergeStates(a, b) {
  const ids = new Set(b.custom.map((r) => r.id));
  return {
    tracking: { ...a.tracking, ...b.tracking },
    custom: [...a.custom.filter((r) => !ids.has(r.id)), ...b.custom],
    edits: { ...a.edits, ...b.edits },
    notified: { ...a.notified, ...b.notified },
  };
}

/* ------------------ nalog i sinhronizacija (Firebase) ------------------ */
// Android shell postavlja window.__auth (Google prijava) i window.__cloud (Firestore),
// samo kad je aplikacija napravljena sa google-services.json. Bez njih se odeljak ne prikazuje.
const SYNC_KEY = "trke-sync";
const cloudAvailable = () => typeof window !== "undefined" && !!window.__auth && !!window.__cloud;
// „notified” (već poslata obaveštenja) važi samo za ovaj telefon i ne ide na nalog.
const syncJson = (s) => JSON.stringify({ tracking: s.tracking, custom: s.custom, edits: s.edits });
function hashStr(str) {
  let h = 5381;
  for (let i = 0; i < str.length; i++) h = ((h << 5) + h + str.charCodeAt(i)) | 0;
  return String(h >>> 0) + ":" + str.length;
}
function parseCloud(doc) {
  if (!doc || typeof doc.data !== "string") return null;
  const info = parseBackup(doc.data);
  if (!info) return null;
  const { tracking, custom, edits } = info.data;
  return { data: { tracking, custom, edits }, updated: typeof doc.updated === "string" ? doc.updated : "" };
}
const isCancel = (e) => /cancel|canceled|cancelled|12501|16:/i.test(String((e && (e.code || e.message)) || e));

// Android: window.__nativeSaveFile (shell) upiše fajl u Dokumenti › Moje trke na telefonu;
// ako to ne uspe, window.__nativeExport otvori „Deli”. U pregledaču se fajl preuzima.
// Vraća "saved" (fajl je na uređaju) ili "shared".
async function saveBackupFile(name, text) {
  if (typeof window !== "undefined" && window.__nativeSaveFile) {
    try {
      await window.__nativeSaveFile(name, text);
      return "saved";
    } catch (e) {
      if (!window.__nativeExport) throw e;
    }
  }
  if (typeof window !== "undefined" && window.__nativeExport) {
    await window.__nativeExport(name, text);
    return "shared";
  }
  const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  return "saved";
}

// A saved correction replaces the seeded guess and retires the "nepotvrđeno" flag.
const URL_RE = /^https?:\/\/[^\s.]+\.\S+$/i;

function applyEdit(race, edit) {
  if (!edit) return race;
  return {
    ...race,
    date: edit.date || race.date,
    city: edit.city || race.city,
    distances: Array.isArray(edit.distances) && edit.distances.length ? edit.distances : race.distances,
    reg: typeof edit.reg === "string" ? edit.reg || undefined : race.reg,
    unconfirmed: false,
    edited: true,
  };
}

/* ---------------------------- UI bits ---------------------------- */

function Ridge({ seed, steepness, tone, filled }) {
  const { line, area } = useMemo(() => ridgeline(seed, steepness), [seed, steepness]);
  const gid = `g-${hash(seed)}`;
  return (
    <svg className="ridge" viewBox="0 0 220 46" preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={tone} stopOpacity={filled ? 0.5 : 0.32} />
          <stop offset="100%" stopColor={tone} stopOpacity={filled ? 0.12 : 0.04} />
        </linearGradient>
      </defs>
      <path d={area} fill={`url(#${gid})`} />
      <path d={line} fill="none" stroke={tone} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

function BackToTop() {
  const t = useT();
  const [show, setShow] = useState(false);

  useEffect(() => {
    const onScroll = () => setShow(window.scrollY > 500);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const toTop = () => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    try {
      window.scrollTo({ top: 0, behavior: reduced ? "auto" : "smooth" });
    } catch {
      // Safari before 15.4 rejects the options object outright.
      window.scrollTo(0, 0);
    }
    if (window.scrollY > 0 && reduced) window.scrollTo(0, 0);
  };

  return (
    <button
      type="button"
      className={`to-top${show ? " to-top-on" : ""}`}
      onClick={toTop}
      tabIndex={show ? 0 : -1}
      aria-hidden={!show}
      aria-label={t.backToTop}
      title={t.backToTop}
      data-testid="to-top"
    >
      <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
        <path d="M12 19V6M12 5l-7 7M12 5l7 7" fill="none" stroke="currentColor" strokeWidth="2.2"
              strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </button>
  );
}

function Stat({ label, value, unit, sub }) {
  return (
    <div className="stat">
      <div className="stat-val">
        {value}
        {unit && <span className="stat-unit">{unit}</span>}
      </div>
      <div className="stat-lab">
        {label}
        {sub && <span className="stat-sub">{sub}</span>}
      </div>
    </div>
  );
}

/* --------------------------- polja forme -------------------------- */

const Req = () => <span className="req" aria-hidden="true">*</span>;

// Polje za datum: izgleda kao dugme sa ikonicom kalendara, a dodir otvara
// sistemski kalendar (pravi <input type="date"> leži providan preko polja).
function DateField({ id, value, onChange, bad, testid, inputRef }) {
  const t = useT();
  const lang = useLang();
  let shown = t.pickDate;
  if (value) {
    const d = fmtDate(value, lang);
    shown = lang === "sr" ? `${d.day}. ${d.mon} ${d.year}.` : `${d.day} ${d.mon} ${d.year}`;
  }
  return (
    <div className={`datef${bad ? " input-bad" : ""}${value ? "" : " datef-empty"}`}>
      <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" className="datef-ico">
        <rect x="3.5" y="5" width="17" height="15" rx="2.5" fill="none" stroke="currentColor" strokeWidth="1.8" />
        <path d="M3.5 10h17M8 3v4M16 3v4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
      <span className="datef-txt" aria-hidden="true">{shown}</span>
      <input
        ref={inputRef}
        id={id}
        type="date"
        className="datef-native"
        value={value}
        onChange={onChange}
        onClick={(e) => { try { e.currentTarget.showPicker && e.currentTarget.showPicker(); } catch {} }}
        aria-invalid={!!bad}
        aria-required="true"
        data-testid={testid}
      />
    </div>
  );
}

// Trajanje se kuca samo ciframa i puni se zdesna, kao štoperica: 41230 → 4:12:30.
const durDigits = (v) => String(v).replace(/\D/g, "").replace(/^0+/, "").slice(0, 6);
function fmtDur(d) {
  if (!d) return "";
  const p = d.padStart(5, "0");
  return `${Number(p.slice(0, -4))}:${p.slice(-4, -2)}:${p.slice(-2)}`;
}
function parseDur(d) {
  const p = (d || "").padStart(6, "0");
  return { h: Number(p.slice(0, -4)), m: Number(p.slice(-4, -2)), s: Number(p.slice(-2)) };
}
const secsToDigits = (secs) =>
  durDigits(`${Math.floor(secs / 3600)}${String(Math.floor((secs % 3600) / 60)).padStart(2, "0")}${String(secs % 60).padStart(2, "0")}`);

// Forma preko celog ekrana na telefonu: naslov sa X gore, dugmad dole uvek
// iznad tastature, polje u fokusu se samo skroluje u vidljiv deo, a „Dalje"
// na tastaturi prelazi na sledeće polje.
function useFormViewport() {
  useEffect(() => {
    const root = document.documentElement;
    const vv = window.visualViewport;
    const fit = () => {
      const h = vv ? vv.height : window.innerHeight;
      const kbd = window.innerHeight - h > 120;
      const app = document.querySelector(".app") || root;
      const ad = parseFloat(getComputedStyle(app).getPropertyValue("--ad-h")) || 0;
      root.style.setProperty("--form-h", `${Math.round(kbd ? h : h - ad)}px`);
      root.style.setProperty("--form-top", `${vv ? Math.round(vv.offsetTop) : 0}px`);
    };
    fit();
    vv && vv.addEventListener("resize", fit);
    vv && vv.addEventListener("scroll", fit);
    window.addEventListener("resize", fit);
    return () => {
      vv && vv.removeEventListener("resize", fit);
      vv && vv.removeEventListener("scroll", fit);
      window.removeEventListener("resize", fit);
      root.style.removeProperty("--form-h");
      root.style.removeProperty("--form-top");
    };
  }, []);
}

// Esc (i dugme Nazad na Androidu, koje šalje Esc) zatvara prozor.
function useEscClose(onClose) {
  useEffect(() => {
    const esc = (e) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onClose]);
}

function FormSheet({ titleId, title, sub, onClose, onSubmit, footer, children, testid }) {
  const t = useT();
  useFormViewport();
  const body = useRef(null);

  const onFocus = (e) => {
    const el = e.target;
    if (!/^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName)) return;
    setTimeout(() => { try { el.scrollIntoView({ block: "center", behavior: "smooth" }); } catch {} }, 280);
  };
  const onKey = (e) => {
    const el = e.target;
    if (e.key !== "Enter" || el.tagName !== "INPUT") return;
    e.preventDefault();
    const all = [...body.current.querySelectorAll("input:not([type=hidden]):not([disabled]), select:not([disabled])")];
    const next = all[all.indexOf(el) + 1];
    if (next) next.focus();
    else onSubmit && onSubmit();
  };

  return (
    <div className="overlay overlay-form" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal modal-form" role="dialog" aria-modal="true" aria-labelledby={titleId} data-testid={testid}>
        <header className="mf-head">
          <div className="mf-titles">
            <h2 id={titleId} className="modal-h">{title}</h2>
            {sub && <p className="modal-sub">{sub}</p>}
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label={t.close} data-testid="form-close">
            <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
            </svg>
          </button>
        </header>
        <div className="mf-body" ref={body} onFocus={onFocus} onKeyDown={onKey}>
          {children}
        </div>
        <footer className="mf-foot">{footer}</footer>
      </div>
    </div>
  );
}

// Deonice: zaglavlje kolona, objašnjenje na „?", jedan red na početku.
function LegRows({ rows, setRow, addRow, dropRow, badRow, prefix }) {
  const t = useT();
  const [help, setHelp] = useState(false);
  return (
    <div className="rows">
      <div className="legs-top">
        <span className="lab">{t.legs} <Req /></span>
        <button type="button" className="help-btn" onClick={() => setHelp((v) => !v)} aria-expanded={help} aria-controls={`${prefix}-help`} aria-label={t.helpAria}>?</button>
      </div>
      {help && <p id={`${prefix}-help`} className="help-p">{t.legsHelp}</p>}
      <div className="row3 row-head" aria-hidden="true">
        <span className="lab">{t.legKm}</span>
        <span className="lab">{t.legGain}</span>
        <span />
      </div>
      {rows.map((r, i) => (
        <div className="row3" key={i}>
          <input className={`input${badRow ? badRow(i) : ""}`} inputMode="decimal" enterKeyHint="next" value={r.km} onChange={(e) => setRow(i, "km", e.target.value)} placeholder="21,1" aria-label={t.distAria(i + 1)} data-testid={`${prefix}-km-${i}`} />
          <input className="input" inputMode="numeric" enterKeyHint="next" value={r.gain} onChange={(e) => setRow(i, "gain", e.target.value)} placeholder="0" aria-label={t.gainAria(i + 1)} data-testid={`${prefix}-gain-${i}`} />
          <button type="button" className="btn row-x" onClick={() => dropRow(i)} disabled={rows.length === 1} aria-label={t.removeLegAria(i + 1)}>×</button>
        </div>
      ))}
      <button type="button" className="btn btn-outline add-row" onClick={addRow} data-testid={`${prefix}-add-row`}>{t.addLeg}</button>
    </div>
  );
}

// „21,1" i „21.1" su isto.
const numIn = (v) => parseFloat(String(v).replace(",", "."));

function Chip({ active, onClick, children, testid }) {
  return (
    <button type="button" className={`chip${active ? " chip-on" : ""}`} aria-pressed={active} onClick={onClick} data-testid={testid}>
      {children}
    </button>
  );
}

/* --------------------------- race card --------------------------- */

const STATUS_KEY = { interested: "chipInterested", registered: "chipRegistered", done: "chipDone" };

// Ridge + tone zajednički za karticu i detalje.
function raceLook(race) {
  const hasDist = race.distances.length > 0;
  const hardest = hasDist ? race.distances.reduce((a, b) => (b.km > a.km ? b : a), race.distances[0]) : null;
  return {
    hasDist,
    steepness: hardest ? Math.min(1, hardest.gain / (hardest.km * 55)) : 0.35,
    tone: race.type === "trail" ? "var(--ochre)" : "var(--teal)",
  };
}

function RaceMeta({ race }) {
  const t = useT();
  const lang = useLang();
  const nearAt = useContext(NearCtx);
  const cc = countryOf(race);
  const away = daysUntil(race.date);
  return (
    <p className="card-meta">
      <span className={`tag tag-${race.type}`}>{race.type === "trail" ? t.tagTrail : t.tagCity}</span>
      <span className="flag" role="img" aria-label={countryName(cc, lang)} title={countryName(cc, lang)}>{flagOf(cc)}</span>
      <span className="city">{race.city}</span>
      <span className="nowrap when">
        <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
          <circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" strokeWidth="2" />
          <path d="M12 7.5V12l3 2" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
        {away >= 0 ? <span className="away">{t.inDays(away)}</span> : <span className="away past">{t.pastRace}</span>}
      </span>
      {nearAt && hasGeo(race) && <span className="nowrap near-km" data-testid="near-km">{t.nearKm(Math.max(1, Math.round(distKm(race.geo, [nearAt.lat, nearAt.lon]))))}</span>}
      {race.edited && <span className="tag tag-edt">{t.tagEdited}</span>}
      {race.unconfirmed && (
        <span className="tag tag-unc" title={t.uncTitle}>
          {t.tagUnc}
        </span>
      )}
    </p>
  );
}

// Kartica u listi: samo najvažnije; dodir otvara detalje trke.
function RaceCard({ race, entry, onOpen }) {
  const lang = useLang();
  const t = useT();
  const { hasDist, steepness, tone } = raceLook(race);
  const d = fmtDate(race.date, lang);
  const status = entry?.status || null;
  const done = status === "done";

  return (
    <article className={`card card-tap${done ? " card-done" : ""}`} data-testid={`race-${race.id}`}>
      <button type="button" className="card-hit" onClick={() => onOpen(race.id)} aria-label={t.openDetails(race.name)} data-testid={`open-${race.id}`} />
      <div className="card-ridge" style={{ color: tone }}>
        <Ridge seed={race.id} steepness={steepness} tone={tone} filled={done} />
      </div>

      <div className="card-date" aria-hidden="true">
        <span className="cd-day">{d.day}</span>
        <span className="cd-mon">{d.mon}</span>
        <span className="cd-yr">{d.year}</span>
      </div>

      <div className="card-body">
        <h3 className="card-name">{race.name}</h3>
        <RaceMeta race={race} />

        <ul className="dists">
          {hasDist ? (
            race.distances.map((x, i) => (
              <li key={i} className="dist">
                <b>{x.km}</b> km {x.gain > 0 && <span className="gain">↑{x.gain} m</span>}
              </li>
            ))
          ) : (
            <li className="dist dist-tbd">{t.distTbd}</li>
          )}
        </ul>

        {(status || entry?.result) && (
          <div className="card-foot">
            {status && <span className={`pill pill-${status}`} data-testid={`pill-${race.id}`}>✓ {t[STATUS_KEY[status]]}{status !== "done" && chosenKm(race, entry) ? ` · ${fmtKmL(chosenKm(race, entry), lang)} km` : ""}</span>}
            {done && entry?.result && (
              <span className="pill-res" data-testid={`result-${race.id}`}>
                <b>{fmtSecs(entry.result.secs)}</b> · {entry.result.km} km
              </span>
            )}
          </div>
        )}
      </div>
      <svg className="card-chev" viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
        <path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </article>
  );
}

// Detalji trke: preko celog ekrana; ovde su sve akcije.
function RaceDetail({ race, races, entry, tracking, onSet, onLeg, onClear, onEdit, onLog, onClose, onShare, friends, onTogether }) {
  const t = useT();
  const lang = useLang();
  const ref = useRef(null);
  const { hasDist, steepness, tone } = raceLook(race);
  const status = entry?.status || null;
  const done = status === "done";
  const res = entry?.result;
  const away = daysUntil(race.date);
  const cc = countryOf(race);
  const canPick = (status === "interested" || status === "registered") && race.distances.length > 1;
  const picked = chosenKm(race, entry);

  useEffect(() => {
    ref.current?.focus();
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = prev; };
  }, []);
  useEffect(() => {
    // Esc / Android „nazad" zatvara samo prozor koji je na vrhu.
    const esc = (e) => {
      if (e.key !== "Escape") return;
      const all = document.querySelectorAll('[aria-modal="true"]');
      if (all[all.length - 1] === ref.current) onClose();
    };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onClose]);

  let longDate = "";
  try {
    longDate = parseDate(race.date).toLocaleDateString(lang === "sr" ? "sr-Latn-RS" : "en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  } catch {
    const d = fmtDate(race.date, lang);
    longDate = `${d.day} ${d.mon} ${d.year}`;
  }

  // Lični rekord: najbolje vreme među svim upisanim rezultatima na istoj dužini.
  let pr = false;
  if (res) {
    const same = Object.values(tracking).filter((e) => e.result && Math.abs(e.result.km - res.km) < 0.01);
    pr = same.length > 1 && same.every((e) => e.result.secs >= res.secs);
  }
  const mapUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${race.city === "—" ? "" : race.city}, ${countryName(cc, "en")}`)}`;
  // Google kalendar: celodnevni događaj na dan trke (otvara aplikaciju Kalendar ili veb).
  const calUrl = (() => {
    if (daysUntil(race.date) < 0) return "";
    const d0 = race.date.replace(/-/g, "");
    const n = parseDate(race.date); n.setDate(n.getDate() + 1);
    const d1 = `${n.getFullYear()}${String(n.getMonth() + 1).padStart(2, "0")}${String(n.getDate()).padStart(2, "0")}`;
    const km = chosenKm(race, entry);
    const details = [km ? `${fmtKmL(km, lang)} km` : "", race.reg || "", t.calNote].filter(Boolean).join("\n");
    const where = `${race.city === "—" ? "" : race.city + ", "}${countryName(cc, lang)}`;
    return `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(race.name)}&dates=${d0}/${d1}&details=${encodeURIComponent(details)}&location=${encodeURIComponent(where)}`;
  })();

  return (
    <div className="overlay overlay-form overlay-detail">
      <div className="modal modal-form modal-detail" role="dialog" aria-modal="true" aria-labelledby="det-h" tabIndex={-1} ref={ref} data-testid="race-detail">
        <header className="mf-head det-head">
          <button type="button" className="icon-btn" onClick={onClose} aria-label={t.back} data-testid="detail-back">
            <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
              <path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
          <h2 id="det-h" className="det-title">{race.name}</h2>
        </header>

        <div className="mf-body det-body">
          <section className="det-hero">
            <div className="det-ridge" style={{ color: tone }}>
              <Ridge seed={race.id} steepness={steepness} tone={tone} filled />
            </div>
            <p className="det-date">{longDate}</p>
            <RaceMeta race={race} />
            {race.unconfirmed && <p className="hint det-note">{t.uncTitle}</p>}
            {(() => { const ri = regInfo(race); if (!ri) return null; return (
              <div className="det-reg" data-testid="det-reg">
                {ri.end && <p className={ri.endIn <= 7 ? "warn" : ""}>{t.regDo(dmLabel(ri.end, lang), ri.endIn)}</p>}
                {ri.fee && <p className={ri.feeIn <= 7 ? "warn" : ""}>{t.feeUpL(dmLabel(ri.fee, lang))}</p>}
              </div>); })()}
          </section>

          <WeatherCard race={race} />
          <section className="det-sec">
            <h3 className="det-h">{t.yourStatus}</h3>
            <div className="seg" role="group" aria-label={t.status}>
              {["interested", "registered", "done"].map((st) => (
                <button key={st} type="button" className="seg-btn" aria-pressed={status === st}
                  onClick={() => onSet(race.id, st)}
                  data-testid={`${st === "interested" ? "int" : st === "registered" ? "reg" : "done"}-${race.id}`}>
                  {t[STATUS_KEY[st]]}
                </button>
              ))}
            </div>
            <p className="hint det-hint">{t.statusHint}</p>
            {friends && friends.length > 0 && away >= 0 && (
              <div className="det-fr" data-testid="det-friends">
                <div className="fr-avs" aria-hidden="true">{friends.slice(0, 4).map((n, i) => <span key={i} className={`fr-av fr-c${i % 4}`}>{(n || "?").slice(0, 1).toUpperCase()}</span>)}</div>
                <p>{t.frGoing(friends.map((n) => n || t.cmpFriend).join(", "))}{status === "registered" ? ` · ${t.frYou}` : ""}</p>
                {onTogether && <button type="button" className="btn btn-outline btn-sm" onClick={() => onTogether(race)} data-testid="fr-together">{t.frTogether}</button>}
              </div>
            )}
          </section>

          <section className="det-sec">
            <h3 className="det-h">{t.legsH}</h3>
            {hasDist ? (
              <>
                <ul className={`det-legs${canPick ? " det-legs-pick" : ""}`}>
                  {race.distances.map((x, i) => {
                    const on = picked !== null && Math.abs(picked - x.km) < 0.01;
                    const inner = (
                      <>
                        <b>{x.km} km</b>
                        <span>{on ? `✓ ${t.legYours}` : x.gain > 0 ? `↑ ${x.gain} m` : "—"}</span>
                      </>
                    );
                    return (
                      <li key={i}>
                        {canPick ? (
                          <button type="button" className="leg-btn" aria-pressed={on}
                            onClick={() => onLeg(race.id, on ? null : x.km)} data-testid={`leg-${race.id}-${i}`}>{inner}</button>
                        ) : inner}
                      </li>
                    );
                  })}
                </ul>
                {canPick && <p className="hint det-hint">{t.legPickHint}</p>}
              </>
            ) : (
              <p className="hint">{t.distTbd}</p>
            )}
          </section>

          {status === "registered" && away >= 0 && away <= 3 && <PackList race={race} />}
          {status === "registered" && away >= 0 && <GoalTime race={race} entry={entry} races={races || []} tracking={tracking} />}
          {status === "registered" && away >= 4 && away <= 182 && <TrainPlan race={race} entry={entry} />}

          {(done || res) && (
            <section className="det-sec">
              <h3 className="det-h">{t.resultH}</h3>
              {res ? (
                <div className="det-res" data-testid={`detail-result-${race.id}`}>
                  <div className="det-res-top">
                    <span className="res-time">{fmtSecs(res.secs)}</span>
                    {pr && <span className="pr" data-testid="pr">🏅 {t.pr(res.km)}</span>}
                  </div>
                  <dl className="det-res-grid">
                    <div><dt>{t.leg}</dt><dd>{res.km} km</dd></div>
                    <div><dt>{t.paceL}</dt><dd>{pace(res.secs, res.km)}</dd></div>
                    {res.place > 0 && <div><dt>{t.placing}</dt><dd>{t.placeShort(res.place)}</dd></div>}
                  </dl>
                  {res.note && <p className="det-res-note">{res.note}</p>}
                </div>
              ) : (
                <p className="hint">{t.resultEmpty}</p>
              )}
              {hasDist && (
                <button type="button" className={`btn ${res ? "btn-outline" : "btn-primary"} det-wide`} onClick={() => onLog(race.id)} data-testid={`log-open-${race.id}`}>
                  {res ? t.editResult : t.logResult}
                </button>
              )}
            </section>
          )}

          <section className="det-sec det-actions">
            {safeReg(race.reg) && away >= 0 && (
              <a className="btn btn-primary reg-link det-wide" href={safeReg(race.reg)} target="_blank" rel="noopener noreferrer" data-testid={`prijava-${race.id}`}>
                {t.signUp}
              </a>
            )}
            <button type="button" className="btn btn-outline det-wide" onClick={() => onShare(raceShareCard(race, entry, t, lang))} data-testid={`share-race-${race.id}`}>
              <ShareIco /> {t.shareRaceBtn}
            </button>
            <a className="btn btn-outline det-wide" href={mapUrl} target="_blank" rel="noopener noreferrer">{t.onMap}</a>
            {calUrl && <a className="btn btn-outline det-wide" href={calUrl} target="_blank" rel="noopener noreferrer" data-testid={`add-cal-${race.id}`}>{t.addCal}</a>}
            <button type="button" className="btn btn-outline det-wide" onClick={() => onEdit(race)} data-testid={`edit-${race.id}`}>
              {t.fix}
            </button>
            {(status || res) && (
              <button type="button" className="btn btn-ghost danger det-wide" onClick={() => onClear(race.id)} data-testid={`clear-${race.id}`}>
                {t.remove}
              </button>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}

// Upis rezultata na posebnom ekranu: deonica i vreme obavezni, plasman i beleška po želji.
function ResultForm({ race, entry, onSave, onClose }) {
  const t = useT();
  const saved = entry?.result;
  const multi = race.distances.length > 1;
  const pickKm = saved ? saved.km : chosenKm(race, entry);
  const savedIdx = pickKm ? race.distances.findIndex((d) => Math.abs(d.km - pickKm) < 0.01) : -1;
  const [distIdx, setDistIdx] = useState(savedIdx >= 0 ? String(savedIdx) : multi ? "" : "0");
  const [dur, setDur] = useState(saved ? secsToDigits(saved.secs) : "");
  const [place, setPlace] = useState(saved?.place ? String(saved.place) : "");
  const [note, setNote] = useState(saved?.note || "");
  const [err, setErr] = useState({ field: "", msg: "" });
  const first = useRef(null);

  useEffect(() => { first.current?.focus(); }, []);
  useEffect(() => {
    const esc = (e) => {
      if (e.key !== "Escape") return;
      const all = document.querySelectorAll('[aria-modal="true"]');
      const me = all[all.length - 1];
      if (me && me.getAttribute("data-testid") === "result-form") onClose();
    };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onClose]);

  const leg = distIdx === "" ? null : race.distances[Number(distIdx)];
  const { h, m, s: sec } = parseDur(dur);
  const secs = h * 3600 + m * 60 + sec;
  const livePace = leg && dur && m <= 59 && sec <= 59 && secs > 0 ? pace(secs, leg.km) : "—";
  const Msg = ({ k }) => (err.field === k ? <p className="err" role="alert" data-testid={`err-${k}`}>{err.msg}</p> : null);
  const clear = (k) => err.field === k && setErr({ field: "", msg: "" });

  const submit = () => {
    if (!leg) return setErr({ field: "leg", msg: t.errLeg });
    if (m > 59 || sec > 59) return setErr({ field: "time", msg: t.errMinSec });
    if (secs <= 0) return setErr({ field: "time", msg: t.errNoTime });
    if (secs >= 60 * 3600) return setErr({ field: "time", msg: t.errTooLong });
    const pl = place.trim();
    if (pl && !/^\d{1,6}$/.test(pl)) return setErr({ field: "place", msg: t.errPlace });
    if (pl && Number(pl) < 1) return setErr({ field: "place", msg: t.errPlace });
    const result = { km: leg.km, gain: leg.gain, secs };
    if (pl) result.place = Number(pl);
    if (note.trim()) result.note = note.trim().slice(0, 500);
    onSave(race.id, result);
  };

  const footer = (
    <>
      <button type="button" className="btn btn-outline" onClick={onClose}>{t.cancel}</button>
      <button type="button" className="btn btn-primary" onClick={submit} data-testid={`save-${race.id}`}>{t.saveResult}</button>
    </>
  );

  return (
    <FormSheet titleId="res-h" title={saved ? t.editResult : t.logResult} sub={race.name} onClose={onClose} onSubmit={submit} footer={footer} testid="result-form">
      <HcImport race={race} onPick={(r) => { setDur(secsToDigits(r.secs)); clear("time"); if (r.km > 0 && race.distances.length) { const d = hcLeg(race, r.km); const i = race.distances.indexOf(d); if (i >= 0) { setDistIdx(String(i)); clear("leg"); } } }} />
      <p className="req-note">{t.reqNote}</p>
      <div className="grid2">
        <div className="fld fld-wide">
          <label className="lab" htmlFor="r-leg">{t.leg} <Req /></label>
          {multi ? (
            <select ref={first} id="r-leg" className={`input${err.field === "leg" ? " input-bad" : ""}${distIdx === "" ? " select-empty" : ""}`} value={distIdx} onChange={(e) => { setDistIdx(e.target.value); clear("leg"); }} data-testid={`leg-${race.id}`}>
              <option value="" disabled>{t.pickLeg}</option>
              {race.distances.map((x, i) => (
                <option key={i} value={i}>{x.km} km{x.gain > 0 ? ` · ↑${x.gain} m` : ""}</option>
              ))}
            </select>
          ) : (
            <span className="log-leg">{race.distances[0].km} km{race.distances[0].gain > 0 ? ` · ↑${race.distances[0].gain} m` : ""}</span>
          )}
          <Msg k="leg" />
        </div>
        <div className="fld">
          <label className="lab" htmlFor="r-time">{t.time} <Req /></label>
          <input
            ref={multi ? null : first}
            id="r-time"
            className={`input time-in${err.field === "time" ? " input-bad" : ""}`}
            inputMode="numeric"
            enterKeyHint="next"
            autoComplete="off"
            placeholder={t.timePh}
            value={fmtDur(dur)}
            onChange={(e) => { setDur(durDigits(e.target.value)); clear("time"); }}
            aria-describedby="r-time-hint"
            data-testid={`time-${race.id}`}
          />
          <span id="r-time-hint" className="hint">{t.timeHint}</span>
          <Msg k="time" />
        </div>
        <div className="fld">
          <span className="lab">{t.paceL}</span>
          <span className="log-leg pace-out" data-testid="live-pace">{livePace}</span>
          <span className="hint">{t.paceAuto}</span>
        </div>
        <div className="fld">
          <label className="lab" htmlFor="r-place">{t.placing}</label>
          <input id="r-place" className={`input${err.field === "place" ? " input-bad" : ""}`} inputMode="numeric" enterKeyHint="next" value={place} onChange={(e) => { setPlace(e.target.value.replace(/\D/g, "").slice(0, 6)); clear("place"); }} placeholder={t.placingPh} data-testid="r-place" />
          <Msg k="place" />
        </div>
        <div className="fld fld-wide">
          <label className="lab" htmlFor="r-note">{t.note}</label>
          <textarea id="r-note" className="input r-note" rows={3} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder={t.notePh} data-testid="r-note" />
        </div>
      </div>
    </FormSheet>
  );
}

/* ------------------------- add race dialog ----------------------- */

function EditRace({ race, hasEdit, onSave, onReset, onDelete, onClose }) {
  const t = useT();
  const [date, setDate] = useState(race.date);
  const [city, setCity] = useState(race.city === "—" ? "" : race.city);
  const [rows, setRows] = useState(race.distances.length ? race.distances.map((d) => ({ km: String(d.km), gain: String(d.gain) })) : [{ km: "", gain: "" }]);
  const [reg, setReg] = useState(race.reg || "");
  const [err, setErr] = useState({ field: "", msg: "" });
  const [confirm, setConfirm] = useState(false);
  const mine = String(race.id).startsWith("mine-");

  useEffect(() => {
    const esc = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", esc);
      document.body.style.overflow = prev;
    };
  }, [onClose]);

  const setRow = (i, key, v) => { setRows(rows.map((r, j) => (i === j ? { ...r, [key]: v } : r))); if (err.field === "dist") setErr({ field: "", msg: "" }); };
  const addRow = () => setRows([...rows, { km: "", gain: "" }]);
  const dropRow = (i) => setRows(rows.filter((_, j) => j !== i));
  const Msg = ({ k }) => (err.field === k ? <p className="err" role="alert" data-testid="edit-err">{err.msg}</p> : null);

  const submit = () => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return setErr({ field: "date", msg: t.errDate });
    const parsed = [];
    for (const r of rows) {
      if (r.km.trim() === "" && r.gain.trim() === "") continue;
      const km = numIn(r.km);
      if (!(km > 0 && km <= 500)) return setErr({ field: "dist", msg: t.errKmAll });
      const gain = r.gain.trim() === "" ? 0 : parseInt(r.gain, 10);
      if (!(gain >= 0 && gain <= 20000)) return setErr({ field: "dist", msg: t.errGainAll });
      parsed.push({ km, gain });
    }
    if (!parsed.length) return setErr({ field: "dist", msg: t.errOneLeg });
    const link = reg.trim();
    if (link && !URL_RE.test(link)) return setErr({ field: "reg", msg: t.errUrl });
    parsed.sort((a, b) => b.km - a.km);
    onSave(race.id, { date, city: city.trim(), distances: parsed, reg: link });
  };

  const footer = (
    <>
      {hasEdit && (
        <button type="button" className="btn btn-ghost mr-auto" onClick={() => onReset(race.id)} data-testid="edit-reset">
          {t.restore}
        </button>
      )}
      <button type="button" className="btn btn-outline" onClick={onClose}>{t.cancel}</button>
      <button type="button" className="btn btn-primary" onClick={submit} data-testid="edit-submit">{t.saveEdit}</button>
    </>
  );

  return (
    <FormSheet titleId="edit-h" title={t.editTitle} sub={race.name} onClose={onClose} onSubmit={submit} footer={footer} testid="edit-dialog">
      <p className="req-note">{t.reqNote}</p>
      <div className="grid2">
        <div className="fld">
          <label className="lab" htmlFor="e-date">{t.date} <Req /></label>
          <DateField id="e-date" value={date} onChange={(e) => { setDate(e.target.value); setErr({ field: "", msg: "" }); }} bad={err.field === "date"} testid="edit-date" />
          <Msg k="date" />
        </div>
        <div className="fld">
          <label className="lab" htmlFor="e-city">{t.place}</label>
          <input id="e-city" className="input" enterKeyHint="next" value={city} onChange={(e) => setCity(e.target.value)} placeholder={t.phCity} />
        </div>
        <div className="fld fld-wide">
          <label className="lab" htmlFor="e-reg">{t.regLink}</label>
          <input id="e-reg" className={`input${err.field === "reg" ? " input-bad" : ""}`} type="url" inputMode="url" enterKeyHint="next" autoComplete="off" value={reg} onChange={(e) => setReg(e.target.value)} placeholder="https://…" data-testid="edit-reg" />
          <Msg k="reg" />
        </div>
      </div>

      <LegRows rows={rows} setRow={setRow} addRow={addRow} dropRow={dropRow} prefix="edit" />
      <Msg k="dist" />

      {mine && (
        <div className="del-zone">
          {confirm ? (
            <>
              <span className="del-ask">{t.deleteAsk(race.name)}</span>
              <button type="button" className="btn btn-danger" onClick={() => onDelete(race.id)} data-testid="del-yes">{t.wipeYes}</button>
              <button type="button" className="btn btn-outline" onClick={() => setConfirm(false)}>{t.wipeNo}</button>
            </>
          ) : (
            <button type="button" className="btn btn-ghost danger" onClick={() => setConfirm(true)} data-testid="del-race">
              {t.deleteRace}
            </button>
          )}
        </div>
      )}
    </FormSheet>
  );
}

function Bell({ items, permission, onAsk, nf, setNf, cc }) {
  const t = useT();
  const lang = useLang();
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    if (!open) return;
    const away = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    const esc = (e) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", away);
    window.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", away);
      window.removeEventListener("keydown", esc);
    };
  }, [open]);

  return (
    <div className={`bell-wrap${open ? " open" : ""}`} ref={ref}>
      {open && <div className="bell-backdrop" aria-hidden="true" onClick={() => setOpen(false)} />}
      <button
        type="button"
        className="bell"
        onClick={() => setOpen((v) => !v)}
        aria-label={items.length ? `${t.reminders} (${items.length})` : t.reminders}
        aria-expanded={open}
        data-testid="bell"
      >
        <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
          <path d="M18 8a6 6 0 1 0-12 0c0 6-2 7-2 7h16s-2-1-2-7M13.7 20a2 2 0 0 1-3.4 0"
                fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"/>
        </svg>
        {items.length > 0 && <span className="bell-dot" data-testid="bell-count">{items.length}</span>}
      </button>

      {open && (
        <div className="bell-panel" role="dialog" aria-label={t.reminders} data-testid="bell-panel">
          <h3 className="bell-h">{t.next7}</h3>
          {items.length === 0 ? (
            <p className="bell-empty">
              {t.bellEmpty}
            </p>
          ) : (
            <ul className="bell-list">
              {items.map(({ race, days, status }) => (
                <li key={race.id} className="bell-item">
                  <span className={`bell-days${days <= 1 ? " soon" : ""}`}>
                    {days === 0 ? t.today : days === 1 ? t.tomorrow : t.inNDays(days)}
                  </span>
                  <span className="bell-name">{race.name}</span>
                  <span className="bell-city">
                    {race.city} · {status === "registered" ? t.stEntered : t.stInterested}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {permission === "default" && (
            <button type="button" className="btn btn-primary bell-ask" onClick={onAsk} data-testid="bell-ask">
              {t.bellAsk}
            </button>
          )}
          <p className="bell-note">
            {permission === "granted"
              ? nativeLN() ? t.bellNative : t.bellGranted
              : t.bellDefault}
          </p>
          {nf && nativeLN() && permission === "granted" && /^[A-Z]{2}$/.test(String(cc)) && (
            <div className="nf-box" data-testid="nf-box">
              <h3 className="bell-h">{t.nfH}</h3>
              <p className="bell-note">{t.nfP(countryName(cc, lang))}</p>
              <div className="nf-row">
                <label className="lab" htmlFor="nf-type">{t.nfType}</label>
                <select id="nf-type" className="input" value={nf.type} onChange={(e) => setNf({ ...nf, type: e.target.value })} data-testid="nf-type">
                  <option value="all">{t.nfAny}</option><option value="trail">{t.tagTrail}</option><option value="city">{t.tagCity}</option>
                </select>
              </div>
              <div className="nf-row">
                <label className="lab" htmlFor="nf-dist">{t.nfDist}</label>
                <select id="nf-dist" className="input" value={nf.dist} onChange={(e) => setNf({ ...nf, dist: e.target.value })} data-testid="nf-dist">
                  {DIST_KEYS.map((k) => <option key={k} value={k}>{distLbl(t, k)}</option>)}
                </select>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function ConfirmWipe({ count, onConfirm, onClose }) {
  const t = useT();
  const first = useRef(null);

  useEffect(() => { first.current?.focus(); }, []);
  useEffect(() => {
    const esc = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", esc);
      document.body.style.overflow = prev;
    };
  }, [onClose]);

  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal modal-sm" role="alertdialog" aria-modal="true" aria-labelledby="wipe-h" data-testid="wipe-dialog">
        <h2 id="wipe-h" className="modal-h">{t.wipeTitle}</h2>
        <p className="wipe-p">
          {count > 0
            ? t.wipeCount(count)
            : t.nothingToWipe}
        </p>
        <p className="wipe-p wipe-warn">{t.wipeWarn}</p>
        <div className="modal-actions">
          <button ref={first} type="button" className="btn" onClick={onClose} data-testid="wipe-no">{t.giveUp}</button>
          <button type="button" className="btn btn-danger" onClick={onConfirm} data-testid="wipe-yes">{t.wipeAll}</button>
        </div>
      </div>
    </div>
  );
}

const SUPPORT_KEY = "trke-podrska";

/* ------------------- Google Play naplata: bez reklama i podrška ------------------- */

const IAP_NOADS = "bez_reklama";
// proizvod → koliko „reklama" vredi za značku (bronzana 1, srebrna 5, zlatna 10)
const IAP_TIPS = [["podrska_100", 1, "100 din"], ["podrska_300", 5, "300 din"], ["podrska_500", 10, "500 din"], ["podrska_1000", 20, "1000 din"]];
const NOADS_KEY = "trke-bez-reklama";
const isCancel2 = (e) => /cancel|canceled|cancelled|user.?cancel|abort/i.test(String((e && (e.message || e.code)) || e));

function useBilling() {
  const [noAds, setNoAds] = useState(() => { try { return localStorage.getItem(NOADS_KEY) === "1"; } catch { return false; } });
  const [prices, setPrices] = useState({});
  const apply = useCallback((on) => {
    setNoAds(on);
    try { if (on) window.__adsOff && window.__adsOff(); else window.__adsOn && window.__adsOn(); } catch {}
  }, []);
  useEffect(() => {
    const B = typeof window !== "undefined" && window.__billing;
    if (!B) return;
    let alive = true;
    B.products([IAP_NOADS, ...IAP_TIPS.map((x) => x[0])])
      .then((list) => { if (!alive) return; const m = {}; for (const p of list) if (p && p.identifier) m[p.identifier] = p.priceString; setPrices(m); })
      .catch(() => {});
    B.owned().then((ids) => { if (alive) apply(ids.includes(IAP_NOADS)); }).catch(() => {});
    return () => { alive = false; };
  }, [apply]);
  return { noAds, prices, apply };
}

function NoAdsZone({ billing, onToast }) {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const price = billing.prices[IAP_NOADS] || "699 din";
  const buy = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await window.__billing.buy(IAP_NOADS, false);
      billing.apply(true);
      onToast("toastNoAds");
    } catch (e) {
      if (/already|owned|ITEM_ALREADY/i.test(String((e && e.message) || e))) { billing.apply(true); onToast("toastRestored"); }
      else if (!isCancel2(e)) onToast("errBuy");
    } finally { setBusy(false); }
  };
  const restore = async () => {
    if (busy) return;
    setBusy(true);
    try {
      try { await window.__billing.restore(); } catch {}
      const ids = await window.__billing.owned();
      const on = ids.includes(IAP_NOADS);
      billing.apply(on);
      onToast(on ? "toastRestored" : "toastNothingRestored");
    } catch { onToast("errBuy"); } finally { setBusy(false); }
  };
  return (
    <div className="backup-zone noads-zone" data-testid="noads-zone">
      <div className="dz-text">
        <h2 className="bz-h">{t.noAdsH}</h2>
        <p className="dz-p">{billing.noAds ? t.noAdsOn : t.noAdsP}</p>
      </div>
      <div className="bz-actions">
        {!billing.noAds && (
          <button type="button" className="btn btn-primary" onClick={buy} disabled={busy} data-testid="noads-buy">{t.noAdsBuy(price)}</button>
        )}
        <button type="button" className="btn btn-outline" onClick={restore} disabled={busy} data-testid="noads-restore">{t.restoreBuy}</button>
      </div>
    </div>
  );
}

/* ------------------- opciono ažuriranje (nova verzija na Play-u) ------------------- */

// version.json na GitHub-u menja se ručno kad verzija stigne u produkciju:
// {"build": 40, "version": "1.0.40", "notes": {"sr": "…", "en": "…"}}
const UPDATE_URL = "https://raw.githubusercontent.com/srdjan89np/moje-trke/main/version.json";
const UPDATE_KEY = "trke-azuriranje";
const UPDATE_SNOOZE_DAYS = 3;

function UpdateModal({ info, onLater, onClose }) {
  const t = useT();
  const lang = useLang();
  const first = useRef(null);
  useEffect(() => { first.current?.focus(); }, []);
  useEffect(() => {
    const esc = (e) => e.key === "Escape" && onLater();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onLater]);
  const note = info.notes && (info.notes[lang] || info.notes.sr || info.notes.en);
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onLater()}>
      <div className="modal modal-sm" role="dialog" aria-modal="true" aria-labelledby="upd-h" data-testid="update-modal">
        <h2 id="upd-h" className="modal-h">{t.updH}</h2>
        <p className="wipe-p">{t.updP(info.version)}</p>
        {note && <p className="wipe-p upd-note">{note}</p>}
        <div className="modal-actions">
          <button ref={first} type="button" className="btn" onClick={onLater} data-testid="update-later">{t.updLater}</button>
          <a className="btn btn-primary" href={PLAY_URL} target="_blank" rel="noopener noreferrer" onClick={onClose} data-testid="update-go">{t.updGo}</a>
        </div>
      </div>
    </div>
  );
}

/* ------------------- uporedi sa prijateljem (kod u poruci) ------------------- */

const FRIEND_KEY = "trke-prijatelj";
const NAME_KEY = "trke-moje-ime";
const CMP_PR = ["5", "10", "21.1", "42.2"];
const b64u = (str) => btoa(unescape(encodeURIComponent(str))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64u = (str) => decodeURIComponent(escape(atob(str.replace(/-/g, "+").replace(/_/g, "/"))));

function myCompareData(races, tracking, name, supCount) {
  const byId = new Map(races.map((r) => [r.id, r]));
  const all = [];
  for (const [id, e] of Object.entries(tracking)) { const r = byId.get(id); if (r && e.result) all.push({ race: r, res: e.result }); }
  const y = String(new Date().getFullYear());
  const yr = all.filter((x) => x.race.date.startsWith(y));
  const pr = {};
  for (const x of all) { const k = kmKey(x.res.km); if (CMP_PR.includes(k) && (!pr[k] || x.res.secs < pr[k])) pr[k] = x.res.secs; }
  return {
    v: 1, n: String(name || "").slice(0, 30), y,
    km: Math.round(yr.reduce((a, x) => a + x.res.km, 0)), r: yr.length,
    g: yr.reduce((a, x) => a + (x.res.gain || 0), 0), s: yr.reduce((a, x) => a + x.res.secs, 0),
    pr, b: badgeOf(supCount)?.k || "",
  };
}

function encodeCompare(d) { return "MT1-" + b64u(JSON.stringify(d)); }
function decodeCompare(text) {
  const m = String(text || "").match(/MT1-([A-Za-z0-9_-]{10,})/);
  if (!m) return null;
  try {
    const d = JSON.parse(unb64u(m[1]));
    if (!d || d.v !== 1 || typeof d.km !== "number" || typeof d.r !== "number") return null;
    const pr = {};
    if (d.pr && typeof d.pr === "object") for (const k of CMP_PR) if (Number(d.pr[k]) > 0) pr[k] = Number(d.pr[k]);
    return { n: typeof d.n === "string" ? d.n.slice(0, 30) : "", y: /^\d{4}$/.test(d.y) ? d.y : "", km: Math.max(0, Math.round(d.km)), r: Math.max(0, Math.round(d.r)),
      g: Math.max(0, Math.round(Number(d.g) || 0)), s: Math.max(0, Math.round(Number(d.s) || 0)), pr, b: ["gold", "silver", "bronze"].includes(d.b) ? d.b : "" };
  } catch { return null; }
}

async function shareText(text) {
  if (typeof window !== "undefined" && window.__nativeShareText) return window.__nativeShareText(text);
  if (navigator.share) return navigator.share({ text });
  await navigator.clipboard.writeText(text);
  return "copied";
}

function CompareZone({ races, tracking, acct, supCount, onToast }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [friend, setFriend] = useState(null);
  const [name, setName] = useState("");
  useEffect(() => {
    let alive = true;
    (async () => {
      try { const r = await window.storage.get(FRIEND_KEY); const f = decodeCompare(r.value); if (alive && f) setFriend(f); } catch {}
      try { const r = await window.storage.get(NAME_KEY); if (alive && r.value) setName(r.value); } catch {}
    })();
    return () => { alive = false; };
  }, []);
  const defName = name || (acct && acct.name ? acct.name.split(/\s+/)[0] : "");
  const send = async () => {
    const code = encodeCompare(myCompareData(races, tracking, defName, supCount));
    try { const r = await shareText(`${t.cmpMsg(code)}\n${PLAY_URL}`); if (r === "copied") onToast("toastCodeCopied"); }
    catch (e) { if (!/cancel|abort/i.test(String((e && e.message) || e))) onToast("errShare"); }
  };
  return (
    <div className="backup-zone cmp-zone" data-testid="compare-zone">
      <div className="dz-text">
        <p className="dz-p">{t.cmpP}</p>
        {friend && <p className="sup-count" data-testid="compare-last">{t.cmpLast(friend.n || t.cmpFriend)}</p>}
      </div>
      <div className="bz-actions">
        <button type="button" className="btn btn-primary" onClick={send} data-testid="compare-send"><ShareIco /> {t.cmpSend}</button>
        <button type="button" className="btn btn-outline" onClick={() => setOpen(true)} data-testid="compare-enter">{friend ? t.cmpShow : t.cmpEnter}</button>
      </div>
      {open && (
        <CompareSheet me={myCompareData(races, tracking, defName, supCount)} friend={friend} name={name}
          onName={(v) => { setName(v); try { window.storage.set(NAME_KEY, v).catch(() => {}); } catch {} }}
          onFriend={(f, raw) => { setFriend(f); try { window.storage.set(FRIEND_KEY, raw).catch(() => {}); } catch {} }}
          onClose={() => setOpen(false)} />
      )}
    </div>
  );
}

function CompareSheet({ me, friend, name, onName, onFriend, onClose }) {
  const t = useT();
  const lang = useLang();
  const [text, setText] = useState("");
  const [err, setErr] = useState("");
  const [f, setF] = useState(friend);
  useEffect(() => {
    const esc = (e) => {
      if (e.key !== "Escape") return;
      const all = document.querySelectorAll('[aria-modal="true"]');
      const me2 = all[all.length - 1];
      if (me2 && me2.getAttribute("data-testid") === "compare-sheet") onClose();
    };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onClose]);
  const go = () => {
    const d = decodeCompare(text);
    if (!d) return setErr(t.cmpBad);
    setErr(""); setF(d); onFriend(d, encodeCompare({ v: 1, ...d }));
  };
  const loc = lang === "sr" ? "sr-Latn-RS" : "en-GB";
  const hrs = (s) => `${Math.floor(s / 3600)}:${String(Math.floor((s % 3600) / 60)).padStart(2, "0")} h`;
  const rows = f ? [
    [t.cmpKm, me.km, f.km, (v) => `${v.toLocaleString(loc)} km`, 1],
    [t.cmpRaces, me.r, f.r, (v) => String(v), 1],
    [t.cmpGain, me.g, f.g, (v) => `${v.toLocaleString(loc)} m`, 1],
    [t.cmpTime, me.s, f.s, hrs, 1],
    ...CMP_PR.filter((k) => me.pr[k] || f.pr[k]).map((k) => [t.cmpPR(Number(k).toLocaleString(loc)), me.pr[k] || 0, f.pr[k] || 0, (v) => (v ? fmtSecs(v) : "—"), -1]),
  ] : [];
  let a = 0, b = 0;
  const win = (x, y, dir) => { if (!x && !y) return 0; if (dir < 0) { if (!x) return 2; if (!y) return 1; return x < y ? 1 : x > y ? 2 : 0; } return x > y ? 1 : x < y ? 2 : 0; };
  rows.forEach(([, x, y, , d]) => { const w = win(x, y, d); if (w === 1) a++; if (w === 2) b++; });
  const fname = (f && f.n) || t.cmpFriend;
  return (
    <FormSheet titleId="cmp-h" title={t.cmpH} onClose={onClose} testid="compare-sheet"
      footer={<><button type="button" className="btn btn-outline" onClick={onClose}>{t.close}</button><button type="button" className="btn btn-primary" onClick={go} data-testid="compare-go">{t.cmpGo}</button></>}>
      <div className="fld fld-wide">
        <label className="lab" htmlFor="cmp-name">{t.cmpName}</label>
        <input id="cmp-name" className="input" value={name} maxLength={30} onChange={(e) => onName(e.target.value)} data-testid="compare-name" />
      </div>
      <div className="fld fld-wide">
        <label className="lab" htmlFor="cmp-code">{t.cmpPaste}</label>
        <textarea id="cmp-code" className="input cmp-code" rows={3} value={text} onChange={(e) => setText(e.target.value)} data-testid="compare-code" />
        {err && <p className="err" role="alert">{err}</p>}
      </div>
      {f && (
        <div className="cmp-table" data-testid="compare-table">
          <div className="cmp-head"><span>{t.cmpSeason(me.y)}</span><b>{t.cmpYou}</b><b>{fname}</b></div>
          {rows.map(([lab, x, y, fmt, d]) => {
            const w = win(x, y, d);
            return (
              <div key={lab} className="cmp-row">
                <span>{lab}</span>
                <b className={w === 1 ? "cmp-win" : ""}>{fmt(x)}</b>
                <b className={w === 2 ? "cmp-win" : ""}>{fmt(y)}</b>
              </div>
            );
          })}
          <div className="cmp-score"><span>{t.cmpYou}</span><b>{t.cmpScore(a, b)}</b><span>{fname}</span></div>
          {f.b && <div className="sup-badge-row"><span className={`sup-badge sb-${f.b}`}><span aria-hidden="true">♥</span> {fname} · {t.badge[f.b]}</span></div>}
        </div>
      )}
    </FormSheet>
  );
}

/* ------------------- Izazov prijatelja (Firestore: challenges/{kod}) ------------------- */

const CHAL_KEY = "trke-izazovi";
const CHAL_MAX = 10;
async function copyCode(code) {
  try { await navigator.clipboard.writeText(code); return true; } catch {}
  try {
    const ta = document.createElement("textarea");
    ta.value = code; ta.setAttribute("readonly", ""); ta.style.position = "fixed"; ta.style.opacity = "0";
    document.body.appendChild(ta); ta.select(); const ok = document.execCommand("copy"); ta.remove(); return ok;
  } catch { return false; }
}
const CHAL_ABC = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
function chalCode() {
  const a = new Uint32Array(6);
  try { crypto.getRandomValues(a); } catch { for (let i = 0; i < 6; i++) a[i] = Math.floor(Math.random() * 1e9); }
  return [...a].map((x) => CHAL_ABC[x % CHAL_ABC.length]).join("");
}
function chalDate(iso, lang = "sr") {
  const d = parseDate(iso);
  const m = MONTHS[lang][d.getMonth()];
  return lang === "sr" ? `${d.getDate()}. ${m.toLowerCase()}` : `${d.getDate()} ${m}`;
}
const isoOf = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
function chalEnd(k) {
  const n = new Date();
  if (k === "month") { const e = new Date(n.getFullYear(), n.getMonth() + 1, 0); return isoOf((e - n) / 864e5 < 7 ? new Date(n.getFullYear(), n.getMonth() + 2, 0) : e); }
  if (k === "year") return isoOf(new Date(n.getFullYear(), 11, 31));
  return isoOf(new Date(n.getFullYear(), n.getMonth(), n.getDate() + 30));
}
// Moj napredak u izazovu, iz upisanih rezultata.
function chalMine(c, races, tracking) {
  if (c.kind === "race") { const e = tracking[c.race]; return e && e.result ? { s: e.result.secs } : {}; }
  const byId = new Map(races.map((r) => [r.id, r]));
  let km = 0;
  for (const [id, e] of Object.entries(tracking)) {
    const r = byId.get(id);
    if (r && e.result && r.date >= c.start && r.date <= c.end) km += e.result.km;
  }
  return { km: Math.round(km * 10) / 10 };
}
// „Sva trčanja": trčanja iz Health Connect-a + trke iz kalendara (trka se ne broji dvaput ako tog dana postoji trčanje).
async function chalMineAll(c, races, tracking) {
  const byId = new Map(races.map((r) => [r.id, r]));
  const raceRuns = [];
  for (const [id, e] of Object.entries(tracking)) {
    const r = byId.get(id);
    if (r && e.result && r.date >= c.start && r.date <= c.end) raceRuns.push({ day: r.date, km: e.result.km });
  }
  let runs = [];
  const st = hcLoad();
  if (hcAvail() && st.on) { try { runs = await hcRuns(c.start, addDays(c.end, 1)); } catch {} }
  const days = new Set(runs.map((w) => isoOf(new Date(w.start))));
  const extra = raceRuns.filter((x) => !days.has(x.day));
  const km = runs.reduce((a, w) => a + w.km, 0) + extra.reduce((a, x) => a + x.km, 0);
  return { km: Math.round(km * 10) / 10, r: runs.length + extra.length, hc: hcAvail() && st.on ? 1 : 0 };
}
// Izazov sa servera: dokument pišu i drugi korisnici, pa se pre upotrebe svodi na očekivane tipove.
const isDay = (x) => typeof x === "string" && /^\d{4}-\d{2}-\d{2}$/.test(x);
const finNum = (x) => (typeof x === "number" && isFinite(x) && x >= 0 ? x : undefined);
function chalClean(c) {
  if (!isObj(c) || (c.kind !== "km" && c.kind !== "race") || !isDay(c.end) || !isDay(c.start)) return null;
  const members = Array.isArray(c.members) ? c.members.filter((x) => typeof x === "string").slice(0, 10) : [];
  const p = {};
  const raw = isObj(c.p) ? c.p : {};
  for (const id of members) {
    const e = isObj(raw[id]) ? raw[id] : {};
    const o = { n: typeof e.n === "string" ? e.n.slice(0, 30) : "" };
    for (const k of ["km", "s", "r"]) { const v = finNum(e[k]); if (v !== undefined) o[k] = v; }
    if (e.hc === 0 || e.hc === 1) o.hc = e.hc;
    if (typeof e.up === "string" && e.up.length <= 1200) o.up = e.up;
    p[id] = o;
  }
  return {
    v: c.v, kind: c.kind, src: c.src === "all" ? "all" : undefined, start: c.start, end: c.end,
    race: typeof c.race === "string" ? c.race.slice(0, 100) : "",
    raceName: typeof c.raceName === "string" ? c.raceName.slice(0, 120) : "",
    owner: typeof c.owner === "string" ? c.owner : "", members, created: c.created, p,
  };
}
function chalState(c, uid) {
  const me = (c.p && c.p[uid]) || {};
  const ids = c.members || [];
  const oid = ids.find((x) => x !== uid);
  const fr = oid ? (c.p && c.p[oid]) || {} : null;
  const left = daysUntil(c.end);
  // Rang lista: kilometri — više je bolje; ista trka — brže vreme, bez vremena na kraju.
  const players = ids.map((id) => ({ ...((c.p && c.p[id]) || {}), id, mine: id === uid }));
  const score = (p) => (c.kind === "race" ? (p.s > 0 ? p.s : Infinity) : -(p.km || 0));
  players.sort((a, b) => score(a) - score(b) || Number(b.mine) - Number(a.mine));
  const over = c.kind === "race" ? (players.length > 1 && players.every((p) => p.s > 0)) || left < -7 : left < 0;
  let win = 0; // 1 = ja, 2 = neko drugi, 3 = nerešeno
  let winner = null;
  if (over && players.length > 1) {
    const top = players.filter((p) => score(p) === score(players[0]));
    if (score(players[0]) === Infinity || top.length > 1) win = top.some((p) => p.mine) || score(players[0]) === Infinity ? 3 : 2;
    else { winner = players[0]; win = winner.mine ? 1 : 2; }
  }
  return { me, fr, over, win, left, players, winner };
}

// Ako jedan izazov ne može da se prikaže, sakrije se samo on — ostatak aplikacije radi.
class ChalSafe extends React.Component {
  constructor(p) { super(p); this.state = { bad: false }; }
  static getDerivedStateFromError() { return { bad: true }; }
  render() { return this.state.bad ? null : this.props.children; }
}

// Ime u izazovima: ime i prvo slovo prezimena sa Google naloga („Marko P.") — prezime i email se ne dele.
function chalNameOf(full) {
  const w = String(full || "").trim().split(/\s+/).filter(Boolean).filter((x, i) => i === 0 || !/^(jr|sr|ml|st|ii|iii|iv)\.?$/i.test(x));
  if (!w.length) return "";
  const last = w.length > 1 ? w[w.length - 1] : "";
  return (last ? `${w[0]} ${last.charAt(0).toUpperCase()}.` : w[0]).slice(0, 30);
}
function useChallenges(acct, races, tracking) {
  const [list, setList] = useState([]);
  const uid = acct && acct.uid;
  const codes = () => { try { const a = JSON.parse(localStorage.getItem(CHAL_KEY) || "[]"); return Array.isArray(a) ? a : []; } catch { return []; } };
  const saveCodes = (a) => { try { localStorage.setItem(CHAL_KEY, JSON.stringify(a.slice(-20))); } catch {} };
  const myName = async () => {
    try { const r = await window.storage.get(NAME_KEY); if (r && r.value) return r.value.slice(0, 30); } catch {}
    // Bez imena ostaje prazno (prikazuje se „Prijatelj”) — email se nikad ne deli sa drugima.
    return chalNameOf(acct && acct.name);
  };
  const refresh = useCallback(async () => {
    if (!uid || !window.__cloud) { setList([]); return; }
    const out = [];
    const nm = await myName();
    for (const k of codes()) {
      try {
        const c = chalClean(await window.__cloud.get("challenges/" + k));
        if (!c || !c.members.includes(uid)) continue;
        const mine = c.src === "all" ? await chalMineAll(c, races, tracking) : chalMine(c, races, tracking);
        const cur = (c.p && c.p[uid]) || {};
        const up = upNow();
        const upChanged = up !== null && (cur.up || "") !== up;
        if (nm && cur.n !== nm) mine.n = nm;
        if (cur.km !== mine.km || cur.s !== mine.s || cur.r !== mine.r || cur.hc !== mine.hc || upChanged || mine.n) {
          const p = await writeMine(k, cur, mine, up);
          c.p = { ...(c.p || {}), [uid]: p };
        }
        out.push({ ...c, code: k });
      } catch {}
    }
    out.sort((a, b) => Number(chalState(a, uid).over) - Number(chalState(b, uid).over) || a.end.localeCompare(b.end));
    setList(out);
  }, [uid, races, tracking]);
  useEffect(() => { refresh(); }, [refresh]);
  const mineOf = (c) => (c.src === "all" ? chalMineAll(c, races, tracking) : chalMine(c, races, tracking));
  // „up" (moje prijavljene trke) traže nova pravila na serveru; ako ih server još ne prima, upis ide bez njega.
  function upNow() { return typeof window !== "undefined" && window.__noUp ? null : myUpRaces(races, tracking); }
  async function writeMine(k, cur, mine, up) {
    const base = { ...cur, ...mine };
    if (up !== null) {
      const p = { ...base, up };
      try { await window.__cloud.merge("challenges/" + k, { p: { [uid]: p } }); return p; } catch { window.__noUp = 1; }
    }
    const p = { ...base }; delete p.up;
    await window.__cloud.merge("challenges/" + k, { p: { [uid]: p } });
    return p;
  }
  const create = async ({ kind, end, race, raceName, src }) => {
    const code = chalCode();
    const c = { v: 1, kind, start: isoOf(new Date()), end, race: race || "", raceName: raceName || "", owner: uid, members: [uid], created: Date.now() };
    if (kind === "km" && src === "all") c.src = "all";
    const e0 = { n: await myName(), ...(await mineOf(c)) };
    const up0 = upNow();
    c.p = { [uid]: up0 ? { ...e0, up: up0 } : e0 };
    try { await window.__cloud.set("challenges/" + code, c); }
    catch (er) { if (!up0) throw er; window.__noUp = 1; c.p = { [uid]: e0 }; await window.__cloud.set("challenges/" + code, c); }
    saveCodes([...codes().filter((x) => x !== code), code]);
    await refresh();
    return code;
  };
  const join = async (raw) => {
    const code = String(raw || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(-6);
    if (code.length !== 6) throw new Error("bad");
    const c = chalClean(await window.__cloud.get("challenges/" + code));
    if (!c) throw new Error("bad");
    const m = c.members || [];
    if (!m.includes(uid)) {
      if (m.length >= CHAL_MAX) throw new Error("full");
      const e = { n: await myName(), ...(await mineOf(c)) };
      const up = upNow();
      try { await window.__cloud.merge("challenges/" + code, { members: [...m, uid], p: { [uid]: up ? { ...e, up } : e } }); }
      catch (er) { if (!up) throw er; window.__noUp = 1; await window.__cloud.merge("challenges/" + code, { members: [...m, uid], p: { [uid]: e } }); }
    }
    saveCodes([...codes().filter((x) => x !== code), code]);
    await refresh();
    return code;
  };
  // Brisanje: samo vlasnik, dok se niko drugi nije pridružio.
  const remove = async (code) => {
    const c = list.find((x) => x.code === code);
    if (!c || c.owner !== uid || (c.members || []).length > 1) throw new Error("no");
    await window.__cloud.del("challenges/" + code);
    saveCodes(codes().filter((x) => x !== code));
    await refresh();
  };
  const wins = list.filter((c) => chalState(c, uid).win === 1).length;
  // Trke prijatelja: id trke → imena članova izazova koji su se prijavili (bez mene).
  const going = useMemo(() => {
    const out = {}; const seen = {};
    for (const c of list) for (const id of c.members || []) {
      if (id === uid) continue;
      const e = (c.p && c.p[id]) || {};
      if (typeof e.up !== "string" || !e.up) continue;
      for (const rid of e.up.split(",")) {
        if (!rid) continue;
        const key = rid + "|" + id; if (seen[key]) continue; seen[key] = 1;
        (out[rid] = out[rid] || []).push(e.n || "");
      }
    }
    return out;
  }, [list, uid]);
  return { list, uid, create, join, refresh, remove, wins, going, myName };
}

function chalHead(c, t, lang) {
  return c.kind === "race" ? t.chalRaceLbl(c.raceName) : c.kind === "km" && c.src === "all" ? t.chalAllLbl(chalDate(c.end, lang)) : t.chalKmLbl(chalDate(c.end, lang));
}
// Podsetnik: moj izazov u kome sam i dalje sam, a prošla su 2 dana od pravljenja.
const CHAL_WAIT_MS = 2 * 864e5;
function chalAlone(c, uid) {
  return !!c && c.owner === uid && (c.members || []).length === 1 && !chalState(c, uid).over;
}
function ChalInvite({ c, compact }) {
  const t = useT();
  const lang = useLang();
  const [done, setDone] = useState(false);
  const send = async () => {
    try { const r = await shareText(t.chalInvText(chalHead(c, t, lang), c.code, PLAY_URL)); if (r === "copied") setDone(true); } catch {}
  };
  return (
    <div className={`chal-wait${compact ? " chal-wait-c" : ""}`} data-testid="chal-wait">
      <p className="chal-wait-p">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c.8-3.6 3.4-5.5 6.5-5.5s5.7 1.9 6.5 5.5" /><path d="M19 8v6M16 11h6" /></svg>
        <span>{t.chalWaitP}</span>
      </p>
      <button type="button" className="btn btn-primary btn-sm chal-inv-btn" onClick={send} data-testid="chal-invite">{done ? t.chalInvCopied : t.chalInvBtn}</button>
    </div>
  );
}
function ChallengeCard({ c, uid, compact, chal, onToast, onShare }) {
  const t = useT();
  const [sure, setSure] = useState(false);
  const lang = useLang();
  const { fr, over, win, left, players, winner } = chalState(c, uid);
  const loc = lang === "sr" ? "sr-Latn-RS" : "en-GB";
  const all = c.kind === "km" && c.src === "all";
  const head = chalHead(c, t, lang);
  const nameOf = (p) => (p.mine ? t.cmpYou : p.n || t.cmpFriend);
  const max = Math.max(1, ...players.map((p) => p.km || 0));
  const val = (p) => {
    if (c.kind === "race") return p.s > 0 ? fmtSecs(p.s) : daysUntil(c.end) >= 0 ? t.chalAfterRace : t.chalNoTime;
    return `${(p.km || 0).toLocaleString(loc)} km`;
  };
  // Na Početnoj: prva tri i ja; u Dostignućima: svi.
  let rows = players;
  if (!compact && rows.length > 4) {
    const meIdx = rows.findIndex((p) => p.mine);
    rows = rows.slice(0, 3).concat(meIdx >= 3 ? [rows[meIdx]] : rows.slice(3, 4));
  }
  const group = players.length > 2;
  return (
    <div className={`chal-card${over ? " chal-over" : ""}${compact ? " chal-compact" : ""}`} data-testid="chal-card">
      <div className="chal-top">
        <span className="chal-lbl">{head}</span>
        <span className="chal-left">{!fr ? t.chalOpen(c.code) : over ? t.chalDone : c.kind === "race" ? t.inDays(daysUntil(c.end)) : t.chalDaysLeft(left)}</span>
      </div>
      {over && fr ? (
        <p className={`chal-res chal-res-${win}`}>{win === 1 ? t.chalWon : win === 2 && winner ? t.chalLost(nameOf(winner)) : t.chalTie}</p>
      ) : null}
      {(fr ? rows : players).map((p, i) => {
        const lead = fr && players[0] === p && (c.kind === "race" ? p.s > 0 : (p.km || 0) > 0);
        const rank = players.indexOf(p) + 1;
        return (
          <div key={p.id || i} className={`chal-row${lead ? " chal-lead" : ""}${p.mine ? " chal-me" : ""}`}>
            <span className="chal-name">{group ? <i className="chal-rank">{rank}.</i> : null}{nameOf(p)}</span>
            {c.kind === "km" ? <span className="chal-bar" aria-hidden="true"><i style={{ width: `${Math.round(((p.km || 0) / max) * 100)}%` }} /></span> : <span className="chal-sp" />}
            <b className="chal-val">{val(p)}{all && p.r > 0 ? <small className="chal-runs">{t.chalRuns(p.r)}</small> : null}</b>
          </div>
        );
      })}
      {chalAlone(c, uid) && Date.now() - (Number(c.created) || 0) >= CHAL_WAIT_MS && <ChalInvite c={c} compact={compact} />}
      {fr && !over && players.length < CHAL_MAX && compact && <p className="chal-crew">{t.chalCrew(players.length, c.code)}</p>}
      {all && compact && !over && (players.find((p) => p.mine) || {}).hc !== 1 && <p className="chal-crew chal-hc-hint" data-testid="chal-hc-hint">{t.chalHcHint}</p>}
      {compact && onToast && (
        <div className="chal-acts">
          {onShare && fr && (
            <button type="button" className="btn btn-outline btn-sm" onClick={() => onShare(chalShareCard(c, uid, t, lang))} data-testid="chal-share">{t.chalShareBtn}</button>
          )}
          {!over && players.length < CHAL_MAX && (
            <button type="button" className="btn btn-outline btn-sm" onClick={async () => onToast((await copyCode(c.code)) ? "toastChalCopied" : "errShare")} data-testid="chal-copy">{t.chalCopy}</button>
          )}
          {chal && c.owner === uid && players.length === 1 && (
            <button type="button" className={`btn btn-sm ${sure ? "btn-danger" : "btn-outline"}`} data-testid="chal-del"
              onClick={async () => {
                if (!sure) { setSure(true); return; }
                try { await chal.remove(c.code); onToast("toastChalDeleted"); } catch { onToast("chalErr"); setSure(false); }
              }}>{sure ? t.chalDelSure : t.chalDel}</button>
          )}
        </div>
      )}
      {compact && onToast && chal && c.owner === uid && players.length === 1 && <p className="chal-crew">{t.chalDelP}</p>}
    </div>
  );
}

/* --------------- Javni mesečni izazov (Firestore: public/{GGGG-MM}) --------------- */
// Svi prijavljeni trkači u jednom dokumentu po mesecu; svako upisuje samo svoj red (pravila na serveru).
const PUB_GOAL = 100;
const PUB_PEND_KEY = "trke-javni-cekam";
const SR_MON_FULL = ["januar", "februar", "mart", "april", "maj", "jun", "jul", "avgust", "septembar", "oktobar", "novembar", "decembar"];
const SR_MON_LOC = ["januaru", "februaru", "martu", "aprilu", "maju", "junu", "julu", "avgustu", "septembru", "oktobru", "novembru", "decembru"];
const EN_MON_FULL = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
function pubMonth(d = new Date()) {
  const y = d.getFullYear(), m = d.getMonth();
  return { key: `${y}-${String(m + 1).padStart(2, "0")}`, m, start: isoOf(new Date(y, m, 1)), end: isoOf(new Date(y, m + 1, 0)) };
}
function pubClean(d) {
  if (!isObj(d)) return null;
  const p = {};
  const raw = isObj(d.p) ? d.p : {};
  for (const [id, e] of Object.entries(raw)) {
    if (!isObj(e) || typeof id !== "string") continue;
    const o = { n: typeof e.n === "string" ? e.n.slice(0, 30) : "" };
    for (const k of ["km", "r"]) { const v = finNum(e[k]); if (v !== undefined) o[k] = v; }
    if (e.hc === 0 || e.hc === 1) o.hc = e.hc;
    p[id] = o;
  }
  const goal = finNum(d.goal);
  return { exists: true, goal: goal > 0 ? goal : PUB_GOAL, p };
}
function pubRank(doc, uid) {
  const all = Object.entries((doc && doc.p) || {}).map(([id, e]) => ({ ...e, id, mine: id === uid }));
  all.sort((a, b) => (b.km || 0) - (a.km || 0) || Number(b.mine) - Number(a.mine));
  const meIdx = all.findIndex((x) => x.mine);
  return { all, me: meIdx >= 0 ? all[meIdx] : null, rank: meIdx + 1 };
}
function usePublicChallenge(acct, races, tracking, myName) {
  const uid = acct && acct.uid;
  const [day, setDay] = useState(() => isoOf(new Date()));
  useEffect(() => { const id = setInterval(() => setDay(isoOf(new Date())), 60 * 60 * 1000); return () => clearInterval(id); }, []);
  const mo = useMemo(() => pubMonth(parseDate(day)), [day]);
  const ref = "public/" + mo.key;
  // Prvih 7 dana u mesecu prikazuju se i konačni rezultati prošlog meseca.
  const prevMo = useMemo(() => { const d = parseDate(day); return d.getDate() <= 7 ? pubMonth(new Date(d.getFullYear(), d.getMonth() - 1, 1)) : null; }, [day]);
  const [doc, setDoc] = useState(null);
  const [prevDoc, setPrevDoc] = useState(null);
  const mine = () => chalMineAll({ start: mo.start, end: mo.end }, races, tracking);
  const refresh = useCallback(async () => {
    if (!uid || !window.__cloud) { setDoc(null); setPrevDoc(null); return; }
    if (prevMo) {
      try {
        const pref = "public/" + prevMo.key;
        let pd = pubClean(await window.__cloud.get(pref));
        const pc = pd && pd.p[uid];
        if (pc) {
          // Trčanja sa kraja meseca koja su stigla tek sad (Health Connect) — dopiše se konačan rezultat.
          const m = await chalMineAll({ start: prevMo.start, end: prevMo.end }, races, tracking);
          if (m.km > (pc.km || 0)) { const e = { ...pc, km: m.km, r: m.r, hc: m.hc }; await window.__cloud.merge(pref, { p: { [uid]: e } }); pd = { ...pd, p: { ...pd.p, [uid]: e } }; }
        }
        setPrevDoc(pd && Object.keys(pd.p).length ? pd : null);
      } catch { setPrevDoc(null); }
    } else setPrevDoc(null);
    try {
      let d = pubClean(await window.__cloud.get(ref)) || { exists: false, goal: PUB_GOAL, p: {} };
      const cur = d.p[uid];
      if (cur) {
        const m = await mine();
        const nm = await myName();
        if (nm && cur.n !== nm) m.n = nm;
        if (cur.km !== m.km || cur.r !== m.r || cur.hc !== m.hc || m.n) {
          const e = { ...cur, ...m };
          await window.__cloud.merge(ref, { p: { [uid]: e } });
          d = { ...d, p: { ...d.p, [uid]: e } };
        }
      }
      setDoc(d);
    } catch { setDoc((x) => x || { exists: false, goal: PUB_GOAL, p: {}, err: 1 }); }
  }, [uid, races, tracking, ref, prevMo]);
  useEffect(() => { refresh(); }, [refresh]);
  const join = async () => {
    if (!uid || !window.__cloud) throw new Error("no");
    const cur = pubClean(await window.__cloud.get(ref));
    const e = { n: (await myName()) || "", ...(await mine()) };
    const data = cur ? { p: { [uid]: e } } : { v: 1, start: mo.start, end: mo.end, goal: PUB_GOAL, p: { [uid]: e } };
    await window.__cloud.merge(ref, data);
    try { localStorage.removeItem(PUB_PEND_KEY); } catch {}
    await refresh();
  };
  // Posle „Prijavi se i uključi se": kad se prijava završi, korisnik se sam uključi.
  useEffect(() => {
    if (!uid || !doc || doc.err || doc.p[uid]) return;
    let pend = null; try { pend = localStorage.getItem(PUB_PEND_KEY); } catch {}
    if (pend === mo.key) join().catch(() => {});
  }, [uid, doc]);
  return { mo, doc, join, refresh, uid, prevMo, prevDoc };
}

function HomePubChal({ pub, onSignIn, onToast }) {
  const t = useT();
  const lang = useLang();
  const [board, setBoard] = useState(false);
  const [busy, setBusy] = useState(false);
  const { mo, doc, uid } = pub;
  if (uid && !doc) return null;
  const goal = (doc && doc.goal) || PUB_GOAL;
  const { all, me, rank } = pubRank(doc, uid);
  const joined = !!me;
  const mName = lang === "sr" ? SR_MON_FULL[mo.m] : EN_MON_FULL[mo.m];
  const left = daysUntil(mo.end);
  const nameOf = (x) => (x.mine ? t.cmpYou : x.n || t.pubRunner);
  const max = Math.max(goal, ...all.slice(0, 3).map((x) => x.km || 0));
  const go = async () => {
    if (!uid) { try { localStorage.setItem(PUB_PEND_KEY, mo.key); } catch {} onSignIn(); return; }
    setBusy(true);
    try { await pub.join(); onToast && onToast("pubJoined"); } catch { onToast && onToast("pubErr"); }
    setBusy(false);
  };
  return (
    <section className="pub-card" data-testid="pub-chal">
      <div className="pub-top"><span className="pub-l">{t.pubLbl(mName)}</span><span className="pub-left">{t.chalDaysLeft(left)}</span></div>
      <h2 className="pub-h">{t.pubH(goal, lang === "sr" ? SR_MON_LOC[mo.m] : EN_MON_FULL[mo.m])}</h2>
      <p className="pub-p">{t.pubP}</p>
      {uid && <p className="pub-count" data-testid="pub-count">{t.pubCount(all.length)}</p>}
      {all.length > 0 && (
        <div className="pub-rows">
          {all.slice(0, 3).map((x, i) => (
            <div key={x.id} className={`pub-row${x.mine ? " pub-me" : ""}`}>
              <i className="pub-rank">{i + 1}.</i><span className="pub-n">{nameOf(x)}</span>
              <span className="chal-bar" aria-hidden="true"><i style={{ width: `${Math.round(((x.km || 0) / max) * 100)}%` }} /></span>
              <b className={(x.km || 0) >= goal ? "pub-ok" : ""}>{(x.km || 0) >= goal ? "✓ " : ""}{fmtKmL(x.km || 0, lang)} km</b>
            </div>
          ))}
        </div>
      )}
      {joined && (
        <div className="pub-mine" data-testid="pub-mine">
          <p>{(me.km || 0) >= goal ? t.pubDone : t.pubMe(fmtKmL(me.km || 0, lang), goal, rank, all.length)}</p>
          <span className="pub-goal" aria-hidden="true"><i style={{ width: `${Math.min(100, Math.round(((me.km || 0) / goal) * 100))}%` }} /></span>
          {me.hc !== 1 && hcAvail() && <p className="chal-crew chal-hc-hint">{t.chalHcHint}</p>}
        </div>
      )}
      {!joined && <p className="pub-priv">{t.pubPrivacy}</p>}
      <div className="pub-acts">
        {!joined && <button type="button" className="btn btn-primary" onClick={go} disabled={busy} data-testid="pub-join">{uid ? t.pubJoin : t.pubSignIn}</button>}
        {uid && all.length > 0 && <button type="button" className="btn btn-outline" onClick={() => setBoard(true)} data-testid="pub-board">{t.pubBoard}</button>}
      </div>
      {board && <PubBoardSheet all={all} rank={rank} goal={goal} title={t.pubBoardH(mName)} nameOf={nameOf} onClose={() => setBoard(false)} />}
    </section>
  );
}
// Konačni rezultati prošlog meseca (prikazuju se prvih 7 dana novog meseca).
function HomePubResult({ pub }) {
  const t = useT();
  const lang = useLang();
  const [board, setBoard] = useState(false);
  const { prevMo, prevDoc, uid } = pub;
  if (!prevMo || !prevDoc) return null;
  const goal = prevDoc.goal || PUB_GOAL;
  const { all, me, rank } = pubRank(prevDoc, uid);
  if (!all.length) return null;
  const mName = lang === "sr" ? SR_MON_FULL[prevMo.m] : EN_MON_FULL[prevMo.m];
  const nameOf = (x) => (x.mine ? t.cmpYou : x.n || t.pubRunner);
  const win = all[0];
  const reached = all.filter((x) => (x.km || 0) >= goal).length;
  return (
    <section className="pub-card pub-res" data-testid="pub-result">
      <div className="pub-top"><span className="pub-l">{t.pubLbl(mName)}</span><span className="pub-left">{t.chalDone}</span></div>
      <h2 className="pub-h">{win.mine ? t.pubYouWon : t.pubWinner(nameOf(win))}</h2>
      <p className="pub-p">{t.pubResP(fmtKmL(win.km || 0, lang), reached, all.length, goal)}</p>
      {me && <p className="pub-count" data-testid="pub-res-me">{t.pubResMe(fmtKmL(me.km || 0, lang), rank, all.length)}{(me.km || 0) >= goal ? ` · ${t.pubGoalOk}` : ""}</p>}
      <div className="pub-acts"><button type="button" className="btn btn-outline" onClick={() => setBoard(true)} data-testid="pub-res-board">{t.pubFinal}</button></div>
      {board && <PubBoardSheet all={all} rank={rank} goal={goal} title={t.pubBoardH(mName)} nameOf={nameOf} onClose={() => setBoard(false)} />}
    </section>
  );
}
function PubBoardSheet({ all, rank, goal, title, nameOf, onClose }) {
  const t = useT();
  const lang = useLang();
  useEscClose(onClose);
  const top = all.slice(0, 50);
  const meOut = rank > 50 ? all[rank - 1] : null;
  const row = (x, i) => (
    <div key={x.id} className={`pub-row${x.mine ? " pub-me" : ""}`}>
      <i className="pub-rank">{i + 1}.</i><span className="pub-n">{nameOf(x)}</span>
      <span className="pub-r">{x.r ? t.chalRuns(x.r) : ""}</span>
      <b className={(x.km || 0) >= goal ? "pub-ok" : ""}>{(x.km || 0) >= goal ? "✓ " : ""}{fmtKmL(x.km || 0, lang)} km</b>
    </div>
  );
  return (
    <FormSheet titleId="pub-b" title={title} onClose={onClose} onSubmit={onClose} testid="pub-board-sheet"
      footer={<button type="button" className="btn btn-outline" onClick={onClose}>{t.close}</button>}>
      <div className="pub-rows pub-rows-all">
        {top.map(row)}
        {meOut && <><div className="pub-gap" aria-hidden="true">⋯</div>{row(meOut, rank - 1)}</>}
      </div>
    </FormSheet>
  );
}

function ChallengeZone({ acct, chal, races, tracking, onSignIn, onToast, onShare, onOpen }) {
  const t = useT();
  const [mk, setMk] = useState(false);
  const [jn, setJn] = useState(false);
  const [showEnded, setShowEnded] = useState(false);
  const isOver = (c) => { try { return !!chalState(c, chal.uid).over; } catch { return false; } };
  const act = acct ? chal.list.filter((c) => !isOver(c)) : [];
  const ended = acct ? chal.list.filter(isOver) : [];
  if (!acct) {
    return (
      <div className="backup-zone chal-zone" data-testid="chal-zone">
        <div className="dz-text">
          <h2 className="bz-h">{t.chalH}</h2>
          <p className="dz-p">{t.chalSignP}</p>
          <ul className="chal-perks">{t.chalPerks.map((x) => <li key={x}>{x}</li>)}</ul>
        </div>
        <ChalSample />
        <div className="bz-actions">
          <button type="button" className="btn btn-primary" onClick={onSignIn} data-testid="chal-signin">{t.acctSignIn}</button>
          <button type="button" className="btn btn-outline" onClick={() => setJn(true)} data-testid="chal-pend">{t.chalSignCode}</button>
        </div>
        {jn && <PendJoinSheet onSignIn={onSignIn} onClose={() => setJn(false)} />}
      </div>
    );
  }
  return (
    <div className="backup-zone chal-zone" data-testid="chal-zone">
      <div className="dz-text">
        <h2 className="bz-h">{t.chalH}</h2>
        <p className="dz-p">{t.chalP}</p>
        {chal.wins > 0 && <p className="sup-count">{t.chalWins(chal.wins)}</p>}
      </div>
      {act.length > 0 && <div className="chal-list">{act.map((c) => <ChalSafe key={c.code}><ChallengeCard c={c} uid={chal.uid} compact chal={chal} onToast={onToast} onShare={onShare} /></ChalSafe>)}</div>}
      {ended.length > 0 && (
        <div className="chal-ended" data-testid="chal-ended">
          <button type="button" className="chal-ended-btn" aria-expanded={showEnded} onClick={() => setShowEnded((v) => !v)} data-testid="chal-ended-btn">
            <span>{t.chalEnded(ended.length)}</span><span className={`chal-ended-ar${showEnded ? " on" : ""}`} aria-hidden="true">▾</span>
          </button>
          {showEnded && <div className="chal-list">{ended.map((c) => <ChalSafe key={c.code}><ChallengeCard c={c} uid={chal.uid} compact chal={chal} onToast={onToast} onShare={onShare} /></ChalSafe>)}</div>}
        </div>
      )}
      <div className="bz-actions">
        <button type="button" className="btn btn-primary" onClick={() => setMk(true)} data-testid="chal-new">{t.chalNew}</button>
        <button type="button" className="btn btn-outline" onClick={() => setJn(true)} data-testid="chal-join">{t.chalHaveCode}</button>
      </div>
      {chal.list.length > 0 && <FriendsRaces chal={chal} races={races} tracking={tracking} onOpen={onOpen} />}
      {mk && <NewChallengeSheet chal={chal} races={races} tracking={tracking} onToast={onToast} onShare={onShare} onClose={() => setMk(false)} />}
      {jn && <JoinChallengeSheet chal={chal} onToast={onToast} onClose={() => setJn(false)} />}
    </div>
  );
}


// Izazovi › Prijatelji na trkama: predstojeće trke na koje su se prijavili članovi mojih izazova.
function FriendsRaces({ chal, races, tracking, onOpen }) {
  const t = useT();
  const lang = useLang();
  const [share, setShare] = useState(frShareOn);
  const rows = useMemo(() => races.filter((r) => chal.going && chal.going[r.id] && daysUntil(r.date) >= 0).sort((a, b) => a.date.localeCompare(b.date)).slice(0, 6), [races, chal.going]);
  const toggle = () => { const v = !share; setShare(v); try { localStorage.setItem(FR_SHARE_KEY, v ? "1" : "0"); } catch {} chal.refresh && chal.refresh(); };
  return (
    <div className="fr-zone" data-testid="fr-zone">
      <h3 className="fr-h">{t.frH}</h3>
      <p className="dz-p">{t.frP}</p>
      {rows.length ? (
        <ul className="fr-list">
          {rows.map((r) => {
            const names = chal.going[r.id];
            const d = parseDate(r.date);
            return (
              <li key={r.id}>
                <button type="button" className="fr-row" onClick={() => onOpen && onOpen(r.id)} data-testid={`fr-${r.id}`}>
                  <span className="rr-date"><b>{String(d.getDate()).padStart(2, "0")}</b><span>{MONTHS[lang][d.getMonth()]}</span></span>
                  <span className="fr-tx"><b>{r.name}</b>
                    <span className="fr-who"><span className="fr-avs" aria-hidden="true">{names.slice(0, 4).map((n, i) => <span key={i} className={`fr-av fr-c${i % 4}`}>{(n || "?").slice(0, 1).toUpperCase()}</span>)}</span>{names.map((n) => n || t.cmpFriend).join(", ")}{tracking[r.id]?.status === "registered" ? ` · ${t.frYou}` : ""}</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      ) : <p className="hint">{t.frNone}</p>}
      <label className="hc-row fr-share">
        <span>{t.frShare}<small>{t.frShareP}</small></span>
        <input type="checkbox" className="hc-sw" checked={share} onChange={toggle} data-testid="fr-share" />
      </label>
    </div>
  );
}

function NewChallengeSheet({ chal, races, tracking, onToast, onShare, onClose, initRace }) {
  const t = useT();
  useEscClose(onClose);
  const lang = useLang();
  const [kind, setKind] = useState(initRace ? "race" : "km");
  const [end, setEnd] = useState("month");
  const [src, setSrc] = useState(hcAvail() ? "all" : "races");
  const mine = useMemo(() => {
    const l = races.filter((r) => ["registered", "interested"].includes(tracking[r.id]?.status) && daysUntil(r.date) >= 0);
    if (initRace && !l.some((r) => r.id === initRace.id)) l.push(initRace);
    return l.sort((a, b) => a.date.localeCompare(b.date));
  }, [races, tracking, initRace]);
  const [race, setRace] = useState(initRace ? initRace.id : mine[0] ? mine[0].id : "");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const raceObj = mine.find((r) => r.id === race);
  const go = async () => {
    if (busy) return;
    if (kind === "race" && !raceObj) return setErr(t.chalPickRace);
    setBusy(true); setErr("");
    try {
      const k = await chal.create(kind === "km" ? { kind, end: chalEnd(end), src } : { kind, end: raceObj.date, race: raceObj.id, raceName: raceObj.name });
      setCode(k);
    } catch { setErr(t.chalErr); } finally { setBusy(false); }
  };
  const what = kind === "km" ? (src === "all" ? t.chalAllMsg : t.chalKmMsg)(chalDate(chalEnd(end), lang)) : t.chalRaceMsg(raceObj ? raceObj.name : "");
  const send = async () => {
    try { const r = await shareText(`${t.chalMsg(what, code)}\n${PLAY_URL}`); if (r === "copied") onToast("toastCodeCopied"); }
    catch (e) { if (!/cancel|abort/i.test(String((e && e.message) || e))) onToast("errShare"); }
  };
  return (
    <FormSheet titleId="chal-h" title={code ? t.chalReady : t.chalNew} onClose={onClose} testid="chal-new-sheet"
      footer={code
        ? <><button type="button" className="btn btn-outline" onClick={onClose}>{t.close}</button><button type="button" className="btn btn-primary" onClick={send} data-testid="chal-send"><ShareIco /> {t.chalSend}</button></>
        : <><button type="button" className="btn btn-outline" onClick={onClose}>{t.cancel}</button><button type="button" className="btn btn-primary" onClick={go} disabled={busy} data-testid="chal-create">{t.chalCreate}</button></>}>
      {code ? (
        <div className="chal-code-box" data-testid="chal-code">
          <p className="dz-p">{t.chalCodeP}</p>
          <div className="chal-code">{code}</div>
          <button type="button" className="btn btn-outline chal-copy-big" onClick={async () => onToast((await copyCode(code)) ? "toastChalCopied" : "errShare")} data-testid="chal-copy-new">⧉ {t.chalCopy}</button>
          <p className="dz-p">{what}</p>
        </div>
      ) : (
        <>
          <div className="fld fld-wide">
            <span className="lab">{t.chalKind}</span>
            <div className="chal-kinds">
              <button type="button" className={`chal-kind${kind === "km" ? " on" : ""}`} onClick={() => setKind("km")} data-testid="chal-kind-km"><b>{t.chalKindKm}</b><span>{t.chalKindKmP}</span></button>
              <button type="button" className={`chal-kind${kind === "race" ? " on" : ""}`} onClick={() => setKind("race")} data-testid="chal-kind-race"><b>{t.chalKindRace}</b><span>{t.chalKindRaceP}</span></button>
            </div>
          </div>
          {kind === "km" && hcAvail() && (
            <div className="fld fld-wide">
              <span className="lab">{t.chalSrc}</span>
              <div className="chal-kinds">
                <button type="button" className={`chal-kind${src === "races" ? " on" : ""}`} onClick={() => setSrc("races")} data-testid="chal-src-races"><b>{t.chalSrcRaces}</b><span>{t.chalSrcRacesP}</span></button>
                {hcAvail() && <button type="button" className={`chal-kind${src === "all" ? " on" : ""}`} onClick={() => setSrc("all")} data-testid="chal-src-all"><b>{t.chalSrcAll}</b><span>{t.chalSrcAllP}</span></button>}
              </div>
              {src === "all" && !(hcAvail() && hcLoad().on) && <p className="hint">{t.chalHcHint}</p>}
            </div>
          )}
          {kind === "km" ? (
            <div className="fld fld-wide">
              <span className="lab">{t.chalUntil}</span>
              <div className="chips">
                {["month", "d30", "year"].filter((k, i, a) => a.findIndex((x) => chalEnd(x) === chalEnd(k)) === i).map((k) => (
                  <button key={k} type="button" className={`chip${end === k ? " chip-on" : ""}`} onClick={() => setEnd(k)}>{t.chalEnd[k]} · {chalDate(chalEnd(k), lang)}</button>
                ))}
              </div>
            </div>
          ) : (
            <div className="fld fld-wide">
              <label className="lab" htmlFor="chal-race">{t.chalWhichRace}</label>
              {mine.length ? (
                <select id="chal-race" className="input" value={race} onChange={(e) => setRace(e.target.value)} data-testid="chal-race">
                  {mine.map((r) => <option key={r.id} value={r.id}>{r.name} · {chalDate(r.date, lang)}</option>)}
                </select>
              ) : <p className="hint">{t.chalNoRaces}</p>}
            </div>
          )}
          {err && <p className="err" role="alert">{err}</p>}
        </>
      )}
    </FormSheet>
  );
}

function JoinChallengeSheet({ chal, onToast, onClose }) {
  const t = useT();
  useEscClose(onClose);
  const [text, setText] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const go = async () => {
    if (busy) return;
    setBusy(true); setErr("");
    try { await chal.join(text); onToast("toastChalJoined"); onClose(); }
    catch (e) { setErr(String(e && e.message) === "full" ? t.chalFull : t.chalBad); }
    finally { setBusy(false); }
  };
  return (
    <FormSheet titleId="chal-j" title={t.chalHaveCode} onClose={onClose} onSubmit={go} testid="chal-join-sheet"
      footer={<><button type="button" className="btn btn-outline" onClick={onClose}>{t.cancel}</button><button type="button" className="btn btn-primary" onClick={go} disabled={busy} data-testid="chal-join-go">{t.chalAccept}</button></>}>
      <div className="fld fld-wide">
        <label className="lab" htmlFor="chal-in">{t.chalEnterCode}</label>
        <input id="chal-in" className="input chal-in" value={text} maxLength={12} autoCapitalize="characters" placeholder="K7P3QX" onChange={(e) => setText(e.target.value)} data-testid="chal-code-in" />
        {err && <p className="err" role="alert">{err}</p>}
      </div>
    </FormSheet>
  );
}

// Značka podržavaoca: bronzana od 1, srebrna od 5, zlatna od 10 odgledanih reklama.
const BADGES = [{ n: 10, k: "gold" }, { n: 5, k: "silver" }, { n: 1, k: "bronze" }];
const badgeOf = (n) => BADGES.find((b) => n >= b.n) || null;
const nextBadgeOf = (n) => [...BADGES].reverse().find((b) => n < b.n) || null;

function SupBadge({ count, testid }) {
  const t = useT();
  const b = badgeOf(count);
  if (!b) return null;
  return <span className={`sup-badge sb-${b.k}`} data-testid={testid || "sup-badge"}><span aria-hidden="true">♥</span> {t.badge[b.k]}</span>;
}

function useSupportCount() {
  const [count, setCount] = useState(0);
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const r = await window.storage.get(SUPPORT_KEY);
        const n = r && r.value ? parseInt(r.value, 10) : 0;
        if (alive && n > 0) setCount(n);
      } catch {}
    })();
    return () => { alive = false; };
  }, []);
  return [count, setCount];
}

function SupportZone({ onToast, count, setCount, prices = {} }) {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const next = nextBadgeOf(count);
  const prevN = (BADGES.find((b) => count >= b.n) || { n: 0 }).n;
  const watch = async () => {
    if (busy || !window.__rewardAd) return;
    setBusy(true);
    try {
      const ok = await window.__rewardAd();
      if (ok) {
        setCount((c) => {
          const n = c + 1;
          try { window.storage.set(SUPPORT_KEY, String(n)).catch(() => {}); } catch {}
          return n;
        });
        onToast("toastThanks");
      }
    } catch {
      onToast("errRewardAd");
    } finally {
      setBusy(false);
    }
  };
  const [tipBusy, setTipBusy] = useState("");
  const add = (k) => setCount((c) => { const n = c + k; try { window.storage.set(SUPPORT_KEY, String(n)).catch(() => {}); } catch {} return n; });
  const tip = async (id, bonus) => {
    if (tipBusy) return;
    setTipBusy(id);
    try { await window.__billing.buy(id, true); add(bonus); onToast("toastThanks"); }
    catch (e) { if (!isCancel2(e)) onToast("errBuy"); }
    finally { setTipBusy(""); }
  };
  return (
    <div className="backup-zone sup-zone" data-testid="support-zone">
      <div className="dz-text">
        <h2 className="bz-h"><span aria-hidden="true">♥</span> {t.supTitle}</h2>
        <p className="dz-p">{t.supBody}</p>
        {count > 0 && <div className="sup-badge-row"><SupBadge count={count} /></div>}
        {count > 0 && <p className="sup-count" data-testid="support-count">{t.supCount(count)}</p>}
        {next ? (
          <>
            <div className="sup-prog" aria-hidden="true"><i style={{ width: `${Math.round(((count - prevN) / (next.n - prevN)) * 100)}%` }} /></div>
            <p className="sup-next" data-testid="support-next">{t.badgeNext(next.n - count, t.badgeShort[next.k])}</p>
          </>
        ) : <p className="sup-next">{t.badgeTop}</p>}
      </div>
      <div className="bz-actions">
        <button type="button" className="btn btn-primary" onClick={watch} disabled={busy} data-testid="support-watch">
          <span aria-hidden="true">▶</span> {busy ? t.supLoading : t.supBtn}
        </button>
      </div>
      {typeof window !== "undefined" && window.__billing && (
        <div className="sup-paid" data-testid="support-paid">
          <p className="sup-paid-h">{t.supPaidH}</p>
          <div className="sup-tips">
            {IAP_TIPS.map(([id, bonus, fb]) => (
              <button key={id} type="button" className="btn btn-outline" onClick={() => tip(id, bonus)} disabled={!!tipBusy} data-testid={`tip-${id}`}>
                ♥ {prices[id] || fb}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function AccountZone({ acct, sync, onSignIn, onSync, onSignOut, onDelete, supCount = 0 }) {
  const t = useT();
  const lang = useLang();
  const time = (iso) => new Date(iso).toLocaleTimeString(lang === "sr" ? "sr-Latn-RS" : "en-GB", { hour: "2-digit", minute: "2-digit" });
  const status = !acct ? "" : sync.s === "busy" ? t.acctSyncing : sync.s === "err" ? t.acctSyncErr : sync.at ? t.acctSynced(time(sync.at)) : "";
  return (
    <div className="backup-zone acct-zone" data-testid="acct-zone">
      <div className="dz-text">
        <h2 className="bz-h">{t.acctTitle}</h2>
        {acct ? (
          <>
            <p className="acct-who" data-testid="acct-who">{t.acctAs(acct.email || acct.name || "Google")}</p>
            {status && <p className={`dz-p${sync.s === "err" ? " acct-err" : ""}`} data-testid="acct-sync">{status}</p>}
          </>
        ) : (
          <p className="dz-p">{t.acctBody}</p>
        )}
      </div>
      <div className="bz-actions">
        {acct ? (
          <>
            <button type="button" className="btn btn-outline" onClick={onSync} disabled={sync.s === "busy"} data-testid="acct-sync-now">
              <span aria-hidden="true">⟳</span> {t.acctSyncNow}
            </button>
            <button type="button" className="btn btn-outline" onClick={onSignOut} data-testid="acct-signout">{t.acctSignOut}</button>
            <button type="button" className="btn btn-outline acct-del" onClick={onDelete} data-testid="acct-delete">{t.acctDelete}</button>
          </>
        ) : (
          <button type="button" className="btn btn-primary acct-google" onClick={onSignIn} data-testid="acct-signin">
            <span className="g-mark" aria-hidden="true">G</span> {t.acctSignIn}
          </button>
        )}
      </div>
    </div>
  );
}

function ConfirmDeleteAccount({ email, onConfirm, onClose }) {
  const t = useT();
  const first = useRef(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { first.current?.focus(); }, []);
  useEffect(() => {
    const esc = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", esc);
      document.body.style.overflow = prev;
    };
  }, [onClose]);
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && !busy && onClose()}>
      <div className="modal modal-sm" role="alertdialog" aria-modal="true" aria-labelledby="del-h" data-testid="acct-del-dialog">
        <h2 id="del-h" className="modal-h">{t.acctDelTitle}</h2>
        {email && <p className="wipe-p acct-who">{email}</p>}
        <p className="wipe-p wipe-warn">{t.acctDelBody}</p>
        <div className="modal-actions">
          <button ref={first} type="button" className="btn" onClick={onClose} disabled={busy} data-testid="acct-del-no">{t.giveUp}</button>
          <button type="button" className="btn btn-danger" disabled={busy} onClick={async () => { setBusy(true); await onConfirm(); }} data-testid="acct-del-yes">{t.acctDelete}</button>
        </div>
      </div>
    </div>
  );
}

function ImportDialog({ info, onMerge, onReplace, onClose }) {
  const t = useT();
  const lang = useLang();
  const first = useRef(null);

  useEffect(() => { first.current?.focus(); }, []);
  useEffect(() => {
    const esc = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", esc);
      document.body.style.overflow = prev;
    };
  }, [onClose]);

  const d = info.data;
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal modal-sm" role="dialog" aria-modal="true" aria-labelledby="imp-h" data-testid="import-dialog">
        <h2 id="imp-h" className="modal-h">{t.importTitle}</h2>
        <p className="wipe-p">{t.importInfo(Object.keys(d.tracking).length, d.custom.length, info.exported ? fmtDay(info.exported, lang) : "")}</p>
        <p className="wipe-p imp-how">{t.importHow}</p>
        <div className="modal-actions">
          <button ref={first} type="button" className="btn" onClick={onClose} data-testid="import-no">{t.giveUp}</button>
          <button type="button" className="btn btn-danger" onClick={onReplace} data-testid="import-replace">{t.importReplace}</button>
          <button type="button" className="btn btn-primary" onClick={onMerge} data-testid="import-merge">{t.importMerge}</button>
        </div>
      </div>
    </div>
  );
}

function AddRace({ onAdd, onClose }) {
  const t = useT();
  const lang = useLang();
  // Podloga i zemlja namerno nisu unapred izabrane.
  const [f, setF] = useState({ name: "", city: "", date: "", type: "", country: "", reg: "" });
  const [rows, setRows] = useState([{ km: "", gain: "" }]);
  const [err, setErr] = useState({ field: "", row: -1, msg: "" });
  const first = useRef(null);

  useEffect(() => { first.current?.focus(); }, []);
  useEffect(() => {
    const esc = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", esc);
      document.body.style.overflow = prev;
    };
  }, [onClose]);

  const clearErr = () => setErr({ field: "", row: -1, msg: "" });
  const set = (k) => (e) => {
    setF({ ...f, [k]: e.target.value });
    if (err.field === k) clearErr();
  };
  const setRow = (i, key, v) => {
    setRows(rows.map((r, j) => (i === j ? { ...r, [key]: v } : r)));
    if (err.field === "dist") clearErr();
  };
  const addRow = () => setRows([...rows, { km: "", gain: "" }]);
  const dropRow = (i) => {
    setRows(rows.filter((_, j) => j !== i));
    if (err.field === "dist") clearErr();
  };
  const bad = (k) => (err.field === k ? " input-bad" : "");
  const badRow = (i) => (err.field === "dist" && err.row === i ? " input-bad" : "");
  const Msg = ({ k }) =>
    err.field === k ? <p className="err" role="alert" data-testid={`err-${k}`}>{err.msg}</p> : null;

  const submit = () => {
    if (!f.name.trim()) return setErr({ field: "name", row: -1, msg: t.errName });
    if (!/^\d{4}-\d{2}-\d{2}$/.test(f.date)) return setErr({ field: "date", row: -1, msg: t.errDate });
    if (!f.type) return setErr({ field: "type", row: -1, msg: t.errType });
    if (!f.country) return setErr({ field: "country", row: -1, msg: t.errCountry });
    const parsed = [];
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      if (r.km.trim() === "" && r.gain.trim() === "") continue;
      const km = numIn(r.km);
      if (!(km > 0 && km <= 500))
        return setErr({ field: "dist", row: i, msg: t.errKm(i + 1) });
      const gain = r.gain.trim() === "" ? 0 : parseInt(r.gain, 10);
      if (!(gain >= 0 && gain <= 20000))
        return setErr({ field: "dist", row: i, msg: t.errGain(i + 1) });
      parsed.push({ km, gain });
    }
    if (!parsed.length) return setErr({ field: "dist", row: 0, msg: t.errOneLeg });
    const reg = f.reg.trim();
    if (reg && !URL_RE.test(reg)) return setErr({ field: "reg", row: -1, msg: t.errUrl });
    parsed.sort((a, b) => b.km - a.km);
    onAdd({
      id: `mine-${Date.now()}`,
      name: f.name.trim(),
      city: f.city.trim() || "—",
      country: f.country,
      type: f.type,
      date: f.date,
      distances: parsed,
      ...(reg ? { reg } : {}),
    });
  };

  const footer = (
    <>
      <button type="button" className="btn btn-outline" onClick={onClose}>{t.cancel}</button>
      <button type="button" className="btn btn-primary" onClick={submit} data-testid="add-submit">{t.submitAdd}</button>
    </>
  );

  return (
    <FormSheet titleId="add-h" title={t.addTitle} onClose={onClose} onSubmit={submit} footer={footer} testid="add-dialog">
      <p className="req-note">{t.reqNote}</p>
      <div className="grid2">
        <div className="fld fld-wide">
          <label className="lab" htmlFor="a-name">{t.name} <Req /></label>
          <input ref={first} id="a-name" className={`input${bad("name")}`} aria-invalid={err.field === "name"} aria-required="true" enterKeyHint="next" value={f.name} onChange={set("name")} placeholder={t.phName} data-testid="add-name" />
          <Msg k="name" />
        </div>
        <div className="fld">
          <label className="lab" htmlFor="a-city">{t.place}</label>
          <input id="a-city" className="input" enterKeyHint="next" value={f.city} onChange={set("city")} placeholder={t.phCity} />
        </div>
        <div className="fld">
          <label className="lab" htmlFor="a-date">{t.date} <Req /></label>
          <DateField id="a-date" value={f.date} onChange={set("date")} bad={err.field === "date"} testid="add-date" />
          <Msg k="date" />
        </div>
        <div className="fld">
          <label className="lab" htmlFor="a-type">{t.surface} <Req /></label>
          <select id="a-type" className={`input${bad("type")}${f.type ? "" : " select-empty"}`} aria-invalid={err.field === "type"} aria-required="true" value={f.type} onChange={set("type")} data-testid="add-type">
            <option value="" disabled>{t.pick}</option>
            <option value="trail">{t.surfaceTrail}</option>
            <option value="city">{t.surfaceCity}</option>
          </select>
          <Msg k="type" />
        </div>
        <div className="fld">
          <label className="lab" htmlFor="a-country">{t.country} <Req /></label>
          <select id="a-country" className={`input${bad("country")}${f.country ? "" : " select-empty"}`} aria-invalid={err.field === "country"} aria-required="true" value={f.country} onChange={set("country")} data-testid="add-country">
            <option value="" disabled>{t.pick}</option>
            <optgroup label={t.region}>
              {["RS", "BA", "ME", "HR", "MK", "SI"].map((k) => (
                <option key={k} value={k}>{countryName(k, lang)}</option>
              ))}
            </optgroup>
            <optgroup label={t.restOfEurope}>
              {allCountryCodes()
                .filter((k) => !["RS", "BA", "ME", "HR", "MK", "SI"].includes(k))
                .map((k) => [k, countryName(k, lang)])
                .sort((a, b) => a[1].localeCompare(b[1], lang))
                .map(([k, v]) => (
                  <option key={k} value={k}>{v}</option>
                ))}
            </optgroup>
          </select>
          <Msg k="country" />
        </div>
        <div className="fld fld-wide">
          <label className="lab" htmlFor="a-reg">{t.regLink}</label>
          <input id="a-reg" className={`input${bad("reg")}`} aria-invalid={err.field === "reg"} type="url" inputMode="url" enterKeyHint="next" autoComplete="off" value={f.reg} onChange={set("reg")} placeholder="https://…" aria-describedby="a-reg-hint" data-testid="add-reg" />
          <span id="a-reg-hint" className="hint">{t.regHint}</span>
          <Msg k="reg" />
        </div>
      </div>

      <LegRows rows={rows} setRow={setRow} addRow={addRow} dropRow={dropRow} badRow={badRow} prefix="add" />
      <Msg k="dist" />
    </FormSheet>
  );
}

/* --------------------------- tabovi ------------------------------- */

const HOME_CC_KEY = "trke-home-cc";
// Nedeljno obaveštenje „nove trke u tvojoj zemlji": pamti već viđene trke za izabranu zemlju.
const NEW_RACES_KEY = "trke-nove-u-zemlji";
const NEW_RACES_ID = 2000000001;
function nextSaturday10(now = new Date()) {
  const d = new Date(now); d.setHours(10, 0, 0, 0);
  while (d.getDay() !== 6 || d.getTime() <= now.getTime()) { d.setDate(d.getDate() + 1); d.setHours(10, 0, 0, 0); }
  return d;
}
const kmKey = (km) => String(Math.round(km * 10) / 10);

// Izabrana deonica za „Zanima me”/„Prijavljen”: samo ako trka i dalje ima tu dužinu.
function chosenKm(race, entry) {
  const km = entry && entry.km;
  if (!(km > 0) || !race.distances.length) return null;
  return race.distances.some((d) => Math.abs(d.km - km) < 0.01) ? km : null;
}
const fmtKmL = (k, lang) => Number(Number(k).toFixed(1)).toLocaleString(lang === "sr" ? "sr-Latn-RS" : "en-GB");

// Kratak red trke (početna, statistika): dodir otvara detalje.
function RaceRow({ race, entry, onOpen, sub }) {
  const t = useT();
  const lang = useLang();
  const d = fmtDate(race.date, lang);
  const cc = countryOf(race);
  const status = entry?.status;
  return (
    <button type="button" className="row-race" onClick={() => onOpen(race.id)} data-testid={`row-${race.id}`}>
      <span className="rr-date"><b>{d.day}</b><span>{d.mon}</span></span>
      <span className="rr-tx">
        <b>{race.name}</b>
        <span>{sub || <><span className={`tag tag-${race.type}`}>{race.type === "trail" ? t.tagTrail : t.tagCity}</span> {flagOf(cc)} {race.city}</>}</span>
      </span>
      {status ? <span className={`pill pill-${status}`}>{status === "done" ? "✓" : t[STATUS_KEY[status]]}</span> : <span className="rr-chev" aria-hidden="true">›</span>}
    </button>
  );
}

function MiniCard({ race, onOpen }) {
  const t = useT();
  const lang = useLang();
  const { steepness, tone } = raceLook(race);
  const away = daysUntil(race.date);
  const d = fmtDate(race.date, lang);
  const km = race.distances.map((x) => String(x.km).replace(".", lang === "sr" ? "," : ".")).join(" / ");
  return (
    <button type="button" className="mini" onClick={() => onOpen(race.id)} data-testid={`mini-${race.id}`}>
      <span className="mini-d">{d.day} {d.mon} · {t.inDays(away)}</span>
      <span className="mini-n">{race.name}</span>
      <span className="mini-m"><span className={`tag tag-${race.type}`}>{race.type === "trail" ? t.tagTrail : t.tagCity}</span> {race.city}{km ? ` · ${km} km` : ""}</span>
      <span className="mini-ridge" style={{ color: tone }}><Ridge seed={race.id} steepness={steepness} tone={tone} /></span>
    </button>
  );
}

function SecHead({ children, link, onLink, testid }) {
  return (
    <div className="sec-h">
      <h2>{children}</h2>
      {link && <button type="button" className="sec-link" onClick={onLink} data-testid={testid}>{link}</button>}
    </div>
  );
}


// Početna: trke sa oznakom „Zanima me" kojima se za najviše 7 dana zatvara prijava ili raste kotizacija.
function RegSoonCard({ races, tracking, onOpen }) {
  const t = useT();
  const lang = useLang();
  const list = useMemo(() => races.filter((r) => tracking[r.id]?.status === "interested").map((r) => {
    const ri = regInfo(r); if (!ri) return null;
    const cand = [ri.endIn !== null && ri.endIn <= 7 ? { k: "end", n: ri.endIn, d: ri.end } : null, ri.feeIn !== null && ri.feeIn <= 7 ? { k: "fee", n: ri.feeIn, d: ri.fee } : null].filter(Boolean).sort((a, b) => a.n - b.n);
    return cand.length ? { r, ...cand[0] } : null;
  }).filter(Boolean).sort((a, b) => a.n - b.n), [races, tracking]);
  if (!list.length) return null;
  const x = list[0];
  return (
    <section className="reg-soon" data-testid="reg-soon">
      <p className="reg-soon-k">{x.k === "end" ? t.regSoonH(x.n) : t.feeSoonH(x.n)}</p>
      <h3 className="reg-soon-h">{x.r.name}</h3>
      <RaceMeta race={x.r} />
      <p className="reg-soon-d">{x.k === "end" ? t.regDo(dmLabel(x.d, lang), x.n) : t.feeUpL(dmLabel(x.d, lang))}</p>
      <div className="hc-btns">
        <button type="button" className="btn btn-outline" onClick={() => onOpen(x.r.id)}>{t.details}</button>
        {safeReg(x.r.reg) && <a className="btn btn-primary" href={safeReg(x.r.reg)} target="_blank" rel="noopener noreferrer" data-testid="reg-soon-go">{t.regSignUp}</a>}
      </div>
      {list.length > 1 && <p className="reg-soon-more">{t.regSoonMore(list.length - 1)}: {list.slice(1, 4).map((y) => y.r.name).join(", ")}</p>}
    </section>
  );
}

function HomeTab({ races, tracking, stats, homeCC, setHomeCC, countryChips, onOpen, onFind, onAdd, onStats, countryCount, onNew, newSeen, onFeedback, onShare, chal, onChal, onChalAll, ach, wx, goal, onGoal, chalTease, pub, onToast }) {
  const t = useT();
  const lang = useLang();
  const next = stats.upcoming;
  const anyMarks = Object.keys(tracking).length > 0;

  const soon = useMemo(() => races.filter((r) => countryOf(r) === homeCC && daysUntil(r.date) >= 0).slice(0, 10), [races, homeCC]);
  const weekend = useMemo(() => {
    const now = new Date();
    const dow = now.getDay(); // 0 = nedelja
    const toSun = dow === 0 ? 0 : 7 - dow;
    return races.filter((r) => {
      const a = daysUntil(r.date);
      if (a < 0 || a > toSun) return false;
      const wd = parseDate(r.date).getDay();
      return (wd === 0 || wd === 5 || wd === 6) && countryOf(r) === homeCC;
    }).slice(0, 6);
  }, [races, homeCC]);
  const mine = useMemo(
    () => races.filter((r) => ["interested", "registered"].includes(tracking[r.id]?.status) && daysUntil(r.date) >= 0 && r.id !== next?.id),
    [races, tracking, next]
  );
  // Rekord na izabranoj (ili najdužoj) deonici sledeće trke, ako postoji.
  let pb = null;
  const nextKm = next && next.distances.length ? (chosenKm(next, tracking[next.id]) || Math.max(...next.distances.map((x) => x.km))) : 0;
  if (nextKm) {
    const km = kmKey(nextKm);
    for (const e of Object.values(tracking)) if (e.result && kmKey(e.result.km) === km && (!pb || e.result.secs < pb)) pb = e.result.secs;
  }

  return (
    <div className="tab-pane" data-testid="tab-home-pane">
      {next ? (
        <section className="hero-card" data-testid="next-race">
          <p className="hc-lbl">{t.nextLbl}</p>
          <h2 className="hc-name">{next.name}</h2>
          <RaceMeta race={next} />
          <div className="hc-count">
            <div><b>{daysUntil(next.date)}</b><span>{t.daysToStart(daysUntil(next.date))}</span></div>
            {nextKm > 0 && <div><b>{fmtKmL(nextKm, lang)}</b><span>km</span></div>}
            {pb && <div><b>{fmtSecs(pb)}</b><span>{t.yourPb}</span></div>}
          </div>
          <WeatherLine w={wx} />
          <div className="hc-btns">
            <button type="button" className="btn btn-outline" onClick={() => onOpen(next.id)}>{t.details}</button>
            {safeReg(next.reg) && <a className="btn btn-primary reg-link" href={safeReg(next.reg)} target="_blank" rel="noopener noreferrer">{t.signUp}</a>}
            <button type="button" className="btn btn-outline share-icon-btn" onClick={() => onShare(raceShareCard(next, tracking[next.id], t, lang))} aria-label={t.share} title={t.share} data-testid="share-next">
              <ShareIco />
            </button>
          </div>
        </section>
      ) : (
        <section className="hero-card hero-card-plain" data-testid="welcome">
          <p className="hc-lbl">{anyMarks ? t.noNextLbl : t.welcomeLbl}</p>
          <h2 className="hc-name">{anyMarks ? t.noNextH : t.welcomeH}</h2>
          <p className="hc-p">{anyMarks ? t.noNextP : t.welcomeP(races.length, countryCount)}</p>
          <div className="hc-btns">
            <button type="button" className="btn btn-primary" onClick={onFind} data-testid="find-race">{t.findRace}</button>
            <button type="button" className="btn btn-outline" onClick={onAdd}>{t.addOwn}</button>
          </div>
        </section>
      )}

      <RegSoonCard races={races} tracking={tracking} onOpen={onOpen} />

      {goal && <HomeGoalCard g={goal} onEdit={onGoal} />}

      {pub && <HomePubResult pub={pub} />}

      {pub && <HomePubChal pub={pub} onSignIn={chalTease} onToast={onToast} />}

      {chalTease && !pub && <HomeChalTease onSignIn={chalTease} />}

      {ach && <HomeAchCard ach={ach} onOpen={onChal} />}

      {chal && chal.list.length > 0 && (
        <section data-testid="home-chal">
          <SecHead link={t.chalAll} onLink={onChalAll || onChal}>{t.chalHomeH}</SecHead>
          <div className="home-chal">{chal.list.slice(0, 2).map((c) => <ChalSafe key={c.code}><ChallengeCard c={c} uid={chal.uid} /></ChalSafe>)}
            {chal.list.length > 2 && <button type="button" className="home-chal-more" onClick={onChalAll || onChal} data-testid="home-chal-more">{t.chalMore(chal.list.length - 2)} →</button>}</div>
        </section>
      )}

      <section>
        <div className="sec-h">
          <h2 className="sec-cc">
            {t.soonIn}{" "}
            <span className="cc-pick">
              {flagOf(homeCC)} {countryShort(homeCC, lang)} ▾
              <select aria-label={t.homeCountry} value={homeCC} onChange={(e) => setHomeCC(e.target.value)} data-testid="home-cc">
                {countryChips.map((cc) => <option key={cc} value={cc}>{countryShort(cc, lang)}</option>)}
              </select>
            </span>
          </h2>
          <button type="button" className="sec-link" onClick={() => onFind(homeCC)} data-testid="home-all">{t.allRaces}</button>
        </div>
        {soon.length ? (
          <div className="carousel">{soon.map((r) => <MiniCard key={r.id} race={r} onOpen={onOpen} />)}</div>
        ) : (
          <p className="hint">{t.noSoon}</p>
        )}
      </section>

      {weekend.length > 0 && (
        <section>
          <SecHead>{t.weekend}</SecHead>
          <div className="rows-list">{weekend.map((r) => <RaceRow key={r.id} race={r} entry={tracking[r.id]} onOpen={onOpen} />)}</div>
        </section>
      )}

      {anyMarks && (
        <section>
          <SecHead link={t.statsLink} onLink={onStats}>{t.seasonH(new Date().getFullYear())}</SecHead>
          <div className="stats">
            <Stat label={t.statDone} value={stats.km} unit="km" sub={t.statRaces(stats.done)} />
            <Stat label={t.statReg} value={stats.reg} />
            <Stat label={t.statGain} value={stats.gain} unit="m" />
          </div>
        </section>
      )}

      {mine.length > 0 && (
        <section>
          <SecHead>{t.yourRaces(mine.length)}</SecHead>
          <div className="rows-list">
            {mine.slice(0, 8).map((r) => (
              <RaceRow key={r.id} race={r} entry={tracking[r.id]} onOpen={onOpen}
                sub={<>{flagOf(countryOf(r))} {r.city} · {t.inDays(daysUntil(r.date))}{chosenKm(r, tracking[r.id]) ? ` · ${fmtKmL(chosenKm(r, tracking[r.id]), lang)} km` : ""}</>} />
            ))}
          </div>
        </section>
      )}
      <button type="button" className="new-row" onClick={onNew} data-testid="open-new">
        <span className="new-row-ico" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="22" height="22"><path d="M12 3l1.8 4.9L19 9.7l-4.2 2.9L16 18l-4-3-4 3 1.2-5.4L5 9.7l5.2-1.8z" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinejoin="round" /></svg>
        </span>
        <span className="new-row-tx"><b>{t.newH}</b><span>{t.newSub}</span></span>
        {!newSeen && <span className="pill new-badge">{t.newBadge}</span>}
        <span className="rr-chev" aria-hidden="true">›</span>
      </button>
    </div>
  );
}

const PR_DISTS = [5, 10, 21.0975, 42.195];
function StatsTab({ races, tracking, onOpen, onFind, onShare, compare, children }) {
  const t = useT();
  const lang = useLang();
  const byId = useMemo(() => new Map(races.map((r) => [r.id, r])), [races]);
  const all = useMemo(() => {
    const out = [];
    for (const [id, e] of Object.entries(tracking)) {
      const r = byId.get(id);
      if (r && e.result) out.push({ race: r, res: e.result });
    }
    return out.sort((a, b) => b.race.date.localeCompare(a.race.date));
  }, [tracking, byId]);
  const years = [...new Set(all.map((x) => x.race.date.slice(0, 4)))].sort().reverse();
  const thisYear = String(new Date().getFullYear());
  const [period, setPeriod] = useState(years.includes(thisYear) || !years.length ? thisYear : years[0]);
  const list = period === "all" ? all : all.filter((x) => x.race.date.startsWith(period));

  const km = list.reduce((a, x) => a + x.res.km, 0);
  const gain = list.reduce((a, x) => a + (x.res.gain || 0), 0);
  const secs = list.reduce((a, x) => a + x.res.secs, 0);
  const hrs = `${Math.floor(secs / 3600)}:${String(Math.floor((secs % 3600) / 60)).padStart(2, "0")}`;

  // Grafikon: po mesecima za jednu godinu, po godinama za „Ukupno".
  const bars = useMemo(() => {
    if (period === "all") {
      const ys = [...years].reverse();
      return ys.map((y) => ({ k: y, label: y, v: all.filter((x) => x.race.date.startsWith(y)).reduce((a, x) => a + x.res.km, 0) }));
    }
    return MONTHS[lang].map((m, i) => ({ k: m, label: m, v: list.filter((x) => Number(x.race.date.slice(5, 7)) === i + 1).reduce((a, x) => a + x.res.km, 0) }));
  }, [period, list, all, years, lang]);
  const maxBar = Math.max(1, ...bars.map((b) => b.v));

  // Lični rekordi samo za standardne distance: 5 km, 10 km, polumaraton i maraton.
  const prs = useMemo(() => {
    const best = new Map();
    for (const x of all) {
      const d = PR_DISTS.find((v) => Math.abs(x.res.km - v) <= v * 0.02);
      if (!d) continue;
      const k = String(d);
      if (!best.has(k) || x.res.secs < best.get(k).res.secs) best.set(k, x);
    }
    return [...best.values()].sort((a, b) => a.res.km - b.res.km);
  }, [all]);


  return (
    <div className="tab-pane" data-testid="tab-stats-pane">
      {all.length === 0 ? (
        <section className="hero-card hero-card-plain">
          <h2 className="hc-name">{t.tabStats}</h2>
          <p className="hc-p">{t.statsEmpty}</p>
          <div className="hc-btns"><button type="button" className="btn btn-primary" onClick={() => onFind()}>{t.findRace}</button></div>
        </section>
      ) : (
        <>
          <div className="seg seg-wide" role="group">
            {[...years.slice(0, 2), "all"].map((y) => (
              <button key={y} type="button" className="seg-btn" aria-pressed={period === y} onClick={() => setPeriod(y)} data-testid={`period-${y}`}>
                {y === "all" ? t.total : y}
              </button>
            ))}
          </div>
          {period !== "all" && list.length > 0 && (
            <section className="hero-card hero-card-plain year-card" data-testid="year-card">
              <h2 className="hc-name">{t.yearH(period)}</h2>
              <p className="hc-p">{t.yearP}</p>
              <div className="hc-btns">
                <button type="button" className="btn btn-primary" data-testid="share-year" onClick={() => onShare(yearShareCard(period, list, t, lang))}>
                  <ShareIco /> {t.yearBtn}
                </button>
              </div>
            </section>
          )}
          <section>
            <SecHead link={<><ShareIco /> {t.share}</>} testid="share-stats" onLink={() => onShare({
              kind: "stats", file: "moje-trke-statistika.png",
              title: period === "all" ? t.shareAll : t.shareSeason(period),
              km: Math.round(km), races: list.length, gain, hrs, prsTitle: t.prsH,
              prs: prs.slice().sort((a, b) => b.res.km - a.res.km).slice(0, 3).map((x) => ({ time: fmtSecs(x.res.secs), km: `${Number(x.res.km.toFixed(1)).toLocaleString(lang === "sr" ? "sr-Latn-RS" : "en-GB")} km`, pace: pace(x.res.secs, x.res.km) })),
              text: t.shareTextStats(period === "all" ? t.shareAll : t.shareSeason(period), Math.round(km), list.length),
            })}>{period === "all" ? t.total : t.season(period)}</SecHead>
            <div className="stats" data-testid="season-stats">
              <Stat label={t.statKm} value={Math.round(km)} unit="km" sub={t.statRaces(list.length)} />
              <Stat label={t.statGain} value={gain} unit="m" />
              <Stat label={t.onCourse} value={hrs} unit="h" />
            </div>
          </section>
          <section>
            <SecHead>{period === "all" ? t.kmByYear : t.kmByMonth}</SecHead>
            <div className="chart" role="img" aria-label={bars.map((b) => `${b.label} ${Math.round(b.v)} km`).join(", ")}>
              {bars.map((b) => (
                <div key={b.k} className="bar">
                  {b.v > 0 && <em>{Math.round(b.v)}</em>}
                  <i style={{ height: `${(b.v / maxBar) * 100}%` }} />
                  <span>{b.label}</span>
                </div>
              ))}
            </div>
          </section>
          <section>
            <SecHead>{t.cmpH}</SecHead>
            {compare}
          </section>
          <section>
            <SecHead>{t.finishedH(list.length)}</SecHead>
            <div className="rows-list">
              {list.map((x) => (
                <RaceRow key={x.race.id} race={x.race} entry={tracking[x.race.id]} onOpen={onOpen}
                  sub={<>{x.res.km} km · {fmtSecs(x.res.secs)}{x.res.place ? ` · ${t.placeShort(x.res.place)}` : ""}</>} />
              ))}
            </div>
          </section>
          {prs.length > 0 && (
          <section>
            <SecHead>{t.prsH}</SecHead>
            <div className="pr-box" data-testid="prs">
              {prs.map((x) => (
                <button key={kmKey(x.res.km)} type="button" className="pr-row" onClick={() => onOpen(x.race.id)}>
                  <span><b>{fmtSecs(x.res.secs)}</b><span>{x.res.km} km · {x.race.name}</span></span>
                  <span className="pr-pace">{pace(x.res.secs, x.res.km)}</span>
                </button>
              ))}
            </div>
          </section>
          )}
        </>
      )}
      {children && (
        <section>
          <SecHead>{t.dataH}</SecHead>
          {children}
        </section>
      )}
    </div>
  );
}

/* ------------------------------- profil ------------------------------- */

const PHOTO_KEY = "trke-profil-slika";

// Slika profila: izreže se na kvadrat i smanji na 256×256 (JPEG), pa se čuva lokalno.
function shrinkPhoto(file) {
  return new Promise((ok, no) => {
    const rd = new FileReader();
    rd.onerror = no;
    rd.onload = () => {
      const img = new Image();
      img.onerror = no;
      img.onload = () => {
        const S = 256, side = Math.min(img.width, img.height);
        const c = document.createElement("canvas"); c.width = S; c.height = S;
        c.getContext("2d").drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, S, S);
        ok(c.toDataURL("image/jpeg", 0.85));
      };
      img.src = rd.result;
    };
    rd.readAsDataURL(file);
  });
}

/* --------------------------- dostignuća --------------------------- */

const ACH_KEY = "trke-dost-1";
const ACH_TIERS = { km: [50, 200, 500], races: [5, 15, 30], gain: [1000, 5000, 10000] };
const ACH_ICON = {
  mtn: <path d="M2 20l7-12 4 6 3-4 6 10z" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />,
  globe: <g fill="none" stroke="currentColor"><circle cx="12" cy="12" r="9" strokeWidth="2" /><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18" strokeWidth="1.6" /></g>,
  mix: <g><path d="M4 7h16M4 12h16M4 17h16" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /><circle cx="8" cy="7" r="2" fill="currentColor" /><circle cx="15" cy="12" r="2" fill="currentColor" /><circle cx="10" cy="17" r="2" fill="currentColor" /></g>,
  bolt: <path d="M13 2L4 14h7l-1 8 9-12h-7z" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />,
  cup: <path d="M7 4h10v5a5 5 0 01-10 0zM7 6H4a3 3 0 003 4M17 6h3a3 3 0 01-3 4M12 14v4M8 20h8" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />,
  cal: <g fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><rect x="3" y="5" width="18" height="16" rx="3" /><path d="M3 10h18M8 3v4M16 3v4M8 15l3 3 5-6" /></g>,
};

function computeAch(races, tracking, chalWins, kept) {
  const byId = new Map(races.map((r) => [r.id, r]));
  const done = [];
  let planned = 0;
  for (const [id, e] of Object.entries(tracking || {})) {
    if (!e) continue;
    if (e.status === "registered" || e.status === "done") planned++;
    if (e.status === "done" && e.result && e.result.km > 0) done.push({ r: byId.get(id), res: e.result });
  }
  const maxKm = done.reduce((a, d) => Math.max(a, d.res.km), 0);
  const countries = new Set(done.filter((d) => d.r).map((d) => countryOf(d.r)));
  const types = new Set(done.filter((d) => d.r).map((d) => (d.r.type === "trail" ? "trail" : "city")));
  const goat = done.some((d) => d.r && d.r.type === "trail" && (d.res.gain || 0) >= 1000);
  // Novi rekord: na istoj deonici kasnija trka je brža od svih ranijih.
  let pb = false;
  const groups = {};
  for (const d of done) if (d.res.secs > 0) (groups[kmKey(d.res.km)] = groups[kmKey(d.res.km)] || []).push(d);
  for (const g of Object.values(groups)) {
    g.sort((a, b) => ((a.r && a.r.date) || "").localeCompare((b.r && b.r.date) || ""));
    let best = Infinity;
    g.forEach((d, i) => { if (i > 0 && d.res.secs < best) pb = true; best = Math.min(best, d.res.secs); });
  }
  const B = (id, med, ok, gold, prog) => ({ id, med, ok: !!ok || kept.has(id), gold, prog });
  const items = [
    B("first", "1", done.length >= 1, false, [Math.min(done.length, 1), 1]),
    B("k5", "5K", maxKm >= 4.95, false, [maxKm >= 4.95 ? 1 : 0, 1]),
    B("k10", "10K", maxKm >= 9.95, false, [maxKm >= 9.95 ? 1 : 0, 1]),
    B("half", "21", maxKm >= 21, true, [maxKm >= 21 ? 1 : 0, 1]),
    B("full", "42", maxKm >= 42, true, [maxKm >= 42 ? 1 : 0, 1]),
    B("ultra", "UL", maxKm > 42.5, true, [maxKm > 42.5 ? 1 : 0, 1]),
    B("goat", "mtn", goat, true, [goat ? 1 : 0, 1]),
    B("trav", "globe", countries.size >= 3, false, [Math.min(countries.size, 3), 3]),
    B("both", "mix", types.size >= 2, false, [Math.min(types.size, 2), 2]),
    B("pb", "bolt", pb, true, [pb ? 1 : 0, 1]),
    B("chal", "cup", chalWins > 0, false, [chalWins > 0 ? 1 : 0, 1]),
    B("plan", "cal", planned >= 5, false, [Math.min(planned, 5), 5]),
  ];
  const y = String(new Date().getFullYear());
  const cur = {
    km: Math.round(done.reduce((a, d) => a + (d.r && d.r.date.startsWith(y) ? d.res.km : 0), 0)),
    races: done.length,
    gain: Math.round(done.reduce((a, d) => a + (d.res.gain || 0), 0)),
  };
  const tiers = Object.keys(ACH_TIERS).map((k) => {
    const L = ACH_TIERS[k];
    const lv = L.filter((v) => cur[k] >= v).length;
    return { id: k, cur: cur[k], lv, next: L[lv] || null, key: (k === "km" ? "km" + y : k) + "-" + lv };
  });
  const count = items.filter((b) => b.ok).length + tiers.filter((x) => x.lv > 0).length;
  return { items, tiers, count, total: items.length + tiers.length };
}

function achUnlockedIds(a) {
  return [...a.items.filter((b) => b.ok).map((b) => b.id), ...a.tiers.filter((x) => x.lv > 0).map((x) => x.key)];
}

function useAchievements(races, tracking, chalWins) {
  const [seen, setSeen] = useState(() => { try { const v = localStorage.getItem(ACH_KEY); return v ? new Set(JSON.parse(v)) : null; } catch { return null; } });
  const [pop, setPop] = useState(null);
  const kept = useMemo(() => new Set(seen && seen.has("chal") ? ["chal"] : []), [seen]);
  const ach = useMemo(() => computeAch(races, tracking, chalWins || 0, kept), [races, tracking, chalWins, kept]);
  useEffect(() => {
    if (!races.length) return;
    const ids = achUnlockedIds(ach);
    const save = (set) => { try { localStorage.setItem(ACH_KEY, JSON.stringify([...set])); } catch {} setSeen(set); };
    if (!seen) { save(new Set(ids)); return; }
    const fresh = ids.filter((id) => !seen.has(id));
    if (!fresh.length) return;
    const it = ach.items.find((b) => fresh.includes(b.id));
    const tr = ach.tiers.find((x) => fresh.includes(x.key));
    setPop(it ? { kind: "b", id: it.id } : tr ? { kind: "t", id: tr.id, lv: tr.lv } : null);
    save(new Set([...seen, ...ids]));
  }, [ach, races.length]); // eslint-disable-line react-hooks/exhaustive-deps
  return { ach, pop, closePop: () => setPop(null) };
}

function AchMed({ v, cls = "", lv }) {
  const t = useT();
  return (
    <span className={`ach-med ${cls}`} aria-hidden="true">
      {ACH_ICON[v] ? <svg viewBox="0 0 24 24">{ACH_ICON[v]}</svg> : <b>{v}</b>}
      {lv ? <i className="ach-lvtag">{t.achLvN[lv - 1]}</i> : null}
    </span>
  );
}
const ACH_TIER_MED = { km: "KM", races: "#", gain: "↑" };
const achTierCls = (lv) => ["lock", "bronze", "silver", "gold"][lv] || "lock";

function achTierLine(t, x, lang) {
  const loc = lang === "sr" ? "sr-Latn-RS" : "en-GB";
  if (!x.next) return t.achMax;
  return t.achTierTxt(x.cur.toLocaleString(loc), x.next.toLocaleString(loc), t.achUnit[x.id], (x.next - x.cur).toLocaleString(loc), t.achLvTo[x.lv]);
}

function AchDetail({ title, med, name, desc, prog, line, onClose, children }) {
  const t = useT();
  const ref = useRef(null);
  useEffect(() => {
    ref.current?.focus();
    const esc = (e) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onClose]);
  return (
    <div className="overlay ach-ov" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="ach-pop" role="dialog" aria-modal="true" aria-label={name} tabIndex={-1} ref={ref} data-testid="ach-pop">
        <p className="ach-kick">{title}</p>
        {med}
        <h3 className="ach-pop-h">{name}</h3>
        <p className="ach-pop-p">{desc}</p>
        {prog && <span className="ach-pop-bar"><i style={{ width: `${Math.round((prog[0] / prog[1]) * 100)}%` }} /></span>}
        {line && <p className="ach-pop-meta">{line}</p>}
        {children || <div className="ach-acts ach-acts-1"><button type="button" className="btn btn-outline" onClick={onClose}>{t.close}</button></div>}
      </div>
    </div>
  );
}

function AchZone({ ach, onToast }) {
  const t = useT();
  const lang = useLang();
  const [open, setOpen] = useState(null);
  const b = open && open.kind === "b" ? ach.items.find((x) => x.id === open.id) : null;
  const x = open && open.kind === "t" ? ach.tiers.find((y) => y.id === open.id) : null;
  const gridRef = useRef(null);
  // Na uskim ekranima (ili uz veća slova u podešavanjima telefona) jedna reč ne sme da se prelomi u dva reda:
  // svim nazivima se zajedno smanji slovo tek toliko da najduža reč stane u svoju ćeliju.
  useEffect(() => {
    const g = gridRef.current;
    if (!g || typeof ResizeObserver === "undefined") return undefined;
    let raf = 0;
    const fit = () => {
      const ns = [...g.querySelectorAll(".ach-n")];
      if (!ns.length) return;
      ns.forEach((n) => { n.style.fontSize = ""; });
      const base = parseFloat(getComputedStyle(ns[0]).fontSize) || 12.5;
      const probe = document.createElement("span");
      probe.className = "ach-n";
      probe.style.cssText = "position:absolute;visibility:hidden;white-space:nowrap;left:-9999px;top:0";
      g.appendChild(probe);
      let k = 1;
      for (const n of ns) {
        const cell = n.parentElement.clientWidth;
        if (!cell) continue;
        probe.style.fontWeight = getComputedStyle(n).fontWeight;
        for (const w of n.textContent.split(/\s+/)) {
          if (!w) continue;
          probe.textContent = w;
          const pw = probe.getBoundingClientRect().width;
          if (pw > cell) k = Math.min(k, (cell - 1) / pw);
        }
      }
      probe.remove();
      if (k < 1) {
        const fs = Math.max(8, Math.floor(base * k * 10) / 10);
        ns.forEach((n) => { n.style.fontSize = fs + "px"; });
      }
    };
    const ro = new ResizeObserver(() => { cancelAnimationFrame(raf); raf = requestAnimationFrame(fit); });
    ro.observe(g);
    fit();
    return () => { ro.disconnect(); cancelAnimationFrame(raf); };
  }, [lang]);
  return (
    <div className="backup-zone ach-zone" data-testid="ach-zone">
      <div className="ach-head"><h2 className="bz-h">{t.achH}</h2><span className="ach-count" data-testid="ach-count">{ach.count} / {ach.total}</span></div>
      <p className="ach-sub">{t.achP}</p>
      <div className="ach-grid" ref={gridRef}>
        {ach.items.map((it) => (
          <button key={it.id} type="button" className={`ach${it.ok ? "" : " off"}`} onClick={() => setOpen({ kind: "b", id: it.id })} data-testid={`ach-${it.id}`}>
            <AchMed v={it.med} cls={it.ok ? (it.gold ? "gold" : "teal") : "lock"} />
            <span className="ach-n">{t.achN[it.id]}</span>
            {!it.ok && it.prog[1] > 1 && <><span className="ach-p"><i style={{ width: `${Math.round((it.prog[0] / it.prog[1]) * 100)}%` }} /></span><span className="ach-pt">{it.prog[0]}/{it.prog[1]}</span></>}
          </button>
        ))}
      </div>
      <p className="ach-sec">{t.achLv}</p>
      {ach.tiers.map((y) => (
        <button key={y.id} type="button" className="ach-tier" onClick={() => setOpen({ kind: "t", id: y.id })} data-testid={`ach-t-${y.id}`}>
          <AchMed v={ACH_TIER_MED[y.id]} cls={achTierCls(y.lv)} />
          <span className="ach-tier-b">
            <span className="ach-t1">{t.achN[y.id]}{y.lv > 0 && <em>{t.achLvN[y.lv - 1]}</em>}</span>
            <span className="ach-bar"><i style={{ width: `${y.next ? Math.round((y.cur / y.next) * 100) : 100}%` }} /></span>
            <span className="ach-t2">{achTierLine(t, y, lang)}</span>
          </span>
        </button>
      ))}
      {b && <AchDetail title={b.ok ? t.achGot : t.achOne} med={<AchMed v={b.med} cls={`big ${b.ok ? (b.gold ? "gold" : "teal") : "lock"}`} />} name={t.achN[b.id]} desc={t.achD[b.id]}
        prog={!b.ok && b.prog[1] > 1 ? b.prog : null} line={!b.ok && b.prog[1] > 1 ? `${b.prog[0]} / ${b.prog[1]}` : ""} onClose={() => setOpen(null)} />}
      {x && <AchDetail title={x.lv > 0 ? `${t.achOne} · ${t.achLvN[x.lv - 1]}` : t.achOne} med={<AchMed v={ACH_TIER_MED[x.id]} cls={`big ${achTierCls(x.lv)}`} />} name={t.achN[x.id]} desc={t.achD[x.id]}
        prog={x.next ? [x.cur, x.next] : null} line={achTierLine(t, x, lang)} onClose={() => setOpen(null)} />}
    </div>
  );
}

function AchPopup({ item, ach, onClose, onToast }) {
  const t = useT();
  const lang = useLang();
  const isB = item.kind === "b";
  const b = isB ? ach.items.find((x) => x.id === item.id) : null;
  const x = !isB ? ach.tiers.find((y) => y.id === item.id) : null;
  if (!b && !x) return null;
  const name = isB ? t.achN[b.id] : `${t.achN[x.id]} · ${t.achLvN[item.lv - 1]}`;
  const nextB = isB ? ach.items.find((y) => !y.ok) : null;
  const share = async () => {
    try { const r = await shareText(`${t.achShareTxt(name)}\n${PLAY_URL}`); if (r === "copied") onToast("toastAchCopied"); } catch {}
    onClose();
  };
  return (
    <AchDetail title={t.achNew} med={isB ? <AchMed v={b.med} cls={`big ${b.gold ? "gold" : "teal"}`} /> : <AchMed v={ACH_TIER_MED[x.id]} cls={`big ${achTierCls(item.lv)}`} />}
      name={name} desc={isB ? t.achD[b.id] : achTierLine(t, x, lang)} onClose={onClose}>
      <div className="ach-acts">
        <button type="button" className="btn btn-outline" onClick={onClose} data-testid="ach-pop-close">{t.close}</button>
        <button type="button" className="btn btn-primary" onClick={share} data-testid="ach-pop-share">{t.share}</button>
      </div>
      {nextB && <p className="ach-next">{t.achNext} <b>{t.achN[nextB.id]}</b> — {t.achD[nextB.id]}</p>}
    </AchDetail>
  );
}

function HomeAchCard({ ach, onOpen }) {
  const t = useT();
  const lang = useLang();
  const cand = ach.tiers.filter((x) => x.next && x.cur > 0).sort((a, b) => b.cur / b.next - a.cur / a.next)[0];
  if (!cand) return null;
  return (
    <button type="button" className="home-ach" onClick={onOpen} data-testid="home-ach">
      <AchMed v={ACH_TIER_MED[cand.id]} cls={achTierCls(cand.lv + 1)} />
      <span className="home-ach-b">
        <span className="home-ach-l">{t.achHome}</span>
        <span className="home-ach-n">{t.achN[cand.id]} · {t.achLvN[cand.lv]}</span>
        <span className="ach-bar"><i style={{ width: `${Math.round((cand.cur / cand.next) * 100)}%` }} /></span>
        <span className="ach-t2">{achTierLine(t, cand, lang)}</span>
      </span>
    </button>
  );
}


/* ------------------------------- Mapa trka ------------------------------- */
// Sopstvena mapa bez servera sa pločicama: obrisi kopna iz data/mapa.js (Mercator) i krugovi
// sa brojem trka. Trke su grupisane po mreži od ~56 px na ekranu, pa se pri uvećanju razdvajaju.
const VIEW_KEY = "trke-prikaz-1";
const mercX = (lon) => ((lon + 180) / 360) * MAP_S;
const mercY = (lat) => { const l = Math.max(-80, Math.min(84, lat)); return ((1 - Math.log(Math.tan(Math.PI / 4 + (l * Math.PI) / 360)) / Math.PI) / 2) * MAP_S; };
const hasGeo = (r) => Array.isArray(r.geo) && r.geo.length === 2 && isFinite(r.geo[0]) && isFinite(r.geo[1]) && Math.abs(r.geo[0]) <= 90 && Math.abs(r.geo[1]) <= 180;
const MAP_ZMIN = 0.25, MAP_ZMAX = 2400;
// Podloga mape: OpenStreetMap pločice (© OpenStreetMap saradnici). Bez interneta ostaje ugrađena mapa ispod.
const MAP_TILE_URL = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
function mapTiles(v, w, h) {
  if (!v) return { L: 0, list: [] };
  const world = MAP_S * v.z;
  const L = Math.max(1, Math.min(18, Math.round(Math.log2(world / 256))));
  const n = 2 ** L, ts = world / n;
  const left = v.cx * v.z - w / 2, top = v.cy * v.z - h / 2;
  const x0 = Math.floor(left / ts), x1 = Math.floor((left + w) / ts);
  const y0 = Math.max(0, Math.floor(top / ts)), y1 = Math.min(n - 1, Math.floor((top + h) / ts));
  const list = [];
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const xx = ((x % n) + n) % n;
    list.push({ key: `${L}/${x}/${y}`, id: `${L}/${xx}/${y}`, src: MAP_TILE_URL.replace("{z}", L).replace("{x}", xx).replace("{y}", y), l: x * ts - left, t: y * ts - top, s: ts });
  }
  return { L, list: list.length > 120 ? [] : list };
}
function mapFit(pts, w, h) {
  if (!pts.length) return { cx: mercX(15), cy: mercY(48), z: Math.max(MAP_ZMIN, w / 90) };
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const [x, y] of pts) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  const pad = 1.25, dw = Math.max(x1 - x0, 1.2), dh = Math.max(y1 - y0, 1.2);
  const z = Math.max(MAP_ZMIN, Math.min(MAP_ZMAX / 4, Math.min(w / (dw * pad), h / (dh * pad))));
  return { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, z };
}
function RaceMap({ races, tracking, homeCC, onOpen, near }) {
  const t = useT();
  const lang = useLang();
  const box = useRef(null);
  const [size, setSize] = useState({ w: 360, h: 460 });
  const [v, setV] = useState(null);
  const layer = useRef(null);
  const live = useRef(null); // pogled tokom pokreta (bez ponovnog crtanja mape), upisuje se na kraju
  const commitT = useRef(0);
  const showLive = (n) => {
    const o = vr.current; if (!o || !layer.current) return;
    live.current = n;
    const sc = n.z / o.z, tx = (o.cx - n.cx) * n.z, ty = (o.cy - n.cy) * n.z;
    layer.current.style.transform = `translate(${tx}px, ${ty}px) scale(${sc})`;
  };
  const commit = () => {
    clearTimeout(commitT.current);
    const n = live.current; live.current = null;
    if (n) setV(n);
  };
  // posle novog crtanja skini privremeni pomak
  useEffect(() => { if (layer.current && !live.current) layer.current.style.transform = ""; }, [v]);
  const [pick, setPick] = useState(null);
  const vr = useRef(v); vr.current = v;
  const geo = useMemo(() => races.filter(hasGeo).map((r) => ({ r, x: mercX(r.geo[1]), y: mercY(r.geo[0]) })), [races]);
  const noGeo = races.length - geo.length;
  useEffect(() => { setPick(null); }, [geo]);
  useEffect(() => {
    const el = box.current; if (!el) return;
    const upd = () => setSize({ w: el.clientWidth || 360, h: el.clientHeight || 460 });
    upd();
    let ro = null;
    if (typeof ResizeObserver !== "undefined") { ro = new ResizeObserver(upd); ro.observe(el); } else window.addEventListener("resize", upd);
    return () => { if (ro) ro.disconnect(); else window.removeEventListener("resize", upd); };
  }, []);
  // Krug „U blizini": poluprečnik u jedinicama mape (Merkator čuva oblik kruga).
  const ring = near && near.at && near.r ? { x: mercX(near.at.lon), y: mercY(near.at.lat), rr: (near.r / (111.32 * Math.cos((near.at.lat * Math.PI) / 180))) * (MAP_S / 360) } : null;
  const fitAll = useCallback((pref) => {
    if (ring) { setV(mapFit([[ring.x - ring.rr, ring.y - ring.rr], [ring.x + ring.rr, ring.y + ring.rr]], size.w, size.h)); setPick(null); return; }
    const home = pref ? geo.filter((g) => countryOf(g.r) === homeCC) : [];
    const src = home.length >= 3 ? home : geo;
    setV(mapFit(src.map((g) => [g.x, g.y]), size.w, size.h)); setPick(null);
  }, [geo, homeCC, size.w, size.h, ring && ring.x, ring && ring.y, ring && ring.rr]); // eslint-disable-line react-hooks/exhaustive-deps
  // Prvi prikaz: tvoja zemlja (ako ima trka), inače sve trke iz liste — dok korisnik ne pomeri mapu.
  const touched = useRef(false);
  const ringKey = ring ? `${ring.x.toFixed(2)}|${ring.y.toFixed(2)}|${ring.rr.toFixed(2)}` : "";
  useEffect(() => { if (!touched.current) fitAll(true); }, [geo.length, size.w, size.h, homeCC, ringKey]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (ringKey) { touched.current = false; fitAll(true); } }, [ringKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const zoomAt = useCallback((f, sx, sy, soft) => {
    touched.current = true;
    const o = live.current || vr.current; if (!o) return;
    const z = Math.max(MAP_ZMIN, Math.min(MAP_ZMAX, o.z * f));
    const px = sx === undefined ? size.w / 2 : sx, py = sy === undefined ? size.h / 2 : sy;
    const wx = o.cx + (px - size.w / 2) / o.z, wy = o.cy + (py - size.h / 2) / o.z;
    const n = { z, cx: wx - (px - size.w / 2) / z, cy: wy - (py - size.h / 2) / z };
    if (soft) { showLive(n); clearTimeout(commitT.current); commitT.current = setTimeout(commit, 180); }
    else { live.current = null; setV(n); }
  }, [size.w, size.h]); // eslint-disable-line react-hooks/exhaustive-deps
  // Prevlačenje jednim prstom, uvećanje sa dva (ili točkićem miša).
  const ptrs = useRef(new Map());
  const gest = useRef(null);
  const moved = useRef(false);
  const local = (e) => { const b = box.current.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };
  const onDown = (e) => {
    if (e.target.closest && e.target.closest(".map-ui")) return;
    ptrs.current.set(e.pointerId, local(e));
    const pts = [...ptrs.current.values()];
    const o = live.current || vr.current;
    touched.current = true;
    if (pts.length === 1) { moved.current = false; gest.current = { k: 1, p: pts[0], v: o }; }
    else if (pts.length === 2) { moved.current = true; for (const id of ptrs.current.keys()) { try { box.current.setPointerCapture(id); } catch {} } const [a, b] = pts; gest.current = { k: 2, d: Math.hypot(a[0] - b[0], a[1] - b[1]) || 1, m: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], v: o }; }
  };
  const onMove = (e) => {
    if (!ptrs.current.has(e.pointerId) || !gest.current) return;
    ptrs.current.set(e.pointerId, local(e));
    const g = gest.current, pts = [...ptrs.current.values()];
    if (g.k === 1 && pts.length === 1) {
      const dx = pts[0][0] - g.p[0], dy = pts[0][1] - g.p[1];
      if (!moved.current && Math.abs(dx) + Math.abs(dy) > 6) { moved.current = true; try { box.current.setPointerCapture(e.pointerId); } catch {} }
      if (moved.current) showLive({ ...g.v, cx: g.v.cx - dx / g.v.z, cy: g.v.cy - dy / g.v.z });
    } else if (g.k === 2 && pts.length >= 2) {
      const [a, b] = pts; const d = Math.hypot(a[0] - b[0], a[1] - b[1]) || 1; const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      const z = Math.max(MAP_ZMIN, Math.min(MAP_ZMAX, g.v.z * (d / g.d)));
      const wx = g.v.cx + (g.m[0] - size.w / 2) / g.v.z, wy = g.v.cy + (g.m[1] - size.h / 2) / g.v.z;
      showLive({ z, cx: wx - (m[0] - size.w / 2) / z, cy: wy - (m[1] - size.h / 2) / z });
    }
  };
  const onUp = (e) => {
    ptrs.current.delete(e.pointerId);
    const pts = [...ptrs.current.values()];
    if (pts.length === 1) gest.current = { k: 1, p: pts[0], v: live.current || vr.current };
    else if (!pts.length) { gest.current = null; commit(); }
  };
  useEffect(() => {
    const el = box.current; if (!el) return;
    const wh = (e) => { e.preventDefault(); const [x, y] = local(e); zoomAt(e.deltaY < 0 ? 1.25 : 0.8, x, y, true); };
    el.addEventListener("wheel", wh, { passive: false });
    return () => el.removeEventListener("wheel", wh);
  }, [zoomAt]);
  // Grupisanje po mreži na ekranu.
  const clusters = useMemo(() => {
    if (!v) return [];
    const C = 56, out = new Map();
    for (const g of geo) {
      const sx = (g.x - v.cx) * v.z + size.w / 2, sy = (g.y - v.cy) * v.z + size.h / 2;
      if (sx < -C || sy < -C || sx > size.w + C || sy > size.h + C) continue;
      const k = Math.floor(sx / C) + ":" + Math.floor(sy / C);
      let c = out.get(k); if (!c) { c = { k, sx: 0, sy: 0, wx: 0, wy: 0, items: [] }; out.set(k, c); }
      c.sx += sx; c.sy += sy; c.wx += g.x; c.wy += g.y; c.items.push(g);
    }
    // Susedni krugovi koji bi se preklopili spajaju se u jedan (veći prvo).
    const rad = (n) => (n > 1 ? Math.min(54, 30 + Math.log2(n) * 5) / 2 : 11);
    const kept = [];
    for (const c of [...out.values()].sort((a, b) => b.items.length - a.items.length)) {
      const n = c.items.length, x = c.sx / n, y = c.sy / n;
      const hit = kept.find((k) => Math.hypot(k.x - x, k.y - y) < (rad(k.c.items.length) + rad(n)) * 0.95);
      if (hit) { hit.c.sx += c.sx; hit.c.sy += c.sy; hit.c.wx += c.wx; hit.c.wy += c.wy; hit.c.items.push(...c.items); const m = hit.c.items.length; hit.x = hit.c.sx / m; hit.y = hit.c.sy / m; }
      else kept.push({ c, x, y });
    }
    return kept.map(({ c }) => {
      const n = c.items.length;
      const xs = c.items.map((g) => g.x), ys = c.items.map((g) => g.y);
      const spread = (Math.max(...xs) - Math.min(...xs) + Math.max(...ys) - Math.min(...ys)) * v.z;
      const city = c.items.every((g) => g.r.city === c.items[0].r.city) ? c.items[0].r.city : null;
      return { ...c, sx: c.sx / n, sy: c.sy / n, wx: c.wx / n, wy: c.wy / n, n, spread, city, mine: c.items.some((g) => tracking[g.r.id]) };
    });
  }, [geo, v, size.w, size.h, tracking]);
  const tapCluster = (c) => {
    if (moved.current) return;
    touched.current = true;
    if (c.n > 1 && c.spread > 2 && v.z < MAP_ZMAX) { setPick(null); setV({ cx: c.wx, cy: c.wy, z: Math.min(MAP_ZMAX, v.z * 2.6) }); return; }
    setPick(c.items.map((g) => g.r).sort((a, b) => a.date.localeCompare(b.date)));
  };
  const lo = !v || v.z < 2.5; // svet i kontinenti: gruba mapa (brže crtanje)
  const tiles = useMemo(() => mapTiles(v, size.w, size.h), [v, size.w, size.h]);
  const vb = v ? `${(v.cx - size.w / 2 / v.z) * MAP_Q} ${(v.cy - size.h / 2 / v.z) * MAP_Q} ${(size.w / v.z) * MAP_Q} ${(size.h / v.z) * MAP_Q}` : "0 0 1 1";
  const fmtD = (d) => { const x = parseDate(d); return `${x.getDate()}. ${MONTHS[lang][x.getMonth()].slice(0, 3).toLowerCase()}`; };
  return (
    <div className="map-wrap" data-testid="race-map">
      <div className="map-box" ref={box} role="application" aria-label={t.mapAria} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
        <div className="map-layer" ref={layer}>
        <svg className="map-svg" width={size.w} height={size.h} viewBox={vb} preserveAspectRatio="none" aria-hidden="true">
          <path d={lo ? MAP_LAND_LO : MAP_LAND} className="map-land" strokeWidth={v ? (1.1 * MAP_Q) / v.z : 1} />
          <path d={lo ? MAP_BORDERS_LO : MAP_BORDERS} className="map-border" strokeWidth={v ? (0.8 * MAP_Q) / v.z : 1} />
        </svg>
        <div className="map-tiles" aria-hidden="true" data-testid="map-tiles">
          {tiles.list.map((tl) => (
            <img key={tl.key} src={tl.src} alt="" draggable={false} data-tile={tl.id} decoding="async"
              style={{ left: Math.floor(tl.l), top: Math.floor(tl.t), width: Math.ceil(tl.s) + 1, height: Math.ceil(tl.s) + 1 }}
              onError={(e) => { e.currentTarget.style.visibility = "hidden"; }} />
          ))}
        </div>
        <svg className="map-svg map-over" width={size.w} height={size.h} viewBox={vb} preserveAspectRatio="none" aria-hidden="true">
          {ring && v && <circle cx={ring.x * MAP_Q} cy={ring.y * MAP_Q} r={ring.rr * MAP_Q} className="map-ring" strokeWidth={(1.6 * MAP_Q) / v.z} strokeDasharray={`${(6 * MAP_Q) / v.z} ${(5 * MAP_Q) / v.z}`} data-testid="map-ring" />}
          {ring && v && <circle cx={ring.x * MAP_Q} cy={ring.y * MAP_Q} r={(6 * MAP_Q) / v.z} className="map-me" strokeWidth={(2.5 * MAP_Q) / v.z} />}
        </svg>
        {clusters.map((c) => (
          <button key={c.k} type="button" className={`map-pin${c.n > 1 ? " map-many" : ""}${c.mine ? " map-mine" : ""}`}
            style={{ left: c.sx, top: c.sy, width: c.n > 1 ? Math.min(54, 30 + Math.log2(c.n) * 5) : 22, height: c.n > 1 ? Math.min(54, 30 + Math.log2(c.n) * 5) : 22 }}
            onClick={() => tapCluster(c)} aria-label={c.n > 1 ? t.mapArea(c.n) : c.items[0].r.name} data-testid="map-pin">
            {c.n > 1 ? c.n : ""}
          </button>
        ))}
        {v && v.z > 9 && clusters.filter((c) => c.city).map((c) => (
          <span key={"l" + c.k} className="map-lbl" style={{ left: c.sx, top: c.sy + (c.n > 1 ? Math.min(54, 30 + Math.log2(c.n) * 5) / 2 : 11) + 4 }}>{c.city.split(",")[0]}</span>
        ))}
        </div>
        <div className="map-ui">
          <button type="button" className="map-btn" onClick={() => zoomAt(1.6)} aria-label={t.mapZoomIn} data-testid="map-in">+</button>
          <button type="button" className="map-btn" onClick={() => zoomAt(1 / 1.6)} aria-label={t.mapZoomOut} data-testid="map-out">−</button>
          <button type="button" className="map-btn" onClick={() => { touched.current = true; fitAll(false); }} aria-label={t.mapHome} title={t.mapHome} data-testid="map-home">
            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" /></svg>
          </button>
        </div>
        <a className="map-attr" onPointerDown={(e) => e.stopPropagation()} href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">© OpenStreetMap</a>
        {!geo.length && <div className="map-empty">{t.mapEmpty}</div>}
      {pick && (
        <div className="map-list map-ui" data-testid="map-list" onPointerDown={(e) => e.stopPropagation()}>
          <div className="map-list-h"><span className="mono-l">{t.mapArea(pick.length)}</span><button type="button" className="icon-btn" onClick={() => setPick(null)} aria-label={t.mapClose}>×</button></div>
          {pick.slice(0, 40).map((r) => (
            <button key={r.id} type="button" className="map-row" onClick={() => onOpen(r.id)} data-testid={`map-row-${r.id}`}>
              <span className="map-row-d">{fmtD(r.date)}</span>
              <span className="map-row-n">{r.name}<small>{flagOf(countryOf(r))} {r.city}</small></span>
              <span aria-hidden="true">›</span>
            </button>
          ))}
        </div>
      )}
      </div>
      <p className="map-hint">{t.mapHint}{noGeo > 0 ? " " + t.mapNoGeo(noGeo) : ""}</p>
    </div>
  );
}
function ViewToggle({ value, onChange }) {
  const t = useT();
  return (
    <div className="view-tg" role="group" data-testid="view-toggle">
      <button type="button" className={`vt-btn${value === "list" ? " on" : ""}`} aria-pressed={value === "list"} onClick={() => onChange("list")} data-testid="view-list">
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" /></svg>
        {t.vList}
      </button>
      <button type="button" className={`vt-btn${value === "map" ? " on" : ""}`} aria-pressed={value === "map"} onClick={() => onChange("map")} data-testid="view-map">
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M9 4 3 6.5v13.5l6-2.5 6 2.5 6-2.5V4l-6 2.5L9 4zM9 4v13.5M15 6.5V20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" /></svg>
        {t.vMap}
      </button>
    </div>
  );
}

/* ------------------------------ Plan do trke ------------------------------ */
// Okvirni nedeljni kilometri do prijavljene trke: postepeno povećanje (svaka 4. nedelja lakša),
// vrhunac 3 nedelje pre trke, pa smanjenje. Pretrčano se čita iz Health Connect-a (samo na telefonu).
const PLAN_KEY = "trke-plan-1";
const planPeak = (km, lv) => {
  const row = km <= 6 ? [18, 28, 40] : km <= 12 ? [25, 38, 52] : km <= 25 ? [32, 48, 65] : km <= 45 ? [45, 62, 85] : [55, 75, 100];
  return row[{ beg: 0, mid: 1, adv: 2 }[lv] ?? 1];
};
const weekStart = (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; };
function buildPlan(race, km, lv, base) {
  const race0 = parseDate(race.date);
  const w0 = weekStart(new Date()), wr = weekStart(race0);
  const n = Math.max(1, Math.min(18, Math.round((wr - w0) / (7 * 864e5)) + 1)); // nedelje od ove do nedelje trke
  const peak = planPeak(km, lv);
  const start = Math.max(peak * 0.4, Math.min(base > 0 ? base : peak * 0.55, peak * 0.85));
  const weeks = [];
  for (let i = 0; i < n; i++) {
    const toRace = n - 1 - i; // 0 = nedelja trke
    let v;
    if (toRace === 0) v = peak * 0.35;
    else if (toRace === 1) v = peak * 0.6;
    else if (toRace === 2) v = peak * 0.8;
    else {
      const build = Math.max(1, n - 3), j = i; // nedelje gradnje 0..build-1, vrhunac na kraju
      v = start + (peak - start) * (build === 1 ? 1 : j / (build - 1));
      if (build > 4 && j > 0 && j % 4 === 3 && j < build - 1) v *= 0.8; // lakša nedelja
    }
    const d = new Date(w0); d.setDate(d.getDate() + 7 * i);
    weeks.push({ start: isoOf(d), plan: Math.round(v), taper: toRace > 0 && toRace <= 2, race: toRace === 0 });
  }
  return weeks;
}
function TrainPlan({ race, entry }) {
  const t = useT();
  const lang = useLang();
  const km = chosenKm(race, entry) || maxKm(race);
  const [lv, setLv] = useState(() => { try { const o = JSON.parse(localStorage.getItem(PLAN_KEY) || "{}"); return ["beg", "mid", "adv"].includes(o[race.id]) ? o[race.id] : "mid"; } catch { return "mid"; } });
  const pickLv = (x) => { setLv(x); try { const o = JSON.parse(localStorage.getItem(PLAN_KEY) || "{}"); localStorage.setItem(PLAN_KEY, JSON.stringify({ ...(isObj(o) ? o : {}), [race.id]: x })); } catch {} };
  const hc = hcAvail() && hcLoad().on;
  const [runs, setRuns] = useState(null);
  useEffect(() => {
    if (!hc) return;
    let alive = true;
    const from = addDays(isoOf(weekStart(new Date())), -28);
    hcRuns(from, addDays(isoOf(new Date()), 1)).then((r) => alive && setRuns(r)).catch(() => alive && setRuns([]));
    return () => { alive = false; };
  }, [hc, race.id]);
  const wkKm = (startDay) => { if (!runs) return null; const e = addDays(startDay, 7); return Math.round(runs.filter((w) => { const d = isoOf(new Date(w.start)); return d >= startDay && d < e; }).reduce((a, w) => a + w.km, 0) * 10) / 10; };
  const ws = isoOf(weekStart(new Date()));
  const base = runs ? [1, 2, 3, 4].map((i) => wkKm(addDays(ws, -7 * i))).reduce((a, x) => a + x, 0) / 4 : 0;
  const weeks = useMemo(() => buildPlan(race, km, lv, base), [race.date, km, lv, Math.round(base)]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!(km >= 3) || !weeks.length) return null;
  const now = weeks[0], done = wkKm(now.start);
  const max = Math.max(...weeks.map((w) => w.plan), done || 0, 1);
  const longRun = Math.max(3, Math.round(Math.min(now.plan * 0.35, km >= 42 ? 32 : km * 1.1)));
  const left = done === null ? null : Math.max(0, Math.round((now.plan - done) * 10) / 10);
  const loc = lang === "sr" ? "sr-Latn-RS" : "en-GB";
  const d = parseDate(race.date);
  return (
    <section className="plan-card" data-testid="train-plan">
      <div className="plan-head"><p className="plan-l">{t.plH}</p><span className="plan-n">{t.plWeeks(weeks.length)}</span></div>
      <p className="plan-sub">{hc ? t.plSrc : t.plSrcNo}</p>
      <div className="plan-bars" aria-hidden="true">
        {weeks.map((w, i) => (
          <div key={w.start} className={`plan-col${w.race ? " plan-race" : w.taper ? " plan-tap" : ""}`}>
            <i className="plan-p" style={{ height: `${(w.plan / max) * 100}%` }} />
            {i === 0 && done !== null && done > 0 && <i className={`plan-a${done >= w.plan ? " ok" : ""}`} style={{ height: `${Math.min(100, (done / max) * 100)}%` }} />}
          </div>
        ))}
      </div>
      <div className="plan-ax"><span>{t.plStart}</span><span>{t.plRace(`${d.getDate()}.${d.getMonth() + 1}.`)}</span></div>
      <div className="plan-now">
        <p className="plan-l plan-l2">{t.plNow}</p>
        <div className="plan-nums">
          <b>{done === null ? now.plan : done.toLocaleString(loc)}<small>{done === null ? " km" : ` / ${now.plan} km`}</small></b>
          {left !== null && <span className="plan-left">{left > 0 ? t.plLeft(left.toLocaleString(loc)) : t.plDone}</span>}
        </div>
        {done !== null && <div className="plan-prog"><i style={{ width: `${Math.min(100, (done / Math.max(1, now.plan)) * 100)}%` }} /></div>}
        <p className="plan-tip">{now.race ? t.plRaceWk : t.plLong(longRun)}</p>
      </div>
      <div className="plan-lv" role="group" aria-label={t.plLevel}>
        {["beg", "mid", "adv"].map((x) => <button key={x} type="button" className={`chip${lv === x ? " chip-on" : ""}`} aria-pressed={lv === x} onClick={() => pickLv(x)} data-testid={`plan-${x}`}>{t.plLv[x]}</button>)}
      </div>
      {!hc && hcAvail() && <p className="plan-foot">{t.plNoHc}</p>}
      <p className="plan-foot">{t.plNote}</p>
    </section>
  );
}


/* ------------------ Ciljno vreme: predlog iz rekorda i Health Connect-a ------------------ */
const TGT_KEY = "trke-ciljvreme-1";
const RIEGEL = 1.06;
function tgtLoad() { try { const o = JSON.parse(localStorage.getItem(TGT_KEY) || "{}"); return isObj(o) ? o : {}; } catch { return {}; } }
function tgtOf(raceId, km) { const g = tgtLoad()[raceId]; return g && g.s > 0 && Math.abs((g.km || 0) - km) < 0.01 ? g.s : 0; }
function tgtSave(raceId, km, secs) { const o = tgtLoad(); if (secs > 0) o[raceId] = { km, s: secs }; else delete o[raceId]; try { localStorage.setItem(TGT_KEY, JSON.stringify(o)); } catch {} }
// Riegel: vreme na jednoj distanci → procena na drugoj (T2 = T1 · (D2/D1)^1.06).
const riegel = (secs, km, target) => secs * Math.pow(target / km, RIEGEL);
function tgtSuggest(race, km, races, tracking, runs) {
  const minKm = Math.max(3, Math.min(5, km / 4));
  let best = null;
  const byId = new Map(races.map((r) => [r.id, r]));
  for (const [id, e] of Object.entries(tracking || {})) {
    if (id === race.id || !e || !e.result || !(e.result.secs > 0) || !(e.result.km >= minKm)) continue;
    const s = riegel(e.result.secs, e.result.km, km);
    if (!best || s < best.s) best = { s, from: "race", name: (byId.get(id) || {}).name || "", km: e.result.km, secs: e.result.secs };
  }
  for (const w of runs || []) {
    if (!(w.km >= minKm) || !(w.secs > 0)) continue;
    const s = riegel(w.secs, w.km, km);
    if (!best || s < best.s) best = { s, from: "hc", km: w.km, secs: w.secs, start: w.start };
  }
  if (best) best.s = Math.round(best.s / 15) * 15;
  return best;
}
function tgtSplits(km, secs) {
  const step = km <= 10.5 ? 1 : 5;
  const out = [];
  for (let d = step; d < km - 0.05; d += step) out.push({ d, s: Math.round((secs * d) / km) });
  out.push({ d: km, s: secs, fin: true });
  return out;
}
function GoalTime({ race, entry, races, tracking }) {
  const t = useT();
  const lang = useLang();
  const loc = lang === "sr" ? "sr-Latn-RS" : "en-GB";
  const km = chosenKm(race, entry) || (race.distances.length === 1 ? race.distances[0].km : 0);
  const hc = hcAvail() && hcLoad().on;
  const [runs, setRuns] = useState(hc ? null : []);
  useEffect(() => {
    if (!hc) return;
    let alive = true;
    hcRuns(addDays(isoOf(new Date()), -56), addDays(isoOf(new Date()), 1)).then((r) => alive && setRuns(r)).catch(() => alive && setRuns([]));
    return () => { alive = false; };
  }, [hc, race.id]);
  const [goal, setGoal] = useState(() => (km ? tgtOf(race.id, km) : 0));
  useEffect(() => { setGoal(km ? tgtOf(race.id, km) : 0); }, [race.id, km]);
  const sug = useMemo(() => (km && runs ? tgtSuggest(race, km, races, tracking, runs) : null), [race.id, km, runs, tracking]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!(race.distances.length)) return null;
  const set = (secs) => { setGoal(secs); tgtSave(race.id, km, secs); };
  const dig = goal ? secsToDigits(goal) : "";
  const onType = (v) => { const p = parseDur(durDigits(v)); const secs = p.h * 3600 + p.m * 60 + p.s; set(durDigits(v) ? secs : 0); };
  const src = sug ? (sug.from === "race" ? t.tgtFromRace(sug.name, fmtKmL(sug.km, lang), fmtSecs(sug.secs)) : t.tgtFromHc(fmtKmL(sug.km, lang), fmtSecs(Math.round(sug.secs)), hcDay(sug.start, lang))) : "";
  return (
    <section className="tgt-card" data-testid="tgt">
      <div className="plan-head"><p className="plan-l">{t.tgtH}</p>{km > 0 && <span className="plan-n">{fmtKmL(km, lang)} km</span>}</div>
      {!km ? <p className="plan-sub">{t.tgtPickLeg}</p> : (
        <>
          {sug ? (
            <div className="tgt-sug" data-testid="tgt-sug">
              <p className="tgt-sug-p"><span>{t.tgtSug}</span> <b>{fmtSecs(sug.s)}</b></p>
              <p className="tgt-src">{src}</p>
              {goal !== sug.s && <button type="button" className="btn btn-outline btn-sm" onClick={() => set(sug.s)} data-testid="tgt-take">{t.tgtTake}</button>}
            </div>
          ) : runs ? <p className="plan-sub">{hc ? t.tgtNoData : t.tgtNoDataHc}</p> : null}
          <div className="fld tgt-fld">
            <label className="lab" htmlFor={`tgt-${race.id}`}>{t.tgtYours}</label>
            <input id={`tgt-${race.id}`} className="input time-in" inputMode="numeric" autoComplete="off" placeholder={t.timePh} value={fmtDur(dig)} onChange={(e) => onType(e.target.value)} data-testid="tgt-in" />
          </div>
          {goal > 0 && (
            <>
              <div className="tgt-pace" data-testid="tgt-pace"><b>{String(pace(goal, km)).replace(/\s*\/\s*km$/i, "")}</b><span>min/km</span></div>
              <p className="plan-l plan-l2">{t.tgtSplits}</p>
              <ol className="tgt-splits" data-testid="tgt-splits">
                {tgtSplits(km, goal).map((x) => (
                  <li key={x.d} className={x.fin ? "tgt-fin" : ""}><span>{x.fin ? t.tgtFinish : `${fmtKmL(x.d, lang)} km`}</span><b>{fmtSecs(x.s)}</b></li>
                ))}
              </ol>
            </>
          )}
          <p className="plan-foot">{t.tgtNote}</p>
        </>
      )}
    </section>
  );
}

/* --------------------------- Izazov kao slika --------------------------- */
function chalShareCard(c, uid, t, lang) {
  const { over, win, left, players, winner } = chalState(c, uid);
  const loc = lang === "sr" ? "sr-Latn-RS" : "en-GB";
  // Na slici koju vide drugi: pravo ime umesto „Ti”.
  const nameOf = (p) => p.n || (p.mine ? t.cmpYou : t.cmpFriend);
  const all = c.kind === "km" && c.src === "all";
  const max = Math.max(1, ...players.map((p) => p.km || 0));
  const rows = players.slice(0, 8).map((p, i) => ({
    rank: i + 1, name: nameOf(p), mine: p.mine,
    val: c.kind === "race" ? (p.s > 0 ? fmtSecs(p.s) : "—") : `${(p.km || 0).toLocaleString(loc)} km`,
    frac: c.kind === "km" ? (p.km || 0) / max : null,
  }));
  const status = over ? (win === 1 ? t.chalWon : win === 2 && winner ? t.chalLost(nameOf(winner)) : t.chalTie) : c.kind === "race" ? t.inDays(Math.max(0, daysUntil(c.end))) : t.chalShareLeft(Math.max(0, left));
  return {
    kind: "chal", file: `moje-trke-izazov-${c.code}.png`, text: t.chalShareText,
    title: c.kind === "race" ? t.chalRaceLbl(c.raceName) : all ? t.chalAllLbl(chalDate(c.end, lang)) : t.chalKmLbl(chalDate(c.end, lang)),
    q: c.kind === "race" ? t.chalShareRaceQ : t.chalShareQ, status, rows,
  };
}

/* --------------------------- Filter po distanci --------------------------- */
const DIST_KEYS = ["all", "5", "10", "21", "42", "ultra"];
const distLbl = (t, k) => ({ all: t.dAll, "5": t.d5, "10": t.d10, "21": t.dHalf, "42": t.dMar, ultra: t.dUltra })[k];
const distMatch = (r, k) => {
  if (!k || k === "all") return true;
  const ds = (r.distances || []).map((x) => x.km);
  if (k === "5") return ds.some((km) => km >= 4.5 && km <= 5.5);
  if (k === "10") return ds.some((km) => km >= 9.5 && km <= 10.5);
  if (k === "21") return ds.some((km) => km >= 20.5 && km <= 21.6);
  if (k === "42") return ds.some((km) => km >= 41.5 && km <= 42.8);
  return ds.some((km) => km > 42.8);
};
function DistChips({ value, onChange }) {
  const t = useT();
  return (
    <div className="dist-chips" role="group" aria-label={t.fDist} data-testid="dist-chips">
      {DIST_KEYS.map((k) => (
        <button key={k} type="button" className={`chip${value === k ? " chip-on" : ""}`} aria-pressed={value === k} onClick={() => onChange(k)} data-testid={`dist-${k}`}>{distLbl(t, k)}</button>
      ))}
    </div>
  );
}

/* --------------------------- Spisak za trku --------------------------- */
// Prikazuje se za prijavljenu trku od 3 dana pre starta. Sopstvene stavke važe za sve trke,
// čekirano se pamti po trci (samo na telefonu).
const PACK_KEY = "trke-spisak-1";
function packLoad() { try { const o = JSON.parse(localStorage.getItem(PACK_KEY) || "{}"); return isObj(o) ? o : {}; } catch { return {}; } }
function PackList({ race }) {
  const t = useT();
  const [st, setSt] = useState(packLoad);
  const [txt, setTxt] = useState("");
  const extra = Array.isArray(st.extra) ? st.extra.filter((x) => typeof x === "string") : [];
  const items = [...t.pkItems.map((x, i) => ({ k: `d${i}`, x })), ...extra.map((x) => ({ k: `e:${x}`, x, own: true }))];
  const done = new Set(Array.isArray((st.done || {})[race.id]) ? st.done[race.id] : []);
  const save = (n) => { setSt(n); try { localStorage.setItem(PACK_KEY, JSON.stringify(n)); } catch {} };
  const toggle = (k) => { const d = new Set(done); d.has(k) ? d.delete(k) : d.add(k); save({ ...st, done: { ...(isObj(st.done) ? st.done : {}), [race.id]: [...d] } }); };
  const add = () => { const v = txt.trim().slice(0, 40); if (!v || extra.includes(v)) { setTxt(""); return; } save({ ...st, extra: [...extra, v].slice(0, 20) }); setTxt(""); };
  const del = (x) => save({ ...st, extra: extra.filter((e) => e !== x) });
  const n = items.filter((i) => done.has(i.k)).length;
  return (
    <section className="pack-card" data-testid="pack-list">
      <div className="pack-head"><p className="pack-l">{t.pkH}</p><span className="pack-n">{t.pkDone(n, items.length)}</span></div>
      <ul className="pack-ul">
        {items.map((i) => (
          <li key={i.k} className={`pack-li${done.has(i.k) ? " on" : ""}`}>
            <label><input type="checkbox" checked={done.has(i.k)} onChange={() => toggle(i.k)} /> <span>{i.x}</span></label>
            {i.own && <button type="button" className="pack-x" onClick={() => del(i.x)} aria-label={t.pkDel}>×</button>}
          </li>
        ))}
      </ul>
      <div className="pack-add">
        <input className="input" value={txt} maxLength={40} placeholder={t.pkAddPh} onChange={(e) => setTxt(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(); } }} aria-label={t.pkAdd} data-testid="pack-in" />
        <button type="button" className="btn btn-outline" onClick={add} data-testid="pack-add">{t.pkAdd}</button>
      </div>
    </section>
  );
}

/* ------------------- Izazovi kad korisnik nije prijavljen ------------------- */
const CHAL_PEND_KEY = "trke-izazov-kod";
function ChalSample() {
  const t = useT();
  const lang = useLang();
  const rows = lang === "sr" ? [["Ti", 86], ["Srđan", 74], ["Ana", 61]] : [["You", 86], ["Oliver", 74], ["Emma", 61]];
  return (
    <div className="chal-sample" aria-label={t.chalSample}>
      <p className="cs-l">{t.chalSample}</p>
      {rows.map(([n, km], i) => (
        <div key={n} className="cs-row"><span className="cs-n">{i + 1}. {n}</span><span className="cs-bar"><i style={{ width: `${(km / 86) * 100}%` }} /></span><b>{km} km</b></div>
      ))}
    </div>
  );
}
function HomeChalTease({ onSignIn }) {
  const t = useT();
  return (
    <section className="chal-tease" data-testid="chal-tease">
      <p className="ct-l">{t.chalTeaseH}</p>
      <p className="ct-p">{t.chalTeaseP}</p>
      <ChalSample />
      <button type="button" className="btn btn-primary ct-btn" onClick={onSignIn} data-testid="chal-tease-btn">{t.chalTeaseBtn}</button>
    </section>
  );
}
function PendJoinSheet({ onSignIn, onClose }) {
  const t = useT();
  useEscClose(onClose);
  const [v, setV] = useState("");
  const [err, setErr] = useState("");
  const go = () => {
    const code = String(v).toUpperCase().replace(/[^A-Z0-9]/g, "").slice(-6);
    if (code.length !== 6) { setErr(t.chalPendBad); return; }
    try { localStorage.setItem(CHAL_PEND_KEY, code); } catch {}
    onClose();
    onSignIn();
  };
  return (
    <FormSheet titleId="chal-p" title={t.chalPendH} onClose={onClose} onSubmit={go} testid="chal-pend-sheet"
      footer={<><button type="button" className="btn btn-outline" onClick={onClose}>{t.cancel}</button><button type="button" className="btn btn-primary" onClick={go} data-testid="chal-pend-go">{t.chalPendGo}</button></>}>
      <p className="help-p">{t.chalPendP}</p>
      <div className="fld fld-wide">
        <label className="lab" htmlFor="chal-pin">{t.chalEnterCode}</label>
        <input id="chal-pin" className="input chal-in" value={v} maxLength={12} autoCapitalize="characters" placeholder="K7P3QX" onChange={(e) => { setV(e.target.value); setErr(""); }} data-testid="chal-pend-in" />
        {err && <p className="err" role="alert">{err}</p>}
      </div>
    </FormSheet>
  );
}

/* --------------------- Obaveštenje za nove trke po meri --------------------- */
const NF_KEY = "trke-nove-po-meri-1";
function nfLoad() { try { const o = JSON.parse(localStorage.getItem(NF_KEY) || "null"); return isObj(o) ? { type: ["all", "trail", "city"].includes(o.type) ? o.type : "all", dist: DIST_KEYS.includes(o.dist) ? o.dist : "all" } : { type: "all", dist: "all" }; } catch { return { type: "all", dist: "all" }; } }

/* ------------------- Vreme na dan trke (Open-Meteo, bez ključa) ------------------- */
// Šalje se samo ime grada trke (za koordinate) i datum — ništa o korisniku.
const WX_KEY = "trke-wx-1";
const WX_DAYS = 7;
function wxIcon(c) {
  if (c === 0) return "☀️";
  if (c === 1 || c === 2) return "🌤️";
  if (c === 3) return "☁️";
  if (c === 45 || c === 48) return "🌫️";
  if (c >= 51 && c <= 57) return "🌦️";
  if ((c >= 61 && c <= 67) || (c >= 80 && c <= 82)) return "🌧️";
  if ((c >= 71 && c <= 77) || c === 85 || c === 86) return "🌨️";
  if (c >= 95) return "⛈️";
  return "⛅";
}
function wxLoad() { try { const o = JSON.parse(localStorage.getItem(WX_KEY) || "{}"); return isObj(o) ? o : {}; } catch { return {}; } }
function wxSave(o) { try { localStorage.setItem(WX_KEY, JSON.stringify(o)); } catch {} }
const wxNum = (a) => (Array.isArray(a) && typeof a[0] === "number" && isFinite(a[0]) ? a[0] : null);
async function wxGeo(race) {
  const cc = countryOf(race);
  const parts = (x) => String(x || "").split(/[,/(]/).map((v) => v.trim()).filter((v) => v.length > 1);
  const names = [...new Set([...parts(race.cityEn), ...parts(race.city)])];
  for (const n of names) {
    const u = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(n)}&count=1&format=json${/^[A-Z]{2}$/.test(cc) ? `&countryCode=${cc}` : ""}`;
    const r = await fetch(u);
    if (!r.ok) continue;
    const j = await r.json();
    const g = j && Array.isArray(j.results) && j.results[0];
    if (g && isFinite(g.latitude) && isFinite(g.longitude)) return { lat: g.latitude, lon: g.longitude };
  }
  return null;
}
async function wxFetch(race) {
  const st = wxLoad();
  const geo = isObj(st.geo) ? st.geo : {};
  const k = `${race.city}|${countryOf(race)}`;
  let g = geo[k];
  if (g === undefined) { g = (await wxGeo(race)) || 0; geo[k] = g; wxSave({ ...wxLoad(), geo }); }
  if (!g) return null;
  const u = `https://api.open-meteo.com/v1/forecast?latitude=${g.lat}&longitude=${g.lon}&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,wind_speed_10m_max&timezone=auto&start_date=${race.date}&end_date=${race.date}`;
  const r = await fetch(u);
  if (!r.ok) return null;
  const d = (await r.json() || {}).daily;
  if (!d) return null;
  const w = { date: race.date, c: wxNum(d.weather_code), hi: wxNum(d.temperature_2m_max), lo: wxNum(d.temperature_2m_min), p: wxNum(d.precipitation_probability_max), w: wxNum(d.wind_speed_10m_max), t: Date.now() };
  if (w.hi === null || w.lo === null) return null;
  const s2 = wxLoad();
  const f = isObj(s2.f) ? s2.f : {};
  for (const [id, x] of Object.entries(f)) if (!isObj(x) || daysUntil(x.date) < 0) delete f[id];
  f[race.id] = w;
  wxSave({ ...s2, f });
  return w;
}
// Prognoza za trku koja je za najviše 7 dana (keš 3 sata, bez interneta ostaje poslednja).
function useWeather(race) {
  const on = !!race && daysUntil(race.date) >= 0 && daysUntil(race.date) <= WX_DAYS;
  const cached = () => { const x = on ? (wxLoad().f || {})[race.id] : null; return isObj(x) && x.date === race.date ? x : null; };
  const [w, setW] = useState(cached);
  useEffect(() => {
    if (!on) { setW(null); return; }
    let alive = true;
    const x = cached();
    setW(x);
    if (x && Date.now() - x.t < 3 * 36e5) return;
    wxFetch(race).then((r) => { if (alive && r) setW(r); }).catch(() => {});
    return () => { alive = false; };
  }, [on, race && race.id, race && race.date, race && race.city]);
  return on ? w : null;
}
function wxTip(t, w) {
  if (w.hi >= 27) return t.wxTipHot;
  if (w.lo <= 3) return t.wxTipCold;
  if (w.p !== null && w.p >= 60) return t.wxTipRain;
  if (w.w !== null && w.w >= 30) return t.wxTipWind;
  if (w.hi >= 8 && w.hi <= 22) return t.wxTipOk;
  return "";
}
const wxTemp = (w) => `${Math.round(w.hi)}° / ${Math.round(w.lo)}°`;
const wxShort = (t, w) => [`${wxIcon(w.c)} ${wxTemp(w)}`, w.p !== null ? t.wxRain(Math.round(w.p)).toLowerCase() : "", w.w !== null ? t.wxWind(Math.round(w.w)).toLowerCase() : ""].filter(Boolean).join(" · ");
function WeatherLine({ w }) {
  const t = useT();
  if (!w) return null;
  return <div className="wx-line" data-testid="wx-line"><b>{t.wxH}</b>{wxShort(t, w)}</div>;
}
function WeatherCard({ race }) {
  const t = useT();
  const w = useWeather(race);
  if (!w) return null;
  const tip = wxTip(t, w);
  return (
    <section className="wx-card" data-testid="wx-card">
      <p className="wx-l">{t.wxH}</p>
      <div className="wx-row"><span className="wx-ic" aria-hidden="true">{wxIcon(w.c)}</span><span className="wx-t">{Math.round(w.hi)}° <small>/ {Math.round(w.lo)}°</small></span></div>
      <div className="wx-chips">
        {w.p !== null && <span>💧 {t.wxRain(Math.round(w.p))}</span>}
        {w.w !== null && <span>💨 {t.wxWind(Math.round(w.w))}</span>}
      </div>
      {tip && <p className="wx-tip">{tip}</p>}
      <p className="wx-u">{t.wxUpd}</p>
    </section>
  );
}

/* --------------------------- Godišnji cilj (km) --------------------------- */
const GOAL_KEY = "trke-cilj-1";
// Od 15. decembra cilj se postavlja za sledeću godinu.
const goalYearNow = () => { const n = new Date(); return n.getMonth() === 11 && n.getDate() >= 15 ? n.getFullYear() + 1 : n.getFullYear(); };
function goalLoad() {
  try { const g = JSON.parse(localStorage.getItem(GOAL_KEY) || "null"); return isObj(g) && typeof g.km === "number" && g.km > 0 && typeof g.y === "number" ? g : null; } catch { return null; }
}
function useGoal(races, tracking) {
  const [stored, setStored] = useState(goalLoad);
  const yNow = new Date().getFullYear();
  const goal = stored && (stored.y === yNow || stored.y === goalYearNow()) ? stored : null;
  const [done, setDone] = useState(null);
  useEffect(() => {
    if (!goal) { setDone(null); return; }
    let alive = true;
    chalMineAll({ start: `${goal.y}-01-01`, end: `${goal.y}-12-31` }, races, tracking)
      .then((r) => alive && setDone(r)).catch(() => alive && setDone({ km: 0, r: 0, hc: 0 }));
    return () => { alive = false; };
  }, [goal && goal.y, goal && goal.km, races, tracking]);
  const setGoal = useCallback((g) => {
    try { if (g) localStorage.setItem(GOAL_KEY, JSON.stringify(g)); else localStorage.removeItem(GOAL_KEY); } catch {}
    setStored(g);
  }, []);
  return { goal, done, setGoal, year: goal ? goal.y : goalYearNow() };
}
const fmtInt = (n, lang) => Math.round(n).toLocaleString(lang === "sr" ? "sr-Latn-RS" : "en-GB");
function HomeGoalCard({ g, onEdit }) {
  const t = useT();
  const lang = useLang();
  if (!g.goal) {
    return (
      <button type="button" className="goal-card goal-empty" onClick={onEdit} data-testid="goal-set">
        <span className="goal-l"><span>{t.goalH(g.year)}</span></span>
        <span className="goal-n">{t.goalEmptyP(g.year)}</span>
        <span className="goal-cta">{t.goalSet} →</span>
      </button>
    );
  }
  const km = g.done ? g.done.km : 0;
  const y = g.goal.y;
  const s = new Date(y, 0, 1), e = new Date(y + 1, 0, 1);
  const frac = Math.max(0, Math.min(1, (Date.now() - s) / (e - s)));
  const diff = km - g.goal.km * frac;
  const line = km >= g.goal.km ? t.goalDone : `${t.goalLeft(fmtInt(g.goal.km - km, lang))} · ${diff >= 0 ? t.goalAhead(fmtInt(diff, lang)) : t.goalBehind(fmtInt(-diff, lang))}`;
  return (
    <button type="button" className="goal-card" onClick={onEdit} data-testid="goal-card">
      <span className="goal-l"><span>{t.goalH(y)}</span><span aria-hidden="true">✎</span></span>
      <span className="ach-bar"><i style={{ width: `${Math.min(100, (km / g.goal.km) * 100)}%` }} /></span>
      <span className="goal-v">{fmtInt(km, lang)} / {fmtInt(g.goal.km, lang)} km</span>
      <span className="goal-s">{line}</span>
      <span className="goal-s goal-src">{g.done && g.done.hc ? t.goalSrc : t.goalSrcRaces}</span>
    </button>
  );
}
function GoalSheet({ g, onToast, onClose }) {
  const t = useT();
  const lang = useLang();
  useEscClose(onClose);
  const [v, setV] = useState(g.goal ? String(g.goal.km) : "");
  const [err, setErr] = useState("");
  const save = () => {
    const n = Number(String(v).replace(/[.\s]/g, "").replace(",", "."));
    if (!(n >= 10 && n <= 20000)) { setErr(t.goalBad); return; }
    g.setGoal({ y: g.year, km: Math.round(n) });
    onToast("toastGoal");
    onClose();
  };
  const off = () => { g.setGoal(null); onToast("toastGoalOff"); onClose(); };
  return (
    <FormSheet titleId="goal-h" title={t.goalSheetH(g.year)} onClose={onClose} onSubmit={save} testid="goal-sheet"
      footer={<>{g.goal ? <button type="button" className="btn btn-ghost mr-auto" onClick={off} data-testid="goal-off">{t.goalRemove}</button> : <button type="button" className="btn btn-outline" onClick={onClose}>{t.cancel}</button>}<button type="button" className="btn btn-primary" onClick={save} data-testid="goal-save">{t.goalSave}</button></>}>
      <p className="help-p">{t.goalSheetP}</p>
      <div className="fld fld-wide">
        <label className="lab" htmlFor="goal-in">{t.goalKm}</label>
        <input id="goal-in" className="input" inputMode="numeric" value={v} maxLength={6} placeholder="1000" onChange={(e) => { setV(e.target.value.replace(/[^\d]/g, "")); setErr(""); }} data-testid="goal-in" />
        <div className="chips goal-chips">
          {[300, 500, 1000, 1500, 2000].map((n) => (
            <button key={n} type="button" className={`chip${String(n) === v ? " chip-on" : ""}`} onClick={() => { setV(String(n)); setErr(""); }}>{fmtInt(n, lang)} km</button>
          ))}
        </div>
        {err && <p className="err" role="alert">{err}</p>}
      </div>
    </FormSheet>
  );
}

/* --------------------------- Health Connect --------------------------- */
// Samsung Health, Strava, Garmin… upisuju trčanja u Android Health Connect; aplikacija ih samo čita
// (vrsta, datum, trajanje, km) — ništa se ne šalje na server.
const HC_KEY = "trke-hc-1";
const HC_SKIP = "trke-hc-skip";
const HC_SRC = { "com.sec.android.app.shealth": "Samsung Health", "com.strava": "Strava", "com.garmin.android.apps.connectmobile": "Garmin Connect", "com.google.android.apps.fitness": "Google Fit", "com.huawei.health": "Huawei Health", "com.fitbit.FitbitMobile": "Fitbit", "com.polar.polarflow": "Polar Flow", "com.suunto.android": "Suunto", "com.nike.plusgps": "Nike Run Club", "com.runtastic.android": "adidas Running" };
const hcSrc = (b) => HC_SRC[b] || (b ? String(b).split(".").slice(-1)[0] : "");
function hcLoad() { try { return JSON.parse(localStorage.getItem(HC_KEY) || "null") || { on: false, auto: true }; } catch { return { on: false, auto: true }; } }
function hcSave(o) { try { localStorage.setItem(HC_KEY, JSON.stringify(o)); } catch {} }
const hcAvail = () => typeof window !== "undefined" && !!window.__health;
// Trčanja u vremenskom opsegu (lokalni dani), najnovija prva.
// any: i ostale aktivnosti (trail se često snima kao planinarenje ili „ostalo"), duže od 10 minuta.
const HC_ANY = /RUN|HIK|WALK|OTHER|INTERVAL|BOOT|EXERCISE/i;
async function hcRuns(fromDay, toDayExcl, any) {
  const s = parseDate(fromDay), e = parseDate(toDayExcl);
  const list = await window.__health.workouts(s.toISOString(), e.toISOString());
  return list.filter((w) => w.duration > 0 && (/RUN/i.test(w.workoutType || "") || (any && HC_ANY.test(w.workoutType || "OTHER") && w.duration >= 600)))
    .map((w) => ({ id: w.id, start: w.startDate, secs: Math.round(w.duration), km: w.distance > 0 ? Math.round(w.distance / 100) / 10 : 0, src: hcSrc(w.sourceBundleId), type: w.workoutType || "OTHER", run: /RUN/i.test(w.workoutType || "") }))
    .sort((a, b) => String(b.start).localeCompare(String(a.start)));
}
const hcTime = (iso, lang) => { try { return new Date(iso).toLocaleTimeString(lang === "sr" ? "sr-Latn-RS" : "en-GB", { hour: "2-digit", minute: "2-digit" }); } catch { return ""; } };
const hcDay = (iso, lang) => { try { const d = new Date(iso); return `${d.getDate()}. ${MONTHS[lang][d.getMonth()].toLowerCase()}`; } catch { return ""; } };
const addDays = (day, n) => { const d = parseDate(day); d.setDate(d.getDate() + n); return isoOf(d); };
// Deonica trke najbliža pretrčanim kilometrima.
const HC_PLAY = "https://play.google.com/store/apps/details?id=com.google.android.apps.healthdata";
const hcLeg = (race, km) => race.distances.reduce((b, d) => (!b || Math.abs(d.km - km) < Math.abs(b.km - km) ? d : b), null);

function HealthZone({ onToast }) {
  const t = useT();
  const lang = useLang();
  const [st, setSt] = useState(hcLoad);
  const [last, setLast] = useState(undefined);
  const [busy, setBusy] = useState(false);
  const [need, setNeed] = useState(false);
  const set = (o) => { const n = { ...st, ...o }; setSt(n); hcSave(n); };
  useEffect(() => {
    if (!st.on) return;
    let alive = true;
    hcRuns(addDays(isoOf(new Date()), -30), addDays(isoOf(new Date()), 1)).then((r) => alive && setLast(r[0] || null)).catch(() => alive && setLast(null));
    return () => { alive = false; };
  }, [st.on]);
  const connect = async () => {
    if (busy) return;
    setBusy(true);
    try {
      let avail = false;
      try { avail = await window.__health.available(); } catch {}
      if (!avail) {
        // Nema Health Connect-a (Android 9–13) — vodi korisnika na Google Play.
        setNeed(true); onToast("hcInstall");
        try { await window.__health.store(); } catch { try { window.open(HC_PLAY, "_blank"); } catch {} }
        return;
      }
      setNeed(false);
      let ok = false;
      try { ok = await window.__health.request(); } catch { ok = await window.__health.check().catch(() => false); }
      if (!ok) { onToast("hcDenied"); return; }
      set({ on: true }); onToast("toastHcOn");
    } catch { onToast("hcErr"); } finally { setBusy(false); }
  };
  return (
    <div className="backup-zone hc-zone" data-testid="hc-zone">
      <h2 className="bz-h">{t.hcH}</h2>
      <p className="dz-p">{t.hcP}</p>
      <div className="hc-apps">{["Samsung Health", "Strava", "Garmin Connect", "Google Fit"].map((a) => <span key={a}>{a}</span>)}</div>
      {st.on ? (
        <>
          <div className="hc-ok"><i aria-hidden="true">✓</i>{t.hcOn}</div>
          <label className="hc-row">
            <span>{t.hcAuto}<small>{t.hcAutoP}</small></span>
            <input type="checkbox" className="hc-sw" checked={st.auto !== false} onChange={(e) => set({ auto: e.target.checked })} data-testid="hc-auto" />
          </label>
          <div className="hc-row"><span>{t.hcLast}<small className="hc-last">{last === undefined ? "…" : last ? `${hcDay(last.start, lang)} · ${last.km ? `${last.km.toLocaleString(lang === "sr" ? "sr-Latn-RS" : "en-GB")} km · ` : ""}${fmtSecs(last.secs)}${last.src ? ` · ${last.src}` : ""}` : t.hcNone}</small></span></div>
          <HcCheck />
          <div className="bz-actions"><button type="button" className="btn btn-outline" onClick={() => { set({ on: false }); onToast("toastHcOff"); }} data-testid="hc-off">{t.hcOff}</button></div>
        </>
      ) : (
        <>
          {need && <p className="dz-p hc-need" data-testid="hc-need">{t.hcNeed}</p>}
          <div className="bz-actions">
            {need && <a className="btn btn-primary" href={HC_PLAY} target="_blank" rel="noopener noreferrer" data-testid="hc-get">{t.hcGet}</a>}
            <button type="button" className={need ? "btn btn-outline" : "btn btn-primary"} onClick={connect} disabled={busy} data-testid="hc-connect">{t.hcConnect}</button>
          </div>
          <p className="hint hc-priv">{t.hcPriv}</p>
        </>
      )}
    </div>
  );
}

// Provera: šta Health Connect zaista vraća za poslednjih 30 dana (sve vrste aktivnosti) ili koju grešku.
function HcCheck() {
  const t = useT();
  const lang = useLang();
  const [res, setRes] = useState(null);
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    const out = { perm: null, list: [], err: "" };
    try { out.perm = await window.__health.check(); } catch (e) { out.perm = false; }
    try {
      const e = new Date(); e.setDate(e.getDate() + 1); const s0 = new Date(); s0.setDate(s0.getDate() - 30);
      const l = await window.__health.workouts(s0.toISOString(), e.toISOString());
      out.list = (l || []).slice().sort((a, b) => String(b.startDate).localeCompare(String(a.startDate)));
    } catch (e) { out.err = String((e && (e.message || e.errorMessage)) || e || "?").slice(0, 160); }
    setRes(out); setBusy(false);
  };
  const loc = lang === "sr" ? "sr-Latn-RS" : "en-GB";
  return (
    <div className="hc-chk" data-testid="hc-check">
      <button type="button" className="btn btn-outline" onClick={run} disabled={busy} data-testid="hc-check-go">{busy ? "…" : t.hcChk}</button>
      {res && (
        <div className="hc-chk-r">
          <p>{t.hcChkPerm}: <b>{res.perm ? t.hcChkYes : t.hcChkNo}</b></p>
          {res.err ? <p className="hc-chk-err">{t.hcChkErr}: {res.err}</p> : <p>{t.hcChkN(res.list.length)}</p>}
          {res.list.slice(0, 8).map((w, i) => (
            <p key={w.id || i} className="hc-chk-i">{hcDay(w.startDate, lang)} {hcTime(w.startDate, lang)} · {(t.hcActT && t.hcActT[w.workoutType]) || w.workoutType || "?"} · {w.distance > 0 ? `${(Math.round(w.distance / 100) / 10).toLocaleString(loc)} km · ` : ""}{fmtSecs(Math.round(w.duration || 0))} · {hcSrc(w.sourceBundleId) || "?"}</p>
          ))}
          {!res.err && !res.list.length && <p className="hint">{t.hcChkNone}</p>}
        </div>
      )}
    </div>
  );
}

// Uvoz u formu za rezultat: trčanja na dan trke.
function HcImport({ race, onPick }) {
  const t = useT();
  const lang = useLang();
  const [runs, setRuns] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(false);
  if (!hcAvail() || !hcLoad().on) return null;
  const load = async () => {
    setBusy(true); setErr(false);
    try { setRuns(await hcRuns(race.date, addDays(race.date, 1))); }
    catch { setRuns(null); setErr(true); } finally { setBusy(false); }
  };
  return (
    <div className="hc-imp" data-testid="hc-import">
      <button type="button" className="hc-imp-b" onClick={load} disabled={busy}>⤓ {t.hcImport}</button>
      {err && <div className="hint hc-err"><p>{t.hcReadErr}</p><button type="button" className="btn btn-outline btn-sm" onClick={() => { try { window.__health.settings(); } catch {} }}>{t.hcOpenSet}</button></div>}
      {runs && !runs.length && <p className="hint">{t.hcNoRuns}</p>}
      {runs && runs.map((r) => (
        <div key={r.id} className="hc-imp-r">
          <span>{(t.hcActT && t.hcActT[r.type]) || t.hcRun} · {hcTime(r.start, lang)}<small>{r.src}{r.km ? ` · ${r.km.toLocaleString(lang === "sr" ? "sr-Latn-RS" : "en-GB")} km` : ""} · {fmtSecs(r.secs)}</small></span>
          <button type="button" className="btn btn-outline btn-sm" onClick={() => onPick(r)}>{t.hcTake}</button>
        </div>
      ))}
    </div>
  );
}

// Predlog posle trke: na dan trke (i 3 dana posle) traži trčanje za trku bez rezultata.
function useHealthSuggest(races, tracking) {
  const [pop, setPop] = useState(null);
  useEffect(() => {
    const st = hcLoad();
    if (!hcAvail() || !st.on || st.auto === false || !races.length) return;
    let alive = true;
    (async () => {
      let skip = [];
      try { skip = JSON.parse(localStorage.getItem(HC_SKIP) || "[]"); } catch {}
      const today = isoOf(new Date());
      const cand = races.filter((r) => {
        const e = tracking[r.id];
        return e && ["registered", "interested", "done"].includes(e.status) && !e.result && r.date <= today && r.date >= addDays(today, -14) && !skip.includes(r.id) && r.distances.length;
      }).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 4);
      for (const race of cand) {
        try {
          // Računa se samo trčanje (i na traci): prvo ono sa razdaljinom, pa najduže bez nje.
          const runs = await hcRuns(race.date, addDays(race.date, 1));
          const pick = runs.filter((x) => x.km >= 1).sort((a, b) => b.km - a.km)[0]
            || runs.sort((a, b) => b.secs - a.secs)[0];
          if (!pick) continue;
          const e = tracking[race.id] || {};
          const mine = e.km ? race.distances.find((d) => Math.abs(d.km - e.km) < 0.05) : null;
          const leg = pick.km >= 1 ? hcLeg(race, pick.km) : mine || (race.distances.length === 1 ? race.distances[0] : null);
          if (alive && leg) { setPop({ race, run: pick, leg }); return; }
        } catch { /* jedna trka ne sme da zaustavi ostale */ }
      }
    })();
    return () => { alive = false; };
  }, [races.length, tracking]); // eslint-disable-line react-hooks/exhaustive-deps
  const skip = (id) => { try { const a = JSON.parse(localStorage.getItem(HC_SKIP) || "[]"); localStorage.setItem(HC_SKIP, JSON.stringify([...a, id].slice(-100))); } catch {} setPop(null); };
  return { pop, skip };
}

function HcPopup({ pop, onLog, onSkip }) {
  const t = useT();
  const lang = useLang();
  const loc = lang === "sr" ? "sr-Latn-RS" : "en-GB";
  const { race, run, leg } = pop;
  return (
    <AchDetail title={t.hcFound} med={<span className="hc-gap" aria-hidden="true" />} name={race.name} desc={`${run.run ? "" : `${(t.hcActT && t.hcActT[run.type]) || ""} · `}${run.src || "Health Connect"} · ${hcDay(run.start, lang)} ${hcTime(run.start, lang)}`} onClose={onSkip}>
      <div className="hc-stats">
        <div><b>{(run.km || leg.km).toLocaleString(loc)}</b><span>km</span></div>
        <div><b>{fmtSecs(run.secs)}</b><span>{t.hcTimeL}</span></div>
        <div><b>{String(pace(run.secs, leg.km)).replace(/\s*\/\s*km$/i, "")}</b><span>min/km</span></div>
      </div>
      <p className="ach-pop-p">{t.hcLegIn} <b className="hc-leg">{leg.km.toLocaleString(loc)} km</b></p>
      {tgtOf(race.id, leg.km) > 0 && (() => { const g = tgtOf(race.id, leg.km), d = run.secs - g; return <p className={`ach-pop-p tgt-vs${d <= 0 ? " ok" : ""}`} data-testid="hc-tgt">{t.tgtVs(fmtSecs(g), (d <= 0 ? "−" : "+") + (Math.abs(d) < 3600 ? `${Math.floor(Math.abs(d) / 60)}:${String(Math.abs(d) % 60).padStart(2, "0")}` : fmtSecs(Math.abs(d))))}</p>; })()}
      <div className="ach-acts">
        <button type="button" className="btn btn-outline" onClick={onSkip} data-testid="hc-skip">{t.hcNot}</button>
        <button type="button" className="btn btn-primary" onClick={onLog} data-testid="hc-log">{t.hcLog}</button>
      </div>
    </AchDetail>
  );
}

const RATE_KEY = "trke-ocena-1";

function RateAsk({ onRate, onIdea, onLater }) {
  const t = useT();
  return (
    <AchDetail title="Google Play" med={<span className="ach-med big gold rate-med" aria-hidden="true"><b>★</b></span>} name={t.rateH} desc={t.rateP} onClose={onLater}>
      <div className="ach-acts">
        <button type="button" className="btn btn-outline" onClick={onIdea} data-testid="rate-idea">{t.rateNo}</button>
        <a className="btn btn-primary" href={PLAY_URL} target="_blank" rel="noopener noreferrer" onClick={onRate} data-testid="rate-yes">★ {t.rateYes}</a>
      </div>
      <button type="button" className="rate-later" onClick={onLater} data-testid="rate-later">{t.rateLater}</button>
    </AchDetail>
  );
}

function ProfileTab({ races, tracking, acct, supCount, onToast, sub, setSub, achNode, children }) {
  const t = useT();
  const lang = useLang();
  const [photo, setPhoto] = useState("");
  const [name, setName] = useState("");
  const fileRef = useRef(null);
  useEffect(() => {
    let alive = true;
    (async () => {
      try { const r = await window.storage.get(PHOTO_KEY); if (alive && r.value) setPhoto(r.value); } catch {}
      try { const r = await window.storage.get(NAME_KEY); if (alive && r.value) setName(r.value); } catch {}
    })();
    return () => { alive = false; };
  }, []);
  const saveName = (v) => { setName(v); try { window.storage.set(NAME_KEY, v).catch(() => {}); } catch {} };
  const pick = async (e) => {
    const f = e.target.files && e.target.files[0];
    e.target.value = "";
    if (!f) return;
    try {
      const url = await shrinkPhoto(f);
      setPhoto(url);
      try { await window.storage.set(PHOTO_KEY, url); } catch {}
    } catch { onToast("errPhoto"); }
  };
  const dropPhoto = () => { setPhoto(""); try { window.storage.delete(PHOTO_KEY).catch(() => {}); } catch {} };
  const shown = name || (acct && acct.name) || "";
  const initial = (shown || (acct && acct.email) || "?").trim().charAt(0).toUpperCase();
  const y = String(new Date().getFullYear());
  const byId = useMemo(() => new Map(races.map((r) => [r.id, r])), [races]);
  const yr = Object.entries(tracking).filter(([id, e]) => e.result && byId.get(id)?.date.startsWith(y));
  const km = Math.round(yr.reduce((a, [, e]) => a + e.result.km, 0));
  return (
    <div className="tab-pane" data-testid="tab-profile-pane">
      <div className="seg seg-wide prof-seg" role="group" data-testid="prof-seg">
        <button type="button" className="seg-btn" aria-pressed={sub !== "ach"} onClick={() => setSub("prof")} data-testid="prof-sub-prof">{t.profTab}</button>
        <button type="button" className="seg-btn" aria-pressed={sub === "ach"} onClick={() => setSub("ach")} data-testid="prof-sub-ach">{t.achTab}</button>
      </div>
      {sub === "ach" ? <section data-testid="ach-pane">{achNode}</section> : <>
      <section className="prof-card" data-testid="profile-card">
        <button type="button" className="prof-av" onClick={() => fileRef.current && fileRef.current.click()} aria-label={photo ? t.profPhotoChange : t.profPhoto} data-testid="profile-photo">
          {photo ? <img src={photo} alt="" /> : <span>{initial}</span>}
          {badgeOf(supCount) && <i className={`prof-av-b sb-${badgeOf(supCount).k}`} aria-hidden="true">♥</i>}
        </button>
        <input ref={fileRef} type="file" accept="image/*" hidden onChange={pick} data-testid="profile-file" />
        <div className="prof-main">
          <label className="lab" htmlFor="prof-name">{t.profName}</label>
          <input id="prof-name" className="input prof-name" value={name} maxLength={30} placeholder={(acct && acct.name) || t.profNamePh} onChange={(e) => saveName(e.target.value)} data-testid="profile-name" />
          {acct && acct.email && <p className="acct-who">{acct.email}</p>}
          {supCount > 0 && <div className="sup-badge-row"><SupBadge count={supCount} testid="profile-badge" /></div>}
          <p className="dz-p">{yr.length ? t.profYear(y, km.toLocaleString(lang === "sr" ? "sr-Latn-RS" : "en-GB"), yr.length) : t.profNoRuns}</p>
        </div>
        <div className="prof-btns">
          <button type="button" className="btn btn-outline" onClick={() => fileRef.current && fileRef.current.click()}>{photo ? t.profPhotoChange : t.profPhoto}</button>
          {photo && <button type="button" className="btn btn-outline" onClick={dropPhoto} data-testid="profile-photo-del">{t.profPhotoDel}</button>}
        </div>
        <p className="hint">{t.profLocal}</p>
      </section>
      <section>
        {children}
      </section>
      </>}
    </div>
  );
}

function TabBar({ tab, setTab }) {
  const t = useT();
  const items = [
    ["home", t.tabHome, <path key="p" d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />],
    ["races", t.tabRaces, <g key="g"><rect x="3.5" y="5" width="17" height="15" rx="2.5" fill="none" stroke="currentColor" strokeWidth="2" /><path d="M3.5 10h17M8 3v4M16 3v4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></g>],
    ["stats", t.tabStats, <path key="p" d="M5 20V11M12 20V5M19 20v-7" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />],
    ["profile", t.tabProfile, <g key="g"><circle cx="12" cy="8.5" r="4" fill="none" stroke="currentColor" strokeWidth="2" /><path d="M4.5 20.5c1.2-4 4.2-6 7.5-6s6.3 2 7.5 6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></g>],
  ];
  return (
    <nav className="tabbar" aria-label="Moje trke">
      {items.map(([k, label, icon]) => (
        <button key={k} type="button" className="tabbar-btn" aria-current={tab === k ? "page" : undefined} onClick={() => setTab(k)} data-testid={`tab-${k}`}>
          <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">{icon}</svg>
          {label}
        </button>
      ))}
    </nav>
  );
}

/* --------------------------- šta je novo --------------------------- */

const NEW_KEY = "trke-novo-6";

function WhatsNew({ onGuide, onStats, onFeedback, onChal, onMap, onPlan, onPub, onClose }) {
  const t = useT();
  const ref = useRef(null);
  useEffect(() => {
    ref.current?.focus();
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const esc = (e) => {
      if (e.key !== "Escape") return;
      const all = document.querySelectorAll('[aria-modal="true"]');
      if (all[all.length - 1] === ref.current) onClose();
    };
    window.addEventListener("keydown", esc);
    return () => { document.body.style.overflow = prev; window.removeEventListener("keydown", esc); };
  }, [onClose]);

  const items = [
    ...(onPub ? [{ h: t.newPubH, p: t.newPubP, btn: t.newPubBtn, go: onPub, id: "new-pub",
      ico: <g fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><circle cx="9" cy="8" r="3" /><circle cx="17" cy="9" r="2.4" /><path d="M3.5 19c.7-3.2 2.9-5 5.5-5s4.8 1.8 5.5 5M14.5 14.6c.8-.4 1.6-.6 2.5-.6 2.2 0 3.9 1.5 4.5 4.2" /></g> }] : []),
    { h: t.newMapH, p: t.newMapP, btn: t.newMapBtn, go: onMap, id: "new-map",
      ico: <g fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><path d="M9 4L3 6.5v13.5L9 17.5l6 2.5 6-2.5V4l-6 2.5z" /><path d="M9 4v13.5M15 6.5V20" /></g> },
    { h: t.newPlanH, p: t.newPlanP, btn: t.newPlanBtn, go: onPlan, id: "new-plan",
      ico: <g fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round"><path d="M4 20V14M9 20V10M14 20V12M19 20V6" /><path d="M3 20h18" /></g> },
    { h: t.newAchH, p: t.newAchP, btn: t.newAchBtn, go: onChal, id: "new-ach",
      ico: <g fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="9" r="6" /><path d="M8.5 14l-1.5 7 5-2.5 5 2.5-1.5-7M12 6.5v5M10 8.5h4" /></g> },
    { h: t.newChalH, p: t.newChalP, btn: t.newChalBtn, go: onChal, id: "new-chal",
      ico: <path d="M7 4h10v4a5 5 0 0 1-10 0zM7 6H4.5a2.5 2.5 0 0 0 2.6 3.4M17 6h2.5a2.5 2.5 0 0 1-2.6 3.4M12 13v4M8.5 20h7M9.5 17h5v3h-5z" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" /> },
  ];

  return (
    <div className="overlay overlay-form overlay-detail">
      <div className="modal modal-form modal-detail" role="dialog" aria-modal="true" aria-labelledby="new-h" tabIndex={-1} ref={ref} data-testid="whats-new">
        <header className="mf-head det-head">
          <button type="button" className="icon-btn" onClick={onClose} aria-label={t.back} data-testid="new-back">
            <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
              <path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
          <h2 id="new-h" className="det-title">{t.newH}</h2>
        </header>
        <div className="mf-body det-body">
          {items.map((it) => (
            <section key={it.id} className="new-card">
              <div className="new-ico" aria-hidden="true"><svg viewBox="0 0 24 24" width="30" height="30">{it.ico}</svg></div>
              <h3 className="new-h">{it.h}</h3>
              <p className="new-p">{it.p}</p>
              <button type="button" className="btn btn-primary det-wide" onClick={it.go} data-testid={it.id}>{it.btn}</button>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}

/* --------------------------- deljenje (slika) --------------------------- */

const PLAY_URL = "https://play.google.com/store/apps/details?id=rs.mojetrke.app";

const loadImg = (src) => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });

// Slika za deljenje 1080×1350 (Instagram/Facebook/WhatsApp), u bojama aplikacije.
async function makeShareImage(card, t) {
  const W = 1080, H = 1350;
  const c = document.createElement("canvas");
  c.width = W; c.height = H;
  const g = c.getContext("2d");
  const app = document.querySelector(".app") || document.documentElement;
  const cs = getComputedStyle(app);
  const v = (n, d) => (cs.getPropertyValue(n) || "").trim() || d;
  const C = { slate: v("--slate", "#16202B"), panel: v("--panel", "#1E2B38"), contour: v("--contour", "#31465A"), snow: v("--snow", "#E9F0F5"), ochre: v("--ochre", "#E0A63C"), teal: v("--teal", "#46B6A6"), grey: "#B7C9D6" };
  try { await document.fonts.ready; } catch {}
  const DISP = "'Barlow Condensed', 'Arial Narrow', sans-serif", BODY = "Karla, Inter, system-ui, sans-serif", MONO = "'JetBrains Mono', ui-monospace, monospace";
  const font = (w, px, f) => { g.font = `${w} ${px}px ${f}`; };
  const fit = (txt, w, px, f, max) => { let s = px; font(w, s, f); while (g.measureText(txt).width > max && s > 20) { s -= 2; font(w, s, f); } return s; };
  const wrap = (txt, max, lines) => {
    const words = String(txt).split(/\s+/); const out = []; let cur = "";
    for (const wd of words) { const tr = cur ? cur + " " + wd : wd; if (g.measureText(tr).width > max && cur) { out.push(cur); cur = wd; } else cur = tr; }
    if (cur) out.push(cur);
    if (out.length > lines) { out.length = lines; out[lines - 1] = out[lines - 1].replace(/\s*\S*$/, "") + "…"; }
    return out;
  };
  const rrect = (x, y, w, h, r) => { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); };

  // pozadina + linije staze
  g.fillStyle = C.slate; g.fillRect(0, 0, W, H);
  g.save(); g.translate(W / 2, H / 2); g.rotate(-0.42); g.globalAlpha = 0.16; g.lineWidth = 5;
  [[-500, C.ochre], [-160, C.teal], [180, C.ochre], [520, C.teal]].forEach(([y, col]) => { g.strokeStyle = col; g.beginPath(); g.moveTo(-1200, y); g.lineTo(1200, y); g.stroke(); });
  g.restore();
  // zaglavlje: slika sa logom
  try {
    const img = await loadImg(BANNER);
    const hh = 270, sc = Math.max(W / img.width, hh / img.height);
    g.drawImage(img, 0, 0, img.width, img.height, 0, 0, img.width * sc, img.height * sc);
    const gr = g.createLinearGradient(0, 120, 0, hh); gr.addColorStop(0, "rgba(0,0,0,0)"); gr.addColorStop(1, C.slate);
    g.fillStyle = gr; g.fillRect(0, 0, W, hh + 2);
  } catch {}

  const X = 80, MW = W - 160;
  let y = 335;
  const label = (txt, col) => { font(700, 34, MONO); g.fillStyle = col || C.ochre; g.letterSpacing = "4px"; g.fillText(txt.toUpperCase(), X, y); g.letterSpacing = "0px"; };

  if (card.kind === "chal") {
    label(card.title); y += 30;
    let qs = 96; for (;;) { font(800, qs, DISP); if (g.measureText(card.q.toUpperCase()).width <= MW || qs <= 56) break; qs -= 4; }
    const ql = wrap(card.q.toUpperCase(), MW, 2); g.fillStyle = C.snow; ql.forEach((ln) => { y += qs; g.fillText(ln, X, y); });
    y += 56; font(600, 36, BODY); g.fillStyle = C.teal; g.fillText(card.status, X, y); y += 46;
    const n = card.rows.length, rh = Math.min(104, Math.floor((H - 210 - y) / Math.max(1, n)));
    const medal = [C.ochre, "#C9D3DC", "#C98A4B"];
    card.rows.forEach((r, i) => {
      const ry = y + i * rh;
      rrect(X, ry, MW, rh - 14, 20); g.fillStyle = r.mine ? "rgba(224,166,60,0.12)" : C.panel; g.fill();
      if (r.mine) { g.strokeStyle = C.ochre; g.lineWidth = 3; g.stroke(); }
      const cyy = ry + (rh - 14) / 2;
      g.beginPath(); g.arc(X + 46, cyy, 26, 0, Math.PI * 2); g.fillStyle = i < 3 ? medal[i] : C.contour; g.fill();
      font(800, 32, DISP); g.fillStyle = i < 3 ? C.slate : C.snow; const rs = String(r.rank); g.fillText(rs, X + 46 - g.measureText(rs).width / 2, cyy + 11);
      font(700, 40, BODY); g.fillStyle = C.snow; let nm = r.name; const vw = (font(800, 46, DISP), g.measureText(r.val).width);
      font(700, 40, BODY); while (g.measureText(nm).width > MW - vw - 150 && nm.length > 3) nm = nm.slice(0, -2).trimEnd() + "…";
      g.fillText(nm, X + 92, cyy + (r.frac === null ? 14 : 2));
      font(800, 46, DISP); g.fillStyle = i === 0 ? C.ochre : C.snow; g.fillText(r.val, X + MW - 26 - vw, cyy + 16);
      if (r.frac !== null) {
        const bx = X + 92, bw = MW - vw - 150; rrect(bx, cyy + 16, bw, 10, 5); g.fillStyle = "rgba(255,255,255,0.08)"; g.fill();
        if (r.frac > 0) { rrect(bx, cyy + 16, Math.max(10, bw * r.frac), 10, 5); g.fillStyle = i === 0 ? C.ochre : C.teal; g.fill(); }
      }
    });
  } else if (card.kind === "year") {
    font(800, 96, DISP); g.fillStyle = C.snow; g.fillText(card.title.toUpperCase(), X, y + 70);
    y += 90;
    font(800, 220, DISP); g.fillStyle = C.ochre; const km = String(card.km);
    g.fillText(km, X - 8, y + 190); const kw = g.measureText(km).width;
    font(600, 80, DISP); g.fillStyle = C.snow; g.fillText("km", X + kw + 14, y + 190);
    y += 225;
    const boxes = [[card.races, t.shareRaces], [`${card.gain} m`, t.shareGain], [`${card.hrs} h`, t.shareCourse]];
    const bw = (MW - 40) / 3;
    boxes.forEach(([val, lab], i) => {
      const bx = X + i * (bw + 20);
      rrect(bx, y, bw, 140, 22); g.fillStyle = C.panel; g.fill(); g.strokeStyle = C.contour; g.lineWidth = 3; g.stroke();
      const fs = fit(String(val), 700, 68, DISP, bw - 40); g.fillStyle = C.snow; g.fillText(String(val), bx + 24, y + 20 + fs * 0.85);
      font(600, 26, MONO); g.fillStyle = C.grey; g.fillText(lab.toUpperCase(), bx + 24, y + 118);
    });
    y += 165;
    card.rows.forEach(([lab, val], i) => {
      rrect(X, y, MW, 74, 18); g.fillStyle = i % 2 ? "rgba(255,255,255,0.03)" : C.panel; g.fill();
      font(600, 26, MONO); g.fillStyle = C.grey; g.letterSpacing = "2px"; g.fillText(lab.toUpperCase(), X + 26, y + 46); g.letterSpacing = "0px";
      const lw = 330;
      font(600, 32, BODY);
      let v = val; while (g.measureText(v).width > MW - lw - 30 && v.length > 4) v = v.slice(0, -2).trimEnd() + "…";
      g.fillStyle = C.snow; g.fillText(v, X + lw, y + 48);
      y += 84;
    });
  } else if (card.kind === "stats") {
    label(card.title); y += 40;
    // velika brojka km
    font(800, 250, DISP); g.fillStyle = C.ochre; const km = String(card.km);
    g.fillText(km, X - 8, y + 205); const kw = g.measureText(km).width;
    font(600, 80, DISP); g.fillStyle = C.snow; g.fillText("km", X + kw + 14, y + 205);
    y += 240;
    const boxes = [[card.races, t.shareRaces], [`${card.gain} m`, t.shareGain], [`${card.hrs} h`, t.shareCourse]];
    const bw = (MW - 40) / 3;
    boxes.forEach(([val, lab], i) => {
      const bx = X + i * (bw + 20);
      rrect(bx, y, bw, 150, 22); g.fillStyle = C.panel; g.fill(); g.strokeStyle = C.contour; g.lineWidth = 3; g.stroke();
      const fs = fit(String(val), 700, 72, DISP, bw - 40); g.fillStyle = C.snow; g.fillText(String(val), bx + 24, y + 24 + fs * 0.85);
      font(600, 26, MONO); g.fillStyle = C.grey; g.fillText(lab.toUpperCase(), bx + 24, y + 128);
    });
    y += 205;
    if (card.prs.length) {
      label(card.prsTitle, C.grey); y += 30;
      card.prs.slice(0, 3).forEach((pr) => {
        rrect(X, y, MW, 84, 18); g.fillStyle = C.panel; g.fill();
        font(700, 52, DISP); g.fillStyle = C.teal; g.fillText(pr.time, X + 28, y + 61);
        const tw = g.measureText(pr.time).width;
        font(500, 32, BODY); g.fillStyle = C.snow; g.fillText(pr.km, X + 60 + tw, y + 54);
        font(500, 30, MONO); g.fillStyle = C.grey; const pw = g.measureText(pr.pace).width; g.fillText(pr.pace, X + MW - 28 - pw, y + 54);
        y += 96;
      });
    }
  } else {
    label(card.title); y += 20;
    let ns = 104, lines;
    for (;;) { font(800, ns, DISP); lines = wrap(card.name, MW, 9); if (lines.length <= 2 || ns <= 60) break; ns -= 4; }
    if (lines.length > 2) lines = wrap(card.name, MW, 2);
    y += 14;
    g.fillStyle = C.snow;
    lines.forEach((ln) => { y += ns * 1.0; g.fillText(ln, X, y); });
    y += 62;
    font(500, 38, BODY); g.fillStyle = C.grey;
    g.fillText(card.when, X, y); y += 52;
    g.fillText(card.where, X, y); y += 44;
    // velika brojka: dani ili vreme
    const BH = 250;
    rrect(X, y, MW, BH, 28); g.fillStyle = C.panel; g.fill(); g.strokeStyle = card.big.accent || C.ochre; g.lineWidth = 4; g.stroke();
    // profil staze u kartici
    if (card.ridge) {
      g.save(); rrect(X, y, MW, BH, 28); g.clip();
      g.translate(X, y + BH - 70); g.scale(MW / 220, 70 / 46);
      const path = new Path2D(card.ridge.area); g.globalAlpha = 0.18; g.fillStyle = card.big.accent || C.ochre; g.fill(path);
      g.globalAlpha = 0.7; g.lineWidth = 1.2; g.strokeStyle = card.big.accent || C.ochre; g.stroke(new Path2D(card.ridge.line));
      g.restore();
    }
    const bigSize = fit(String(card.big.value), 800, card.big.size || 180, DISP, MW * 0.6);
    font(800, bigSize, DISP); g.fillStyle = card.big.accent || C.ochre;
    const bv = String(card.big.value); g.fillText(bv, X + 40, y + 60 + bigSize * 0.72);
    const bvw = g.measureText(bv).width;
    if (card.big.unit) { font(600, 48, BODY); g.fillStyle = C.snow; const lines2 = wrap(card.big.unit, MW - bvw - 100, 2); lines2.forEach((ln, i) => g.fillText(ln, X + 70 + bvw, y + 112 + i * 56)); }
    y += BH + 34;
    // oznake
    // u više redova (najviše 2); ako ne staje do podnožja, oznake se smanjuju
    let fs = 38, rows;
    const layout = (f) => {
      font(700, f, BODY); const ch2 = Math.round(f * 1.9), pad = Math.round(f * 0.74), out = []; let cx = X, row = 0;
      card.chips.forEach((ch) => {
        let txt = ch.text, w = g.measureText(txt).width + pad * 2;
        while (w > MW && txt.length > 4) { txt = txt.slice(0, -2).trimEnd() + "…"; w = g.measureText(txt).width + pad * 2; }
        if (cx > X && cx + w > X + MW) { cx = X; row++; }
        out.push({ ch, txt, x: cx, row, w }); cx += w + 16;
      });
      return { out, rows: row + 1, h: ch2, pad };
    };
    const room = H - 170 - 20 - y; // do linije podnožja
    for (;;) { rows = layout(fs); if ((rows.rows <= 2 && rows.rows * (rows.h + 14) - 14 <= room) || fs <= 26) break; fs -= 2; }
    font(700, fs, BODY);
    rows.out.forEach(({ ch, txt, x, row, w }) => {
      const cy = y + row * (rows.h + 14);
      rrect(x, cy, w, rows.h, rows.h / 2); g.fillStyle = ch.fill ? (ch.color || C.ochre) : "rgba(255,255,255,0.04)"; g.fill();
      if (!ch.fill) { g.strokeStyle = ch.mark ? C.ochre : C.contour; g.lineWidth = ch.mark ? 4 : 3; g.stroke(); }
      g.fillStyle = ch.fill ? C.slate : ch.mark ? C.ochre : C.snow; g.fillText(txt, x + rows.pad, cy + rows.h * 0.68);
    });
  }
  // podnožje
  g.fillStyle = C.contour; g.fillRect(X, H - 170, MW, 2);
  font(700, 44, DISP); g.fillStyle = C.snow; g.letterSpacing = "3px"; g.fillText("MOJE TRKE", X, H - 100); g.letterSpacing = "0px";
  font(500, 30, BODY); g.fillStyle = C.grey; g.fillText(t.shareFoot.replace(/^Moje trke · /, ""), X, H - 56);
  const get = t.shareGet; font(700, 32, BODY); const gw = g.measureText(get).width + 56;
  rrect(W - X - gw, H - 135, gw, 76, 38); g.fillStyle = C.ochre; g.fill();
  g.fillStyle = C.slate; g.fillText(get, W - X - gw + 28, H - 85);
  return c.toDataURL("image/png");
}

async function shareImage(dataUrl, name, text) {
  const b64 = dataUrl.split(",")[1];
  if (typeof window !== "undefined" && window.__nativeShareImage) return window.__nativeShareImage(name, b64, text);
  const blob = await (await fetch(dataUrl)).blob();
  const file = typeof File !== "undefined" ? new File([blob], name, { type: "image/png" }) : null;
  if (file && navigator.canShare && navigator.canShare({ files: [file] })) return navigator.share({ files: [file], text });
  const a = document.createElement("a");
  a.href = dataUrl; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  return "downloaded";
}

function ShareSheet({ card, onClose, onError }) {
  const t = useT();
  const [url, setUrl] = useState("");
  const ref = useRef(null);
  useEffect(() => {
    let alive = true;
    makeShareImage(card, t).then((u) => alive && setUrl(u)).catch(() => alive && onError());
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    ref.current?.focus();
    const esc = (e) => {
      if (e.key !== "Escape") return;
      const all = document.querySelectorAll('[aria-modal="true"]');
      if (all[all.length - 1] === ref.current) onClose();
    };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onClose]);
  const go = async () => {
    try { await shareImage(url, card.file, `${card.text}\n${PLAY_URL}`); onClose(); }
    catch (e) { if (!/cancel|abort/i.test(String((e && e.message) || e))) onError(); }
  };
  return (
    <div className="overlay overlay-sheet" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal modal-sheet share-sheet" role="dialog" aria-modal="true" aria-labelledby="sh-h" tabIndex={-1} ref={ref} data-testid="share-sheet">
        <header className="mf-head">
          <h2 id="sh-h" className="modal-h">{t.shareH}</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label={t.close} data-testid="share-close">
            <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" /></svg>
          </button>
        </header>
        <div className="mf-body share-body">
          {url ? <img className="share-img" src={url} alt={card.text} data-testid="share-img" /> : <div className="share-wait">{t.shareMaking}</div>}
          <p className="hint">{t.shareHint}</p>
        </div>
        <footer className="mf-foot">
          <button type="button" className="btn btn-outline" onClick={onClose}>{t.cancel}</button>
          <button type="button" className="btn btn-primary" onClick={go} disabled={!url} data-testid="share-go">
            <ShareIco /> {t.share}
          </button>
        </footer>
      </div>
    </div>
  );
}

const ShareIco = () => (
  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
    <circle cx="18" cy="5" r="2.6" fill="none" stroke="currentColor" strokeWidth="2" /><circle cx="6" cy="12" r="2.6" fill="none" stroke="currentColor" strokeWidth="2" /><circle cx="18" cy="19" r="2.6" fill="none" stroke="currentColor" strokeWidth="2" />
    <path d="M8.3 10.8l7.4-4.2M8.3 13.2l7.4 4.2" stroke="currentColor" strokeWidth="2" />
  </svg>
);

// Kartica „Moja sezona" — pregled jedne godine (decembar/januar: ljudi to rado dele).
function yearShareCard(year, list, t, lang) {
  const loc = lang === "sr" ? "sr-Latn-RS" : "en-GB";
  const fk = (k) => Number(Number(k).toFixed(1)).toLocaleString(loc);
  const km = list.reduce((a, x) => a + x.res.km, 0);
  const gain = list.reduce((a, x) => a + (x.res.gain || 0), 0);
  const secs = list.reduce((a, x) => a + x.res.secs, 0);
  const hrs = `${Math.floor(secs / 3600)}:${String(Math.floor((secs % 3600) / 60)).padStart(2, "0")}`;
  const longest = list.reduce((a, x) => (!a || x.res.km > a.res.km ? x : a), null);
  // najbrži tempo (sekunde po km) među svim rezultatima te godine
  const best = list.reduce((a, x) => (!a || x.res.secs / x.res.km < a.res.secs / a.res.km ? x : a), null);
  const ccs = [...new Set(list.map((x) => countryOf(x.race)))];
  const trail = list.filter((x) => x.race.type === "trail").length;
  return {
    kind: "year", file: `moje-trke-sezona-${year}.png`, title: t.yearH(year),
    km: Math.round(km), races: list.length, gain, hrs,
    rows: [
      [t.yearLongest, `${fk(longest.res.km)} km · ${longest.race.name}`],
      [t.yearBest, `${pace(best.res.secs, best.res.km)} · ${fk(best.res.km)} km · ${best.race.name}`],
      [t.yearCountries, `${ccs.map(flagOf).join(" ")}  ${ccs.length}`],
      [t.yearMix, `${trail} · ${list.length - trail}`],
    ],
    text: t.shareTextYear(year, Math.round(km), list.length),
  };
}

// Kartica za trku (sledeća trka / detalji / rezultat).
function raceShareCard(race, entry, t, lang) {
  const away = daysUntil(race.date);
  const cc = countryOf(race);
  let when = "";
  try { when = parseDate(race.date).toLocaleDateString(lang === "sr" ? "sr-Latn-RS" : "en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" }); } catch { when = race.date; }
  when = when.charAt(0).toUpperCase() + when.slice(1);
  const status = entry?.status;
  const res = entry?.result;
  const fmtKm = (k) => Number(Number(k).toFixed(1)).toLocaleString(lang === "sr" ? "sr-Latn-RS" : "en-GB");
  const { steepness } = raceLook(race);
  const chips = [{ text: race.type === "trail" ? t.tagTrail : t.tagCity }];
  let title, big, text;
  if (res) {
    title = t.shareResult;
    big = { value: fmtSecs(res.secs), unit: `${fmtKm(res.km)} km · ${pace(res.secs, res.km)}`, size: 170, accent: "var" };
    if (res.place) chips.push({ text: t.placeShort(res.place) });
    text = t.shareTextRes(race.name, fmtSecs(res.secs));
  } else {
    title = status === "registered" ? t.shareNext : t.shareRace;
    big = away > 0 ? { value: away, unit: t.shareDays(away) } : { value: "0", unit: t.shareToday };
    // Sve deonice trke (ne samo najduža); izabrana deonica je istaknuta.
    const kms = [...new Set(race.distances.map((x) => Number(Number(x.km).toFixed(1))))].filter((k) => k > 0).sort((a, b) => a - b);
    const pick = chosenKm(race, entry);
    if (kms.length > 4) chips.push({ text: `${kms.map(fmtKm).join(" · ")} km` });
    else kms.forEach((k) => chips.push({ text: `${fmtKm(k)} km`, mark: pick != null && Math.abs(k - pick) < 0.05 }));
    if (status) chips.push({ text: `✓ ${t[STATUS_KEY[status]]}`, fill: true });
    text = t.shareTextNext(race.name, away > 0 ? `${t.inDays(away)}` : t.shareToday);
  }
  if (big.accent === "var") big.accent = null;
  return {
    kind: "race", file: "moje-trke-trka.png", title, name: race.name, when,
    where: `${flagOf(cc)} ${race.city === "—" ? "" : race.city + ", "}${countryName(cc, lang)}`,
    big: res ? { ...big, accent: getComputedStyle(document.querySelector(".app") || document.documentElement).getPropertyValue("--teal").trim() || "#46B6A6" } : big,
    chips, text, ridge: ridgeline(race.id, steepness),
  };
}

/* --------------------------- utisak (feedback) --------------------------- */

const FEEDBACK_TO = "srdjanstojnic@gmail.com";

function Feedback({ onSent, onClose }) {
  const t = useT();
  const lang = useLang();
  const [rate, setRate] = useState(0);
  const [kind, setKind] = useState("");
  const [text, setText] = useState("");
  const [err, setErr] = useState("");

  useEffect(() => {
    const esc = (e) => {
      if (e.key !== "Escape") return;
      const all = document.querySelectorAll('[aria-modal="true"]');
      const me = all[all.length - 1];
      if (me && me.getAttribute("data-testid") === "feedback") onClose();
    };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onClose]);

  const submit = () => {
    if (!text.trim()) return setErr(t.errFb);
    const lines = [
      text.trim(),
      "",
      "—",
      rate ? `${t.fbRate} ${"★".repeat(rate)}${"☆".repeat(5 - rate)} (${rate}/5)` : "",
      kind ? `${t.fbType} ${t.fbTypes[kind]}` : "",
      `Jezik: ${lang} · ${new Date().toISOString().slice(0, 10)}`,
    ].filter((x, i) => x !== "" || i === 1);
    const subj = `${t.fbSubject}${kind ? ` (${t.fbTypes[kind]})` : ""}`;
    const url = `mailto:${FEEDBACK_TO}?subject=${encodeURIComponent(subj)}&body=${encodeURIComponent(lines.join("\n"))}`;
    try { window.location.href = url; } catch {}
    onSent();
  };

  const footer = (
    <>
      <button type="button" className="btn btn-outline" onClick={onClose}>{t.cancel}</button>
      <button type="button" className="btn btn-primary" onClick={submit} data-testid="fb-send">{t.fbSend}</button>
    </>
  );

  return (
    <FormSheet titleId="fb-h" title={t.fbH} onClose={onClose} onSubmit={submit} footer={footer} testid="feedback">
      <p className="req-note">{t.fbIntro}</p>
      <div className="fld">
        <span className="lab">{t.fbRate}</span>
        <div className="stars" role="radiogroup" aria-label={t.fbRate}>
          {[1, 2, 3, 4, 5].map((n) => (
            <button key={n} type="button" role="radio" aria-checked={rate === n} aria-label={t.fbRateAria(n)}
              className={`star${n <= rate ? " star-on" : ""}`} onClick={() => setRate(rate === n ? 0 : n)} data-testid={`fb-star-${n}`}>
              <svg viewBox="0 0 24 24" width="30" height="30" aria-hidden="true"><path d="M12 3.2l2.6 5.6 6.1.7-4.5 4.2 1.2 6L12 16.8 6.6 19.7l1.2-6-4.5-4.2 6.1-.7z" fill="currentColor" /></svg>
            </button>
          ))}
        </div>
      </div>
      <div className="fld fb-kind">
        <span className="lab">{t.fbType}</span>
        <div className="fb-chips">
          {Object.entries(t.fbTypes).map(([k, label]) => (
            <button key={k} type="button" className="fb-chip" aria-pressed={kind === k} onClick={() => setKind(kind === k ? "" : k)} data-testid={`fb-kind-${k}`}>{label}</button>
          ))}
        </div>
      </div>
      <div className="fld">
        <label className="lab" htmlFor="fb-text">{t.fbText} <Req /></label>
        <textarea id="fb-text" className={`input r-note${err ? " input-bad" : ""}`} rows={5} maxLength={2000} value={text}
          onChange={(e) => { setText(e.target.value); if (err) setErr(""); }} placeholder={t.fbTextPh} data-testid="fb-text" />
        {err && <p className="err" role="alert" data-testid="fb-err">{err}</p>}
        <span className="hint">{t.fbNote}</span>
      </div>
    </FormSheet>
  );
}

/* --------------------------- uvod (onboarding) --------------------------- */

const ONB_KEY = "trke-uvod";

function Onboarding({ raceCount, countryCount, onDone, onLang }) {
  const t = useT();
  const [i, setI] = useState(0);
  const ref = useRef(null);
  const start = useRef(null);
  const N = 4;

  useEffect(() => {
    ref.current?.focus();
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const key = (e) => {
      if (e.key === "Escape") onDone();
      if (e.key === "ArrowRight") setI((v) => Math.min(N - 1, v + 1));
      if (e.key === "ArrowLeft") setI((v) => Math.max(0, v - 1));
    };
    window.addEventListener("keydown", key);
    return () => { document.body.style.overflow = prev; window.removeEventListener("keydown", key); };
  }, [onDone]);

  const next = () => (i < N - 1 ? setI(i + 1) : onDone());
  const down = (e) => { start.current = e.clientX ?? (e.touches && e.touches[0].clientX); };
  const up = (e) => {
    if (start.current == null) return;
    const x = e.clientX ?? (e.changedTouches && e.changedTouches[0].clientX);
    const dx = x - start.current;
    start.current = null;
    if (dx < -50) setI((v) => Math.min(N - 1, v + 1));
    else if (dx > 50) setI((v) => Math.max(0, v - 1));
  };

  const Ico = ({ children }) => (
    <div className="onb-ico" aria-hidden="true">
      <svg viewBox="0 0 24 24" width="44" height="44">{children}</svg>
    </div>
  );

  const slides = [
    {
      h: t.onb1H,
      p: t.onb1P(raceCount, countryCount),
      art: <div className="onb-banner" role="img" aria-label={t.heroAlt} style={{ backgroundImage: `url(${BANNER})` }} />,
    },
    {
      h: t.onb2H,
      p: t.onb2P,
      art: (
        <>
          <Ico><circle cx="11" cy="11" r="6.5" fill="none" stroke="currentColor" strokeWidth="2.2" /><path d="M16 16l4.5 4.5" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" /></Ico>
          <div className="onb-demo" aria-hidden="true">
            <span className="onb-search">{t.search}</span>
            <span className="onb-chips"><span className="tag tag-trail">{t.tagTrail}</span><span className="tag tag-city">{t.tagCity}</span><span className="onb-chip">{flagOf("RS")} {countryShort("RS", "sr")}</span></span>
          </div>
        </>
      ),
    },
    {
      h: t.onb3H,
      p: t.onb3P,
      art: (
        <>
          <Ico><path d="M18 8a6 6 0 1 0-12 0c0 6-2 7-2 7h16s-2-1-2-7M13.7 20a2 2 0 0 1-3.4 0" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></Ico>
          <div className="seg onb-seg" aria-hidden="true">
            <span className="seg-btn">{t.chipInterested}</span>
            <span className="seg-btn" aria-pressed="true">{t.chipRegistered}</span>
            <span className="seg-btn">{t.chipDone}</span>
          </div>
        </>
      ),
    },
    {
      h: t.onb4H,
      p: t.onb4P,
      art: (
        <>
          <Ico><path d="M5 20V11M12 20V5M19 20v-7" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" /></Ico>
          <div className="onb-res" aria-hidden="true">
            <span className="res-time">1:44:05</span>
            <span className="pr">🏅 {t.pr(t.onbStart === "Počni" ? "21,1" : "21.1")}</span>
          </div>
        </>
      ),
    },
  ];
  const sl = slides[i];

  return (
    <div className="onb" role="dialog" aria-modal="true" aria-labelledby="onb-h" tabIndex={-1} ref={ref} data-testid="onboarding"
      onPointerDown={down} onPointerUp={up}>
      <div className="onb-top">
        <button type="button" className="lang-btn onb-lang" onClick={onLang} aria-label={t.langSwitch} data-testid="onb-lang">{t.langOther}</button>
        <button type="button" className="btn btn-ghost" onClick={onDone} data-testid="onb-skip">{t.onbSkip}</button>
      </div>
      <div className="onb-body" key={i}>
        <div className="onb-art">{sl.art}</div>
        <h2 id="onb-h" className="onb-h">{sl.h}</h2>
        <p className="onb-p">{sl.p}</p>
      </div>
      <div className="onb-foot">
        <div className="onb-dots" role="tablist">
          {slides.map((_, k) => (
            <button key={k} type="button" role="tab" aria-selected={k === i} aria-label={`${k + 1} / ${N}`} className="onb-dot" onClick={() => setI(k)} />
          ))}
        </div>
        <button type="button" className="btn btn-primary onb-next" onClick={next} data-testid="onb-next">
          {i < N - 1 ? t.onbNext : t.onbStart}
        </button>
      </div>
    </div>
  );
}

/* --------------------------- filteri ------------------------------ */

const SORTS = ["date", "kmDesc", "kmAsc", "country"];
const SORT_LABEL = { date: "sortDate", kmDesc: "sortKmDesc", kmAsc: "sortKmAsc", country: "sortCountry" };
const maxKm = (r) => (r.distances.length ? Math.max(...r.distances.map((d) => d.km)) : -1);


// Filteri › U blizini: krug oko lokacije telefona ili izabranog grada.
function NearPick({ f }) {
  const t = useT();
  const lang = useLang();
  const [busy, setBusy] = useState(false);
  const near = f.near || { r: 0, at: null };
  const locate = (r) => {
    const done = (lat, lon) => { setBusy(false); f.setNear({ r: r || near.r || 50, at: { lat: Math.round(lat * 1000) / 1000, lon: Math.round(lon * 1000) / 1000, gps: 1 } }); };
    const fail = (kind) => { setBusy(false); f.onToast && f.onToast(kind === "off" ? "nearOff" : kind === "denied" ? "nearNoPerm" : "nearDenied"); };
    if (typeof window !== "undefined" && typeof window.__geo === "function") {
      setBusy(true);
      window.__geo().then((p) => done(p.lat, p.lon), (e) => fail(e && e.kind));
      return;
    }
    if (typeof navigator === "undefined" || !navigator.geolocation) { f.onToast && f.onToast("nearDenied"); return; }
    setBusy(true);
    const opt = (hi) => ({ enableHighAccuracy: hi, timeout: hi ? 25000 : 15000, maximumAge: 15 * 60 * 1000 });
    navigator.geolocation.getCurrentPosition(
      (pos) => done(pos.coords.latitude, pos.coords.longitude),
      (e) => {
        if (e && e.code === 1) return fail("denied");
        // grub položaj nije stigao — još jednom preko GPS-a
        navigator.geolocation.getCurrentPosition((pos) => done(pos.coords.latitude, pos.coords.longitude), (e2) => fail(e2 && e2.code === 1 ? "denied" : e2 && e2.code === 2 ? "off" : "fail"), opt(true));
      },
      opt(false)
    );
  };
  const pick = (r) => { if (!r) return f.setNear({ ...near, r: 0 }); f.setNear({ ...near, r }); if (!near.at) locate(r); };
  const city = near.at && !near.at.gps ? near.at.label : "";
  const label = near.at ? (near.at.gps ? t.nearMeLbl : (NEAR_CITIES.find((c) => c[0] === near.at.label) || [near.at.label, near.at.label])[lang === "sr" ? 0 : 1]) : "";
  return (
    <div className="fld" data-testid="near">
      <span className="lab">{t.nearLbl}</span>
      <div className="dist-chips" role="group" aria-label={t.nearLbl}>
        {[0, 25, 50, 100].map((r) => (
          <button key={r} type="button" className={`chip${near.r === r ? " chip-on" : ""}`} aria-pressed={near.r === r} onClick={() => pick(r)} data-testid={`near-${r}`}>{r ? `${r} km` : t.all}</button>
        ))}
      </div>
      {near.r > 0 && (
        <div className="near-from">
          <button type="button" className={`btn btn-outline btn-sm${near.at && near.at.gps ? " on" : ""}`} onClick={() => locate(near.r)} disabled={busy} data-testid="near-gps">
            <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" strokeWidth="2" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /><circle cx="12" cy="12" r="7.5" fill="none" stroke="currentColor" strokeWidth="2" /></svg>
            {busy ? "…" : t.nearMe}
          </button>
          <select className="input" value={city} onChange={(e) => { const c = NEAR_CITIES.find((x) => x[0] === e.target.value); if (c) f.setNear({ r: near.r, at: { lat: c[2], lon: c[3], label: c[0] } }); }} data-testid="near-city" aria-label={t.nearPick}>
            <option value="">{t.nearPick}</option>
            {nearGroups(lang).map(([cc, list]) => <optgroup key={cc} label={countryName(cc, lang)}>{list.map((c) => <option key={c[0]} value={c[0]}>{lang === "sr" ? c[0] : c[1]}</option>)}</optgroup>)}
          </select>
        </div>
      )}
      {near.r > 0 && <p className="hint">{near.at ? t.nearFrom(near.r, label, !!near.at.gps) : t.nearNeed}</p>}
    </div>
  );
}

function FilterSheet({ f, count, countryChips, monthOptions, onReset, onClose }) {
  const t = useT();
  const lang = useLang();
  const first = useRef(null);

  useEffect(() => { first.current?.focus(); }, []);
  useEffect(() => {
    const esc = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", esc);
      document.body.style.overflow = prev;
    };
  }, [onClose]);

  const Seg = ({ value, set, opts, testPrefix }) => (
    <div className="seg seg-wide" role="group">
      {opts.map(([v, label]) => (
        <button key={v} type="button" className="seg-btn" aria-pressed={value === v} onClick={() => set(v)} data-testid={`${testPrefix}${v}`}>
          {label}
        </button>
      ))}
    </div>
  );

  return (
    <div className="overlay overlay-sheet" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal modal-sheet" role="dialog" aria-modal="true" aria-labelledby="flt-h" data-testid="filter-sheet">
        <header className="mf-head">
          <h2 id="flt-h" className="modal-h">{t.filters}</h2>
          <button ref={first} type="button" className="icon-btn" onClick={onClose} aria-label={t.close} data-testid="filter-close">
            <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
            </svg>
          </button>
        </header>
        <div className="mf-body sheet-body">
          <div className="grid2">
            <div className="fld">
              <label className="lab" htmlFor="f-country">{t.country}</label>
              <select id="f-country" className="input" value={f.country} onChange={(e) => f.setCountry(e.target.value)} data-testid="f-country">
                <option value="all">{t.allCountries}</option>
                {countryChips.map((cc) => (
                  <option key={cc} value={cc}>{flagOf(cc)} {countryShort(cc, lang)}</option>
                ))}
              </select>
            </div>
            <div className="fld">
              <label className="lab" htmlFor="f-month">{t.month}</label>
              <select id="f-month" className="input" value={f.month} onChange={(e) => f.setMonth(e.target.value)} data-testid="f-month">
                <option value="all">{t.allMonths}</option>
                {monthOptions.map((o) => (
                  <option key={o.key} value={o.key}>{o.label}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="fld">
            <span className="lab">{t.surfaceLbl}</span>
            <Seg value={f.type} set={f.setType} opts={[["all", t.all], ["trail", t.trail], ["city", t.city]]} testPrefix="f-" />
          </div>

          <div className="fld">
            <span className="lab">{t.fDist}</span>
            <DistChips value={f.dist} onChange={f.setDist} />
          </div>

          <NearPick f={f} />

          <div className="fld">
            <span className="lab">{t.showLbl}</span>
            <div className="toggles">
              {[[f.mine, f.setMine, t.mine, "f-mine"], [f.interested, f.setInterested, t.interested, "f-interested"], [f.showPast, f.setShowPast, t.past, "f-past"]].map(([on, set, label, id]) => (
                <button key={id} type="button" className="toggle" role="switch" aria-checked={on} onClick={() => set((v) => !v)} data-testid={id}>
                  <span className="toggle-track" aria-hidden="true"><span className="toggle-knob" /></span>
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="fld">
            <label className="lab" htmlFor="f-sort">{t.sort}</label>
            <select id="f-sort" className="input" value={f.sort} onChange={(e) => f.setSort(e.target.value)} data-testid="f-sort">
              {SORTS.map((k) => (
                <option key={k} value={k}>{t[SORT_LABEL[k]]}</option>
              ))}
            </select>
          </div>
        </div>
        <footer className="mf-foot">
          <button type="button" className="btn btn-outline mr-auto" onClick={onReset} data-testid="f-reset">{t.clearAll}</button>
          <button type="button" className="btn btn-primary" onClick={onClose} data-testid="f-apply">{t.showN(count)}</button>
        </footer>
      </div>
    </div>
  );
}

/* ----------------------------- app ------------------------------- */

export default function App() {
  const [lang, setLang] = useState(detectLang);
  const t = STR[lang];
  const [state, setState] = useState(EMPTY_STATE);
  const [loading, setLoading] = useState(true);
  const [saveErr, setSaveErr] = useState("");
  const [storageOff, setStorageOff] = useState(false);
  const [acct, setAcct] = useState(null);
  const [supCount, setSupCount] = useSupportCount();
  const billing = useBilling();
  const [update, setUpdate] = useState(null);
  // Opciono ažuriranje: samo u Android aplikaciji, ako je na Play-u noviji build; „Kasnije" odlaže 3 dana.
  useEffect(() => {
    if (typeof window === "undefined" || !window.__appInfo) return;
    let alive = true;
    (async () => {
      try {
        const info = await window.__appInfo();
        const mine = parseInt(info && info.build, 10);
        const res = await fetch(UPDATE_URL, { cache: "no-store" });
        if (!res.ok) return;
        const v = await res.json();
        const latest = parseInt(v && v.build, 10);
        if (!(mine > 0) || !(latest > mine) || typeof v.version !== "string") return;
        let snooze = null;
        try { const r = await window.storage.get(UPDATE_KEY); snooze = JSON.parse(r.value); } catch {}
        if (snooze && snooze.build === latest && snooze.until > Date.now()) return;
        if (alive) setUpdate({ build: latest, version: v.version, notes: v.notes && typeof v.notes === "object" ? v.notes : null });
      } catch {}
    })();
    return () => { alive = false; };
  }, []);
  const laterUpdate = useCallback(() => {
    setUpdate((u) => {
      if (u) { try { window.storage.set(UPDATE_KEY, JSON.stringify({ build: u.build, until: Date.now() + UPDATE_SNOOZE_DAYS * 864e5 })).catch(() => {}); } catch {} }
      return null;
    });
  }, []);
  const [syncSt, setSyncSt] = useState({ s: "idle", at: "" });
  const [delAcct, setDelAcct] = useState(false);
  const stateRef = useRef(state);
  stateRef.current = state;
  const syncMeta = useRef(null);
  const syncBusy = useRef(false);
  const [q, setQ] = useState("");
  const [type, setType] = useState("all");
  const [dist, setDist] = useState("all");
  const [view, setViewS] = useState(() => { try { return localStorage.getItem(VIEW_KEY) === "map" ? "map" : "list"; } catch { return "list"; } });
  const setView = useCallback((x) => { setViewS(x); try { localStorage.setItem(VIEW_KEY, x); } catch {} }, []);
  const [nfPref, setNfPrefS] = useState(nfLoad);
  const setNfPref = useCallback((o) => { setNfPrefS(o); try { localStorage.setItem(NF_KEY, JSON.stringify(o)); } catch {} }, []);
  const [country, setCountry] = useState("all");
  const [month, setMonth] = useState("all");
  const [mine, setMine] = useState(false);
  const [interested, setInterested] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const [showPast, setShowPast] = useState(false);
  const [sort, setSort] = useState("date");
  const [near, setNearS] = useState(nearLoad);
  const setNear = useCallback((o) => { setNearS(o); nearSave(o); }, []);
  const [chalFor, setChalFor] = useState(null);
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState(null);
  const [detailId, setDetailId] = useState(null);
  const [logId, setLogId] = useState(null);
  const [tab, setTab] = useState("home");
  const [profSub, setProfSub] = useState("prof");
  const [onb, setOnb] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showFb, setShowFb] = useState(false);
  const [shareCard, setShareCard] = useState(null);
  const [newSeen, setNewSeen] = useState(true);
  const [homeCC, setHomeCC] = useState("RS");
  const [wiping, setWiping] = useState(false);
  const [importing, setImporting] = useState(null);
  const importRef = useRef(null);
  const [permission, setPermission] = useState(
    nativeLN() ? "default" : typeof Notification !== "undefined" ? Notification.permission : "unsupported"
  );
  const [toast, setToast] = useState("");
  const ready = useRef(false);

  useEffect(() => {
    let alive = true;
    loadState().then((s) => {
      if (!alive) return;
      setState(s);
      setLoading(false);
      ready.current = true;
    });
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    if (!ready.current) return;
    let cancelled = false;
    const payload = JSON.stringify(state);

    const write = async (attempt) => {
      if (storageOff) return;
      const res = await writeVerified(STORE_KEY, payload);
      if (cancelled) return;
      if (res.ok) {
        setSaveErr("");
      } else if (attempt < 2) {
        setTimeout(() => write(attempt + 1), 700);
      } else {
        // Three verified failures mean this context truly can't persist.
        setStorageOff(true);
        setSaveErr(res.reason);
      }
    };

    // Collapse rapid edits into a single write so we never trip the rate limit.
    const saveTimer = setTimeout(() => write(0), 400);
    return () => {
      cancelled = true;
      clearTimeout(saveTimer);
    };
  }, [state, storageOff]);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(""), toast && toast.undo ? 6000 : 2600);
    return () => clearTimeout(timer);
  }, [toast]);

  // A saved language choice beats the browser guess.
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const r = await window.storage.get(LANG_KEY);
        if (alive && r && STR[r.value]) setLang(r.value);
      } catch {
        // Nothing saved yet, or storage is off — the browser guess stands.
      }
    })();
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    try { document.documentElement.lang = lang; document.title = STR[lang].appTitle; } catch {}
  }, [lang]);

  const switchLang = useCallback(() => {
    setLang((cur) => {
      const next = cur === "sr" ? "en" : "sr";
      try { window.storage.set(LANG_KEY, next).catch(() => {}); } catch {}
      return next;
    });
  }, []);

  const [calendar, setCalendar] = useState(() => {
    if (typeof SEED_COUNTRIES !== "undefined") setCalCountries(SEED_COUNTRIES);
    return { generated: SEED_GENERATED, races: SEED_RACES };
  });
  // Android: AdMob (EU) traži dugme za promenu saglasnosti; shell postavlja window.__adPrivacy.
  const [adPrivacy, setAdPrivacy] = useState(() => typeof window !== "undefined" && !!window.__adPrivacy);
  useEffect(() => {
    const on = () => setAdPrivacy(!!window.__adPrivacy);
    window.addEventListener("adprivacy", on);
    return () => window.removeEventListener("adprivacy", on);
  }, []);

  useEffect(() => {
    let alive = true;
    let best = SEED_GENERATED;
    const take = (cal) => {
      if (!alive || !cal || cal.generated <= best) return false;
      best = cal.generated;
      setCalCountries(cal.countries);
      setCalendar(cal);
      return true;
    };
    (async () => {
      try {
        const saved = await window.storage.get(REMOTE_KEY);
        take(cleanRemote(JSON.parse(saved.value)));
      } catch {}
      try {
        const ctl = typeof AbortController !== "undefined" ? new AbortController() : null;
        const timer = setTimeout(() => ctl && ctl.abort(), 10000);
        const res = await fetch(REMOTE_URL, { cache: "no-store", signal: ctl ? ctl.signal : undefined });
        clearTimeout(timer);
        if (!res.ok) return;
        const cal = cleanRemote(await res.json());
        if (take(cal)) {
          try { await window.storage.set(REMOTE_KEY, JSON.stringify(cal)); } catch {}
        }
      } catch {}
    })();
    return () => { alive = false; };
  }, []);

  const races = useMemo(
    () =>
      [...calendar.races.map((r) => (lang === "en" && r.cityEn ? { ...r, city: r.cityEn } : r)), ...state.custom]
        .map((r) => applyEdit(r, state.edits[r.id]))
        .sort((a, b) => a.date.localeCompare(b.date)),
    [calendar, state.custom, state.edits, lang]
  );

  const setStatus = useCallback((id, status) => {
    setState((s) => {
      const cur = s.tracking[id];
      const next = { ...s.tracking };
      if (cur?.status === status) {
        // Toggling a status off must not silently discard a finish time.
        if (cur.result) next[id] = { status: null, result: cur.result };
        else delete next[id];
      } else {
        next[id] = { ...(cur || {}), status };
      }
      return { ...s, tracking: next };
    });
  }, []);

  const setLeg = useCallback((id, km) => {
    setState((s) => {
      const cur = s.tracking[id];
      if (!cur) return s;
      const e = { ...cur };
      if (km > 0) e.km = km; else delete e.km;
      return { ...s, tracking: { ...s.tracking, [id]: e } };
    });
  }, []);

  const clearRace = useCallback((id) => {
    // Poništavanje briše i upisano vreme, pa nudi „Vrati" nekoliko sekundi.
    let prev;
    setState((s) => {
      prev = s.tracking[id];
      const next = { ...s.tracking };
      delete next[id];
      return { ...s, tracking: next };
    });
    setToast({ k: "toastCleared", undo: () => {
      if (prev) setState((s) => ({ ...s, tracking: { ...s.tracking, [id]: prev } }));
      setToast("");
    } });
  }, []);

  const saveResult = useCallback((id, result) => {
    setState((s) => ({ ...s, tracking: { ...s.tracking, [id]: { status: "done", result } } }));
    setRateDue(true);
    setLogId(null);
    setToast(["toastSaved", fmtSecs(result.secs)]);
  }, []);

  const saveEdit = useCallback((id, edit) => {
    setState((s) => ({ ...s, edits: { ...s.edits, [id]: edit } }));
    setEditing(null);
    setToast("toastFixed");
  }, []);

  const resetEdit = useCallback((id) => {
    setState((s) => {
      const next = { ...s.edits };
      delete next[id];
      return { ...s, edits: next };
    });
    setEditing(null);
    setToast("toastRestored");
  }, []);

  const addRace = useCallback((race) => {
    setState((s) => ({ ...s, custom: [...s.custom, race] }));
    setAdding(false);
    setToast("toastAdded");
  }, []);

  const deleteRace = useCallback((id) => {
    setState((s) => {
      const tracking = { ...s.tracking };
      const edits = { ...s.edits };
      delete tracking[id];
      delete edits[id];
      return { ...s, custom: s.custom.filter((r) => r.id !== id), tracking, edits };
    });
    setEditing(null);
    setDetailId(null);
    setToast("toastDeleted");
  }, []);

  const closeDetail = useCallback(() => setDetailId(null), []);

  // Uvod pri prvom otvaranju. Ko već ima podatke (stara verzija), ne vidi ga.
  useEffect(() => {
    if (loading) return;
    (async () => {
      let seen = false;
      try { const r = await window.storage.get(ONB_KEY); seen = !!(r && r.value); } catch {}
      if (seen) return;
      if (Object.keys(state.tracking).length || state.custom.length) {
        try { await window.storage.set(ONB_KEY, "1"); } catch {}
      } else setOnb(true);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading]);
  useEffect(() => {
    (async () => {
      try { const r = await window.storage.get(NEW_KEY); setNewSeen(!!(r && r.value)); } catch { setNewSeen(false); }
    })();
  }, []);
  const openNew = useCallback(() => {
    setShowNew(true);
    setNewSeen(true);
    try { window.storage.set(NEW_KEY, "1").catch(() => {}); } catch {}
  }, []);
  const closeNew = useCallback(() => setShowNew(false), []);
  const closeFb = useCallback(() => setShowFb(false), []);
  const closeShare = useCallback(() => setShareCard(null), []);
  const finishOnb = useCallback(() => {
    setOnb(false);
    try { window.storage.set(ONB_KEY, "1").catch(() => {}); } catch {}
    try { window.scrollTo(0, 0); } catch {}
  }, []);

  const goTab = useCallback((k) => {
    setTab(k);
    try { window.scrollTo(0, 0); } catch {}
  }, []);
  // „Pronađi trku" / „Sve trke": lista trka, po želji samo jedna zemlja.
  const findRaces = useCallback((cc) => {
    if (typeof cc === "string") setCountry(cc);
    goTab("races");
  }, [goTab]);
  const pickHomeCC = useCallback((cc) => {
    setHomeCC(cc);
    try { window.storage.set(HOME_CC_KEY, cc).catch(() => {}); } catch {}
  }, []);
  useEffect(() => {
    (async () => {
      try { const r = await window.storage.get(HOME_CC_KEY); if (r && r.value) setHomeCC(r.value); } catch {}
    })();
  }, []);
  // Android „nazad": sa drugog taba prvo na Početnu (shell pita window.__tabBack).
  useEffect(() => {
    window.__tabBack = () => {
      if (tab === "home") return false;
      goTab("home");
      return true;
    };
    return () => { delete window.__tabBack; };
  }, [tab, goTab]);
  const closeLog = useCallback(() => setLogId(null), []);

  const resetAll = useCallback(() => {
    setState(EMPTY_STATE);
    setWiping(false);
    setToast("toastWiped");
  }, []);

  // ---- Sinhronizacija sa nalogom ----
  // Pravilo: ako je na nalogu nešto novo sa drugog uređaja, a ovde nije bilo izmena od
  // poslednje sinhronizacije — uzima se stanje sa naloga (tako rade i brisanja).
  // Ako su menjana oba, spajaju se (kod istih trka pobeđuje nalog). Zatim se šalje rezultat.
  const loadMeta = useCallback(async () => {
    if (syncMeta.current) return syncMeta.current;
    let m = { uid: "", last: "", hash: "" };
    try {
      const r = await window.storage.get(SYNC_KEY);
      const v = r && r.value ? JSON.parse(r.value) : null;
      if (v && typeof v.uid === "string") m = { uid: v.uid, last: String(v.last || ""), hash: String(v.hash || "") };
    } catch {}
    syncMeta.current = m;
    return m;
  }, []);
  const saveMeta = useCallback((m) => {
    syncMeta.current = m;
    try { window.storage.set(SYNC_KEY, JSON.stringify(m)).catch(() => {}); } catch {}
  }, []);

  const syncNow = useCallback(async (user) => {
    if (!cloudAvailable() || !user || !user.uid || syncBusy.current) return;
    syncBusy.current = true;
    setSyncSt((x) => ({ s: "busy", at: x.at }));
    try {
      const ref = `users/${user.uid}`;
      const saved = await loadMeta();
      const m = saved.uid === user.uid ? saved : { uid: user.uid, last: "", hash: "" };
      const cloud = parseCloud(await window.__cloud.get(ref));
      const cur = stateRef.current;
      const localDirty = hashStr(syncJson(cur)) !== m.hash;
      let next = cur;
      if (cloud && (cloud.updated !== m.last || !m.last)) {
        const merged = localDirty || !m.last ? mergeStates({ ...cur }, { ...cloud.data, notified: {} }) : { ...cloud.data };
        next = { tracking: merged.tracking, custom: merged.custom, edits: merged.edits, notified: cur.notified };
      }
      const json = syncJson(next);
      let last = cloud ? cloud.updated : "";
      if (!cloud || json !== syncJson(cloud.data)) {
        last = new Date().toISOString();
        await window.__cloud.set(ref, { data: json, updated: last, v: 1 });
      }
      if (next !== cur && json !== syncJson(cur)) setState(next);
      saveMeta({ uid: user.uid, last, hash: hashStr(json) });
      setSyncSt({ s: "ok", at: new Date().toISOString() });
    } catch {
      setSyncSt((x) => ({ s: "err", at: x.at }));
    } finally {
      syncBusy.current = false;
    }
  }, [loadMeta, saveMeta]);

  // Ko je prijavljen (pri pokretanju i kad se promeni).
  useEffect(() => {
    if (!cloudAvailable()) return;
    let alive = true;
    window.__auth.current().then((u) => { if (alive) setAcct(u && u.uid ? u : null); }).catch(() => {});
    return () => { alive = false; };
  }, []);

  // Posle svake izmene (i pri pokretanju) pošalji na nalog, sa malim zakašnjenjem.
  useEffect(() => {
    if (!acct || loading) return;
    const timer = setTimeout(() => syncNow(acct), 2500);
    return () => clearTimeout(timer);
  }, [acct, loading, state, syncNow]);

  // Povratak u aplikaciju: povuci izmene sa drugih uređaja.
  useEffect(() => {
    if (!acct) return;
    const onVis = () => { if (document.visibilityState === "visible") syncNow(acct); };
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, [acct, syncNow]);

  const signIn = useCallback(async () => {
    try {
      const u = await window.__auth.signIn();
      if (!u || !u.uid) return;
      setAcct(u);
      setToast("toastSignedIn");
    } catch (e) {
      if (!isCancel(e)) setToast("errSignIn");
    }
  }, []);

  const signOut = useCallback(async () => {
    try { await window.__auth.signOut(); } catch {}
    setAcct(null);
    setSyncSt({ s: "idle", at: "" });
    saveMeta({ uid: "", last: "", hash: "" });
    setToast("toastSignedOut");
  }, [saveMeta]);

  const deleteAccount = useCallback(async () => {
    if (!acct) return;
    try {
      await window.__cloud.del(`users/${acct.uid}`);
      try {
        await window.__auth.remove();
      } catch (e) {
        // Google traži skorašnju prijavu za brisanje — prijavi ponovo pa obriši.
        if (isCancel(e)) throw e;
        await window.__auth.signIn();
        await window.__auth.remove();
      }
      setAcct(null);
      setDelAcct(false);
      setSyncSt({ s: "idle", at: "" });
      saveMeta({ uid: "", last: "", hash: "" });
      setToast("toastAcctDeleted");
    } catch {
      setDelAcct(false);
      setToast("errAcctDelete");
    }
  }, [acct, saveMeta]);

  const exportData = useCallback(async () => {
    const d = new Date();
    const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    try {
      const how = await saveBackupFile(`moje-trke-rezervna-kopija-${day}.json`, buildBackup(state));
      setToast(how === "saved" && typeof window !== "undefined" && window.__nativeSaveFile ? "toastExportedDocs" : "toastExported");
    } catch (e) {
      // Zatvoren prozor „Deli” nije greška.
      if (!/cancel/i.test(String((e && e.message) || e))) setToast("errExport");
    }
  }, [state]);

  const pickImport = useCallback((e) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = "";
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const info = parseBackup(String(reader.result || ""));
      if (info) setImporting(info);
      else setToast("errImport");
    };
    reader.onerror = () => setToast("errImport");
    reader.readAsText(file);
  }, []);

  const applyImport = useCallback((mode) => {
    if (!importing) return;
    const incoming = importing.data;
    setState((s) => (mode === "replace" ? incoming : mergeStates(s, incoming)));
    setImporting(null);
    setToast("toastImported");
  }, [importing]);

  const chal = useChallenges(acct, races, state.tracking);
  const pub = usePublicChallenge(acct, races, state.tracking, chal.myName);
  const goal = useGoal(races, state.tracking);
  // Kod izazova upisan pre prijave: posle prijave korisnik se sam pridružuje.
  useEffect(() => {
    if (!chal.uid) return;
    let code = "";
    try { code = localStorage.getItem(CHAL_PEND_KEY) || ""; } catch {}
    if (!code) return;
    try { localStorage.removeItem(CHAL_PEND_KEY); } catch {}
    chal.join(code).then(() => setToast("toastChalJoined")).catch((e) => setToast(String(e && e.message) === "full" ? "chalFull" : "toastChalPendFail"));
  }, [chal.uid]);
  const [goalEdit, setGoalEdit] = useState(false);
  const achState = useAchievements(races, state.tracking, chal.wins);
  const openAch = useCallback(() => { setProfSub("ach"); setTab("profile"); try { window.scrollTo(0, 0); } catch {} }, []);
  // „Svi izazovi" vodi pravo na karticu Izazovi prijatelja (Profil › Dostignuća), bez skrolovanja ručno.
  const openChal = useCallback(() => {
    setProfSub("ach"); setTab("profile");
    let n = 0;
    const go = () => {
      const z = document.querySelector('[data-testid="chal-zone"]');
      if (z) { const y = z.getBoundingClientRect().top + window.scrollY - 12; try { window.scrollTo({ top: Math.max(0, y), behavior: "auto" }); } catch { window.scrollTo(0, y); } }
      else if (n++ < 20) requestAnimationFrame(go);
    };
    requestAnimationFrame(go);
  }, []);
  const stats = useMemo(() => {
    let km = 0, gain = 0, done = 0, reg = 0;
    for (const [id, e] of Object.entries(state.tracking)) {
      if (e.status === "registered") reg++;
      if (e.status === "done" && e.result) {
        done++;
        km += e.result.km;
        gain += e.result.gain;
      } else if (e.status === "done") done++;
    }
    const upcoming = races
      .filter((r) => state.tracking[r.id]?.status === "registered" && daysUntil(r.date) >= 0)
      .sort((a, b) => a.date.localeCompare(b.date))[0];
    return { km: Math.round(km), gain, done, reg, upcoming };
  }, [state.tracking, races]);
  const nextWx = useWeather(stats.upcoming);
  // Widget na početnom ekranu telefona (Android): sledeća trka, prognoza i godišnji cilj.
  useEffect(() => {
    if (typeof window === "undefined" || !window.__widgetSet) return;
    const n = stats.upcoming;
    const kmN = n && n.distances.length ? chosenKm(n, state.tracking[n.id]) || Math.max(...n.distances.map((x) => x.km)) : 0;
    const gk = goal.done ? goal.done.km : 0;
    const d = {
      lang,
      name: n ? n.name : "",
      meta: n ? [lang === "en" && n.cityEn ? n.cityEn : n.city, kmN ? `${fmtKmL(kmN, lang)} km` : ""].filter(Boolean).join(" · ") : "",
      date: n ? n.date : "",
      wx: nextWx ? `${wxIcon(nextWx.c)} ${wxTemp(nextWx)}` : "",
      goal: goal.goal ? { y: goal.goal.y, v: `${fmtInt(gk, lang)} / ${fmtInt(goal.goal.km, lang)} km`, pct: Math.min(100, Math.round((gk / goal.goal.km) * 100)) } : null,
    };
    try { window.__widgetSet(JSON.stringify(d)); } catch {}
  }, [stats.upcoming, state.tracking, lang, nextWx, goal.goal, goal.done]);
  // Molba za ocenu: posle upisanog rezultata, kad korisnik već ima bar dva rezultata.
  const hcSug = useHealthSuggest(races, state.tracking);
  const [rateAsk, setRateAsk] = useState(false);
  const [rateDue, setRateDue] = useState(false);
  useEffect(() => {
    if (!rateDue || achState.pop) return;
    let st = null;
    try { st = JSON.parse(localStorage.getItem(RATE_KEY) || "null"); } catch {}
    if (stats.done < 2 || (st && (st.s === "done" || Date.now() - (st.t || 0) < 21 * 864e5))) { setRateDue(false); return; }
    const id = setTimeout(() => { setRateDue(false); setRateAsk(true); }, 1200);
    return () => clearTimeout(id);
  }, [rateDue, achState.pop, stats.done]);
  const rateSet = useCallback((s) => { try { localStorage.setItem(RATE_KEY, JSON.stringify({ s, t: Date.now() })); } catch {} setRateAsk(false); }, []);

  // „Moja sezona" prikazuje i prošle označene trke iz tekuće godine (istrčane, prijave...).
  const thisYear = String(new Date().getFullYear());
  const hidePast = useCallback(
    (r) => !showPast && daysUntil(r.date) < 0 && !(mine && state.tracking[r.id] && r.date.slice(0, 4) === thisYear),
    [showPast, mine, state.tracking, thisYear]
  );

  const monthOptions = useMemo(() => {
    const keys = new Set();
    for (const r of races) {
      if (hidePast(r)) continue;
      if (country !== "all" && countryOf(r) !== country) continue;
      keys.add(r.date.slice(0, 7));
    }
    return [...keys].sort().map((k) => {
      const [y, m] = k.split("-");
      return { key: k, label: `${MONTHS[lang][Number(m) - 1]} ${y}` };
    });
  }, [races, hidePast, country, lang]);

  useEffect(() => {
    if (month !== "all" && !monthOptions.some((o) => o.key === month)) setMonth("all");
  }, [monthOptions, month]);

  // Races you flagged that fall inside the next week.
  const reminders = useMemo(() => {
    const out = [];
    for (const race of races) {
      const status = state.tracking[race.id]?.status;
      if (status !== "interested" && status !== "registered") continue;
      const days = daysUntil(race.date);
      if (days >= 0 && days <= 7) out.push({ race, days, status });
    }
    return out.sort((a, b) => a.days - b.days);
  }, [races, state.tracking]);

  useEffect(() => {
    const ln = nativeLN();
    if (ln) ln.checkPermissions().then((r) => setPermission(lnPerm(r))).catch(() => {});
  }, []);

  const askPermission = useCallback(() => {
    const ln = nativeLN();
    if (ln) {
      ln.requestPermissions().then((r) => setPermission(lnPerm(r))).catch(() => setPermission("denied"));
      return;
    }
    if (typeof Notification === "undefined") return;
    Notification.requestPermission()
      .then(setPermission)
      .catch(() => setPermission("denied"));
  }, []);

  // Prognoza za trke u naredna 3 dana (za podsetnik dan pre trke); posle preuzimanja plan se pravi iznova.
  const [wxVer, setWxVer] = useState(0);
  useEffect(() => {
    if (!nativeLN() || permission !== "granted") return;
    let alive = true;
    const soon = races.filter((r) => ["interested", "registered"].includes(state.tracking[r.id]?.status) && daysUntil(r.date) >= 1 && daysUntil(r.date) <= 3);
    (async () => {
      let got = false;
      for (const r of soon.slice(0, 5)) {
        const x = (wxLoad().f || {})[r.id];
        if (isObj(x) && x.date === r.date && Date.now() - x.t < 6 * 36e5) continue;
        try { if (await wxFetch(r)) got = true; } catch {}
      }
      if (alive && got) setWxVer((v) => v + 1);
    })();
    return () => { alive = false; };
  }, [races, state.tracking, permission]);

  // Android: zakaži podsetnike unapred (9:00, nedelju dana i dan pre trke) za trke
  // označene sa „Zanima me" ili „Prijavljen". Pri svakoj promeni sve se zakazuje iznova.
  const nativePlan = useMemo(() => {
    if (!nativeLN() || permission !== "granted") return [];
    const now = Date.now();
    const out = [];
    for (const race of races) {
      const status = state.tracking[race.id]?.status;
      if (status !== "interested" && status !== "registered") continue;
      // Rok za prijavu / poskupljenje kotizacije: samo za „Zanima me" (prijavljeni su već prijavljeni).
      const ri = status === "interested" ? regInfo(race) : null;
      if (ri) {
        const add = (day, before, body, key) => { const at = parseDate(day); at.setDate(at.getDate() - before); at.setHours(10, 0, 0, 0); if (at.getTime() > now) out.push({ id: hash(`${race.id}|${key}|${before}`) % 2147483647, title: t.regNoteTitle, body, schedule: { at, allowWhileIdle: true } }); };
        if (ri.end) for (const b of [3, 1]) add(ri.end, b, t.regNoteBody(race.name, dmLabel(ri.end, lang), b), "reg");
        if (ri.fee) add(ri.fee, 2, t.feeNoteBody(race.name, dmLabel(ri.fee, lang)), "fee");
      }
      for (const before of [7, 1]) {
        const at = parseDate(race.date);
        at.setDate(at.getDate() - before);
        at.setHours(9, 0, 0, 0);
        if (at.getTime() <= now) continue;
        // Dan pre trke: uz podsetnik ide i poslednja preuzeta prognoza i spisak za trku.
        const w = before === 1 ? (wxLoad().f || {})[race.id] : null;
        const wxTxt = isObj(w) && w.date === race.date && typeof w.hi === "number" ? ` · ${wxShort(t, w)}${wxTip(t, w) ? ` — ${wxTip(t, w)}` : ""}` : "";
        out.push({
          id: hash(`${race.id}|${before}`) % 2147483647,
          title: t.appTitle,
          body: `${race.name} — ${before === 1 ? t.tomorrow : t.inAWeek}, ${race.city}${chosenKm(race, state.tracking[race.id]) ? ` · ${fmtKmL(chosenKm(race, state.tracking[race.id]), lang)} km` : ""}${wxTxt}${before === 1 && status === "registered" ? ` ${t.remCheck}` : ""}`,
          schedule: { at, allowWhileIdle: true },
        });
      }
    }
    // Izazov u kome sam i dalje sam: jedno obaveštenje 2 dana posle pravljenja, u 18:00.
    for (const c of chal.list) {
      if (!chalAlone(c, chal.uid) || !(Number(c.created) > 0)) continue;
      const at = new Date(Number(c.created) + CHAL_WAIT_MS);
      at.setHours(18, 0, 0, 0);
      if (at.getTime() <= now || isoOf(at) > c.end) continue;
      out.push({ id: hash(`inv|${c.code}`) % 2147483647, title: t.chalInvH, body: t.chalInvBody(chalHead(c, t, lang)), schedule: { at, allowWhileIdle: true } });
    }
    return out.sort((a, b) => a.schedule.at - b.schedule.at).slice(0, 60);
  }, [races, state.tracking, permission, t, wxVer, lang, chal.list, chal.uid]);


  useEffect(() => {
    const ln = nativeLN();
    if (!ln || permission !== "granted") return;
    ln.getPending()
      .then((p) => {
        const old = p.notifications.filter((n) => n.id !== NEW_RACES_ID);
        return old.length ? ln.cancel({ notifications: old.map((n) => ({ id: n.id })) }) : null;
      })
      .then(() => (nativePlan.length ? ln.schedule({ notifications: nativePlan }) : null))
      .catch(() => {});
  }, [nativePlan, permission]);

  // Nove trke u izabranoj zemlji: kad osveženi kalendar donese trke koje ranije nisu viđene,
  // zakaže se jedno obaveštenje za subotu u 10:00 (nove trke stižu u isto obaveštenje).
  useEffect(() => {
    const ln = nativeLN();
    if (!ln || permission !== "granted" || !/^[A-Z]{2}$/.test(String(homeCC))) return;
    let alive = true;
    (async () => {
      let st = null;
      try { const r = await window.storage.get(NEW_RACES_KEY); st = JSON.parse(r.value); } catch {}
      const today = new Date().toISOString().slice(0, 10);
      const pref = nfPref;
      const mine = calendar.races.filter((r) => countryOf(r) === homeCC && r.date >= today && (pref.type === "all" || r.type === pref.type) && distMatch(r, pref.dist));
      const tailored = pref.type !== "all" || pref.dist !== "all";
      const save = (v) => { try { window.storage.set(NEW_RACES_KEY, JSON.stringify(v)).catch(() => {}); } catch {} };
      const sig = tailored ? `${homeCC}|${pref.type}|${pref.dist}` : homeCC; // bez izbora: isto kao ranije (samo zemlja)
      if (!st || (st.sig || st.cc) !== sig || !Array.isArray(st.known)) { save({ cc: homeCC, sig, known: mine.map((r) => r.id), pending: null }); return; }
      const known = new Set(st.known);
      const fresh = mine.filter((r) => !known.has(r.id));
      if (!fresh.length || !alive) return;
      const pend = st.pending && st.pending.at > Date.now() ? st.pending : null;
      const ids = [...new Set([...(pend ? pend.ids : []), ...fresh.map((r) => r.id)])];
      const byId = new Map(calendar.races.map((r) => [r.id, r]));
      const names = ids.map((id) => byId.get(id)?.name).filter(Boolean);
      if (!names.length) return;
      const at = pend ? new Date(pend.at) : nextSaturday10();
      try {
        await ln.schedule({ notifications: [{
          id: NEW_RACES_ID,
          title: tailored ? t.nfTitle(names.length) : t.newRacesTitle(names.length, countryName(homeCC, lang)),
          body: names.slice(0, 3).join(", ") + (names.length > 3 ? t.newRacesMore(names.length - 3) : ""),
          schedule: { at, allowWhileIdle: true },
        }] });
        save({ cc: homeCC, sig, known: [...known, ...fresh.map((r) => r.id)], pending: { at: at.getTime(), ids } });
      } catch {}
    })();
    return () => { alive = false; };
  }, [calendar, homeCC, permission, lang, t, nfPref]);

  // Fire at most one system notification per race per day, and only while the app is open.
  useEffect(() => {
    if (nativeLN() || permission !== "granted" || !reminders.length) return;
    const today = new Date().toISOString().slice(0, 10);
    const fresh = reminders.filter(({ race }) => state.notified[race.id] !== today);
    if (!fresh.length) return;
    const stamped = {};
    for (const { race, days } of fresh) {
      try {
        new Notification(t.appTitle, {
          body: `${race.name} — ${days === 0 ? t.today : days === 1 ? t.tomorrow : t.inDays(days)}, ${race.city}`,
          tag: `trka-${race.id}`,
        });
        stamped[race.id] = today;
      } catch {
        // Some contexts block the constructor outright; the panel still shows everything.
      }
    }
    if (Object.keys(stamped).length) {
      setState((prev) => ({ ...prev, notified: { ...prev.notified, ...stamped } }));
    }
  }, [permission, reminders, state.notified, t]);

  const filtersOn =
    q.trim() !== "" || type !== "all" || dist !== "all" || country !== "all" || month !== "all" || mine || interested || showPast || sort !== "date" || !!(near.r && near.at);

  const chipCount =
    (type !== "all" ? 1 : 0) + (dist !== "all" ? 1 : 0) + (country !== "all" ? 1 : 0) + (month !== "all" ? 1 : 0) +
    (mine ? 1 : 0) + (interested ? 1 : 0) + (showPast ? 1 : 0) + (sort !== "date" ? 1 : 0) + (near.r && near.at ? 1 : 0);

  const resetFilters = useCallback(() => {
    setQ("");
    setType("all");
    setDist("all");
    setCountry("all");
    setMonth("all");
    setMine(false);
    setInterested(false);
    setShowPast(false);
    setSort("date");
    setNearS((o) => { const n = { ...o, r: 0 }; nearSave(n); return n; });
  }, []);

  const countryChips = useMemo(() => {
    // Alphabetical by the label the dropdown shows, in the current language.
    return [...new Set(races.map(countryOf))].sort((a, b) =>
      countryShort(a, lang).localeCompare(countryShort(b, lang), lang === "sr" ? "sr-Latn" : lang)
    );
  }, [races, lang]);

  useEffect(() => {
    if (country !== "all" && !countryChips.includes(country)) setCountry("all");
  }, [countryChips, country]);

  const visible = useMemo(() => {
    // Pretraga bez obzira na kvačice i pismo: „usce" nađe „Ušće", „djerdap" i „đerdap" isto, ćirilica radi.
    const words = searchFold(q).split(" ").filter(Boolean);
    const out = races.filter((r) => {
      if (hidePast(r)) return false;
      if (type !== "all" && r.type !== type) return false;
      if (!distMatch(r, dist)) return false;
      if (country !== "all" && countryOf(r) !== country) return false;
      if (month !== "all" && r.date.slice(0, 7) !== month) return false;
      if (mine && !state.tracking[r.id]) return false;
      if (interested && state.tracking[r.id]?.status !== "interested") return false;
      if (words.length) { const hay = searchHay(r); if (!words.every((w) => hay.includes(w))) return false; }
      if (near.r && near.at) { if (!hasGeo(r) || distKm(r.geo, [near.at.lat, near.at.lon]) > near.r) return false; }
      return true;
    });
    // races su već po datumu; sort je stabilan, pa isti km/zemlja ostaju po datumu.
    if (sort === "kmDesc") out.sort((a, b) => maxKm(b) - maxKm(a));
    else if (sort === "kmAsc") out.sort((a, b) => (maxKm(a) < 0) - (maxKm(b) < 0) || maxKm(a) - maxKm(b));
    else if (sort === "country") {
      const loc = lang === "sr" ? "sr-Latn" : lang;
      out.sort((a, b) => countryShort(countryOf(a), lang).localeCompare(countryShort(countryOf(b), lang), loc));
    }
    return out;
  }, [races, q, type, dist, country, month, mine, interested, hidePast, state.tracking, sort, lang, near]);

  // Prvo 50 trka, ostale tek na „Učitaj još” — lista se brže otvara na telefonu.
  const PAGE = 100;
  const [limit, setLimit] = useState(PAGE);
  useEffect(() => { setLimit(PAGE); }, [q, type, dist, country, month, mine, interested, sort]);

  // Po datumu: grupe po mesecima; po zemlji: grupe po zemljama; po dužini: jedna lista.
  const grouped = useMemo(() => {
    const map = new Map();
    visible.forEach((r, i) => {
      let key, label;
      if (sort === "date") {
        const d = parseDate(r.date);
        key = `${d.getFullYear()}-${d.getMonth()}`;
        label = `${MONTHS[lang][d.getMonth()]} ${d.getFullYear()}`;
      } else if (sort === "country") {
        key = countryOf(r);
        label = `${flagOf(key)} ${countryShort(key, lang)}`;
      } else {
        key = "all";
        label = "";
      }
      if (!map.has(key)) map.set(key, { key, label, items: [], total: 0 });
      const g = map.get(key);
      g.total++;
      if (i < limit) g.items.push(r);
    });
    return [...map.values()].filter((g) => g.items.length);
  }, [visible, lang, limit, sort]);
  const hiddenCount = Math.max(0, visible.length - limit);

  return (
    <LangCtx.Provider value={lang}>
    <NearCtx.Provider value={near.r && near.at ? near.at : null}>
    <div className="app">
      <style>{CSS}</style>

      <header className="topbar">
        <div className="hero-img" role="img" aria-label={t.heroAlt} style={{ backgroundImage: `url(${BANNER})` }} />
        <div className="hero-scrim" aria-hidden="true" />
        <button
          type="button"
          className="lang-btn"
          onClick={switchLang}
          aria-label={t.langSwitch}
          title={t.langSwitch}
          data-testid="lang-toggle"
        >
          {t.langOther}
        </button>
        <Bell items={reminders} permission={permission} onAsk={askPermission} nf={nfPref} setNf={setNfPref} cc={homeCC} />
      </header>

      {storageOff && (
        <p className="banner banner-warn" role="status" data-testid="storage-banner">
          <b>{t.storageOff}</b> {t.storageOffBody}
          {saveErr && <span className="banner-why"> ({typeof t[saveErr] === "string" ? t[saveErr] : saveErr})</span>}
        </p>
      )}

      {tab === "home" && (
        <main className="main main-tab">
          <HomeTab
            races={races}
            tracking={state.tracking}
            stats={stats}
            homeCC={homeCC}
            setHomeCC={pickHomeCC}
            countryChips={countryChips}
            countryCount={countryChips.length}
            onOpen={setDetailId}
            onFind={findRaces}
            onAdd={() => setAdding(true)}
            onStats={() => goTab("stats")}
            onNew={openNew}
            newSeen={newSeen}
            onFeedback={() => setShowFb(true)}
            onShare={setShareCard}
            chal={chal}
            onChal={openAch}
            onChalAll={openChal}
            ach={achState.ach}
            wx={nextWx}
            goal={goal}
            onGoal={() => setGoalEdit(true)}
            chalTease={cloudAvailable() && !acct ? signIn : null}
            pub={cloudAvailable() ? pub : null}
            onToast={setToast}
          />
        </main>
      )}

      {tab === "races" && (
        <>
          <div className="toolbar">
            <div className="tb-inner">
              <input
                className="search"
                type="search"
                enterKeyHint="search"
                placeholder={t.search}
                aria-label={t.searchAria}
                value={q}
                onChange={(e) => setQ(e.target.value)}
                data-testid="search"
              />
              <button
                type="button"
                className={`btn btn-outline filters-btn${chipCount ? " filters-on" : ""}`}
                onClick={() => setShowFilters(true)}
                aria-haspopup="dialog"
                data-testid="f-toggle"
              >
                <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
                  <path d="M4 6h16M7 12h10M10 18h4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                </svg>
                {t.filters}
                {chipCount > 0 && <span className="filters-count">{chipCount}</span>}
              </button>
              <button type="button" className="btn btn-primary add-btn" onClick={() => setAdding(true)} aria-label={t.addTitle} title={t.addTitle} data-testid="open-add">
                <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M12 5v14M5 12h14" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" /></svg>
              </button>
              {filtersOn && (
                <button type="button" className="btn btn-ghost reset-inline" onClick={resetFilters} data-testid="f-reset-inline">
                  {t.resetFilters}
                </button>
              )}
            </div>
            <div className="tb-row2"><ViewToggle value={view} onChange={setView} /></div>
          </div>

          <main className="main">
            {loading ? (
              <div className="skeletons">
                {[0, 1, 2, 3].map((i) => <div key={i} className="skel" />)}
              </div>
            ) : view === "map" ? (
              <RaceMap races={visible} tracking={state.tracking} homeCC={homeCC} onOpen={setDetailId} near={near} />
            ) : grouped.length === 0 ? (
              <div className="empty" data-testid="empty">
                <h2>{t.noResults}</h2>
                <p>{t.noResultsHint}</p>
                <button type="button" className="btn btn-primary" onClick={() => setAdding(true)}>{t.addRace}</button>
              </div>
            ) : (
              grouped.map((g) => (
                <section key={g.key} className="month">
                  {g.label && (
                    <h2 className="month-h">
                      <span>{g.label}</span>
                      <span className="month-n">{t.monthN(g.total)}</span>
                    </h2>
                  )}
                  <div className="cards">
                    {g.items.map((r) => (
                      <RaceCard key={r.id} race={r} entry={state.tracking[r.id]} onOpen={setDetailId} />
                    ))}
                  </div>
                </section>
              ))
            )}
            {!loading && view !== "map" && hiddenCount > 0 && (
              <div className="more" data-testid="more">
                <button type="button" className="btn btn-primary more-btn" onClick={() => setLimit(Infinity)} data-testid="load-more">
                  {t.loadMore}
                </button>
              </div>
            )}
          </main>
        </>
      )}

      {tab === "stats" && (
        <main className="main main-tab">
          <StatsTab races={races} tracking={state.tracking} onOpen={setDetailId} onFind={findRaces} onShare={setShareCard}
            compare={<CompareZone races={races} tracking={state.tracking} acct={acct} supCount={supCount} onToast={setToast} />} />
        </main>
      )}

      {tab === "profile" && (
        <main className="main main-tab">
          <ProfileTab races={races} tracking={state.tracking} acct={acct} supCount={supCount} onToast={setToast} sub={profSub} setSub={(v) => { setProfSub(v); try { window.scrollTo(0, 0); } catch {} }}
            achNode={<>
              <AchZone ach={achState.ach} onToast={setToast} />
              {cloudAvailable() && <ChallengeZone acct={acct} chal={chal} races={races} tracking={state.tracking} onSignIn={signIn} onToast={setToast} onShare={setShareCard} onOpen={setDetailId} />}
            </>}>
            {typeof window !== "undefined" && window.__billing && <NoAdsZone billing={billing} onToast={setToast} />}
            {typeof window !== "undefined" && (window.__rewardAd || window.__billing) && <SupportZone onToast={setToast} count={supCount} setCount={setSupCount} prices={billing.prices} />}
            {hcAvail() && <HealthZone onToast={setToast} />}
            {cloudAvailable() && (
              <AccountZone
                acct={acct}
                sync={syncSt}
                onSignIn={signIn}
                onSync={() => syncNow(acct)}
                onSignOut={signOut}
                onDelete={() => setDelAcct(true)}
                supCount={supCount}
              />
            )}
            <div className="backup-zone" data-testid="backup-zone">
              <div className="dz-text">
                <h2 className="bz-h">{t.backupTitle}</h2>
                <p className="dz-p">{t.backupBody}</p>
              </div>
              <div className="bz-actions">
                <button type="button" className="btn btn-outline" onClick={exportData} data-testid="export">
                  <span aria-hidden="true">⤓</span> {t.exportBtn}
                </button>
                <button type="button" className="btn btn-outline" onClick={() => importRef.current && importRef.current.click()} data-testid="import">
                  <span aria-hidden="true">⤒</span> {t.importBtn}
                </button>
                <input ref={importRef} type="file" accept="application/json,.json,text/plain" hidden onChange={pickImport} data-testid="import-file" />
              </div>
            </div>

            <div className="danger-zone">
              <div className="dz-text">
                <h2 className="dz-h">{t.wipeMine}</h2>
                <p className="dz-p">{t.wipeBody}</p>
              </div>
              <button type="button" className="btn btn-danger" onClick={() => setWiping(true)} data-testid="reset">
                {t.wipeMine}
              </button>
            </div>

            <footer className="foot">
              <div className="credit">
                <p>© {new Date().getFullYear()} {t.appTitle}. {t.credit}</p>
                {adPrivacy && (
                  <button type="button" className="ad-privacy" onClick={() => window.__adPrivacy && window.__adPrivacy()} data-testid="ad-privacy">
                    {t.adPrivacy}
                  </button>
                )}
              </div>
            </footer>
          </ProfileTab>
        </main>
      )}

      <TabBar tab={tab} setTab={goTab} />
      {showNew && (
        <WhatsNew
          onGuide={() => { setShowNew(false); setOnb(true); }}
          onStats={() => { setShowNew(false); goTab("stats"); }}
          onFeedback={() => { setShowNew(false); setShowFb(true); }}
          onMap={() => { setShowNew(false); setView("map"); goTab("races"); }}
          onPlan={() => { setShowNew(false); goTab("races"); }}
          onChal={() => { setShowNew(false); openChal(); }}
          onPub={cloudAvailable() ? () => { setShowNew(false); goTab("home"); setTimeout(() => { try { document.querySelector('[data-testid="pub-chal"]')?.scrollIntoView({ block: "center", behavior: "smooth" }); } catch {} }, 250); } : null}
          onClose={closeNew}
        />
      )}
      {update && !onb && <UpdateModal info={update} onLater={laterUpdate} onClose={() => setUpdate(null)} />}
      {showFb && <Feedback onSent={() => { setShowFb(false); setToast("toastFb"); }} onClose={closeFb} />}
      {onb && <Onboarding raceCount={races.length} countryCount={countryChips.length} onDone={finishOnb} onLang={switchLang} />}

      {delAcct && acct && <ConfirmDeleteAccount email={acct.email} onConfirm={deleteAccount} onClose={() => setDelAcct(false)} />}
      {wiping && (
        <ConfirmWipe
          count={Object.keys(state.tracking).length + state.custom.length}
          onConfirm={resetAll}
          onClose={() => setWiping(false)}
        />
      )}
      {tab === "races" && <BackToTop />}
      {adding && <AddRace onAdd={addRace} onClose={() => setAdding(false)} />}
      {detailId && races.find((r) => r.id === detailId) && (
        <RaceDetail
          race={races.find((r) => r.id === detailId)}
          races={races}
          entry={state.tracking[detailId]}
          tracking={state.tracking}
          onSet={setStatus}
          onLeg={setLeg}
          onClear={clearRace}
          onEdit={setEditing}
          onLog={setLogId}
          onClose={closeDetail}
          onShare={setShareCard}
          friends={acct && chal.going ? chal.going[detailId] : null}
          onTogether={acct ? (r) => setChalFor(r) : null}
        />
      )}
      {chalFor && acct && <NewChallengeSheet chal={chal} races={races} tracking={state.tracking} onToast={setToast} onShare={setShareCard} initRace={chalFor} onClose={() => setChalFor(null)} />}
      {logId && races.find((r) => r.id === logId) && (
        <ResultForm
          race={races.find((r) => r.id === logId)}
          entry={state.tracking[logId]}
          onSave={saveResult}
          onClose={closeLog}
        />
      )}
      {showFilters && (
        <FilterSheet
          f={{ country, setCountry, month, setMonth, type, setType, dist, setDist, mine, setMine, interested, setInterested, showPast, setShowPast, sort, setSort, near, setNear, onToast: setToast }}
          count={visible.length}
          countryChips={countryChips}
          monthOptions={monthOptions}
          onReset={resetFilters}
          onClose={() => setShowFilters(false)}
        />
      )}
      {editing && (
        <EditRace
          race={editing}
          hasEdit={Boolean(state.edits[editing.id])}
          onSave={saveEdit}
          onReset={resetEdit}
          onDelete={deleteRace}
          onClose={() => setEditing(null)}
        />
      )}
      {importing && (
        <ImportDialog
          info={importing}
          onMerge={() => applyImport("merge")}
          onReplace={() => applyImport("replace")}
          onClose={() => setImporting(null)}
        />
      )}
      {hcSug.pop && !achState.pop && <HcPopup pop={hcSug.pop} onSkip={() => hcSug.skip(hcSug.pop.race.id)} onLog={() => { const { race, run, leg } = hcSug.pop; hcSug.skip(race.id); saveResult(race.id, { km: leg.km, gain: leg.gain, secs: run.secs }); }} />}
      {rateAsk && !achState.pop && !hcSug.pop && <RateAsk onRate={() => rateSet("done")} onIdea={() => { rateSet("later"); setShowFb(true); }} onLater={() => rateSet("later")} />}
      {achState.pop && <AchPopup item={achState.pop} ach={achState.ach} onClose={achState.closePop} onToast={setToast} />}
      {shareCard && <ShareSheet card={shareCard} onClose={closeShare} onError={() => { setShareCard(null); setToast("errShare"); }} />}
      {goalEdit && <GoalSheet g={goal} onToast={setToast} onClose={() => setGoalEdit(false)} />}
      {toast && (
        <div className={`toast${toast.undo ? " toast-act" : ""}`} role="status" data-testid="toast">
          {toast.undo ? <><span>{t[toast.k]}</span><button type="button" className="toast-btn" onClick={toast.undo} data-testid="toast-undo">{t.undo}</button></> : Array.isArray(toast) ? t[toast[0]](toast[1]) : t[toast] || toast}
        </div>
      )}
    </div>
    </NearCtx.Provider>
    </LangCtx.Provider>
  );
}

/* ----------------------------- styles ---------------------------- */

const CSS = `
@import url('https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@500;600;700&family=Karla:wght@400;500;700&family=JetBrains+Mono:wght@400;600&display=swap');

.app {
  --slate: #16202B;
  --panel: #1E2B38;
  --panel-2: #24333F;
  --contour: #31465A;
  --snow: #E9F0F5;
  --muted: #90A6B8;
  --ochre: #E0A63C;
  --teal: #46B6A6;
  --crimson: #D6465F;

  --disp: 'Barlow Condensed', 'Arial Narrow', sans-serif;
  --body: 'Karla', system-ui, sans-serif;
  --mono: 'JetBrains Mono', ui-monospace, monospace;

  background: var(--slate);
  color: var(--snow);
  font-family: var(--body);
  min-height: 100vh;
  min-height: 100dvh;
  -webkit-font-smoothing: antialiased;
  -webkit-text-size-adjust: 100%;
  text-size-adjust: 100%;
  -webkit-tap-highlight-color: transparent;
}
.app *, .app *::before, .app *::after { box-sizing: border-box; }
.app h1, .app h2, .app h3, .app p, .app ul { margin: 0; }
.app ul { list-style: none; padding: 0; }
.app a { color: var(--teal); }
.app :focus-visible { outline: 2px solid var(--ochre); outline-offset: 2px; border-radius: 3px; }

/* hero — contour map ground */
.hero {
  position: relative;
  border-bottom: 1px solid var(--contour);
  background: var(--slate);
}
.hero-img {
  height: 158px;
  background-size: cover;
  background-position: left center;
  background-repeat: no-repeat;
}
.hero-scrim {
  position: absolute; top: 0; left: 0; right: 0; height: 158px;
  background: linear-gradient(180deg, rgba(15,23,31,.05) 0%, rgba(22,32,43,.55) 62%, var(--slate) 100%);
  pointer-events: none;
}
.lang-btn {
  position: absolute; top: 14px; right: 64px; right: calc(max(14px, env(safe-area-inset-right)) + 50px); z-index: 12;
  height: 42px; min-width: 42px; padding: 0 10px; border-radius: 999px;
  background: rgba(22,32,43,.72); -webkit-backdrop-filter: blur(6px); backdrop-filter: blur(6px);
  border: 1px solid var(--contour); color: var(--snow); cursor: pointer;
  font-family: var(--mono); font-size: 12px; letter-spacing: .08em;
}
.lang-btn:hover { border-color: var(--ochre); color: var(--ochre); }
.lang-btn:focus-visible { outline: 2px solid var(--ochre); outline-offset: 2px; }
.bell-wrap { position: absolute; top: 14px; right: 14px; right: max(14px, env(safe-area-inset-right)); z-index: 12; }
.bell-wrap.open { z-index: 30; }
.bell {
  width: 42px; height: 42px; border-radius: 50%; display: flex; align-items: center; justify-content: center;
  background: rgba(22,32,43,.72); -webkit-backdrop-filter: blur(6px); backdrop-filter: blur(6px);
  border: 1px solid var(--contour); color: var(--snow); cursor: pointer; position: relative;
  -webkit-appearance: none; appearance: none; touch-action: manipulation; transition: background .16s ease;
}
.bell:hover { background: rgba(36,51,63,.9); }
.bell-dot {
  position: absolute; top: -3px; right: -3px; min-width: 19px; height: 19px; padding: 0 5px;
  border-radius: 999px; background: var(--crimson); color: #fff;
  font-family: var(--mono); font-size: 10.5px; font-weight: 600;
  display: flex; align-items: center; justify-content: center; border: 2px solid var(--slate);
}
.bell-panel {
  position: absolute; top: 50px; right: 0; width: 290px; max-width: calc(100vw - 28px);
  background: var(--panel); border: 1px solid var(--contour); border-radius: 12px; padding: 14px;
  box-shadow: 0 14px 40px rgba(0,0,0,.5); animation: rise .18s ease;
  max-height: calc(100vh - 90px - var(--ad-h, 0px)); max-height: calc(100dvh - 90px - var(--ad-h, 0px));
  overflow-y: auto; overscroll-behavior: contain; -webkit-overflow-scrolling: touch;
}
.bell-h { font-family: var(--disp); font-size: 18px; font-weight: 600; letter-spacing: .05em; text-transform: uppercase; margin-bottom: 10px; }
.bell-empty { font-size: 13px; color: var(--muted); line-height: 1.55; }
.bell-list { display: grid; gap: 9px; }
.bell-item { display: grid; gap: 2px; padding-left: 10px; border-left: 2px solid var(--ochre); }
.bell-days { font-family: var(--mono); font-size: 10.5px; letter-spacing: .08em; text-transform: uppercase; color: var(--ochre); }
.bell-days.soon { color: #FF9FB0; }
.bell-name { font-size: 14px; font-weight: 700; }
.bell-city { font-size: 12px; color: var(--muted); }
.bell-ask { margin-top: 12px; width: 100%; }
.bell-note { font-size: 11.5px; color: var(--muted); line-height: 1.5; margin-top: 10px; }
.hero-inner { position: relative; max-width: 1080px; margin: 0 auto; padding: 0 18px 14px; margin-top: -44px; }
.hero-lead { margin-top: 10px; display: flex; align-items: center; justify-content: space-between; gap: 16px; flex-wrap: wrap; }
.hero-lead .add { flex: none; }
.lead { flex: 1 1 320px; text-shadow: 0 1px 12px rgba(10,16,22,.9); max-width: 56ch; font-size: 15.5px; line-height: 1.5; color: #C5D5E1; }
.lead b { color: var(--snow); }
.hl { color: var(--ochre); font-family: var(--mono); font-size: 14px; }

.stats { display: grid; grid-template-columns: repeat(4, 1fr); gap: 9px; margin-top: 12px; }
.stat { background: rgba(22,32,43,.66); -webkit-backdrop-filter: blur(6px); backdrop-filter: blur(6px); border: 1px solid var(--contour); border-radius: 10px; padding: 8px 11px; }
.stat-val { font-family: var(--disp); font-size: 26px; font-weight: 600; line-height: 1; color: var(--ochre); }
.stat-unit { font-size: 14px; margin-left: 2px; color: var(--muted); }
.stat-lab { font-family: var(--mono); font-size: 10px; letter-spacing: .1em; text-transform: uppercase; color: var(--muted); margin-top: 3px; }

/* toolbar */
.toolbar { position: -webkit-sticky; position: sticky; top: 0; z-index: 20; background: rgba(22,32,43,.94); -webkit-backdrop-filter: blur(8px); backdrop-filter: blur(8px); border-bottom: 1px solid var(--contour); }
.tb-inner { max-width: 1080px; margin: 0 auto; padding: 10px 18px; display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
.search {
  flex: 1 1 220px; min-width: 160px; background: var(--panel); border: 1px solid var(--contour);
  color: var(--snow); border-radius: 8px; padding: 9px 12px; font-family: var(--body); font-size: 14px;
}
.search::placeholder { color: #6E8598; }
.chips { display: flex; gap: 5px; align-items: center; flex-wrap: wrap; }
.filters-bar { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
.filters-toggle { display: inline-flex; align-items: center; gap: 6px; letter-spacing: .06em; text-transform: uppercase; }
.filters-toggle[aria-expanded="true"] { color: var(--snow); }
.filters-count {
  font-family: var(--mono); font-size: 10px; line-height: 1;
  min-width: 16px; padding: 3px 4px; border-radius: 999px; text-align: center;
  background: var(--ochre); color: var(--slate);
}
.sep { width: 1px; height: 16px; background: var(--contour); margin: 0 3px; }
.country-sel, .month-sel { width: auto; flex: 0 0 auto; padding: 7px 9px; font-size: 13px; }
.chip {
  font-family: var(--mono); font-size: 11px; letter-spacing: 0;
  background: transparent; color: var(--muted); border: 1px solid var(--contour);
  padding: 5px 10px; border-radius: 999px; cursor: pointer; white-space: nowrap;
  transition: background .16s ease, color .16s ease, border-color .16s ease, transform .12s ease;
}
.chip:hover { color: var(--snow); border-color: #47637C; }
.chip:active { transform: scale(.96); }
.chip-reset { border-color: rgba(214,70,95,.5); color: #FF9FB0; }
.chip-reset:hover { border-color: var(--crimson); color: #FFC2CC; }
.chip-on { background: var(--ochre); border-color: var(--ochre); color: #1B1405; font-weight: 600; }
.input {
  background: var(--panel); border: 1px solid var(--contour); color: var(--snow);
  border-radius: 8px; padding: 9px 10px; font-family: var(--body); font-size: 14px; width: 100%;
  -webkit-appearance: none; appearance: none; min-height: 40px;
}
select.input {
  padding-right: 30px;
  background-image: linear-gradient(45deg, transparent 50%, var(--muted) 50%), linear-gradient(135deg, var(--muted) 50%, transparent 50%);
  background-position: calc(100% - 17px) 50%, calc(100% - 12px) 50%;
  background-size: 5px 5px, 5px 5px;
  background-repeat: no-repeat;
}
.search { -webkit-appearance: none; appearance: none; }
input[type="date"].input { min-height: 42px; line-height: 1.2; }
input[type="date"]::-webkit-date-and-time-value { text-align: left; }
.btn, .chip { -webkit-appearance: none; appearance: none; touch-action: manipulation; }
.btn {
  font-family: var(--body); font-weight: 500; font-size: 13.5px; cursor: pointer;
  background: var(--panel-2); color: var(--snow); border: 1px solid var(--contour);
  padding: 9px 14px; border-radius: 8px; transition: background .16s ease, transform .12s ease;
}
.btn:hover { background: #2C3E4E; }
.btn:active { transform: scale(.97); }
.btn-primary { background: var(--ochre); color: #1B1405; border-color: var(--ochre); font-weight: 700; }
.btn-primary:hover { background: #EEB349; }
.link-btn { background: none; border: 1px solid transparent; color: var(--muted); font-family: var(--mono); font-size: 11.5px; line-height: 1; cursor: pointer; padding: 6px 8px; text-decoration: none; }
.link-btn:hover { color: var(--snow); }
.link-btn.danger:hover { color: var(--crimson); }
.reg-link { color: var(--teal); text-decoration: none; }
.reg-link:hover { color: var(--snow); text-decoration: underline; }

.btn:disabled { opacity: .4; cursor: not-allowed; }
.banner-why { font-family: var(--mono); font-size: 11px; opacity: .7; }
.banner { max-width: 1080px; margin: 12px auto 0; padding: 10px 14px; background: rgba(214,70,95,.14); border: 1px solid var(--crimson); border-radius: 8px; font-size: 13.5px; }
.banner-warn { background: rgba(224,166,60,.12); border-color: rgba(224,166,60,.45); color: #F0D9A8; }

/* list */
.main { max-width: 1080px; margin: 0 auto; padding: 14px 18px 40px; }
.month { margin-bottom: 26px; }
.month-h {
  display: flex; align-items: center; gap: 12px; margin-bottom: 12px;
  font-family: var(--disp); font-size: 22px; font-weight: 600; letter-spacing: .1em; text-transform: uppercase; color: #A8BECE;
}
.month-h::after { content: ""; flex: 1; height: 1px; background: var(--contour); }
.month-n { order: 3; font-family: var(--mono); font-size: 11px; color: var(--muted); }
.cards { display: grid; gap: 14px; }

.card {
  position: relative; overflow: hidden;
  display: grid; grid-template-columns: 60px 1fr; gap: 18px;
  background: var(--panel); border: 1px solid var(--contour); border-radius: 12px;
  padding: 16px 18px 22px 14px;
  transition: border-color .2s ease, transform .2s ease, background .2s ease;
}
.card:hover { border-color: #46637E; transform: translateY(-1px); }
.card-done { background: linear-gradient(90deg, rgba(70,182,166,.09), var(--panel) 45%); border-color: rgba(70,182,166,.45); }
.card-ridge { position: absolute; inset: auto 0 0 0; height: 42px; opacity: .32; pointer-events: none; }
.ridge { width: 100%; height: 100%; display: block; }

.card-date { position: relative; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 1px; border-right: 1px solid var(--contour); padding: 2px 12px 2px 2px; }
.cd-day { font-family: var(--disp); font-size: 34px; font-weight: 700; line-height: .95; color: var(--snow); }
.cd-mon { margin-top: 3px; font-family: var(--mono); font-size: 11px; text-transform: uppercase; color: var(--ochre); letter-spacing: .08em; }
.cd-yr { font-family: var(--mono); font-size: 9.5px; color: var(--muted); margin-top: 2px; }

.card-body { position: relative; min-width: 0; }
.card-top { display: flex; align-items: center; column-gap: 9px; row-gap: 6px; flex-wrap: wrap; }
.card-name { font-family: var(--disp); font-size: 24px; font-weight: 600; letter-spacing: .01em; line-height: 1.25; padding-right: 2px; }
.dist-tbd { color: var(--muted); font-style: italic; }
.tag { font-family: var(--mono); font-size: 9.5px; letter-spacing: .1em; text-transform: uppercase; padding: 3px 7px; border-radius: 4px; border: 1px solid transparent; white-space: nowrap; line-height: 1.35; }
.tag-trail { background: rgba(224,166,60,.16); color: var(--ochre); }
.tag-city { background: rgba(70,182,166,.16); color: var(--teal); }
.tag-edt { background: rgba(70,182,166,.16); color: var(--teal); border: 1px solid rgba(70,182,166,.35); }
.tag-unc { background: rgba(214,70,95,.14); color: #FF9FB0; border: 1px solid rgba(214,70,95,.35); cursor: help; }
.card-meta { font-size: 13px; color: var(--muted); margin-top: 6px; line-height: 1.75; }
.cc { display: inline-block; vertical-align: 1px; font-family: var(--mono); font-size: 9.5px; letter-spacing: .09em; text-transform: uppercase; color: #B7C9D6; background: rgba(255,255,255,.06); border: 1px solid var(--contour); border-radius: 4px; padding: 1px 6px; margin-right: 5px; }
.away { font-family: var(--mono); font-size: 12px; color: #B7C9D6; }
.away.past { color: #6E8598; }

.dists { display: flex; column-gap: 8px; row-gap: 7px; flex-wrap: wrap; margin-top: 12px; }
.dist { font-family: var(--mono); font-size: 12px; line-height: 1.4; color: #C5D5E1; background: rgba(255,255,255,.04); border: 1px solid var(--contour); border-radius: 6px; padding: 5px 9px; white-space: nowrap; }
.dist b { color: var(--snow); font-weight: 600; }
.gain { color: var(--muted); }

.result { display: flex; align-items: baseline; gap: 4px 10px; flex-wrap: wrap; margin-top: 12px; padding: 8px 10px; border-left: 3px solid var(--teal); background: rgba(70,182,166,.08); border-radius: 0 6px 6px 0; }
.res-time { font-family: var(--disp); font-size: 26px; font-weight: 700; color: var(--teal); line-height: 1; }
.res-sub { font-family: var(--mono); font-size: 11.5px; color: var(--muted); }

.actions { display: flex; column-gap: 7px; row-gap: 8px; flex-wrap: wrap; align-items: center; margin-top: 16px; }

.log { margin-top: 12px; padding: 12px; background: var(--panel-2); border: 1px solid var(--contour); border-radius: 9px; display: grid; gap: 9px; }
.log-row { display: grid; grid-template-columns: 76px 1fr; align-items: center; gap: 10px; }
.lab { font-family: var(--mono); font-size: 10.5px; letter-spacing: .08em; text-transform: uppercase; color: var(--muted); }
.hms { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.hms-in { width: 62px; text-align: center; font-family: var(--mono); font-size: 16px; padding: 9px 4px; }
.colon { font-family: var(--mono); font-size: 17px; color: var(--muted); }
.hms-hint { font-family: var(--mono); font-size: 10px; letter-spacing: .12em; color: var(--muted); margin-left: 4px; }
.log-actions { display: flex; gap: 8px; margin-top: 2px; }
.input-bad { border-color: var(--crimson); }
.err { color: #FF8FA3; font-size: 12.5px; font-family: var(--mono); }

/* empty + skeleton */
.empty { text-align: center; padding: 56px 20px; border: 1px dashed var(--contour); border-radius: 12px; }
.empty h2 { font-family: var(--disp); font-size: 26px; font-weight: 600; }
.empty p { color: var(--muted); font-size: 14px; margin: 8px 0 18px; }
.skeletons { display: grid; gap: 12px; }
.skel { height: 118px; border-radius: 12px; background: linear-gradient(90deg, var(--panel), var(--panel-2), var(--panel)); background-size: 200% 100%; animation: sweep 1.3s linear infinite; }
@keyframes sweep { to { background-position: -200% 0; } }

/* modal */
.overlay { position: fixed; top: 0; right: 0; bottom: 0; left: 0; background: rgba(10,16,22,.72); -webkit-backdrop-filter: blur(3px); backdrop-filter: blur(3px); display: flex; align-items: center; justify-content: center; padding: 16px; z-index: 50; animation: fade .18s ease; }
@keyframes fade { from { opacity: 0; } }
.modal { width: 100%; max-width: 520px; background: var(--panel); border: 1px solid var(--contour); border-radius: 14px; padding: 20px; animation: rise .22s cubic-bezier(.2,.8,.3,1); max-height: 90vh; max-height: 90dvh; overflow-y: auto; -webkit-overflow-scrolling: touch; overscroll-behavior: contain; }
@keyframes rise { from { opacity: 0; transform: translateY(14px); } }
.modal-sm { max-width: 400px; }
.wipe-p { font-size: 14px; line-height: 1.55; color: #C5D5E1; margin-bottom: 8px; }
.wipe-warn { color: #FFB3C0; font-size: 13px; }
.modal-sub { font-family: var(--mono); font-size: 12px; color: var(--muted); margin: -8px 0 14px; }
.rows { display: grid; gap: 7px; margin-top: 13px; }
.row3 { display: grid; grid-template-columns: 1fr 1fr 38px; gap: 7px; }
.row-x { padding: 0; font-size: 18px; line-height: 1; color: var(--muted); }
.row-x:disabled { opacity: .35; cursor: not-allowed; }
.mr-auto { margin-right: auto; }
.del-zone { margin-top: 16px; padding-top: 13px; border-top: 1px solid var(--contour); display: flex; align-items: center; gap: 9px; flex-wrap: wrap; }
.del-ask { font-size: 13px; color: #FFB3C0; margin-right: auto; }
.modal-h { font-family: var(--disp); font-size: 26px; font-weight: 600; letter-spacing: .06em; text-transform: uppercase; margin-bottom: 14px; }
.grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 11px; }
.fld { display: grid; gap: 5px; }
.fld-wide { grid-column: 1 / -1; }
.cal-date { font-size: 11.5px; color: var(--muted); margin-top: 4px; }
.ad-privacy { margin-top: 6px; padding: 0; border: 0; background: none; font: inherit; font-size: 12px; color: var(--muted); text-decoration: underline; cursor: pointer; }
.hint { font-size: 12px; color: var(--muted); }
.modal-actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 16px; }

/* Android: baner (AdMob) na dnu ekrana postavlja --ad-h na svoju visinu. */
.app::after { content: ""; display: block; height: var(--ad-h, 0px); }
.to-top, .toast { margin-bottom: var(--ad-h, 0px); }
.overlay { bottom: var(--ad-h, 0px) !important; }
.to-top {
  position: fixed; right: 16px; bottom: 16px;
  right: max(16px, env(safe-area-inset-right));
  bottom: max(16px, calc(16px + env(safe-area-inset-bottom)));
  width: 46px; height: 46px; border-radius: 50%;
  display: flex; align-items: center; justify-content: center;
  background: var(--ochre); color: #1B1405; border: 0; cursor: pointer;
  box-shadow: 0 6px 22px rgba(0,0,0,.45);
  opacity: 0; transform: translateY(12px) scale(.9); pointer-events: none;
  transition: opacity .22s ease, transform .22s cubic-bezier(.2,.8,.3,1), background .16s ease;
  z-index: 40; -webkit-appearance: none; appearance: none; touch-action: manipulation;
}
.to-top-on { opacity: 1; transform: none; pointer-events: auto; }
.to-top:hover { background: #EEB349; }
.to-top:active { transform: scale(.93); }
.toast { position: fixed; left: 50%; bottom: 22px; max-width: calc(100vw - 100px); transform: translateX(-50%); background: var(--panel-2); border: 1px solid var(--contour); color: var(--snow); padding: 10px 16px; border-radius: 999px; font-size: 13.5px; z-index: 60; animation: rise .2s ease; box-shadow: 0 8px 30px rgba(0,0,0,.4); }

.backup-zone {
  max-width: 1080px; margin: 0 auto 12px; padding: 16px 18px;
  display: flex; align-items: center; justify-content: space-between; gap: 16px; flex-wrap: wrap;
  border: 1px solid var(--contour); border-radius: 12px; background: var(--panel);
}
.bz-h { font-family: var(--disp); font-size: 21px; font-weight: 600; letter-spacing: .06em; text-transform: uppercase; color: var(--snow); }
.bz-actions { display: flex; gap: 8px; flex-wrap: wrap; }
.sup-zone { border-color: rgba(224,166,60,.45); background: linear-gradient(180deg, rgba(224,166,60,.10), var(--panel)); }
.sup-zone .bz-h span { color: var(--ochre, #E0A63C); }
.sup-count { font-size: 13px; color: var(--snow); margin-top: 6px; }
.sup-badge-row { margin: 14px 0 12px; }
.upd-note { color: #B7C9D6; font-size: 14px; white-space: pre-line; line-height: 1.5; text-align: left; }
.noads-zone { border-color: rgba(70,182,166,.45); background: linear-gradient(180deg, rgba(70,182,166,.10), var(--panel)); }
.sup-paid { width: 100%; margin-top: 18px; padding-top: 16px; border-top: 1px solid var(--contour); }
.sup-paid-h { font-size: 13px; font-weight: 700; color: var(--snow); margin-bottom: 16px; }
.sup-tips { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-top: 14px; }
.sup-tips .btn { font-size: 14px; padding-left: 6px; padding-right: 6px; white-space: nowrap; }
.app a.btn-primary, .app a.btn-primary:visited { color: var(--slate, #16202B); text-decoration: none; }
.prof-card { display: grid; grid-template-columns: 96px 1fr; gap: 14px 16px; align-items: start; background: var(--panel); border: 1px solid var(--contour); border-radius: 18px; padding: 18px; margin-bottom: 18px; }
.prof-av { position: relative; width: 96px; height: 96px; border-radius: 50%; border: 2px solid var(--contour); background: #31465A; color: var(--snow); font-family: var(--disp); font-size: 40px; font-weight: 700; padding: 0; overflow: visible; cursor: pointer; }
.prof-av img { width: 100%; height: 100%; border-radius: 50%; object-fit: cover; display: block; }
.prof-av span { display: flex; align-items: center; justify-content: center; width: 100%; height: 100%; }
.prof-av-b { position: absolute; right: -2px; bottom: -2px; width: 30px; height: 30px; border-radius: 50%; display: flex; align-items: center; justify-content: center; font-style: normal; font-size: 14px; border: 3px solid var(--panel); }
.prof-main { min-width: 0; }
.prof-name { margin-top: 4px; }
.prof-btns { grid-column: 1 / -1; display: flex; gap: 10px; flex-wrap: wrap; }
.prof-btns .btn { flex: 1; }
.prof-card .hint { grid-column: 1 / -1; margin: 0; }
.sup-badge { display: inline-flex; align-items: center; gap: 6px; border-radius: 999px; padding: 4px 12px; font-size: 13px; font-weight: 700; }
.sb-bronze { background: linear-gradient(135deg, #c98b4f, #8b5a2b); color: #fff; }
.sb-silver { background: linear-gradient(135deg, #e6edf2, #9aa9b6); color: #16202B; }
.sb-gold { background: linear-gradient(135deg, #ffd36b, #E0A63C); color: #16202B; }
.sup-prog { height: 6px; border-radius: 6px; background: var(--contour); overflow: hidden; margin-top: 10px; }
.sup-prog i { display: block; height: 100%; background: linear-gradient(90deg, #c0c8d0, var(--ochre, #E0A63C)); }
.sup-next { font-size: 12.5px; color: #B7C9D6; margin-top: 6px; }
.cmp-code { font-family: var(--mono, monospace); font-size: 13px; }
.cmp-table { margin-top: 14px; border: 1px solid var(--contour); border-radius: 14px; overflow: hidden; }
.cmp-head, .cmp-row, .cmp-score { display: grid; grid-template-columns: 1.4fr 1fr 1fr; gap: 8px; padding: 10px 12px; align-items: center; }
.cmp-head { background: var(--panel); font-size: 12px; text-transform: uppercase; letter-spacing: .08em; color: #B7C9D6; }
.cmp-head b { color: var(--snow); text-align: right; }
.cmp-row { border-top: 1px solid var(--contour); font-size: 14px; }
.cmp-row span { color: #C5D5E1; }
.cmp-row b { text-align: right; font-variant-numeric: tabular-nums; }
.cmp-win { color: var(--ochre, #E0A63C); }
.cmp-score { border-top: 1px solid var(--contour); background: var(--panel); font-size: 14px; }
.cmp-score b { text-align: center; font-size: 20px; color: var(--ochre, #E0A63C); }
.cmp-score span:last-child { text-align: right; }
.acct-who { font-size: 14px; color: var(--snow); margin-top: 4px; overflow-wrap: anywhere; }
.acct-err { color: #FFB3C0; }
.btn.acct-del { color: #FFB3C0; border-color: rgba(214,70,95,.5); }
.g-mark { display: inline-grid; place-items: center; width: 20px; height: 20px; border-radius: 50%; background: #fff; color: #4285F4; font-weight: 800; font-size: 13px; font-family: Arial, sans-serif; }
.imp-how { color: var(--muted); font-size: 13px; }
.more { display: grid; justify-items: center; gap: 8px; padding: 8px 0 28px; }
.more-btn { min-width: 220px; }
.danger-zone {
  max-width: 1080px; margin: 0 auto 4px; padding: 16px 18px;
  display: flex; align-items: center; justify-content: space-between; gap: 16px; flex-wrap: wrap;
  border: 1px solid rgba(214,70,95,.4); border-radius: 12px;
  background: rgba(214,70,95,.07);
}
.dz-h { font-family: var(--disp); font-size: 21px; font-weight: 600; letter-spacing: .06em; text-transform: uppercase; color: #FFB3C0; }
.dz-p { font-size: 13px; color: var(--muted); margin-top: 3px; }
.chal-zone { border-color: rgba(70,182,166,.45); }
.chal-list { width: 100%; display: grid; gap: 12px; }
.chal-card { border: 1px solid rgba(70,182,166,.45); border-radius: 14px; padding: 14px 14px 12px; background: linear-gradient(135deg, rgba(70,182,166,.14), rgba(70,182,166,.02) 60%), var(--panel); display: grid; gap: 10px; }
.chal-over { border-color: var(--contour); }
.chal-top { display: flex; justify-content: space-between; gap: 10px; align-items: baseline; }
.chal-lbl { font-family: var(--mono); font-size: 11px; letter-spacing: .08em; text-transform: uppercase; color: #9FE3D8; }
.chal-left { font-size: 12px; color: var(--muted); white-space: nowrap; }
.chal-row { display: grid; grid-template-columns: minmax(74px, 120px) 1fr auto; gap: 10px; align-items: center; }
.chal-name { font-size: 14px; color: var(--snow); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.chal-bar { height: 8px; border-radius: 8px; background: var(--contour); overflow: hidden; }
.chal-bar i { display: block; height: 100%; border-radius: 8px; background: #5C7A92; }
.chal-lead .chal-bar i { background: linear-gradient(90deg, #46B6A6, var(--ochre, #E0A63C)); }
.chal-val { font-size: 15px; color: var(--snow); font-variant-numeric: tabular-nums; }
.chal-lead .chal-val { color: var(--ochre, #E0A63C); }
.chal-res { font-size: 15px; font-weight: 700; color: var(--snow); }
.chal-res-1 { color: var(--ochre, #E0A63C); }
.chal-kinds { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
.chal-kind { text-align: left; display: grid; gap: 4px; padding: 12px; border-radius: 12px; border: 1px solid var(--contour); background: var(--panel); color: var(--snow); }
.chal-kind b { font-size: 15px; }
.chal-runs { display: block; font-size: 11px; font-weight: 500; color: var(--muted); text-align: right; }
.chal-hc-hint { color: var(--ochre, #E7A93C); }
.chal-kind span { font-size: 12.5px; color: var(--muted); line-height: 1.35; }
.chal-kind.on { border-color: var(--ochre, #E0A63C); background: rgba(224,166,60,.12); }
.chal-code-box { display: grid; gap: 14px; text-align: center; padding: 6px 0; }
.chal-code { font-family: var(--mono); font-size: 40px; letter-spacing: .18em; font-weight: 700; color: var(--ochre, #E0A63C); padding: 14px; border: 1px dashed rgba(224,166,60,.6); border-radius: 14px; }
.chal-in { font-family: var(--mono); font-size: 22px; letter-spacing: .14em; text-transform: uppercase; }
.home-chal { display: grid; gap: 12px; }
.home-chal-more { justify-self: start; min-height: 44px; padding: 10px 16px; border-radius: 22px; border: 1px solid var(--contour); background: transparent; color: var(--ochre); font-family: var(--body); font-weight: 600; font-size: 14px; cursor: pointer; }
.chal-ended { width: 100%; display: grid; gap: 12px; }
.chal-ended-btn { width: 100%; min-height: 48px; display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 12px 16px; border-radius: 14px; border: 1px solid var(--contour); background: var(--panel); color: var(--snow); font-family: var(--body); font-weight: 600; font-size: 15px; cursor: pointer; text-align: left; }
.chal-ended-ar { transition: transform .2s ease; opacity: .7; }
.chal-ended-ar.on { transform: rotate(180deg); }
/* Profil: više prostora između elemenata */
[data-testid="tab-profile-pane"] .prof-card { gap: 18px 16px; padding: 20px; margin-bottom: 20px; }
[data-testid="tab-profile-pane"] .prof-name { margin-top: 8px; }
[data-testid="tab-profile-pane"] .acct-who { margin-top: 10px; }
[data-testid="tab-profile-pane"] .dz-p { margin-top: 8px; line-height: 1.5; }
[data-testid="tab-profile-pane"] .backup-zone { margin-bottom: 18px; padding: 20px; gap: 18px; }
[data-testid="tab-profile-pane"] .bz-h { margin-bottom: 4px; }
[data-testid="tab-profile-pane"] .bz-actions { gap: 10px; }
[data-testid="tab-profile-pane"] .sup-count { margin-top: 10px; }
[data-testid="tab-profile-pane"] .sup-prog { margin-top: 14px; }
[data-testid="tab-profile-pane"] .sup-next { margin-top: 10px; }
.btn-danger { background: var(--crimson); border-color: var(--crimson); color: #FFF1F4; font-weight: 700; }
.btn-danger:hover { background: #E8546F; }

.foot { max-width: 1080px; margin: 0 auto; padding: 20px 18px 40px; border-top: 1px solid var(--contour); display: flex; justify-content: space-between; align-items: center; gap: 14px; flex-wrap: wrap; }
.foot p { font-size: 12.5px; color: var(--muted); max-width: 62ch; line-height: 1.5; }
.credit { display: grid; gap: 4px; }

@supports (padding: max(0px)) {
  .hero-inner, .tb-inner, .main, .foot, .danger-zone, .backup-zone {
    padding-left: max(18px, env(safe-area-inset-left));
    padding-right: max(18px, env(safe-area-inset-right));
  }
  .foot { padding-bottom: max(40px, calc(24px + env(safe-area-inset-bottom))); }
}

@media (max-width: 620px) {
  .input, .search, select.input, textarea.input { font-size: 16px; }
  .hero-img, .hero-scrim { height: 116px; }
  .hero-inner { margin-top: -34px; padding-bottom: 11px; }
  .hero-lead .add { flex: 1 1 100%; }
  .danger-zone, .backup-zone { flex-direction: column; align-items: stretch; }
  .bz-actions .btn { flex: 1 1 0; }
  .danger-zone .btn { width: 100%; }

          .stats { grid-template-columns: repeat(2, 1fr); }
  .card { grid-template-columns: 46px 1fr; gap: 13px; padding: 14px 14px 20px 11px; }
  .card-date { padding-right: 9px; }
  .card-name { font-size: 20px; }
  .cd-day { font-size: 28px; }
  .card-name { font-size: 21px; }
  .grid2 { grid-template-columns: 1fr; }
  .tb-inner { padding: 10px 14px; }
  .search { flex: 1 1 100%; }
  .country-sel, .month-sel { flex: 1 1 calc(50% - 4px); width: auto; min-width: 0; }
  .chips { gap: 5px; row-gap: 6px; }
  .log-row { grid-template-columns: 1fr; gap: 4px; }
}

@media (prefers-reduced-motion: reduce) {
  .app *, .app *::before, .app *::after { animation-duration: .01ms !important; transition-duration: .01ms !important; }
}

/* ---------- UX ispravke (Ognjen, nov 2026) ---------- */
.app { --tap: 44px; }

/* jezik: mali tekstualni prekidač, sporedan u odnosu na zvono */
.lang-btn {
  top: 14px; height: 44px; min-width: 44px; padding: 0 8px; border-radius: 8px;
  background: none; -webkit-backdrop-filter: none; backdrop-filter: none; border: 0;
  color: #C5D5E1; font-size: 12px; text-shadow: 0 1px 8px rgba(10,16,22,.95);
  right: calc(max(14px, env(safe-area-inset-right)) + 50px);
}
.lang-btn:hover { color: var(--snow); border: 0; }
.bell { width: 44px; height: 44px; }

/* podsetnici: zatamnjena pozadina, svetliji prozor */
.bell-backdrop { position: fixed; inset: 0; background: rgba(8,12,17,.62); -webkit-backdrop-filter: blur(2px); backdrop-filter: blur(2px); animation: fade .18s ease; }
.bell, .bell-panel { position: relative; }
.bell-panel { position: absolute; background: #273846; border-color: #4A6680; box-shadow: 0 18px 50px rgba(0,0,0,.6); width: 310px; }
.bell-empty, .bell-note { color: #B7C9D6; }
.bell-empty { font-size: 14px; }
.bell-name { font-size: 15px; }
.bell-city { font-size: 13px; color: #B7C9D6; }
.bell-note { font-size: 12.5px; }

/* statistika: tri kartice u jednom redu */
.stats { grid-template-columns: repeat(3, 1fr); gap: 8px; }
.stat { padding: 9px 11px; }
.stat-lab { font-size: 10.5px; }
.stat-sub { display: block; margin-top: 2px; text-transform: none; letter-spacing: 0; font-family: var(--body); font-size: 12px; color: #B7C9D6; }

/* dugmad: jasna hijerarhija i 44 px za prst */
.btn { min-height: var(--tap); font-size: 15px; padding: 10px 16px; border-radius: 10px; display: inline-flex; align-items: center; justify-content: center; gap: 8px; text-decoration: none; }
.btn-outline { background: transparent; border: 1.5px solid #4A6680; color: var(--snow); }
.btn-outline:hover { background: rgba(255,255,255,.05); border-color: #6A8AA6; }
.btn-ghost { background: transparent; border: 1px solid transparent; color: #B7C9D6; padding-left: 10px; padding-right: 10px; }
.btn-ghost:hover { color: var(--snow); background: rgba(255,255,255,.04); }
.btn-ghost.danger { color: #FFB3C0; }
.icon-btn { width: var(--tap); height: var(--tap); flex: none; display: inline-flex; align-items: center; justify-content: center; border-radius: 10px; border: 0; background: transparent; color: var(--snow); cursor: pointer; -webkit-appearance: none; appearance: none; }
.icon-btn:hover { background: rgba(255,255,255,.07); }

/* prekidač statusa (segmentirana kontrola) */
.seg { display: flex; margin-top: 16px; border: 1.5px solid #4A6680; border-radius: 10px; overflow: hidden; }
.seg-btn { flex: 1 1 0; min-height: var(--tap); padding: 8px 6px; border: 0; border-right: 1px solid #4A6680; background: transparent; color: #C5D5E1; font-family: var(--body); font-size: 14.5px; font-weight: 500; cursor: pointer; -webkit-appearance: none; appearance: none; touch-action: manipulation; transition: background .16s ease, color .16s ease; }
.seg-btn:last-child { border-right: 0; }
.seg-btn:hover { background: rgba(255,255,255,.05); }
.seg-btn[aria-pressed="true"] { background: var(--ochre); color: #1B1405; font-weight: 700; }
.seg-btn[aria-pressed="true"]::before { content: "✓ "; }
.seg-wide { margin-top: 0; }
.prof-seg { margin: 0 0 18px; }
.prof-seg .seg-btn { white-space: nowrap; }
.ach-zone { display: block; border-color: rgba(224,166,60,.45); }
.ach-head { display: flex; justify-content: space-between; align-items: baseline; gap: 10px; }
.ach-count { font-family: var(--mono); font-size: 12px; color: var(--ochre); letter-spacing: .06em; }
.ach-sub { font-size: 13.5px; color: var(--muted); margin: 6px 0 16px; line-height: 1.45; }
.ach-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 16px 8px; }
.ach { display: flex; flex-direction: column; align-items: center; text-align: center; gap: 6px; background: none; border: 0; padding: 0; color: inherit; font: inherit; cursor: pointer; }
.ach-med { width: 66px; height: 66px; border-radius: 50%; display: flex; align-items: center; justify-content: center; position: relative; flex: none; color: var(--snow);
  background: radial-gradient(circle at 35% 30%, #2a3d50, #16212c 70%); box-shadow: inset 0 0 0 3px var(--ring, #46B6A6), 0 6px 14px rgba(0,0,0,.35); }
.ach-med b { font-family: var(--disp); font-weight: 700; font-size: 22px; letter-spacing: .02em; }
.ach-med svg { width: 30px; height: 30px; }
.ach-med.gold { --ring: #E0A63C; } .ach-med.teal { --ring: #46B6A6; } .ach-med.bronze { --ring: #C07A45; } .ach-med.silver { --ring: #B9C6D2; }
.ach-med.lock { --ring: #31465A; opacity: .45; }
.ach-med.big { width: 112px; height: 112px; margin: 18px auto 14px; }
.ach-med.big b { font-size: 38px; } .ach-med.big svg { width: 52px; height: 52px; }
.ach-med.big.lock { opacity: .8; }
.ach-n { font-size: 12.5px; color: var(--snow); line-height: 1.2; font-weight: 600; max-width: 100%; overflow-wrap: normal; word-break: keep-all; hyphens: none; }
.ach.off .ach-n { color: var(--muted); font-weight: 500; }
.ach-p { width: 62px; height: 4px; border-radius: 4px; background: var(--contour); overflow: hidden; }
.ach-p i { display: block; height: 100%; background: #5C7A92; }
.ach-pt { font-family: var(--mono); font-size: 10px; color: var(--muted); }
.ach-sec { font-family: var(--mono); font-size: 11px; letter-spacing: .1em; color: #9FE3D8; text-transform: uppercase; margin: 22px 0 12px; }
.ach-tier { width: 100%; display: grid; grid-template-columns: 52px 1fr; gap: 12px; align-items: center; padding: 12px; border: 1px solid var(--contour); border-radius: 12px; margin-bottom: 10px; background: rgba(255,255,255,.02); color: inherit; font: inherit; text-align: left; cursor: pointer; }
.ach-tier .ach-med, .home-ach .ach-med { width: 52px; height: 52px; }
.ach-tier .ach-med b, .home-ach .ach-med b { font-size: 17px; }
.ach-tier .ach-med.lock { opacity: .6; }
.ach-tier-b, .home-ach-b { display: block; min-width: 0; }
.ach-t1 { display: flex; justify-content: space-between; gap: 8px; font-size: 14px; color: var(--snow); font-weight: 600; }
.ach-t1 em { font-style: normal; font-family: var(--mono); font-size: 11px; color: var(--ochre); font-weight: 500; text-transform: uppercase; letter-spacing: .06em; }
.ach-bar { display: block; height: 7px; border-radius: 7px; background: var(--contour); overflow: hidden; margin: 8px 0 5px; }
.ach-bar i { display: block; height: 100%; border-radius: 7px; background: linear-gradient(90deg, #46B6A6, var(--ochre)); }
.ach-t2 { display: block; font-size: 12px; color: var(--muted); }
.ach-ov { display: flex; align-items: center; justify-content: center; padding: 22px; }
.ach-pop { width: 100%; max-width: 360px; background: var(--panel); border: 1px solid var(--contour); border-radius: 18px; padding: 26px 22px 20px; text-align: center; position: relative; overflow: hidden; box-shadow: 0 30px 80px rgba(0,0,0,.6); animation: rise .22s cubic-bezier(.2,.8,.3,1); outline: none; }
.app .ach-pop:focus-visible, .ach-pop:focus { outline: none; }
.ach-pop::before { content: ""; position: absolute; left: 50%; top: -80px; width: 320px; height: 320px; margin-left: -160px; background: radial-gradient(rgba(224,166,60,.25), transparent 65%); pointer-events: none; }
.ach-kick { font-family: var(--mono); font-size: 12px; letter-spacing: .12em; text-transform: uppercase; color: var(--ochre); position: relative; }
.ach-pop-h { font-family: var(--disp); font-size: 30px; font-weight: 600; letter-spacing: .04em; text-transform: uppercase; color: var(--snow); position: relative; line-height: 1.1; }
.ach-pop-p { font-size: 14px; color: var(--muted); margin: 8px 0 4px; line-height: 1.45; position: relative; }
.ach-pop-bar { display: block; width: 200px; height: 8px; border-radius: 8px; background: var(--contour); overflow: hidden; margin: 14px auto 6px; position: relative; }
.ach-pop-bar i { display: block; height: 100%; background: linear-gradient(90deg, #46B6A6, var(--ochre)); }
.ach-pop-meta { font-family: var(--mono); font-size: 11.5px; color: #9FE3D8; margin-top: 8px; position: relative; }
.ach-acts { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-top: 20px; position: relative; }
.ach-acts-1 { grid-template-columns: 1fr; }
.ach-next { margin-top: 16px; padding-top: 14px; border-top: 1px solid var(--contour); font-size: 12.5px; color: var(--muted); text-align: left; position: relative; line-height: 1.4; }
.ach-next b { color: var(--snow); }
.hc-btns .btn { white-space: nowrap; min-width: 0; }
@media (max-width: 360px) {
  .hc-btns { gap: 8px; }
  .hc-btns .btn { padding-left: 10px; padding-right: 10px; font-size: 14.5px; }
  .ach-grid { gap: 16px 4px; }
  .ach-med { width: 56px; height: 56px; }
  .ach-med b { font-size: 19px; }
  .ach-n { font-size: 10.5px; letter-spacing: -.1px; }
  .plan-card .plan-lv .chip { padding: 8px 10px; font-size: 13px; }
  .plan-card .plan-lv { gap: 6px; }
  .plan-card.plan-card { padding: 16px 14px; }
  .plan-card .plan-bars { gap: 3px; }
  .plan-card .plan-nums b { font-size: 25px; }
  .pack-card.pack-card { padding: 14px 13px; }
  .pack-add .btn { padding-left: 12px; padding-right: 12px; }
  .map-wrap .map-box { min-height: 300px; }
  .cs-row { grid-template-columns: 64px 1fr auto; }
  .nf-row { grid-template-columns: 70px 1fr; }
}
.tb-row2 { display: flex; align-items: center; gap: 8px; }
.tb-row2 .dist-chips { flex: 1; min-width: 0; }
.view-tg { display: flex; gap: 6px; padding: 8px 0 2px; flex: none; }
.view-tg .chip { flex: none; }
.map-wrap { margin: 4px 0 12px; }
.map-box { position: relative; height: min(62vh, 560px); min-height: 340px; border-radius: 16px; overflow: hidden; background: #0f1821; border: 1px solid var(--contour); touch-action: none; user-select: none; -webkit-user-select: none; cursor: grab; }
.map-svg { position: absolute; inset: 0; display: block; }
.map-tiles { position: absolute; inset: 0; overflow: hidden; pointer-events: none; filter: invert(1) hue-rotate(180deg) brightness(.82) contrast(.92) saturate(.55); }
.map-tiles img { position: absolute; max-width: none; user-select: none; -webkit-user-drag: none; }
.map-over { pointer-events: none; }
.map-attr { position: absolute; left: 6px; bottom: 6px; z-index: 3; font-size: 10.5px; line-height: 1; padding: 4px 6px; border-radius: 6px; background: rgba(15,24,33,.78); color: #B7C9D6; text-decoration: none; }
.map-layer { position: absolute; inset: 0; transform-origin: 50% 50%; will-change: transform; }
.map-land { fill: #1d2b39; stroke: #33495e; }
.map-border { fill: none; stroke: #3d566d; }
.map-pin { position: absolute; transform: translate(-50%, -50%); border-radius: 50%; border: 2px solid #0f1821; background: var(--teal); color: #08201c; font: 800 13px/1 var(--mono, monospace); display: flex; align-items: center; justify-content: center; padding: 0; cursor: pointer; box-shadow: 0 0 0 5px rgba(70,182,166,.22); }
.map-pin.map-many { font-size: 14px; }
.map-pin.map-mine { background: var(--ochre); color: #1d1405; box-shadow: 0 0 0 5px rgba(224,166,60,.25); }
.map-lbl { position: absolute; transform: translateX(-50%); font-size: 11.5px; font-weight: 600; color: #c9d6e2; text-shadow: 0 1px 3px #000, 0 0 6px #0f1821; white-space: nowrap; pointer-events: none; }
.map-ui:not(.map-list) { position: absolute; right: 10px; top: 10px; display: flex; flex-direction: column; gap: 8px; }
.map-btn { width: 40px; height: 40px; border-radius: 12px; border: 1px solid var(--contour); background: rgba(22,32,43,.92); color: var(--snow); font: 700 22px/1 inherit; display: flex; align-items: center; justify-content: center; cursor: pointer; }
.map-empty { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; color: var(--muted); font-size: 14px; pointer-events: none; }
.map-hint { font-size: 12.5px; color: var(--muted); margin: 8px 2px 0; }
.map-list { position: absolute; left: 8px; right: 8px; bottom: 8px; border: 1px solid var(--contour); border-radius: 14px; background: rgba(30,43,56,.97); padding: 8px 12px 6px; max-height: 48%; overflow-y: auto; touch-action: pan-y; cursor: default; box-shadow: 0 8px 24px rgba(0,0,0,.4); }
.map-list-h { display: flex; justify-content: space-between; align-items: center; }
.map-list-h .mono-l { font-family: var(--mono); font-size: 11px; letter-spacing: .08em; text-transform: uppercase; color: var(--ochre); }
.map-row { display: flex; align-items: center; gap: 12px; width: 100%; text-align: left; background: none; border: 0; border-top: 1px solid var(--contour); padding: 10px 2px; color: var(--snow); cursor: pointer; font: inherit; }
.map-row:first-of-type { border-top: 0; }
.map-row-d { font-family: var(--mono); font-size: 12px; color: var(--ochre); width: 58px; flex: none; }
.map-row-n { flex: 1; min-width: 0; font-weight: 700; font-size: 14.5px; }
.map-row-n small { display: block; font-weight: 400; color: var(--muted); font-size: 12.5px; margin-top: 2px; }
.tgt-card { margin: 18px 0 6px; padding: 18px; border-radius: 14px; border: 1px solid rgba(224,166,60,.45); background: var(--panel); display: grid; gap: 14px; }
.tgt-card .plan-head, .tgt-card .plan-sub, .tgt-card .plan-foot, .tgt-card .plan-l2 { margin: 0; }
.tgt-sug { display: grid; gap: 6px; padding: 12px 14px; border-radius: 12px; background: rgba(224,166,60,.08); border: 1px solid rgba(224,166,60,.3); }
.app .tgt-sug p { margin: 0; }
.tgt-sug-p { font-size: 15px; } .tgt-sug-p b { font-family: var(--mono); font-size: 18px; color: var(--ochre); }
.tgt-src { font-size: 13px; color: var(--muted); line-height: 1.4; }
.tgt-sug .btn { justify-self: start; margin-top: 4px; }
.tgt-fld { margin: 0; } .tgt-fld .input { max-width: 180px; }
.tgt-pace { display: flex; align-items: baseline; gap: 8px; } .tgt-pace b { font-family: var(--disp); font-size: 34px; color: var(--snow); } .tgt-pace span { color: var(--muted); font-size: 13px; }
.tgt-splits { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(120px, 1fr)); gap: 8px; }
.tgt-splits li { display: flex; justify-content: space-between; gap: 8px; padding: 8px 10px; border-radius: 10px; background: var(--panel-2); font-size: 13.5px; }
.tgt-splits li span { color: var(--muted); } .tgt-splits li b { font-family: var(--mono); font-weight: 600; }
.tgt-splits li.tgt-fin { border: 1px solid rgba(224,166,60,.5); } .tgt-splits li.tgt-fin b { color: var(--ochre); }
.tgt-vs { color: #F0A48C; } .tgt-vs.ok { color: var(--teal); }
.plan-card { margin: 18px 0 6px; padding: 18px 18px; border-radius: 14px; border: 1px solid rgba(70,182,166,.45); background: var(--panel); }
.plan-head { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; }
.plan-l { font-family: var(--mono); font-size: 11px; letter-spacing: .08em; text-transform: uppercase; color: var(--ochre); margin: 0; }
.plan-l2 { color: #7fdacd; }
.plan-n { font-size: 12px; color: var(--muted); }
.plan-sub { font-size: 12.5px; color: var(--muted); margin: 8px 0 0; line-height: 1.45; }
.plan-bars { display: flex; align-items: flex-end; gap: 5px; height: 120px; margin-top: 22px; }
.plan-col { flex: 1; position: relative; height: 100%; }
.plan-p, .plan-a { position: absolute; left: 0; right: 0; bottom: 0; border-radius: 4px; }
.plan-p { border: 1px dashed #4a6378; }
.plan-tap .plan-p { border-color: #3a5a55; }
.plan-race .plan-p { border: 1px solid var(--ochre); background: rgba(224,166,60,.18); }
.plan-a { background: var(--ochre); }
.plan-a.ok { background: var(--teal); }
.plan-ax { display: flex; justify-content: space-between; font-size: 11.5px; color: var(--muted); margin-top: 10px; }
.plan-now { margin-top: 18px; padding-top: 16px; border-top: 1px solid var(--contour); }
.plan-nums { display: flex; justify-content: space-between; align-items: baseline; flex-wrap: wrap; gap: 4px 12px; margin-top: 8px; }
.plan-nums b { font-size: 28px; font-weight: 800; color: var(--snow); }
.plan-nums small { font-size: 15px; color: var(--muted); font-weight: 600; }
.plan-left { color: #7fdacd; font-weight: 700; font-size: 14px; }
.plan-prog { height: 8px; background: var(--contour); border-radius: 8px; margin-top: 12px; overflow: hidden; }
.plan-prog i { display: block; height: 100%; background: linear-gradient(90deg, #46B6A6, var(--ochre)); }
.plan-tip { font-size: 13.5px; color: var(--snow); margin: 14px 0 0; line-height: 1.45; }
.plan-lv { margin-top: 18px; padding-top: 16px; border-top: 1px solid var(--contour); display: flex; flex-wrap: wrap; gap: 8px; }
.plan-lv .chip { padding: 9px 14px; font-size: 13.5px; }
.plan-foot { font-size: 12px; color: var(--muted); margin: 12px 0 0; line-height: 1.45; }
.dist-chips { display: flex; flex-wrap: wrap; gap: 8px; padding: 4px 0 0; }
.sheet-body .dist-chips .chip { padding: 9px 14px; font-size: 14px; }
.dist-chips::-webkit-scrollbar { display: none; }
.dist-chips .chip { flex: none; }
.pack-card { margin: 16px 0 4px; padding: 14px 16px; border-radius: 14px; border: 1px solid rgba(224,166,60,.5); background: var(--panel); }
.pack-head { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; }
.pack-l { font-family: var(--mono); font-size: 11px; letter-spacing: .08em; text-transform: uppercase; color: var(--ochre); margin: 0; }
.pack-n { font-size: 12px; color: var(--muted); }
.pack-ul { list-style: none; margin: 8px 0 0; padding: 0; }
.pack-li { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 5px 0; }
.pack-li label { display: flex; align-items: center; gap: 10px; color: var(--snow); font-size: 14.5px; cursor: pointer; }
.pack-li input { width: 18px; height: 18px; accent-color: var(--teal); }
.pack-li.on span { color: var(--muted); text-decoration: line-through; }
.pack-x { background: none; border: 0; color: var(--muted); font-size: 20px; line-height: 1; padding: 0 6px; cursor: pointer; }
.pack-add { display: flex; gap: 8px; margin-top: 10px; }
.pack-add .input { flex: 1; min-width: 0; }
.chal-tease { margin: 0 0 18px; padding: 14px 16px; border-radius: 14px; border: 1px solid rgba(70,182,166,.45); background: linear-gradient(135deg, rgba(70,182,166,.12), rgba(70,182,166,.02) 60%), var(--panel); }
.ct-l { font-family: var(--mono); font-size: 11px; letter-spacing: .08em; text-transform: uppercase; color: #7fdacd; margin: 0; }
.ct-p { font-size: 14px; color: var(--snow); margin: 6px 0 0; }
.ct-btn { width: 100%; margin-top: 12px; }
.chal-tease { padding: 16px; }
.app .chal-tease .ct-p { margin: 8px 0 0; line-height: 1.45; }
.app .chal-tease .ct-p + * { margin-top: 14px; }
.app .chal-tease .ct-btn { margin-top: 16px; }
.chal-sample { margin-top: 12px; padding: 10px 12px; border-radius: 10px; background: rgba(0,0,0,.18); border: 1px dashed var(--contour); }
.cs-l { font-family: var(--mono); font-size: 10.5px; letter-spacing: .08em; text-transform: uppercase; color: var(--muted); margin: 0 0 6px; }
.cs-row { display: grid; grid-template-columns: 78px 1fr auto; align-items: center; gap: 8px; font-size: 13px; color: var(--snow); padding: 3px 0; }
.cs-row b { color: var(--ochre); font-size: 13px; }
.cs-bar { height: 6px; border-radius: 6px; background: var(--contour); overflow: hidden; }
.cs-bar i { display: block; height: 100%; background: linear-gradient(90deg, #46B6A6, var(--ochre)); }
.chal-perks { list-style: none; margin: 8px 0 0; padding: 0; color: var(--snow); font-size: 13.5px; }
.chal-perks li { margin: 4px 0; padding-left: 20px; position: relative; }
.chal-perks li::before { content: "✓"; position: absolute; left: 0; color: #7fdacd; font-weight: 700; }
.nf-box { margin-top: 12px; padding-top: 10px; border-top: 1px solid var(--contour); }
.nf-row { display: grid; grid-template-columns: 80px 1fr; align-items: center; gap: 8px; margin-top: 8px; }
.wx-line { margin-top: 12px; padding: 9px 12px; border-radius: 10px; background: rgba(70,182,166,.10); border: 1px solid rgba(70,182,166,.35); font-size: 13.5px; color: var(--snow); }
.wx-line b { display: block; font-family: var(--mono); font-size: 10.5px; font-weight: 400; letter-spacing: .08em; text-transform: uppercase; color: #7fdacd; margin-bottom: 3px; }
.wx-card { margin: 16px 0 4px; padding: 14px 16px; border-radius: 14px; border: 1px solid rgba(70,182,166,.4); background: linear-gradient(135deg, rgba(70,182,166,.13), rgba(70,182,166,.02) 60%), var(--panel); }
.wx-l { font-family: var(--mono); font-size: 11px; letter-spacing: .08em; text-transform: uppercase; color: #7fdacd; margin: 0; }
.wx-row { display: flex; align-items: center; gap: 14px; margin: 8px 0; }
.wx-ic { font-size: 40px; line-height: 1; }
.wx-t { font-size: 32px; font-weight: 700; color: var(--snow); }
.wx-t small { font-size: 18px; font-weight: 500; color: var(--muted); }
.wx-chips { display: flex; gap: 8px; flex-wrap: wrap; }
.wx-chips span { font-size: 12.5px; padding: 4px 10px; border-radius: 20px; background: rgba(255,255,255,.06); color: var(--snow); }
.wx-tip { font-size: 13.5px; color: var(--snow); margin: 10px 0 0; }
.wx-u { font-size: 11.5px; color: var(--muted); margin: 6px 0 0; }
.goal-card { width: 100%; display: block; margin: 0 0 18px; padding: 14px 16px; border: 1px solid rgba(70,182,166,.45); border-radius: 14px; background: var(--panel); color: inherit; font: inherit; text-align: left; cursor: pointer; }
.goal-l { display: flex; justify-content: space-between; font-family: var(--mono); font-size: 11px; letter-spacing: .08em; text-transform: uppercase; color: #7fdacd; }
.goal-v { display: block; font-size: 21px; font-weight: 700; color: var(--ochre); margin-top: 2px; }
.goal-s { display: block; font-size: 12.5px; color: var(--muted); margin-top: 2px; }
.goal-src { opacity: .8; }
.goal-n { display: block; font-size: 15px; color: var(--snow); font-weight: 600; margin-top: 6px; }
.goal-cta { display: block; font-size: 13.5px; color: var(--ochre); font-weight: 600; margin-top: 6px; }
.goal-chips { margin-top: 10px; }
.home-ach { width: 100%; display: grid; grid-template-columns: 52px 1fr; gap: 14px; align-items: center; margin: 0 0 22px; padding: 14px 16px; border: 1px solid rgba(224,166,60,.45); border-radius: 14px; color: inherit; font: inherit; text-align: left; cursor: pointer;
  background: linear-gradient(135deg, rgba(224,166,60,.12), rgba(224,166,60,.02) 60%), var(--panel); }
.home-ach-l { display: block; font-family: var(--mono); font-size: 11px; letter-spacing: .08em; color: var(--ochre); text-transform: uppercase; }
.home-ach-n { display: block; font-size: 16px; color: var(--snow); font-weight: 600; margin-top: 3px; }
.home-ach .ach-bar { margin-top: 8px; }
.hc-zone { display: block; border-color: rgba(70,182,166,.45); }
.hc-apps { display: flex; flex-wrap: wrap; gap: 8px; margin: 14px 0 16px; }
.hc-apps span { border: 1px solid var(--contour); border-radius: 20px; padding: 6px 12px; font-size: 13px; color: var(--snow); background: rgba(255,255,255,.03); }
.hc-ok { display: flex; align-items: center; gap: 10px; color: #9FE3D8; font-weight: 700; font-size: 15px; margin: 12px 0; }
.hc-ok i { width: 26px; height: 26px; border-radius: 50%; background: #2f9e8a; color: #fff; display: flex; align-items: center; justify-content: center; font-style: normal; font-size: 15px; }
.hc-row { display: flex; justify-content: space-between; align-items: center; gap: 12px; padding: 12px 0; border-top: 1px solid var(--contour); font-size: 14.5px; color: var(--snow); }
.hc-row small { display: block; color: var(--muted); font-size: 12.5px; margin-top: 3px; }
.hc-last { font-family: var(--mono); }
.hc-sw { appearance: none; -webkit-appearance: none; width: 46px; height: 26px; border-radius: 13px; background: var(--contour); position: relative; flex: none; cursor: pointer; transition: background .15s; }
.hc-sw::after { content: ""; position: absolute; left: 3px; top: 3px; width: 20px; height: 20px; border-radius: 50%; background: #fff; transition: left .15s; }
.hc-sw:checked { background: #2f9e8a; } .hc-sw:checked::after { left: 23px; }
.hc-priv { margin-top: 12px; }
.hc-need { margin: 10px 0 0; color: var(--gold, #E7A93C); }
.hc-imp { margin: 0 0 14px; border: 1px dashed rgba(70,182,166,.6); border-radius: 12px; padding: 12px; display: grid; gap: 8px; }
.hc-imp-b { width: 100%; min-height: 44px; border-radius: 10px; border: 1px solid #2f9e8a; background: rgba(47,158,138,.12); color: #9FE3D8; font-weight: 700; font-size: 15px; font-family: inherit; cursor: pointer; }
.hc-imp-r { display: flex; justify-content: space-between; align-items: center; gap: 10px; padding-top: 8px; border-top: 1px solid var(--contour); font-size: 14px; color: var(--snow); }
.hc-imp-r small { display: block; color: var(--muted); font-size: 12px; }
.hc-imp-r .btn-sm { min-height: 34px; padding: 4px 12px; font-size: 13.5px; }
.hc-stats { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin: 16px 0 10px; position: relative; }
.hc-stats div { border: 1px solid var(--contour); border-radius: 10px; padding: 10px 4px; }
.hc-stats b { display: block; font-size: 21px; color: var(--snow); font-variant-numeric: tabular-nums; }
.hc-stats span { font-family: var(--mono); font-size: 10.5px; color: var(--muted); text-transform: uppercase; }
.hc-leg { color: var(--snow); }
.hc-gap { display: block; height: 10px; }
.rate-med b { color: var(--ochre); font-size: 52px; }
.rate-later { margin-top: 14px; background: none; border: 0; color: var(--muted); font: inherit; font-size: 14px; text-decoration: underline; cursor: pointer; position: relative; }
.chal-rank { font-style: normal; color: var(--muted); font-family: var(--mono); font-size: 12px; margin-right: 6px; }
.chal-me .chal-name { font-weight: 700; }
.chal-crew { font-family: var(--mono); font-size: 11.5px; color: var(--muted); }
.chal-wait { margin-top: 14px; display: grid; gap: 12px; padding: 12px 14px; border-radius: 12px; border: 1px solid rgba(70,182,166,.35); background: rgba(70,182,166,.08); }
.chal-wait-p { display: flex; gap: 10px; align-items: flex-start; margin: 0; font-size: 14px; line-height: 1.45; color: var(--snow); }
.chal-wait-p svg { flex: none; margin-top: 1px; color: var(--teal); }
.chal-inv-btn { justify-self: start; min-height: 40px; }
.pub-card { padding: 16px; border-radius: 14px; border: 1px solid rgba(224,166,60,.55); background: linear-gradient(140deg, rgba(224,166,60,.14), rgba(224,166,60,.02) 60%), var(--panel); display: grid; gap: 12px; }
.pub-top { display: flex; justify-content: space-between; align-items: baseline; gap: 14px; }
.pub-l { font-family: var(--mono); font-size: 11.5px; letter-spacing: .12em; text-transform: uppercase; color: var(--ochre); }
.pub-left { font-family: var(--mono); font-size: 11.5px; color: var(--muted); white-space: nowrap; }
.app .pub-card .pub-h { font-family: var(--disp); font-size: 26px; line-height: 1.05; margin: 0; }
.app .pub-card .pub-p, .app .pub-card .pub-priv { margin: 0; font-size: 14px; line-height: 1.45; color: var(--muted); }
.app .pub-card .pub-priv { font-size: 13px; }
.app .pub-card .pub-count { margin: 0; font-size: 14.5px; font-weight: 700; }
.pub-rows { display: grid; gap: 10px; }
.pub-row { display: grid; grid-template-columns: 24px minmax(0, 1fr) 84px 64px; align-items: center; gap: 10px; font-size: 15px; }
.pub-rows-all .pub-row { grid-template-columns: 30px minmax(0, 1fr) auto 70px; }
.pub-row .pub-n { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.pub-row b { text-align: right; white-space: nowrap; }
.pub-row.pub-me .pub-n, .pub-row.pub-me b { color: var(--ochre); }
.pub-rank { font-style: normal; font-family: var(--mono); font-size: 12.5px; color: var(--muted); }
.pub-r { font-family: var(--mono); font-size: 11.5px; color: var(--muted); white-space: nowrap; }
.pub-gap { text-align: center; color: var(--muted); }
.pub-row b.pub-ok { color: var(--teal); }
.pub-row.pub-me b.pub-ok { color: var(--ochre); }
.pub-res { border-color: rgba(70,182,166,.5); background: linear-gradient(140deg, rgba(70,182,166,.12), rgba(70,182,166,.02) 60%), var(--panel); }
.pub-res .pub-l { color: var(--teal); }
.pub-row .chal-bar i { background: linear-gradient(90deg, #46B6A6, var(--ochre, #E0A63C)); }
.pub-mine { display: grid; gap: 8px; padding-top: 2px; }
.app .pub-mine p { margin: 0; font-size: 14.5px; font-weight: 700; }
.pub-goal { display: block; height: 8px; border-radius: 5px; background: #2B3B4A; overflow: hidden; }
.pub-goal i { display: block; height: 100%; border-radius: 5px; background: linear-gradient(90deg, var(--teal), var(--ochre)); }
.pub-acts { display: flex; gap: 10px; margin-top: 4px; }
.pub-acts .btn { flex: 1 1 0; }
.chal-acts { display: flex; gap: 8px; flex-wrap: wrap; }
.chal-acts .btn-sm { min-height: 36px; padding: 6px 12px; font-size: 13.5px; }
.chal-copy-big { justify-self: center; }


.actions { margin-top: 10px; column-gap: 8px; }
.app .reg-link, .app .reg-link:hover { color: #1B1405; text-decoration: none; }
.actions .btn { padding: 8px 12px; font-size: 14px; }

/* kartica: naziv sam u redu, oznake uvek na istom mestu ispod */
.card { padding: 18px 18px 26px 14px; }
.card-name { margin: 0; }
.card-meta { display: flex; align-items: center; flex-wrap: wrap; gap: 6px 8px; margin-top: 8px; font-size: 14px; line-height: 1.4; color: #B7C9D6; }
.card-meta .tag { order: -1; }
.tag { text-transform: none; letter-spacing: .02em; font-size: 11.5px; padding: 3px 8px; }
.flag { font-size: 17px; line-height: 1; font-family: 'Noto Color Emoji', 'Apple Color Emoji', 'Segoe UI Emoji', sans-serif; }
.city { color: var(--snow); }
.nowrap { white-space: nowrap; }
.away { font-size: 13px; }
.dists { margin-top: 12px; }
.dist { font-size: 13px; }
.card-ridge { height: 34px; opacity: .26; }

/* naslov meseca odvojen od kartica, broj sa rečju */
.month { margin-bottom: 30px; }
.month-h { margin-bottom: 16px; padding-top: 4px; }
.month-n { font-size: 12px; color: #B7C9D6; letter-spacing: .04em; text-transform: none; }

/* traka za pretragu: polje + dugme Filteri */
.tb-inner { flex-wrap: nowrap; }
.search { flex: 1 1 auto; min-width: 0; min-height: var(--tap); font-size: 15px; }
.search::placeholder, .input::placeholder { color: #6E8598; opacity: 1; font-style: italic; }
.filters-btn { flex: none; padding: 8px 14px; }
.filters-on { border-color: var(--ochre); color: var(--ochre); }
.filters-count { font-size: 11px; padding: 3px 6px; }
.reset-inline { flex: none; font-size: 13px; padding: 6px 8px; color: #FFB3C0; }

/* filter sheet */
.sheet-body { display: grid; gap: 18px; }
.toggles { display: grid; gap: 4px; }
.toggle { display: flex; align-items: center; gap: 12px; min-height: var(--tap); padding: 4px 2px; background: none; border: 0; color: var(--snow); font-family: var(--body); font-size: 15px; text-align: left; cursor: pointer; -webkit-appearance: none; appearance: none; }
.toggle-track { width: 44px; height: 26px; border-radius: 999px; background: #33485C; position: relative; flex: none; transition: background .16s ease; }
.toggle-knob { position: absolute; top: 3px; left: 3px; width: 20px; height: 20px; border-radius: 50%; background: #C5D5E1; transition: transform .16s ease, background .16s ease; }
.toggle[aria-checked="true"] .toggle-track { background: var(--ochre); }
.toggle[aria-checked="true"] .toggle-knob { transform: translateX(18px); background: #1B1405; }

/* forme: zaglavlje sa X, telo se skroluje, dugmad uvek vidljiva */
.modal-form, .modal-sheet { display: flex; flex-direction: column; padding: 0; overflow: hidden; }
.mf-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; padding: 16px 12px 14px 20px; border-bottom: 1px solid var(--contour); flex: none; }
.mf-head .modal-h { margin: 6px 0 0; }
.mf-titles { min-width: 0; }
.mf-head .modal-sub { margin: 6px 0 0; }
.mf-body { flex: 1 1 auto; overflow-y: auto; -webkit-overflow-scrolling: touch; overscroll-behavior: contain; padding: 18px 20px 24px; }
.mf-foot { flex: none; display: flex; justify-content: flex-end; gap: 8px; padding: 12px 20px; border-top: 1px solid var(--contour); background: var(--panel); }
.req { color: var(--ochre); font-weight: 700; margin-left: 2px; }
.app .req-note { font-size: 13px; color: #B7C9D6; margin-bottom: 16px; }
.lab { font-size: 12px; color: #B7C9D6; }
.fld { gap: 7px; }
.grid2 { gap: 16px 12px; }
.hint { font-size: 13px; color: #B7C9D6; line-height: 1.45; }
.err { font-family: var(--body); font-size: 13.5px; }
.input { min-height: var(--tap); font-size: 15px; }
select.select-empty { color: #8EA3B5; font-style: italic; }
select.input option { font-style: normal; color: initial; }

.datef { position: relative; display: flex; align-items: center; gap: 10px; min-height: var(--tap); padding: 0 12px; background: var(--panel); border: 1px solid var(--contour); border-radius: 8px; color: var(--snow); font-size: 15px; }
.datef-ico { color: var(--ochre); flex: none; }
.datef-empty .datef-txt { color: #8EA3B5; font-style: italic; }
.datef.input-bad { border-color: var(--crimson); }
.datef-native { position: absolute; inset: 0; width: 100%; height: 100%; opacity: 0; cursor: pointer; border: 0; padding: 0; margin: 0; font-size: 16px; }
.datef:focus-within { outline: 2px solid var(--ochre); outline-offset: 2px; }

.rows { margin-top: 22px; gap: 8px; }
.legs-top { display: flex; align-items: center; gap: 6px; }
.help-btn { width: 32px; height: 32px; border-radius: 50%; border: 1.5px solid #4A6680; background: transparent; color: #C5D5E1; font-weight: 700; font-size: 14px; cursor: pointer; position: relative; -webkit-appearance: none; appearance: none; }
.help-btn::after { content: ""; position: absolute; inset: -6px; }
.help-btn[aria-expanded="true"] { border-color: var(--ochre); color: var(--ochre); }
.help-p { font-size: 13.5px; line-height: 1.5; color: #C5D5E1; background: rgba(255,255,255,.04); border-left: 3px solid var(--ochre); padding: 8px 10px; border-radius: 0 6px 6px 0; }
.row3 { grid-template-columns: 1fr 1fr 44px; gap: 8px; }
.row-head { margin-bottom: -2px; }
.row-head .lab { font-size: 11.5px; }
.row-x { min-height: var(--tap); }
.add-row { justify-self: start; margin-top: 2px; }
.del-zone { margin-top: 22px; }

/* upis vremena: deonica i vreme u jednom redu */
.log { gap: 10px; }
.log .log-row { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; align-items: end; }
.log-leg { min-height: var(--tap); display: flex; align-items: center; font-family: var(--mono); font-size: 14px; color: var(--snow); }
.time-in { font-family: var(--mono); font-size: 18px; letter-spacing: .04em; text-align: center; }

@media (max-width: 620px) {
  .stats { grid-template-columns: repeat(3, 1fr); }
  .stat-val { font-size: 23px; }
  .tb-inner { padding: 10px 14px; flex-wrap: wrap; }
  .search { flex: 1 1 0; }
  .reset-inline { flex: 1 1 100%; justify-content: flex-start; min-height: 32px; padding: 2px 4px; }
  .card { padding: 16px 14px 24px 11px; }
  .seg-btn { font-size: 14px; padding: 8px 3px; }
  .log .log-row { grid-template-columns: 1fr 1fr; }

  /* forma preko celog ekrana, visina prati tastaturu */
  .overlay-form { padding: 0; align-items: flex-start; }
  .modal-form { max-width: none; width: 100%; border-radius: 0; border: 0;
    height: var(--form-h, calc(100dvh - var(--ad-h, 0px))); max-height: none; margin-top: var(--form-top, 0px); animation: fade .18s ease; }
  .mf-body { padding: 16px 16px 28px; }
  .mf-head { padding: 12px 8px 12px 16px; }
  .mf-foot { padding: 10px 16px; padding-bottom: max(10px, env(safe-area-inset-bottom)); }
  .mf-foot .btn { flex: 1 1 0; }
  .mf-foot .mr-auto { margin-right: 0; }
  .grid2 .fld:not(.fld-wide) { grid-column: auto; }

  /* filteri kao donji panel */
  .overlay-sheet { padding: 0; align-items: flex-end; }
  .modal-sheet { max-width: none; width: 100%; border-radius: 18px 18px 0 0; border-bottom: 0; max-height: 88dvh; }
}

/* razmaci na kartici (.app p / .app ul resetuju margine, zato .app ispred) */
.app .card-meta { margin-top: 10px; }
.app .dists { margin-top: 12px; gap: 8px; }
.app .result { margin-top: 14px; }
.app .seg { margin-top: 16px; }
.app .actions { margin-top: 12px; }
.card-name { line-height: 1.2; }
.cd-mon { margin-top: 6px; }
.cd-yr { margin-top: 4px; }
.card { padding-bottom: 30px; }
.card-ridge { height: 22px; opacity: .22; }
@media (max-width: 620px) { .card { padding-bottom: 28px; } }
.app .month-h { margin-bottom: 16px; }
.app .wipe-p { margin-bottom: 10px; }

/* kartica kao ulaz u detalje */
.card-tap { cursor: pointer; padding-right: 40px; }
.card-hit { position: absolute; inset: 0; z-index: 3; width: 100%; height: 100%; background: transparent; border: 0; border-radius: 12px; cursor: pointer; -webkit-appearance: none; appearance: none; }
.card-hit:focus-visible { outline: 2px solid var(--ochre); outline-offset: 2px; }
.card-tap:active { transform: scale(.995); }
.card-chev { position: absolute; right: 12px; top: 50%; margin-top: -11px; color: #6E8598; }
.card-tap:hover .card-chev { color: var(--snow); }
.app .card-foot { display: flex; align-items: center; flex-wrap: wrap; gap: 8px 10px; margin-top: 14px; }
.pill { font-size: 13px; font-weight: 700; padding: 5px 11px; border-radius: 999px; background: rgba(224,166,60,.16); color: var(--ochre); border: 1px solid rgba(224,166,60,.4); }
.pill-done { background: rgba(70,182,166,.16); color: var(--teal); border-color: rgba(70,182,166,.45); }
.pill-res { font-family: var(--mono); font-size: 13px; color: #C5D5E1; }
.pill-res b { font-family: var(--disp); font-size: 20px; color: var(--teal); font-weight: 700; }

/* ekran detalja */
.det-head { align-items: center; padding: 10px 14px 10px 6px; gap: 6px; justify-content: flex-start; }
.app .det-title { font-family: var(--disp); font-size: 24px; font-weight: 600; line-height: 1.15; min-width: 0; overflow: hidden; text-overflow: ellipsis; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
.det-body { display: flex; flex-direction: column; gap: 26px; }
.det-body > * { flex: none; }
.app a.btn-outline { color: var(--snow); }
.det-hero { position: relative; padding: 16px 16px 30px; border: 1px solid var(--contour); border-radius: 12px; background: var(--panel-2); overflow: hidden; }
.det-ridge { position: absolute; inset: auto 0 0 0; height: 46px; opacity: .45; pointer-events: none; }
.app .det-date { font-family: var(--disp); font-size: 22px; font-weight: 600; letter-spacing: .02em; color: var(--snow); }
.det-hero::first-letter { text-transform: uppercase; }
.app .det-note { margin-top: 10px; color: #FFB3C0; }
.app .det-h { font-family: var(--mono); font-size: 12px; letter-spacing: .1em; text-transform: uppercase; color: #B7C9D6; margin-bottom: 10px; font-weight: 600; }
.det-legs { display: grid; gap: 8px; }
.det-legs.det-legs-pick li { padding: 0; }
.leg-btn { display: flex; width: 100%; justify-content: space-between; align-items: center; min-height: 48px; padding: 10px 14px; border: 0; border-radius: 10px; background: transparent; color: inherit; font: inherit; text-align: left; cursor: pointer; -webkit-appearance: none; appearance: none; touch-action: manipulation; }
.leg-btn[aria-pressed="true"] { background: rgba(224,166,60,.14); box-shadow: inset 0 0 0 2px var(--ochre); }
.leg-btn[aria-pressed="true"] span { color: var(--ochre); font-weight: 700; }
.det-legs li { display: flex; justify-content: space-between; align-items: center; min-height: 48px; padding: 10px 14px; border: 1px solid var(--contour); border-radius: 10px; background: rgba(255,255,255,.03); font-family: var(--mono); font-size: 14px; color: #C5D5E1; }
.det-legs b { font-family: var(--disp); font-size: 22px; color: var(--snow); font-weight: 600; }
.app .det-sec .seg { margin-top: 0; }
.app .det-hint { margin-top: 10px; }
.det-res { padding: 14px; border-left: 3px solid var(--teal); background: rgba(70,182,166,.08); border-radius: 0 10px 10px 0; margin-bottom: 12px; }
.det-res-top { display: flex; align-items: center; flex-wrap: wrap; gap: 8px 14px; }
.det-res .res-time { font-size: 38px; }
.pr { font-size: 13px; font-weight: 700; color: #1B1405; background: var(--ochre); padding: 4px 10px; border-radius: 999px; }
.app .det-res-grid { display: grid; grid-template-columns: repeat(3, auto); justify-content: start; gap: 6px 26px; margin: 12px 0 0; }
.det-res-grid dt { font-family: var(--mono); font-size: 11px; letter-spacing: .08em; text-transform: uppercase; color: #B7C9D6; }
.det-res-grid dd { margin: 2px 0 0; font-family: var(--mono); font-size: 15px; color: var(--snow); }
.app .det-res-note { margin-top: 12px; font-size: 14px; line-height: 1.5; color: #C5D5E1; white-space: pre-wrap; }
.det-actions { display: grid; gap: 10px; }
.det-wide { width: 100%; }
.r-note { min-height: 88px; resize: vertical; line-height: 1.45; font-family: var(--body); }
.pace-out { font-size: 18px; }
@media (min-width: 621px) {
  .modal-detail { max-width: 560px; height: min(90vh, 900px); max-height: calc(100dvh - var(--ad-h, 0px) - 32px); }
}
@media (max-width: 620px) {
  .overlay-detail { background: var(--slate); }
  .modal-detail { animation: slidein .22s cubic-bezier(.2,.8,.3,1); }
}
@keyframes slidein { from { transform: translateX(24px); opacity: 0; } }

/* profil staze: sopstvena traka na dnu kartice, ispod teksta, ne iza njega */
.card { padding-bottom: 50px; }
.card-ridge { height: 34px; opacity: .85; inset: auto 0 0 0; border-top: 1px dashed rgba(255,255,255,.07); }
.card-done .card-ridge { opacity: 1; }
.det-hero { padding-bottom: 74px; }
.det-ridge { height: 58px; opacity: 1; }
@media (max-width: 620px) { .card { padding-bottom: 48px; } }
.when { display: inline-flex; align-items: center; gap: 5px; color: #8EA3B5; }
.det-hero { padding-bottom: 60px; }
.det-ridge { height: 46px; }

/* jezik: mali okvir, vidljiv, ali manji od zvona (44 px) */
.lang-btn {
  top: 20px; height: 32px; min-width: 40px; padding: 0 10px; border-radius: 999px;
  background: rgba(22,32,43,.6); -webkit-backdrop-filter: blur(6px); backdrop-filter: blur(6px);
  border: 1px solid rgba(197,213,225,.45); color: var(--snow); font-size: 11.5px; font-weight: 600;
  right: calc(max(14px, env(safe-area-inset-right)) + 54px);
}
.lang-btn::after { content: ""; position: absolute; inset: -6px -4px; }
.lang-btn:hover { border: 1px solid rgba(197,213,225,.8); }

/* ---------- tabovi: Početna / Trke / Statistika ---------- */
.app { --tabbar-h: 62px; }
.topbar { position: relative; border-bottom: 1px solid var(--contour); background: var(--slate); }
.topbar .hero-img, .topbar .hero-scrim { height: 96px; }
.topbar .hero-scrim { background: linear-gradient(180deg, rgba(15,23,31,.05) 0%, rgba(22,32,43,.35) 70%, rgba(22,32,43,.75) 100%); }
.main-tab { padding-top: 16px; }
.tab-pane { display: flex; flex-direction: column; gap: 28px; }
.app .sec-h { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-bottom: 12px; }
.app .sec-h h2 { font-family: var(--mono); font-size: 12px; font-weight: 600; letter-spacing: .1em; text-transform: uppercase; color: #B7C9D6; }
.sec-link { min-height: var(--tap); padding: 0 4px; background: none; border: 0; color: var(--ochre); font-family: var(--body); font-size: 14px; font-weight: 700; cursor: pointer; white-space: nowrap; }
.cc-pick { position: relative; display: inline-flex; align-items: center; gap: 4px; color: var(--snow); border: 1px solid var(--line, #4A6680); border-radius: 999px; padding: 6px 10px; text-transform: none; letter-spacing: 0; font-family: var(--body); font-size: 14px; font-weight: 600; margin-left: 4px; }
.cc-pick select { position: absolute; inset: 0; opacity: 0; width: 100%; cursor: pointer; font-size: 16px; }
.app .sec-cc { display: flex; align-items: center; flex-wrap: wrap; gap: 4px; }

.hero-card { position: relative; padding: 18px 16px 16px; border-radius: 14px; border: 1px solid rgba(224,166,60,.45); background: linear-gradient(135deg, rgba(224,166,60,.14), rgba(224,166,60,.02) 60%), var(--panel); }
.hero-card-plain { border-color: var(--contour); background: var(--panel); }
.app .hc-lbl { font-family: var(--mono); font-size: 11.5px; font-weight: 600; letter-spacing: .1em; text-transform: uppercase; color: var(--ochre); }
.app .hc-name { font-family: var(--disp); font-size: 28px; font-weight: 600; line-height: 1.12; margin: 6px 0 2px; }
.app .hc-p { font-size: 15px; line-height: 1.5; color: #C5D5E1; margin-top: 6px; }
.hc-count { display: grid; grid-auto-flow: column; grid-auto-columns: 1fr; gap: 8px; margin-top: 16px; }
.hc-count div { text-align: center; padding: 10px 4px; border: 1px solid var(--contour); border-radius: 10px; background: rgba(0,0,0,.18); }
.hc-count b { display: block; font-family: var(--disp); font-size: 30px; font-weight: 700; line-height: 1; }
.hc-count span { display: block; margin-top: 4px; font-family: var(--mono); font-size: 10.5px; letter-spacing: .06em; text-transform: uppercase; color: #B7C9D6; }
.hc-btns { display: flex; gap: 10px; margin-top: 16px; }
.hc-btns .btn { flex: 1 1 0; }

.carousel { display: flex; gap: 10px; overflow-x: auto; scroll-snap-type: x mandatory; margin: 0 -18px; padding: 2px 18px 6px; scrollbar-width: none; -webkit-overflow-scrolling: touch; }
.carousel::-webkit-scrollbar { display: none; }
.mini { position: relative; flex: 0 0 230px; justify-content: flex-start; scroll-snap-align: start; display: flex; flex-direction: column; gap: 5px; text-align: left; padding: 14px 14px 36px; border-radius: 12px; border: 1px solid var(--contour); background: var(--panel); color: var(--snow); cursor: pointer; overflow: hidden; font-family: var(--body); -webkit-appearance: none; appearance: none; }
.mini-d { font-family: var(--mono); font-size: 12px; font-weight: 600; color: var(--ochre); text-transform: uppercase; }
.mini-n { font-family: var(--disp); font-size: 21px; font-weight: 600; line-height: 1.15; }
.mini-m { font-size: 13px; color: #B7C9D6; line-height: 1.5; }
.mini-ridge { position: absolute; left: 0; right: 0; bottom: 0; height: 28px; }

.rows-list { display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; }
.row-race { display: flex; align-items: center; gap: 12px; width: 100%; min-width: 0; min-height: 60px; padding: 10px 12px; text-align: left; border-radius: 10px; border: 1px solid var(--contour); background: var(--panel); color: var(--snow); cursor: pointer; font-family: var(--body); -webkit-appearance: none; appearance: none; }
.row-race:hover { border-color: #46637E; }
.rr-date { flex: none; width: 44px; display: flex; flex-direction: column; align-items: center; border-right: 1px solid var(--contour); padding-right: 10px; }
.rr-date b { font-family: var(--disp); font-size: 23px; line-height: 1; }
.rr-date span { font-family: var(--mono); font-size: 10.5px; color: var(--ochre); text-transform: uppercase; margin-top: 2px; }
.rr-tx { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 3px; }
.rr-tx > b { font-size: 15.5px; line-height: 1.25; overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
.rr-tx > span { font-size: 13px; color: #B7C9D6; }
.rr-chev { color: #6E8598; font-size: 22px; line-height: 1; }
.row-race .pill { white-space: nowrap; font-size: 12px; padding: 3px 9px; }

.chart { display: flex; align-items: flex-end; gap: 5px; height: 150px; padding: 12px 10px 0; border-radius: 12px; border: 1px solid var(--contour); background: var(--panel); }
.bar { flex: 1; min-width: 0; height: 100%; display: flex; flex-direction: column; justify-content: flex-end; align-items: center; gap: 4px; }
.bar i { display: block; width: 100%; max-width: 30px; min-height: 2px; border-radius: 4px 4px 0 0; background: var(--teal); }
.bar em { font-style: normal; font-family: var(--mono); font-size: 10px; color: #C5D5E1; }
.bar span { font-family: var(--mono); font-size: 10px; color: #B7C9D6; padding-bottom: 6px; }
.pr-box { border-radius: 12px; border: 1px solid var(--contour); background: var(--panel); overflow: hidden; }
.pr-row { display: flex; justify-content: space-between; align-items: center; gap: 10px; width: 100%; min-height: 64px; padding: 12px 14px; border: 0; border-bottom: 1px solid var(--contour); background: none; color: var(--snow); text-align: left; cursor: pointer; font-family: var(--body); }
.pr-row:last-child { border-bottom: 0; }
.pr-row > span:first-child { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.pr-row b { font-family: var(--disp); font-size: 24px; color: var(--teal); line-height: 1; }
.pr-row > span:first-child > span { font-size: 13px; color: #B7C9D6; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.pr-pace { font-family: var(--mono); font-size: 14px; color: var(--snow); flex: none; }
.tab-pane .backup-zone, .tab-pane .danger-zone { margin: 0 0 12px; }
.tab-pane .foot { padding: 16px 0 8px; }

.add-btn { flex: none; width: var(--tap); padding: 0; }

.tabbar { position: fixed; left: 0; right: 0; bottom: var(--ad-h, 0px); z-index: 25; display: flex; height: var(--tabbar-h);
  background: rgba(15,22,30,.97); -webkit-backdrop-filter: blur(8px); backdrop-filter: blur(8px); border-top: 1px solid var(--contour);
  padding-bottom: env(safe-area-inset-bottom); box-sizing: content-box; }
.tabbar-btn { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 3px; background: none; border: 0; color: #8EA3B5; font-family: var(--body); font-size: 12.5px; font-weight: 600; cursor: pointer; -webkit-appearance: none; appearance: none; touch-action: manipulation; }
.tabbar-btn[aria-current="page"] { color: var(--ochre); }
.tabbar-btn[aria-current="page"] svg { filter: drop-shadow(0 0 8px rgba(224,166,60,.45)); }
.app::after { height: calc(var(--ad-h, 0px) + var(--tabbar-h) + env(safe-area-inset-bottom)); }
.to-top, .toast { margin-bottom: calc(var(--ad-h, 0px) + var(--tabbar-h)); }
.app .main { padding-bottom: 28px; }
@media (min-width: 621px) {
  .tabbar { left: 50%; right: auto; transform: translateX(-50%); width: min(560px, 100%); border-radius: 16px 16px 0 0; border: 1px solid var(--contour); border-bottom: 0; }
}
.bz-actions .btn { white-space: nowrap; padding-left: 10px; padding-right: 10px; font-size: 14px; }
.mini-n { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.mini-m { display: -webkit-box; -webkit-line-clamp: 1; -webkit-box-orient: vertical; overflow: hidden; }

/* redovi na početnoj i u statistici: više vazduha */
.rows-list { gap: 12px; }
.row-race { gap: 14px; min-height: 68px; padding: 14px 14px 14px 12px; }
.rr-date { width: 48px; padding-right: 12px; align-self: stretch; justify-content: center; }
.rr-date span { margin-top: 5px; }
.rr-tx { gap: 8px; }
.rr-tx > span { display: flex; align-items: center; flex-wrap: wrap; gap: 6px 8px; line-height: 1.35; }
.rr-tx .tag { margin-right: 0; }
.row-race .pill { margin-left: 4px; }

/* uvod */
.onb { position: fixed; inset: 0; z-index: 80; display: flex; flex-direction: column; background: radial-gradient(120% 70% at 50% 0%, #23384a 0%, var(--slate) 60%); color: var(--snow);
  padding: max(12px, env(safe-area-inset-top)) 20px max(16px, env(safe-area-inset-bottom)); outline: none; animation: fade .25s ease; touch-action: pan-y; }
.onb-top { display: flex; justify-content: space-between; align-items: center; min-height: 48px; }
.onb .onb-lang { position: static; }
.onb-body { flex: 1; display: flex; flex-direction: column; justify-content: center; align-items: center; text-align: center; gap: 18px; max-width: 460px; margin: 0 auto; width: 100%; animation: slidein .28s cubic-bezier(.2,.8,.3,1); }
.onb-art { width: 100%; display: flex; flex-direction: column; align-items: center; gap: 18px; min-height: 180px; justify-content: center; }
.onb-banner { width: 100%; height: 170px; border-radius: 16px; background-size: cover; background-position: left center; border: 1px solid var(--contour); box-shadow: 0 18px 50px rgba(0,0,0,.45); }
.onb-ico { width: 96px; height: 96px; border-radius: 50%; display: flex; align-items: center; justify-content: center; color: var(--ochre); background: rgba(224,166,60,.12); border: 1.5px solid rgba(224,166,60,.45); }
.app .onb-h { font-family: var(--disp); font-size: 32px; font-weight: 700; line-height: 1.1; letter-spacing: .01em; }
.app .onb-p { font-size: 16.5px; line-height: 1.55; color: #C5D5E1; max-width: 34ch; }
.onb-demo { display: grid; gap: 10px; width: 100%; max-width: 320px; }
.onb-search { display: block; text-align: left; padding: 11px 14px; border-radius: 10px; border: 1px solid var(--contour); background: var(--panel); color: #8EA3B5; font-style: italic; font-size: 15px; }
.onb-chips { display: flex; gap: 8px; justify-content: center; flex-wrap: wrap; }
.onb-chip { font-size: 13px; padding: 3px 10px; border-radius: 999px; border: 1px solid #4A6680; }
.onb-seg { width: 100%; max-width: 340px; pointer-events: none; }
.onb-seg .seg-btn { display: flex; align-items: center; justify-content: center; }
.onb-res { display: flex; flex-direction: column; align-items: center; gap: 10px; }
.onb-res .res-time { font-size: 52px; }
.onb-foot { display: flex; flex-direction: column; align-items: center; gap: 18px; max-width: 460px; width: 100%; margin: 0 auto; }
.onb-dots { display: flex; gap: 6px; }
.onb-dot { width: 32px; height: 32px; padding: 0; border: 0; background: none; cursor: pointer; position: relative; }
.onb-dot::after { content: ""; position: absolute; left: 50%; top: 50%; width: 9px; height: 9px; margin: -4.5px 0 0 -4.5px; border-radius: 999px; background: #4A6680; transition: width .2s ease, margin .2s ease, background .2s ease; }
.onb-dot[aria-selected="true"]::after { width: 24px; margin-left: -12px; background: var(--ochre); }
.onb-next { width: 100%; min-height: 52px; font-size: 17px; }
.onb-again { margin-bottom: 12px; }
@media (max-height: 640px) { .onb-banner { height: 120px; } .onb-ico { width: 72px; height: 72px; } .app .onb-h { font-size: 26px; } .app .onb-p { font-size: 15px; } .onb-art { min-height: 130px; } }

/* šta je novo */
.new-row { display: flex; align-items: center; gap: 14px; width: 100%; min-height: 64px; padding: 12px 14px; text-align: left; border-radius: 12px;
  border: 1px solid rgba(70,182,166,.45); background: linear-gradient(135deg, rgba(70,182,166,.14), rgba(70,182,166,.02) 60%), var(--panel);
  color: var(--snow); cursor: pointer; font-family: var(--body); -webkit-appearance: none; appearance: none; }
.new-row-ico { flex: none; width: 42px; height: 42px; border-radius: 50%; display: flex; align-items: center; justify-content: center; color: var(--teal); background: rgba(70,182,166,.14); }
.new-row-tx { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 4px; }
.new-row-tx b { font-size: 16px; }
.new-row-tx span { font-size: 13.5px; color: #B7C9D6; }
.new-badge { background: var(--teal); color: #0F1B1A; border-color: var(--teal); }
.new-card { padding: 18px 16px 16px; border-radius: 14px; border: 1px solid var(--contour); background: var(--panel-2); display: flex; flex-direction: column; gap: 10px; }
.new-ico { width: 56px; height: 56px; border-radius: 50%; display: flex; align-items: center; justify-content: center; color: var(--ochre); background: rgba(224,166,60,.12); border: 1.5px solid rgba(224,166,60,.4); }
.app .new-h { font-family: var(--disp); font-size: 26px; font-weight: 600; line-height: 1.1; }
.app .new-p { font-size: 15px; line-height: 1.5; color: #C5D5E1; margin-bottom: 4px; }

/* uvod ne ide ispod AdMob banera */
.onb { bottom: var(--ad-h, 0px); }

/* utisak */
.fb-row { border-color: var(--contour); background: var(--panel); }
.fb-row .new-row-ico { color: var(--ochre); background: rgba(224,166,60,.12); }
.app .tab-pane > .fb-row { margin-top: -16px; }
.stars { display: flex; gap: 6px; }
.star { width: 48px; height: 48px; display: flex; align-items: center; justify-content: center; border: 0; background: none; color: #3E546A; cursor: pointer; border-radius: 10px; -webkit-appearance: none; appearance: none; }
.star-on { color: var(--ochre); }
.fb-kind { margin-top: 18px; }
.fb-chips { display: flex; flex-wrap: wrap; gap: 8px; }
.fb-chip { min-height: 40px; padding: 6px 14px; border-radius: 999px; border: 1.5px solid #4A6680; background: transparent; color: var(--snow); font-family: var(--body); font-size: 14.5px; cursor: pointer; -webkit-appearance: none; appearance: none; }
.fb-chip[aria-pressed="true"] { background: var(--ochre); border-color: var(--ochre); color: #1B1405; font-weight: 700; }
#fb-text { margin-top: 0; }
.mf-body > .fld + .fld { margin-top: 18px; }

/* deljenje */
.share-icon-btn { flex: 0 0 var(--tap) !important; width: var(--tap); padding: 0; }
.sec-link { display: inline-flex; align-items: center; gap: 6px; }
.share-body { display: flex; flex-direction: column; align-items: center; gap: 14px; }
.share-img { width: 100%; max-width: 360px; max-height: 52dvh; object-fit: contain; border-radius: 14px; border: 1px solid var(--contour); box-shadow: 0 14px 40px rgba(0,0,0,.45); }
.share-wait { width: 100%; max-width: 360px; aspect-ratio: 4 / 5; border-radius: 14px; display: flex; align-items: center; justify-content: center; color: #B7C9D6; background: linear-gradient(90deg, var(--panel), var(--panel-2), var(--panel)); background-size: 200% 100%; animation: sweep 1.3s linear infinite; }
.share-sheet .hint { text-align: center; }
/* ---- UX: veće površine za dodir, čitljivija sitna slova, kontrast, vidljiv dodir ---- */
.view-tg { display: flex; gap: 0; padding: 8px 0 2px; flex: 1; max-width: 320px; background: none; }
.vt-btn { flex: 1; min-height: 44px; display: inline-flex; align-items: center; justify-content: center; gap: 8px; font: 600 14.5px/1 var(--sans, inherit); color: #B5C4D1; background: var(--panel); border: 1px solid var(--contour); cursor: pointer; transition: background-color .12s ease, color .12s ease; }
.vt-btn:first-child { border-radius: 12px 0 0 12px; } .vt-btn:last-child { border-radius: 0 12px 12px 0; border-left: 0; }
.vt-btn.on { background: var(--ochre); border-color: var(--ochre); color: #1B1405; }
.vt-btn:focus-visible { outline: 2px solid var(--ochre); outline-offset: 2px; }
.lang-btn::after { content: ""; position: absolute; inset: -8px -4px; }
.cc-pick { min-height: 40px; padding-top: 0; padding-bottom: 0; }
.cc-pick select { inset: -4px 0; height: auto; }
.dist-chips .chip, .plan-lv .chip, .plan-card .plan-lv .chip { min-height: 44px; }
.help-btn { position: relative; }
.help-btn::after { content: ""; position: absolute; inset: -6px; border-radius: 50%; }
.map-pin::after { content: ""; position: absolute; inset: -11px; border-radius: 50%; }
.map-pin.map-many::after { inset: -6px; }
.tag { font-size: 12px; }
.tag-city { color: #6FD3C4; }
.btn-danger { background: #C23350; border-color: #C23350; color: #FFFFFF; }
.btn-danger:hover { background: #D03C5A; }
.app button:not(:disabled):active, .app a.btn:active, .app [role=button]:active { filter: brightness(.86); transition: filter .08s ease; }
.toast.toast-act { display: flex; align-items: center; gap: 14px; padding: 6px 6px 6px 18px; pointer-events: auto; }
.toast-btn { min-height: 40px; padding: 0 16px; border-radius: 999px; border: 0; background: var(--ochre); color: #1B1405; font: 700 14px/1 inherit; cursor: pointer; flex: none; }
.cd-yr { font-size: 11px; }
.cd-mon, .stat-lab, .lab, .bell-days, .month-n, .plan-l, .pack-l, .ct-l, .wx-l, .goal-l, .home-ach-l, .ach-sec, .chal-lbl, .map-list-h .mono-l, .cs-l, .wx-line b, .hc-stats span, .hc-count span, .rr-date span, .det-res-grid dt, .chal-runs { font-size: 11.5px; }
.ach-pt, .hms-hint { font-size: 11px; }
@media (max-width: 360px) { .app .ach-n { font-size: 11.5px; letter-spacing: 0; } }
.app [data-testid=f-reset-inline] { min-height: 40px; }
.tb-row2 { max-width: 1080px; margin: 0 auto; padding: 0 18px 10px; }
.tb-row2 .view-tg { flex: 1; max-width: none; padding: 0; }
@media (max-width: 620px) { .tb-row2 { padding: 0 14px 10px; } }
.pill-interested { background: rgba(122,162,255,.14); color: #9DBBFF; border-color: rgba(122,162,255,.45); }
.ach-zone .ach-sub { margin: 8px 0 26px; line-height: 1.45; }
.ach-zone .ach-grid { gap: 28px 8px; }
.ach-zone .ach { gap: 10px; }
.ach-zone .ach-p { margin-top: 2px; }
.ach-zone .ach-sec { margin: 38px 0 14px; }
.ach-zone .ach-tier { margin-bottom: 14px; padding: 14px; }
@media (max-width: 360px) { .ach-zone .ach-grid { gap: 24px 4px; } }
/* ---- ujednačeni razmaci ---- */
.app .tab-pane > * { margin-top: 0; margin-bottom: 0; }
.tab-pane .backup-zone, .tab-pane .danger-zone { margin: 0 0 16px; }
.tab-pane section > .backup-zone:last-child, .tab-pane section > .danger-zone:last-child { margin-bottom: 0; }
.app .bell-h { margin-bottom: 12px; line-height: 1.2; }
.app .bell-note { margin-top: 12px; line-height: 1.5; }
.tb-row2 { padding-top: 4px; }
.app [data-testid=f-reset-inline] { margin: 2px 0; }
.plan-card .plan-lv { margin-bottom: 4px; }
.plan-card .plan-foot { margin-top: 14px; }
.plan-card .plan-foot + .plan-foot, .plan-card .plan-hint + .plan-foot { margin-top: 8px; }
.app .det-body > .plan-card, .app .det-body > .pack-card, .app .det-body > .wx-card { margin-top: 0; margin-bottom: 0; }
.hc-err { display: grid; gap: 8px; margin-top: 8px; } .hc-err p { margin: 0; }
.hc-chk { margin-top: 12px; display: grid; gap: 10px; }
.hc-chk-r { background: rgba(255,255,255,.03); border: 1px solid var(--contour); border-radius: 12px; padding: 12px 14px; display: grid; gap: 6px; font-size: 13.5px; color: #C5D5E1; }
.hc-chk-r p { margin: 0; line-height: 1.45; } .hc-chk-r b { color: var(--snow); }
.hc-chk-i { font-family: var(--mono); font-size: 12px; } .hc-chk-err { color: #FFB3C0; }
.hc-zone .hc-chk { margin-top: 18px; gap: 14px; }
.hc-zone .hc-chk + .bz-actions { margin-top: 18px; }
/* ---- mali ekrani: dugmad u podnožju, pretraga, Tvoje trke, profil ---- */
.mf-foot .btn { white-space: nowrap; }
@media (max-width: 380px) {
  .mf-foot { gap: 8px; }
  .mf-foot .btn { flex: 1 1 0; min-width: 0; padding-left: 10px; padding-right: 10px; font-size: 14.5px; }
  .app [data-testid=search] { font-size: 15px; padding-left: 12px; padding-right: 8px; }
  .row-race:has(> .pill:not(.pill-done)) { flex-wrap: wrap; row-gap: 8px; }
  .row-race:has(> .pill:not(.pill-done)) > .rr-tx { flex: 1 1 calc(100% - 76px); }
  .row-race > .pill:not(.pill-done) { order: 3; margin-left: 74px; font-size: 12px; padding: 4px 10px; }
  .row-race > .pill-done { flex: none; align-self: center; margin-left: 4px; }
  .app [data-testid="tab-profile-pane"] .prof-card { grid-template-columns: 72px 1fr; gap: 14px 12px; padding: 16px; }
  .app [data-testid="tab-profile-pane"] .prof-card .prof-av { width: 72px; height: 72px; font-size: 32px; }
}
/* ---- rok za prijavu, u blizini, prijatelji ---- */
.det-reg { margin-top: 10px; display: grid; gap: 4px; }
.det-reg p { margin: 0; font-size: 13.5px; color: #C5D5E1; } .det-reg p.warn { color: #FFB3C0; font-weight: 600; }
.reg-soon { position: relative; padding: 16px; border-radius: 14px; border: 1px solid rgba(214,70,95,.5); background: linear-gradient(135deg, rgba(214,70,95,.14), rgba(214,70,95,.02) 60%), var(--panel); }
.reg-soon-k { font-family: var(--mono); font-size: 11.5px; font-weight: 600; letter-spacing: .1em; text-transform: uppercase; color: #FF9FB0; margin: 0; }
.reg-soon-h { font-family: var(--disp); font-size: 21px; font-weight: 700; margin: 6px 0 8px; line-height: 1.2; }
.reg-soon-d { margin: 10px 0 0; font-size: 14px; color: #E9EEF3; }
.reg-soon-more { margin: 12px 0 0; font-size: 12.5px; color: var(--muted); }
.reg-soon .hc-btns { margin-top: 14px; }
.near-km { color: #9DBBFF; font-weight: 600; }
.near-from { display: grid; grid-template-columns: auto 1fr; gap: 8px; margin-top: 10px; align-items: center; }
.near-from .btn.on { border-color: var(--teal); color: #7fdacd; }
.map-ring { fill: rgba(224,166,60,.08); stroke: #E0A63C; }
.map-me { fill: #46B6A6; stroke: #fff; }
.det-fr { margin-top: 14px; display: flex; flex-wrap: wrap; align-items: center; gap: 10px; padding: 12px 14px; border: 1px solid rgba(70,182,166,.4); border-radius: 12px; background: rgba(70,182,166,.06); }
.det-fr p { margin: 0; flex: 1 1 160px; font-size: 13.5px; color: #DCE6EE; line-height: 1.4; }
.fr-avs { display: inline-flex; } .fr-av { width: 26px; height: 26px; border-radius: 50%; display: inline-grid; place-items: center; font: 700 12px var(--body); color: #0d1a14; border: 2px solid var(--panel); margin-left: -6px; } .fr-av:first-child { margin-left: 0; }
.fr-c0 { background: #E0A63C; } .fr-c1 { background: #46B6A6; } .fr-c2 { background: #9DBBFF; } .fr-c3 { background: #C07A45; }
.fr-zone { margin-top: 22px; padding-top: 18px; border-top: 1px solid var(--contour); }
.fr-h { font-family: var(--mono); font-size: 12px; letter-spacing: .1em; text-transform: uppercase; color: #9FE3D8; margin: 0 0 6px; }
.fr-list { list-style: none; margin: 12px 0 0; padding: 0; display: grid; gap: 10px; }
.fr-row { width: 100%; display: flex; gap: 12px; align-items: center; text-align: left; background: var(--panel-2, #23323f); border: 1px solid var(--contour); border-radius: 12px; padding: 12px; color: inherit; font: inherit; cursor: pointer; }
.fr-tx { flex: 1; min-width: 0; display: grid; gap: 6px; } .fr-tx > b { font-size: 15px; line-height: 1.25; }
.fr-who { display: flex; align-items: center; gap: 8px; font-size: 13px; color: #B7C9D6; flex-wrap: wrap; }
.fr-share { margin-top: 16px; }
@media (max-width: 380px) { .near-from { grid-template-columns: 1fr; } }

`;
