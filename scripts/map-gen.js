// Pravi data/mapa.js (obrisi kopna i granica za mapu trka). Pokreće se ručno, ne u CI-ju.
// Granica Srbija–Kosovo se ne crta.
const topo = require('topojson-client');
const fs = require('fs');
const W = require('world-atlas/countries-50m.json');
const S = 2048; // mercator world = S x S units
const proj = ([lon, lat]) => { lat = Math.max(-80, Math.min(84, lat)); const x = (lon + 180) / 360 * S; const y = (1 - Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360)) / Math.PI) / 2 * S; return [x, y]; };
function dp(pts, eps) { if (pts.length < 3) return pts; const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1; const st = [[0, pts.length - 1]]; while (st.length) { const [a, b] = st.pop(); let m = -1, md = 0; const [x1, y1] = pts[a], [x2, y2] = pts[b]; const dx = x2 - x1, dy = y2 - y1, L = Math.hypot(dx, dy) || 1e-9; for (let i = a + 1; i < b; i++) { const d = Math.abs(dy * pts[i][0] - dx * pts[i][1] + x2 * y1 - y2 * x1) / L; if (d > md) { md = d; m = i; } } if (md > eps && m > 0) { keep[m] = 1; st.push([a, m], [m, b]); } } return pts.filter((_, i) => keep[i]); }
const Q = 4; // 1/8 unit precision
function encLo(lines, closed, eps, minArea) { return enc(lines, closed, eps, minArea, true); }
function enc(lines, closed, eps0, minArea0, flat) {
  let out = '';
  for (const line of lines) {
    const eu = line.some(([lo, la]) => lo > -25 && lo < 45 && la > 34 && la < 72);
    const eps = eu && !flat ? eps0 * 0.35 : eps0, minArea = eu && !flat ? minArea0 * 0.1 : minArea0;
    let off = 0, prev = null; const un = line.map(([lo, la]) => { if (prev !== null) { if (lo + off - prev < -180) off += 360; else if (lo + off - prev > 180) off -= 360; } prev = lo + off; return [lo + off, la]; });
    // bez skoka preko 180. meridijana (inače vodoravna crta preko cele mape)
    let p0 = un.map(proj); let p; if (closed) { const m = p0.length >> 1; p = dp(p0.slice(0, m + 1), eps).concat(dp(p0.slice(m), eps).slice(1)); } else p = dp(p0, eps);
    if (closed) { let a = 0; for (let i = 0; i < p.length; i++) { const [x1, y1] = p[i], [x2, y2] = p[(i + 1) % p.length]; a += x1 * y2 - x2 * y1; } if (Math.abs(a / 2) < minArea || p.length < 4) continue; }
    if (p.length < 2) continue;
    let px = 0, py = 0, s = '';
    p.forEach(([x, y], i) => { const X = Math.round(x * Q), Y = Math.round(y * Q); if (i === 0) { s += 'M' + X + ' ' + Y; } else { const dx = X - px, dy = Y - py; if (!dx && !dy) return; s += (i === 1 ? 'l' : ' ') + dx + ' ' + dy; } px = X; py = Y; });
    out += s + (closed ? 'z' : '');
  }
  return out.replace(/ -/g, '-');
}
const land = topo.merge(W, W.objects.countries.geometries);
const rings = land.coordinates.flat();
const nm = (g) => g.properties.name; const ksr = (a, b) => (nm(a) === 'Kosovo' && nm(b) === 'Serbia') || (nm(b) === 'Kosovo' && nm(a) === 'Serbia');
const borders = topo.mesh(W, W.objects.countries, (a, b) => a !== b && !ksr(a, b)).coordinates;
const eps = 0.8;
const L = enc(rings, true, eps, eps * eps * 3), B = enc(borders, false, eps * 1.3, 0);
// gruba verzija za prikaz sveta/kontinenta (brže crtanje)
const L2 = encLo(rings, true, 4, 60), B2 = encLo(borders, false, 5, 0);
const out = require('path').join(__dirname, '..', 'data', 'mapa.js');
fs.writeFileSync(out, `// Obrisi kopna i granica za mapu trka (Natural Earth 1:50m, javno dobro), Mercator, svet = ${S}×${S} jedinica ×${Q}.\n// Generiše \`node scripts/map-gen.js\` (npm i world-atlas topojson-client) — ne menjaj ručno.\nconst MAP_S = ${S}, MAP_Q = ${Q};\nconst MAP_LAND = ${JSON.stringify(L)};\nconst MAP_BORDERS = ${JSON.stringify(B)};\nconst MAP_LAND_LO = ${JSON.stringify(L2)};\nconst MAP_BORDERS_LO = ${JSON.stringify(B2)};\n`);
console.log('mapa.js', L.length + B.length, L2.length + B2.length);
