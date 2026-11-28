// Statistical power of the candidate primary endpoints, estimated by
// resampling per-person results of the SYNTHETIC controls (reports/*.json
// written by scripts/eval.mjs). Used once, before pre-registration, to pick
// the primary endpoint. Real data are never used here.
//
// Usage: node scripts/power.mjs [n=45] [reps=4000]

import { readFileSync } from 'node:fs';
import { mulberry32 } from '../src/engine/rectify.js';
import { rankTest, poissonBinomialTail } from './stats.mjs';

const N = Number(process.argv[2] || 45);
const REPS = Number(process.argv[3] || 4000);
const ALPHA = 0.05;
const rng = mulberry32(4242);

const sets = [
  ['Negatif kontrol (sinyal yok) → yanlış alarm oranı', 'reports/negative-control-all.json'],
  ['Seyreltilmiş pozitif (7 olayın 3\'ü yerleştirilmiş)', 'reports/positive-diluted-all.json'],
  ['Pozitif kontrol (7 olayın 7\'si yerleştirilmiş)', 'reports/positive-control-all.json'],
];

console.log(`n = ${N} kişi, ${REPS} yeniden örnekleme, α = ${ALPHA} (tek yönlü)\n`);
console.log('Veri seti'.padEnd(54) + 'sıralama testi   ±60 dk kesin testi   "destekleniyor" oranı');
for (const [label, path] of sets) {
  let people;
  try {
    people = JSON.parse(readFileSync(path, 'utf8')).people;
  } catch {
    console.log(`${label.padEnd(54)}(${path} yok — önce eval çalıştırın)`);
    continue;
  }
  let rankPow = 0;
  let hitPow = 0;
  for (let r = 0; r < REPS; r++) {
    const s = Array.from({ length: N }, () => people[Math.floor(rng() * people.length)]);
    if (rankTest(s.map((x) => x.rankPct)).p < ALPHA) rankPow++;
    const hits = s.filter((x) => x.within60).length;
    if (poissonBinomialTail(s.map((x) => x.chance60), hits) < ALPHA) hitPow++;
  }
  const sup = people.filter((x) => x.supported).length / people.length;
  console.log(
    label.padEnd(54) +
    `${(100 * rankPow / REPS).toFixed(1).padStart(6)}%          ${(100 * hitPow / REPS).toFixed(1).padStart(6)}%              ${(100 * sup).toFixed(1).padStart(5)}%`,
  );
}
