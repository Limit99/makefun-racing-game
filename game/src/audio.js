// Ember Ridge GP — synthesized sound only (WebAudio, no audio files):
// an engine hum that follows speed, tire noise while drifting, countdown
// beeps, a boost chime and a collision thud. Silent until the first gesture.
export function createAudio() {
  let ctx = null;
  let engineOsc = null;
  let engineOsc2 = null;
  let engineGain = null;
  let noiseGain = null;
  let muted = false;
  let unlocked = false;

  function ensure() {
    if (ctx) return true;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      ctx = new AC();
      engineOsc = ctx.createOscillator();
      engineOsc.type = 'sawtooth';
      engineOsc2 = ctx.createOscillator();
      engineOsc2.type = 'square';
      engineGain = ctx.createGain();
      engineGain.gain.value = 0;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 900;
      engineOsc.connect(filter);
      engineOsc2.connect(filter);
      filter.connect(engineGain);
      engineGain.connect(ctx.destination);
      engineOsc.start();
      engineOsc2.start();
      // Looping white noise for tire scrub, gain kept at zero until drifting.
      const len = ctx.sampleRate;
      const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      const noise = ctx.createBufferSource();
      noise.buffer = buffer;
      noise.loop = true;
      noiseGain = ctx.createGain();
      noiseGain.gain.value = 0;
      const noiseFilter = ctx.createBiquadFilter();
      noiseFilter.type = 'bandpass';
      noiseFilter.frequency.value = 1100;
      noise.connect(noiseFilter);
      noiseFilter.connect(noiseGain);
      noiseGain.connect(ctx.destination);
      noise.start();
      unlocked = true;
      return true;
    } catch {
      return false;
    }
  }

  function beep(freq, dur, when = 0, type = 'sine', vol = 0.22) {
    if (!ctx || muted) return;
    const t = ctx.currentTime + when;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }

  return {
    unlock() {
      if (ensure() && ctx.state === 'suspended') ctx.resume();
    },
    get muted() {
      return muted;
    },
    toggleMute() {
      muted = !muted;
      if (engineGain) engineGain.gain.value = 0;
      if (noiseGain) noiseGain.gain.value = 0;
      return muted;
    },
    // Called every frame while racing: pitch follows speed, volume follows
    // throttle; the noise channel opens while the player drifts.
    engine(speed01, throttle, drifting) {
      if (!ctx || muted || !unlocked) return;
      const t = ctx.currentTime;
      const freq = 62 + speed01 * 195;
      engineOsc.frequency.setTargetAtTime(freq, t, 0.06);
      engineOsc2.frequency.setTargetAtTime(freq * 1.494, t, 0.06);
      engineGain.gain.setTargetAtTime(0.028 + throttle * 0.05 + speed01 * 0.03, t, 0.08);
      noiseGain.gain.setTargetAtTime(drifting ? 0.09 : 0, t, 0.05);
    },
    idle() {
      if (!ctx || muted || !unlocked) return;
      const t = ctx.currentTime;
      engineGain.gain.setTargetAtTime(0, t, 0.1);
      noiseGain.gain.setTargetAtTime(0, t, 0.1);
    },
    count(final) {
      this.unlock();
      beep(final ? 880 : 440, final ? 0.42 : 0.16, 0, 'square', 0.16);
    },
    boost() {
      beep(660, 0.09, 0, 'sine', 0.14);
      beep(990, 0.14, 0.07, 'sine', 0.14);
    },
    thud() {
      beep(90, 0.18, 0, 'triangle', 0.3);
    },
    finish() {
      beep(523, 0.16, 0, 'sine', 0.18);
      beep(659, 0.16, 0.14, 'sine', 0.18);
      beep(784, 0.34, 0.28, 'sine', 0.2);
    },
  };
}
