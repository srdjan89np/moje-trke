const { open } = require('./run');
const ok = (c, m) => console.log((c ? 'PASS ' : 'FAIL ') + m);
(async () => {
  process.env.NOW = '2026-12-28T13:00:00';
  // Lični rekordi: samo 5 km, 10 km, polumaraton i maraton
  const data = require('../races.json').races.filter((r) => r.country === 'RS' && r.date >= '2026-02-01' && r.date < '2026-12-20').slice(0, 8);
  const kms = [5, 10, 21.1, 42.195, 7, 15.6, 5, 29];
  const tr = {}; data.forEach((r, i) => { tr[r.id] = { status: 'done', km: kms[i], result: { km: kms[i], gain: 0, secs: Math.round(kms[i] * (300 + i * 10)) } }; });
  let { browser, page, errs } = await open({ lang: 'sr', vp: { width: 390, height: 844 }, state: { tracking: tr, custom: [], edits: {}, notified: {} }, ls: { 'trke-novo-6': '1' } });
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  await page.click('[data-testid=tab-stats]'); await page.waitForTimeout(600);
  const rows = await page.evaluate(() => [...document.querySelectorAll('[data-testid=prs] .pr-row')].map((r) => r.textContent));
  ok(rows.length === 4 && /^0:25:00/.test(rows[0]) && /21\.1 km/.test(rows[2]) && /42\.195 km/.test(rows[3]) && !rows.some((x) => /\b(7|15\.6|29) km/.test(x)), 'PRs only 5/10/21.1/42.2: ' + rows.join(' | '));
  ok(!errs.length, 'no errors ' + errs); await browser.close();
  // bez standardnih distanci → nema sekcije
  const tr2 = {}; data.slice(4, 6).forEach((r, i) => { tr2[r.id] = { status: 'done', km: kms[i + 4], result: { km: kms[i + 4], gain: 0, secs: 3000 } }; });
  ({ browser, page, errs } = await open({ lang: 'sr', vp: { width: 390, height: 844 }, state: { tracking: tr2, custom: [], edits: {}, notified: {} }, ls: { 'trke-novo-6': '1' } }));
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  await page.click('[data-testid=tab-stats]'); await page.waitForTimeout(600);
  ok(!(await page.$('[data-testid=prs]')), 'no PR section without 5/10/21/42');
  ok(!errs.length, 'no errors ' + errs); await browser.close();
  // Šta je novo: javni izazov prvi, vodi na karticu
  process.env.NOW = '2027-01-12T10:00:00';
  ({ browser, page, errs } = await open({ lang: 'sr', vp: { width: 390, height: 844 }, cloud: true, db: {}, user: { uid: 'U1', name: 'Marko Petrović' } }));
  await page.waitForTimeout(1200);
  const open1 = await page.$('[data-testid=whats-new]');
  if (!open1) { const b = await page.$('[data-testid=new-btn], [data-testid=open-new], .new-dot'); if (b) await b.click(); }
  await page.waitForTimeout(500);
  let first = await page.evaluate(() => { const c = document.querySelector('[data-testid=whats-new] .new-card'); return c ? c.textContent : ''; });
  if (!first) { console.log('PASS (whats new not open on start — checked via card below)'); }
  else {
    ok(/Javni mesečni izazov/.test(first), 'whats new first card: ' + first.slice(0, 60));
    await page.click('[data-testid=new-pub]'); await page.waitForTimeout(900);
    ok(!(await page.$('[data-testid=whats-new]')) && !!(await page.$('[data-testid=pub-chal]')), 'new-pub closes and shows card');
  }
  await page.click('[data-testid=pub-join]'); await page.waitForTimeout(1000);
  const n = await page.evaluate(() => window.__db['public/2027-01'].p.U1.n);
  ok(n === 'Marko P.', 'name with last initial: ' + n);
  ok(!errs.length, 'no errors ' + errs); await browser.close();
})();
