import { CITIES } from './data/cities.js';
import { EVENT_TYPES, PRECISION, PARAMS, MODEL_VERSION } from './data/model.js';
import { validateInput, scoreAgainstTruth } from './engine/rectify.js';
import { zoneFor, offsetMinutes, fmtOffset, fmtClock, isTzUncertain, localToUtc } from './engine/time.js';
import { formatLon, SIGNS_TR, signIndex } from './engine/astro.js';
import { classifyEvent } from './classify.js';
import { createScene } from './scene.js';
import { birthReading, cityReading, eventReading, resultReading } from './astrologer.js';
import { allLongitudes } from './engine/astro.js';

const $ = (id) => document.getElementById(id);
const STORE_KEY = 'rektifikasyon:v1';

// ---------- sky + astrologer ----------

const yearEl = $('yearBig');
const scene = createScene($('sky'), {
  onYear: (y, done) => {
    yearEl.textContent = y ?? '';
    yearEl.classList.toggle('settled', !!done);
  },
});
function placeYear() {
  const { cx, cy, R } = scene.layout();
  yearEl.style.left = `${cx}px`;
  yearEl.style.top = `${Math.min(cy + R * 1.95, window.innerHeight - 56)}px`;
}
placeYear();
window.addEventListener('resize', placeYear);

// ---------- observation notes (typed out during the calculation) ----------

const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
let notesToken = 0;

function clearNotes() {
  notesToken++;
  $('notesBody').innerHTML = '';
}

/** Type lines one after another into the notes card; resolves when done. */
function typeNotes(lines) {
  const token = notesToken;
  const box = $('notesBody');
  return new Promise((resolve) => {
    let k = 0;
    const nextLine = () => {
      if (token !== notesToken) return resolve(false);
      if (k >= lines.length) return resolve(true);
      const text = lines[k++];
      const p = document.createElement('p');
      box.append(p);
      p.scrollIntoView({ block: 'nearest' }); // keep the line being written in view
      if (reducedMotion) { p.textContent = text; nextLine(); return; }
      p.classList.add('typing');
      let i = 0;
      const step = () => {
        if (token !== notesToken) return resolve(false);
        i += Math.max(2, Math.round(text.length / 45));
        p.textContent = text.slice(0, i);
        if (i < text.length) setTimeout(step, 16);
        else { p.classList.remove('typing'); setTimeout(nextLine, 220); }
      };
      step();
    };
    nextLine();
  });
}

// ---------- scene sync (silent while the user types) ----------

let natal = null;
let syncedBirth = '';
const eventCache = new Map();

function eventInfo(e) {
  const key = `${e.date}|${e.type}`;
  if (!eventCache.has(key)) eventCache.set(key, eventReading(e, syncedBirth, natal));
  return { key, ...eventCache.get(key) };
}

function syncScene() {
  const date = $('birthDate').value;
  const y = Number(date.slice(0, 4));
  if (/^\d{4}-\d{2}-\d{2}$/.test(date) && y >= 1800 && y <= 2100) {
    if (date !== syncedBirth) {
      const r = birthReading(date);
      natal = r.planets;
      scene.setBirth(y, r.planets);
      syncedBirth = date;
      eventCache.clear();
    }
  } else if (syncedBirth) {
    syncedBirth = '';
    natal = null;
    scene.clearBirth();
  }

  const p = place();
  if (p && Number.isFinite(p.lat) && Number.isFinite(p.lon)) {
    scene.setCity({ lat: p.lat, lon: p.lon, name: `${p.name.toLocaleUpperCase('tr')}  ${Math.abs(p.lat).toFixed(2)}°${p.lat >= 0 ? 'K' : 'G'} ${Math.abs(p.lon).toFixed(2)}°${p.lon >= 0 ? 'D' : 'B'}` });
  } else {
    scene.setCity(null);
  }

  const list = [];
  if (natal) {
    for (const e of events) {
      if (e.date <= syncedBirth) continue;
      const info = eventInfo(e);
      list.push({ key: info.key, lon: info.lon, label: e.date.slice(0, 4) });
    }
  }
  scene.setEvents(list);
}

function candidateChart(input, peak) {
  const utc = localToUtc(input.birthDate, peak.min, input.tz, input.lon);
  return { asc: peak.asc, mc: peak.mc, planets: allLongitudes(utc) };
}

// Synthetic demo (positive-control-04 from data/fixtures). Not a real person.
const DEMO = {
  birthDate: '1982-05-13', city: 'Adana', tzMode: 'iana', win: 'full', testMode: true, trueTime: '11:18',
  events: [
    { text: 'İlk işimden çıkarıldım', type: 'career_down', date: '2000-02-20', precision: 'day' },
    { text: 'Babamı kaybettim', type: 'parent_death', date: '2002-06-20', precision: 'day' },
    { text: 'Nişanlandık', type: 'marriage', date: '2003-05-21', precision: 'day' },
    { text: 'Terfi aldım', type: 'career_up', date: '2004-08-23', precision: 'day' },
    { text: 'Evlendim', type: 'marriage', date: '2013-10-04', precision: 'day' },
    { text: 'Şirketten ayrılmak zorunda kaldım', type: 'career_down', date: '2021-11-23', precision: 'day' },
    { text: 'En yakın arkadaşımla aramız bozuldu', type: 'separation', date: '2024-02-03', precision: 'day' },
  ],
};

// ---------- form setup ----------

function fillCitySelect() {
  const sel = $('city');
  sel.innerHTML = '';
  sel.append(new Option('İl seçin…', ''));
  for (const c of CITIES) sel.append(new Option(c.name, c.name));
  sel.append(new Option('Diğer yer — koordinatı elle gireceğim', 'manual'));
}

// ---------- events: list + "add info" dialog ----------

let events = [];
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function fmtEventDate(e) {
  const [y, m, d] = e.date.split('-');
  if (e.precision === 'year') return y;
  if (e.precision === 'month') return `${m}.${y}`;
  return `${d}.${m}.${y}`;
}

function renderEvents() {
  events.sort((a, b) => a.date.localeCompare(b.date));
  $('events').innerHTML = events.map((e, i) => `
    <li class="ev-item">
      <button type="button" class="ev-main" data-i="${i}">
        <span class="ev-title">${esc(e.text || EVENT_TYPES[e.type]?.label || '')}</span>
        <span class="ev-meta">${esc(fmtEventDate(e))} · ${esc(EVENT_TYPES[e.type]?.label || '')}</span>
      </button>
      <button type="button" class="icon-btn ev-del" data-i="${i}" aria-label="Olayı sil" title="Sil">×</button>
    </li>`).join('');
  $('evEmpty').hidden = events.length > 0;
  $('events').querySelectorAll('.ev-main').forEach((b) => b.addEventListener('click', () => openEventDialog(Number(b.dataset.i))));
  $('events').querySelectorAll('.ev-del').forEach((b) => b.addEventListener('click', () => {
    events.splice(Number(b.dataset.i), 1);
    renderEvents();
    save();
    syncScene();
  }));
}

const dlg = $('evDialog');
let editIndex = -1;
let typeManual = false;
let rerunAfterSave = false;

function fillDialogSelects() {
  const t = $('dType');
  t.append(new Option('Tür seçin…', ''));
  for (const [k, v] of Object.entries(EVENT_TYPES)) t.append(new Option(v.label, k));
  const p = $('dPrec');
  for (const [k, v] of Object.entries(PRECISION)) p.append(new Option(v.label, k));
}

function dialogBadge() {
  const text = $('dText').value.trim();
  const type = $('dType').value;
  $('dBadge').textContent = !text && !type ? 'Tür' : !type ? 'Türünü anlayamadık, seç' : typeManual ? 'Tür' : 'Anladığımız';
  $('dType').classList.toggle('needs', !!text && !type);
}

function openEventDialog(index = -1, { rerun = false } = {}) {
  editIndex = index;
  rerunAfterSave = rerun;
  const e = index >= 0 ? events[index] : { text: '', type: '', date: '', precision: 'day' };
  $('evDialogTitle').textContent = index >= 0 ? 'Bilgiyi düzenle' : 'Yeni bilgi';
  $('dSave').textContent = index >= 0 ? 'Kaydet' : rerun ? 'Ekle ve yeniden hesapla' : 'Ekle';
  $('dDelete').hidden = index < 0;
  $('dText').value = e.text || '';
  $('dType').value = e.type || '';
  $('dDate').value = e.date || '';
  $('dPrec').value = e.precision || 'day';
  typeManual = !!(e.type && (!e.text || classifyEvent(e.text) !== e.type));
  $('dError').textContent = '';
  dialogBadge();
  dlg.showModal();
  if (!matchMedia('(pointer: coarse)').matches) $('dText').focus();
}

function saveEventFromDialog(ev) {
  ev.preventDefault();
  const e = { text: $('dText').value.trim(), type: $('dType').value, date: $('dDate').value, precision: $('dPrec').value };
  const errs = [];
  if (!e.text && !e.type) errs.push('Ne olduğunu yaz.');
  else if (!e.type) errs.push('Bir tür seç.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(e.date)) errs.push('Tarih gir.');
  else if ($('birthDate').value && e.date <= $('birthDate').value) errs.push('Olay doğumdan sonra olmalı.');
  $('dError').textContent = errs.join(' ');
  if (errs.length) return;
  if (editIndex >= 0) events[editIndex] = e; else events.push(e);
  dlg.close();
  renderEvents();
  save();
  syncScene();
  if (rerunAfterSave) $('form').requestSubmit();
}

function readEvents() {
  return events.slice();
}

function place() {
  const v = $('city').value;
  if (v === 'manual') {
    return { name: 'Elle girilen konum', lat: parseFloat($('lat').value), lon: parseFloat($('lon').value) };
  }
  const c = CITIES.find((x) => x.name === v);
  return c ? { name: c.name, lat: c.lat, lon: c.lon } : null;
}

function tzSpec(p) {
  const mode = $('tzMode').value;
  if (mode === 'offset') return { kind: 'offset', minutes: Math.round(parseFloat($('offsetHours').value) * 60) };
  if (mode === 'lmt') return { kind: 'lmt' };
  const zone = p ? zoneFor(p.lat, p.lon) : null;
  return zone ? { kind: 'iana', zone } : null;
}

function windowSpec() {
  const win = document.querySelector('input[name="win"]:checked').value;
  if (win === 'full') return { startMin: 0, endMin: 1440 };
  const [h, m] = $('approxTime').value.split(':').map(Number);
  const c = h * 60 + m;
  const span = Number($('approxSpan').value);
  return { startMin: Math.max(0, c - span), endMin: Math.min(1440, c + span) };
}

function updateTzInfo() {
  const info = $('tzInfo');
  $('manualCoords').hidden = $('city').value !== 'manual';
  $('offsetWrap').hidden = $('tzMode').value !== 'offset';
  $('approxWrap').hidden = document.querySelector('input[name="win"]:checked').value !== 'approx';
  $('testWrap').hidden = !$('testMode').checked;

  const p = place();
  const date = $('birthDate').value;
  info.classList.remove('warn');
  if (!p || !Number.isFinite(p.lat) || !Number.isFinite(p.lon) || !date) {
    info.textContent = '';
    return;
  }
  const tz = tzSpec(p);
  if (!tz) {
    info.textContent = 'Bu koordinat için saat dilimi bulunamadı; lütfen sabit UTC farkı girin.';
    info.classList.add('warn');
    return;
  }
  const w = windowSpec();
  const mid = Math.round((w.startMin + w.endMin) / 2);
  const off = offsetMinutes(date, mid, tz, p.lon);
  let text = `Saat dilimi: ${fmtOffset(off)}`;
  if (tz.kind === 'iana') text += ` (${tz.zone})`;
  if (tz.kind === 'lmt') text += ' (doğum yerinin boylamından)';
  if (isTzUncertain(date) && tz.kind === 'iana') {
    text += ' · 1970 öncesi kayıtlar güvenilir olmayabilir, gerekirse ayardan değiştir.';
    info.classList.add('warn');
  }
  info.textContent = text;
}

// ---------- persistence (this browser only) ----------

function collectState() {
  return {
    birthDate: $('birthDate').value,
    city: $('city').value,
    lat: $('lat').value,
    lon: $('lon').value,
    tzMode: $('tzMode').value,
    offsetHours: $('offsetHours').value,
    win: document.querySelector('input[name="win"]:checked').value,
    approxTime: $('approxTime').value,
    approxSpan: $('approxSpan').value,
    testMode: $('testMode').checked,
    trueTime: $('trueTime').value,
    timeSource: $('timeSource').value,
    events: readEvents(),
  };
}

function applyState(s) {
  $('birthDate').value = s.birthDate || '';
  $('city').value = s.city || '';
  $('lat').value = s.lat || '';
  $('lon').value = s.lon || '';
  $('tzMode').value = s.tzMode || 'iana';
  $('offsetHours').value = s.offsetHours || '3';
  document.querySelector(`input[name="win"][value="${s.win || 'full'}"]`).checked = true;
  $('approxTime').value = s.approxTime || '12:00';
  $('approxSpan').value = s.approxSpan || '120';
  $('testMode').checked = !!s.testMode;
  $('testCard').open = !!s.testMode;
  $('trueTime').value = s.trueTime || '';
  $('timeSource').value = s.timeSource || 'hastane kaydı';
  events = (s.events || []).filter((e) => e && e.type && /^\d{4}-\d{2}-\d{2}$/.test(e.date || ''))
    .map((e) => ({ text: e.text || '', type: e.type, date: e.date, precision: e.precision || 'day' }));
  renderEvents();
  updateTzInfo();
}

function save() {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(collectState()));
  } catch {
    /* storage may be disabled; the app still works */
  }
}

function load() {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

// ---------- run ----------

let worker = null;
let lastRun = null;

function buildInput() {
  const p = place();
  const errors = [];
  if (!p) errors.push('Doğum yerini seçin.');
  const tz = p ? tzSpec(p) : null;
  if (p && !tz) errors.push('Saat dilimi belirlenemedi; sabit UTC farkı girin.');
  const all = readEvents();
  // The engine only sees type/date/precision; free text stays in this browser.
  const events = all.map(({ type, date, precision }) => ({ type, date, precision }));
  const input = {
    birthDate: $('birthDate').value,
    lat: p?.lat, lon: p?.lon, tz, window: windowSpec(), events,
  };
  if (!errors.length) errors.push(...validateInput(input));
  return { input, errors, placeName: p?.name, texts: all.map((e) => e.text) };
}

function notesFor(input, placeName) {
  const lines = [...birthReading(input.birthDate).lines];
  if (placeName && $('city').value !== 'manual') lines.push(...cityReading({ name: placeName, lat: input.lat }));
  const quiet = [];
  for (const e of events) {
    if (!natal || e.date <= syncedBirth) continue;
    const info = eventInfo(e);
    if (info.hit) lines.push(info.text); else quiet.push(e.date.slice(0, 4));
  }
  if (quiet.length) {
    const yrs = quiet.length > 1 ? `${quiet.slice(0, -1).join(', ')} ve ${quiet[quiet.length - 1]}` : quiet[0];
    lines.push(`${yrs}: Güneşine yakın büyük bir transit yok; bu olayların ipucu doğum saatine bağlı açılarda olabilir.`);
  }
  const n = Math.round((input.window.endMin - input.window.startMin) / PARAMS.gridStepMin);
  lines.push(`Günün ${n} anını tek tek deniyorum; her biri için gökyüzünü yeniden kuruyorum…`);
  lines.push(`Her olayı ${PARAMS.nullReplicates} kez rastgele tarihlerle karşılaştırıyorum…`);
  return lines;
}

function setRunning(on) {
  $('run').disabled = on;
  $('run').textContent = on ? 'Hesaplanıyor…' : 'Doğum saatini hesapla';
  $('progress').hidden = !on;
  if (on) $('bar').style.width = '0%';
}

function run(e) {
  e.preventDefault();
  const { input, errors, placeName, texts } = buildInput();
  $('error').textContent = errors.join(' ');
  if (errors.length) return;
  syncScene();

  if (worker) worker.terminate();
  worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
  setRunning(true);
  scene.showChart(null);
  scene.setScan(0);

  clearNotes();
  $('resultBody').innerHTML = '';
  $('notesCard').classList.add('live');
  $('results').hidden = false;
  $('results').scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'start' });
  const typed = typeNotes(notesFor(input, placeName));

  const computed = new Promise((resolve, reject) => {
    worker.onmessage = ({ data }) => {
      if (data.type === 'progress') {
        $('bar').style.width = `${Math.round(data.f * 100)}%`;
        scene.setScan(data.f);
        return;
      }
      worker.terminate();
      worker = null;
      if (data.type === 'error') reject(new Error(data.message)); else resolve(data.result);
    };
    worker.onerror = (err) => reject(err);
  });
  worker.postMessage(input);

  const token = notesToken;
  Promise.all([computed, typed]).then(([result]) => {
    if (token !== notesToken) return;
    setRunning(false);
    scene.setScan(null);
    lastRun = { input, texts, result, placeName, state: collectState() };
    // Draw the chart of the best candidate, write the conclusion, then reveal the top 3.
    const top = result.peaks[0];
    const chart = candidateChart(input, top);
    const n = scene.showChart(chart);
    return typeNotes(resultReading({ label: fmtClock(top.min) }, chart, n)).then((ok) => {
      if (!ok || token !== notesToken) return;
      $('notesCard').classList.remove('live');
      renderResults(lastRun);
    });
  }).catch((err) => {
    setRunning(false);
    scene.setScan(null);
    $('notesCard').classList.remove('live');
    $('error').textContent = err.message ? `Hesap yapılamadı: ${err.message}` : 'Beklenmeyen hata.';
  });
}

// ---------- results ----------

const pct = (x, d = 0) => `%${(100 * x).toFixed(d)}`;
const segText = (segs) => (segs.length
  ? segs.slice(0, 6).map((s) => `${fmtClock(s.startMin)}–${fmtClock(s.endMin)}`).join(', ') + (segs.length > 6 ? ` ve ${segs.length - 6} parça daha` : '')
  : '—');

function chartSvg(result, trueMin) {
  const g = result.grid;
  const W = 800;
  const H = 230;
  const L = 36;
  const R = 12;
  const T = 14;
  const B = 34;
  const step = PARAMS.gridStepMin;
  const lo = g[0].min;
  const hi = g[g.length - 1].min + step;
  const x = (m) => L + ((m - lo) / (hi - lo)) * (W - L - R);
  const pMax = Math.max(...g.map((c) => c.p));
  const y = (p) => T + (1 - p / pMax) * (H - T - B);

  let bands = '';
  let start = 0;
  for (let i = 1; i <= g.length; i++) {
    if (i === g.length || g[i].isDay !== g[start].isDay) {
      const fill = g[start].isDay ? 'var(--day)' : 'var(--night)';
      bands += `<rect x="${x(g[start].min).toFixed(1)}" y="${T}" width="${(x(g[i - 1].min + step) - x(g[start].min)).toFixed(1)}" height="${H - T - B}" fill="${fill}"/>`;
      start = i;
    }
  }

  let d = `M ${x(lo).toFixed(1)} ${y(0).toFixed(1)}`;
  for (const c of g) d += ` L ${x(c.min + step / 2).toFixed(1)} ${y(c.p).toFixed(1)}`;
  d += ` L ${x(hi).toFixed(1)} ${y(0).toFixed(1)} Z`;

  const span = hi - lo;
  const tickEvery = span > 720 ? 120 : span > 240 ? 60 : 30;
  let ticks = '';
  for (let m = Math.ceil(lo / tickEvery) * tickEvery; m <= hi; m += tickEvery) {
    ticks += `<line x1="${x(m)}" x2="${x(m)}" y1="${H - B}" y2="${H - B + 5}" stroke="var(--muted)"/>`;
    ticks += `<text x="${x(m)}" y="${H - B + 19}" text-anchor="middle" font-size="12" fill="var(--muted)">${fmtClock(m)}</text>`;
  }

  const peaks = result.peaks.map((p, i) => `
    <circle cx="${x(p.min + step / 2)}" cy="${y(result.grid[p.index].p)}" r="4" fill="var(--curve)"/>
    <text x="${x(p.min + step / 2)}" y="${Math.max(T + 10, y(result.grid[p.index].p) - 8)}" text-anchor="middle" font-size="12" font-weight="600" fill="var(--text)">${i + 1}</text>`).join('');

  const truth = Number.isFinite(trueMin) && trueMin >= lo && trueMin < hi
    ? `<line x1="${x(trueMin)}" x2="${x(trueMin)}" y1="${T}" y2="${H - B}" stroke="var(--truth)" stroke-width="2" stroke-dasharray="5 4"/>
       <text x="${x(trueMin) + 5}" y="${T + 12}" font-size="12" font-weight="600" fill="var(--truth)">gerçek saat</text>`
    : '';

  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Aday doğum saatlerinin olasılık dağılımı">
    ${bands}
    <path d="${d}" fill="color-mix(in srgb, var(--curve) 28%, transparent)" stroke="var(--curve)" stroke-width="1.5"/>
    <line x1="${L}" x2="${W - R}" y1="${H - B}" y2="${H - B}" stroke="var(--line)"/>
    ${ticks}${peaks}${truth}
  </svg>`;
}

function signOf(lon) {
  return SIGNS_TR[signIndex(lon)];
}

function renderResults(run, trueMin = undefined) {
  const { input, result } = run;
  const el = $('resultBody');
  const evLabel = (t) => EVENT_TYPES[t]?.label || t;
  const top = result.peaks;
  const total = top.reduce((a, p) => a + p.mass, 0) || 1;

  const cands = top.map((p, i) => `
    <button type="button" class="cand${i === (run.sel || 0) ? ' best' : ''}" data-i="${i}">
      <div class="rank">${['I', 'II', 'III'][i]}<span>${i === 0 ? 'En olası' : 'Aday'}</span></div>
      <div class="time">${fmtClock(p.min)}</div>
      <div class="bar-mini"><span style="width:${Math.round((100 * p.mass) / total)}%"></span></div>
      <div class="meta"><span>${p.isDay ? 'Gündüz' : 'Gece'}</span><span>Yükselen ${esc(signOf(p.asc))}</span></div>
    </button>`).join('');

  const rows = result.perEvent.map((e, i) => {
    const ratio = e.nullMean > 0 ? e.score / e.nullMean : 0;
    const txt = run.texts?.[i];
    return `<tr>
      <td>${esc(txt || evLabel(e.type))}${txt ? `<div class="muted small">${esc(evLabel(e.type))}</div>` : ''}</td>
      <td>${esc(e.date)}</td>
      <td class="num">${ratio.toFixed(2)}×</td>
    </tr>`;
  }).join('');

  const tzText = result.offsetsUsed.map(fmtOffset).join(', ');
  const hasTruth = $('testMode').checked && $('trueTime').value;

  let truthBlock = '';
  if (hasTruth && Number.isFinite(trueMin) && scoreAgainstTruth(input, result, trueMin).outsideWindow) {
    truthBlock = `<div class="truth">
      <h3>Gerçek saat ${fmtClock(trueMin)}</h3>
      <p>Gerçek saat arama aralığının dışında kaldı. “Saatimi hiç bilmiyorum” seçeneğiyle tekrar dene.</p>
    </div>`;
  } else if (hasTruth && Number.isFinite(trueMin)) {
    const s = scoreAgainstTruth(input, result, trueMin);
    truthBlock = `<div class="truth">
      <h3>Gerçek saat ${fmtClock(trueMin)}</h3>
      <div class="truth-stats">
        <div><b>${Math.round(s.errorMin)} dk</b><span>en olası saatin hatası (rastgele ≈ ${Math.round(s.baseline.randomExpErr)} dk)</span></div>
        <div><b>üst ${pct(1 - s.rankPct + 1 / result.grid.length)}</b><span>gerçek saatin sıralaması (rastgele ≈ %50)</span></div>
        <div><b>${s.ascSignHit ? 'Doğru' : 'Yanlış'}</b><span>yükselen burç (rastgele ${pct(s.baseline.ascSign)})</span></div>
      </div>
      <p class="hint">Tek kişi bir şey kanıtlamaz; anlamlı bir test için 30–45 kişi gerekir.</p>
      <button type="button" class="btn ghost" id="downloadCase">Vakayı indir (JSON)</button>
    </div>`;
  } else if (hasTruth) {
    truthBlock = `<div class="truth">
      <h3>Test modu</h3>
      <button type="button" class="btn ghost" id="revealTruth">Gerçek saati göster ve karşılaştır</button>
    </div>`;
  }

  el.innerHTML = `
    <section class="top3">
      <h2>En olası 3 saat</h2>
      <div class="cands">${cands}</div>
      <p class="caveat">Bu bir tahmin; yöntemin doğruluğu kanıtlanmış değil.</p>
    </section>

    <div class="refine">
      <button type="button" class="btn add" id="refAdd">+ Yeni bilgi ekle ve yeniden hesapla</button>
      <p class="hint">Ne kadar çok olay, o kadar iyi.</p>
    </div>

    ${truthBlock}

    <details class="card more">
      <summary>Ayrıntılar</summary>
      <div class="chart-card">
        ${chartSvg(result, trueMin)}
        <div class="legend">
          <span><span class="swatch" style="background:var(--day)"></span>Gündüz</span>
          <span><span class="swatch" style="background:var(--night)"></span>Gece</span>
          <span>UTC ${esc(tzText)}</span>
        </div>
      </div>
      <div class="stats">
        <div class="stat"><div class="k">Gündüz doğumu</div><div class="v">${pct(result.pDay)}</div></div>
        <div class="stat"><div class="k">%80 aralık</div><div class="v sm">${segText(result.hpd80)}</div></div>
        <div class="stat"><div class="k">Rastgele tarihlere göre</div><div class="v sm">${result.supported ? 'daha güçlü' : 'ayırt edilemedi'} (p = ${result.pValue.toFixed(2)})</div></div>
      </div>
      <table>
        <thead><tr><th>Olay</th><th>Tarih</th><th class="num">Etki</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
      <p class="hint">Etki: olayın 1. saate verdiği puanın, rastgele bir tarihe göre katı. 1'e yakınsa ayırt edici değil.
        Kare/karşıtlık açıları yüzünden 6–12 saat arayla birden çok tepe görmek normaldir.</p>
      <p class="muted small">Model ${esc(MODEL_VERSION)} · ${result.grid.length} aday · ${PARAMS.gridStepMin} dk adım · ${result.replicates} rastgele tekrar</p>
    </details>
  `;
  $('results').hidden = false;

  const showCand = (i, speakIt) => {
    run.sel = i;
    el.querySelectorAll('.cand').forEach((c) => c.classList.toggle('best', Number(c.dataset.i) === i));
    const chart = candidateChart(input, top[i]);
    const n = scene.showChart(chart);
    return n;
  };
  el.querySelectorAll('.cand').forEach((c) => c.addEventListener('click', () => showCand(Number(c.dataset.i), false)));
  if (trueMin === undefined) {
    run.sel = 0;
    el.querySelector('.top3').scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'start' });
  }

  $('refAdd').addEventListener('click', () => openEventDialog(-1, { rerun: true }));

  $('revealTruth')?.addEventListener('click', () => {
    const [h, m] = $('trueTime').value.split(':').map(Number);
    renderResults(run, h * 60 + m);
  });
  $('downloadCase')?.addEventListener('click', () => downloadCase(run, trueMin));
}

function downloadCase(run, trueMin) {
  const { input } = run;
  const record = {
    id: `k-${Date.now().toString(36)}`,
    split: 'holdout',
    birthDate: input.birthDate,
    lat: input.lat,
    lon: input.lon,
    tz: input.tz,
    trueUtc: localToUtc(input.birthDate, trueMin, input.tz, input.lon).toISOString(),
    timeSource: $('timeSource').value,
    rounded: trueMin % 30 === 0,
    events: input.events,
  };
  const blob = new Blob([JSON.stringify(record, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `vaka-${record.id}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

// ---------- wire up ----------

fillCitySelect();
fillDialogSelects();
const saved = load();
applyState(saved || {});
syncScene();

$('form').addEventListener('submit', run);
$('form').addEventListener('input', () => { updateTzInfo(); save(); syncScene(); });
$('form').addEventListener('change', () => { updateTzInfo(); save(); syncScene(); });
$('addEvent').addEventListener('click', () => openEventDialog());
$('evForm').addEventListener('submit', saveEventFromDialog);
$('dCancel').addEventListener('click', () => dlg.close());
$('dClose').addEventListener('click', () => dlg.close());
$('dDelete').addEventListener('click', () => {
  if (editIndex >= 0) events.splice(editIndex, 1);
  dlg.close();
  renderEvents();
  save();
  syncScene();
});
$('dText').addEventListener('input', () => {
  if (!typeManual) $('dType').value = classifyEvent($('dText').value) || '';
  dialogBadge();
});
$('dType').addEventListener('change', () => { typeManual = !!$('dType').value; dialogBadge(); });
dlg.addEventListener('click', (ev) => { if (ev.target === dlg) dlg.close(); });
$('loadDemo').addEventListener('click', () => {
  applyState(DEMO);
  save();
  syncScene();
  $('error').textContent = '';
  $('demoNote').hidden = false;
});
$('clearAll').addEventListener('click', () => {
  if (!confirm('Formdaki tüm bilgiler silinsin mi?')) return;
  localStorage.removeItem(STORE_KEY);
  applyState({});
  clearNotes();
  $('results').hidden = true;
  scene.showChart(null);
  syncScene();
  $('demoNote').hidden = true;
});
