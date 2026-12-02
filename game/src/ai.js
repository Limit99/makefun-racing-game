// Ember Ridge GP — AI drivers: follow the racing line, brake for corners
// before they arrive, overtake when a gap opens, and stay in a tight pack
// thanks to light rubber-banding around the player's progress.
import { clamp, mulberry32, normAngle } from './config.js';
import { maxCurvatureAhead, sampleAt } from './track.js';

// Cornering speed from curvature: v = sqrt(lateral grip / curvature).
function cornerSpeed(curv, corner) {
  if (curv < 0.0004) return 999;
  return Math.sqrt((560 * corner) / curv);
}

export function aiInput(car, world, dt) {
  const { track, player } = world;
  const def = car.def;
  const style = def.style || { aggression: 0.5, wobble: 0.05, line: 0 };
  const rng = car.aiRng || (car.aiRng = mulberry32(1000 + car.seed * 77 + 13));

  // Look ahead further the faster we go, and aim at the racing line.
  const look = 62 + car.speed * 0.55;
  const target = sampleAt(track, car.along + look);
  const nx = -Math.sin(target.angle);
  const ny = Math.cos(target.angle);
  let offset = car.lineOffset;
  // Wobble: each driver weaves a little, so the pack never looks like a train.
  offset += Math.sin(world.time * 0.7 + car.seed * 2.1) * 10 * style.wobble * 10;
  const tx = target.x + nx * offset;
  const ty = target.y + ny * offset;

  // Overtake: if a slower car is right ahead, swing to the open side.
  let avoid = 0;
  for (const other of world.cars) {
    if (other === car || other.finished) continue;
    const dx = other.x - car.x;
    const dy = other.y - car.y;
    const ahead = dx * Math.cos(car.angle) + dy * Math.sin(car.angle);
    const side = dx * -Math.sin(car.angle) + dy * Math.cos(car.angle);
    if (ahead > 8 && ahead < 78 && Math.abs(side) < 34 && other.speed < car.speed + 12) {
      avoid = side > 0 ? -30 : 30;
      break;
    }
  }
  const ax = tx + -Math.sin(target.angle) * avoid;
  const ay = ty + Math.cos(target.angle) * avoid;

  const want = Math.atan2(ay - car.y, ax - car.x);
  const diff = normAngle(want - car.angle);
  const steer = clamp(diff * 2.4, -1, 1);

  // Brake early for the corner ahead: the corner speed at the worst
  // curvature in the next stretch decides the target speed.
  const curv = maxCurvatureAhead(track, car.along + car.speed * 0.28, 170);
  let targetSpeed = cornerSpeed(curv, def.corner);
  // Rubber-band: cars behind the player gain a touch, cars ahead lose a touch.
  if (player && player !== car) {
    const gap = player.raceDist - car.raceDist;
    if (gap > 60) targetSpeed *= 1.06;
    else if (gap < -60) targetSpeed *= 0.955;
  }
  targetSpeed = Math.min(targetSpeed, def.top * (car.offTrack ? 0.42 : 1));
  // A little human wobble in the target speed keeps lap times from matching.
  targetSpeed *= 1 - style.wobble * 0.04 * Math.sin(world.time * 1.3 + car.seed);

  const speed = Math.hypot(car.vx, car.vy);
  let throttle = 0;
  let brake = 0;
  if (speed < targetSpeed) throttle = 1;
  else if (speed > targetSpeed + 12) brake = 1;
  else throttle = 0.35;

  // The aggressive drivers use the handbrake on the hairpin.
  const drift =
    style.aggression > 0.8 &&
    curv > 0.009 &&
    speed > 150 &&
    Math.abs(diff) > 0.25;

  // Occasional tiny mistakes so no AI laps are identical.
  if (rng() < 0.0012) car.wobbleUntil = world.time + 0.5;
  const finalSteer = world.time < (car.wobbleUntil || 0) ? -steer * 0.6 : steer;

  return { throttle, brake, steer: clamp(finalSteer, -1, 1), drift };
}
