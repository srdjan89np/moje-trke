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
// Filteri › U blizini: lokacija telefona (samo dok je aplikacija otvorena, ne šalje se nikome).
for (const p of ["ACCESS_COARSE_LOCATION", "ACCESS_FINE_LOCATION"]) {
  if (!xml.includes(`android.permission.${p}"`)) xml = xml.replace("</manifest>", `    <uses-permission android:name="android.permission.${p}" />\n</manifest>`);
}
// Health Connect (capacitor-health): čitamo samo trčanja i pređeni put. Ostale dozvole koje dodatak
// navodi (puls, težina, ishrana…) uklanjamo, da se ne traže i ne pojavljuju u Health Connect-u.
if (!xml.includes("xmlns:tools=")) xml = xml.replace("<manifest ", '<manifest xmlns:tools="http://schemas.android.com/tools" ');
if (!xml.includes("com.google.android.apps.healthdata")) {
  xml = xml.replace("</manifest>", `    <queries>
        <package android:name="com.google.android.apps.healthdata" />
    </queries>
    <uses-permission android:name="android.permission.health.READ_EXERCISE" />
    <uses-permission android:name="android.permission.health.READ_DISTANCE" />
${["READ_STEPS", "READ_ACTIVE_CALORIES_BURNED", "READ_TOTAL_CALORIES_BURNED", "READ_FLOORS_CLIMBED", "READ_HEART_RATE", "READ_EXERCISE_ROUTE", "READ_WEIGHT", "READ_HEIGHT", "READ_BODY_FAT", "READ_LEAN_BODY_MASS", "READ_NUTRITION"]
  .map((p) => `    <uses-permission android:name="android.permission.health.${p}" tools:node="remove" />`).join("\n")}
</manifest>`);
  // Ekran „zašto aplikacija traži dozvolu” (Health Connect otvara politiku privatnosti).
  xml = xml.replace("</application>", `    <activity android:name="com.fit_up.health.capacitor.PermissionsRationaleActivity" android:exported="true">
            <intent-filter><action android:name="androidx.health.ACTION_SHOW_PERMISSIONS_RATIONALE" /></intent-filter>
        </activity>
        <activity-alias android:name="ViewPermissionUsageActivity" android:exported="true"
            android:targetActivity="com.fit_up.health.capacitor.PermissionsRationaleActivity"
            android:permission="android.permission.START_VIEW_PERMISSION_USAGE">
            <intent-filter>
                <action android:name="android.intent.action.VIEW_PERMISSION_USAGE" />
                <category android:name="android.intent.category.HEALTH_PERMISSIONS" />
            </intent-filter>
        </activity-alias>
    </application>`);
}
// Adresa politike privatnosti za taj ekran.
const strings = path.join(__dirname, "..", "android", "app", "src", "main", "res", "values", "strings.xml");
if (fs.existsSync(strings)) {
  let sx = fs.readFileSync(strings, "utf8");
  if (!sx.includes("privacy_policy_url")) {
    sx = sx.replace("</resources>", '    <string name="privacy_policy_url">https://srdjan89np.github.io/moje-trke/privacy.html</string>\n</resources>');
    fs.writeFileSync(strings, sx);
  }
}
// Health Connect radi od Androida 8 (API 26), pa je to i najniža podržana verzija.
const varsFile = path.join(__dirname, "..", "android", "variables.gradle");
if (fs.existsSync(varsFile)) {
  let vg = fs.readFileSync(varsFile, "utf8");
  vg = vg.replace(/minSdkVersion\s*=\s*\d+/, "minSdkVersion = 26");
  fs.writeFileSync(varsFile, vg);
}
if (!xml.includes("requestLegacyExternalStorage")) xml = xml.replace("<application", '<application android:requestLegacyExternalStorage="true"');
fs.writeFileSync(file, xml);

// Firebase (Google prijava + Firestore): google-services.json u android/app i Google dodatak u variables.gradle.
require("./android-firebase.js");

// R8 (smanjivanje i maskiranje koda) za release verziju.
require("./android-r8.js");

// Widgeti na početnom ekranu (posle R8, da se njihova pravila dodaju na kraj).
require("./android-widget.js");
console.log("AdMob APPLICATION_ID:", id.startsWith("ca-app-pub-3940256099942544") ? "probni (Google test)" : "pravi");
