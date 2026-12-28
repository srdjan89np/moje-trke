const { open } = require('./run');
const fs = require('fs');
const ok = (c, m) => console.log((c ? 'PASS ' : 'FAIL ') + m);
(async () => {
  const db = { 'challenges/K7P3QX': { v: 1, kind: 'km', start: '2026-12-01', end: '2026-12-31', race: '', raceName: '', owner: 'U1', members: ['U1', 'F1', 'F2', 'F3', 'F4'], created: 1, p: { U1: { n: 'Srđan', km: 142.6 }, F1: { n: 'Jovan', km: 128.3 }, F2: { n: 'Ana Marković', km: 97.1 }, F3: { n: 'Nikola', km: 80.4 }, F4: { n: 'Mila', km: 54 } } },
    'challenges/RACE01': { v: 1, kind: 'race', start: '2026-12-01', end: '2027-04-18', race: 'beogradski-maraton-2027', raceName: 'Beogradski maraton', owner: 'U1', members: ['U1', 'F1'], created: 1, p: { U1: { n: 'Srđan' }, F1: { n: 'Jovan' } } } };
  let { browser, page, errs } = await open({ cloud: true, db, user: { uid: 'U1', displayName: 'Srđan' }, ls: { 'trke-izazovi': JSON.stringify(['K7P3QX', 'RACE01']) } });
  await page.waitForTimeout(800);
  await page.click('[data-testid=tab-profile]'); await page.waitForTimeout(300);
  await page.click('[data-testid=prof-sub-ach]'); await page.waitForTimeout(800);
  if (await page.$('[data-testid=chal-ended-btn]')) { await page.click('[data-testid=chal-ended-btn]'); await page.waitForTimeout(300); }
  const n = await page.locator('[data-testid=chal-share]').count(); ok(n === 2, 'share buttons ' + n);
  await page.locator('[data-testid=chal-share]').first().click(); await page.waitForTimeout(1500);
  ok(await page.isVisible('[data-testid=share-img]'), 'share image made');
  const src = await page.getAttribute('[data-testid=share-img]', 'src'); fs.writeFileSync('/tmp/mt-chal1.png', Buffer.from(src.split(',')[1], 'base64'));
  await page.click('[data-testid=share-close]'); await page.waitForTimeout(300);
  await page.locator('[data-testid=chal-share]').nth(1).click(); await page.waitForTimeout(1500);
  const src2 = await page.getAttribute('[data-testid=share-img]', 'src'); fs.writeFileSync('/tmp/mt-chal2.png', Buffer.from(src2.split(',')[1], 'base64'));
  ok(errs.length === 0, 'no errors ' + errs.join(';'));
  await browser.close();
})();
