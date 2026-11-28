import { describe, it, expect } from 'vitest';
import {
  MakeTime, Observer, RotateVector, Rotation_ECT_EQD, Rotation_EQD_HOR,
  VectorFromSphere, Spherical, HorizonFromVector,
} from 'astronomy-engine';
import {
  bodyLongitude, angles, angDist, ascFromMc, norm360, wholeSignHouse, houseRuler,
} from '../src/engine/astro.js';

// Convert an ecliptic-of-date longitude (latitude 0) to horizontal coords
// using astronomy-engine's own rotation matrices: an independent check of
// our hand-written ASC/MC formulas.
function eclToHorizon(lon, date, lat, lonEast) {
  const t = MakeTime(date);
  const ect = VectorFromSphere(new Spherical(0, lon, 1), t);
  const eqd = RotateVector(Rotation_ECT_EQD(t), ect);
  const hor = RotateVector(Rotation_EQD_HOR(t, new Observer(lat, lonEast, 0)), eqd);
  const s = HorizonFromVector(hor, '');
  return { alt: s.lat, az: norm360(s.lon) };
}

// Deterministic pseudo-random generator so failures are reproducible.
function rng(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}

describe('frame consistency', () => {
  it('Sun is at ~0° at the March 2024 equinox (true ecliptic of date)', () => {
    // Equinox: 2024-03-20 03:06 UTC (published value, to the minute)
    const lon = bodyLongitude('Sun', new Date(Date.UTC(2024, 2, 20, 3, 6)));
    expect(angDist(lon, 0)).toBeLessThan(0.02);
  });

  it('Sun is at ~90° at the June 2000 solstice', () => {
    // Solstice: 2000-06-21 01:48 UTC
    const lon = bodyLongitude('Sun', new Date(Date.UTC(2000, 5, 21, 1, 48)));
    expect(angDist(lon, 90)).toBeLessThan(0.02);
  });
});

describe('ascendant and midheaven geometry', () => {
  const r = rng(42);
  const cases = [];
  for (let i = 0; i < 60; i++) {
    const lat = -60 + r() * 120; // includes southern and fairly high latitudes
    const lonEast = -180 + r() * 360;
    const ms = Date.UTC(1900, 0, 1) + r() * (Date.UTC(2030, 0, 1) - Date.UTC(1900, 0, 1));
    cases.push({ lat, lonEast, date: new Date(ms) });
  }
  // Explicit edge cases: Istanbul, equator, near the polar circle.
  cases.push({ lat: 41.01, lonEast: 28.98, date: new Date(Date.UTC(1990, 6, 1, 9, 30)) });
  cases.push({ lat: 0.0, lonEast: 0.0, date: new Date(Date.UTC(2000, 0, 1, 12, 0)) });
  cases.push({ lat: 65.5, lonEast: 25.0, date: new Date(Date.UTC(1975, 11, 21, 6, 0)) });

  it('ASC lies on the horizon, on the eastern side', () => {
    for (const c of cases) {
      const a = angles(c.date, c.lat, c.lonEast);
      const h = eclToHorizon(a.asc, c.date, c.lat, c.lonEast);
      expect(Math.abs(h.alt)).toBeLessThan(0.01);
      expect(h.az).toBeGreaterThan(0);
      expect(h.az).toBeLessThan(180);
    }
  });

  it('DSC lies on the horizon, on the western side', () => {
    for (const c of cases) {
      const a = angles(c.date, c.lat, c.lonEast);
      const h = eclToHorizon(a.dsc, c.date, c.lat, c.lonEast);
      expect(Math.abs(h.alt)).toBeLessThan(0.01);
      expect(h.az).toBeGreaterThan(180);
    }
  });

  it('MC lies on the meridian (azimuth 0° or 180°) and above IC', () => {
    for (const c of cases) {
      const a = angles(c.date, c.lat, c.lonEast);
      const h = eclToHorizon(a.mc, c.date, c.lat, c.lonEast);
      const offMeridian = Math.min(angDist(h.az, 0), angDist(h.az, 180));
      expect(offMeridian).toBeLessThan(0.05);
      const hIc = eclToHorizon(a.ic, c.date, c.lat, c.lonEast);
      expect(h.alt).toBeGreaterThan(hIc.alt);
    }
  });

  it('ascFromMc reproduces the ascendant computed directly', () => {
    for (const c of cases) {
      const a = angles(c.date, c.lat, c.lonEast);
      expect(angDist(ascFromMc(a.mc, a.eps, c.lat), a.asc)).toBeLessThan(1e-6);
    }
  });
});

describe('whole-sign houses', () => {
  it('ASC sign is house 1 and its opposite sign is house 7', () => {
    expect(wholeSignHouse(15, 10)).toBe(1); // both in Aries
    expect(wholeSignHouse(195, 10)).toBe(7); // Libra
    expect(houseRuler(7, 10)).toBe('Venus'); // Libra -> Venus
    expect(houseRuler(10, 10)).toBe('Saturn'); // Capricorn -> Saturn
  });
});
