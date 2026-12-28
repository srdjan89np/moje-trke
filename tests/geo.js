const { open } = require('./run');
const ok = (c, m) => console.log((c ? 'PASS ' : 'FAIL ') + m);
(async () => {
  for (const [mode, expect] of [['ok', /Trke do 50 km od tvoje lokacije/], ['off', /Uključi lokaciju/], ['denied', /Dozvoli aplikaciji pristup lokaciji/], ['fail', /Lokacija nije dostupna/]]) {
    const { browser, page, errs } = await open({ lang: 'sr', vp: { width: 390, height: 844 } });
    await page.addInitScript((m) => { window.__geo = () => new Promise((res, rej) => setTimeout(() => m === 'ok' ? res({ lat: 44.81, lon: 20.46 }) : rej(Object.assign(new Error(m), { kind: m })), 200)); }, mode);
    await page.reload(); await page.waitForTimeout(1200); await page.keyboard.press('Escape');
    await page.click('[data-testid=tab-races]'); await page.click('[data-testid=f-toggle]'); await page.click('[data-testid=near-50]'); await page.waitForTimeout(900);
    const hint = await page.textContent('[data-testid=near] .hint'); const toast = await page.textContent('[data-testid=toast]').catch(() => '');
    ok(expect.test(mode === 'ok' ? hint : toast), `${mode}: hint="${hint}" toast="${toast}"`); ok(!errs.length, 'no errors ' + errs); await browser.close();
  }
  // web fallback, no permission
  const { browser, page, errs } = await open({ lang: 'sr', vp: { width: 390, height: 844 } });
  await page.click('[data-testid=tab-races]'); await page.click('[data-testid=f-toggle]'); await page.click('[data-testid=near-50]'); await page.waitForTimeout(1500);
  console.log('web no-perm toast:', await page.textContent('[data-testid=toast]').catch(() => ''), errs); await browser.close();
})();
