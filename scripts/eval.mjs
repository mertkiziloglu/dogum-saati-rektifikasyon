// Blind evaluation against known birth times.
//
// Usage:
//   node scripts/eval.mjs <dataset.json> [--split holdout|train|all] [--replicates 200] [--limit N]
//
// Dataset format: see docs/TEST_PLANI.md. The engine never sees trueUtc;
// it only receives birth date, place, tz spec and events. The true time is
// used afterwards, for scoring only.
//
// Writes reports/<dataset>-<split>.md (summary) and .json (per person).

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { basename } from 'node:path';
import { rectify, scoreAgainstTruth } from '../src/engine/rectify.js';
import { utcToLocal, fmtClock } from '../src/engine/time.js';
import { MODEL_VERSION, PARAMS } from '../src/data/model.js';
import { rankTest, poissonBinomialTail } from './stats.mjs';

const args = process.argv.slice(2);
const file = args.find((a) => !a.startsWith('--') && !/^\d+$/.test(a) && !['holdout', 'train', 'all'].includes(a));
if (!file) {
  console.error('Kullanım: node scripts/eval.mjs <veri.json> [--split holdout|train|all] [--replicates 200] [--limit N]');
  process.exit(1);
}
const opt = (name, def) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : def;
};
const split = opt('split', 'all');
const replicates = Number(opt('replicates', PARAMS.nullReplicates));
const limit = Number(opt('limit', Infinity));

// Fingerprint of everything the pre-registration freezes (docs/TEST_PLANI.md §2).
const FROZEN = [
  '../src/data/model.js',
  '../src/engine/rectify.js',
  '../src/engine/astro.js',
  '../src/engine/time.js',
  '../package-lock.json',
  './eval.mjs',
  './stats.mjs',
];
const h = createHash('sha256');
for (const f of FROZEN) h.update(readFileSync(new URL(f, import.meta.url)));
const fingerprint = h.digest('hex').slice(0, 16);
const env = `Node ${process.versions.node}, ICU tzdata ${process.versions.tz || 'bilinmiyor'}`;

const data = JSON.parse(readFileSync(file, 'utf8'));
let people = data.people.filter((p) => split === 'all' || p.split === split);
people = people.slice(0, limit);
if (!people.length) {
  console.error('Seçilen bölümde kişi yok.');
  process.exit(1);
}

console.log(`Model ${MODEL_VERSION} · parmak izi ${fingerprint} · ${env}`);
console.log(`${basename(file)} · bölüm=${split} · n=${people.length} · tekrar=${replicates}`);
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
    `  [${i + 1}/${people.length}] ${p.id.padEnd(24)} gerçek ${fmtClock(local.min)}  tahmin ${fmtClock(res.peaks[0].min)}  ` +
    `hata ${String(Math.round(s.errorMin)).padStart(4)} dk  sıra ${s.rankPct.toFixed(2)}  p=${res.pValue.toFixed(3)}${res.supported ? ' ✓' : '  '}  ` +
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
const hitTest = (hitFn, chanceFn) => {
  const hits = rows.filter(hitFn).length;
  const probs = rows.map(chanceFn);
  return { hits, expected: probs.reduce((a, b) => a + b, 0), p: poissonBinomialTail(probs, hits) };
};

const dayShare = rows.filter((r) => r.s.trueIsDay).length / n;
const majority = Math.max(dayShare, 1 - dayShare);
const rank = rankTest(rows.map((r) => r.s.rankPct));
const t60 = hitTest((r) => r.s.within60, (r) => r.s.baseline.chance60);
const t30 = hitTest((r) => r.s.within30, (r) => r.s.baseline.chance30);
const t15 = hitTest((r) => r.s.within15, (r) => r.s.baseline.chance15);
const tAsc = hitTest((r) => r.s.ascSignHit, (r) => r.s.baseline.ascSign);
const pct = (x) => `${(100 * x).toFixed(1)}%`;
const fp = (p) => (p < 0.0001 ? '<0.0001' : p.toFixed(4));

const lines = [
  `# Değerlendirme raporu`,
  ``,
  `- Veri: \`${basename(file)}\` (bölüm: ${split}, n=${n})`,
  `- Model: ${MODEL_VERSION}, parmak izi \`${fingerprint}\`, sıfır tekrar sayısı: ${replicates}`,
  `- Ortam: ${env}`,
  `- Tarih: ${new Date().toISOString()}`,
  ...(data.note ? [`- Not: ${data.note}`] : []),
  ``,
  `| Ölçüt | Uygulama | Şans / basit tahmin |`,
  `|---|---|---|`,
  `| **Gerçek saatin sıralama yüzdeliği (birincil ölçüt)** | **${rank.mean.toFixed(3)}** | **0.500 (tek yönlü p=${fp(rank.p)})** |`,
  `| ±60 dk içinde (ikincil) | ${t60.hits}/${n} | beklenen ${t60.expected.toFixed(1)} (kesin tek yönlü p=${fp(t60.p)}) |`,
  `| ±30 dk içinde | ${t30.hits}/${n} | beklenen ${t30.expected.toFixed(1)} (p=${fp(t30.p)}) |`,
  `| ±15 dk içinde | ${t15.hits}/${n} | beklenen ${t15.expected.toFixed(1)} (p=${fp(t15.p)}) |`,
  `| Ortalama mutlak hata (en olası saat) | ${mean((r) => r.s.errorMin).toFixed(0)} dk | rastgele: ${mean((r) => r.s.baseline.randomExpErr).toFixed(0)} dk · hep 12:00: ${mean((r) => r.s.baseline.noonErr).toFixed(0)} dk |`,
  `| Medyan mutlak hata | ${median(rows.map((r) => r.s.errorMin)).toFixed(0)} dk | — |`,
  `| Yükselen burç doğru | ${tAsc.hits}/${n} | beklenen ${tAsc.expected.toFixed(1)}, enleme göre (p=${fp(tAsc.p)}) |`,
  `| Gündüz/gece doğru | ${pct(mean((r) => (r.s.sectHit ? 1 : 0)))} | çoğunluk sınıfı: ${pct(majority)} |`,
  `| Gerçek saatin ±60 dk'sındaki olasılık | ${mean((r) => r.s.massNear60).toFixed(3)} | ${mean((r) => r.s.baseline.massNear60).toFixed(3)} |`,
  `| %50 aralığın kapsaması | ${pct(mean((r) => (r.s.in50 ? 1 : 0)))} | hedef %50 (model koşullu) |`,
  `| %80 aralığın kapsaması | ${pct(mean((r) => (r.s.in80 ? 1 : 0)))} | hedef %80 (model koşullu) |`,
  `| "Destekleniyor" denen vaka oranı | ${pct(mean((r) => (r.res.supported ? 1 : 0)))} | sinyal yoksa ≤%5 |`,
  ``,
];
console.log('\n' + lines.join('\n'));

mkdirSync('reports', { recursive: true });
const stem = `reports/${basename(file, '.json')}-${split}`;
writeFileSync(`${stem}.md`, lines.join('\n') + '\n');
writeFileSync(`${stem}.json`, JSON.stringify({
  dataset: basename(file), split, n, modelVersion: MODEL_VERSION, fingerprint, env, replicates,
  people: rows.map((r) => ({
    id: r.id,
    trueMin: r.trueMin,
    mapMin: r.res.peaks[0].min,
    errorMin: r.s.errorMin,
    rankPct: r.s.rankPct,
    within15: r.s.within15, within30: r.s.within30, within60: r.s.within60,
    chance15: r.s.baseline.chance15, chance30: r.s.baseline.chance30, chance60: r.s.baseline.chance60,
    ascSignHit: r.s.ascSignHit, ascBase: r.s.baseline.ascSign,
    sectHit: r.s.sectHit, trueIsDay: r.s.trueIsDay,
    in50: r.s.in50, in80: r.s.in80,
    massNear60: r.s.massNear60,
    pValue: r.res.pValue, supported: r.res.supported,
  })),
}, null, 1));
console.log(`Rapor yazıldı: ${stem}.md ve ${stem}.json`);
