const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const NM = path.join(__dirname, '..', 'node_modules');
const HTML = path.join(__dirname, '..', 'dist', 'moje-trke.html');

async function open(opts = {}) {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: opts.vp || { width: 412, height: 900 }, deviceScaleFactor: opts.dpr || 1, locale: opts.lang === 'en' ? 'en-GB' : 'sr-RS' });
  if (opts.geo) { await ctx.grantPermissions(['geolocation']); await ctx.setGeolocation({ latitude: opts.geo[0], longitude: opts.geo[1] }); }
  await ctx.route('https://cdnjs.cloudflare.com/**', (r) => {
    const u = r.request().url();
    const f = u.includes('react-dom') ? 'react-dom/umd/react-dom.production.min.js' : 'react/umd/react.production.min.js';
    r.fulfill({ body: fs.readFileSync(path.join(NM, f)), contentType: 'application/javascript' });
  });
  await ctx.route('https://raw.githubusercontent.com/**', (r) => (process.env.REMOTE && r.request().url().includes('races.json')) ? r.fulfill({ contentType: 'application/json', body: fs.readFileSync(process.env.REMOTE) }) : r.fulfill({ status: 404, body: '' }));
  await ctx.route('https://geocoding-api.open-meteo.com/**', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ results: [{ latitude: 45.25, longitude: 19.4 }] }) }));
  await ctx.route('https://api.open-meteo.com/**', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ daily: opts.wx ? { weather_code: [2], temperature_2m_max: [16.4], temperature_2m_min: [6.8], precipitation_probability_max: [10], wind_speed_10m_max: [11] } : { weather_code: [61], temperature_2m_max: [14.2], temperature_2m_min: [6.1], precipitation_probability_max: [70], wind_speed_10m_max: [18] } }) }));
  await ctx.route(/^https?:\/\/(?!localhost)(?!cdnjs|raw\.git|geocoding|api\.open-meteo).*/, (r) => r.abort());
  await ctx.addInitScript(({ NOW, opts }) => {
    const base = new Date(NOW).getTime(); const start = Date.now(); const D = Date;
    class FD extends D { constructor(...a) { if (a.length) super(...a); else super(base + (D.now() - start)); } static now() { return base + (D.now() - start); } }
    window.Date = FD;
    if (!sessionStorage.getItem('init')) {
      sessionStorage.setItem('init', '1');
      localStorage.clear();
      if (opts.onb !== false) localStorage.setItem('trke-uvod', '1');
      localStorage.setItem('trke-lang', opts.lang || 'sr');
      localStorage.setItem('trke-home-cc', 'RS');
      if (opts.state) localStorage.setItem('trke-srb:v2', JSON.stringify(opts.state));
      for (const [k, v] of Object.entries(opts.ls || {})) localStorage.setItem(k, v);
    }
    window.__sched = []; window.__toasts = [];
    if (opts.native) window.__nativeLN = {
      checkPermissions: async () => ({ display: 'granted' }), requestPermissions: async () => ({ display: 'granted' }),
      getPending: async () => ({ notifications: [] }), cancel: async () => {},
      schedule: async (o) => { window.__sched.push(...o.notifications); return {}; },
    };
    if (opts.hc) {
      const day = (n) => { const d = new Date(Date.now() - n * 864e5); d.setHours(7, 0, 0, 0); return d.toISOString(); };
      const W = opts.hc.map(([n, km, type, secs]) => ({ id: 'w' + n + (type || ''), workoutType: type || 'RUNNING', startDate: day(n), duration: secs || km * 330, distance: km * 1000, sourceBundleId: 'com.sec.android.app.shealth' }));
      window.__health = { workouts: async (s, e) => { if (opts.hcErr) throw new Error('perm'); return W.filter((w) => w.startDate >= s && w.startDate < e); }, available: async () => ({ available: true }), request: async () => ({}), settings: async () => { window.__hcSet = 1; }, check: async () => !opts.hcErr };
    }
    if (opts.cloud) {
      const db = window.__db = opts.db || {};
      let user = opts.user || null;
      window.__auth = { current: async () => user, signIn: async () => (user = { uid: 'U1', displayName: 'Srdjan Test', email: 'x@y.z' }), signOut: async () => { user = null; }, remove: async () => {} };
      const clone = (x) => (x == null ? null : JSON.parse(JSON.stringify(x)));
      const merge = (a, b) => { const o = { ...(a || {}) }; for (const [k, v] of Object.entries(b)) o[k] = v && typeof v === 'object' && !Array.isArray(v) && o[k] && typeof o[k] === 'object' ? merge(o[k], v) : v; return o; };
      window.__cloud = { get: async (p) => clone(db[p]), set: async (p, v) => { db[p] = clone(v); }, merge: async (p, v) => { db[p] = merge(db[p], clone(v)); }, del: async (p) => { delete db[p]; } };
    }
  }, { NOW: process.env.NOW || '2027-03-05T10:00:00', opts });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|ERR_FAILED/.test(m.text())) errs.push(m.text()); });
  await page.goto('file://' + HTML);
  await page.waitForTimeout(1500);
  return { browser, page, errs };
}
module.exports = { open };
