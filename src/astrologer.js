// The "astrologer's voice": short comments built only from computed facts
// (planet positions, transits on an event date). No invented interpretation.

import { allLongitudes, bodyLongitude, signIndex, SIGNS_TR, angDist, OUTER } from './engine/astro.js';
import { dateToUtcNoon } from './engine/time.js';

export const PLANET_TR = {
  Sun: 'Güneş', Moon: 'Ay', Mercury: 'Merkür', Venus: 'Venüs', Mars: 'Mars',
  Jupiter: 'Jüpiter', Saturn: 'Satürn', Uranus: 'Uranüs', Neptune: 'Neptün', Pluto: 'Plüton',
};
// "...'da/'de/'ta/'te" (locative) for each sign.
const SIGN_LOC = [
  "Koç'ta", "Boğa'da", "İkizler'de", "Yengeç'te", "Aslan'da", "Başak'ta",
  "Terazi'de", "Akrep'te", "Yay'da", "Oğlak'ta", "Kova'da", "Balık'ta",
];
// "doğum Güneşine" etc. (dative, possessive)
const NATAL_DAT = { Sun: 'doğum Güneşine', Jupiter: 'doğum Jüpiterine', Saturn: 'doğum Satürnüne' };
const MONTHS = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];

const deg = (lon) => Math.floor(lon % 30);
export const signLoc = (lon) => SIGN_LOC[signIndex(lon)];
export const signName = (lon) => SIGNS_TR[signIndex(lon)];

export function fmtDateTr(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return `${d} ${MONTHS[m - 1]} ${y}`;
}

/** Planet positions at local noon (approx.) and a few facts about the day. */
export function birthReading(dateStr) {
  const noon = dateToUtcNoon(dateStr);
  const planets = allLongitudes(noon);
  const m0 = bodyLongitude('Moon', new Date(noon.getTime() - 12 * 3600e3));
  const m1 = bodyLongitude('Moon', new Date(noon.getTime() + 12 * 3600e3));
  const lines = [];
  lines.push(`${fmtDateTr(dateStr)}… O gün Güneş ${signLoc(planets.Sun)}, ${deg(planets.Sun)}. derecede.`);
  if (signIndex(m0) !== signIndex(m1)) {
    const i0 = signIndex(m0);
    lines.push(`Ay o gün ${SIGNS_TR[i0]}${ablative(i0)} ${SIGNS_TR[signIndex(m1)]} burcuna geçiyor. Hangisinde olduğunu doğum saatin belirleyecek.`);
  } else {
    lines.push(`Ay bütün gün ${signLoc(m0)}.`);
  }
  lines.push(`Jüpiter ${signLoc(planets.Jupiter)}, Satürn ${signLoc(planets.Saturn)}.`);
  return { planets, lines };
}

function ablative(i) {
  return ["'tan", "'dan", "'den", "'ten", "'dan", "'tan", "'den", "'ten", "'dan", "'tan", "'dan", "'tan"][i];
}

export function cityReading(place) {
  const ns = place.lat >= 0 ? 'K' : 'G';
  return [`${place.name}, ${Math.abs(place.lat).toFixed(1)}°${ns}. Burada yükselen burç ortalama her iki saatte bir değişir; aradığımız şey tam olarak o an.`];
}

/**
 * Tightest hard transit of an outer planet to natal Sun/Jupiter/Saturn on the
 * event date (all independent of birth time). Returns the comment and the
 * longitude of the transiting planet (where the event's star is placed).
 */
export function eventReading(ev, birthDate, natal) {
  const date = dateToUtcNoon(ev.date);
  let best = null;
  for (const tp of OUTER) {
    const tl = bodyLongitude(tp, date);
    for (const np of ['Sun', 'Jupiter', 'Saturn']) {
      for (const a of [0, 90, 180]) {
        const orb = Math.abs(angDist(tl, natal[np]) - a);
        if (orb <= 3 && (!best || orb < best.orb)) best = { tp, np, a, orb, tl };
      }
    }
  }
  const year = ev.date.slice(0, 4);
  if (!best) {
    const sl = bodyLongitude('Saturn', date);
    return {
      lon: sl,
      hit: false,
      text: `${year}: Bu tarihte Güneşine yakın büyük bir transit yok. İpucu, doğum saatine bağlı açılarda gizli olabilir.`,
    };
  }
  let what;
  if (best.a === 0 && best.tp === best.np) what = `${PLANET_TR[best.tp]} dönüşü yaşıyordun (${PLANET_TR[best.tp]}, doğduğun yere geri dönmüştü)`;
  else if (best.a === 0) what = `${PLANET_TR[best.tp]} ${NATAL_DAT[best.np]} kavuşuyordu`;
  else if (best.a === 90) what = `${PLANET_TR[best.tp]} ${NATAL_DAT[best.np]} kare açı yapıyordu`;
  else what = `${PLANET_TR[best.tp]} ${NATAL_DAT[best.np]} karşıt duruyordu`;
  return { lon: best.tl, hit: true, text: `${year}: ${what} (${best.orb.toFixed(1)}° yakınlıkta).` };
}

export function resultReading(peak, chart, aspectCount) {
  return [
    `Haritayı çizdim. Bence en güçlü aday ${peak.label}: yükselen ${signName(chart.asc)}, tepe noktası (MC) ${signName(chart.mc)}.`,
    `Ay bu saatte ${signLoc(chart.planets.Moon)}; haritada ${aspectCount} belirgin açı var. Diğer iki adaya dokunarak onların haritasını da görebilirsin.`,
  ];
}
