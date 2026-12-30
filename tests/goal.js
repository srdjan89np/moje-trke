const { open } = require('./run');
const ok = (c, m) => console.log((c ? 'PASS ' : 'FAIL ') + m);
// Ciljno vreme: predlog iz ličnih rekorda (Riegel) i Health Connect-a, tempo, međuvremena, poređenje posle trke.
(async () => {
  process.env.NOW = '2027-03-20T10:00:00';
  const BG = 'beogradski-polumaraton-10k-2027', NIS = 'niski-polumaraton-2026';
  const tr = { [BG]: { status: 'registered', km: 21.097 }, [NIS]: { status: 'done', km: 10, result: { km: 10, gain: 0, secs: 3000 } } };
  let { browser, page, errs } = await open({ lang: 'sr', vp: { width: 390, height: 844 }, dpr: 2, state: { tracking: tr, custom: [], edits: {}, notified: {} }, ls: { 'trke-novo-6': '1' } });
  await page.keyboard.press('Escape');
  await page.click('[data-testid=tab-races]'); await page.fill('[data-testid=search]', 'Beogradski maraton polumaraton'); await page.waitForTimeout(400);
  await page.click(`[data-testid=open-${BG}]`); await page.waitForTimeout(800);
  let tx = await page.textContent('[data-testid=tgt]');
  // 50:00 za 10 km → 3000·(21.097/10)^1.06 = 6621 s → zaokruženo na 15 s = 1:50:15
  ok(/Ciljno vreme/.test(tx) && /Predlog: 1:50:15/.test(tx) && /Iz tvoje trke Niški polumaraton \(10 km za 0:50:00\)/.test(tx), 'suggestion from PR: ' + tx.replace(/\s+/g, ' ').slice(0, 160));
  await page.click('[data-testid=tgt-take]'); await page.waitForTimeout(300);
  tx = await page.textContent('[data-testid=tgt-pace]'); ok(/5:14/.test(tx), 'pace for 1:50:15 / 21.097 km: ' + tx);
  const sp = await page.evaluate(() => [...document.querySelectorAll('[data-testid=tgt-splits] li')].map((l) => l.textContent));
  ok(sp.length === 5 && /^5 km0:26:08/.test(sp[0]) && /^Cilj1:50:15/.test(sp[4]), 'splits every 5 km: ' + sp.join(' | '));
  await page.fill('[data-testid=tgt-in]', '14500'); await page.waitForTimeout(300);
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('trke-ciljvreme-1')));
  ok(saved[BG] && saved[BG].s === 6300 && saved[BG].km === 21.097, 'own target saved 1:45:00: ' + JSON.stringify(saved));
  await page.evaluate(() => { const e = document.querySelector('[data-testid=tgt]'); const b = e.closest('.det-body'); b.scrollTop += e.getBoundingClientRect().top - 120; });
  await page.waitForTimeout(300); await page.screenshot({ path: '/tmp/goal-sr.png' });
  ok(!errs.length, 'no errors ' + errs); await browser.close();

  // Health Connect brže trčanje daje bolji predlog
  ({ browser, page, errs } = await open({ lang: 'sr', vp: { width: 390, height: 844 }, native: true, hc: [[3, 10, 'RUNNING', 2880], [9, 15, 'RUNNING', 5100]], state: { tracking: tr, custom: [], edits: {}, notified: {} }, ls: { 'trke-novo-6': '1', 'trke-hc-1': JSON.stringify({ on: true, auto: true }) } }));
  await page.keyboard.press('Escape');
  await page.click('[data-testid=tab-races]'); await page.fill('[data-testid=search]', 'Beogradski maraton polumaraton'); await page.waitForTimeout(400);
  await page.click(`[data-testid=open-${BG}]`); await page.waitForTimeout(1200);
  tx = await page.textContent('[data-testid=tgt-sug]');
  ok(/Predlog: 1:46:00/.test(tx) && /Health Connect/.test(tx), 'suggestion from HC run 10 km 48:00: ' + tx.replace(/\s+/g, ' '));
  ok(!errs.length, 'no errors ' + errs); await browser.close();

  // više deonica bez izbora → poruka da izabere deonicu
  ({ browser, page, errs } = await open({ lang: 'sr', vp: { width: 390, height: 844 }, state: { tracking: { [BG]: { status: 'registered' } }, custom: [], edits: {}, notified: {} }, ls: { 'trke-novo-6': '1' } }));
  await page.keyboard.press('Escape');
  await page.click('[data-testid=tab-races]'); await page.fill('[data-testid=search]', 'Beogradski maraton polumaraton'); await page.waitForTimeout(400);
  await page.click(`[data-testid=open-${BG}]`); await page.waitForTimeout(600);
  ok(/Izaberi svoju deonicu/.test(await page.textContent('[data-testid=tgt]')), 'asks to pick a distance');
  ok(!errs.length, 'no errors ' + errs); await browser.close();

  // posle trke: prozor iz Health Connect-a pokazuje razliku od cilja
  process.env.NOW = '2027-04-17T15:00:00';
  ({ browser, page, errs } = await open({ lang: 'sr', vp: { width: 390, height: 844 }, native: true, hc: [[0, 21.1, 'RUNNING', 6240]], state: { tracking: { [BG]: { status: 'registered', km: 21.097 } }, custom: [], edits: {}, notified: {} }, ls: { 'trke-novo-6': '1', 'trke-hc-1': JSON.stringify({ on: true, auto: true }), 'trke-ciljvreme-1': JSON.stringify({ [BG]: { km: 21.097, s: 6300 } }) } }));
  await page.waitForTimeout(2500);
  tx = await page.textContent('[data-testid=hc-tgt]').catch(() => '');
  ok(/Cilj 1:45:00 · razlika −1:00/.test(tx), 'HC popup compares with target: ' + tx);
  await page.screenshot({ path: '/tmp/goal-pop.png' });
  ok(!errs.length, 'no errors ' + errs); await browser.close();
})();
