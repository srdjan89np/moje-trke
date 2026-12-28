#!/usr/bin/env node
// Build: data/*.js -> data/seed.js (SEED_RACES) + assets/banner.js + moje-trke.jsx -> dist/moje-trke.html
//
//   node scripts/build.js seed    samo regeneriše data/seed.js i races.json iz data/ (moje-trke.jsx se ne dira)
//   node scripts/build.js         seed + transpile + sklapanje HTML-a
//   node scripts/build.js android seed + www/index.html za Android (APK)
//
// Za HTML deo treba TypeScript (npx tsc). Seed deo radi sa golim Node-om.
// Android verzija radi bez interneta: React i Capacitor se ugrađuju u stranicu
// iz node_modules (npm install), umesto da se učitavaju sa CDN-a.

const fs = require("fs");
const path = require("path");
const { execSync } = require("child_process");

const ROOT = path.join(__dirname, "..");
const SRC = path.join(ROOT, "moje-trke.jsx");
const DIST = path.join(ROOT, "dist");
const SEED = path.join(ROOT, "data", "seed.js");
const BANNER_JS = path.join(ROOT, "assets", "banner.js");
const MAPA_JS = path.join(ROOT, "data", "mapa.js");

function loadRaces() {
  const files = ["data-rs-ba-me.js", "data-si-mk.js", "data-hr.js", "data-me-extra.js", "data-2027.js", "data-evropa.js", "data-svet.js"];
  const all = files.flatMap((f) => require(path.join(ROOT, "data", f)));
  const reg = require(path.join(ROOT, "data", "data-prijave.js"));
  // Rok za prijavu i poskupljenje kotizacije: { id: { do: "YYYY-MM-DD", kot: "YYYY-MM-DD" } } (oba opciona).
  const rokFile = path.join(ROOT, "data", "data-rokovi.js");
  const rok = fs.existsSync(rokFile) ? require(rokFile) : {};
  const zemlje = require(path.join(ROOT, "data", "data-zemlje.js"));

  const ids = all.map((r) => r[0]);
  const dup = ids.filter((x, i) => ids.indexOf(x) !== i);
  if (dup.length) throw new Error("Duplirani id: " + dup.join(", "));

  for (const [id, name, city, country, type, date, dists] of all) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error(`${id}: loš datum ${date}`);
    if (!["trail", "city"].includes(type)) throw new Error(`${id}: loš tip ${type}`);
    if (!name || !city || !country) throw new Error(`${id}: nedostaje polje`);
    if (!zemlje[country]) throw new Error(`${id}: zemlja ${country} nije u data/data-zemlje.js`);
    for (const [km, gain] of dists) {
      if (!(km > 0)) throw new Error(`${id}: loša dužina ${km}`);
      if (!(gain >= 0)) throw new Error(`${id}: loš uspon ${gain}`);
    }
  }

  const known = new Set(ids);
  for (const [id, url] of Object.entries(reg)) {
    if (!known.has(id)) throw new Error(`Link za nepostojeću trku: ${id}`);
    if (!/^https?:\/\//.test(url)) throw new Error(`${id}: loš url ${url}`);
  }
  const byId = Object.fromEntries(all.map((r) => [r[0], r]));
  for (const [id, v] of Object.entries(rok)) {
    if (!known.has(id)) throw new Error(`Rok za nepostojeću trku: ${id}`);
    for (const k of Object.keys(v)) if (!["do", "kot"].includes(k)) throw new Error(`${id}: nepoznato polje roka ${k}`);
    for (const k of ["do", "kot"]) if (v[k] !== undefined && (!/^\d{4}-\d{2}-\d{2}$/.test(v[k]) || v[k] > byId[id][5])) throw new Error(`${id}: loš datum roka ${k}=${v[k]}`);
  }

  all.sort((a, b) => a[5].localeCompare(b[5]) || a[1].localeCompare(b[1]));
  for (const [cc, v] of Object.entries(zemlje)) {
    if (!/^[A-Z]{2}$/.test(cc) || !Array.isArray(v) || v.length < 2 || !v.every((x) => typeof x === "string" && x))
      throw new Error(`data-zemlje.js: loš unos ${cc}`);
  }
  return { all, reg, rok, zemlje };
}

function writeSeed() {
  const { all, reg, rok, zemlje } = loadRaces();
  // Nazivi zemalja iz kalendara: { RS: { sr, en, srShort?, enShort? } } — nova zemlja bez nove verzije aplikacije.
  const countries = {};
  for (const [cc, [sr, en, srShort, enShort]] of Object.entries(zemlje))
    countries[cc] = { sr, en, ...(srShort ? { srShort } : {}), ...(enShort ? { enShort } : {}) };
  // Engleska imena gradova (data/data-gradovi-en.js): ceo naziv ili delovi oko „, " i crta.
  const EN = require(path.join(ROOT, "data", "data-gradovi-en.js"));
  const cityEn = (c) => EN[c] || c.split(/(, | — | – | - )/).map((p) => EN[p] || p).join("");
  // Koordinate za mapu trka (data/data-koordinate.js); trka bez koordinata se ne vidi na mapi.
  const GEO = require(path.join(ROOT, "data", "data-koordinate.js"));
  const races = all.map(([id, name, city, country, type, date, dists]) => ({
    id, name, city, ...(cityEn(city) !== city ? { cityEn: cityEn(city) } : {}), country, type, date,
    distances: dists.map(([km, gain]) => ({ km, gain })),
    ...(reg[id] ? { reg: reg[id] } : {}),
    ...(rok[id] && rok[id].do ? { regEnd: rok[id].do } : {}),
    ...(rok[id] && rok[id].kot ? { feeUp: rok[id].kot } : {}),
    ...(GEO[`${city}|${country}`] ? { geo: GEO[`${city}|${country}`] } : {}),
  }));
  const noGeo = [...new Set(races.filter((r) => !r.geo).map((r) => `${r.city}|${r.country}`))];
  if (noGeo.length) console.log(`mapa: ${noGeo.length} mesta bez koordinata (data/data-koordinate.js): ${noGeo.join("; ")}`);
  const lines = races.map((r) => "  " + JSON.stringify(r) + ",");
  // Oznaka verzije kalendara: aplikacija sa interneta uzima races.json samo ako je noviji.
  const generated = new Date().toISOString().slice(0, 19) + "Z";

  // Ugrađeni kalendar ide u poseban fajl, pa nedeljna dopuna trka ne menja kod aplikacije.
  fs.writeFileSync(SEED, `// Ugrađeni kalendar trka. Generiše \`node scripts/build.js seed\` iz data/*.js — ne menjaj ručno.\nconst SEED_GENERATED = "${generated}";\nconst SEED_COUNTRIES = ${JSON.stringify(countries)};\nconst SEED_RACES = [\n${lines.join("\n")}\n];\n`);

  // Javni kalendar koji aplikacija povlači sa GitHub-a (bez nove instalacije).
  const body = races.map((r) => "  " + JSON.stringify(r)).join(",\n");
  fs.writeFileSync(path.join(ROOT, "races.json"), `{"generated": "${generated}", "count": ${races.length}, "countries": ${JSON.stringify(countries)}, "races": [\n${body}\n]}\n`);

  console.log(`seed: ${lines.length} trka, ${Object.keys(reg).length} sa linkom za prijavu`);
}

function buildHtml(target) {
  const android = target === "android";
  const outDir = android ? path.join(ROOT, "www") : DIST;
  fs.mkdirSync(DIST, { recursive: true });
  fs.mkdirSync(outDir, { recursive: true });
  const tmp = path.join(DIST, ".tmp");
  fs.mkdirSync(tmp, { recursive: true });

  // JSX -> JS. Komponenta se izvozi kao default; u pregledaču nema modula,
  // pa import zamenjujemo globalnim React-om i dodajemo poziv za render.
  let s = fs.readFileSync(SRC, "utf8");
  // Ispred koda aplikacije: slika zaglavlja (assets/banner.js) i ugrađeni kalendar (data/seed.js).
  const pre = fs.readFileSync(BANNER_JS, "utf8") + "\n" + fs.readFileSync(SEED, "utf8") + "\n" + fs.readFileSync(MAPA_JS, "utf8") + "\n";
  s = s.replace(/\r\n/g, "\n").replace(/^import React[^\n]*\n/, () => "const { useState, useEffect, useMemo, useCallback, useContext, useRef } = React;\n" + pre);
  s = s.replace("export default function App()", "function App()");
  s += `
if (ReactDOM.createRoot) { ReactDOM.createRoot(document.getElementById("root")).render(React.createElement(App)); }
else { ReactDOM.render(React.createElement(App), document.getElementById("root")); }
`;
  const tsx = path.join(tmp, "app.tsx");
  fs.writeFileSync(tsx, s);
  execSync(`npx tsc ${tsx} --jsx react --target es2017 --noCheck --outDir ${tmp}`, { stdio: "inherit" });

  const js = fs.readFileSync(path.join(tmp, "app.js"), "utf8");
  let shell = fs.readFileSync(path.join(__dirname, "shell.html"), "utf8");
  if (android) shell = androidShell(shell);
  const [head, tail] = shell.split("<!--APP-->");
  const out = path.join(outDir, android ? "index.html" : "moje-trke.html");
  fs.writeFileSync(out, head + js + tail);
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log(`html: ${out} (${Math.round(fs.statSync(out).size / 1024)} KB)`);
}

// CDN skripte iz shell.html menja ugrađenim kopijama iz node_modules i dodaje
// most ka Capacitor dodacima (obaveštenja, dugme Nazad).
function androidShell(shell) {
  const nm = (rel) => path.join(ROOT, "node_modules", rel);
  const inline = (rel, required) => {
    const f = nm(rel);
    if (!fs.existsSync(f)) {
      if (required) throw new Error(`Nema ${rel} — pokreni "npm install".`);
      console.warn(`upozorenje: nema ${rel}, preskačem`);
      return "";
    }
    return `<script>\n${fs.readFileSync(f, "utf8").replace(/<\/script/gi, "<\\/script")}\n</script>\n`;
  };
  const start = shell.indexOf('<script src="https://cdnjs.cloudflare.com/ajax/libs/react/');
  const end = shell.indexOf("</head>");
  if (start < 0 || end < start) throw new Error("shell.html: ne nalazim React skripte");
  const scripts =
    inline("react/umd/react.production.min.js", true) +
    inline("react-dom/umd/react-dom.production.min.js", true) +
    inline("@capacitor/core/dist/capacitor.js", false) +
    inline("@capacitor/local-notifications/dist/plugin.js", false) +
    inline("@capacitor/app/dist/plugin.js", false) +
    `<script>
(function () {
  var C = window.Capacitor;
  if (!C || !C.isNativePlatform || !C.isNativePlatform()) return;
  var P = C.Plugins || {};
  var LN = (window.capacitorLocalNotifications && window.capacitorLocalNotifications.LocalNotifications) || P.LocalNotifications;
  var APP = (window.capacitorApp && window.capacitorApp.App) || P.App;
  if (LN) window.__nativeLN = LN;

  // Google AdMob baner na dnu ekrana. ID dolazi iz ADMOB_BANNER_ID (GitHub Secrets),
  // a bez njega se koristi Google-ov probni baner („Test Ad").
  var reg = (window.capacitorExports && window.capacitorExports.registerPlugin) || C.registerPlugin;
  var AD = P.AdMob || (reg ? reg("AdMob") : null);
  var BANNER = ${JSON.stringify(process.env.ADMOB_BANNER_ID || "ca-app-pub-3940256099942544/6300978111")};
  var TESTING = ${JSON.stringify(!process.env.ADMOB_BANNER_ID)};
  // „Podrži autora”: reklama za nagrađivanje (korisnik je sam pokreće). Uz probni baner ide i probna reklama.
  var REWARD = TESTING ? "ca-app-pub-3940256099942544/5224354917" : "ca-app-pub-6000407187020240/8493612733";
  // Rezervna kopija: fajl se upiše u keš aplikacije i otvori se Android „Deli” (Drive, mejl, Viber…).
  var FS = P.Filesystem || (reg ? reg("Filesystem") : null);
  var SH = P.Share || (reg ? reg("Share") : null);
  if (FS) {
    // Rezervna kopija direktno na telefon: Dokumenti › Moje trke (Android ≤ 10 traži dozvolu za memoriju).
    window.__nativeSaveFile = function (name, text) {
      var perm = FS.requestPermissions ? FS.requestPermissions().catch(function () { return null; }) : Promise.resolve(null);
      var write = function (n) {
        return FS.writeFile({ path: "Moje trke/" + n, data: text, directory: "DOCUMENTS", encoding: "utf8", recursive: true });
      };
      // Ako fajl sa tim imenom već postoji (npr. od ranije instalacije), probaj ime sa satom.
      return perm.then(function () { return write(name); }).catch(function () {
        var d = new Date(), p2 = function (x) { return String(x).padStart(2, "0"); };
        return write(name.replace(/[.]json$/, "-" + p2(d.getHours()) + p2(d.getMinutes()) + p2(d.getSeconds()) + ".json"));
      });
    };
  }
  if (FS && SH) {
    window.__nativeExport = function (name, text) {
      return FS.writeFile({ path: name, data: text, directory: "CACHE", encoding: "utf8" }).then(function (r) {
        return SH.share({ title: name, files: [r.uri], dialogTitle: name });
      });
    };
    // Slika za društvene mreže: base64 PNG → keš → sistemski „Deli”.
    window.__nativeShareImage = function (name, b64, text) {
      return FS.writeFile({ path: name, data: b64, directory: "CACHE" }).then(function (r) {
        return SH.share({ title: "Moje trke", text: text, files: [r.uri], dialogTitle: "Moje trke" });
      });
    };
  }
  // Google Play naplata (@capgo/native-purchases): „Bez reklama" i podrška autoru.
  var NP = P.NativePurchases || (reg ? reg("NativePurchases") : null);
  if (NP) {
    window.__billing = {
      products: function (ids) {
        return NP.getProducts({ productIdentifiers: ids, productType: "inapp" }).then(function (r) { return (r && r.products) || []; });
      },
      buy: function (id, consumable) {
        return NP.purchaseProduct({ productIdentifier: id, productType: "inapp", quantity: 1, isConsumable: !!consumable }).then(function (tx) {
          // Podrška može da se kupi ponovo: potroši je (ako dodatak to već nije uradio).
          if (consumable && tx && tx.purchaseToken && NP.consumePurchase) return Promise.resolve(NP.consumePurchase({ purchaseToken: tx.purchaseToken })).catch(function () {}).then(function () { return tx; });
          return tx;
        });
      },
      owned: function () {
        return NP.getPurchases({ productType: "inapp" }).then(function (r) {
          return ((r && r.purchases) || []).filter(function (p) { return p.purchaseState === undefined || String(p.purchaseState) === "1" || p.purchaseState === "PURCHASED"; }).map(function (p) { return p.productIdentifier; });
        });
      },
      restore: function () { return Promise.resolve(NP.restorePurchases()); }
    };
  }
  // Widget na početnom ekranu (naš mali dodatak TrkeWidget u MainActivity): aplikacija mu šalje
  // sledeću trku, prognozu i godišnji cilj; widget sam računa dane do starta.
  var WG = P.TrkeWidget || (reg ? reg("TrkeWidget") : null);
  if (WG) window.__widgetSet = function (s) { return Promise.resolve(WG.set({ data: s })).catch(function () {}); };
  // Health Connect (capacitor-health): samo čitanje trčanja — vrsta, datum, trajanje, km.
  var HP = P.HealthPlugin || (reg ? reg("HealthPlugin") : null);
  var AV = /Android ([0-9]+)/.exec(navigator.userAgent || "");
  if (HP && AV && Number(AV[1]) >= 9) {
    var HCP = ["READ_WORKOUTS", "READ_DISTANCE"];
    // Android vraća {permissions: {READ_WORKOUTS: true, ...}}, iOS/tipovi listu [{READ_WORKOUTS: true}] — podrži oba.
    var granted = function (r) {
      var p = r && r.permissions;
      if (!p) return false;
      if (Array.isArray(p)) return p.some(function (o) { return !!(o && o.READ_WORKOUTS); });
      return !!p.READ_WORKOUTS;
    };
    // Dodatak pravi Health Connect klijenta tek u isHealthAvailable() — mora se pozvati posle svakog
    // pokretanja aplikacije pre bilo čega drugog, inače čitanje pada ("lateinit healthConnectClient").
    var ready = null;
    var ensure = function () {
      if (!ready) ready = HP.isHealthAvailable().then(function (r) { var ok = !!(r && r.available); if (!ok) ready = null; return ok; }, function (e) { ready = null; throw e; });
      return ready;
    };
    window.__health = {
      available: function () { return ensure(); },
      request: function () { return ensure().then(function () { return HP.requestHealthPermissions({ permissions: HCP }); }).then(granted); },
      check: function () { return ensure().then(function () { return HP.checkHealthPermissions({ permissions: HCP }); }).then(granted); },
      store: function () { return HP.showHealthConnectInPlayStore(); },
      settings: function () { return ensure().catch(function () {}).then(function () { return HP.openHealthConnectSettings(); }); },
      workouts: function (s, e) { return ensure().then(function () { return HP.queryWorkouts({ startDate: s, endDate: e, includeHeartRate: false, includeRoute: false, includeSteps: false }); }).then(function (r) { return (r && r.workouts) || []; }); }
    };
  }
  // Lokacija za „Trke u blizini": nativni dodatak (Google lokacija, sam traži dozvolu i nudi da se uključi GPS).
  var GEO = P.Geolocation || (reg ? reg("Geolocation") : null);
  if (GEO) {
    var geoErr = function (e) {
      var c = String((e && (e.code || e.message)) || "");
      var k = /0003|denied|permission/i.test(c) ? "denied" : /0007|0009|0017|not enabled|turned off/i.test(c) ? "off" : "fail";
      var er = new Error(k); er.kind = k; throw er;
    };
    var geoOk = function (p) { return p && (p.location === "granted" || p.coarseLocation === "granted"); };
    window.__geo = function () {
      return GEO.checkPermissions().catch(function () { return {}; }).then(function (p) {
        if (geoOk(p)) return p;
        return GEO.requestPermissions({ permissions: ["location", "coarseLocation"] }).then(function (q) { if (!geoOk(q)) { var er = new Error("denied"); er.code = "OS-PLUG-GLOC-0003"; throw er; } return q; });
      }).then(function () {
        return GEO.getCurrentPosition({ enableHighAccuracy: false, timeout: 20000, maximumAge: 15 * 60 * 1000 }).catch(function (e) {
          // Bez mreže / grub položaj nije stigao: još jednom preko GPS-a.
          if (/0002|0010|0016|time/i.test(String((e && (e.code || e.message)) || ""))) return GEO.getCurrentPosition({ enableHighAccuracy: true, timeout: 25000, maximumAge: 15 * 60 * 1000 });
          throw e;
        });
      }).then(function (pos) { return { lat: pos.coords.latitude, lon: pos.coords.longitude }; }, geoErr);
    };
  }
  // Opciono ažuriranje: aplikacija poredi svoj build (versionCode) sa version.json na GitHub-u.
  if (APP && APP.getInfo) window.__appInfo = function () { return APP.getInfo(); };
  // Tekst za „Uporedi sa prijateljem": sistemski „Deli" (Viber, WhatsApp, poruke…).
  if (SH) window.__nativeShareText = function (text) { return SH.share({ title: "Moje trke", text: text, dialogTitle: "Moje trke" }); };
  // Nalog (Google prijava) i sinhronizacija (Firestore) — samo kad postoji assets/android/google-services.json.
  var FB_ON = ${JSON.stringify(fs.existsSync(path.join(ROOT, "assets", "android", "google-services.json")))};
  var FA = FB_ON ? (P.FirebaseAuthentication || (reg ? reg("FirebaseAuthentication") : null)) : null;
  var FF = FB_ON ? (P.FirebaseFirestore || (reg ? reg("FirebaseFirestore") : null)) : null;
  if (FA && FF) {
    var who = function (u) { return u && u.uid ? { uid: u.uid, email: u.email || "", name: u.displayName || "" } : null; };
    window.__auth = {
      current: function () { return FA.getCurrentUser().then(function (r) { return who(r && r.user); }); },
      signIn: function () { return FA.signInWithGoogle().then(function (r) { return who(r && r.user); }); },
      signOut: function () { return FA.signOut(); },
      remove: function () { return FA.deleteUser(); }
    };
    window.__cloud = {
      get: function (ref) { return FF.getDocument({ reference: ref }).then(function (r) { return r && r.snapshot ? r.snapshot.data || null : null; }); },
      set: function (ref, data) { return FF.setDocument({ reference: ref, data: data, merge: false }); },
      merge: function (ref, data) { return FF.setDocument({ reference: ref, data: data, merge: true }); },
      del: function (ref) { return FF.deleteDocument({ reference: ref }); }
    };
  }
  var setH = function (h) { document.documentElement.style.setProperty("--ad-h", (h || 0) + "px"); };
  if (AD) {
    AD.addListener("bannerAdSizeChanged", function (s) { setH(s && s.height); });
    AD.addListener("bannerAdFailedToLoad", function () { setH(0); });
    // „Bez reklama" (kupovina na Google Play-u): baner se ne prikazuje.
    var NOADS_KEY = "trke-bez-reklama", bannerOn = false;
    var noAds = function () { try { return localStorage.getItem(NOADS_KEY) === "1"; } catch (e) { return false; } };
    window.__adsOff = function () {
      try { localStorage.setItem(NOADS_KEY, "1"); } catch (e) {}
      if (bannerOn) { bannerOn = false; Promise.resolve(AD.removeBanner()).catch(function () {}); }
      setH(0);
    };
    window.__adsOn = function () {
      try { localStorage.removeItem(NOADS_KEY); } catch (e) {}
      if (!bannerOn) { bannerOn = true; adReady.catch(function () {}).then(function () { return AD.showBanner({ adId: BANNER, adSize: "ADAPTIVE_BANNER", position: "BOTTOM_CENTER", margin: 0, isTesting: TESTING }); }).catch(function () { setH(0); }); }
    };
    var adReady = AD.initialize({ initializeForTesting: TESTING });
    // Vraća Promise<boolean>: true ako je reklama odgledana do nagrade.
    window.__rewardAd = function () {
      var subs = [];
      var on = function (ev, fn) { var h = AD.addListener(ev, fn); subs.push(h); };
      var cleanup = function () {
        subs.forEach(function (h) { Promise.resolve(h).then(function (x) { if (x && x.remove) x.remove(); }).catch(function () {}); });
      };
      return new Promise(function (resolve, reject) {
        var rewarded = false, done = false;
        var finish = function (ok, err) { if (done) return; done = true; cleanup(); if (err && !rewarded) reject(err); else resolve(ok || rewarded); };
        on("onRewardedVideoAdReward", function () { rewarded = true; });
        on("onRewardedVideoAdDismissed", function () { setTimeout(function () { finish(rewarded); }, 300); });
        on("onRewardedVideoAdFailedToShow", function () { finish(false, new Error("show")); });
        adReady.catch(function () {})
          .then(function () { return AD.prepareRewardVideoAd({ adId: REWARD, isTesting: TESTING }); })
          .then(function () { return AD.showRewardVideoAd(); })
          .then(function (item) { if (item && (item.amount || item.type)) rewarded = true; })
          .catch(function (e) { finish(false, e || new Error("load")); });
        setTimeout(function () { finish(rewarded, rewarded ? null : new Error("timeout")); }, 180000);
      });
    };
    adReady
      .then(function () { return AD.requestConsentInfo ? AD.requestConsentInfo().catch(function () { return null; }) : null; })
      .then(function (c) {
        if (c && c.isConsentFormAvailable && c.status === "REQUIRED") {
          return AD.showConsentForm().catch(function () {}).then(function () {
            return AD.requestConsentInfo().catch(function () { return c; });
          });
        }
        return c;
      })
      .then(function (c) {
        // Korisnik iz EU mora moći da promeni saglasnost: dugme u podnožju aplikacije.
        if (c && c.privacyOptionsRequirementStatus === "REQUIRED" && AD.showPrivacyOptionsForm) {
          window.__adPrivacy = function () { return AD.showPrivacyOptionsForm().catch(function () {}); };
          window.dispatchEvent(new Event("adprivacy"));
        }
        if (noAds()) { setH(0); return null; }
        bannerOn = true;
        return AD.showBanner({ adId: BANNER, adSize: "ADAPTIVE_BANNER", position: "BOTTOM_CENTER", margin: 0, isTesting: TESTING });
      })
      .catch(function () { setH(0); });
  }
  if (APP) APP.addListener("backButton", function () {
    // Nazad zatvara otvoren prozor ili obaveštenja (kao Esc), pa vraća na vrh, pa izlazi.
    if (document.querySelector('[aria-modal="true"], [data-testid="bell-panel"]')) {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    } else if (window.__tabBack && window.__tabBack()) {
      // vraćeno na Početnu
    } else if (window.scrollY > 300) {
      window.scrollTo({ top: 0, behavior: "smooth" });
    } else {
      APP.exitApp();
    }
  });
})();
</script>
`;
  // Android (Capacitor 8, SystemBars "native"): bez viewport-fit=cover WebView ostaje
  // ispod statusne i navigacione trake, pa sadržaj ne ulazi pod njih.
  shell = shell.replace(", viewport-fit=cover", "");
  const start2 = shell.indexOf('<script src="https://cdnjs.cloudflare.com/ajax/libs/react/');
  const end2 = shell.indexOf("</head>");
  return shell.slice(0, start2) + scripts + shell.slice(end2);
}

writeSeed();
if (process.argv[2] !== "seed") buildHtml(process.argv[2]);
