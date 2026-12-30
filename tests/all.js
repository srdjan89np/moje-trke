// Pokreće sve Playwright testove aplikacije. Izlazi sa greškom ako bilo koja provera padne.
// Lokalno: npm install && npm i --no-save playwright && npx playwright install chromium && node scripts/build.js && node tests/all.js
const { spawn } = require('child_process');
const fs = require('fs'), path = require('path');

const ROOT = path.join(__dirname, '..');
const TESTS = ['t1', 't2', 't3', 'p1', 'c1', 'w1', 'm1', 'undo', 'hcs', 'hcf', 'srch', 'hcc', 'nohc', 'chf', 'feat', 'multi2', 'geo', 'pub', 'pr', 'osm', 'goal'];
const only = process.argv.slice(2);

// Probni races.json sa rokovima za prijavu (feat.js) — pravi se iz races.json u repozitorijumu.
function fixtures() {
  const d = JSON.parse(fs.readFileSync(path.join(ROOT, 'races.json'), 'utf8'));
  d.generated = '2030-01-01T00:00:00Z';
  const set = { 'trka-jezera-tikvara-2027': { regEnd: '2027-03-04', feeUp: '2027-02-20' }, 'avala-trail-race-2027': { regEnd: '2027-02-19' }, 'beogradski-maraton-2027': { regEnd: '2027-04-10' } };
  for (const r of d.races) if (set[r.id]) Object.assign(r, set[r.id]);
  fs.writeFileSync('/tmp/races-rok.json', JSON.stringify(d));
}

function run(name) {
  return new Promise((done) => {
    const t0 = Date.now();
    const p = spawn(process.execPath, [path.join(__dirname, name + '.js')], { cwd: __dirname, env: { ...process.env } });
    let out = '';
    p.stdout.on('data', (b) => { out += b; });
    p.stderr.on('data', (b) => { out += b; });
    const timer = setTimeout(() => { out += '\nFAIL vreme isteklo (240 s)'; p.kill('SIGKILL'); }, 240000);
    p.on('close', (code) => {
      clearTimeout(timer);
      const pass = (out.match(/^PASS /gm) || []).length;
      const fails = out.split('\n').filter((l) => /^FAIL /.test(l));
      const crashed = code !== 0 && !fails.length;
      done({ name, pass, fails, crashed, out, secs: Math.round((Date.now() - t0) / 1000) });
    });
  });
}

(async () => {
  if (!fs.existsSync(path.join(ROOT, 'dist', 'moje-trke.html'))) { console.error('Nema dist/moje-trke.html — prvo: node scripts/build.js'); process.exit(2); }
  fixtures();
  let bad = 0, total = 0;
  for (const name of only.length ? only : TESTS) {
    const r = await run(name);
    total += r.pass;
    if (r.fails.length || r.crashed || !r.pass) {
      bad++;
      console.log(`✗ ${name} (${r.pass} ok, ${r.secs} s)`);
      for (const f of r.fails) console.log('   ' + f);
      if (r.crashed || !r.pass) console.log(r.out.split('\n').slice(-25).map((l) => '   | ' + l).join('\n'));
    } else console.log(`✓ ${name} (${r.pass} ok, ${r.secs} s)`);
  }
  console.log(bad ? `\n${bad} test(ova) palo, ${total} provera prošlo.` : `\nSve prošlo: ${total} provera.`);
  process.exit(bad ? 1 : 0);
})();
