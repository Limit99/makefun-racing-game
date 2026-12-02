// Ember Ridge GP — car physics: arcade forward/lateral velocity model with
// steering, braking, drift (handbrake), grass slowdown and boost pads.
import { TOTAL_LAPS, clamp } from './config.js';
import { nearestSample, onBoostPad, sampleAt } from './track.js';

export function createCar(def, track, slot) {
  const row = Math.floor(slot / 2);
  const col = slot % 2;
  const along = track.total - 52 - row * 48;
  const s = sampleAt(track, along);
  const lateral = col === 0 ? -24 : 24;
  const nx = -Math.sin(s.angle);
  const ny = Math.cos(s.angle);
  const near = nearestSample(track, s.x + nx * lateral, s.y + ny * lateral, -1);
  return {
    def,
    name: def.name,
    body: def.body,
    color: def.color,
    dark: def.dark,
    x: s.x + nx * lateral,
    y: s.y + ny * lateral,
    angle: s.angle,
    vx: 0,
    vy: 0,
    speed: 0,
    hint: near.index,
    along: near.along,
    raceDist: near.along - track.total,
    prevAlong: near.along,
    lap: 1,
    lapStartTime: 0,
    lapTimes: [],
    bestLap: null,
    lastLap: null,
    finished: false,
    finishTime: null,
    cp: 0,
    pos: slot + 1,
    offTrack: false,
    drifting: false,
    boosting: false,
    smoke: 0,
    lineOffset: def.style ? def.style.line || 0 : 0,
    seed: 0,
  };
}

// Advance one car's lap bookkeeping from its continuous race distance.
// Returns 'lap' when a lap completes, 'finish' when the race is done.
export function updateLap(car, track, raceTime) {
  const lapLen = track.total;
  const thresholds = [0.25, 0.5, 0.75, 1.0];
  const base = (car.lap - 1) * lapLen;
  const target = base + thresholds[car.cp] * lapLen;
  if (car.raceDist < target) return null;
  if (car.cp < 3) {
    car.cp += 1;
    return null;
  }
  // Crossed the start/finish line with all checkpoints visited.
  const lapTime = raceTime - car.lapStartTime;
  car.lapTimes.push(lapTime);
  car.lastLap = lapTime;
  if (car.bestLap === null || lapTime < car.bestLap) car.bestLap = lapTime;
  car.cp = 0;
  car.lap += 1;
  car.lapStartTime = raceTime;
  if (car.lap > TOTAL_LAPS) {
    car.finished = true;
    car.finishTime = raceTime;
    return 'finish';
  }
  return 'lap';
}

export function stepCar(car, input, dt, ctx) {
  const { track } = ctx;
  const fwdX = Math.cos(car.angle);
  const fwdY = Math.sin(car.angle);
  const perX = -fwdY;
  const perY = fwdX;
  let fwd = car.vx * fwdX + car.vy * fwdY;
  let lat = car.vx * perX + car.vy * perY;

  const near = nearestSample(track, car.x, car.y, car.hint);
  car.hint = near.index;
  car.offTrack = Math.abs(near.lateral) > track.halfWidth;
  car.boosting = onBoostPad(track, near.along, near.lateral);

  // Steering authority fades a little at very high speed, grows from a stop.
  const authority = 2.9 * Math.min(1, Math.abs(fwd) / 80);
  const highSpeedCalm = 1 - Math.min(0.42, Math.abs(fwd) / 950);
  const driftTurn = input.drift && Math.abs(fwd) > 90 ? 1.4 : 1;
  car.angle += input.steer * authority * highSpeedCalm * driftTurn * dt * (fwd >= 0 ? 1 : -1);

  const top = car.def.top * (car.offTrack ? 0.42 : 1) * (car.boosting ? 1.35 : 1);
  let acc = 0;
  if (input.throttle > 0) acc += car.def.accel * input.throttle;
  if (input.brake > 0) {
    if (fwd > 8) acc -= 540 * input.brake;
    else acc -= 210 * input.brake; // reverse
  }
  // Rolling drag, much stronger on grass.
  acc -= fwd * (car.offTrack ? 1.5 : 0.22);
  if (input.throttle <= 0 && input.brake <= 0) acc -= fwd * 0.35;
  if (car.boosting && fwd > 0) acc += 430;
  fwd += acc * dt;
  fwd = clamp(fwd, -130, Math.max(top, 60));

  // Lateral grip: the handbrake lets the tail step out.
  const grip = input.drift && Math.abs(fwd) > 90 ? 1.7 : 9.5;
  lat *= Math.exp(-grip * dt);
  car.drifting = input.drift && Math.abs(fwd) > 90 && Math.abs(lat) > 15;

  const nFwdX = Math.cos(car.angle);
  const nFwdY = Math.sin(car.angle);
  const nPerX = -nFwdY;
  const nPerY = nFwdX;
  car.vx = nFwdX * fwd + nPerX * lat;
  car.vy = nFwdY * fwd + nPerY * lat;
  car.x += car.vx * dt;
  car.y += car.vy * dt;
  car.x = clamp(car.x, 14, 1266);
  car.y = clamp(car.y, 14, 706);
  car.speed = Math.hypot(car.vx, car.vy);

  // Continuous race distance, robust across the start-line wrap.
  const now = nearestSample(track, car.x, car.y, car.hint);
  car.hint = now.index;
  car.along = now.along;
  let delta = now.along - car.prevAlong;
  if (delta > track.total / 2) delta -= track.total;
  if (delta < -track.total / 2) delta += track.total;
  car.raceDist += delta;
  car.prevAlong = now.along;

  // Tire smoke and skid marks while the handbrake is held at speed; dust on
  // the grass. Smoke starts with the handbrake, not only once the tail is
  // fully out, so a short drift still reads on screen.
  if (input.drift && Math.abs(fwd) > 90) {
    car.smoke += 1;
    ctx.addSmoke(car, 2);
    ctx.addSkid(car);
  } else {
    // Forget the last skid point when the drift ends, or the next drift
    // would draw one long line across the whole map from the old spot.
    car['skidPrev-9'] = null;
    car['skidPrev9'] = null;
    if (car.offTrack && car.speed > 90) ctx.addDust(car, 1);
  }
  if (car.boosting && car.speed > 60) ctx.addSpark(car, 1);
}

// Push two overlapping cars apart and trade a little speed along the normal.
export function collide(a, b, ctx) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const d = Math.hypot(dx, dy);
  const min = 30;
  if (d >= min || d === 0) return;
  const nx = dx / d;
  const ny = dy / d;
  const push = (min - d) / 2;
  a.x -= nx * push;
  a.y -= ny * push;
  b.x += nx * push;
  b.y += ny * push;
  const rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
  if (rel < 0) {
    const impulse = -rel * 0.45;
    a.vx -= nx * impulse;
    a.vy -= ny * impulse;
    b.vx += nx * impulse;
    b.vy += ny * impulse;
    if (-rel > 60) ctx.addSpark(a, 6);
  }
}
