// Chooses the posterior temperature on SYNTHETIC data only, before any real
// test. MAP and the support p-value do not depend on the temperature; only
// the width of the distribution (intervals, day/night probability) does.
//
// Why the POSITIVE control: on random events (negative control) the true
// time is independent of the posterior, so interval coverage always equals
// interval width whatever T is — it cannot calibrate anything. The
// intervals are therefore defined as MODEL-CONDITIONAL: "if the model's
// signal is real, the true time is inside the 80% interval 80% of the time".
// Whether the signal is real is answered separately by the null support test.
//
// Rule (pre-registered in docs/TEST_PLANI.md): pick the T whose 80% interval
// coverage on the positive control is closest to 80%; on ties, the larger
// (more cautious) T.
//
// Usage: node scripts/calibrate-temperature.mjs

import { readFileSync } from 'node:fs';
import { rectify } from '../src/engine/rectify.js';
import { utcToLocal } from '../src/engine/time.js';
import { PARAMS } from '../src/data/model.js';

const TEMPS = [0.25, 0.35, 0.5, 0.7, 1, 1.5, 2];
const step = PARAMS.gridStepMin;

function runSet(path) {
  const { people } = JSON.parse(readFileSync(path, 'utf8'));
  return people.map((p) => {
    const input = { birthDate: p.birthDate, lat: p.lat, lon: p.lon, tz: p.tz, events: p.events };
    const r = rectify(input);
    return { z: r.grid.map((c) => c.z), mins: r.grid.map((c) => c.min), trueMin: utcToLocal(p.trueUtc, p.tz, p.lon).min };
  });
}

function coverage(cases, T, level) {
  let hit = 0;
  let width = 0;
  for (const c of cases) {
    const zMax = Math.max(...c.z);
    const w = c.z.map((v) => Math.exp((v - zMax) / T));
    const s = w.reduce((a, b) => a + b, 0);
    const post = w.map((v) => v / s);
    const order = [...post.keys()].sort((a, b) => post[b] - post[a]);
    const keep = new Set();
    let acc = 0;
    for (const i of order) { keep.add(i); acc += post[i]; if (acc >= level) break; }
    const ti = c.mins.findIndex((m) => c.trueMin >= m && c.trueMin < m + step);
    if (keep.has(ti)) hit++;
    width += keep.size / c.z.length;
  }
  return { cov: hit / cases.length, width: width / cases.length };
}

console.log('Pozitif ve negatif kontrol çalıştırılıyor…');
const pos = runSet('data/fixtures/positive-control.json');
const neg = runSet('data/fixtures/negative-control.json');

console.log('\n   T   | pozitif: %50 kaps.  %80 kaps. (genişlik) | negatif: %80 aralık genişliği');
let best = null;
for (const T of TEMPS) {
  const p50 = coverage(pos, T, 0.5);
  const p80 = coverage(pos, T, 0.8);
  const n80 = coverage(neg, T, 0.8);
  console.log(
    `  ${String(T).padEnd(4)} |   ${(100 * p50.cov).toFixed(0).padStart(3)}%       ${(100 * p80.cov).toFixed(0).padStart(3)}%  (günün %${(100 * p80.width).toFixed(0)}'i)` +
    `   |   günün %${(100 * n80.width).toFixed(0)}'i`,
  );
  const gap = Math.abs(p80.cov - 0.8);
  if (best === null || gap < best.gap - 1e-9 || Math.abs(gap - best.gap) < 1e-9) best = { T, gap };
}
console.log(`\nKural gereği seçilen sıcaklık: T = ${best.T}`);
