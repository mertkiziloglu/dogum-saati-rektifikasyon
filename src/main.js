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

const typingQueue = [];
let typing = false;
function say(lines, { instant = false } = {}) {
  for (const l of [].concat(lines)) typingQueue.push({ text: l, instant });
  if (!typing) nextLine();
}
function nextLine() {
  const item = typingQueue.shift();
  if (!item) { typing = false; return; }
  typing = true;
  const box = $('oracleMsgs');
  const p = document.createElement('p');
  box.append(p);
  while (box.children.length > 4) box.firstElementChild.remove();
  [...box.children].forEach((c, i, arr) => c.classList.toggle('old', i < arr.length - 1));
  const fast = item.instant || matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (fast) { p.textContent = item.text; setTimeout(nextLine, 50); return; }
  let i = 0;
  const step = () => {
    i += Math.max(1, Math.round(item.text.length / 60));
    p.textContent = item.text.slice(0, i);
    if (i < item.text.length) setTimeout(step, 18);
    else setTimeout(nextLine, 350);
  };
  step();
}

let natal = null;
let spokenBirth = '';
let spokenCity = '';
const eventCache = new Map();
const spokenEvents = new Set();

function syncScene({ speak = true } = {}) {
  const date = $('birthDate').value;
  const y = Number(date.slice(0, 4));
  if (/^\d{4}-\d{2}-\d{2}$/.test(date) && y >= 1800 && y <= 2100) {
    if (date !== spokenBirth) {
      const r = birthReading(date);
      natal = r.planets;
      scene.setBirth(y, r.planets);
      if (speak) say(r.lines);
      spokenBirth = date;
      eventCache.clear();
    }
  } else if (spokenBirth) {
    spokenBirth = '';
    natal = null;
    scene.clearBirth();
  }

  const p = place();
  if (p && Number.isFinite(p.lat) && Number.isFinite(p.lon)) {
    const key = `${p.lat},${p.lon}`;
    scene.setCity({ lat: p.lat, lon: p.lon, name: `${p.name.toLocaleUpperCase('tr')}  ${Math.abs(p.lat).toFixed(2)}°${p.lat >= 0 ? 'K' : 'G'} ${Math.abs(p.lon).toFixed(2)}°${p.lon >= 0 ? 'D' : 'B'}` });
    if (key !== spokenCity && speak && $('city').value !== 'manual') say(cityReading(p));
    spokenCity = key;
  } else {
    scene.setCity(null);
    spokenCity = '';
  }

  const list = [];
  if (natal) {
    for (const e of readEvents()) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(e.date) || e.date <= spokenBirth || !(e.type || e.text)) continue;
      const key = `${e.date}|${e.type}`;
      if (!eventCache.has(key)) eventCache.set(key, eventReading(e, spokenBirth, natal));
      const r = eventCache.get(key);
      list.push({ key, lon: r.lon, label: e.date.slice(0, 4) });
      if (!spokenEvents.has(key)) {
        spokenEvents.add(key);
        if (speak) say(r.text);
      }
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

const EXAMPLES = [
  'ör. Evlendim',
  'ör. En yakın arkadaşımla aramız bozuldu',
  'ör. Babamı kaybettim',
  'ör. İstanbul’a taşındım',
  'ör. İşten çıkarıldım',
  'ör. Üniversiteden mezun oldum',
  'ör. Trafik kazası geçirdim',
];

function setBadge(node) {
  const badge = node.querySelector('.ev-badge');
  const text = node.querySelector('.ev-text').value.trim();
  const type = node.querySelector('.ev-type').value;
  node.classList.toggle('needs-type', !!text && !type);
  if (!text) badge.textContent = type ? 'Tür:' : '';
  else if (!type) badge.textContent = 'Türünü anlayamadık, seç:';
  else badge.textContent = node.dataset.manual ? 'Tür:' : 'Anladığımız:';
}

function addEventRow(ev = {}) {
  const node = $('eventRow').content.firstElementChild.cloneNode(true);
  const text = node.querySelector('.ev-text');
  const type = node.querySelector('.ev-type');
  type.append(new Option('Tür seçin…', ''));
  for (const [k, v] of Object.entries(EVENT_TYPES)) type.append(new Option(v.label, k));
  const prec = node.querySelector('.ev-prec');
  for (const [k, v] of Object.entries(PRECISION)) prec.append(new Option(v.label, k));
  text.placeholder = EXAMPLES[$('events').children.length % EXAMPLES.length];
  text.value = ev.text || '';
  type.value = ev.type || '';
  if (ev.type && ev.text && classifyEvent(ev.text) !== ev.type) node.dataset.manual = '1';
  if (ev.type && !ev.text) node.dataset.manual = '1';
  node.querySelector('.ev-date').value = ev.date || '';
  prec.value = ev.precision || 'day';
  text.addEventListener('input', () => {
    if (!node.dataset.manual) type.value = classifyEvent(text.value) || '';
    setBadge(node);
  });
  type.addEventListener('change', () => {
    node.dataset.manual = type.value ? '1' : '';
    setBadge(node);
  });
  node.querySelector('.ev-del').addEventListener('click', () => {
    node.remove();
    save();
    syncScene();
  });
  setBadge(node);
  $('events').append(node);
  return node;
}

function readEvents() {
  return [...$('events').querySelectorAll('.event')].map((row) => ({
    text: row.querySelector('.ev-text').value.trim(),
    type: row.querySelector('.ev-type').value,
    date: row.querySelector('.ev-date').value,
    precision: row.querySelector('.ev-prec').value,
  }));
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
  $('events').innerHTML = '';
  const evs = s.events && s.events.length ? s.events : [{}, {}, {}];
  for (const e of evs) addEventRow(e);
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
  const all = readEvents().filter((e) => e.text || e.type || e.date);
  for (const e of all) {
    if (e.text && !e.type) errors.push(`“${e.text}” için bir tür seç.`);
    if ((e.text || e.type) && !e.date) errors.push(`“${e.text || EVENT_TYPES[e.type]?.label}” için tarih gir.`);
  }
  // The engine only sees type/date/precision; free text stays in this browser.
  const events = all.map(({ type, date, precision }) => ({ type, date, precision }));
  const input = {
    birthDate: $('birthDate').value,
    lat: p?.lat, lon: p?.lon, tz, window: windowSpec(), events,
  };
  if (!errors.length) errors.push(...validateInput(input));
  return { input, errors, placeName: p?.name, texts: all.map((e) => e.text) };
}

function run(e) {
  e.preventDefault();
  const { input, errors, placeName, texts } = buildInput();
  $('error').textContent = errors.join(' ');
  if (errors.length) return;

  if (worker) worker.terminate();
  worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
  $('run').disabled = true;
  $('run').textContent = 'Hesaplanıyor…';
  $('progress').hidden = false;
  $('bar').style.width = '0%';
  $('results').hidden = true;
  scene.showChart(null);
  scene.setScan(0);
  say('Günün her dört dakikasını tek tek deniyorum; her biri için gökyüzünü yeniden kuruyorum…');

  worker.onmessage = ({ data }) => {
    if (data.type === 'progress') {
      $('bar').style.width = `${Math.round(data.f * 100)}%`;
      scene.setScan(data.f);
      return;
    }
    $('run').disabled = false;
    $('run').textContent = 'Doğum saatini hesapla';
    $('progress').hidden = true;
    scene.setScan(null);
    worker.terminate();
    worker = null;
    if (data.type === 'error') {
      $('error').textContent = data.message;
      return;
    }
    lastRun = { input, texts, result: data.result, placeName, state: collectState() };
    renderResults(lastRun);
  };
  worker.onerror = (err) => {
    $('run').disabled = false;
    $('run').textContent = 'Doğum saatini hesapla';
    $('progress').hidden = true;
    scene.setScan(null);
    $('error').textContent = `Beklenmeyen hata: ${err.message}`;
  };
  worker.postMessage(input);
}

// ---------- results ----------

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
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
  const el = $('results');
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

  const precOpts = Object.entries(PRECISION).map(([k, v]) => `<option value="${k}">${esc(v.label)}</option>`).join('');

  el.innerHTML = `
    <section class="top3">
      <h2>En olası 3 saat</h2>
      <div class="cands">${cands}</div>
      <p class="caveat">Bu bir tahmin; yöntemin doğruluğu kanıtlanmış değil.</p>
    </section>

    <section class="card refine">
      <h2>Sonucu netleştir</h2>
      <p class="hint">Aklına gelen başka bir olayı kendi cümlenle yaz. Ne kadar çok olay, o kadar iyi.</p>
      <div class="refine-row">
        <input type="text" id="refText" maxlength="140" placeholder="ör. En sevdiğim arkadaşımı kaybettim, aramız bozuldu" />
        <input type="date" id="refDate" aria-label="Ne zaman?" />
        <select id="refPrec" aria-label="Tarih kesinliği">${precOpts}</select>
      </div>
      <div class="refine-foot">
        <span class="ev-badge" id="refBadge"></span>
        <select id="refType" aria-label="Olay türü"><option value="">Tür seçin…</option>${Object.entries(EVENT_TYPES).map(([k, v]) => `<option value="${k}">${esc(v.label)}</option>`).join('')}</select>
        <button type="button" class="btn primary sm" id="refGo">Ekle ve yeniden hesapla</button>
      </div>
      <p class="error" id="refError"></p>
    </section>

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
  el.hidden = false;

  const showCand = (i, speakIt) => {
    run.sel = i;
    el.querySelectorAll('.cand').forEach((c) => c.classList.toggle('best', Number(c.dataset.i) === i));
    const chart = candidateChart(input, top[i]);
    const n = scene.showChart(chart);
    if (speakIt) say(resultReading({ label: fmtClock(top[i].min) }, chart, n));
  };
  el.querySelectorAll('.cand').forEach((c) => c.addEventListener('click', () => showCand(Number(c.dataset.i), false)));
  if (trueMin === undefined) showCand(0, true);

  const refText = $('refText');
  const refType = $('refType');
  let refManual = false;
  const refBadge = () => {
    const t = refText.value.trim();
    $('refBadge').textContent = !t ? '' : !refType.value ? 'Türünü anlayamadık, seç:' : refManual ? 'Tür:' : 'Anladığımız:';
  };
  refText.addEventListener('input', () => {
    if (!refManual) refType.value = classifyEvent(refText.value) || '';
    refBadge();
  });
  refType.addEventListener('change', () => { refManual = !!refType.value; refBadge(); });
  $('refGo').addEventListener('click', () => {
    const ev = { text: refText.value.trim(), type: refType.value, date: $('refDate').value, precision: $('refPrec').value };
    const errs = [];
    if (!ev.text && !ev.type) errs.push('Ne olduğunu yaz.');
    else if (!ev.type) errs.push('Bir tür seç.');
    if (!ev.date) errs.push('Tarih gir.');
    $('refError').textContent = errs.join(' ');
    if (errs.length) return;
    // Replace an empty row if there is one, otherwise append.
    const empty = [...$('events').querySelectorAll('.event')].find((r) => !r.querySelector('.ev-text').value && !r.querySelector('.ev-date').value);
    if (empty) empty.remove();
    addEventRow(ev);
    save();
    syncScene();
    $('form').requestSubmit();
  });

  $('revealTruth')?.addEventListener('click', () => {
    const [h, m] = $('trueTime').value.split(':').map(Number);
    renderResults(run, h * 60 + m);
  });
  $('downloadCase')?.addEventListener('click', () => downloadCase(run, trueMin));
  if (trueMin === undefined) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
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
const saved = load();
applyState(saved || {});
for (const e of readEvents()) if (e.date) spokenEvents.add(`${e.date}|${e.type}`);
syncScene({ speak: false });
say(saved && saved.birthDate
  ? 'Önceki girişlerin yüklendi. Gökyüzü kaldığın yerden kuruldu.'
  : 'Doğum tarihini ve yerini gir; gökyüzünü o güne göre kuracağım.');

$('form').addEventListener('submit', run);
$('form').addEventListener('input', () => { updateTzInfo(); save(); syncScene(); });
$('form').addEventListener('change', () => { updateTzInfo(); save(); syncScene(); });
$('addEvent').addEventListener('click', () => { addEventRow(); save(); });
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
  $('results').hidden = true;
  spokenEvents.clear();
  scene.showChart(null);
  syncScene();
  $('demoNote').hidden = true;
});
