// Animated sky behind the form (Canvas 2D, no dependencies).
//
// Every beat is driven by real data: the birth year spins the globe, the
// planets land on the zodiac ring at their computed longitudes, the city pin
// sits at its real coordinates, each event becomes a shooting star, the
// worker's progress drives the scan, and the final "lined world" is the
// actual chart (ASC/MC axes + aspects) of the selected candidate.

import { LAND_MASK, COASTLINES } from './data/land.js';

const TAU = Math.PI * 2;
const DEG = Math.PI / 180;
const GLYPHS = ['♈', '♉', '♊', '♋', '♌', '♍', '♎', '♏', '♐', '♑', '♒', '♓'].map((g) => g + '︎');
const PLANET_GLYPH = {
  Sun: '☉', Moon: '☽', Mercury: '☿', Venus: '♀', Mars: '♂',
  Jupiter: '♃', Saturn: '♄', Uranus: '♅', Neptune: '♆', Pluto: '♇',
};
const PLANET_COLOR = {
  Sun: '#ffd27a', Moon: '#e9ecff', Mercury: '#b8f0ff', Venus: '#ffb8e6', Mars: '#ff8f7a',
  Jupiter: '#ffe0a8', Saturn: '#e8d39a', Uranus: '#9ff3ff', Neptune: '#a9b8ff', Pluto: '#d0a8ff',
};
const ASPECTS = [
  { a: 0, orb: 7, hard: true },
  { a: 60, orb: 4, hard: false },
  { a: 90, orb: 6, hard: true },
  { a: 120, orb: 6, hard: false },
  { a: 180, orb: 7, hard: true },
];

const easeOut = (x) => 1 - Math.pow(1 - x, 3);
const easeInOut = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const clamp01 = (x) => Math.max(0, Math.min(1, x));
const lerp = (a, b, t) => a + (b - a) * t;
const angLerp = (a, b, t) => a + (((((b - a) % TAU) + TAU + Math.PI) % TAU) - Math.PI) * t;

function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createScene(canvas, { onYear } = {}) {
  const ctx = canvas.getContext('2d');
  const llToXyz = (lat, lon) => [Math.cos(lat) * Math.sin(lon), Math.sin(lat), Math.cos(lat) * Math.cos(lon)];
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const rand = mulberry(7);

  let W = 0;
  let H = 0;
  let dpr = 1;
  let cx = 0;
  let cy = 0;
  let R = 100;

  // background stars
  const stars = Array.from({ length: 520 }, () => ({
    x: rand(), y: rand(), r: rand() ** 3 * 1.6 + 0.3, a: 0.25 + rand() * 0.75, f: 0.5 + rand() * 2, p: rand() * TAU,
  }));
  // globe dots on land only (fibonacci sphere filtered by the Natural Earth mask)
  const maskBits = Uint8Array.from(atob(LAND_MASK), (c) => c.charCodeAt(0));
  const isLand = (lat, lon) => {
    const r = Math.min(179, Math.max(0, Math.floor(90 - lat)));
    const c = ((Math.floor(lon + 180) % 360) + 360) % 360;
    const k = r * 360 + c;
    return (maskBits[k >> 3] >> (k & 7)) & 1;
  };
  const dots = [];
  const N = 7000;
  for (let i = 0; i < N; i++) {
    const y = 1 - (2 * (i + 0.5)) / N;
    const r = Math.sqrt(1 - y * y);
    const th = i * Math.PI * (3 - Math.sqrt(5));
    const x = Math.cos(th) * r;
    const z = Math.sin(th) * r;
    if (isLand(Math.asin(y) / DEG, Math.atan2(x, z) / DEG)) dots.push([x, y, z]);
  }
  const coasts = COASTLINES.map((ring) => {
    const pts = [];
    for (let i = 0; i < ring.length; i += 2) pts.push(llToXyz((ring[i + 1] / 10) * DEG, (ring[i] / 10) * DEG));
    pts.push(pts[0]);
    return pts;
  });

  const S = {
    t: 0,
    rot: 0,               // globe spin (rad)
    spin: reduced ? 0 : 0.12,
    tilt: 0.38,
    ringRot: 0,
    ringRotTarget: null,
    ringTilt: 0.42,
    birth: null,          // { year, planets }
    planets: {},          // name -> { lon, from, start }
    city: null,           // { lat, lon, start }
    rotTarget: null,
    yearAnim: null,
    events: [],           // { key, lon, h, start, label }
    scan: null,           // { f }
    chart: null,          // { asc, mc, aspects, start }
    lined: 0,             // 0 dots -> 1 lined globe
  };

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = canvas.clientWidth;
    H = canvas.clientHeight;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (W >= 900) {
      cx = W * 0.7;
      cy = H * 0.5;
      R = Math.min(W * 0.13, H * 0.2);
    } else {
      cx = W / 2;
      cy = Math.min(H * 0.25, 230);
      R = Math.min(W * 0.2, H * 0.11);
    }
  }

  // ---------- projection ----------
  // Globe: Earth-fixed lat/lon -> screen, with spin + tilt.
  function globePoint(x, y, z) {
    const c = Math.cos(S.rot);
    const s = Math.sin(S.rot);
    const x1 = x * c + z * s;
    const z1 = -x * s + z * c;
    const ct = Math.cos(S.tilt);
    const st = Math.sin(S.tilt);
    const y2 = y * ct - z1 * st;
    const z2 = y * st + z1 * ct;
    return [cx + x1 * R, cy - y2 * R, z2];
  }

  // Ring: ecliptic longitude (deg) at radius k*R, height h*R above the ring plane.
  function ringPoint(lonDeg, k, h = 0) {
    const a = lonDeg * DEG + S.ringRot;
    const x = Math.cos(a) * k;
    const z = -Math.sin(a) * k;
    const ct = Math.cos(S.ringTilt);
    const st = Math.sin(S.ringTilt);
    const y2 = h * ct - z * st;
    const z2 = h * st + z * ct;
    return [cx + x * R, cy - y2 * R, z2];
  }

  // ---------- drawing ----------
  function drawBackground() {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#07061a');
    g.addColorStop(1, '#0d0a24');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    const neb = (x, y, r, col) => {
      const n = ctx.createRadialGradient(x, y, 0, x, y, r);
      n.addColorStop(0, col);
      n.addColorStop(1, 'transparent');
      ctx.fillStyle = n;
      ctx.fillRect(0, 0, W, H);
    };
    neb(cx - R * 2.5, cy - R * 1.8, R * 4, 'rgba(110,80,255,0.16)');
    neb(cx + R * 2.2, cy + R * 1.6, R * 3.5, 'rgba(220,90,255,0.10)');
    neb(W * 0.1, H * 0.9, Math.max(W, H) * 0.5, 'rgba(40,120,255,0.07)');

    for (const s of stars) {
      const tw = reduced ? 1 : 0.6 + 0.4 * Math.sin(S.t * s.f + s.p);
      const px = ((s.x * W + S.rot * 6 * s.r) % W + W) % W;
      ctx.globalAlpha = s.a * tw;
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.arc(px, s.y * H, s.r, 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawRing(front) {
    const k = 1.62;
    ctx.lineWidth = 1;
    // ring band
    ctx.beginPath();
    let first = true;
    for (let d = 0; d <= 360; d += 3) {
      const [x, y, z] = ringPoint(d, k);
      if ((z >= 0) !== front) { first = true; continue; }
      if (first) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      first = false;
    }
    ctx.strokeStyle = front ? 'rgba(200,190,255,0.55)' : 'rgba(200,190,255,0.18)';
    ctx.stroke();
    ctx.beginPath();
    first = true;
    for (let d = 0; d <= 360; d += 3) {
      const [x, y, z] = ringPoint(d, k + 0.22);
      if ((z >= 0) !== front) { first = true; continue; }
      if (first) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      first = false;
    }
    ctx.strokeStyle = front ? 'rgba(200,190,255,0.35)' : 'rgba(200,190,255,0.12)';
    ctx.stroke();

    // sign dividers + glyphs
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `${Math.max(11, R * 0.13)}px "Apple Symbols","Segoe UI Symbol","Noto Sans Symbols 2",serif`;
    for (let i = 0; i < 12; i++) {
      const [x1, y1, z1] = ringPoint(i * 30, k);
      const [x2, y2] = ringPoint(i * 30, k + 0.22);
      if ((z1 >= 0) === front) {
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.strokeStyle = front ? 'rgba(200,190,255,0.4)' : 'rgba(200,190,255,0.12)';
        ctx.stroke();
      }
      const [gx, gy, gz] = ringPoint(i * 30 + 15, k + 0.11);
      if ((gz >= 0) === front) {
        ctx.fillStyle = front ? 'rgba(230,225,255,0.9)' : 'rgba(230,225,255,0.3)';
        ctx.fillText(GLYPHS[i], gx, gy);
      }
    }

    // scan arc
    if (S.scan && front) {
      ctx.beginPath();
      const end = 360 * S.scan.f;
      for (let d = 0; d <= end; d += 2) {
        const [x, y] = ringPoint(d, k + 0.11);
        if (d === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = 'rgba(255,200,120,0.9)';
      ctx.lineWidth = 3;
      ctx.shadowColor = '#ffb86b';
      ctx.shadowBlur = 12;
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.lineWidth = 1;
    }
  }

  function drawGlobe() {
    // atmosphere (behind the body)
    const atm = ctx.createRadialGradient(cx, cy, R * 0.98, cx, cy, R * 1.3);
    atm.addColorStop(0, 'rgba(140,120,255,0.38)');
    atm.addColorStop(1, 'rgba(140,120,255,0)');
    ctx.fillStyle = atm;
    ctx.beginPath();
    ctx.arc(cx, cy, R * 1.3, 0, TAU);
    ctx.fill();
    // body with a day/night terminator
    const body = ctx.createRadialGradient(cx - R * 0.45, cy - R * 0.45, R * 0.05, cx, cy, R * 1.05);
    body.addColorStop(0, '#3a3488');
    body.addColorStop(0.55, '#16134a');
    body.addColorStop(1, '#070620');
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, TAU);
    ctx.fill();

    // dots (fade out as the globe becomes "lined")
    const dotA = 1 - S.lined * 0.55;
    const ds = Math.max(1.3, R / 90);
    ctx.fillStyle = '#c9c0ff';
    for (const [x, y, z] of dots) {
      const [px, py, pz] = globePoint(x, y, z);
      if (pz < 0) continue;
      ctx.globalAlpha = (0.25 + 0.75 * pz) * dotA;
      ctx.fillRect(px - ds / 2, py - ds / 2, ds, ds);
    }
    ctx.globalAlpha = 1;

    // graticule
    const lineA = 0.12 + S.lined * 0.45;
    const seg = (pts) => {
      ctx.beginPath();
      let pen = false;
      for (const p of pts) {
        const [px, py, pz] = globePoint(...p);
        if (pz < 0) { pen = false; continue; }
        if (!pen) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        pen = true;
      }
      ctx.stroke();
    };
    // coastlines
    ctx.strokeStyle = `rgba(220,212,255,${0.28 + S.lined * 0.5})`;
    ctx.lineWidth = 1 + S.lined * 0.4;
    for (const c of coasts) seg(c);
    ctx.strokeStyle = `rgba(170,160,255,${lineA})`;
    ctx.lineWidth = 1;
    for (let lon = 0; lon < 360; lon += 20) {
      const pts = [];
      for (let lat = -90; lat <= 90; lat += 5) pts.push(llToXyz(lat * DEG, lon * DEG));
      seg(pts);
    }
    for (let lat = -60; lat <= 60; lat += 20) {
      const pts = [];
      for (let lon = 0; lon <= 360; lon += 5) pts.push(llToXyz(lat * DEG, lon * DEG));
      seg(pts);
    }
    // rim
    ctx.strokeStyle = 'rgba(190,175,255,0.6)';
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, TAU);
    ctx.stroke();
  }

  function drawCity() {
    if (!S.city) return;
    const age = S.t - S.city.start;
    const [px, py, pz] = globePoint(...llToXyz(S.city.lat * DEG, S.city.lon * DEG));
    if (pz < -0.05) return;
    const [bx, by] = globePoint(...llToXyz(S.city.lat * DEG, S.city.lon * DEG).map((v) => v * 1.35));
    const grow = easeOut(clamp01(age / 0.8));
    ctx.strokeStyle = `rgba(255,214,140,${0.8 * grow})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(lerp(px, bx, grow), lerp(py, by, grow));
    ctx.stroke();
    const pulse = (age * 0.8) % 1;
    ctx.strokeStyle = `rgba(255,214,140,${1 - pulse})`;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(px, py, 4 + pulse * 18, 0, TAU);
    ctx.stroke();
    ctx.fillStyle = '#ffd68c';
    ctx.shadowColor = '#ffd68c';
    ctx.shadowBlur = 14;
    ctx.beginPath();
    ctx.arc(px, py, 4, 0, TAU);
    ctx.fill();
    ctx.shadowBlur = 0;
    if (S.city.name) {
      ctx.font = '600 13px ui-sans-serif, system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillStyle = `rgba(255,230,190,${grow})`;
      ctx.fillText(S.city.name, lerp(px, bx, grow) + 8, lerp(py, by, grow));
    }
  }

  function planetPos(name) {
    const p = S.planets[name];
    const k = 1.42;
    const age = S.t - p.start;
    const f = easeOut(clamp01(age / 1.6));
    const lon = p.from + (((p.lon - p.from + 540) % 360) - 180) * f;
    const h = (1 - f) * 2.2;
    return { pos: ringPoint(lon, k + (1 - f) * 0.8, h), f };
  }

  function drawPlanets(front) {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const name of Object.keys(S.planets)) {
      const { pos: [x, y, z], f } = planetPos(name);
      if ((z >= 0) !== front) continue;
      const col = PLANET_COLOR[name];
      const r = name === 'Sun' ? 6 : name === 'Moon' ? 5 : 3.5;
      ctx.globalAlpha = front ? 1 : 0.45;
      ctx.fillStyle = col;
      ctx.shadowColor = col;
      ctx.shadowBlur = 16;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, TAU);
      ctx.fill();
      ctx.shadowBlur = 0;
      if (f > 0.6) {
        ctx.globalAlpha = (front ? 0.95 : 0.4) * clamp01((f - 0.6) / 0.4);
        ctx.font = `${Math.max(12, R * 0.12)}px "Apple Symbols","Segoe UI Symbol","Noto Sans Symbols 2",serif`;
        ctx.fillText(PLANET_GLYPH[name] + '︎', x, y - r - 9);
      }
    }
    ctx.globalAlpha = 1;
  }

  function eventPos(ev) {
    const [x, y, z] = ringPoint(ev.lon, 1.95 + ev.k * 0.6, ev.h);
    const m = 28;
    return [Math.max(m, Math.min(W - m, x)), Math.max(m, Math.min(H - m, y)), z];
  }

  function drawEvents() {
    if (!S.events.length) return;
    // constellation lines (chronological)
    const done = S.events.filter((e) => S.t - e.start > 1.1);
    const lineA = S.chart ? 0.55 : 0.28;
    ctx.strokeStyle = `rgba(190,215,255,${lineA})`;
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 5]);
    ctx.beginPath();
    done.forEach((e, i) => {
      const [x, y] = eventPos(e);
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.stroke();
    ctx.setLineDash([]);

    for (const e of S.events) {
      const age = S.t - e.start;
      const [tx, ty] = eventPos(e);
      if (age < 1.1 && !reduced) {
        // shooting star
        const f = easeInOut(clamp01(age / 1.1));
        const sx = e.sx * W;
        const sy = -20;
        const x = lerp(sx, tx, f);
        const y = lerp(sy, ty, f);
        const tail = ctx.createLinearGradient(x, y, lerp(sx, tx, Math.max(0, f - 0.25)), lerp(sy, ty, Math.max(0, f - 0.25)));
        tail.addColorStop(0, 'rgba(255,255,255,0.95)');
        tail.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.strokeStyle = tail;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(lerp(sx, tx, Math.max(0, f - 0.25)), lerp(sy, ty, Math.max(0, f - 0.25)));
        ctx.stroke();
        ctx.fillStyle = '#fff';
        ctx.beginPath();
        ctx.arc(x, y, 2.2, 0, TAU);
        ctx.fill();
        continue;
      }
      const flare = reduced ? 0 : Math.max(0, 1 - (age - 1.1) / 0.8);
      const tw = reduced ? 1 : 0.75 + 0.25 * Math.sin(S.t * 2 + e.p);
      const r = 2.4 + flare * 6;
      ctx.fillStyle = '#eaf2ff';
      ctx.shadowColor = '#bcd4ff';
      ctx.shadowBlur = 12 + flare * 20;
      ctx.globalAlpha = tw;
      ctx.beginPath();
      // four-point star
      ctx.moveTo(tx, ty - r * 2.2);
      ctx.quadraticCurveTo(tx, ty, tx + r * 2.2, ty);
      ctx.quadraticCurveTo(tx, ty, tx, ty + r * 2.2);
      ctx.quadraticCurveTo(tx, ty, tx - r * 2.2, ty);
      ctx.quadraticCurveTo(tx, ty, tx, ty - r * 2.2);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.globalAlpha = 0.6 * tw;
      ctx.font = '11px ui-sans-serif, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#cdd8ff';
      ctx.fillText(e.label, tx, ty + 16);
      ctx.globalAlpha = 1;
    }
  }

  function drawChart() {
    if (!S.chart) return;
    const age = S.t - S.chart.start;
    const k = 1.42;
    // aspect chords between planets
    S.chart.aspects.forEach((asp, i) => {
      const f = easeOut(clamp01((age - 0.6 - i * 0.07) / 0.7));
      if (f <= 0) return;
      const [x1, y1] = planetPos(asp.p1).pos;
      const [x2, y2] = planetPos(asp.p2).pos;
      ctx.strokeStyle = asp.hard ? `rgba(255,120,150,${0.7 * f})` : `rgba(120,220,255,${0.7 * f})`;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(lerp(x1, x2, f), lerp(y1, y2, f));
      ctx.stroke();
    });
    // ASC/DSC and MC/IC axes
    const axis = (lon, color, label, delay) => {
      const f = easeOut(clamp01((age - delay) / 0.9));
      if (f <= 0) return;
      const [x1, y1] = ringPoint(lon, k + 0.42);
      const [x2, y2] = ringPoint(lon + 180, k + 0.42);
      const mx = (x1 + x2) / 2;
      const my = (y1 + y2) / 2;
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.shadowColor = color;
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.moveTo(lerp(mx, x1, f), lerp(my, y1, f));
      ctx.lineTo(lerp(mx, x2, f), lerp(my, y2, f));
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.font = '700 12px ui-sans-serif, system-ui, sans-serif';
      ctx.fillStyle = color;
      ctx.globalAlpha = f;
      ctx.textAlign = 'center';
      const [lx, ly] = ringPoint(lon, k + 0.62);
      ctx.fillText(label, lx, ly);
      ctx.globalAlpha = 1;
    };
    axis(S.chart.asc, '#ffd27a', 'ASC', 0);
    axis(S.chart.mc, '#d8d2ff', 'MC', 0.3);
  }

  // ---------- loop ----------
  let last = performance.now();
  let raf = 0;
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    S.t += dt;

    // globe rotation
    if (S.yearAnim) {
      const a = S.yearAnim;
      const f = clamp01((S.t - a.start) / a.dur);
      S.rot = a.from - a.turns * TAU * easeOut(f);
      onYear?.(Math.round(lerp(a.y0, a.y1, easeOut(f))), f >= 1);
      if (f >= 1) S.yearAnim = null;
    } else if (S.scan) {
      S.rot = S.scan.base + TAU * S.scan.fs;
      S.scan.fs = lerp(S.scan.fs, S.scan.f, 0.08);
    } else if (S.rotTarget !== null) {
      S.rot = angLerp(S.rot, S.rotTarget, reduced ? 1 : 0.05);
      S.rot += 0;
    } else {
      S.rot += S.spin * dt;
    }
    if (S.ringRotTarget !== null) S.ringRot = angLerp(S.ringRot, S.ringRotTarget, reduced ? 1 : 0.05);
    else if (!reduced) S.ringRot += 0.02 * dt;
    S.lined = lerp(S.lined, S.chart ? 1 : 0, 0.04);

    ctx.clearRect(0, 0, W, H);
    drawBackground();
    drawRing(false);
    drawPlanets(false);
    drawGlobe();
    drawCity();
    drawChart();
    drawRing(true);
    drawPlanets(true);
    drawEvents();

    raf = requestAnimationFrame(frame);
  }

  function start() {
    if (raf) return;
    last = performance.now();
    raf = requestAnimationFrame(frame);
  }
  function stop() {
    cancelAnimationFrame(raf);
    raf = 0;
  }

  resize();
  window.addEventListener('resize', resize);
  document.addEventListener('visibilitychange', () => (document.hidden ? stop() : start()));
  start();

  // ---------- public API ----------
  return {
    layout: () => ({ cx, cy, R, W, H }),
    /** Spin the globe back to the birth year and land the planets on the ring. */
    setBirth(year, planets) {
      const nowY = new Date().getFullYear();
      if (!S.birth || S.birth.year !== year) {
        const turns = Math.min(6, 1.5 + Math.abs(nowY - year) / 12);
        S.yearAnim = reduced
          ? null
          : { start: S.t, dur: 2.4, from: S.rot, turns, y0: S.birth ? S.birth.year : nowY, y1: year };
        if (reduced) onYear?.(year, true);
      }
      S.birth = { year };
      for (const [name, lon] of Object.entries(planets)) {
        const prev = S.planets[name];
        S.planets[name] = {
          lon,
          from: prev ? prev.lon : lon - 120 - rand() * 120,
          start: prev ? S.t - 1.6 + 0.6 : S.t + Object.keys(S.planets).length * 0.08,
        };
      }
    },
    clearBirth() {
      S.birth = null;
      S.planets = {};
      onYear?.(null, true);
    },
    setCity(city) {
      if (!city) { S.city = null; S.rotTarget = null; return; }
      if (S.city && S.city.lat === city.lat && S.city.lon === city.lon) return;
      S.city = { ...city, start: S.t };
      S.rotTarget = -city.lon * DEG;
    },
    /** events: [{ key, lon, label }] — new keys arrive as shooting stars. */
    setEvents(list) {
      const old = new Map(S.events.map((e) => [e.key, e]));
      S.events = list.map((e, i) => {
        const prev = old.get(e.key);
        if (prev) return { ...prev, lon: e.lon, label: e.label };
        const r = mulberry(e.key.length * 97 + i * 31 + Math.round(e.lon * 10));
        return {
          key: e.key, lon: e.lon, label: e.label,
          h: 0.6 + r() * 1.1, k: r() * 0.35, p: r() * TAU, sx: 0.2 + r() * 0.6,
          start: S.t + (old.size === 0 && list.length > 1 ? i * 0.25 : 0),
        };
      });
    },
    setScan(f) {
      if (f === null) {
        if (S.scan) S.rotTarget = S.city ? -S.city.lon * DEG : null;
        S.scan = null;
        return;
      }
      if (!S.scan) S.scan = { base: S.rot, f: 0, fs: 0 };
      S.scan.f = f;
    },
    /** Draw the chart of one candidate: { asc, mc, planets }. */
    showChart(chart) {
      if (!chart) { S.chart = null; S.ringRotTarget = null; return; }
      for (const [name, lon] of Object.entries(chart.planets)) {
        const p = S.planets[name];
        S.planets[name] = { lon, from: p ? p.lon : lon, start: S.t - 1.0 };
      }
      const names = Object.keys(chart.planets);
      const aspects = [];
      for (let i = 0; i < names.length; i++) {
        for (let j = i + 1; j < names.length; j++) {
          let d = Math.abs(chart.planets[names[i]] - chart.planets[names[j]]) % 360;
          if (d > 180) d = 360 - d;
          const hit = ASPECTS.find((a) => Math.abs(d - a.a) <= a.orb);
          if (hit && hit.a !== 0) aspects.push({ p1: names[i], p2: names[j], hard: hit.hard });
        }
      }
      S.chart = { asc: chart.asc, mc: chart.mc, aspects, start: S.t };
      // Classic chart orientation: ASC on the left.
      S.ringRotTarget = Math.PI - chart.asc * DEG;
      return aspects.length;
    },
  };
}
