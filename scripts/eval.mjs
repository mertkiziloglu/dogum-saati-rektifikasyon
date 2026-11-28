// Blind evaluation against known birth times.
//
// Usage:
//   node scripts/eval.mjs <dataset.json> [--split holdout|train|all] [--replicates 60] [--limit N]
//
// Dataset format: see docs/TEST_PLANI.md. The engine never sees trueUtc;
// it only receives birth date, place, tz spec and events. The true time is
// used afterwards, for scoring only.

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { basename } from 'node:path';
import { rectify, scoreAgainstTruth } from '../src/engine/rectify.js';
import { utcToLocal, fmtClock } from '../src/engine/time.js';
import { MODEL_VERSION } from '../src/data/model.js';

const args = process.argv.slice(2);
const file = args.find((a) => !a.startsWith('--'));
if (!file) {
  console.error('Kullanım: node scripts/eval.mjs <veri.json> [--split holdout|train|all] [--replicates 60] [--limit N]');
  process.exit(1);
}
const opt = (name, def) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : def;
};
const split = opt('split', 'all');
const replicates = Number(opt('replicates', 60));
const limit = Number(opt('limit', Infinity));

// Fingerprint of the frozen model, so a report can be tied to exact code.
const fingerprint = createHash('sha256')
  .update(readFileSync(new URL('../src/data/model.js', import.meta.url)))
  .update(readFileSync(new URL('../src/engine/rectify.js', import.meta.url)))
  .update(readFileSync(new URL('../src/engine/astro.js', import.meta.url)))
  .digest('hex')
  .slice(0, 16);

const data = JSON.parse(readFileSync(file, 'utf8'));
let people = data.people.filter((p) => split === 'all' || p.split === split);
people = people.slice(0, limit);
if (!people.length) {
  console.error('Seçilen bölümde kişi yok.');
  process.exit(1);
}

console.log(`Model ${MODEL_VERSION} · parmak izi ${fingerprint} · ${basename(file)} · bölüm=${split} · n=${people.length} · tekrar=${replicates}`);
if (data.note) console.log(`Not: ${data.note}`);

const rows = [];
for (const [i, p] of people.entries()) {
  const local = utcToLocal(p.trueUtc, p.tz, p.lon);
  if (local.date !== p.birthDate) {
    console.warn(`  ! ${p.id}: trueUtc yerel tarihe çevrilince ${local.date} oluyor, birthDate ${p.birthDate}. Atlandı.`);
    continue;
  }
  const input = { birthDate: p.birthDate, lat: p.lat, lon: p.lon, tz: p.tz, events: p.events };
  const t0 = Date.now();
  const res = rectify(input, { nullReplicates: replicates });
  const s = scoreAgainstTruth(input, res, local.min);
  rows.push({ id: p.id, s, res, trueMin: local.min });
  console.log(
    `  [${i + 1}/${people.length}] ${p.id.padEnd(22)} gerçek ${fmtClock(local.min)}  tahmin ${fmtClock(res.peaks[0].min)}  ` +
    `hata ${String(Math.round(s.errorMin)).padStart(4)} dk  p=${res.pValue.toFixed(3)}${res.supported ? ' ✓' : '  '}  ` +
    `(${((Date.now() - t0) / 1000).toFixed(1)} sn)`,
  );
}

// ---------- summary ----------

const n = rows.length;
const mean = (f) => rows.reduce((a, r) => a + f(r), 0) / n;
const median = (arr) => {
  const s = [...arr].sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};

// One-sided test: are hits above what chance predicts? Poisson-binomial,
// normal approximation (each person has their own chance probability).
function hitTest(hitFn, chanceFn) {
  const hits = rows.filter(hitFn).length;
  const mu = rows.reduce((a, r) => a + chanceFn(r), 0);
  const v = rows.reduce((a, r) => a + chanceFn(r) * (1 - chanceFn(r)), 0);
  const zz = (hits - 0.5 - mu) / Math.sqrt(Math.max(v, 1e-9));
  const p = 0.5 * erfc(zz / Math.SQRT2);
  return { hits, expected: mu, p };
}
function erfc(x) {
  // Abramowitz–Stegun 7.1.26
  const t = 1 / (1 + 0.3275911 * Math.abs(x));
  const y = t * (0.254829592 + t * (-0.284496736 + t * (1.421413741 + t * (-1.453152027 + t * 1.061405429))));
  const r = y * Math.exp(-x * x);
  return x >= 0 ? r : 2 - r;
}

const dayShare = rows.filter((r) => r.s.trueIsDay).length / n;
const majority = Math.max(dayShare, 1 - dayShare);
const t60 = hitTest((r) => r.s.within60, (r) => r.s.baseline.chance60);
const t30 = hitTest((r) => r.s.within30, (r) => r.s.baseline.chance30);
const t15 = hitTest((r) => r.s.within15, (r) => r.s.baseline.chance15);
const tAsc = hitTest((r) => r.s.ascSignHit, (r) => r.s.baseline.ascSign);
const pct = (x) => `${(100 * x).toFixed(1)}%`;

const lines = [
  `# Değerlendirme raporu`,
  ``,
  `- Veri: \`${basename(file)}\` (bölüm: ${split}, n=${n})`,
  `- Model: ${MODEL_VERSION}, parmak izi \`${fingerprint}\`, sıfır tekrar sayısı: ${replicates}`,
  `- Tarih: ${new Date().toISOString()}`,
  data.note ? `- Not: ${data.note}` : '',
  ``,
  `| Ölçüt | Uygulama | Şans / basit tahmin |`,
  `|---|---|---|`,
  `| Ortalama mutlak hata (en olası saat) | ${mean((r) => r.s.errorMin).toFixed(0)} dk | rastgele: ${mean((r) => r.s.baseline.randomExpErr).toFixed(0)} dk · hep 12:00: ${mean((r) => r.s.baseline.noonErr).toFixed(0)} dk |`,
  `| Medyan mutlak hata | ${median(rows.map((r) => r.s.errorMin)).toFixed(0)} dk | — |`,
  `| ±15 dk içinde | ${t15.hits}/${n} | beklenen ${t15.expected.toFixed(1)} (tek yönlü p=${t15.p.toFixed(3)}) |`,
  `| ±30 dk içinde | ${t30.hits}/${n} | beklenen ${t30.expected.toFixed(1)} (p=${t30.p.toFixed(3)}) |`,
  `| **±60 dk içinde (birincil ölçüt)** | **${t60.hits}/${n}** | **beklenen ${t60.expected.toFixed(1)} (p=${t60.p.toFixed(4)})** |`,
  `| Yükselen burç doğru | ${tAsc.hits}/${n} | beklenen ${tAsc.expected.toFixed(1)} (enleme göre) (p=${tAsc.p.toFixed(3)}) |`,
  `| Gündüz/gece doğru | ${pct(mean((r) => (r.s.sectHit ? 1 : 0)))} | çoğunluk sınıfı: ${pct(majority)} |`,
  `| Gerçek saatin ±60 dk'sındaki olasılık | ${mean((r) => r.s.massNear60).toFixed(3)} | ${mean((r) => r.s.baseline.massNear60).toFixed(3)} |`,
  `| Gerçek saatin sıralama yüzdeliği | ${mean((r) => r.s.rankPct).toFixed(3)} | 0.500 |`,
  `| %50 aralığın kapsaması | ${pct(mean((r) => (r.s.in50 ? 1 : 0)))} | hedef %50 |`,
  `| %80 aralığın kapsaması | ${pct(mean((r) => (r.s.in80 ? 1 : 0)))} | hedef %80 |`,
  `| "Destekleniyor" denen vaka oranı | ${pct(mean((r) => (r.res.supported ? 1 : 0)))} | sinyal yoksa ~%5 |`,
  ``,
];
console.log('\n' + lines.join('\n'));

mkdirSync('reports', { recursive: true });
const out = `reports/${basename(file, '.json')}-${split}.md`;
writeFileSync(out, lines.join('\n') + '\n');
console.log(`Rapor yazıldı: ${out}`);
