const { open } = require('./run');
const ok = (c, m) => console.log((c ? 'PASS ' : 'FAIL ') + m);
(async () => {
  let { browser, page, errs } = await open({ onb: false, cloud: true });
  ok(await page.isVisible('[data-testid=onboarding]'), 'onboarding shows');
  for (let i = 0; i < 6 && await page.isVisible('[data-testid=onb-next]'); i++) { await page.click('[data-testid=onb-next]'); await page.waitForTimeout(250); }
  ok(!(await page.isVisible('[data-testid=onboarding]')), 'onboarding done');
  await page.click('[data-testid=goal-set]'); await page.waitForTimeout(300);
  await page.fill('[data-testid=goal-in]', '800'); await page.click('[data-testid=goal-save]'); await page.waitForTimeout(300);
  ok(/800/.test(await page.textContent('[data-testid=goal-card]')), 'goal card');
  await page.click('[data-testid=tab-races]'); await page.waitForTimeout(300);
  await page.click('[data-testid=f-toggle]'); await page.waitForTimeout(250); await page.click('[data-testid=dist-5]'); await page.waitForTimeout(300);
  ok(await page.isVisible('[data-testid=filter-sheet]'), 'filter sheet opens');
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  const first = page.locator('[data-testid^=open-]:not([data-testid=open-add]):not([data-testid=open-new])').first();
  await first.click(); await page.waitForTimeout(500);
  ok(await page.isVisible('[data-testid=race-detail]'), 'detail opens');
  ok(!(await page.isVisible('[data-testid=pack-list]')), 'no pack list when not registered');
  await page.click('[data-testid=detail-back]'); await page.waitForTimeout(300);
  await page.click('[data-testid=tab-stats]'); await page.waitForTimeout(300);
  await page.click('[data-testid=tab-profile]'); await page.waitForTimeout(300);
  await page.click('[data-testid=prof-sub-ach]'); await page.waitForTimeout(300);
  await page.locator('[data-testid=chal-zone]').screenshot({ path: '/tmp/mt-s6-zone.png' });
  ok(errs.length === 0, 'no errors ' + errs.join(' ; '));
  await browser.close();
})();
