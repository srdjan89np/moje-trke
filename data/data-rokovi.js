// Rok za prijavu i poskupljenje kotizacije, po id-u trke.
// do  = poslednji dan prijave (YYYY-MM-DD), kot = dan kada kotizacija raste (YYYY-MM-DD).
// Upisuju se samo podaci potvrđeni na sajtu organizatora — ne nagađati.
// Aplikacija prikazuje rok u detaljima trke, karticu na Početnoj (7 dana pre) i podsetnik
// za trke označene sa „Zanima me".

module.exports = {
  // Beogradski maraton: poslednji period prijave 1.3.–7.4.2027 (europeanrunningchampionships.com)
  "beogradski-maraton-2027": { do: "2027-04-07", kot: "2027-03-01" },
  "beogradski-polumaraton-10k-2027": { do: "2027-04-07", kot: "2027-03-01" },
  // NLB Ljubljanski maraton: online prijava do 15.9.2027 (ljubljanskimaraton.si)
  "ljubljanski-maraton-2027": { do: "2027-09-15" },
  // Kärnten läuft: online prijava do 18.8.2027 (kaerntenlaeuft.at)
  "kaernten-laeuft-2027": { do: "2027-08-18" },
  // Zimski noćni polumaraton: rana prijava do 31.12.2026, kasna do 25.1.2027 (zimskinocni.net)
  "zimski-nocni-polumaraton-2027": { do: "2027-01-25", kot: "2027-01-01" },
  // Kruševački polumaraton: 1.1. i 1.2.2027 nova cena, prijave do 9.3.2027 (krusevackipolumaraton.rs)
  "krusevacki-polumaraton-2027": { do: "2027-03-09", kot: "2027-01-01" },
  // Novosadski polumaraton: cene rastu 1.1, 20.1, 11.2, 1.3.2027; prijave do 6.3.2027 (marathon.org.rs/polumaraton)
  "novosadski-polumaraton-2027": { do: "2027-03-06", kot: "2027-01-01" },
  // ZAGREB21: redovna cena do 28.2, kasna 1.–12.3.2027, prijave do 12.3.2027 (utrka.com, službena prijava)
  "zagreb21-2027": { do: "2027-03-12", kot: "2027-03-01" },
  // Sarajevo Marathon: prijave do 14.4.2027 ili do popune (ontime-timing.com, službena prijava 42k)
  "sarajevo-marathon-2027": { do: "2027-04-14" },
};
