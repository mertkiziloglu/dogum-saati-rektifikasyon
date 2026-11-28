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
  Sun: '#e8c070', Moon: '#e6e2d6', Mercury: '#b9c6c9', Venus: '#e2bfae', Mars: '#d58a72',
  Jupiter: '#d9c39a', Saturn: '#c8b88a', Uranus: '#9fc3c4', Neptune: '#93a6c9', Pluto: '#b29fb8',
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
  let bandH = 0; // height of the visible sky band (full height on desktop)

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
  const N = 16000;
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
      // Centre the globe in the space right of the form panel, leaving room for ring labels.
      const left = Math.max(16, W * 0.05) + Math.min(480, W - 32) + 24;
      cx = (left + W) / 2;
      cy = H * 0.5;
      R = Math.min((W - left) / 4.5, H * 0.22);
      bandH = H;
    } else {
      // Mobile: the globe lives in a fixed band at the top; the form scrolls below it.
      bandH = Math.round(H * 0.34);
      cx = W / 2;
      cy = bandH * 0.56;
      R = Math.min(W * 0.19, bandH / 3.9);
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
    return [cx + x1 * R, cy - y2 * R, z2, x1, y2];
  }

  // Light comes from the upper left, slightly in front.
  const LIGHT = (() => { const v = [-0.52, 0.42, 0.74]; const n = Math.hypot(...v); return v.map((c) => c / n); })();

  /** True if a point (screen x,y + depth z in R units) is hidden behind the globe. */
  function occluded(x, y, z) {
    const dx = (x - cx) / R;
    const dy = (y - cy) / R;
    const d2 = dx * dx + dy * dy;
    return d2 < 1 && z < Math.sqrt(1 - d2);
  }

  /** Straight 3D segment a->b (orthographic, so linear in screen + depth), split into visible / hidden paths. */
  function line3(a, b, f = 1) {
    const vis = new Path2D();
    const hid = new Path2D();
    const n = 48;
    let prev = null;
    for (let i = 0; i <= n * f; i++) {
      const t = i / n;
      const p = [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
      if (prev) {
        const path = occluded((p[0] + prev[0]) / 2, (p[1] + prev[1]) / 2, (p[2] + prev[2]) / 2) ? hid : vis;
        path.moveTo(prev[0], prev[1]);
        path.lineTo(p[0], p[1]);
      }
      prev = p;
    }
    return { vis, hid };
  }

  // ---------- labels (placed last, never overlapping) ----------
  let labels = [];
  const widthCache = new Map();
  function label(text, x, y, o) {
    labels.push({ text, x, y, prio: 5, alpha: 1, size: 12, weight: 400, color: '#fff', anchors: [[0, 0]], force: false, symbol: false, ...o });
  }
  function flushLabels() {
    labels.sort((a, b) => a.prio - b.prio);
    const placed = [];
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const l of labels) {
      const font = `${l.weight} ${l.size}px ${l.symbol ? '"Apple Symbols","Segoe UI Symbol","Noto Sans Symbols 2",serif' : 'ui-sans-serif, system-ui, sans-serif'}`;
      ctx.font = font;
      const key = font + l.text;
      let w = widthCache.get(key);
      if (w === undefined) { w = ctx.measureText(l.text).width; widthCache.set(key, w); }
      const hw = w / 2 + 3;
      const hh = l.size / 2 + 2;
      let spot = null;
      for (const [dx, dy] of l.anchors) {
        const x = l.x + dx;
        const y = l.y + dy;
        if (x - hw < 2 || x + hw > W - 2 || y - hh < 2 || y + hh > bandH - 2) continue;
        if (placed.some((r) => Math.abs(r.x - x) < r.hw + hw && Math.abs(r.y - y) < r.hh + hh)) continue;
        spot = { x, y };
        break;
      }
      if (!spot && l.force) spot = { x: l.x + l.anchors[0][0], y: l.y + l.anchors[0][1] };
      if (!spot) continue;
      placed.push({ x: spot.x, y: spot.y, hw, hh });
      ctx.globalAlpha = l.alpha;
      ctx.fillStyle = l.color;
      if (l.halo) { ctx.shadowColor = 'rgba(5,4,20,0.9)'; ctx.shadowBlur = 6; }
      ctx.fillText(l.text, spot.x, spot.y);
      ctx.shadowBlur = 0;
    }
    ctx.globalAlpha = 1;
    labels = [];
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
    g.addColorStop(0, '#06080e');
    g.addColorStop(1, '#0a0d16');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    const neb = (x, y, r, col) => {
      const n = ctx.createRadialGradient(x, y, 0, x, y, r);
      n.addColorStop(0, col);
      n.addColorStop(1, 'transparent');
      ctx.fillStyle = n;
      ctx.fillRect(0, 0, W, H);
    };
    neb(cx - R * 2.5, cy - R * 1.8, R * 4, 'rgba(90,110,160,0.07)');
    neb(cx + R * 2.2, cy + R * 1.6, R * 3.5, 'rgba(150,130,100,0.04)');
    neb(W * 0.1, H * 0.9, Math.max(W, H) * 0.5, 'rgba(60,80,120,0.05)');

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
    ctx.strokeStyle = front ? 'rgba(236,230,216,0.55)' : 'rgba(236,230,216,0.18)';
    ctx.stroke();
    ctx.beginPath();
    first = true;
    for (let d = 0; d <= 360; d += 3) {
      const [x, y, z] = ringPoint(d, k + 0.22);
      if ((z >= 0) !== front) { first = true; continue; }
      if (first) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      first = false;
    }
    ctx.strokeStyle = front ? 'rgba(236,230,216,0.35)' : 'rgba(236,230,216,0.12)';
    ctx.stroke();

    // degree scale: 5° ticks, longer every 10°
    const ticks = new Path2D();
    for (let d = 0; d < 360; d += 5) {
      if (d % 30 === 0) continue;
      const [x1, y1, z1] = ringPoint(d, k);
      if ((z1 >= 0) !== front) continue;
      const [x2, y2] = ringPoint(d, k + (d % 10 === 0 ? 0.05 : 0.028));
      ticks.moveTo(x1, y1);
      ticks.lineTo(x2, y2);
    }
    ctx.strokeStyle = front ? 'rgba(236,230,216,0.35)' : 'rgba(236,230,216,0.1)';
    ctx.stroke(ticks);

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
        ctx.strokeStyle = front ? 'rgba(236,230,216,0.4)' : 'rgba(236,230,216,0.12)';
        ctx.stroke();
      }
      const [gx, gy, gz] = ringPoint(i * 30 + 15, k + 0.11);
      if ((gz >= 0) === front && !(!front && occluded(gx, gy, gz))) {
        label(GLYPHS[i], gx, gy, { prio: 0, force: true, symbol: true, size: Math.max(11, R * 0.12), color: '#ece6d8', alpha: front ? 0.85 : 0.3 });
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
      ctx.strokeStyle = 'rgba(201,163,91,0.95)';
      ctx.lineWidth = 3;
      ctx.shadowColor = '#c9a35b';
      ctx.shadowBlur = 12;
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.lineWidth = 1;
    }
  }

  function drawGlobe() {
    const [L0, L1, L2] = LIGHT;
    const disk = () => { ctx.beginPath(); ctx.arc(cx, cy, R, 0, TAU); };

    // outer atmosphere glow
    const halo = ctx.createRadialGradient(cx, cy, R * 0.96, cx, cy, R * 1.45);
    halo.addColorStop(0, 'rgba(120,155,220,0.26)');
    halo.addColorStop(0.25, 'rgba(120,150,210,0.08)');
    halo.addColorStop(1, 'rgba(120,150,210,0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(cx, cy, R * 1.45, 0, TAU);
    ctx.fill();

    // ocean, lit from LIGHT
    const lx = cx + L0 * R * 0.55;
    const ly = cy - L1 * R * 0.55;
    const ocean = ctx.createRadialGradient(lx, ly, R * 0.05, cx, cy, R * 1.02);
    ocean.addColorStop(0, '#22407e');
    ocean.addColorStop(0.35, '#132852');
    ocean.addColorStop(0.75, '#08142c');
    ocean.addColorStop(1, '#02050c');
    ctx.fillStyle = ocean;
    disk();
    ctx.fill();

    ctx.save();
    disk();
    ctx.clip();

    // land dots, Lambert-shaded
    const dotA = 1 - S.lined * 0.5;
    const ds = Math.max(1.05, R / 125);
    const night = [];
    for (let i = 0; i < dots.length; i++) {
      const [px, py, pz, nx, ny] = globePoint(...dots[i]);
      if (pz < 0) continue;
      const d = nx * L0 + ny * L1 + pz * L2;
      const edge = Math.min(1, pz * 3.5);
      if (d > 0) {
        ctx.globalAlpha = (0.3 + 0.7 * d) * edge * dotA;
        ctx.fillStyle = d > 0.55 ? '#f1ead8' : '#c4bda9';
        const sz = ds * (0.85 + 0.45 * d);
        ctx.fillRect(px - sz / 2, py - sz / 2, sz, sz);
      } else {
        ctx.globalAlpha = 0.16 * edge * dotA;
        ctx.fillStyle = '#5d6478';
        ctx.fillRect(px - ds / 2, py - ds / 2, ds, ds);
        if (i % 7 === 0) night.push([px, py, Math.min(1, -d * 4) * edge]);
      }
    }
    ctx.globalAlpha = 1;

    // coastlines, three brightness buckets
    const buckets = [new Path2D(), new Path2D(), new Path2D()];
    for (const ring of coasts) {
      let prev = null;
      for (const p of ring) {
        const q = globePoint(...p);
        if (prev && q[2] > 0 && prev[2] > 0) {
          const d = q[3] * L0 + q[4] * L1 + q[2] * L2;
          const b = d > 0.25 ? 0 : d > -0.1 ? 1 : 2;
          buckets[b].moveTo(prev[0], prev[1]);
          buckets[b].lineTo(q[0], q[1]);
        }
        prev = q;
      }
    }
    ctx.lineWidth = 0.9 + S.lined * 0.5;
    ctx.strokeStyle = `rgba(242,236,220,${0.5 + 0.4 * S.lined})`;
    ctx.stroke(buckets[0]);
    ctx.strokeStyle = `rgba(205,200,185,${0.28 + 0.3 * S.lined})`;
    ctx.stroke(buckets[1]);
    ctx.strokeStyle = `rgba(150,150,150,${0.1 + 0.15 * S.lined})`;
    ctx.stroke(buckets[2]);

    // graticule (very faint, stronger in the final "lined" view)
    const grat = new Path2D();
    const addLine = (pts) => {
      let pen = false;
      for (const p of pts) {
        const [px, py, pz] = globePoint(...p);
        if (pz < 0) { pen = false; continue; }
        if (!pen) grat.moveTo(px, py); else grat.lineTo(px, py);
        pen = true;
      }
    };
    for (let lon = 0; lon < 360; lon += 15) {
      const pts = [];
      for (let lat = -90; lat <= 90; lat += 4) pts.push(llToXyz(lat * DEG, lon * DEG));
      addLine(pts);
    }
    for (let lat = -75; lat <= 75; lat += 15) {
      const pts = [];
      for (let lon = 0; lon <= 360; lon += 4) pts.push(llToXyz(lat * DEG, lon * DEG));
      addLine(pts);
    }
    ctx.lineWidth = 0.6;
    ctx.strokeStyle = `rgba(210,205,190,${0.06 + S.lined * 0.2})`;
    ctx.stroke(grat);

    // night side shading
    const shade = ctx.createLinearGradient(cx + L0 * R, cy - L1 * R, cx - L0 * R, cy + L1 * R);
    shade.addColorStop(0, 'rgba(2,3,15,0)');
    shade.addColorStop(0.5, 'rgba(2,3,15,0.05)');
    shade.addColorStop(0.78, 'rgba(2,3,15,0.5)');
    shade.addColorStop(1, 'rgba(2,3,15,0.8)');
    ctx.fillStyle = shade;
    disk();
    ctx.fill();

    // city lights on the night side
    ctx.fillStyle = '#ffcf7e';
    for (const [px, py, a] of night) {
      ctx.globalAlpha = 0.65 * a * dotA;
      ctx.fillRect(px - 0.7, py - 0.7, 1.4, 1.4);
    }
    ctx.globalAlpha = 1;

    // specular glint
    const spec = ctx.createRadialGradient(cx + L0 * R * 0.5, cy - L1 * R * 0.5, 0, cx + L0 * R * 0.5, cy - L1 * R * 0.5, R * 0.65);
    spec.addColorStop(0, 'rgba(235,230,215,0.12)');
    spec.addColorStop(1, 'rgba(235,230,215,0)');
    ctx.fillStyle = spec;
    disk();
    ctx.fill();
    ctx.restore();

    // fresnel rim
    const rim = ctx.createRadialGradient(cx, cy, R * 0.8, cx, cy, R);
    rim.addColorStop(0, 'rgba(130,165,225,0)');
    rim.addColorStop(0.85, 'rgba(130,165,225,0.08)');
    rim.addColorStop(1, 'rgba(160,190,235,0.42)');
    ctx.fillStyle = rim;
    disk();
    ctx.fill();
  }

  function drawCity() {
    if (!S.city) return;
    const age = S.t - S.city.start;
    const [px, py, pz] = globePoint(...llToXyz(S.city.lat * DEG, S.city.lon * DEG));
    if (pz < -0.05) return;
    const [bx, by] = globePoint(...llToXyz(S.city.lat * DEG, S.city.lon * DEG).map((v) => v * 1.35));
    const grow = easeOut(clamp01(age / 0.8));
    ctx.strokeStyle = `rgba(216,178,106,${0.8 * grow})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(lerp(px, bx, grow), lerp(py, by, grow));
    ctx.stroke();
    const pulse = (age * 0.8) % 1;
    ctx.strokeStyle = `rgba(216,178,106,${1 - pulse})`;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(px, py, 4 + pulse * 18, 0, TAU);
    ctx.stroke();
    ctx.fillStyle = '#d8b26a';
    ctx.shadowColor = '#d8b26a';
    ctx.shadowBlur = 14;
    ctx.beginPath();
    ctx.arc(px, py, 4, 0, TAU);
    ctx.fill();
    ctx.shadowBlur = 0;
    if (S.city.name && pz > 0.1) {
      const tx = lerp(px, bx, grow);
      const ty = lerp(py, by, grow);
      label(S.city.name, tx, ty, {
        prio: 1, force: true, size: 11, weight: 600, color: '#ece6d8', alpha: grow, halo: true,
        anchors: [[0, -16], [0, 16], [92, 0], [-92, 0]],
      });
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
      ctx.shadowBlur = 8;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, TAU);
      ctx.fill();
      ctx.shadowBlur = 0;
      if (f > 0.6 && !(!front && occluded(x, y, z))) {
        const o = r + 9;
        label(PLANET_GLYPH[name] + '\uFE0E', x, y, {
          prio: 2, symbol: true, size: Math.max(12, R * 0.11), color: col, halo: true,
          alpha: (front ? 0.95 : 0.4) * clamp01((f - 0.6) / 0.4),
          anchors: [[0, -o], [0, o], [o + 2, 0], [-o - 2, 0], [o, -o], [-o, -o], [0, -o - 13], [0, o + 13]],
        });
      }
    }
    ctx.globalAlpha = 1;
  }

  function eventPos(ev) {
    const [x, y, z] = ringPoint(ev.lon, 1.95 + ev.k * 0.6, ev.h);
    const m = 28;
    return [Math.max(m, Math.min(W - m, x)), Math.max(m, Math.min(bandH - m, y)), z];
  }

  function drawEvents() {
    if (!S.events.length) return;
    // constellation lines (chronological)
    const done = S.events.filter((e) => S.t - e.start > 1.1);
    const lineA = S.chart ? 0.55 : 0.28;
    ctx.strokeStyle = `rgba(236,230,216,${lineA * 0.8})`;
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
      ctx.fillStyle = '#f3eee2';
      ctx.shadowColor = 'rgba(236,230,216,0.8)';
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
      ctx.globalAlpha = 1;
      label(e.label, tx, ty, {
        prio: 4, size: 11, color: '#bdb7a6', alpha: 0.7, halo: true,
        anchors: [[0, 15], [0, -15], [22, 0], [-22, 0], [20, 12], [-20, 12], [20, -12], [-20, -12]],
      });
    }
  }

  function drawChart() {
    if (!S.chart) return;
    const age = S.t - S.chart.start;
    const k = 1.42;
    // aspect chords between planets (hidden where they pass behind the globe)
    S.chart.aspects.forEach((asp, i) => {
      const f = easeOut(clamp01((age - 0.6 - i * 0.07) / 0.7));
      if (f <= 0) return;
      const { vis, hid } = line3(planetPos(asp.p1).pos, planetPos(asp.p2).pos, f);
      const rgb = asp.hard ? '215,122,106' : '125,170,200';
      ctx.lineWidth = 1.1;
      ctx.strokeStyle = `rgba(${rgb},${0.75 * f})`;
      ctx.shadowColor = `rgba(${rgb},0.8)`;
      ctx.shadowBlur = 6;
      ctx.stroke(vis);
      ctx.shadowBlur = 0;
      ctx.strokeStyle = `rgba(${rgb},${0.12 * f})`;
      ctx.stroke(hid);
    });
    // ASC/DSC and MC/IC axes
    const axis = (lon, color, rgb, labelText, delay) => {
      const f = easeOut(clamp01((age - delay) / 0.9));
      if (f <= 0) return;
      const a = ringPoint(lon, k + 0.42);
      const b = ringPoint(lon + 180, k + 0.42);
      const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
      for (const end of [a, b]) {
        const { vis, hid } = line3(m, end, f);
        ctx.lineWidth = 1.8;
        ctx.strokeStyle = color;
        ctx.shadowColor = color;
        ctx.shadowBlur = 10;
        ctx.stroke(vis);
        ctx.shadowBlur = 0;
        ctx.strokeStyle = `rgba(${rgb},0.15)`;
        ctx.stroke(hid);
      }
      const [lx, ly] = ringPoint(lon, k + 0.62);
      label(labelText, lx, ly, { prio: 1, force: true, size: 12, weight: 700, color, alpha: f, halo: true, anchors: [[0, 0], [0, -14], [0, 14]] });
    };
    axis(S.chart.asc, '#c9a35b', '201,163,91', 'ASC', 0);
    axis(S.chart.mc, '#ece6d8', '236,230,216', 'MC', 0.3);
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
    flushLabels();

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
      // Stars that land on nearly the same longitude get different heights.
      const byLon = [...S.events].sort((a, b) => a.lon - b.lon);
      for (let i = 1; i < byLon.length; i++) {
        const a = byLon[i - 1];
        const b = byLon[i];
        if (b.lon - a.lon < 14 && Math.abs(b.h - a.h) < 0.45) b.h = a.h > 1.1 ? a.h - 0.5 : a.h + 0.5;
      }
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
