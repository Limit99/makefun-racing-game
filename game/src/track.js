// Ember Ridge GP — the circuit: a smooth closed loop through the control
// points, sampled densely so cars, AI and rendering all share one centreline.
import { BOOST_LENGTH, BOOST_POINTS, CONTROL_POINTS, TRACK_WIDTH } from './config.js';

function catmull(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    0.5 *
    (2 * p1 +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
  );
}

export function buildTrack() {
  const pts = CONTROL_POINTS;
  const raw = [];
  const SEG = 48;
  for (let i = 0; i < pts.length; i++) {
    const p0 = pts[(i - 1 + pts.length) % pts.length];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % pts.length];
    const p3 = pts[(i + 2) % pts.length];
    for (let j = 0; j < SEG; j++) {
      const t = j / SEG;
      raw.push({
        x: catmull(p0[0], p1[0], p2[0], p3[0], t),
        y: catmull(p0[1], p1[1], p2[1], p3[1], t),
      });
    }
  }
  const n = raw.length;
  const samples = raw.map((p) => ({ x: p.x, y: p.y, angle: 0, dist: 0, curv: 0 }));
  let total = 0;
  for (let i = 0; i < n; i++) {
    const a = samples[i];
    const b = samples[(i + 1) % n];
    a.angle = Math.atan2(b.y - a.y, b.x - a.x);
    a.dist = total;
    total += Math.hypot(b.x - a.x, b.y - a.y);
  }
  for (let i = 0; i < n; i++) {
    const prev = samples[(i - 1 + n) % n];
    const next = samples[(i + 1) % n];
    let d = next.angle - prev.angle;
    while (d > Math.PI) d -= 2 * Math.PI;
    while (d < -Math.PI) d += 2 * Math.PI;
    const segLen = Math.hypot(next.x - prev.x, next.y - prev.y) || 1;
    samples[i].curv = d / segLen;
  }
  const track = { samples, total, count: n, halfWidth: TRACK_WIDTH / 2 };
  track.boostPads = BOOST_POINTS.map(([x, y]) => {
    const near = nearestSample(track, x, y, -1);
    return { along: near.along, length: BOOST_LENGTH };
  });
  // The hairpin apex, used by the action screenshot scene.
  track.hairpin = nearestSample(track, 185, 270, -1);
  return track;
}

export function wrapAlong(track, along) {
  let a = along % track.total;
  if (a < 0) a += track.total;
  return a;
}

export function sampleAt(track, along) {
  const a = wrapAlong(track, along);
  const s = track.samples;
  let lo = 0;
  let hi = track.count - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (s[mid].dist <= a) lo = mid;
    else hi = mid - 1;
  }
  return s[lo];
}

// Nearest centreline sample. `hint` is the car's last index: a small window
// around it is enough while the car stays on the loop, with a full scan as
// a fallback if the car ever ends up far from its last known spot.
export function nearestSample(track, x, y, hint) {
  const s = track.samples;
  const n = track.count;
  let best = -1;
  let bestD = Infinity;
  const scan = (i) => {
    const dx = s[i].x - x;
    const dy = s[i].y - y;
    const d = dx * dx + dy * dy;
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  };
  if (hint >= 0) {
    for (let k = -64; k <= 64; k++) scan((hint + k + n) % n);
    if (bestD >= 120 * 120) {
      for (let i = 0; i < n; i++) scan(i);
    }
  } else {
    for (let i = 0; i < n; i++) scan(i);
  }
  const smp = s[best];
  const dx = x - smp.x;
  const dy = y - smp.y;
  // Lateral offset from the centreline: positive = left of travel direction.
  const lateral = dx * -Math.sin(smp.angle) + dy * Math.cos(smp.angle);
  return { index: best, sample: smp, along: smp.dist, lateral, dist: Math.sqrt(bestD) };
}

// Largest |curvature| within `ahead` px of `along`, for braking decisions.
export function maxCurvatureAhead(track, along, ahead) {
  const step = track.total / track.count;
  let max = 0;
  for (let d = 0; d <= ahead; d += step) {
    const c = Math.abs(sampleAt(track, along + d).curv);
    if (c > max) max = c;
  }
  return max;
}

export function onBoostPad(track, along, lateral) {
  if (Math.abs(lateral) > track.halfWidth - 6) return false;
  for (const pad of track.boostPads) {
    const rel = wrapAlong(track, along - pad.along);
    if (rel < pad.length) return true;
  }
  return false;
}
