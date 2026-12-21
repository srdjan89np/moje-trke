#!/usr/bin/env node
// Widgeti na početnom ekranu telefona (sledeća trka, odbrojavanje, godišnji cilj).
// Poziva ga scripts/admob-manifest.js (hook capacitor:copy:after), posle "npx cap add android":
// kopira Java klase i resurse iz scripts/android-widget/ u Android projekat i upisuje widgete u manifest.
const fs = require("fs");
const path = require("path");

const main = path.join(__dirname, "..", "android", "app", "src", "main");
const src = path.join(__dirname, "android-widget");
if (fs.existsSync(main)) {
  const copyDir = (from, to) => {
    fs.mkdirSync(to, { recursive: true });
    for (const e of fs.readdirSync(from, { withFileTypes: true })) {
      const a = path.join(from, e.name), b = path.join(to, e.name);
      if (e.isDirectory()) copyDir(a, b);
      else fs.copyFileSync(a, b);
    }
  };
  // Java: MainActivity (registruje dodatak TrkeWidget), dodatak i tri widgeta.
  copyDir(path.join(src, "java"), path.join(main, "java", "rs", "mojetrke", "app"));
  copyDir(path.join(src, "res"), path.join(main, "res"));

  const file = path.join(main, "AndroidManifest.xml");
  let xml = fs.readFileSync(file, "utf8");
  if (!xml.includes(".TrkeWidgetNext")) {
    const rec = (cls, n) => `        <receiver android:name=".${cls}" android:exported="false" android:label="@string/trke_widget_${n}_name">
            <intent-filter><action android:name="android.appwidget.action.APPWIDGET_UPDATE" /></intent-filter>
            <meta-data android:name="android.appwidget.provider" android:resource="@xml/trke_widget_${n}_info" />
        </receiver>`;
    xml = xml.replace("</application>", `${rec("TrkeWidgetNext", "next")}
${rec("TrkeWidgetCount", "count")}
${rec("TrkeWidgetGoal", "goal")}
    </application>`);
    fs.writeFileSync(file, xml);
  }

  // R8: naše klase ostaju (widgeti i dodatak se pozivaju po imenu).
  const rulesFile = path.join(main, "..", "..", "proguard-rules.pro");
  if (fs.existsSync(rulesFile)) {
    let rules = fs.readFileSync(rulesFile, "utf8");
    if (!rules.includes("rs.mojetrke.app.**")) fs.writeFileSync(rulesFile, rules + "\n# Moje trke: widgeti i dodatak TrkeWidget\n-keep class rs.mojetrke.app.** { *; }\n");
  }
  console.log("Widgeti: dodati (sledeća trka, odbrojavanje, cilj)");
}
