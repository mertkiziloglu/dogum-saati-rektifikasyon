import { describe, it, expect } from 'vitest';
import { rectify, scoreAgainstTruth, validateInput } from '../src/engine/rectify.js';
import { localToUtc, utcToLocal, offsetMinutes } from '../src/engine/time.js';

const IST = { kind: 'iana', zone: 'Europe/Istanbul' };

describe('time zones (Turkey)', () => {
  it('summer 1990 was UTC+3 (UTC+2 plus daylight saving)', () => {
    expect(offsetMinutes('1990-07-15', 720, IST, 28.98)).toBe(180);
  });
  it('winter 1990 was UTC+2', () => {
    expect(offsetMinutes('1990-01-15', 720, IST, 28.98)).toBe(120);
  });
  it('since late 2016 Turkey is UTC+3 all year', () => {
    expect(offsetMinutes('2020-01-15', 720, IST, 28.98)).toBe(180);
  });
  it('local mean time follows the birthplace longitude', () => {
    expect(offsetMinutes('1900-01-01', 600, { kind: 'lmt' }, 30)).toBe(120);
  });
  it('localToUtc and utcToLocal are inverse', () => {
    const utc = localToUtc('1985-11-03', 14 * 60 + 25, IST, 32.86);
    const back = utcToLocal(utc.toISOString(), IST, 32.86);
    expect(back.date).toBe('1985-11-03');
    expect(back.min).toBeCloseTo(14 * 60 + 25, 6);
  });
});

const input = {
  birthDate: '1988-03-09', lat: 39.93, lon: 32.86, tz: IST,
  events: [
    { type: 'education', date: '2010-06-20', precision: 'day' },
    { type: 'career_up', date: '2012-09-01', precision: 'month' },
    { type: 'marriage', date: '2015-04-18', precision: 'day' },
    { type: 'child_birth', date: '2018-01-01', precision: 'year' },
  ],
};

describe('rectify', () => {
  const res = rectify(input, { nullReplicates: 12 });

  it('rejects incomplete input with Turkish messages', () => {
    const errs = validateInput({ ...input, events: input.events.slice(0, 2) });
    expect(errs.join(' ')).toMatch(/En az 3 olay/);
    const errs2 = validateInput({ ...input, events: [...input.events.slice(0, 2), { type: 'marriage', date: '1980-01-01', precision: 'day' }] });
    expect(errs2.join(' ')).toMatch(/doğumdan sonra/);
  });

  it('returns a normalised posterior over the full day', () => {
    expect(res.grid.length).toBe(360);
    const s = res.grid.reduce((a, c) => a + c.p, 0);
    expect(s).toBeCloseTo(1, 9);
    expect(res.pDay).toBeGreaterThanOrEqual(0);
    expect(res.pDay).toBeLessThanOrEqual(1);
  });

  it('returns up to 3 well-separated peaks and a valid p-value', () => {
    expect(res.peaks.length).toBe(3);
    for (let i = 1; i < res.peaks.length; i++) {
      expect(Math.abs(res.peaks[i].min - res.peaks[0].min)).toBeGreaterThanOrEqual(40);
    }
    expect(res.pValue).toBeGreaterThan(0);
    expect(res.pValue).toBeLessThanOrEqual(1);
  });

  it('is deterministic for the same input', () => {
    const again = rectify(input, { nullReplicates: 12 });
    expect(again.peaks[0].min).toBe(res.peaks[0].min);
    expect(again.pValue).toBe(res.pValue);
  });

  it('gives the same result whatever order the events are entered in', () => {
    const reversed = { ...input, events: [...input.events].reverse() };
    const r = rectify(reversed, { nullReplicates: 12 });
    expect(r.pValue).toBe(res.pValue);
    expect(r.peaks.map((p) => p.min)).toEqual(res.peaks.map((p) => p.min));
    r.grid.forEach((c, i) => expect(c.p).toBeCloseTo(res.grid[i].p, 9));
    // Per-event contributions stay in the order the user typed them.
    expect(r.perEvent.map((e) => e.date)).toEqual(reversed.events.map((e) => e.date));
  });

  it('accepts a true time with seconds (fractional minutes)', () => {
    const s = scoreAgainstTruth(input, res, 600.5);
    expect(s.outsideWindow).toBe(false);
    expect(s.rankPct).toBeGreaterThan(0);
    expect(s.rankPct).toBeLessThan(1);
  });

  it('flags a true time outside a narrowed window and keeps baselines non-negative', () => {
    const narrow = { ...input, window: { startMin: 600, endMin: 720 } };
    const r = rectify(narrow, { nullReplicates: 6 });
    const s = scoreAgainstTruth(narrow, r, 900);
    expect(s.outsideWindow).toBe(true);
    expect(s.baseline.chance60).toBeGreaterThanOrEqual(0);
  });

  it('computes chance baselines on the same window and metric', () => {
    const s = scoreAgainstTruth(input, res, 720);
    expect(s.baseline.chance60).toBeCloseTo(120 / 1440, 9);
    expect(s.baseline.randomExpErr).toBeCloseTo(360, 6); // truth at noon: E|U-720| = 360
    expect(s.baseline.noonErr).toBe(0);
    expect(s.baseline.ascSign).toBeGreaterThan(0);
  });
});
