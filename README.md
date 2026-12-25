# Moje trke

Lični trkački kalendar za Srbiju i region. Prati šta te zanima, na šta si prijavljen i šta si istrčao — bez naloga, bez servera, bez praćenja korisnika.

Jedna React komponenta koja radi kao web stranica, PWA i Android aplikacija.

---

## Kalendar

1704 trke iz 71 zemlje: region, susedne zemlje, veliki evropski maratoni, polumaratoni i trail trke i najveće svetske trke (Majors, UTMB World Series, IRONMAN), sezona 2026. i 2027. (poslednje ažuriranje 25.12.2026; „Predstojećih” = od tog datuma)

| Zemlja | Ukupno | Predstojećih |
|---|---|---|
| Hrvatska | 260 | 127 |
| Srbija | 212 | 75 |
| Slovenija | 159 | 101 |
| Bosna i Hercegovina | 135 | 57 |
| Velika Britanija | 85 | 79 |
| Italija | 75 | 57 |
| Nemačka | 74 | 61 |
| Španija | 70 | 56 |
| Francuska | 63 | 49 |
| Austrija | 37 | 32 |
| Crna Gora | 35 | 14 |
| Poljska | 31 | 22 |
| Švajcarska | 30 | 28 |
| Portugal | 28 | 16 |
| Češka | 26 | 17 |
| Holandija | 25 | 22 |
| Severna Makedonija | 24 | 10 |
| SAD | 21 | 21 |
| Belgija | 19 | 16 |
| Grčka | 19 | 13 |
| Rusija | 16 | 15 |
| Mađarska | 16 | 14 |
| Danska | 16 | 12 |
| Irska | 15 | 13 |
| Slovačka | 15 | 12 |
| Norveška | 14 | 10 |
| Švedska | 13 | 10 |
| Turska | 13 | 4 |
| Finska | 11 | 9 |
| Rumunija | 11 | 9 |
| Luksemburg | 10 | 9 |
| Estonija | 10 | 8 |
| Malta | 9 | 5 |
| Litvanija | 8 | 6 |
| Kipar | 7 | 6 |
| Japan | 6 | 6 |
| Island | 6 | 5 |
| Bugarska | 6 | 3 |
| Australija | 5 | 5 |
| Kanada | 5 | 5 |
| Letonija | 5 | 5 |
| Lihtenštajn | 5 | 4 |
| Andora | 5 | 2 |
| Južna Afrika | 4 | 4 |
| Belorusija | 4 | 3 |
| Argentina | 3 | 3 |
| Brazil | 3 | 3 |
| Indija | 3 | 3 |
| Moldavija | 3 | 2 |
| Izrael | 2 | 2 |
| Maroko | 2 | 2 |
| Monako | 2 | 2 |
| Novi Zeland | 2 | 2 |
| Oman | 2 | 2 |
| UAE | 2 | 2 |
| Albanija | 2 | 1 |
| Čile | 1 | 1 |
| Egipat | 1 | 1 |
| Hongkong | 1 | 1 |
| Jordan | 1 | 1 |
| Južna Koreja | 1 | 1 |
| Katar | 1 | 1 |
| Kina | 1 | 1 |
| Kolumbija | 1 | 1 |
| Meksiko | 1 | 1 |
| Peru | 1 | 1 |
| Reinion | 1 | 1 |
| Tajvan | 1 | 1 |
| Tanzanija | 1 | 1 |
| Ukrajina | 1 | 1 |
| Gruzija | 1 | 0 |

846 trka ima link za prijavu (stanje 25.12.2026) — dugme se ne prikazuje kad trka prođe.

### Odakle podaci

Sve je prepisano sa objavljenih kalendara i sajtova organizatora. **Ništa nije procenjivano.**

| Izvor | Šta daje |
|---|---|
| [trci.rs](https://trci.rs/kalendar-trka/) | RS, BA, ME, HR, MK — datumi, dužine, usponi |
| [runners.hr](https://runners.hr/utrke/) | HR — predstojeće trke za 2026. i 2027, datumi i dužine |
| [trki.mk](https://trki.mk/mk) | MK — gradske trke sa potvrđenim datumom |
| [trk.ba](https://trk.ba/kalendar/) | BiH — trail kalendar; dužine i usponi sa stranica prijave |
| [ontime-timing.com](https://ontime-timing.com/) | BiH — gradske trke, 2026. i najave za 2027. |
| [spisaktrka.com](https://www.spisaktrka.com/trke) | gradske trke i polumaratoni u Srbiji, Sofijski maraton |
| [finishers.com](https://www.finishers.com/en/destinations) | veliki evropski maratoni i polumaratoni, BG/RO/HU/GR, provera regiona — samo potvrđeni datumi |
| [gb3timing.com](https://gb3timing.com/kalendar), [mostar.run](https://mostar.run/) | BiH — gradske trke i polumaratoni |
| [runczech.com](https://www.runczech.com/en/events) | Češka — Prag, Liberec |
| [turkeysforlife.com](https://www.turkeysforlife.com/running-events-marathons-races-ultras.html) | Turska — kalendar trka |
| [protime.si](https://protime.si/), [timingljubljana.si](https://www.timingljubljana.si/Koledar.aspx) | Slovenija — deonice |
| [AIMS](https://aims-worldrunning.org/directory.html) | maratoni i polumaratoni — SE, NO, GB, ES, IT, DE, FR, PT, DK, NL, BE |
| [mountain-race.rs](https://mountain-race.rs/kalendar-trka/) | sezona 2027, linkovi za prijavu, ispravke |
| [hac.si](https://hac.si/koledar-in-seznam-vseh-tekov-2026-v-sloveniji/) | Slovenija — datumi i mesta |
| ljubljanskimaraton.si, zagreb-marathon.com, skopskimaraton.com.mk, podgorica.run, bokamarathon.com, utrka.com | veliki maratoni, direktno sa izvora |

---

## Šta aplikacija radi

**Praćenje sezone** — svakoj trci daješ status `zanima me`, `prijavljen` ili `istrčano`. Za istrčane upisuješ vreme i biraš deonicu; aplikacija računa tempo po kilometru.

**Statistika** — broj istrčanih, broj prijava, ukupni kilometri i uspon. U zbir ulaze samo trke sa upisanim vremenom.

**Filteri** — pretraga po nazivu i mestu, zemlja, mesec, pa iza linka „Filteri": podloga, `Moja sezona`, `Zanima me`, `Prošle trke`. Link nosi brojač aktivnih filtera da se ne desi da gledaš filtriranu listu ne znajući zašto.

**Podsetnici** — zvonce prikazuje trke u narednih 7 dana sa statusom `zanima me` ili `prijavljen`, uz opciono sistemsko obaveštenje, jednom po trci.

**Tvoje izmene** — dodaj svoju trku sa proizvoljnim brojem deonica, ili ispravi datum, mesto, deonice i link za prijavu postojeće. Link nije obavezan i mora da počinje sa `http://` ili `https://`; prazno polje u ispravci uklanja dugme `Prijava`. Ispravke se čuvaju odvojeno od originala, pa se dugmetom `Vrati original` poništavaju.

**Dva jezika** — srpski i engleski, prekidač `EN` / `SR` u zaglavlju pored zvonceta. Prvo otvaranje bira jezik po pregledaču: srpski, hrvatski i bosanski dobijaju srpski, ostali engleski. Izbor se pamti pod posebnim ključem `trke-lang`, pa ga `Obriši sve` ne resetuje. Nazivi trka i mesta se ne prevode — to su vlastita imena.

**Greben na kartici** — generisan SVG čija strmina odgovara najtežoj deonici. Determinističan je, iz hasha ID-ja, pa je ista trka uvek isti oblik.

---

## Podaci korisnika

Sve lokalno, u jednom ključu `trke-srb:v2`:

```js
{
  tracking: {
    "vlasina": { status: "done", result: { secs: 15000, km: 35.4, gain: 1186 } }
  },
  custom:   [ /* tvoje trke, id oblika "mine-<timestamp>" */ ],
  edits:    { "rajac": { date, city, distances } },
  notified: { "povlen-trail": "2026-10-15" }
}
```

Nema sinhronizacije između uređaja. Brisanje podataka pregledača briše i sezonu.

**Rezervna kopija** — iznad dugmeta „Obriši moje podatke” su `Izvezi podatke` i `Uvezi podatke`. Izvoz pravi fajl `moje-trke-rezervna-kopija-GGGG-MM-DD.json` (`{ app: "moje-trke", version: 1, exported, data: { tracking, custom, edits, notified } }`); u pregledaču se preuzima, a na Androidu se otvara „Deli” (Drive, mejl, Viber…). Uvoz proverava fajl, pokaže koliko trka sadrži i nudi `Spoji` (podaci iz fajla se dodaju, isti ID pobeđuje fajl) ili `Zameni sve`. Pogrešan fajl se odbija porukom.

---

## Build

Kalendar živi u `data/` kao obične JS liste, odvojeno od koda. `scripts/build.js` ih validira, upisuje u `data/seed.js` (`SEED_RACES`, ugrađeni kalendar) i sklapa samostalan HTML u `dist/` — ispred koda iz `moje-trke.jsx` ubacuje `assets/banner.js` (slika zaglavlja) i `data/seed.js`. Nedeljna dopuna trka zato ne menja `moje-trke.jsx`. Nazivi zemalja su u `data/data-zemlje.js` (srpski i engleski) i idu u `races.json` (`countries`), pa i nova zemlja stiže bez nove verzije aplikacije; ako je nema ni tamo, aplikacija uzima naziv iz `Intl.DisplayNames`.

```bash
node scripts/build.js seed   # samo regeneriši kalendar
node scripts/build.js        # kalendar + HTML (traži npx tsc)
```

**Kalendar sa interneta.** `node scripts/build.js seed` pored `data/seed.js` upisuje i `races.json` u koren repozitorijuma. Aplikacija (web i APK) pri pokretanju povlači `https://raw.githubusercontent.com/srdjan89np/moje-trke/main/races.json` i koristi ga ako je noviji od ugrađenog kalendara; poslednji preuzeti čuva za rad bez mreže. Zato nove trke stižu bez nove instalacije — dovoljno je poslati `data/` i `races.json` na GitHub. Datum kalendara piše na dnu aplikacije.

Build puca na dupliranom ID-u, lošem datumu ili tipu, negativnoj dužini i linku koji pokazuje na trku koja ne postoji — bolje nego da greška tiho prođe u podatke.

**Dodavanje trke** u `data/<zemlja>.js`, format `[id, naziv, mesto, zemlja, tip, datum, [[km, uspon], ...]]`. Link za prijavu u `data/data-prijave.js`, po ID-u.

### Pokretanje

Komponenta se izvozi kao `export default function App()` i traži React 18. Očekuje globalni `window.storage` — asinhroni key-value sloj sa `get`, `set`, `delete`, `list`. U pregledaču je to omotač nad `localStorage`; `scripts/shell.html` ga već sadrži. Bez njega se aplikacija i dalje otvara, ali javlja da čuvanje ne radi.

Kao Android aplikacija: vidi [Android (APK)](#android-apk).

## Android (APK)

Capacitor omotač (`appId` `rs.mojetrke.app`). APK pravi GitHub Actions (`.github/workflows/android.yml`) — na računaru ne treba ništa da se instalira.

1. **Jednom:** u GitHub-u, `Settings → Secrets and variables → Actions`, upiši 4 tajna podatka za potpis: `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`. Ključ (`moje-trke.jks`) čuvaj van repozitorijuma — bez njega nova verzija ne može da se instalira preko stare. Bez tajnih podataka pravi se debug APK; on radi, ali za svaku novu verziju staru treba obrisati (gube se oznake i vremena).
2. **Svaki put:** pošalji izmene (push). Za trku, link ili kod, Actions sam pravi novi APK, ili ga pokreni ručno: `Actions → Android APK → Run workflow`.
3. **Na telefonu:** `Releases → Moje trke 1.0.N → moje-trke.apk`, preuzmi i instaliraj (prvi put Android traži dozvolu „Instaliraj nepoznate aplikacije”).

Šta je drugačije u APK-u:

- radi bez interneta: React i Capacitor su ugrađeni u stranicu (`node scripts/build.js android` → `www/index.html`), umesto da se vuku sa CDN-a;
- podsetnici su prava Android obaveštenja: u 9 ujutru, nedelju dana i dan pre trke označene sa „Zanima me” ili „Prijavljen”, i kad je aplikacija zatvorena;
- dugme Nazad zatvara otvoren prozor, pa vraća na vrh, pa izlazi;
- Google AdMob baner na dnu ekrana (samo u APK-u, web verzija je bez oglasa). Bez tajnih podataka `ADMOB_APP_ID` i `ADMOB_BANNER_ID` u GitHub Secrets prikazuje se Google-ov probni baner „Test Ad”; kad ih upišeš, idu pravi oglasi. Ako je potrebno (EU), Google pre prvog oglasa pita za saglasnost;
- linkovi za prijavu se otvaraju u pregledaču telefona;
- izvoz rezervne kopije koristi `@capacitor/filesystem` (fajl u kešu aplikacije) i `@capacitor/share` (Android „Deli”); uvoz bira fajl preko sistemskog izbora fajlova;
- korisnik iz EU u podnožju ima dugme „Podešavanja privatnosti za oglase” (AdMob UMP) da promeni saglasnost;
- ikonica i splash se prave iz `assets/` (`icon-only.png`, `icon-foreground.png`, `icon-background.png`, `splash.png`), ikonica obaveštenja je `assets/android/ic_stat_trke.png`.

Lokalno, sa Android Studiom (nije potrebno za Actions):

```bash
npm install
npm run build:android
npm run android:init      # jednom: pravi android/ i ikonice
npx cap sync android
npm run android:open      # otvara Android Studio → Build → Build APK
```

`www/` i `android/` se ne čuvaju u repozitorijumu, prave se pri svakom buildu.

---

## Testiranje

Logika filtriranja se testira izvlačenjem stvarnog koda iz `moje-trke.jsx` i puštanjem nad seed podacima, uz veštačke trke na granicama (juče, danas, sutra, pre 60 dana) — jer prave prošle trke padaju u tekući mesec i ne otkrivaju greške oko granice meseca.

Interaktivni elementi imaju `data-testid`:

| Grupa | Primer |
|---|---|
| Filteri | `f-toggle`, `f-all`, `f-trail`, `f-city`, `f-mine`, `f-interested`, `f-past`, `f-reset`, `f-country`, `f-month` |
| Status trke | `int-<id>`, `reg-<id>`, `done-<id>`, `save-<id>`, `clear-<id>`, `prijava-<id>` |
| Dodavanje | `add-name`, `add-date`, `add-country`, `add-km-0`, `add-gain-0`, `add-reg`, `add-add-row`, `add-submit` |
| Ispravka | `edit-date`, `edit-reg`, `edit-km-0`, `edit-add-row`, `edit-submit`, `edit-reset`, `del-race` |
| Greške | `err-name`, `err-date`, `err-dist`, `err-reg`, `edit-err` |
| Jezik | `lang-toggle` |
