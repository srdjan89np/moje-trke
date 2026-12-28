const { open } = require('./run');
const ok = (c, m) => console.log((c ? 'PASS ' : 'FAIL ') + m);
(async () => {
  let { browser, page, errs } = await open({ lang: 'en', vp: { width: 390, height: 844 }, dpr: 2 });
  await page.click('[data-testid=open-new]').catch(() => {}); await page.waitForTimeout(500);
  ok(await page.isVisible('[data-testid=new-map]'), 'whats new has map');
  await page.click('[data-testid=new-map]'); await page.waitForTimeout(900);
  ok(await page.isVisible('[data-testid=race-map]'), 'whats new opens map');
  await page.screenshot({ path: '/tmp/mt-en-map.png' });
  ok(errs.length === 0, 'no errors ' + errs.join(';'));
  await browser.close();
})();
