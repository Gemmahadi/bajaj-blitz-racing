// The circuit: a closed Catmull-Rom spline through TRACK_POINTS, sampled into a dense
// centreline with arc length, curvature and a fast nearest-sample lookup that every vehicle
// (and the camera, the minimap and the boost pads) reads each step.
import { TRACK_POINTS, TRACK_HALF_WIDTH, BOOST_FRACTIONS, CONE_FRACTIONS, FINISH_X, mulberry32 } from './config.js';

/** Distance between centreline samples, in world pixels. */
const SAMPLE_STEP = 6;
/**
 * How many samples either side of the last known one a vehicle searches each step. The car
 * moves at most ~15 px a step, so 20 samples (120 px) is generous — and it is small enough
 * that the search can never flip to the other branch where the closing dip meets the start
 * straight: the two branches are ~30+ samples apart along the track there, so a flip would
 * inject up to 288 px of phantom progress per step (found live: a full phantom lap).
 */
const SEARCH_WINDOW = 20;
/** A step's progress change is clamped to this: a car cannot gain more in one step. */
export const MAX_STEP_DELTA = 120;

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

/** Build the dense centreline: {x, y, angle, s} per sample, plus total length. */
function buildCentreline() {
  const pts = TRACK_POINTS;
  const n = pts.length;
  const raw = [];
  for (let i = 0; i < n; i += 1) {
    const p0 = pts[(i - 1 + n) % n];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % n];
    const p3 = pts[(i + 2) % n];
    const segLen = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
    const steps = Math.max(4, Math.ceil(segLen / SAMPLE_STEP));
    for (let k = 0; k < steps; k += 1) raw.push(catmullRom(p0, p1, p2, p3, k / steps));
  }
  // Resample to even spacing so "samples ahead" means a fixed distance.
  const samples = [];
  let acc = 0;
  let prev = raw[0];
  let s = 0;
  samples.push({ x: prev[0], y: prev[1], angle: 0, s: 0 });
  for (let i = 1; i <= raw.length; i += 1) {
    const p = raw[i % raw.length];
    const d = Math.hypot(p[0] - prev[0], p[1] - prev[1]);
    acc += d;
    prev = p;
    if (acc >= SAMPLE_STEP) {
      acc = 0;
      s += SAMPLE_STEP;
      samples.push({ x: p[0], y: p[1], angle: 0, s });
    }
  }
  const total = s + SAMPLE_STEP;
  // Rotate the centreline so sample 0 sits on the checkered line (FINISH_X, 1980): the lap
  // counter then changes exactly where the gantry and the checkers are, and the grid parks
  // on the straight just behind the line instead of on the closing dip's curve.
  let startIdx = 0;
  let startD = Infinity;
  for (let i = 0; i < samples.length; i += 1) {
    const dx = samples[i].x - FINISH_X;
    const dy = samples[i].y - 1980;
    const d = dx * dx + dy * dy;
    if (d < startD) {
      startD = d;
      startIdx = i;
    }
  }
  const rotated = samples.slice(startIdx).concat(samples.slice(0, startIdx));
  for (let i = 0; i < rotated.length; i += 1) rotated[i].s = i * SAMPLE_STEP;
  for (let i = 0; i < rotated.length; i += 1) {
    const a = rotated[(i - 1 + rotated.length) % rotated.length];
    const b = rotated[(i + 1) % rotated.length];
    rotated[i].angle = Math.atan2(b.y - a.y, b.x - a.x);
  }
  // Curvature per sample: how sharply the road turns, used by the AI brake point.
  for (let i = 0; i < rotated.length; i += 1) {
    const a = rotated[(i - 6 + rotated.length) % rotated.length];
    const b = rotated[(i + 6) % rotated.length];
    let da = b.angle - a.angle;
    while (da > Math.PI) da -= Math.PI * 2;
    while (da < -Math.PI) da += Math.PI * 2;
    rotated[i].curve = Math.abs(da) / (12 * SAMPLE_STEP);
  }
  return { samples: rotated, length: total };
}

export class Track {
  constructor() {
    const { samples, length } = buildCentreline();
    this.samples = samples;
    this.length = length;
    this.count = samples.length;
    this.boostPads = BOOST_FRACTIONS.map((f) => this.sampleAt(f * length));
    this.cones = this.buildCones();
    this.lampions = this.buildLampions();
    this.kiosks = this.buildKiosks();
    this.trees = this.buildTrees();
  }

  /** The centreline sample nearest to arc position `s` (wrapped). */
  sampleAt(s) {
    const wrapped = ((s % this.length) + this.length) % this.length;
    const idx = Math.round(wrapped / SAMPLE_STEP) % this.count;
    return this.samples[idx];
  }

  /** Nearest sample index to (x, y), searching a window around `hint`. If nothing in the
   *  window is within 250 px (the car is far off the road), the hint is kept: progress never
   *  teleports to another branch of the track. */
  nearestIndex(x, y, hint) {
    const n = this.count;
    let best = hint;
    let bestD = Infinity;
    const scan = (i) => {
      const p = this.samples[((i % n) + n) % n];
      const dx = p.x - x;
      const dy = p.y - y;
      const d = dx * dx + dy * dy;
      if (d < bestD) {
        bestD = d;
        best = ((i % n) + n) % n;
      }
    };
    for (let k = -SEARCH_WINDOW; k <= SEARCH_WINDOW; k += 1) scan(hint + k);
    if (bestD > 250 * 250) return hint;
    return best;
  }

  /** Distance from (x, y) to the centreline, plus the nearest sample index. */
  distanceToTrack(x, y, hint) {
    const idx = this.nearestIndex(x, y, hint);
    const p = this.samples[idx];
    return { index: idx, dist: Math.hypot(p.x - x, p.y - y), s: p.s };
  }

  /** Whole-track scan, for construction-time placement (trees, kiosks) far from any hint. */
  distanceToTrackGlobal(x, y) {
    let bestD = Infinity;
    for (let i = 0; i < this.count; i += 1) {
      const p = this.samples[i];
      const dx = p.x - x;
      const dy = p.y - y;
      const d = dx * dx + dy * dy;
      if (d < bestD) bestD = d;
    }
    return { dist: Math.sqrt(bestD) };
  }

  /** True while the point is on the asphalt (inside the half width). */
  onTrack(x, y, hint) {
    return this.distanceToTrack(x, y, hint).dist <= TRACK_HALF_WIDTH;
  }

  /** A point `ahead` px along the centreline from sample `idx`, and its curvature. */
  ahead(idx, aheadPx) {
    const steps = Math.round(aheadPx / SAMPLE_STEP);
    const i = ((idx + steps) % this.count + this.count) % this.count;
    return this.samples[i];
  }

  /** The sharpest curvature in the next `aheadPx` px after sample `idx`. */
  maxCurveAhead(idx, aheadPx) {
    const steps = Math.round(aheadPx / SAMPLE_STEP);
    let max = 0;
    for (let k = 0; k <= steps; k += 1) {
      const c = this.samples[(idx + k) % this.count].curve;
      if (c > max) max = c;
    }
    return max;
  }

  /** Three knockable cones across the road at each guarded fraction of the lap. */
  buildCones() {
    const cones = [];
    for (const f of CONE_FRACTIONS) {
      const c = this.sampleAt(f * this.length);
      const nx = -Math.sin(c.angle);
      const ny = Math.cos(c.angle);
      for (const off of [-52, 0, 52]) {
        cones.push({
          x: c.x + nx * off, y: c.y + ny * off,
          hit: false, hitT: 0, baseX: c.x + nx * off, baseY: c.y + ny * off,
        });
      }
    }
    return cones;
  }

  /** Lampion strings: glowing dots along both edges of the road, every ~90 px. */
  buildLampions() {
    const rng = mulberry32(20261202);
    const colors = ['#ff5d5d', '#ffb020', '#39d353', '#3fc1e8', '#ff7ad9'];
    const dots = [];
    for (let i = 0; i < this.count; i += 15) {
      const p = this.samples[i];
      const nx = -Math.sin(p.angle);
      const ny = Math.cos(p.angle);
      for (const side of [-1, 1]) {
        dots.push({
          x: p.x + nx * side * 128, y: p.y + ny * side * 128,
          color: colors[Math.floor(rng() * colors.length)],
          r: 5 + rng() * 3, phase: rng() * Math.PI * 2,
        });
      }
    }
    return dots;
  }

  /** Food stalls with striped awnings, parked just off the road on the long straight. */
  buildKiosks() {
    const rng = mulberry32(77);
    const kiosks = [];
    const spots = [
      { s: 0.06, side: -1, label: 'SATE' }, { s: 0.09, side: 1, label: 'ES TEH' },
      { s: 0.16, side: -1, label: 'KERAK TELOR' }, { s: 0.20, side: 1, label: 'BAKSO' },
      { s: 0.47, side: 1, label: 'MARTABAK' }, { s: 0.55, side: -1, label: 'SOTO' },
      { s: 0.86, side: 1, label: 'GORENGAN' }, { s: 0.90, side: -1, label: 'ES CAMPUR' },
    ];
    for (const spot of spots) {
      const c = this.sampleAt(spot.s * this.length);
      const nx = -Math.sin(c.angle);
      const ny = Math.cos(c.angle);
      const off = spot.side * (TRACK_HALF_WIDTH + 62);
      kiosks.push({
        x: c.x + nx * off, y: c.y + ny * off, angle: c.angle + (spot.side > 0 ? Math.PI / 2 : -Math.PI / 2),
        label: spot.label, awning: ['#e53935', '#1e88e5', '#fdd835', '#43a047'][Math.floor(rng() * 4)],
      });
    }
    return kiosks;
  }

  /** Trees scattered in the infield and outside the loop, kept clear of the road. */
  buildTrees() {
    const rng = mulberry32(4242);
    const trees = [];
    let guard = 0;
    while (trees.length < 90 && guard < 3000) {
      guard += 1;
      const x = 120 + rng() * 3360;
      const y = 120 + rng() * 2160;
      const { dist } = this.distanceToTrackGlobal(x, y);
      if (dist < TRACK_HALF_WIDTH + 90) continue;
      // Keep the plaza clear.
      if (Math.hypot(x - 1350, y - 800) < 420) continue;
      trees.push({ x, y, r: 14 + rng() * 14, shade: rng() });
    }
    return trees;
  }
}
