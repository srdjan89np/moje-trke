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
};
