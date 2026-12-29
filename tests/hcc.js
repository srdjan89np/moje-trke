const { open } = require('./run');
const ok = (c, m) => console.log((c ? 'PASS ' : 'FAIL ') + m);
(async () => { process.env.NOW = '2026-12-27T20:00:00';
 for (const [nm, extra] of [['data', { hc: [[2, 8.4], [5, 12, 'HIKING', 5000], [9, 6.1, 'WALKING', 3600]] }], ['err', { hc: [[1, 5]], hcErr: true }], ['empty', { hc: [[40, 5]] }]]) {
  const { browser, page, errs } = await open({ lang: 'sr', vp: { width: 412, height: 1400 }, dpr: 2, ls: { 'trke-hc-1': JSON.stringify({ on: true, auto: true }), 'trke-novo-6': '1' }, ...extra });
  await page.waitForTimeout(600); await page.click('[data-testid=tab-profile]'); await page.waitForTimeout(500);
  await page.click('[data-testid=hc-check-go]'); await page.waitForTimeout(600);
  const t = await page.evaluate(() => document.querySelector('.hc-chk-r').innerText.replace(/\n/g, ' | '));
  ok(nm === 'data' ? /30 dana: 3/.test(t) && /Planinarenje/.test(t) : nm === 'err' ? /Greška/.test(t) && /nije data/.test(t) : /nijednu/.test(t), nm + ': ' + t);
  if (nm === 'data') { const z = await page.$('[data-testid=hc-zone]'); await z.screenshot({ path: '/tmp/mt-hc-provera.png' }); }
  ok(!errs.length, 'no errors ' + errs); await browser.close(); } })();
