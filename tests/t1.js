const { open } = require('./run');
const RID = 'trka-jezera-tikvara-2027';
const ok = (c, m) => console.log((c ? 'PASS ' : 'FAIL ') + m);
(async () => {
  // 1. signed out, cloud, native, registered race in 2 days
  let { browser, page, errs } = await open({ cloud: true, native: true, state: { tracking: { [RID]: { status: 'registered' } }, custom: [], edits: {}, notified: {} } });
  ok(await page.isVisible('[data-testid=pub-chal]') && /Prijavi se i uključi se/.test(await page.textContent('[data-testid=pub-join]')), 'home public challenge with sign-in visible signed-out');
  await page.screenshot({ path: '/tmp/mt-s1-home.png', fullPage: true });
  // packing list in detail
  await page.click('[data-testid=tab-races]');
  await page.waitForTimeout(400);
  ok(!(await page.isVisible('[data-testid=dist-chips]')), 'dist chips not in toolbar');
  const cnt = async () => page.$$eval('[data-testid^=race-]:not([data-testid=race-detail])', (a) => a.length);
  await page.fill('[data-testid=search]', 'Beograd'); await page.waitForTimeout(300);
  const all = await cnt();
  await page.click('[data-testid=f-toggle]'); await page.waitForTimeout(250); await page.click('[data-testid=dist-10]'); await page.click('[data-testid=f-apply]').catch(() => page.click('[data-testid=filter-close]')); await page.waitForTimeout(300);
  const ten = await cnt();
  await page.click('[data-testid=f-toggle]'); await page.waitForTimeout(250); await page.click('[data-testid=dist-ultra]'); await page.click('[data-testid=f-apply]').catch(() => page.click('[data-testid=filter-close]')); await page.waitForTimeout(300);
  const ul = await cnt();
  await page.click('[data-testid=f-toggle]'); await page.waitForTimeout(250); await page.click('[data-testid=dist-42]'); await page.click('[data-testid=f-apply]').catch(() => page.click('[data-testid=filter-close]')); await page.waitForTimeout(300);
  const mar = await cnt();
  console.log('rows all/10/ultra/mar', all, ten, ul, mar);
  ok(ten > 0 && ten < all && ul > 0 && mar > 0, 'distance filter narrows');
  ok(await page.isVisible('[data-testid=f-reset-inline]'), 'reset inline shown');
  await page.click('[data-testid=f-reset-inline]'); await page.waitForTimeout(300);
  await page.click('[data-testid=f-toggle]'); await page.waitForTimeout(250); ok(await page.getAttribute('[data-testid=dist-all]', 'aria-pressed') === 'true', 'reset clears dist'); await page.click('[data-testid=filter-close]'); await page.waitForTimeout(250);
  await page.screenshot({ path: '/tmp/mt-s2-races.png' });
  await page.fill('[data-testid=search]', 'Tikvara'); await page.waitForTimeout(300);
  await page.click(`[data-testid=open-${RID}]`).catch(async () => page.click(`[data-testid=row-${RID}]`));
  await page.waitForTimeout(800);
  ok(await page.isVisible('[data-testid=pack-list]'), 'pack list in detail');
  ok(await page.isVisible('[data-testid=wx-card]'), 'wx card in detail');
  const box = page.locator('[data-testid=pack-list] input[type=checkbox]');
  await box.nth(0).check(); await box.nth(2).check();
  await page.fill('[data-testid=pack-in]', 'Kapa'); await page.click('[data-testid=pack-add]');
  await page.waitForTimeout(200);
  const txt = await page.textContent('[data-testid=pack-list]');
  ok(/2 \/ 8 spakovano/.test(txt) && /Kapa/.test(txt), 'pack add + count: ' + txt.match(/\d+ \/ \d+/));
  await page.screenshot({ path: '/tmp/mt-s3-detail.png', fullPage: true });
  // reminders scheduled
  const sched = await page.evaluate(() => window.__sched.map((n) => n.title + ' | ' + n.body));
  console.log(sched.filter((s) => /Tikvara|meri|nov/i.test(s)).join('\n'));
  ok(sched.some((s) => /Tikvara.*sutra.*14.*Proveri spisak/i.test(s)), 'day-before reminder has forecast + checklist');
  ok(errs.length === 0, 'no errors ' + errs.join(' ; '));
  await browser.close();
})();
