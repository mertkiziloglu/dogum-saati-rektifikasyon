// Local clock time -> UTC, with three explicit modes:
//   { kind: 'iana', zone: 'Europe/Istanbul' }  historical rules from tzdb (via luxon)
//   { kind: 'offset', minutes: 180 }           fixed UTC offset entered by the user
//   { kind: 'lmt' }                            local mean time from the birthplace longitude
//
// tzdb maintainers warn that most pre-1970 entries are unreliable, so the
// app always shows the offset it used and lets the user override it.

import { DateTime } from 'luxon';
import tzlookup from 'tz-lookup';

export function zoneFor(lat, lon) {
  try {
    return tzlookup(lat, lon);
  } catch {
    return null;
  }
}

function parseDate(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return { year: y, month: m, day: d };
}

/** Offset in minutes (east positive) that applies to a local wall-clock time. */
export function offsetMinutes(dateStr, minutesOfDay, tz, lonEast) {
  if (tz.kind === 'offset') return tz.minutes;
  if (tz.kind === 'lmt') return lonEast * 4;
  const { year, month, day } = parseDate(dateStr);
  const whole = Math.floor(minutesOfDay); // luxon rejects fractional minutes
  const dt = DateTime.fromObject(
    { year, month, day, hour: Math.floor(whole / 60), minute: whole % 60 },
    { zone: tz.zone },
  );
  if (!dt.isValid) throw new Error(`Geçersiz saat dilimi: ${tz.zone}`);
  return dt.offset;
}

/** Local wall-clock (date + minutes after midnight) -> JS Date (UTC instant). */
export function localToUtc(dateStr, minutesOfDay, tz, lonEast) {
  const { year, month, day } = parseDate(dateStr);
  const off = offsetMinutes(dateStr, minutesOfDay, tz, lonEast);
  const wallMs = Date.UTC(year, month - 1, day, 0, 0, 0) + minutesOfDay * 60000;
  return new Date(wallMs - off * 60000);
}

/**
 * UTC instant -> local wall-clock { date: 'YYYY-MM-DD', min } under the same
 * tz spec the engine uses. The evaluation stores true birth times in UTC and
 * converts them with the record's own tz spec, so a wrong historical offset
 * shifts truth and candidates equally and is not counted as rectification error.
 */
export function utcToLocal(utcIso, tz, lonEast) {
  const ms = Date.parse(utcIso);
  let off;
  if (tz.kind === 'offset') off = tz.minutes;
  else if (tz.kind === 'lmt') off = lonEast * 4;
  else off = DateTime.fromMillis(ms, { zone: tz.zone }).offset;
  const d = new Date(ms + off * 60000);
  const p = (n) => String(n).padStart(2, '0');
  return {
    date: `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())}`,
    min: d.getUTCHours() * 60 + d.getUTCMinutes() + d.getUTCSeconds() / 60,
  };
}

/** Midday of a calendar date in UTC, used for event dates (time of day unknown). */
export function dateToUtcNoon(dateStr) {
  const { year, month, day } = parseDate(dateStr);
  return new Date(Date.UTC(year, month - 1, day, 12, 0, 0));
}

export function fmtOffset(min) {
  const sign = min >= 0 ? '+' : '−';
  const a = Math.abs(Math.round(min));
  return `UTC${sign}${String(Math.floor(a / 60)).padStart(2, '0')}:${String(a % 60).padStart(2, '0')}`;
}

export function fmtClock(minutesOfDay) {
  const m = ((Math.round(minutesOfDay) % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

/** True when tzdb's historical data for this date should be treated as uncertain. */
export function isTzUncertain(dateStr) {
  return parseDate(dateStr).year < 1970;
}
