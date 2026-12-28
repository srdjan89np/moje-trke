const { open } = require('./run');
const ok = (c, m) => console.log((c ? 'PASS ' : 'FAIL ') + m);
(async () => {
  let { browser, page, errs } = await open({ vp: { width: 390, height: 844 }, dpr: 2 });
  await page.click('[data-testid=tab-races]'); await page.waitForTimeout(400);
  await page.click('[data-testid=view-map]'); await page.waitForTimeout(800);
  ok(await page.isVisible('[data-testid=race-map]'), 'map visible');
  const pins = await page.$$eval('[data-testid=map-pin]', (a) => a.map((e) => e.textContent));
  console.log('pins', pins.length, pins.slice(0, 12).join(','));
  ok(pins.length > 3, 'clusters shown');
  await page.screenshot({ path: '/tmp/mt-map1.png' });
  // tap biggest cluster
  const big = await page.$$eval('[data-testid=map-pin]', (a) => { let b = 0, bi = 0; const W = document.querySelector('.map-box').getBoundingClientRect(); a.forEach((e, i) => { const r = e.getBoundingClientRect(); const cx = r.x + r.width / 2, cy = r.y + r.height / 2; if (cx < W.x + 30 || cx > W.right - 70 || cy < W.y + 20 || cy > W.bottom - 20) return; const n = +e.textContent || 1; if (n > b) { b = n; bi = i; } }); return bi; });
  { const bb = await page.locator('[data-testid=map-pin]').nth(big).boundingBox(); await page.mouse.click(bb.x + bb.width / 2, bb.y + bb.height / 2); } await page.waitForTimeout(500);
  await page.screenshot({ path: '/tmp/mt-map2.png' });
  // keep clicking until list appears
  for (let k = 0; k < 10 && !(await page.isVisible('[data-testid=map-list]')); k++) { const b2 = await page.$$eval('[data-testid=map-pin]', (a) => { let b = 0, bi = 0; const W = document.querySelector('.map-box').getBoundingClientRect(); a.forEach((e, i) => { const r = e.getBoundingClientRect(); const cx = r.x + r.width / 2, cy = r.y + r.height / 2; if (cx < W.x + 30 || cx > W.right - 70 || cy < W.y + 20 || cy > W.bottom - 20) return; const n = +e.textContent || 1; if (n > b) { b = n; bi = i; } }); return bi; }); const bb = await page.locator('[data-testid=map-pin]').nth(b2).boundingBox(); await page.mouse.click(bb.x + bb.width / 2, bb.y + bb.height / 2); await page.waitForTimeout(400); }
  ok(await page.isVisible('[data-testid=map-list]'), 'list after zooming');
  await page.screenshot({ path: '/tmp/mt-map3.png' });
  const row = page.locator('[data-testid^=map-row-]').first(); await row.click(); await page.waitForTimeout(500);
  ok(await page.isVisible('[data-testid=race-detail]'), 'open detail from map');
  await page.click('[data-testid=detail-back]'); await page.waitForTimeout(300);
  // drag + zoom buttons
  const b = await page.locator('.map-box').boundingBox();
  const vb0 = await page.$eval('.map-svg', (e) => e.getAttribute('viewBox'));
  await page.mouse.move(b.x + 150, b.y + 200); await page.mouse.down(); await page.mouse.move(b.x + 250, b.y + 260, { steps: 6 });
  const midT = await page.$eval('.map-layer', (e) => e.style.transform); await page.mouse.up(); await page.waitForTimeout(300);
  const vb1 = await page.$eval('.map-svg', (e) => e.getAttribute('viewBox')); const endT = await page.$eval('.map-layer', (e) => e.style.transform);
  ok(/translate/.test(midT) && vb0 !== vb1 && !endT, 'drag uses transform then commits: ' + midT);
  await page.mouse.move(b.x + 120, b.y + 120); for (let i = 0; i < 3; i++) await page.mouse.wheel(0, 120); await page.waitForTimeout(400);
  const vb2 = await page.$eval('.map-svg', (e) => e.getAttribute('viewBox')); console.log('vb', vb1, '|', vb2, await page.evaluate(() => [scrollY, document.elementFromPoint(150, 300)?.className]));
  ok(vb2 !== vb1, 'wheel zoom commits');
  await page.click('[data-testid=map-out]'); await page.click('[data-testid=map-out]'); await page.click('[data-testid=map-home]'); await page.waitForTimeout(300);
  await page.click('[data-testid=f-toggle]'); await page.waitForTimeout(250); await page.click('[data-testid=dist-42]'); await page.click('[data-testid=f-apply]').catch(() => page.click('[data-testid=filter-close]')); await page.waitForTimeout(400);
  const pins2 = await page.$$eval('[data-testid=map-pin]', (a) => a.map((e) => +e.textContent || 1).reduce((x, y) => x + y, 0));
  console.log('marathon pins total', pins2);
  await page.screenshot({ path: '/tmp/mt-map4.png' });
  ok(await page.evaluate(() => localStorage.getItem('trke-prikaz-1')) === 'map', 'map view saved');
  await page.click('[data-testid=view-list]'); await page.waitForTimeout(300);
  ok(await page.$$eval('[data-testid^=race-]:not([data-testid=race-detail]):not([data-testid=race-map])', (a) => a.length) > 0, 'back to list');
  ok(errs.length === 0, 'no errors ' + errs.join(' ; '));
  await browser.close();
})();
