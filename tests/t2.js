const { open } = require('./run');
const ok = (c, m) => console.log((c ? 'PASS ' : 'FAIL ') + m);
(async () => {
  const db = { 'challenges/K7P3QX': { v: 1, kind: 'km', start: '2027-03-01', end: '2027-03-31', race: '', raceName: '', owner: 'F1', members: ['F1'], created: 1, p: { F1: { n: 'Jovan', km: 12 } } } };
  let { browser, page, errs } = await open({ cloud: true, native: true, db, ls: { 'trke-nove-u-zemlji': JSON.stringify({ cc: 'RS', sig: 'RS|trail|all', known: ['x'], pending: null }), 'trke-nove-po-meri-1': JSON.stringify({ type: 'trail', dist: 'all' }) } });
  // tailored new-race notification
  await page.waitForTimeout(500);
  const nr = await page.evaluate(() => window.__sched.filter((n) => n.id === 2000000001).map((n) => n.title + ' | ' + n.body));
  console.log(nr); ok(nr.some((x) => /po tvojoj meri/.test(x)), 'tailored new-races notification');
  // bell nf box
  await page.click('[data-testid=bell]'); await page.waitForTimeout(300);
  ok(await page.isVisible('[data-testid=nf-box]'), 'nf box in bell');
  ok(await page.inputValue('[data-testid=nf-type]') === 'trail', 'nf type loaded');
  await page.selectOption('[data-testid=nf-dist]', '21');
  ok(JSON.parse(await page.evaluate(() => localStorage.getItem('trke-nove-po-meri-1'))).dist === '21', 'nf dist saved');
  await page.screenshot({ path: '/tmp/mt-s4-bell.png' });
  await page.keyboard.press('Escape'); await page.mouse.click(200, 600); await page.waitForTimeout(300);
  // signed-out challenge zone
  await page.click('[data-testid=tab-profile]'); await page.waitForTimeout(300);
  await page.click('[data-testid=prof-sub-ach]'); await page.waitForTimeout(400);
  const z = await page.textContent('[data-testid=chal-zone]');
  ok(/do 10 prijatelja/.test(z) && /Primer izazova/.test(z) && /Health Connect/.test(z), 'zone has perks+sample');
  await page.locator('[data-testid=chal-zone]').screenshot({ path: '/tmp/mt-s5-zone.png' });
  await page.click('[data-testid=chal-pend]'); await page.waitForTimeout(300);
  await page.fill('[data-testid=chal-pend-in]', '12'); await page.click('[data-testid=chal-pend-go]'); await page.waitForTimeout(200);
  ok(await page.isVisible('text=Kod ima 6 znakova'), 'bad code error');
  await page.fill('[data-testid=chal-pend-in]', 'k7p-3qx'); await page.click('[data-testid=chal-pend-go]');
  await page.waitForTimeout(2500);
  const mem = await page.evaluate(() => window.__db['challenges/K7P3QX'].members);
  ok(mem.includes('U1'), 'joined after sign-in: ' + mem);
  ok(await page.evaluate(() => localStorage.getItem('trke-izazov-kod')) === null, 'pending cleared');
  ok(await page.isVisible('[data-testid=chal-card]'), 'challenge card shown');
  await page.click('[data-testid=tab-home]'); await page.waitForTimeout(300);
  ok(!(await page.isVisible('[data-testid=chal-tease]')), 'teaser hidden when signed in');
  ok(errs.length === 0, 'no errors ' + errs.join(' ; '));
  await browser.close();
  // EN + bad pending code + no cloud
  ({ browser, page, errs } = await open({ lang: 'en', cloud: true, ls: { 'trke-izazov-kod': 'ZZZZZZ' } }));
  const t = await page.textContent('[data-testid=pub-chal]'); ok(/Public challenge/.test(t) && /Sign in and join/.test(t), 'EN public challenge card');
  await page.click('[data-testid=pub-join]'); await page.waitForTimeout(1500);
  const toast = await page.textContent('[data-testid=toast]').catch(() => '');
  ok(/not found|Signed in/i.test(toast), 'toast: ' + toast);
  await page.click('[data-testid=tab-races]'); await page.waitForTimeout(300);
  await page.click('[data-testid=f-toggle]'); await page.waitForTimeout(250); ok(await page.textContent('[data-testid=dist-21]') === 'Half', 'EN chip label');
  ok(errs.length === 0, 'no errors ' + errs.join(' ; '));
  await browser.close();
  ({ browser, page, errs } = await open({}));
  ok(!(await page.isVisible('[data-testid=pub-chal]')), 'no public card without cloud');
  ok(errs.length === 0, 'no errors ' + errs.join(' ; '));
  await browser.close();
})();
