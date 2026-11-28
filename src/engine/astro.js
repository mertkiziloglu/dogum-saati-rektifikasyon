// Astronomical core: planet longitudes and chart angles.
//
// Frame convention (important): every longitude in this app is GEOCENTRIC,
// APPARENT, measured in the TRUE ECLIPTIC OF DATE. The angles (ASC/MC) are
// computed from Greenwich apparent sidereal time and the true obliquity of
// date, so planets and angles live in the same frame. Mixing J2000 planet
// positions with of-date angles would drift ~1 degree per 72 years
// (= several minutes of birth time).

import {
  Body,
  MakeTime,
  GeoVector,
  RotateVector,
  Rotation_EQJ_ECT,
  SphereFromVector,
  SiderealTime,
  e_tilt,
} from 'astronomy-engine';

export const PLANETS = [
  'Sun', 'Moon', 'Mercury', 'Venus', 'Mars',
  'Jupiter', 'Saturn', 'Uranus', 'Neptune', 'Pluto',
];

export const OUTER = ['Jupiter', 'Saturn', 'Uranus', 'Neptune', 'Pluto'];

const DEG = Math.PI / 180;

export const norm360 = (x) => ((x % 360) + 360) % 360;

/** Smallest angular distance between two longitudes, 0..180. */
export function angDist(a, b) {
  const d = Math.abs(norm360(a - b));
  return d > 180 ? 360 - d : d;
}

/** Geocentric apparent longitude (deg) of a body, true ecliptic of date. */
export function bodyLongitude(body, date) {
  const t = MakeTime(date);
  const eqj = GeoVector(Body[body], t, true);
  const ect = RotateVector(Rotation_EQJ_ECT(t), eqj);
  return norm360(SphereFromVector(ect).lon);
}

/** All 10 planet longitudes at a JS Date. */
export function allLongitudes(date) {
  const out = {};
  for (const p of PLANETS) out[p] = bodyLongitude(p, date);
  return out;
}

/** True obliquity of the ecliptic (deg). */
export function trueObliquity(date) {
  return e_tilt(MakeTime(date)).tobl;
}

/** Right ascension of the meridian (deg) for east longitude lon (deg). */
export function ramc(date, lonEast) {
  const gast = SiderealTime(MakeTime(date)); // hours
  return norm360(gast * 15 + lonEast);
}

/** MC longitude from RAMC and obliquity (deg). */
export function mcFromRamc(ramcDeg, eps) {
  const r = ramcDeg * DEG;
  const e = eps * DEG;
  return norm360(Math.atan2(Math.sin(r), Math.cos(r) * Math.cos(e)) / DEG);
}

/**
 * Ascendant longitude from RAMC, obliquity and geographic latitude (deg).
 * The ascendant is the eastern intersection of the ecliptic and horizon.
 */
export function ascFromRamc(ramcDeg, eps, lat) {
  const r = ramcDeg * DEG;
  const e = eps * DEG;
  const f = lat * DEG;
  const y = Math.cos(r);
  const x = -(Math.sin(r) * Math.cos(e) + Math.tan(f) * Math.sin(e));
  return norm360(Math.atan2(y, x) / DEG);
}

/** Chart angles at a moment and place. */
export function angles(date, lat, lonEast) {
  const eps = trueObliquity(date);
  const R = ramc(date, lonEast);
  const mc = mcFromRamc(R, eps);
  const asc = ascFromRamc(R, eps, lat);
  return { asc, mc, dsc: norm360(asc + 180), ic: norm360(mc + 180), ramc: R, eps };
}

/**
 * Ascendant from an arbitrary MC (used for progressed / directed angles):
 * convert MC -> RAMC, then RAMC -> ASC at the natal latitude.
 */
export function ascFromMc(mcDeg, eps, lat) {
  const m = mcDeg * DEG;
  const e = eps * DEG;
  const R = norm360(Math.atan2(Math.sin(m) * Math.cos(e), Math.cos(m)) / DEG);
  return ascFromRamc(R, eps, lat);
}

export const SIGNS_TR = [
  'Koç', 'Boğa', 'İkizler', 'Yengeç', 'Aslan', 'Başak',
  'Terazi', 'Akrep', 'Yay', 'Oğlak', 'Kova', 'Balık',
];

export const signIndex = (lon) => Math.floor(norm360(lon) / 30);

/** Traditional rulers per sign index (Aries=0). */
export const SIGN_RULER = [
  'Mars', 'Venus', 'Mercury', 'Moon', 'Sun', 'Mercury',
  'Venus', 'Mars', 'Jupiter', 'Saturn', 'Saturn', 'Jupiter',
];

/** Whole-sign house number (1..12) of a longitude given the ascendant. */
export function wholeSignHouse(lon, asc) {
  return ((signIndex(lon) - signIndex(asc) + 12) % 12) + 1;
}

/** Ruler of whole-sign house h (1..12) given the ascendant. */
export function houseRuler(h, asc) {
  return SIGN_RULER[(signIndex(asc) + h - 1) % 12];
}

export function formatLon(lon) {
  const s = signIndex(lon);
  const d = norm360(lon) - s * 30;
  const deg = Math.floor(d);
  const min = Math.floor((d - deg) * 60);
  return `${deg}°${String(min).padStart(2, '0')}′ ${SIGNS_TR[s]}`;
}
