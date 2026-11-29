#!/usr/bin/env node
// Capacitor hook (package.json "capacitor:copy:after"): upisuje AdMob ID aplikacije
// u android/app/src/main/AndroidManifest.xml. Bez njega Google Mobile Ads ruši
// aplikaciju pri pokretanju. ID dolazi iz ADMOB_APP_ID, a bez njega ide Google-ov probni ID.
const fs = require("fs");
const path = require("path");

const file = path.join(__dirname, "..", "android", "app", "src", "main", "AndroidManifest.xml");
if (!fs.existsSync(file)) process.exit(0);

const id = process.env.ADMOB_APP_ID || "ca-app-pub-3940256099942544~3347511713";
let xml = fs.readFileSync(file, "utf8");
const tag = `<meta-data android:name="com.google.android.gms.ads.APPLICATION_ID" android:value="${id}"/>`;
const re = /<meta-data\s+android:name="com\.google\.android\.gms\.ads\.APPLICATION_ID"[^>]*\/>/;

if (re.test(xml)) xml = xml.replace(re, tag);
else xml = xml.replace("</application>", `    ${tag}\n    </application>`);
// Rezervna kopija u Dokumenti › Moje trke: na Androidu 9 i starijem treba dozvola za memoriju,
// a na Androidu 10 „legacy” pristup. Od Androida 11 dozvola nije potrebna.
// Capacitor Filesystem traži obe dozvole (čitanje i pisanje) — bez obe Android 10 i stariji odbijaju zahtev.
for (const p of ["READ_EXTERNAL_STORAGE", "WRITE_EXTERNAL_STORAGE"]) {
  const perm = `<uses-permission android:name="android.permission.${p}" android:maxSdkVersion="29" />`;
  if (!xml.includes(`android.permission.${p}"`)) xml = xml.replace("</manifest>", `    ${perm}\n</manifest>`);
}
// Google Play naplata („Bez reklama", podrška autoru).
if (!xml.includes("com.android.vending.BILLING")) xml = xml.replace("</manifest>", '    <uses-permission android:name="com.android.vending.BILLING" />\n</manifest>');
if (!xml.includes("requestLegacyExternalStorage")) xml = xml.replace("<application", '<application android:requestLegacyExternalStorage="true"');
fs.writeFileSync(file, xml);

// Firebase (Google prijava + Firestore): google-services.json u android/app i Google dodatak u variables.gradle.
require("./android-firebase.js");

// R8 (smanjivanje i maskiranje koda) za release verziju.
require("./android-r8.js");
console.log("AdMob APPLICATION_ID:", id.startsWith("ca-app-pub-3940256099942544") ? "probni (Google test)" : "pravi");
