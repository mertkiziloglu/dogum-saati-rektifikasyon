import { CITIES } from './data/cities.js';
import { EVENT_TYPES, PRECISION, PARAMS, MODEL_VERSION } from './data/model.js';
import { validateInput, scoreAgainstTruth } from './engine/rectify.js';
import { zoneFor, offsetMinutes, fmtOffset, fmtClock, isTzUncertain, localToUtc } from './engine/time.js';
import { formatLon } from './engine/astro.js';

const $ = (id) => document.getElementById(id);
const STORE_KEY = 'rektifikasyon:v1';

// Synthetic demo (positive-control-04 from data/fixtures). Not a real person.
const DEMO = {
  birthDate: '1982-05-13', city: 'Adana', tzMode: 'iana', win: 'full', testMode: true, trueTime: '11:18',
  events: [
    { type: 'career_down', date: '2000-02-20', precision: 'day' },
    { type: 'parent_death', date: '2002-06-20', precision: 'day' },
    { type: 'marriage', date: '2003-05-21', precision: 'day' },
    { type: 'career_up', date: '2004-08-23', precision: 'day' },
    { type: 'marriage', date: '2013-10-04', precision: 'day' },
    { type: 'career_down', date: '2021-11-23', precision: 'day' },
    { type: 'separation', date: '2024-02-03', precision: 'day' },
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

function addEventRow(ev = {}) {
  const node = $('eventRow').content.firstElementChild.cloneNode(true);
  const type = node.querySelector('.ev-type');
  type.append(new Option('Olay türü seçin…', ''));
  for (const [k, v] of Object.entries(EVENT_TYPES)) type.append(new Option(v.label, k));
  const prec = node.querySelector('.ev-prec');
  for (const [k, v] of Object.entries(PRECISION)) prec.append(new Option(v.label, k));
  type.value = ev.type || '';
  node.querySelector('.ev-date').value = ev.date || '';
  prec.value = ev.precision || 'day';
  node.querySelector('.ev-del').addEventListener('click', () => {
    node.remove();
    save();
  });
  $('events').append(node);
}

function readEvents() {
  return [...$('events').querySelectorAll('.event')].map((row) => ({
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
    info.textContent = 'Tarih ve yer seçilince kullanılacak UTC farkı burada görünecek.';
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
  let text = `Kullanılacak fark: ${fmtOffset(off)}`;
  if (tz.kind === 'iana') text += ` (${tz.zone}, o tarihteki kurallara göre)`;
  if (tz.kind === 'lmt') text += ' (doğum yerinin boylamından)';
  if (isTzUncertain(date) && tz.kind === 'iana') {
    text += '. 1970 öncesi saat dilimi kayıtları güvenilir değildir; ailenizden ya da belgeden saatin hangi saat sistemine göre yazıldığını teyit edin.';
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
  $('trueTime').value = s.trueTime || '';
  $('timeSource').value = s.timeSource || 'hastane kaydı';
  $('events').innerHTML = '';
  const evs = s.events && s.events.length ? s.events : [{}, {}, {}, {}, {}];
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
  const events = readEvents().filter((e) => e.type || e.date);
  const input = {
    birthDate: $('birthDate').value,
    lat: p?.lat, lon: p?.lon, tz, window: windowSpec(), events,
  };
  if (!errors.length) errors.push(...validateInput(input));
  return { input, errors, placeName: p?.name };
}

function run(e) {
  e.preventDefault();
  const { input, errors, placeName } = buildInput();
  $('error').textContent = errors.join(' ');
  if (errors.length) return;

  if (worker) worker.terminate();
  worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
  $('run').disabled = true;
  $('run').textContent = 'Hesaplanıyor…';
  $('progress').hidden = false;
  $('bar').style.width = '0%';
  $('results').hidden = true;

  worker.onmessage = ({ data }) => {
    if (data.type === 'progress') {
      $('bar').style.width = `${Math.round(data.f * 100)}%`;
      return;
    }
    $('run').disabled = false;
    $('run').textContent = 'Hesapla';
    $('progress').hidden = true;
    worker.terminate();
    worker = null;
    if (data.type === 'error') {
      $('error').textContent = data.message;
      return;
    }
    lastRun = { input, result: data.result, placeName, state: collectState() };
    renderResults(lastRun);
  };
  worker.onerror = (err) => {
    $('run').disabled = false;
    $('run').textContent = 'Hesapla';
    $('progress').hidden = true;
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

function renderResults(run, trueMin = undefined) {
  const { input, result } = run;
  const el = $('results');
  const supported = result.supported;
  const evLabel = (t) => EVENT_TYPES[t]?.label || t;

  const verdict = `<div class="verdict no">
       <h2>Bu sonuç ne kadar güvenilir?</h2>
       <p>Tek bir kişinin olay listesinden, saatin doğru bulunup bulunmadığı <b>anlaşılamaz</b>.
         Aşağıdaki saatler, modelin kendi varsayımlarına göre en uygun olanlardır; modelin gerçek hayatta işe yaradığı kanıtlanmış değildir.</p>
       <p>Rastgele tarih karşılaştırması bu kişi için: <b>${supported ? 'rastgeleden güçlü' : 'rastgeleden ayırt edilemedi'}</b>.
         Ama bu kontrol tek kişide neredeyse hiç ayırt edici değil: sentetik testlerimizde, sinyal bilerek yerleştirildiğinde
         vakaların yalnızca ~%7'sinde, hiç sinyal yokken de ~%6'sında “rastgeleden güçlü” dedi.</p>
       <p>Aracın işe yarayıp yaramadığı ancak doğum saati belgeli <b>en az 30–45 kişiyle</b> yapılan bir testte anlaşılır (aşağıdaki Test modu).</p>
       <p class="pv">p = ${result.pValue.toFixed(3)} · ${result.replicates} rastgele tekrar</p>
     </div>`;

  const cands = result.peaks.map((p, i) => `
    <div class="cand">
      <div class="rank">${i + 1}. aday</div>
      <div class="time">${fmtClock(p.min)}</div>
      <div class="meta">Yükselen ${esc(formatLon(p.asc))}</div>
      <div class="meta">MC ${esc(formatLon(p.mc))}</div>
      <div class="meta">±20 dk olasılığı ${pct(p.mass)} · ${p.isDay ? 'gündüz' : 'gece'}</div>
    </div>`).join('');

  const rows = result.perEvent.map((e) => {
    const ratio = e.nullMean > 0 ? e.score / e.nullMean : 0;
    return `<tr>
      <td>${esc(evLabel(e.type))}</td>
      <td>${esc(e.date)}${e.precision !== 'day' ? ` <span class="muted">(${esc(PRECISION[e.precision].label.toLowerCase())})</span>` : ''}</td>
      <td class="num">${e.score.toFixed(2)}</td>
      <td class="num">${e.nullMean.toFixed(2)}</td>
      <td class="num">${ratio.toFixed(2)}×</td>
    </tr>`;
  }).join('');

  const tzText = result.offsetsUsed.map(fmtOffset).join(', ');
  const hasTruth = $('testMode').checked && $('trueTime').value;

  let truthBlock = '';
  if (hasTruth && Number.isFinite(trueMin) && scoreAgainstTruth(input, result, trueMin).outsideWindow) {
    truthBlock = `<div class="truth">
      <h3>Test sonucu: gerçek saat ${fmtClock(trueMin)}</h3>
      <p>Gerçek saat, seçtiğiniz arama aralığının <b>dışında</b> kalıyor, bu yüzden karşılaştırma yapılamadı.
        Testi “Hiç bilmiyorum (tüm gün aranır)” seçeneğiyle tekrarlayın.</p>
    </div>`;
  } else if (hasTruth && Number.isFinite(trueMin)) {
    const s = scoreAgainstTruth(input, result, trueMin);
    truthBlock = `<div class="truth">
      <h3>Test sonucu: gerçek saat ${fmtClock(trueMin)}</h3>
      <ul>
        <li>1. adayın hatası: <b>${Math.round(s.errorMin)} dakika</b>
          (rastgele bir tahminin ortalama hatası ≈ ${Math.round(s.baseline.randomExpErr)} dk)</li>
        <li>Gerçek saat, aday saatler arasında olasılığa göre <b>üst ${pct(1 - s.rankPct + 1 / result.grid.length)}</b> içinde
          (rastgele olsaydı ortalama üst %50)</li>
        <li>Gerçek saatin ±60 dk'sına düşen olasılık: ${pct(s.massNear60, 1)} (şans: ${pct(s.baseline.massNear60, 1)})</li>
        <li>Yükselen burç ${s.ascSignHit ? '<b>doğru</b>' : 'yanlış'}
          (rastgele saat ${pct(s.baseline.ascSign)} ihtimalle tutturur) ·
          gündüz/gece ${s.sectHit ? '<b>doğru</b>' : 'yanlış'}</li>
        <li>%80 aralık gerçek saati ${s.in80 ? 'içeriyor' : 'içermiyor'}</li>
      </ul>
      <p class="hint">Tek bir kişi hiçbir şey kanıtlamaz. Aracı gerçekten sınamak için en az 30, tercihen 45 kişilik bir test gerekir
        (bkz. <code>docs/TEST_PLANI.md</code>). Bu vakayı test veri setine eklemek için indirin.</p>
      <button type="button" class="btn ghost" id="downloadCase">Vakayı JSON olarak indir</button>
    </div>`;
  } else if (hasTruth) {
    truthBlock = `<div class="truth">
      <h3>Test modu</h3>
      <p>Gerçek saati girdiniz ama henüz göstermedik, böylece önce tahmini görebildiniz.</p>
      <button type="button" class="btn ghost" id="revealTruth">Gerçek saati göster ve karşılaştır</button>
    </div>`;
  }

  el.innerHTML = `
    ${verdict}
    <section class="card chart-card">
      <h2>Aday saatlerin olasılık dağılımı</h2>
      ${chartSvg(result, trueMin)}
      <div class="legend">
        <span><span class="swatch" style="background:var(--day)"></span>Güneş ufkun üstünde (gündüz)</span>
        <span><span class="swatch" style="background:var(--night)"></span>Gece</span>
        <span>Kullanılan UTC farkı: ${esc(tzText)}</span>
      </div>
    </section>
    <section class="card">
      <h2>En olası 3 saat</h2>
      <div class="cands">${cands}</div>
      <div class="stats">
        <div class="stat"><div class="k">Gündüz doğumu olasılığı</div><div class="v">${pct(result.pDay)}</div></div>
        <div class="stat"><div class="k">%50 aralık</div><div class="v" style="font-size:14px">${segText(result.hpd50)}</div></div>
        <div class="stat"><div class="k">%80 aralık</div><div class="v" style="font-size:14px">${segText(result.hpd80)}</div></div>
      </div>
      <p class="hint" style="margin-top:12px">Aralıklar “model doğruysa” geçerlidir: sentetik testte model doğru kabul edildiğinde %80'lik aralık gerçek saati %84 oranında içerdi. Model yanlışsa bir anlam taşımazlar.
        Kare ve karşıtlık açıları yüzünden aynı olaylar 6 veya 12 saat ötedeki saatlere de puan verebilir; bu yüzden birden fazla tepe görmek normaldir.</p>
    </section>
    <section class="card">
      <h2>Olayların 1. adaya katkısı</h2>
      <table>
        <thead><tr><th>Olay</th><th>Tarih</th><th class="num">Puan</th><th class="num">Rastgele ort.</th><th class="num">Oran</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
      <p class="hint" style="margin-top:10px">“Rastgele ort.”: aynı olay türü, rastgele tarihlerde bu saate kaç puan getiriyor. Oran 1'e yakınsa o olay ayırt edici değil.</p>
    </section>
    ${truthBlock}
    <p class="muted" style="font-size:13px">Model ${esc(MODEL_VERSION)} · ${result.grid.length} aday saat · ${PARAMS.gridStepMin} dakikalık adım</p>
  `;
  el.hidden = false;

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
applyState(load() || {});

$('form').addEventListener('submit', run);
$('form').addEventListener('input', () => { updateTzInfo(); save(); });
$('form').addEventListener('change', () => { updateTzInfo(); save(); });
$('addEvent').addEventListener('click', () => { addEventRow(); save(); });
$('loadDemo').addEventListener('click', () => {
  applyState(DEMO);
  save();
  $('error').textContent = '';
  $('demoNote').hidden = false;
});
$('clearAll').addEventListener('click', () => {
  if (!confirm('Formdaki tüm bilgiler silinsin mi?')) return;
  localStorage.removeItem(STORE_KEY);
  applyState({});
  $('results').hidden = true;
  $('demoNote').hidden = true;
});
