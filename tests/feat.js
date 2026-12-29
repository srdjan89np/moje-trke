const { open } = require('./run');
const ok = (c, m) => console.log((c ? 'PASS ' : 'FAIL ') + m);
const TIK = 'trka-jezera-tikvara-2027', BG = 'beogradski-maraton-2027', AV = 'avala-trail-race-2027';
(async () => {
  process.env.REMOTE = '/tmp/races-rok.json';
  // ---------- ROK ZA PRIJAVU ----------
  process.env.NOW = '2027-02-17T09:00:00';
  let { browser, page, errs } = await open({ lang: 'sr', vp: { width: 390, height: 900 }, native: true, state: { tracking: { [TIK]: { status: 'interested' }, [AV]: { status: 'interested' }, [BG]: { status: 'registered', km: 42.195 } }, custom: [], edits: {}, notified: {} }, ls: { 'trke-novo-6': '1' } });
  await page.waitForTimeout(1500);
  let rs = await page.$('[data-testid=reg-soon]');
  let tx = rs ? await rs.innerText() : '';
  ok(!!rs && /Avala Trail Race/.test(tx) && /za 2 dana/i.test(tx), 'home card shows soonest (Avala, 2 days): ' + tx.replace(/\n/g, ' | '));
  ok(/\+ još 1: Trka Jezera Tikvara/.test(tx), 'more line lists Tikvara');
  await page.screenshot({ path: '/tmp/f-reg-home.png' });
  await page.click('[data-testid=tab-races]'); await page.fill('[data-testid=search]', 'Tikvara'); await page.waitForTimeout(300); await page.click(`[data-testid=open-${TIK}]`); await page.waitForTimeout(600);
  tx = await page.textContent('[data-testid=det-reg]').catch(() => '');
  ok(/Prijave do 4\. mar — još 15 dana/.test(tx) && /Kotizacija raste 20\. feb/.test(tx), 'detail reg lines: ' + tx);
  await page.screenshot({ path: '/tmp/f-reg-det.png' });
  const sched = await page.evaluate(() => (window.__sched || []).filter((n) => /Rok za prijavu/.test(n.title)).map((n) => n.body + ' @' + new Date(n.schedule.at).toISOString().slice(0, 16)));
  ok(sched.some((x) => /Trka Jezera Tikvara — prijave do 4\. mar \(još 3 dana\)/.test(x)) && sched.some((x) => /kotizacija raste 20\. feb/.test(x)), 'notifications scheduled: ' + sched.join(' ; '));
  ok(!sched.some((x) => /Beogradski/.test(x)), 'registered race gets no deadline reminder');
  ok(!errs.length, 'no errors ' + errs); await browser.close();
  // registered only → no card
  ({ browser, page, errs } = await open({ lang: 'sr', vp: { width: 390, height: 900 }, state: { tracking: { [BG]: { status: 'registered' } }, custom: [], edits: {}, notified: {} }, ls: { 'trke-novo-6': '1' } }));
  await page.waitForTimeout(1200); ok(!(await page.$('[data-testid=reg-soon]')), 'no card without interested race'); await browser.close();
  // past deadline → nothing
  process.env.NOW = '2027-03-06T09:00:00';
  ({ browser, page, errs } = await open({ lang: 'sr', vp: { width: 390, height: 900 }, state: { tracking: { [TIK]: { status: 'interested' } }, custom: [], edits: {}, notified: {} }, ls: { 'trke-novo-6': '1' } }));
  await page.waitForTimeout(1200); ok(!(await page.$('[data-testid=reg-soon]')), 'no card after deadline');
  await page.click('[data-testid=tab-races]'); await page.fill('[data-testid=search]', 'Tikvara'); await page.waitForTimeout(300); await page.click(`[data-testid=open-${TIK}]`); await page.waitForTimeout(500);
  ok(!(await page.$('[data-testid=det-reg]')), 'no reg line after deadline'); await browser.close();
  // EN
  process.env.NOW = '2027-02-17T09:00:00';
  ({ browser, page, errs } = await open({ lang: 'en', vp: { width: 390, height: 900 }, state: { tracking: { [AV]: { status: 'interested' } }, custom: [], edits: {}, notified: {} }, ls: { 'trke-novo-6': '1' } }));
  await page.waitForTimeout(1200); tx = await page.textContent('[data-testid=reg-soon]').catch(() => ''); ok(/Entries close in 2 days/.test(tx) && /Entries until 19 Feb/.test(tx), 'EN card: ' + tx); ok(!errs.length, 'no errors'); await browser.close();

  // ---------- U BLIZINI ----------
  delete process.env.REMOTE;
  process.env.NOW = '2027-02-17T09:00:00';
  ({ browser, page, errs } = await open({ lang: 'sr', vp: { width: 390, height: 900 }, geo: [44.9853, 20.1606] }));
  await page.click('[data-testid=tab-races]'); const all = await page.evaluate(() => document.querySelectorAll('[data-testid^=race-]').length);
  await page.click('[data-testid=f-toggle]'); await page.click('[data-testid=near-50]'); await page.waitForTimeout(800);
  let hint = await page.textContent('[data-testid=near] .hint'); ok(/Trke do 50 km od tvoje lokacije/.test(hint), 'gps used: ' + hint);
  const cnt = await page.textContent('[data-testid=f-apply]');
  await page.screenshot({ path: '/tmp/f-near-sheet.png' });
  await page.click('[data-testid=f-apply]'); await page.waitForTimeout(400);
  const kms = await page.evaluate(() => [...document.querySelectorAll('[data-testid=near-km]')].map((e) => parseInt(e.textContent)));
  ok(kms.length > 0 && kms.every((k) => k <= 50), `list filtered, ${kms.length} with km ≤50 (max ${Math.max(...kms)}); button: ${cnt}`);
  const badge = await page.textContent('.filters-count').catch(() => ''); ok(badge === '1', 'filter badge counts nearby: ' + badge);
  await page.screenshot({ path: '/tmp/f-near-list.png' });
  await page.click('[data-testid=view-map]'); await page.waitForTimeout(1000);
  ok(!!(await page.$('[data-testid=map-ring]')), 'map shows ring'); await page.screenshot({ path: '/tmp/f-near-map.png' });
  await page.click('[data-testid=view-list]');
  // city instead
  await page.click('[data-testid=f-toggle]'); await page.selectOption('[data-testid=near-city]', 'Niš'); await page.click('[data-testid=near-25]'); await page.waitForTimeout(300);
  hint = await page.textContent('[data-testid=near] .hint'); ok(/Trke do 25 km · Niš/.test(hint), 'city chosen: ' + hint);
  await page.click('[data-testid=f-apply]'); await page.waitForTimeout(300);
  const cities = await page.evaluate(() => [...document.querySelectorAll('[data-testid^=race-] .city')].map((e) => e.textContent));
  ok(cities.length > 0 && cities.every((c) => !/Beograd|Novi Sad/.test(c)), 'Niš 25 km: ' + [...new Set(cities)].slice(0, 6).join(', '));
  // persisted after reload
  const saved = await page.evaluate(() => localStorage.getItem('trke-blizu-1')); ok(/"r":25/.test(saved) && /Niš/.test(saved), 'saved ' + saved);
  // reset
  await page.click('[data-testid=f-toggle]'); await page.click('[data-testid=f-reset]'); await page.click('[data-testid=f-apply]'); await page.waitForTimeout(300);
  const after = await page.evaluate(() => document.querySelectorAll('[data-testid^=race-]').length); ok(after === all, `reset restores list (${after}/${all})`);
  ok(!errs.length, 'no errors ' + errs); await browser.close();
  // denied geolocation
  ({ browser, page, errs } = await open({ lang: 'sr', vp: { width: 390, height: 900 } }));
  await page.click('[data-testid=tab-races]'); await page.click('[data-testid=f-toggle]'); await page.click('[data-testid=near-50]'); await page.waitForTimeout(1500);
  hint = await page.textContent('[data-testid=near] .hint'); const toast = await page.textContent('[data-testid=toast]').catch(() => '');
  ok(/Dozvoli lokaciju ili izaberi grad/.test(hint), 'no gps → asks for city: ' + hint + ' / toast: ' + toast);
  ok(!errs.length, 'no errors ' + errs); await browser.close();

  // ---------- TRKE PRIJATELJA ----------
  process.env.NOW = '2026-12-24T19:00:00';
  const db = { 'challenges/K7P3QX': { v: 1, kind: 'km', start: '2026-12-01', end: '2026-12-31', owner: 'U1', members: ['U1', 'F1', 'F2'], created: 1, p: { U1: { n: 'Srđan', km: 10 }, F1: { n: 'Jovan', km: 40, up: `${BG},${AV}` }, F2: { n: 'Ana', km: 20, up: BG } } } };
  ({ browser, page, errs } = await open({ lang: 'sr', vp: { width: 390, height: 900 }, cloud: true, db, user: { uid: 'U1', displayName: 'Srđan' }, state: { tracking: { [BG]: { status: 'registered', km: 42.195 }, [TIK]: { status: 'registered', km: 10 } }, custom: [], edits: {}, notified: {} }, ls: { 'trke-izazovi': JSON.stringify(['K7P3QX']), 'trke-novo-6': '1' } }));
  await page.waitForTimeout(1500);
  const mine = await page.evaluate(() => window.__db['challenges/K7P3QX'].p.U1.up);
  ok(mine === `${TIK},${BG}`, 'my registered races written to challenge: ' + mine);
  await page.click('[data-testid=tab-profile]'); await page.click('[data-testid=prof-sub-ach]'); await page.waitForTimeout(500);
  tx = await page.textContent('[data-testid=fr-zone]'); ok(/Avala Trail Race/.test(tx) && /Beogradski maraton/.test(tx) && /Jovan, Ana · i ti/.test(tx), 'friends list: ' + tx.replace(/\s+/g, ' ').slice(0, 220));
  await page.evaluate(() => document.querySelector('[data-testid=fr-zone]').scrollIntoView()); await page.screenshot({ path: '/tmp/f-fr-zone.png' });
  await page.click(`[data-testid=fr-${BG}]`); await page.waitForTimeout(600);
  tx = await page.textContent('[data-testid=det-friends]'); ok(/Idu i: Jovan, Ana · i ti/.test(tx), 'detail friends: ' + tx);
  await page.evaluate(() => { const e = document.querySelector('[data-testid=det-friends]'); const b = e.closest('.det-body'); b.scrollTop += e.getBoundingClientRect().top - 200; }); await page.screenshot({ path: '/tmp/f-fr-det.png' });
  await page.click('[data-testid=fr-together]'); await page.waitForTimeout(500);
  const kindOn = await page.getAttribute('[data-testid=chal-kind-race]', 'aria-pressed').catch(() => null);
  const sel = await page.evaluate(() => { const s = document.querySelector('[data-testid=chal-race]'); return s ? s.value : null; });
  ok(sel === BG, `"Idemo zajedno" opens new race challenge for this race (kind ${kindOn}, race ${sel})`);
  await page.keyboard.press('Escape'); await page.waitForTimeout(300); await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  // share off
  await page.click('[data-testid=fr-share]'); await page.waitForTimeout(1200);
  const off = await page.evaluate(() => window.__db['challenges/K7P3QX'].p.U1.up);
  ok(off === '', 'share off clears my races: "' + off + '"');
  ok(!errs.length, 'no errors ' + errs); await browser.close();
  // old server rules reject 'up' → progress still written
  ({ browser, page, errs } = await open({ lang: 'sr', vp: { width: 390, height: 900 }, cloud: true, db: (() => { const d = JSON.parse(JSON.stringify(db)); d['challenges/K7P3QX'].p.U1.km = 999; return d; })(), user: { uid: 'U1', displayName: 'Srđan' }, state: { tracking: { 'divca-winter': { status: 'done', km: 15, result: { km: 15, gain: 0, secs: 5000 } }, [BG]: { status: 'registered' } }, custom: [], edits: {}, notified: {} }, ls: { 'trke-izazovi': JSON.stringify(['K7P3QX']), 'trke-novo-6': '1' } }));
  await page.addInitScript(() => { const m = window.__cloud.merge; window.__cloud.merge = async (p, v) => { const e = v.p && Object.values(v.p)[0]; if (e && 'up' in e) throw new Error('PERMISSION_DENIED'); return m(p, v); }; });
  await page.reload(); await page.waitForTimeout(2000);
  const st2 = await page.evaluate(() => window.__db['challenges/K7P3QX'].p.U1);
  ok(!errs.length && st2.km === 0 && st2.n === 'Srđan' && !('up' in st2), 'old rules: progress still saved without up: ' + JSON.stringify(st2) + ' ' + errs);
  await browser.close();
})();
