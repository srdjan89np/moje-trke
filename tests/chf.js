const { open } = require('./run');
const fs = require('fs');
const ok = (c, m) => console.log((c ? 'PASS ' : 'FAIL ') + m);
(async () => {
  const db = { 'challenges/K7P3QX': { v: 1, kind: 'km', start: '2026-12-01', end: '2026-12-31', race: '', raceName: '', owner: 'U1', members: ['U1', 'F1', 'F2', 'F3', 'F4'], created: 1, p: { U1: { n: 'Srđan', km: 142.6 }, F1: { n: 'Jovan', km: 128.3 }, F2: { n: 'Ana Marković', km: 97.1 }, F3: { n: 'Nikola', km: 80.4 }, F4: { n: 'Mila', km: 54 } } },
    'challenges/RACE01': { v: 1, kind: 'race', start: '2026-12-01', end: '2027-04-18', race: 'beogradski-maraton-2027', raceName: 'Beogradski maraton', owner: 'U1', members: ['U1', 'F1'], created: 1, p: { U1: { n: 'Srđan' }, F1: { n: 'Jovan' } } } };
  for (const [w,h] of [[412,915],[360,740]]) {
  const { browser, page, errs } = await open({ vp:{width:w,height:h}, dpr:2, cloud: true, db, user: { uid: 'U1', displayName: 'Srđan' }, ls: { 'trke-izazovi': JSON.stringify(['K7P3QX', 'RACE01']) } });
  await page.waitForSelector('[data-testid=home-chal]', { timeout: 8000 });
  await page.click('[data-testid=home-chal] .sec-link, [data-testid=home-chal] button:has-text("Svi izazovi")');
  await page.waitForTimeout(500);
  const r = await page.evaluate(() => { const z = document.querySelector('[data-testid=chal-zone]'); const atEnd = Math.ceil(window.scrollY + innerHeight) >= document.documentElement.scrollHeight - 2; return z ? (atEnd && z.getBoundingClientRect().top > 0 ? 0 : Math.round(z.getBoundingClientRect().top)) : null; });
  ok(r !== null && r >= 0 && r < 40, `chal-zone at top (${w}): ${r}`); ok(!errs.length, 'no errors ' + errs);
  await page.screenshot({ path: `/tmp/chf-${w}.png` }); await browser.close(); }
})();
