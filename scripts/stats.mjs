// Small, dependency-free statistics used by the evaluation scripts.

/**
 * Exact upper tail P(X >= k) of a Poisson-binomial variable: the number of
 * successes among independent trials with (possibly different) success
 * probabilities `probs`. Dynamic programming, O(n^2).
 */
export function poissonBinomialTail(probs, k) {
  let dist = [1];
  for (const p of probs) {
    const next = new Array(dist.length + 1).fill(0);
    for (let j = 0; j < dist.length; j++) {
      next[j] += dist[j] * (1 - p);
      next[j + 1] += dist[j] * p;
    }
    dist = next;
  }
  let tail = 0;
  for (let j = k; j < dist.length; j++) tail += dist[j];
  return Math.min(1, tail);
}

/** Complementary error function (Abramowitz–Stegun 7.1.26, |error| < 1.5e-7). */
export function erfc(x) {
  const t = 1 / (1 + 0.3275911 * Math.abs(x));
  const y = t * (0.254829592 + t * (-0.284496736 + t * (1.421413741 + t * (-1.453152027 + t * 1.061405429))));
  const r = y * Math.exp(-x * x);
  return x >= 0 ? r : 2 - r;
}

/**
 * One-sided test that the mean rank percentile exceeds 0.5.
 * Under H0 (posterior carries no information about the true time) each
 * mid-rank percentile is ~Uniform(0,1): mean 0.5, variance 1/12. The mean of
 * n such values is very close to normal already for n ≥ 10 (Irwin–Hall).
 */
export function rankTest(ranks) {
  const n = ranks.length;
  const mean = ranks.reduce((a, b) => a + b, 0) / n;
  const z = (mean - 0.5) * Math.sqrt(12 * n);
  return { mean, z, p: 0.5 * erfc(z / Math.SQRT2) };
}
