// Generates SYNTHETIC test fixtures. These are pipeline checks, NOT evidence
// about astrology:
//
//  negative-control.json  random events → the engine must NOT find the
//                         true time more often than chance and should call
//                         ~5% of cases "supported" (false-positive rate).
//  positive-control.json  events planted on dates when, in the TRUE chart,
//                         an outer planet transits or a solar arc hits an
//                         angle → the engine must recover the time. This
//                         proves the machinery can detect a signal when one
//                         exists by construction. It says nothing about
//                         whether real lives contain such a signal.
//
// Usage: node scripts/make-fixtures.mjs [count=100]

import { writeFileSync, mkdirSync } from 'node:fs';
import { CITIES } from '../src/data/cities.js';
import { EVENT_TYPES } from '../src/data/model.js';
import { mulberry32 } from '../src/engine/rectify.js';
import { localToUtc } from '../src/engine/time.js';
import { angles, bodyLongitude, allLongitudes, angDist, OUTER, PLANETS } from '../src/engine/astro.js';

const N = Number(process.argv[2] || 100);
const TYPES = Object.keys(EVENT_TYPES);
const YEAR_MS = 365.2422 * 86400000;
const pad = (n) => String(n).padStart(2, '0');
const iso = (d) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
const pick = (rng, arr) => arr[Math.floor(rng() * arr.length)];

function basePerson(rng, i, kind) {
  const city = pick(rng, CITIES);
  const y = 1972 + Math.floor(rng() * 28); // 1972–1999 (post-1970: tzdb reliable)
  const birth = new Date(Date.UTC(y, Math.floor(rng() * 12), 1 + Math.floor(rng() * 28)));
  const birthDate = iso(birth);
  const tz = { kind: 'iana', zone: 'Europe/Istanbul' };
  const trueMin = Math.floor(rng() * 1440);
  const trueUtc = localToUtc(birthDate, trueMin, tz, city.lon).toISOString();
  return {
    id: `${kind}-${pad(i + 1)}`,
    synthetic: kind,
    split: i % 2 === 0 ? 'train' : 'holdout',
    place: city.name,
    birthDate, lat: city.lat, lon: city.lon, tz, trueUtc,
    events: [],
  };
}

function lifeRange(p) {
  const b = Date.parse(`${p.birthDate}T12:00:00Z`);
  const lo = b + 16 * YEAR_MS;
  const hi = Math.min(b + 52 * YEAR_MS, Date.parse('2026-06-30T12:00:00Z'));
  return [lo, hi];
}

function negative(rng, i) {
  const p = basePerson(rng, i, 'negative-control');
  const [lo, hi] = lifeRange(p);
  for (let k = 0; k < 7; k++) {
    const r = rng();
    p.events.push({
      type: pick(rng, TYPES),
      date: iso(new Date(lo + rng() * (hi - lo))),
      precision: r < 0.7 ? 'day' : r < 0.9 ? 'month' : 'year',
    });
  }
  p.events.sort((a, b) => a.date.localeCompare(b.date));
  return p;
}

function positive(rng, i, planted = 7, kind = 'positive-control') {
  const p = basePerson(rng, i, kind);
  const [lo, hi] = lifeRange(p);
  const birthUtc = new Date(p.trueUtc);
  const ang = angles(birthUtc, p.lat, p.lon);
  const natal = allLongitudes(birthUtc);
  const sun0 = natal.Sun;
  const hard = (x, a, orb) => {
    const d = angDist(x, a);
    return d < orb || Math.abs(180 - d) < orb || Math.abs(90 - d) < orb;
  };
  let tries = 0;
  while (p.events.length < planted && tries < 5000) {
    tries++;
    const date = new Date(lo + rng() * (hi - lo));
    // Transit of an outer planet to the TRUE ASC or MC (tight orb)?
    let hit = OUTER.some((pl) => {
      const x = bodyLongitude(pl, date);
      return hard(x, ang.asc, 0.4) || hard(x, ang.mc, 0.4);
    });
    if (!hit) {
      // Solar arc: directed MC/ASC to a natal planet?
      const age = (date - birthUtc) / YEAR_MS;
      const arc = bodyLongitude('Sun', new Date(birthUtc.getTime() + age * 86400000)) - sun0;
      hit = PLANETS.some((q) => hard(ang.mc + arc, natal[q], 0.15) || hard(ang.asc + arc, natal[q], 0.15));
    }
    if (!hit) continue;
    const ds = iso(date);
    if (p.events.some((e) => Math.abs(Date.parse(e.date) - Date.parse(ds)) < 120 * 86400000)) continue;
    p.events.push({ type: pick(rng, TYPES), date: ds, precision: 'day' });
  }
  // Fill up to 7 events with random (unplanted) dates.
  while (p.events.length < 7) {
    p.events.push({ type: pick(rng, TYPES), date: iso(new Date(lo + rng() * (hi - lo))), precision: 'day' });
  }
  p.events.sort((a, b) => a.date.localeCompare(b.date));
  return p;
}

mkdirSync('data/fixtures', { recursive: true });
const note =
  'SENTETİK veri — sadece yazılım kontrolü içindir, astroloji hakkında kanıt DEĞİLDİR. ' +
  'Gerçek kişi içermez.';
const rngN = mulberry32(20261128);
const rngP = mulberry32(19851121);
const rngD = mulberry32(20030619);
const neg = Array.from({ length: N }, (_, i) => negative(rngN, i));
const pos = Array.from({ length: N }, (_, i) => positive(rngP, i));
const dil = Array.from({ length: N }, (_, i) => positive(rngD, i, 3, 'positive-diluted'));
writeFileSync('data/fixtures/negative-control.json', JSON.stringify({ note, people: neg }, null, 1));
writeFileSync('data/fixtures/positive-control.json', JSON.stringify({ note, people: pos }, null, 1));
writeFileSync('data/fixtures/positive-diluted.json', JSON.stringify({ note, people: dil }, null, 1));
console.log(`negative: ${neg.length}, positive: ${pos.length}, diluted (3/7 planted): ${dil.length}`);
