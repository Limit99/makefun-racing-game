// Ember Ridge GP — race state, the main loop, lap/position bookkeeping,
// collisions, results, and the debug hook the playtest reads.
import { CAR_DEFS, COUNTDOWN_SECONDS, TOTAL_LAPS, formatTime } from './config.js';
import { buildTrack, sampleAt } from './track.js';
import { collide, createCar, stepCar, updateLap } from './cars.js';
import { aiInput } from './ai.js';
import { createInput } from './input.js';
import { createAudio } from './audio.js';
import { createRenderer } from './render.js';

const canvas = document.getElementById('game');
const renderer = createRenderer(canvas);
const input = createInput(canvas);
const audio = createAudio();

export function createRace() {
  const track = buildTrack();
  // Grid order: the player starts mid-pack (slot 3) so the opening lap is a
  // fight, not a chase from the very back.
  const order = [CAR_DEFS[1], CAR_DEFS[2], CAR_DEFS[3], CAR_DEFS[0], CAR_DEFS[4], CAR_DEFS[5]];
  const cars = order.map((def, i) => {
    const car = createCar(def, track, i);
    car.seed = i + 1;
    return car;
  });
  const state = {
    track,
    cars,
    player: cars[3],
    phase: 'title',
    paused: false,
    time: 0,
    raceTime: 0,
    countdownT: COUNTDOWN_SECONDS,
    countStep: 4,
    results: null,
    overAt: null,
    particles: [],
    skids: [],
    shot: null,
    frozen: false,
    maxSpeed: 0,
    driftSmoke: 0,
  };
  return state;
}

function addSmoke(car, count) {
  const state = currentState;
  for (let i = 0; i < count; i++) {
    const bx = car.x - Math.cos(car.angle) * 14;
    const by = car.y - Math.sin(car.angle) * 14;
    const side = i % 2 === 0 ? -8 : 8;
    state.particles.push({
      x: bx + -Math.sin(car.angle) * side + (Math.random() - 0.5) * 6,
      y: by + Math.cos(car.angle) * side + (Math.random() - 0.5) * 6,
      r: 5 + Math.random() * 4,
      life: 0.9,
      maxLife: 0.9,
      alpha: 0.55,
      color: 'rgba(220,220,225,A)',
      vx: (Math.random() - 0.5) * 12,
      vy: -14 - Math.random() * 10,
    });
  }
  state.driftSmoke += count;
}

function addDust(car, count) {
  const state = currentState;
  for (let i = 0; i < count; i++) {
    state.particles.push({
      x: car.x + (Math.random() - 0.5) * 20,
      y: car.y + (Math.random() - 0.5) * 20,
      r: 4 + Math.random() * 4,
      life: 0.6,
      maxLife: 0.6,
      alpha: 0.45,
      color: 'rgba(150,120,70,A)',
      vx: (Math.random() - 0.5) * 16,
      vy: (Math.random() - 0.5) * 16,
    });
  }
}

function addSpark(car, count) {
  const state = currentState;
  for (let i = 0; i < count; i++) {
    state.particles.push({
      x: car.x + (Math.random() - 0.5) * 24,
      y: car.y + (Math.random() - 0.5) * 24,
      r: 2 + Math.random() * 2.5,
      life: 0.4,
      maxLife: 0.4,
      alpha: 0.95,
      color: 'rgba(255,200,60,A)',
      vx: (Math.random() - 0.5) * 90,
      vy: (Math.random() - 0.5) * 90,
    });
  }
}

function addSkid(car) {
  const state = currentState;
  const bx = car.x - Math.cos(car.angle) * 13;
  const by = car.y - Math.sin(car.angle) * 13;
  const px = -Math.sin(car.angle);
  const py = Math.cos(car.angle);
  for (const side of [-9, 9]) {
    const x = bx + px * side;
    const y = by + py * side;
    const prev = car['skidPrev' + side];
    if (prev) {
      state.skids.push({ x1: prev.x, y1: prev.y, x2: x, y2: y, alpha: 0.5 });
      if (state.skids.length > 700) state.skids.splice(0, state.skids.length - 700);
    }
    car['skidPrev' + side] = { x, y };
  }
}

let currentState = null;
const ctx = {
  get track() {
    return currentState.track;
  },
  addSmoke,
  addDust,
  addSpark,
  addSkid,
};

function rankCars(state) {
  const ordered = [...state.cars].sort((a, b) => {
    if (a.finished !== b.finished) return a.finished ? -1 : 1;
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    return b.raceDist - a.raceDist;
  });
  ordered.forEach((car, i) => {
    car.pos = i + 1;
  });
  return ordered;
}

function buildResults(state) {
  const ordered = rankCars(state);
  const winner = ordered[0];
  state.results = ordered.map((car, i) => {
    const posText = ['1st', '2nd', '3rd', '4th', '5th', '6th'][i];
    let gap;
    if (car.finished) {
      gap = i === 0 ? formatTime(car.finishTime) : `+${(car.finishTime - winner.finishTime).toFixed(2)}s`;
    } else {
      gap = `LAP ${Math.min(car.lap, TOTAL_LAPS)}/${TOTAL_LAPS}`;
    }
    return {
      name: car.name,
      color: car.color,
      posText,
      gap,
      player: car.def.player,
      finished: car.finished,
    };
  });
}

export function resetRace(state) {
  const fresh = createRace();
  fresh.shot = state.shot;
  fresh.frozen = state.frozen;
  Object.keys(fresh).forEach((k) => {
    state[k] = fresh[k];
  });
  state.phase = 'title';
}

export function startRace(state) {
  for (const car of state.cars) {
    car.lapStartTime = 0;
  }
  state.phase = 'countdown';
  state.countdownT = COUNTDOWN_SECONDS;
  state.countStep = 4;
  state.raceTime = 0;
  audio.unlock();
}

export function stepRace(state, dt) {
  currentState = state;
  if (state.paused) return;
  state.time += dt;

  if (state.phase === 'countdown') {
    state.countdownT -= dt;
    const step = Math.ceil(state.countdownT);
    if (step !== state.countStep && step >= 1) {
      state.countStep = step;
      audio.count(false);
    }
    if (state.countdownT <= 0.2 && state.countStep !== 0) {
      state.countStep = 0;
      audio.count(true);
    }
    if (state.countdownT <= 0) {
      state.phase = 'race';
      state.raceTime = 0;
    }
    return;
  }
  if (state.phase !== 'race') return;

  state.raceTime += dt;
  const world = {
    track: state.track,
    cars: state.cars,
    player: state.player,
    time: state.time,
  };

  for (const car of state.cars) {
    if (car.finished) continue;
    let inp;
    if (car.def.player && !state.shot) {
      inp = input.drive();
    } else {
      inp = aiInput(car, world, dt);
      if (car.def.player && state.shot === 'action') {
        // In the action scene the player holds a drift through the hairpin,
        // from the entry (still fast) to just past the apex.
        const hair = state.track.hairpin.along;
        const rel = ((car.along - hair + state.track.total) % state.track.total);
        if (rel < 260 || rel > state.track.total - 320) {
          inp = { ...inp, drift: true, steer: inp.steer === 0 ? 0.6 : inp.steer };
        }
      }
    }
    const wasBoosting = car.boosting;
    stepCar(car, inp, dt, ctx);
    if (car.boosting && !wasBoosting) audio.boost();
    const ev = updateLap(car, state.track, state.raceTime);
    if (ev === 'finish' && car.def.player) audio.finish();
  }

  // Car-to-car collisions.
  for (let i = 0; i < state.cars.length; i++) {
    for (let j = i + 1; j < state.cars.length; j++) {
      collide(state.cars[i], state.cars[j], ctx);
    }
  }

  rankCars(state);
  const player = state.player;
  if (player.speed > state.maxSpeed) state.maxSpeed = player.speed;

  // Particles and skid fade.
  for (const p of state.particles) {
    p.life -= dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.r += 9 * dt;
    p.alpha = Math.max(0, (p.life / p.maxLife) * 0.55);
  }
  state.particles = state.particles.filter((p) => p.life > 0);
  for (const s of state.skids) s.alpha = Math.max(0, s.alpha - dt * 0.012);

  // Engine sound follows the player.
  if (!state.shot) {
    audio.engine(Math.min(1, player.speed / 340), input.drive().throttle, player.drifting);
  }

  // Race over: once the player finishes, give the pack up to 25 s, then show
  // the table with whoever is still out there marked by lap.
  if (player.finished && state.overAt === null) {
    state.overAt = state.raceTime + 25;
  }
  if (state.overAt !== null && state.raceTime >= state.overAt) {
    buildResults(state);
    state.phase = 'over';
    audio.idle();
  }
  if (state.cars.every((c) => c.finished) && state.phase === 'race') {
    buildResults(state);
    state.phase = 'over';
    audio.idle();
  }
}

function debug(state) {
  const p = state.player;
  // Aim point and corner speed for the playtest's keyboard driver.
  const look = 62 + p.speed * 0.55;
  const aim = sampleAt(state.track, p.along + look);
  let maxCurv = 0;
  for (let d = 0; d <= 170; d += state.track.total / state.track.count) {
    const c = Math.abs(sampleAt(state.track, p.along + p.speed * 0.28 + d).curv);
    if (c > maxCurv) maxCurv = c;
  }
  const cornerKmh = maxCurv < 0.0004 ? 999 : Math.round(Math.sqrt(560 / maxCurv) * 0.58);
  return {
    phase: state.phase,
    paused: state.paused,
    lap: p.lap,
    pos: p.pos,
    speedKmh: Math.round(p.speed * 0.58),
    speed: Math.round(p.speed),
    raceTime: +state.raceTime.toFixed(2),
    lastLap: p.lastLap,
    bestLap: p.bestLap,
    lapTimes: p.lapTimes.map((t) => +t.toFixed(2)),
    offTrack: p.offTrack,
    drifting: p.drifting,
    boosting: p.boosting,
    smoke: state.driftSmoke,
    skids: state.skids.length,
    maxSpeedKmh: Math.round(state.maxSpeed * 0.58),
    finished: p.finished,
    x: Math.round(p.x),
    y: Math.round(p.y),
    angle: +p.angle.toFixed(2),
    along: Math.round(p.along),
    aimX: Math.round(aim.x),
    aimY: Math.round(aim.y),
    cornerKmh,
    hairpinAlong: Math.round(state.track.hairpin.along),
    trackTotal: Math.round(state.track.total),
    results: state.results,
    cars: state.cars.map((c) => ({
      name: c.name,
      lap: c.lap,
      pos: c.pos,
      speedKmh: Math.round(c.speed * 0.58),
      finished: c.finished,
    })),
  };
}

const state = createRace();
currentState = state;

// Debug + playtest hook (same realm trick as the survival playtest: import
// this module from inside page.evaluate to reach this object).
window.__emberRidge = { state, debug: () => debug(state), startRace: () => startRace(state) };

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
if (shot) {
  state.shot = shot;
  state.frozen = true;
  import('./shots.js')
    .then((m) => m.stageShot(state, shot))
    .catch((err) => console.error('shot staging failed', err));
}

let last = performance.now();
function frame(now) {
  const dt = Math.min(1 / 30, Math.max(0, (now - last) / 1000));
  last = now;
  currentState = state;

  // Global keys.
  if (input.wasPressed('KeyM')) audio.toggleMute();
  if (input.wasPressed('KeyP') && (state.phase === 'race' || state.phase === 'countdown')) {
    state.paused = !state.paused;
    if (state.paused) audio.idle();
  }
  const click = input.takeClick();
  if (state.phase === 'title') {
    if (input.wasPressed('Enter') || input.wasPressed('Space') || click) {
      audio.unlock();
      startRace(state);
    }
  } else if (state.phase === 'over') {
    if (input.wasPressed('KeyR') || click) {
      resetRace(state);
      startRace(state);
    }
  } else if (state.phase === 'race' && input.wasPressed('KeyR')) {
    resetRace(state);
    startRace(state);
  }
  input.endFrame();

  if (!state.frozen) stepRace(state, dt);
  renderer.render(state);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
