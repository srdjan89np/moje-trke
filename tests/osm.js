const { open } = require('./run');
const fs = require('fs');
const ok = (c, m) => console.log((c ? 'PASS ' : 'FAIL ') + m);
// Podloga OpenStreetMap: pločice se traže za tačan deo mape, a bez interneta ostaje ugrađena mapa.
const tile = (lat, lon, z) => { const n = 2 ** z; const x = Math.floor(((lon + 180) / 360) * n); const r = (lat * Math.PI) / 180; const y = Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n); return `${z}/${x}/${y}`; };
(async () => {
  process.env.NOW = '2027-01-18T10:00:00';
  const png = fs.readFileSync(require('path').join(__dirname, 'tile.png'));
  let { browser, page, errs } = await open({ lang: 'sr', vp: { width: 390, height: 844 }, geo: [44.8176, 20.4633], ls: { 'trke-novo-6': '1' } });
  const asked = [];
  await page.route('https://tile.openstreetmap.org/**', (r) => { asked.push(r.request().url()); r.fulfill({ contentType: 'image/png', body: png }); });
  await page.click('[data-testid=tab-races]'); await page.click('[data-testid=f-toggle]'); await page.click('[data-testid=near-50]'); await page.waitForTimeout(800);
  await page.click('[data-testid=f-apply]'); await page.waitForTimeout(300);
  await page.click('[data-testid=view-map]'); await page.waitForTimeout(1500);
  const info = await page.evaluate(() => {
    const box = document.querySelector('.map-box').getBoundingClientRect();
    const ring = document.querySelector('.map-me').getBoundingClientRect();
    const cx = ring.left + ring.width / 2, cy = ring.top + ring.height / 2;
    const imgs = [...document.querySelectorAll('[data-testid=map-tiles] img')];
    const hit = imgs.find((i) => { const b = i.getBoundingClientRect(); return cx >= b.left && cx < b.right && cy >= b.top && cy < b.bottom; });
    const loaded = imgs.filter((i) => i.complete && i.naturalWidth > 0).length;
    return { n: imgs.length, loaded, hit: hit && hit.dataset.tile, attr: !!document.querySelector('.map-attr'), cover: imgs.length && (() => { const b = imgs.map((i) => i.getBoundingClientRect()); return Math.min(...b.map((x) => x.left)) <= box.left && Math.max(...b.map((x) => x.right)) >= box.right && Math.min(...b.map((x) => x.top)) <= box.top && Math.max(...b.map((x) => x.bottom)) >= box.bottom; })() };
  });
  const z = Number((info.hit || '0').split('/')[0]);
  ok(info.n > 0 && info.n <= 40 && info.loaded === info.n, `tiles loaded ${info.loaded}/${info.n}, zoom ${z}`);
  ok(info.hit === tile(44.8176, 20.4633, z), `my position falls on tile ${info.hit} (expected ${tile(44.8176, 20.4633, z)})`);
  ok(info.cover, 'tiles cover the whole map box');
  ok(info.attr && asked.length > 0, 'OSM attribution shown, tiles requested from tile.openstreetmap.org');
  await page.screenshot({ path: '/tmp/osm-1.png' });
  // uvećanje → veći zoom pločica
  await page.click('[data-testid=map-in]'); await page.waitForTimeout(400); await page.click('[data-testid=map-in]'); await page.waitForTimeout(600);
  const z2 = await page.evaluate(() => Number((document.querySelector('[data-testid=map-tiles] img') || { dataset: { tile: '0' } }).dataset.tile.split('/')[0]));
  ok(z2 > z, `zoom in → tile zoom ${z} → ${z2}`);
  ok(!errs.length, 'no errors ' + errs); await browser.close();
  // bez interneta: pločice padnu, ugrađena mapa ostaje vidljiva
  ({ browser, page, errs } = await open({ lang: 'sr', vp: { width: 390, height: 844 }, ls: { 'trke-novo-6': '1' } }));
  await page.click('[data-testid=tab-races]'); await page.click('[data-testid=view-map]'); await page.waitForTimeout(1500);
  const off = await page.evaluate(() => ({ hidden: [...document.querySelectorAll('[data-testid=map-tiles] img')].every((i) => i.style.visibility === 'hidden'), land: !!document.querySelector('.map-land'), pins: document.querySelectorAll('[data-testid=map-pin]').length }));
  ok(off.hidden && off.land && off.pins > 0, `offline: tiles hidden, built-in map + ${off.pins} pins shown`);
  ok(!errs.length, 'no errors ' + errs); await browser.close();
})();
