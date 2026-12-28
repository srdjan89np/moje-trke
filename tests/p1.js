const { open } = require('./run');
const fs = require('fs');
const ok = (c, m) => console.log((c ? 'PASS ' : 'FAIL ') + m);
const RID = 'beogradski-maraton-2027';
(async () => {
  let { browser, page, errs } = await open({ vp: { width: 390, height: 844 }, dpr: 2, hc: [[0, 8], [1, 5], [2, 12], [4, 6], [6, 10], [9, 8], [12, 15], [16, 7], [20, 9]], ls: { 'trke-hc-1': JSON.stringify({ on: true, auto: true }) }, state: { tracking: { [RID]: { status: 'registered', km: 42.195 } }, custom: [], edits: {}, notified: {} } });
  await page.click('[data-testid=tab-races]'); await page.waitForTimeout(400);
  await page.fill('[data-testid=search]', 'Beogradski maraton'); await page.waitForTimeout(400);
  await page.click(`[data-testid=open-${RID}]`); await page.waitForTimeout(1200);
  ok(await page.isVisible('[data-testid=train-plan]'), 'plan visible');
  const tx = await page.textContent('[data-testid=train-plan]'); console.log(tx.slice(0, 300));
  await page.locator('[data-testid=train-plan]').screenshot({ path: '/tmp/mt-plan1.png' });
  await page.click('[data-testid=plan-adv]'); await page.waitForTimeout(300);
  const tx2 = await page.textContent('[data-testid=train-plan]');
  ok(tx2 !== tx, 'level changes plan');
  ok(JSON.parse(await page.evaluate(() => localStorage.getItem('trke-plan-1')))[RID] === 'adv', 'level saved');
  ok(errs.length === 0, 'no errors ' + errs.join(';'));
  await browser.close();
  // no HC, EN
  ({ browser, page, errs } = await open({ lang: 'en', vp: { width: 390, height: 844 }, state: { tracking: { [RID]: { status: 'registered' } }, custom: [], edits: {}, notified: {} } }));
  await page.click('[data-testid=tab-races]'); await page.waitForTimeout(400);
  await page.fill('[data-testid=search]', 'Belgrade'); await page.waitForTimeout(400);
  await page.click(`[data-testid=open-${RID}]`).catch(async () => { await page.fill('[data-testid=search]', 'Beogradski'); await page.click(`[data-testid=open-${RID}]`); });
  await page.waitForTimeout(800);
  const t3 = await page.textContent('[data-testid=train-plan]'); console.log(t3.slice(0, 260));
  ok(!/Connect Health Connect/.test(t3), 'EN no HC on device: no connect hint');
  ok(errs.length === 0, 'no errors ' + errs.join(';'));
  await browser.close();
  // interested race → no plan; race in 2 days registered → pack not plan
})();
