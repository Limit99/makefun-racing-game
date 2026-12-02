// Ember Ridge GP — the ?shot= scenes. Each one plays the real rules forward
// from a fresh race with a fixed step, steered by the same AI that drives the
// opponents (the player car included), so every frame is something the game
// really does. After staging, the main loop stays frozen on that frame.
import { COUNTDOWN_SECONDS, SHOT_SEED, mulberry32 } from './config.js';
import { aiInput } from './ai.js';
import { resetRace, startRace, stepRace } from './main.js';

const STEP = 1 / 60;

// Step the race forward with every car on autopilot.
function simulate(state, seconds, playerDriftZone) {
  const world = {
    track: state.track,
    cars: state.cars,
    player: state.player,
    time: state.time,
  };
  const steps = Math.round(seconds / STEP);
  for (let i = 0; i < steps; i++) {
    // Autopilot the player too: temporarily mark the race as a shot scene.
    state.shot = state.shot || 'sim';
    stepRace(state, STEP);
    if (state.phase === 'over') break;
    void world;
    void playerDriftZone;
  }
}

// Drive with autopilot until a condition is met (or the step budget runs out).
function simulateUntil(state, done, maxSeconds) {
  const steps = Math.round(maxSeconds / STEP);
  for (let i = 0; i < steps; i++) {
    stepRace(state, STEP);
    if (state.phase === 'over') break;
    if (done(state)) break;
  }
}

export function stageShot(state, name) {
  // Deterministic particle jitter for staged scenes.
  const rng = mulberry32(SHOT_SEED);
  const origRandom = Math.random;
  Math.random = rng;
  try {
    if (name === 'start') {
      resetRace(state);
      startRace(state);
      // Freeze a heartbeat before GO: grid set, first lamp lit.
      state.countdownT = COUNTDOWN_SECONDS - 0.05;
      state.countStep = 3;
      state.phase = 'countdown';
    } else if (name === 'play') {
      resetRace(state);
      startRace(state);
      simulate(state, COUNTDOWN_SECONDS + 0.1);
      // Race into the middle of lap 2, pack still tight in the S-curves.
      simulateUntil(state, (s) => s.player.lap >= 2 && s.player.along > s.track.total * 0.45, 120);
    } else if (name === 'action') {
      resetRace(state);
      startRace(state);
      simulate(state, COUNTDOWN_SECONDS + 0.1);
      // Race to the hairpin, then hold a drift through it so the frame shows
      // tire smoke and fresh skid marks at speed. Stop just before the apex
      // so the drift runs through the entry, where the car is still fast.
      const hair = state.track.hairpin.along;
      simulateUntil(
        state,
        (s) => {
          const rel = ((s.player.along - hair + s.track.total) % s.track.total);
          return rel > s.track.total - 200;
        },
        120,
      );
      state.shot = 'action';
      simulate(state, 1.4);
    } else if (name === 'over') {
      resetRace(state);
      startRace(state);
      simulate(state, COUNTDOWN_SECONDS + 0.1);
      // A full race on autopilot, then the results table.
      simulateUntil(state, (s) => s.phase === 'over', 240);
      if (state.phase !== 'over') {
        // Fallback: force the table if the autopilot somehow stalls.
        state.player.finished = true;
        state.player.finishTime = state.raceTime;
        state.overAt = state.raceTime;
        stepRace(state, STEP);
      }
    }
  } finally {
    Math.random = origRandom;
  }
  state.frozen = true;
}
