// Birth-time rectification engine.
//
// For every candidate local time on a grid it computes how strongly the
// dated life events "activate" that chart (transits, solar arcs,
// progressions, profections → see docs/ALGORITMA.md). Raw scores are biased:
// some charts have planets near the angles and score high whatever the
// events are. So every candidate is normalised against its own null
// distribution, obtained by re-scoring the same chart with random event
// dates (same event types and precisions). The posterior is built from
// these z-scores, and the overall result is only called "supported" if the
// real events beat the random-date reruns.

import {
  PLANETS, OUTER, allLongitudes, bodyLongitude, angles, ascFromMc,
  norm360, houseRuler, signIndex, SIGN_RULER,
} from './astro.js';
import { localToUtc, offsetMinutes } from './time.js';
import { EVENT_TYPES, PRECISION, PARAMS, MODEL_VERSION } from '../data/model.js';

const DAY_MS = 86400000;
const YEAR_MS = 365.2422 * DAY_MS;

// ---------- small utilities ----------

export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashString(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

const signed180 = (x) => {
  const n = norm360(x);
  return n > 180 ? n - 360 : n;
};

const W_CONJ = PARAMS.aspects.conj;
const W_OPP = PARAMS.aspects.opp;
const W_SQ = PARAMS.aspects.square;

/**
 * Strongest hard aspect (conjunction / opposition / square) between x and a,
 * as a Gaussian kernel of the distance to exactness. With sigma ≤ ~5° the
 * three windows never overlap, so at most one exp() is evaluated.
 */
function hardK(x, a, sigma) {
  let d = (x - a) % 360;
  if (d < 0) d += 360;
  if (d > 180) d = 360 - d;
  const lim = 4 * sigma;
  let u;
  if (d < lim) {
    u = d / sigma;
    return W_CONJ * Math.exp(-0.5 * u * u);
  }
  if (180 - d < lim) {
    u = (180 - d) / sigma;
    return W_OPP * Math.exp(-0.5 * u * u);
  }
  const q = d > 90 ? d - 90 : 90 - d;
  if (q < lim) {
    u = q / sigma;
    return W_SQ * Math.exp(-0.5 * u * u);
  }
  return 0;
}

const pad = (n) => String(n).padStart(2, '0');
const isoDate = (d) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;

// ---------- input validation ----------

export function validateInput(input) {
  const errors = [];
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.birthDate || '')) errors.push('Doğum tarihi eksik.');
  if (!Number.isFinite(input.lat) || Math.abs(input.lat) > 66) {
    errors.push('Enlem -66 ile 66 arasında olmalı (kutup bölgesi desteklenmiyor).');
  }
  if (!Number.isFinite(input.lon) || Math.abs(input.lon) > 180) errors.push('Boylam geçersiz.');
  const evs = input.events || [];
  if (evs.length < 3) errors.push('En az 3 olay girin (5–10 önerilir).');
  for (const [i, e] of evs.entries()) {
    if (!EVENT_TYPES[e.type]) errors.push(`${i + 1}. olayın türü geçersiz.`);
    if (!PRECISION[e.precision]) errors.push(`${i + 1}. olayın kesinliği geçersiz.`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(e.date || '')) errors.push(`${i + 1}. olayın tarihi eksik.`);
    else if (input.birthDate && e.date <= input.birthDate) {
      errors.push(`${i + 1}. olay doğumdan sonra olmalı.`);
    }
  }
  return errors;
}

// ---------- event sampling ----------

/** Dates (UTC noon) that represent an event, depending on how precise it is. */
function sampleDates(ev) {
  const [y, m, d] = ev.date.split('-').map(Number);
  if (ev.precision === 'day') return [new Date(Date.UTC(y, m - 1, d, 12))];
  if (ev.precision === 'month') {
    return [1, 6, 11, 16, 21, 26].map((dd) => new Date(Date.UTC(y, m - 1, dd, 12)));
  }
  return Array.from({ length: 12 }, (_, i) => new Date(Date.UTC(y, i, 15, 12)));
}

/** Candidate-independent astronomy for one event (computed once per event). */
function prepareEvent(ev, birthRefMs, natalSunRef) {
  const samples = sampleDates(ev).map((date) => {
    const tr = {};
    for (const p of OUTER) tr[p] = bodyLongitude(p, date);
    const ageYears = Math.max(0, (date.getTime() - birthRefMs) / YEAR_MS);
    const progMs = birthRefMs + ageYears * DAY_MS; // secondary progression: 1 day = 1 year
    const arc = signed180(bodyLongitude('Sun', new Date(progMs)) - natalSunRef);
    const m0 = bodyLongitude('Moon', new Date(progMs));
    const m1 = bodyLongitude('Moon', new Date(progMs + DAY_MS));
    return {
      tr,
      trArr: Float64Array.from(OUTER, (p) => tr[p]),
      arc,
      pMoonBase: m0,
      pMoonSpeed: signed180(m1 - m0) / 1440, // deg per minute of birth-time shift
      prof: Math.floor(ageYears) % 12,
    };
  });
  return { type: ev.type, weight: PRECISION[ev.precision].weight, samples };
}

/** Same event type and precision, random date within [loMs, hiMs]. */
function randomEvent(ev, rng, loMs, hiMs) {
  const d = new Date(loMs + rng() * (hiMs - loMs));
  return { type: ev.type, precision: ev.precision, date: isoDate(d) };
}

// ---------- candidate grid ----------

function buildCandidates(input, birthRefMs) {
  const step = PARAMS.gridStepMin;
  const start = Math.max(0, input.window?.startMin ?? 0);
  const end = Math.min(1440, input.window?.endMin ?? 1440);
  const mins = [];
  for (let m = start; m < end; m += step) mins.push(m);

  const utcs = mins.map((m) => localToUtc(input.birthDate, m, input.tz, input.lon));

  // Natal planets: sample hourly and interpolate (the Moon moves ~0.5°/hour,
  // linear interpolation error is far below anything that matters here).
  const t0 = utcs[0].getTime() - 3600000;
  const t1 = utcs[utcs.length - 1].getTime() + 3600000;
  const knots = [];
  for (let t = t0; t <= t1 + 3600000; t += 3600000) {
    knots.push({ t, lon: allLongitudes(new Date(t)) });
  }
  const natalAt = (ms) => {
    const i = Math.min(knots.length - 2, Math.max(0, Math.floor((ms - t0) / 3600000)));
    const a = knots[i];
    const b = knots[i + 1];
    const f = (ms - a.t) / (b.t - a.t);
    const out = {};
    for (const p of PLANETS) out[p] = norm360(a.lon[p] + f * signed180(b.lon[p] - a.lon[p]));
    return out;
  };

  return mins.map((m, i) => {
    const utc = utcs[i];
    const ang = angles(utc, input.lat, input.lon);
    const natal = natalAt(utc.getTime());
    const rulers = {};
    for (let h = 1; h <= 12; h++) rulers[h] = houseRuler(h, ang.asc);
    // Sun above the horizon ⇔ Sun lies in the half of the ecliptic from DSC through MC to ASC.
    const isDay = norm360(natal.Sun - ang.asc) > 180;
    return {
      lots: lotsFor(ang.asc, natal, isDay),
      min: m, utcMs: utc.getTime(), asc: ang.asc, mc: ang.mc, eps: ang.eps,
      ascSign: signIndex(ang.asc),
      natal, natalArr: Float64Array.from(PLANETS, (p) => natal[p]),
      rulers, isDay, sigCache: {},
    };
  });
}

/**
 * Traditional Lots (Hellenistic), each = ASC + A − B, reversed by night where
 * the tradition reverses it. They move with the ascendant like the angles do.
 */
function lotsFor(asc, n, isDay) {
  const lot = (a, b) => norm360(asc + a - b);
  return {
    fortune: isDay ? lot(n.Moon, n.Sun) : lot(n.Sun, n.Moon),
    spirit: isDay ? lot(n.Sun, n.Moon) : lot(n.Moon, n.Sun),
    marriage: lot(n.Venus, n.Saturn),
    children: isDay ? lot(n.Saturn, n.Jupiter) : lot(n.Jupiter, n.Saturn),
    father: isDay ? lot(n.Saturn, n.Sun) : lot(n.Sun, n.Saturn),
    mother: isDay ? lot(n.Moon, n.Venus) : lot(n.Venus, n.Moon),
  };
}

const ANGULAR = new Set([1, 4, 7, 10]);

const PLANET_INDEX = Object.fromEntries(PLANETS.map((p, i) => [p, i]));
const MOON_I = PLANET_INDEX.Moon;
const OUTER_W = OUTER.map((p) => PARAMS.transit.planets[p]);
const OUTER_I = OUTER.map((p) => PLANET_INDEX[p]);

/**
 * Per candidate and event type: multiplier per planet (1 or 1 + bonus) and
 * the set of significator planets. A planet is a significator if the event
 * type names it, or if it rules one of the event's houses in THIS candidate
 * chart (whole-sign houses, so rulers change with the ascendant sign).
 */
function significators(cand, type) {
  const hit = cand.sigCache[type];
  if (hit) return hit;
  const T = EVENT_TYPES[type];
  const set = new Set(T.planets);
  for (const h of T.houses) set.add(cand.rulers[h]);
  const bonus = new Float64Array(PLANETS.length);
  for (let i = 0; i < PLANETS.length; i++) {
    bonus[i] = set.has(PLANETS[i]) ? 1 + PARAMS.significatorBonus : 1;
  }
  // v2: event-specific sensitive points = cusps of the event's non-angular
  // houses (equal houses from the ASC) + the event's Lots.
  const points = [];
  for (const h of T.houses) if (!ANGULAR.has(h)) points.push(norm360(cand.asc + 30 * (h - 1)));
  for (const l of T.lots || []) points.push(cand.lots[l]);
  const sigIdx = PLANETS.map((p, i) => (set.has(p) ? i : -1)).filter((i) => i >= 0);
  const out = { set, bonus, points: Float64Array.from(points), sigIdx: Int32Array.from(sigIdx) };
  cand.sigCache[type] = out;
  return out;
}

// ---------- scoring ----------

function scoreSample(cand, type, smp, lat, birthRefMs) {
  const T = EVENT_TYPES[type];
  const P = PARAMS;
  const { set, bonus, points, sigIdx } = significators(cand, type);
  const asc = cand.asc;
  const mc = cand.mc;
  const axA = T.axis.asc;
  const axM = T.axis.mc;
  const natal = cand.natalArr;
  const nP = natal.length;

  // 1) Outer-planet transits to natal ASC/DSC and MC/IC.
  let tr = 0;
  const st = P.transit.sigma;
  for (let k = 0; k < OUTER_I.length; k++) {
    const x = smp.trArr[k];
    tr += OUTER_W[k] * bonus[OUTER_I[k]] * (axA * hardK(x, asc, st) + axM * hardK(x, mc, st));
  }

  // 2) Solar arc: directed angles to natal planets, directed planets to natal angles.
  let sa = 0;
  const ss = P.solarArc.sigma;
  const arc = smp.arc;
  const dAsc = asc + arc;
  const dMc = mc + arc;
  for (let i = 0; i < nP; i++) {
    const n = natal[i];
    const dq = n + arc;
    sa += bonus[i] * (
      axA * (hardK(dAsc, n, ss) + hardK(dq, asc, ss)) +
      axM * (hardK(dMc, n, ss) + hardK(dq, mc, ss))
    );
  }
  sa *= 0.5; // 4 terms per planet vs 2 for transits

  // 3) Secondary progressions: progressed Moon to natal angles,
  //    progressed ASC (from solar-arc MC) to natal planets.
  const sp = P.progressed.sigma;
  const pm = smp.pMoonBase + smp.pMoonSpeed * ((cand.utcMs - birthRefMs) / 60000);
  let pr = bonus[MOON_I] * (axA * hardK(pm, asc, sp) + axM * hardK(pm, mc, sp));
  const pAsc = ascFromMc(dMc, cand.eps, lat);
  let prA = 0;
  for (let i = 0; i < nP; i++) prA += bonus[i] * hardK(pAsc, natal[i], sp);
  pr += 0.5 * axA * prA;

  // 4) Annual profection: is the lord of the year a significator of the event?
  const lord = SIGN_RULER[(cand.ascSign + smp.prof) % 12];
  const pf = set.has(lord) ? 1 : 0;

  // 5) v2: transits and solar-arc-directed significators to the event's own points.
  let pt = 0;
  if (points.length) {
    for (let q = 0; q < points.length; q++) {
      const x0 = points[q];
      for (let k = 0; k < OUTER_I.length; k++) pt += OUTER_W[k] * bonus[OUTER_I[k]] * hardK(smp.trArr[k], x0, st);
      for (let j = 0; j < sigIdx.length; j++) pt += 2 * hardK(natal[sigIdx[j]] + arc, x0, ss);
    }
    pt /= points.length;
  }

  return P.transit.weight * tr + P.solarArc.weight * sa + P.progressed.weight * pr + P.profection.weight * pf
    + P.points.weight * pt;
}

function eventScore(cand, pe, lat, birthRefMs) {
  let s = 0;
  for (const smp of pe.samples) s += scoreSample(cand, pe.type, smp, lat, birthRefMs);
  return s / pe.samples.length;
}

/** Total log-likelihood per candidate for a set of prepared events. */
function totals(cands, prepared, lat, birthRefMs) {
  const eps = PARAMS.epsilon;
  const out = new Float64Array(cands.length);
  for (let i = 0; i < cands.length; i++) {
    let t = 0;
    for (const pe of prepared) t += pe.weight * Math.log(eps + eventScore(cands[i], pe, lat, birthRefMs));
    out[i] = t;
  }
  return out;
}

// ---------- posterior summaries ----------

function hpdSegments(cands, post, level) {
  const order = [...post.keys()].sort((a, b) => post[b] - post[a]);
  const keep = new Set();
  let acc = 0;
  for (const i of order) {
    keep.add(i);
    acc += post[i];
    if (acc >= level) break;
  }
  const segs = [];
  let cur = null;
  for (let i = 0; i < cands.length; i++) {
    if (keep.has(i)) {
      if (!cur) cur = { startMin: cands[i].min, endMin: cands[i].min + PARAMS.gridStepMin };
      else cur.endMin = cands[i].min + PARAMS.gridStepMin;
    } else if (cur) {
      segs.push(cur);
      cur = null;
    }
  }
  if (cur) segs.push(cur);
  return segs;
}

function topPeaks(cands, post, n) {
  const order = [...post.keys()].sort((a, b) => post[b] - post[a]);
  const peaks = [];
  for (const i of order) {
    if (peaks.length >= n) break;
    if (peaks.some((p) => Math.abs(cands[p].min - cands[i].min) < PARAMS.peakSeparationMin)) continue;
    peaks.push(i);
  }
  return peaks.map((i) => {
    let mass = 0;
    for (let j = 0; j < cands.length; j++) {
      if (Math.abs(cands[j].min - cands[i].min) <= 20) mass += post[j];
    }
    return { index: i, min: cands[i].min, asc: cands[i].asc, mc: cands[i].mc, isDay: cands[i].isDay, mass };
  });
}

// ---------- main entry ----------

/**
 * @param {object} input { birthDate, lat, lon, tz, window?, events:[{type,date,precision}], seed? }
 * @param {object} [opts] { onProgress?: (fraction) => void, nullReplicates?: number }
 */
export function rectify(input, opts = {}) {
  const errors = validateInput(input);
  if (errors.length) throw new Error(errors.join(' '));
  const K = opts.nullReplicates ?? PARAMS.nullReplicates;
  const progress = opts.onProgress || (() => {});

  const midMin = ((input.window?.startMin ?? 0) + (input.window?.endMin ?? 1440)) / 2;
  const birthRefMs = localToUtc(input.birthDate, Math.round(midMin), input.tz, input.lon).getTime();
  const natalSunRef = bodyLongitude('Sun', new Date(birthRefMs));

  const cands = buildCandidates(input, birthRefMs);
  const prepared = input.events.map((e) => prepareEvent(e, birthRefMs, natalSunRef));
  const real = totals(cands, prepared, input.lat, birthRefMs);
  progress(1 / (K + 1));

  // Null reruns: same chart, same event types/precisions, random dates.
  // The seed and the order in which random dates are drawn both follow a
  // canonical event order (date, type, precision), so the same events give
  // the same result whatever order they were typed in.
  const canon = input.events
    .map((e, i) => i)
    .sort((a, b) => {
      const x = input.events[a];
      const y = input.events[b];
      return x.date.localeCompare(y.date) || x.type.localeCompare(y.type)
        || x.precision.localeCompare(y.precision) || a - b;
    });
  const canonEvents = canon.map((i) => {
    const { type, date, precision } = input.events[i];
    return { type, date, precision };
  });
  const seed = input.seed ?? hashString(JSON.stringify([input.birthDate, input.lat, input.lon, canonEvents]));
  const rng = mulberry32(seed);
  // Random dates are drawn from the span of the person's real events (±1
  // year, never before age 1), so null events live at comparable ages:
  // solar arcs and profections depend on age.
  const evMs = input.events.map((e) => Date.parse(`${e.date}T12:00:00Z`));
  const loMs = Math.max(birthRefMs + YEAR_MS, Math.min(...evMs) - YEAR_MS);
  const hiMs = Math.max(Math.max(...evMs) + YEAR_MS, loMs + 2 * YEAR_MS);
  const nulls = [];
  const nullPrepared = [];
  for (let k = 0; k < K; k++) {
    const evs = new Array(input.events.length);
    for (const i of canon) evs[i] = randomEvent(input.events[i], rng, loMs, hiMs);
    const prep = evs.map((e) => prepareEvent(e, birthRefMs, natalSunRef));
    nullPrepared.push(prep);
    nulls.push(totals(cands, prep, input.lat, birthRefMs));
    progress((k + 2) / (K + 1));
  }

  // Per-candidate null mean / sd, z-scores.
  const n = cands.length;
  const S1 = new Float64Array(n);
  const S2 = new Float64Array(n);
  for (const t of nulls) for (let i = 0; i < n; i++) { S1[i] += t[i]; S2[i] += t[i] * t[i]; }
  const z = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const mu = S1[i] / K;
    const sd = Math.sqrt(Math.max(S2[i] / K - mu * mu, 1e-9));
    z[i] = (real[i] - mu) / sd;
  }

  // Posterior ∝ exp(z / T).
  const T = PARAMS.temperature;
  const zMax = Math.max(...z);
  const w = Array.from(z, (v) => Math.exp((v - zMax) / T));
  const wSum = w.reduce((a, b) => a + b, 0);
  const post = w.map((v) => v / wSum);

  // Support test: does the best real z beat the best z of each null rerun
  // (each null standardised against the other K-1 nulls)?
  const realMax = zMax;
  let exceed = 0;
  const nullMax = [];
  for (let k = 0; k < K; k++) {
    let m = -Infinity;
    const t = nulls[k];
    for (let i = 0; i < n; i++) {
      const mu = (S1[i] - t[i]) / (K - 1);
      const sd = Math.sqrt(Math.max((S2[i] - t[i] * t[i]) / (K - 1) - mu * mu, 1e-9));
      const zz = (t[i] - mu) / sd;
      if (zz > m) m = zz;
    }
    nullMax.push(m);
    if (m >= realMax) exceed++;
  }
  const pValue = (1 + exceed) / (K + 1);

  const pDay = post.reduce((a, p, i) => a + (cands[i].isDay ? p : 0), 0);
  const peaks = topPeaks(cands, post, 3);
  const mapIdx = peaks[0].index;

  // Per-event contribution at the best candidate: real score vs. null mean.
  const mapCand = cands[mapIdx];
  const perEvent = prepared.map((pe, j) => {
    const realS = eventScore(mapCand, pe, input.lat, birthRefMs);
    let nullS = 0;
    for (const prep of nullPrepared) nullS += eventScore(mapCand, prep[j], input.lat, birthRefMs);
    return { ...input.events[j], score: realS, nullMean: nullS / K };
  });

  const offsets = [...new Set(cands.map((c) => offsetMinutes(input.birthDate, c.min, input.tz, input.lon)))];

  return {
    modelVersion: MODEL_VERSION,
    grid: cands.map((c, i) => ({
      min: c.min, asc: c.asc, mc: c.mc, isDay: c.isDay, z: z[i], p: post[i],
    })),
    peaks,
    hpd50: hpdSegments(cands, post, 0.5),
    hpd80: hpdSegments(cands, post, 0.8),
    pDay,
    pValue,
    supported: pValue < PARAMS.supportAlpha,
    realMaxZ: realMax,
    nullMaxZ: nullMax,
    perEvent,
    offsetsUsed: offsets,
    replicates: K,
  };
}

/**
 * Compare a result with a known true time (test mode / evaluation).
 * trueMin = true local clock time in minutes after midnight.
 */
export function scoreAgainstTruth(input, result, trueMin) {
  const g = result.grid;
  const step = PARAMS.gridStepMin;
  const map = result.peaks[0];
  const err = Math.abs(map.min - trueMin);
  const trueAng = angles(localToUtc(input.birthDate, trueMin, input.tz, input.lon), input.lat, input.lon);
  const trueSign = signIndex(trueAng.asc);
  const trueNatalSun = bodyLongitude('Sun', localToUtc(input.birthDate, trueMin, input.tz, input.lon));
  const trueIsDay = norm360(trueNatalSun - trueAng.asc) > 180;

  const lo = g[0].min;
  const hi = g[g.length - 1].min + step;
  const outsideWindow = trueMin < lo || trueMin >= hi;

  let massNear60 = 0;
  for (const c of g) if (Math.abs(c.min + step / 2 - trueMin) <= 60) massNear60 += c.p;
  // Grid cell that contains the true time (clamped to the window).
  const cell = Math.min(g.length - 1, Math.max(0, Math.floor((trueMin - lo) / step)));
  const pAtTruth = g[cell].p;
  // Mid-rank percentile of the truth cell: exactly 0.5 on average when the
  // posterior carries no information about the true time.
  const below = g.filter((c) => c.p < pAtTruth).length;
  const ties = g.filter((c) => c.p === pAtTruth).length;
  const rankPct = (below + ties / 2) / g.length;
  const inSegs = (segs) => segs.some((s) => trueMin >= s.startMin && trueMin < s.endMin);

  // Chance baselines on the same window and metric.
  const len = hi - lo;
  const t = Math.min(hi, Math.max(lo, trueMin));
  const randomExpErr = ((t - lo) ** 2 + (hi - t) ** 2) / (2 * len);
  const chanceWithin = (k) => Math.max(0, Math.min(hi, trueMin + k) - Math.max(lo, trueMin - k)) / len;
  const ascBase = g.filter((c) => signIndex(c.asc) === trueSign).length / g.length;

  return {
    outsideWindow,
    errorMin: err,
    within15: err <= 15, within30: err <= 30, within60: err <= 60,
    ascSignHit: signIndex(map.asc) === trueSign,
    sectHit: (result.pDay > 0.5) === trueIsDay,
    trueIsDay,
    in50: inSegs(result.hpd50),
    in80: inSegs(result.hpd80),
    massNear60,
    rankPct,
    baseline: {
      randomExpErr,
      noonErr: Math.abs(720 - trueMin),
      chance15: chanceWithin(15), chance30: chanceWithin(30), chance60: chanceWithin(60),
      ascSign: ascBase,
      massNear60: chanceWithin(60),
    },
  };
}
