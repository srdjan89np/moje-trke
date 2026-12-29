const { open } = require('./run');
const ok = (c, m) => console.log((c ? 'PASS ' : 'FAIL ') + m);
const RID = 'trka-jezera-tikvara-2027', BG = 'beogradski-maraton-2027';
// S1: nema HC uopšte (web, iPhone, Android < 9); S2: Android bez HC aplikacije; S3: HC postoji, nije povezan; S4: bilo povezano, pa HC nestao
const mk = (kind) => async (page) => {
  if (kind === 'S2') await page.addInitScript(() => { window.__health = { available: async () => false, store: async () => { window.__store = 1; }, request: async () => false, check: async () => false, workouts: async () => { throw new Error('no hc'); }, settings: async () => {} }; });
  if (kind === 'S3') await page.addInitScript(() => { window.__health = { available: async () => true, request: async () => true, check: async () => true, workouts: async () => [], store: async () => {}, settings: async () => {} }; });
};
(async () => {
 for (const kind of ['S1', 'S2', 'S3', 'S4']) {
  process.env.NOW = '2027-03-08T12:00:00';
  const ls = { 'trke-novo-6': '1' }; if (kind === 'S4') ls['trke-hc-1'] = JSON.stringify({ on: true, auto: true });
  const { browser, page, errs } = await open({ lang: 'sr', vp: { width: 412, height: 915 }, state: { tracking: { [RID]: { status: 'registered', km: 10 }, [BG]: { status: 'registered', km: 42.195 } }, custom: [], edits: {}, notified: {} }, ls, cloud: true, user: { uid: 'U1', displayName: 'S' }, db: {} });
  // init scripts posle open: ponovo učitaj
  await mk(kind)(page); if (kind === 'S2' || kind === 'S3') { await page.reload(); }
  await page.waitForTimeout(1200);
  const pop = await page.$('[data-testid=hc-log]'); ok(!pop, `${kind} no HC popup`);
  // Profil
  await page.click('[data-testid=tab-profile]'); await page.waitForTimeout(400);
  const hz = await page.$('[data-testid=hc-zone]'); ok(kind === 'S1' || kind === 'S4' ? !hz : !!hz, `${kind} HC zone ${hz ? 'shown' : 'hidden'}`);
  if (kind === 'S2') { await page.click('[data-testid=hc-connect]'); await page.waitForTimeout(500); const st = await page.evaluate(() => window.__store); const t = await page.textContent('[data-testid=toast]').catch(() => ''); ok(st === 1, 'S2 connect -> Play store; toast: ' + t); }
  if (kind === 'S3') { await page.click('[data-testid=hc-connect]'); await page.waitForTimeout(600); const t = await page.textContent('[data-testid=toast]').catch(() => ''); ok(/povezan/i.test(t), 'S3 connect ok: ' + t); }
  // Plan do trke
  await page.click('[data-testid=tab-races]'); await page.fill('[data-testid=search]', 'Beogradski maraton'); await page.waitForTimeout(300); await page.click(`[data-testid=open-${BG}]`); await page.waitForTimeout(800);
  const plan = await page.evaluate(() => { const p = document.querySelector('[data-testid=train-plan]'); return p ? p.innerText.replace(/\n/g, ' ') : null; });
  ok(!!plan, `${kind} plan shown`); ok(kind === 'S1' || kind === 'S4' ? !/Poveži Health Connect/.test(plan) : true, `${kind} plan HC hint ok: ${/Poveži Health Connect/.test(plan)}`);
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  // Upis rezultata posle trke
  await page.click('[data-testid=f-toggle]'); await page.click('[data-testid=f-mine]').catch(() => {}); await page.click('[data-testid=f-apply]'); await page.waitForTimeout(300);
  await page.fill('[data-testid=search]', 'Tikvara'); await page.waitForTimeout(300); await page.click(`[data-testid=open-${RID}]`); await page.waitForTimeout(500);
  const dn = await page.$(`[data-testid=done-${RID}]`); if (dn) { await dn.click(); await page.waitForTimeout(600); } const lo = await page.$(`[data-testid=log-open-${RID}]`); if (lo) { await lo.click(); await page.waitForTimeout(500); }
  const imp = await page.$('[data-testid=hc-import]'); ok(!!lo && (kind === 'S3' ? !!imp : !imp), `${kind} result form ok, import ${imp ? 'shown' : 'hidden'}`);
  await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  // Novi izazov
  await page.click('[data-testid=tab-profile]'); await page.click('[data-testid=prof-sub-ach]'); await page.waitForTimeout(400);
  const cn = await page.$('[data-testid=chal-new]'); if (cn) { await cn.click(); await page.waitForTimeout(400); const all = await page.$('[data-testid=chal-src-all]'); ok(kind === 'S1' || kind === 'S4' ? !all : !!all, `${kind} chal 'sva trčanja' ${all ? 'shown' : 'hidden'}`); }
  ok(!errs.length, `${kind} no errors ${errs}`);
  await browser.close(); } })();
