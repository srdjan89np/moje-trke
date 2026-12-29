const { open } = require('./run');
const ok = (c, m) => console.log((c ? 'PASS ' : 'FAIL ') + m);
(async () => {
  process.env.NOW = '2026-12-28T13:00:00';
  const P = (o) => ({ v: 1, owner: 'U1', created: 1, ...o });
  const db = {
    'challenges/AAA111': P({ kind: 'km', start: '2026-12-01', end: '2026-12-31', members: ['U1','F1','F2'], p: { U1: { n: 'Srđan', km: 42 }, F1: { n: 'Marko', km: 51 }, F2: { n: 'Ana', km: 30 } } }),
    'challenges/BBB222': P({ kind: 'km', src: 'all', start: '2026-12-15', end: '2027-01-15', members: ['U1','F1'], p: { U1: { n: 'Srđan', km: 18, hc: 1 }, F1: { n: 'Marko', km: 22, hc: 1 } } }),
    'challenges/CCC333': P({ kind: 'km', start: '2027-01-01', end: '2027-01-31', members: ['U1','F3'], p: { U1: { n: 'Srđan', km: 0 }, F3: { n: 'Jelena', km: 0 } } }),
    'challenges/DDD444': P({ kind: 'km', start: '2026-11-01', end: '2026-11-30', members: ['U1','F2'], p: { U1: { n: 'Srđan', km: 80 }, F2: { n: 'Ana', km: 64 } } }),
    'challenges/EEE555': P({ kind: 'km', start: '2026-10-01', end: '2026-10-31', members: ['U1','F2'], p: { U1: { n: 'Srđan', km: 10 }, F2: { n: 'Ana', km: 64 } } }),
  };
  const codes = JSON.stringify(['AAA111','BBB222','CCC333','DDD444','EEE555']);
  for (const lang of ['sr', 'en']) {
    const { browser, page, errs } = await open({ lang, vp: { width: 390, height: 844 }, dpr: 2, cloud: true, db, user: { uid: 'U1', displayName: 'Srđan' }, ls: { 'trke-izazovi': codes, 'trke-novo-5': '1' } });
    await page.waitForTimeout(2000); await page.keyboard.press('Escape'); await page.waitForTimeout(300);
    const n = await page.locator('[data-testid=home-chal] [data-testid=chal-card]').count();
    const more = await page.textContent('[data-testid=home-chal-more]').catch(() => '');
    ok(n === 2 && (lang === 'sr' ? /\+ još 3 izazova/ : /\+ 3 more challenges/).test(more), `${lang} home 2 cards + "${more}"`);
    await page.evaluate(() => document.querySelector('[data-testid=home-chal]').scrollIntoView({ block: 'start' })); await page.waitForTimeout(300);
    if (lang === 'sr') await page.screenshot({ path: '/tmp/mc-home.png' });
    await page.click('[data-testid=home-chal-more]'); await page.waitForTimeout(800);
    const inView = await page.evaluate(() => { const r = document.querySelector('[data-testid=chal-zone]').getBoundingClientRect(); return r.top > -5 && r.top < 400; });
    ok(inView, lang + ' more → challenges zone in view');
    const zc = await page.locator('[data-testid=chal-zone] [data-testid=chal-card]').count();
    const eb = await page.textContent('[data-testid=chal-ended-btn]');
    ok(zc === 3 && (lang === 'sr' ? /Završeni izazovi \(2\)/ : /Finished challenges \(2\)/).test(eb), `${lang} profile: ${zc} active, "${eb}"`);
    if (lang === 'sr') { await page.evaluate(() => { let p = document.querySelector('[data-testid=chal-ended]'); p.scrollIntoView({ block: 'center' }); }); await page.waitForTimeout(300); await page.screenshot({ path: '/tmp/mc-p1.png' }); }
    await page.click('[data-testid=chal-ended-btn]'); await page.waitForTimeout(300);
    const zc2 = await page.locator('[data-testid=chal-zone] [data-testid=chal-card]').count();
    const res = await page.evaluate(() => [...document.querySelectorAll('[data-testid=chal-ended] .chal-res')].map((e) => e.textContent));
    ok(zc2 === 5, `${lang} expanded → ${zc2} cards; results: ${res.join(' | ')}`);
    if (lang === 'sr') { ok(res.some((x) => x === 'Prvo mesto: Ana') && !res.some((x) => /pobedio/.test(x)), 'neutral winner text'); await page.evaluate(() => document.querySelector('[data-testid=chal-ended]').scrollIntoView({ block: 'start' })); await page.waitForTimeout(300); await page.screenshot({ path: '/tmp/mc-p2.png' }); }
    ok(!errs.length, lang + ' no errors ' + errs); await browser.close();
  }
  // only 2 → no more link; all ended → only ended block
  {
    const { browser, page, errs } = await open({ lang: 'sr', vp: { width: 390, height: 844 }, cloud: true, db, user: { uid: 'U1', displayName: 'Srđan' }, ls: { 'trke-izazovi': JSON.stringify(['DDD444','EEE555']), 'trke-novo-5': '1' } });
    await page.waitForTimeout(2000); await page.keyboard.press('Escape');
    ok(!(await page.$('[data-testid=home-chal-more]')), '2 challenges → no more link');
    await page.click('[data-testid=tab-profile]'); await page.click('[data-testid=prof-sub-ach]'); await page.waitForTimeout(500);
    ok((await page.locator('[data-testid=chal-zone] [data-testid=chal-card]').count()) === 0 && !!(await page.$('[data-testid=chal-ended-btn]')), 'all ended → collapsed only');
    ok(!errs.length, 'no errors ' + errs); await browser.close();
  }
  // signed out home
  for (const lang of ['sr']) {
    const { browser, page, errs } = await open({ lang, vp: { width: 390, height: 844 }, dpr: 2, cloud: true, db: {}, ls: { 'trke-novo-5': '1' } });
    await page.waitForTimeout(2000); await page.keyboard.press('Escape'); await page.waitForTimeout(300);
    const te = await page.$('[data-testid=pub-join]');
    ok(!!te, 'signed-out home shows public challenge with sign-in');
    if (te) { await page.evaluate(() => document.querySelector('[data-testid=pub-join]').closest('section,div').scrollIntoView({ block: 'center' })); await page.waitForTimeout(300); }
    await page.screenshot({ path: '/tmp/so-home.png' });
    ok(!errs.length, 'no errors ' + errs); await browser.close();
  }
})();
