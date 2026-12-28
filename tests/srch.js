const { open } = require('./run');
const ok = (c, m) => console.log((c ? 'PASS ' : 'FAIL ') + m);
(async () => { process.env.NOW = '2026-12-26T10:00:00';
 const { browser, page, errs } = await open({ lang: 'sr', vp: { width: 412, height: 915 } });
 await page.click('[data-testid=tab-races]');
 const names = async (q) => { await page.fill('[data-testid=search]', q); await page.waitForTimeout(350); return page.evaluate(() => [...document.querySelectorAll('[data-testid^=race-]')].map(e => e.innerText.split('\n').slice(0,6).join(' ')).slice(0, 400)); };
 const T = [['usce', /Ušć/i], ['Ušće', /Ušć/i], ['УШЋЕ', /Ušć/i], ['krusevac', /Kruševa/i], ['indjija', /Inđij/i], ['indija', /Inđij/i], ['petrovaradinska tvrdjava', /Petrovaradin/i], ['CRNA GORA', /./], ['zlatibor', /Zlatibor/i], ['beograd maraton', /Beogradski maraton/i], ['hrvatska', /./], ['nis', /Niš/i], ['zagreb', /Zagreb/i]];
 for (const [q, re] of T) { const n = await names(q); ok(n.some((x) => re.test(x)) || (q==='nis' && n.length>0), `${q}: ${n.length} → ${n.slice(0, 2).join(' / ')}`); }
 const none = await names('xqzzy'); ok(none.length === 0, 'no match empty');
 ok(!errs.length, 'no errors ' + errs); await browser.close(); })();
