const { open } = require('./run');
const ok = (c, m) => console.log((c ? 'PASS ' : 'FAIL ') + m);
(async () => {
  process.env.NOW = '2027-01-12T10:00:00';
  const P = (o) => ({ v: 1, owner: 'U1', created: 1, ...o });
  const pubDoc = { v: 1, start: '2027-01-01', end: '2027-01-31', goal: 100, p: { F1: { n: 'Marko', km: 84, r: 9, hc: 1 }, F2: { n: 'Srđan', km: 71, r: 7, hc: 1 }, F3: { n: 'Ana', km: 58, r: 6, hc: 1 }, F4: { n: 'Jelena', km: 12, r: 2, hc: 1 } } };
  // ---- signed in, not joined → join
  let { browser, page, errs } = await open({ lang: 'sr', vp: { width: 390, height: 844 }, cloud: true, db: { 'public/2027-01': JSON.parse(JSON.stringify(pubDoc)) }, user: { uid: 'U1', displayName: 'Srđan' }, native: true, hc: [[2, 10], [5, 8.5]], ls: { 'trke-hc-1': JSON.stringify({ on: true, auto: true }), 'trke-novo-6': '1' } });
  await page.waitForTimeout(1500); await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  let tx = await page.textContent('[data-testid=pub-chal]').catch(() => '');
  ok(/Javni izazov · januar/.test(tx) && /100 km u januaru/.test(tx) && /Učesnika: 4/.test(tx) && /1\.Marko/.test(tx.replace(/\s+/g, '')), 'card: ' + tx.replace(/\s+/g, ' ').slice(0, 160));
  ok(/vidljivi svim učesnicima/.test(tx) && !!(await page.$('[data-testid=pub-join]')), 'not joined → privacy note + join button');
  await page.evaluate(() => document.querySelector('[data-testid=pub-chal]').scrollIntoView({ block: 'center' })); await page.screenshot({ path: '/tmp/pub-1.png' });
  await page.click('[data-testid=pub-join]'); await page.waitForTimeout(1200);
  const me = await page.evaluate(() => window.__db['public/2027-01'].p.U1);
  ok(me && me.km === 18.5 && me.r === 2 && me.n !== undefined, 'joined, my km written: ' + JSON.stringify(me));
  tx = await page.textContent('[data-testid=pub-mine]').catch(() => '');
  ok(/Ti: 18,5 \/ 100 km · 4\. mesto od 5/.test(tx), 'my progress: ' + tx);
  ok(!(await page.$('[data-testid=pub-join]')), 'join button gone');
  const others = await page.evaluate(() => JSON.stringify(window.__db['public/2027-01'].p.F1));
  ok(/Marko/.test(others), 'others kept after merge');
  await page.screenshot({ path: '/tmp/pub-2.png' });
  await page.click('[data-testid=pub-board]'); await page.waitForTimeout(400);
  const rows = await page.evaluate(() => [...document.querySelectorAll('[data-testid=pub-board-sheet] .pub-row')].map((r) => r.textContent));
  ok(rows.length === 5 && /Ti/.test(rows[3]), 'leaderboard rows: ' + rows.join(' | '));
  await page.screenshot({ path: '/tmp/pub-3.png' });
  ok(!errs.length, 'no errors ' + errs); await browser.close();

  // ---- no doc yet → create on join
  ({ browser, page, errs } = await open({ lang: 'en', vp: { width: 390, height: 844 }, cloud: true, db: {}, user: { uid: 'U1', displayName: 'Tom' }, ls: { 'trke-novo-6': '1' } }));
  await page.waitForTimeout(1500); await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  tx = await page.textContent('[data-testid=pub-chal]').catch(() => '');
  ok(/Public challenge · January/.test(tx) && /100 km in January/.test(tx) && /Be the first/.test(tx), 'EN empty: ' + tx.replace(/\s+/g, ' ').slice(0, 140));
  await page.click('[data-testid=pub-join]'); await page.waitForTimeout(1200);
  const d = await page.evaluate(() => window.__db['public/2027-01']);
  ok(d && d.start === '2027-01-01' && d.end === '2027-01-31' && d.goal === 100 && d.v === 1 && Object.keys(d.p).join() === 'U1', 'doc created: ' + JSON.stringify(d));
  ok(!errs.length, 'no errors ' + errs); await browser.close();

  // ---- signed out → sign in and auto-join
  ({ browser, page, errs } = await open({ lang: 'sr', vp: { width: 390, height: 844 }, cloud: true, db: { 'public/2027-01': JSON.parse(JSON.stringify(pubDoc)) }, ls: { 'trke-novo-6': '1' } }));
  await page.waitForTimeout(1500); await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  tx = await page.textContent('[data-testid=pub-join]').catch(() => '');
  ok(/Prijavi se i uključi se/.test(tx) && !(await page.$('[data-testid=chal-tease]')), 'signed out: ' + tx);
  await page.click('[data-testid=pub-join]'); await page.waitForTimeout(2500);
  const u = await page.evaluate(() => Object.keys(window.__db['public/2027-01'].p));
  ok(u.includes('U1'), 'auto-joined after sign in: ' + u.join());
  ok(!errs.length, 'no errors ' + errs); await browser.close();

  // ---- reminder: alone 3 days → invite box + notification
  process.env.NOW = '2026-12-20T10:00:00';
  const created = new Date('2026-12-15T09:00:00').getTime();
  const db = { 'challenges/Z8T2BC': P({ kind: 'km', src: 'all', start: '2026-12-15', end: '2026-12-31', members: ['U1'], created, p: { U1: { n: 'Srđan', km: 5, r: 1 } } }),
    'challenges/NEW111': P({ kind: 'km', start: '2026-12-19', end: '2026-12-31', members: ['U1'], created: new Date('2026-12-19T20:00:00').getTime(), p: { U1: { n: 'Srđan', km: 0 } } }),
    'challenges/DUO222': P({ kind: 'km', start: '2026-12-01', end: '2026-12-31', members: ['U1', 'F1'], created, p: { U1: { n: 'Srđan', km: 5 }, F1: { n: 'Ana', km: 3 } } }) };
  ({ browser, page, errs } = await open({ lang: 'sr', vp: { width: 390, height: 844 }, native: true, cloud: true, db, user: { uid: 'U1', displayName: 'Srđan' }, ls: { 'trke-izazovi': JSON.stringify(['Z8T2BC', 'NEW111', 'DUO222']), 'trke-novo-6': '1' } }));
  await page.addInitScript(() => { window.__shared = []; window.__nativeShareText = async (t) => { window.__shared.push(t); }; });
  await page.reload(); await page.waitForTimeout(2200); await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  await page.click('[data-testid=tab-profile]'); await page.click('[data-testid=prof-sub-ach]'); await page.waitForTimeout(600);
  const waits = await page.evaluate(() => [...document.querySelectorAll('[data-testid=chal-zone] [data-testid=chal-card]')].map((c) => (c.querySelector('[data-testid=chal-wait]') ? 'W' : '-') + c.querySelector('.chal-lbl').textContent));
  ok(waits.filter((x) => x[0] === 'W').length === 1 && waits.some((x) => x === 'WSva trčanja · do 31. dec'), 'invite only on old lonely challenge: ' + waits.join(' | '));
  await page.evaluate(() => document.querySelector('[data-testid=chal-wait]').scrollIntoView({ block: 'center' })); await page.screenshot({ path: '/tmp/pub-4.png' });
  await page.click('[data-testid=chal-invite]'); await page.waitForTimeout(400);
  const sh = await page.evaluate(() => window.__shared[0] || '');
  ok(/Pridruži mi se u izazovu „Sva trčanja · do 31\. dec“/.test(sh) && /Z8T2BC/.test(sh) && /play\.google\.com/.test(sh), 'invite text: ' + sh.replace(/\n/g, ' / '));
  const n = await page.evaluate(() => (window.__sched || []).filter((x) => /čeka prijatelje/.test(x.title)).map((x) => x.body + ' @' + new Date(x.schedule.at).toISOString().slice(0, 16)));
  ok(n.length === 1 && /NEW111|„Kilometri · do 31\. dec“/.test(n[0]), 'one reminder scheduled for the new lonely challenge: ' + n.join(' ; '));
  ok(!errs.length, 'no errors ' + errs); await browser.close();
})();
