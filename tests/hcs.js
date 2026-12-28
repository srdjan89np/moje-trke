const { open } = require('./run');
const ok = (c, m) => console.log((c ? 'PASS ' : 'FAIL ') + m);
// trka Trka Jezera Tikvara 2027-03-07 (10/5 km); NOW posle trke
const RID = 'trka-jezera-tikvara-2027';
const base = (extra) => ({ lang: 'sr', vp: { width: 412, height: 915 }, state: { tracking: { [RID]: { status: 'registered', km: 10 } }, custom: [], edits: {}, notified: {} }, ls: { 'trke-hc-1': JSON.stringify({ on: true, auto: true }), 'trke-novo-5': '1' }, ...extra });
(async () => {
  const cases = [
    ['km na dan trke', '2027-03-08T12:00:00', [[1, 10.2]], '10,2', true],
    ['bez razdaljine', '2027-03-08T12:00:00', [[1, 0, 'RUNNING', 3000]], '10', true],
    ['planinarenje se ne racuna', '2027-03-08T12:00:00', [[1, 9.8, 'HIKING', 4000]], null, false],
    ['10 dana kasnije', '2027-03-17T12:00:00', [[10, 10.1]], '10,1', true],
    ['kratka setnja nije', '2027-03-08T12:00:00', [[1, 0.5, 'WALKING', 300]], null, false],
  ];
  for (const [nm, now, hc, kmTxt, expect] of cases) {
    process.env.NOW = now;
    const { browser, page, errs } = await open(base({ hc }));
    await page.waitForTimeout(1500);
    const pop = await page.$('[data-testid=hc-log]');
    const txt = pop ? await page.evaluate(() => document.querySelector('.hc-stats').innerText.replace(/\n/g, ' ')) : '';
    ok(!!pop === expect && (!kmTxt || txt.includes(kmTxt)), `${nm}: popup=${!!pop} ${txt}`);
    if (pop && nm === 'planinarenje') await page.screenshot({ path: '/tmp/hcpop.png' });
    ok(!errs.length, 'no errors ' + errs); await browser.close();
  }
  // greska u citanju u formi rezultata
  process.env.NOW = '2027-03-08T12:00:00';
  const { browser, page, errs } = await open(base({ hc: [[1, 10]], hcErr: true }));
  await page.waitForTimeout(800);
  await page.click('[data-testid=tab-races]'); await page.fill('[data-testid=search]', 'Tikvara'); await page.waitForTimeout(300);
  await page.evaluate(() => { const c = document.querySelector('[data-testid=f-toggle]'); });
  const op = await page.$(`[data-testid=open-${RID}]`);
  if (!op) { await page.click('[data-testid=f-toggle]'); await page.click('[data-testid=f-apply]').catch(()=>{}); }
  const html = await page.evaluate(() => document.body.innerText.slice(0, 200));
  await browser.close();
  console.log('done');
})();
