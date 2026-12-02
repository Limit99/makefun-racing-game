// Ember Ridge GP — shared constants: circuit shape, race rules, car roster.
// Everything here is original: a fictional ridge circuit and six fictional cars.
export const VIEW = { width: 1280, height: 720 };
export const TOTAL_LAPS = 3;
export const TRACK_WIDTH = 96;
export const KMH_PER_PX = 0.58;
export const COUNTDOWN_SECONDS = 3.2;
export const SHOT_SEED = 20261202;

// Closed-loop centreline of the Ember Ridge circuit, driven counter-clockwise:
// long start straight, fast right-hand sweeper, top straight, S-curves,
// a tight hairpin on the left, then the climb back to the start straight.
// Sample 0 sits exactly on the start/finish line, heading east.
export const CONTROL_POINTS = [
  [300, 600],
  [900, 600],
  [1130, 540],
  [1170, 350],
  [1100, 180],
  [880, 125],
  [640, 125],
  [520, 200],
  [600, 300],
  [480, 400],
  [290, 350],
  [185, 270],
  [175, 430],
  [200, 540],
  [240, 590],
];

// Boost pads sit on the two straights: one just past the start line, one on
// the top straight. Given as track points; track.js turns them into distances.
export const BOOST_POINTS = [
  [700, 600],
  [760, 125],
];
export const BOOST_LENGTH = 90;

// The six cars. `body` picks a silhouette (not just a colour); `style` tunes
// how each AI driver behaves so the pack stays close all race long.
export const CAR_DEFS = [
  {
    key: 'you', name: 'YOU', body: 'coupe', color: '#e63946', dark: '#8f1d27',
    top: 335, accel: 300, corner: 1.0, player: true,
  },
  {
    key: 'kiko', name: 'KIKO', body: 'hatch', color: '#2a6fdb', dark: '#17407f',
    top: 322, accel: 288, corner: 1.0,
    style: { aggression: 0.7, wobble: 0.05, line: -14 },
  },
  {
    key: 'mira', name: 'MIRA', body: 'pickup', color: '#f4b400', dark: '#8a6800',
    top: 332, accel: 268, corner: 0.88,
    style: { aggression: 0.55, wobble: 0.08, line: 16 },
  },
  {
    key: 'raka', name: 'RAKA', body: 'van', color: '#2e9e5b', dark: '#14532e',
    top: 308, accel: 302, corner: 1.06,
    style: { aggression: 0.4, wobble: 0.02, line: 0 },
  },
  {
    key: 'sari', name: 'SARI', body: 'roadster', color: '#8e44ad', dark: '#4d2360',
    top: 326, accel: 292, corner: 0.97,
    style: { aggression: 0.95, wobble: 0.1, line: 10 },
  },
  {
    key: 'dio', name: 'DIO', body: 'wedge', color: '#e67e22', dark: '#7e3f08',
    top: 316, accel: 296, corner: 1.02,
    style: { aggression: 0.85, wobble: 0.06, line: -6 },
  },
];

export function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

export function normAngle(a) {
  while (a > Math.PI) a -= 2 * Math.PI;
  while (a < -Math.PI) a += 2 * Math.PI;
  return a;
}

export function formatTime(seconds) {
  if (seconds === null || seconds === undefined || !isFinite(seconds)) return '--:--.--';
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return `${m}:${s.toFixed(2).padStart(5, '0')}`;
}

// Deterministic RNG (mulberry32) so staged screenshot scenes replay exactly.
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function random() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
