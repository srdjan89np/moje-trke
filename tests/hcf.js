const { open } = require('./run');
const ok = (c, m) => console.log((c ? 'PASS ' : 'FAIL ') + m);
const RID = 'trka-jezera-tikvara-2027';
(async () => { process.env.NOW = '2027-03-08T12:00:00';
 for (const [nm, extra] of [['hiking', { hc: [[1, 9.8, 'HIKING', 4000], [1, 3, 'RUNNING', 900]] }], ['err', { hc: [[1, 10]], hcErr: true }], ['none', { hc: [[5, 10]] }]]) {
  const { browser, page, errs } = await open({ lang: 'sr', vp: { width: 412, height: 915 }, state: { tracking: { [RID]: { status: 'done', km: 10 } }, custom: [], edits: {}, notified: {} }, ls: { 'trke-hc-1': JSON.stringify({ on: true, auto: false }), 'trke-novo-5': '1' }, ...extra });
  await page.waitForTimeout(800);
  await page.click('[data-testid=tab-races]'); await page.click('[data-testid=f-toggle]'); await page.click('[data-testid=f-mine]').catch(()=>{}); await page.click('[data-testid=f-apply]'); await page.waitForTimeout(400);
  await page.fill('[data-testid=search]', 'Tikvara'); await page.waitForTimeout(400);
  await page.click(`[data-testid=open-${RID}]`); await page.waitForTimeout(700);
  await page.click(`[data-testid=log-open-${RID}]`); await page.waitForTimeout(600);
  await page.click('[data-testid=hc-import] .hc-imp-b'); await page.waitForTimeout(600);
  const t = await page.evaluate(() => document.querySelector('[data-testid=hc-import]').innerText.replace(/\n/g, ' | '));
  ok(nm === 'hiking' ? /Trčanje/.test(t) && !/Planinarenje/.test(t) : nm === 'err' ? /dozvole/i.test(t) : /nema trčanja/i.test(t), nm + ': ' + t);
  if (nm === 'hiking') { await page.click('[data-testid=hc-import] .hc-imp-r:nth-of-type(2) button').catch(()=>{}); const b = await page.$$('[data-testid=hc-import] .hc-imp-r button'); if (b[1]) await b[1].click(); await page.waitForTimeout(300); await page.screenshot({ path: '/tmp/hcf.png' }); }
  if (nm === 'err') { const b = await page.$('.hc-err button'); await b.click(); const s = await page.evaluate(() => window.__hcSet); ok(s === 1, 'opens HC settings'); }
  ok(!errs.length, 'no errors ' + errs); await browser.close(); } })();
