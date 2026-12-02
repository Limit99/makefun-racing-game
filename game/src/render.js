// Ember Ridge GP — all drawing: a pre-rendered track layer, six cars with
// distinct silhouettes, particles, the HUD, and the title/countdown/results
// screens. Nothing here loads a network resource; everything is canvas.
import { COUNTDOWN_SECONDS, TOTAL_LAPS, VIEW, formatTime, mulberry32 } from './config.js';
import { sampleAt } from './track.js';

const W = VIEW.width;
const H = VIEW.height;

function drawCheckered(ctx, x, y, w, h, cells) {
  const cw = w / cells;
  const ch = h / 2;
  for (let i = 0; i < cells; i++) {
    for (let j = 0; j < 2; j++) {
      ctx.fillStyle = (i + j) % 2 === 0 ? '#f5f5f5' : '#151515';
      ctx.fillRect(x + i * cw, y + j * ch, cw, ch);
    }
  }
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  let staticLayer = null;
  let staticTrack = null;

  function buildStatic(track) {
    if (staticTrack === track && staticLayer) return staticLayer;
    staticTrack = track;
    const off = document.createElement('canvas');
    off.width = W;
    off.height = H;
    const c = off.getContext('2d');
    const rng = mulberry32(20261202);

    // Grass with mowing stripes.
    const grass = c.createLinearGradient(0, 0, 0, H);
    grass.addColorStop(0, '#3f8f3a');
    grass.addColorStop(1, '#2f7a2e');
    c.fillStyle = grass;
    c.fillRect(0, 0, W, H);
    c.fillStyle = 'rgba(255,255,255,0.045)';
    for (let x = 0; x < W; x += 96) c.fillRect(x, 0, 48, H);

    // Trees scattered outside the asphalt (seeded, so the scene is stable).
    const pts = track.samples;
    const farFromTrack = (x, y, min) => {
      for (let i = 0; i < pts.length; i += 6) {
        const dx = pts[i].x - x;
        const dy = pts[i].y - y;
        if (dx * dx + dy * dy < min * min) return false;
      }
      return true;
    };
    for (let i = 0; i < 260; i++) {
      const x = 24 + rng() * (W - 48);
      const y = 24 + rng() * (H - 48);
      if (!farFromTrack(x, y, 92)) continue;
      const r = 7 + rng() * 9;
      c.fillStyle = 'rgba(0,0,0,0.18)';
      c.beginPath();
      c.ellipse(x + 3, y + 4, r, r * 0.75, 0, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = rng() > 0.5 ? '#1f6b24' : '#2a7d2c';
      c.beginPath();
      c.arc(x, y, r, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = 'rgba(255,255,255,0.12)';
      c.beginPath();
      c.arc(x - r * 0.3, y - r * 0.3, r * 0.45, 0, Math.PI * 2);
      c.fill();
    }

    // Grandstands: rows of spectators beside the start straight and the top.
    const stand = (x0, y0, w, rows) => {
      c.fillStyle = '#5d4037';
      c.fillRect(x0 - 6, y0 - 6, w + 12, rows * 11 + 12);
      for (let r = 0; r < rows; r++) {
        for (let x = x0 + 4; x < x0 + w; x += 9) {
          c.fillStyle = ['#ff5252', '#ffd740', '#40c4ff', '#ffffff', '#ff80ab'][Math.floor(rng() * 5)];
          c.fillRect(x, y0 + r * 11, 5, 6);
        }
      }
    };
    stand(330, 668, 460, 2);
    stand(700, 300, 320, 2);

    // Asphalt: one thick stroked path through every sample.
    c.lineJoin = 'round';
    c.lineCap = 'round';
    c.beginPath();
    pts.forEach((p, i) => (i === 0 ? c.moveTo(p.x, p.y) : c.lineTo(p.x, p.y)));
    c.closePath();
    c.strokeStyle = '#33363d';
    c.lineWidth = 96;
    c.stroke();
    c.strokeStyle = '#3d4048';
    c.lineWidth = 88;
    c.stroke();

    // Kerbs on the outside of every sharp corner.
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      if (Math.abs(p.curv) < 0.0032) continue;
      const side = p.curv > 0 ? 1 : -1; // outside of the corner
      const nx = -Math.sin(p.angle) * side;
      const ny = Math.cos(p.angle) * side;
      const bx = p.x + nx * 48;
      const by = p.y + ny * 48;
      c.fillStyle = Math.floor(p.dist / 14) % 2 === 0 ? '#e33' : '#f5f5f5';
      c.save();
      c.translate(bx, by);
      c.rotate(p.angle);
      c.fillRect(-7, -7, 14, 14);
      c.restore();
    }

    // White edge lines.
    c.beginPath();
    pts.forEach((p, i) => (i === 0 ? c.moveTo(p.x, p.y) : c.lineTo(p.x, p.y)));
    c.closePath();
    c.strokeStyle = 'rgba(255,255,255,0.85)';
    c.lineWidth = 3;
    c.stroke();
    // Dashed centre line.
    c.beginPath();
    pts.forEach((p, i) => (i === 0 ? c.moveTo(p.x, p.y) : c.lineTo(p.x, p.y)));
    c.closePath();
    c.strokeStyle = 'rgba(255,255,255,0.55)';
    c.lineWidth = 3;
    c.setLineDash([18, 22]);
    c.stroke();
    c.setLineDash([]);

    // Checkered start/finish line across the asphalt at sample 0.
    const s0 = pts[0];
    c.save();
    c.translate(s0.x, s0.y);
    c.rotate(s0.angle);
    c.fillStyle = '#151515';
    c.fillRect(-2, -48, 16, 96);
    drawCheckered(c, -2, -48, 16, 96, 2);
    c.restore();

    // Boost pads: glowing chevrons painted on the asphalt.
    for (const pad of track.boostPads) {
      for (let d = 0; d < pad.length; d += 22) {
        const s = sampleAt(track, pad.along + d);
        c.save();
        c.translate(s.x, s.y);
        c.rotate(s.angle);
        c.fillStyle = 'rgba(0,229,255,0.85)';
        c.beginPath();
        c.moveTo(-6, -26);
        c.lineTo(10, 0);
        c.lineTo(-6, 26);
        c.lineTo(2, 0);
        c.closePath();
        c.fill();
        c.restore();
      }
    }

    // Start-line banner posts and a small "EMBER RIDGE" board.
    c.fillStyle = '#222';
    c.fillRect(s0.x - 4, s0.y - 66, 8, 18);
    c.fillRect(s0.x - 4, s0.y + 48, 8, 18);
    staticLayer = off;
    return off;
  }

  function drawCar(car) {
    const body = car.body;
    ctx.save();
    ctx.translate(car.x, car.y);
    ctx.rotate(car.angle);
    // Soft shadow.
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath();
    ctx.ellipse(2, 3, 19, 11, 0, 0, Math.PI * 2);
    ctx.fill();
    // Wheels.
    ctx.fillStyle = '#111';
    const wheelY = body === 'van' ? 11 : 10;
    ctx.fillRect(-13, -wheelY - 3, 9, 5);
    ctx.fillRect(5, -wheelY - 3, 9, 5);
    ctx.fillRect(-13, wheelY - 2, 9, 5);
    ctx.fillRect(5, wheelY - 2, 9, 5);
    // Body silhouette, one per car type.
    ctx.fillStyle = car.color;
    ctx.strokeStyle = car.dark;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    if (body === 'coupe') {
      ctx.moveTo(-19, -9);
      ctx.lineTo(14, -9);
      ctx.quadraticCurveTo(20, -8, 20, -2);
      ctx.lineTo(20, 4);
      ctx.quadraticCurveTo(18, 9, 10, 9);
      ctx.lineTo(-14, 9);
      ctx.quadraticCurveTo(-20, 8, -19, 0);
      ctx.closePath();
    } else if (body === 'hatch') {
      ctx.moveTo(-16, -9);
      ctx.quadraticCurveTo(-18, 0, -16, 9);
      ctx.lineTo(12, 9);
      ctx.quadraticCurveTo(17, 8, 17, 0);
      ctx.quadraticCurveTo(17, -8, 12, -9);
      ctx.closePath();
    } else if (body === 'pickup') {
      ctx.moveTo(-19, -9);
      ctx.lineTo(18, -9);
      ctx.lineTo(18, 9);
      ctx.lineTo(-19, 9);
      ctx.closePath();
    } else if (body === 'van') {
      ctx.moveTo(-20, -10);
      ctx.lineTo(19, -10);
      ctx.quadraticCurveTo(21, 0, 19, 10);
      ctx.lineTo(-19, 10);
      ctx.quadraticCurveTo(-21, 0, -20, -10);
      ctx.closePath();
    } else if (body === 'roadster') {
      ctx.moveTo(-18, -8);
      ctx.lineTo(6, -9);
      ctx.quadraticCurveTo(20, -7, 20, 0);
      ctx.quadraticCurveTo(20, 7, 6, 9);
      ctx.lineTo(-16, 8);
      ctx.quadraticCurveTo(-19, 0, -18, -8);
      ctx.closePath();
    } else {
      // wedge
      ctx.moveTo(-18, -9);
      ctx.lineTo(21, 0);
      ctx.lineTo(-18, 9);
      ctx.closePath();
    }
    ctx.fill();
    ctx.stroke();
    // Cabin / windshield.
    ctx.fillStyle = 'rgba(20,30,45,0.92)';
    if (body === 'pickup') {
      ctx.fillRect(-14, -7, 9, 14);
      ctx.fillStyle = car.dark;
      ctx.fillRect(2, -7, 13, 14);
    } else if (body === 'van') {
      ctx.fillRect(-16, -7, 30, 14);
    } else if (body === 'wedge') {
      ctx.fillRect(-8, -6, 10, 12);
    } else {
      ctx.beginPath();
      ctx.ellipse(-2, 0, 8, 6.5, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    // Headlights.
    ctx.fillStyle = '#fff8c0';
    ctx.fillRect(18, -7, 2.5, 3);
    ctx.fillRect(18, 4, 2.5, 3);
    ctx.restore();

    // Player marker: a small floating tag so the eye finds your car.
    if (car.def.player) {
      ctx.save();
      ctx.translate(car.x, car.y - 26);
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.moveTo(0, 6);
      ctx.lineTo(-6, -3);
      ctx.lineTo(6, -3);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }

  function panel(x, y, w, h, alpha = 0.62) {
    ctx.fillStyle = `rgba(8,10,16,${alpha})`;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 10);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.16)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  function drawHud(state) {
    const player = state.player;
    // LAP — top left.
    panel(18, 14, 190, 76);
    ctx.fillStyle = '#ffb347';
    ctx.font = '800 15px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('LAP', 34, 38);
    ctx.fillStyle = '#fff';
    ctx.font = '800 34px system-ui, sans-serif';
    ctx.fillText(`${Math.min(player.lap, TOTAL_LAPS)}/${TOTAL_LAPS}`, 34, 72);
    ctx.fillStyle = '#cfd8dc';
    ctx.font = '600 14px system-ui, sans-serif';
    ctx.fillText(formatTime(state.raceTime - player.lapStartTime), 118, 40);
    ctx.fillText('lap time', 118, 60);

    // POS + lap times — top right.
    panel(W - 218, 14, 200, 108);
    ctx.fillStyle = '#40c4ff';
    ctx.font = '800 15px system-ui, sans-serif';
    ctx.fillText('POS', W - 202, 38);
    ctx.fillStyle = '#fff';
    ctx.font = '800 34px system-ui, sans-serif';
    ctx.fillText(`${player.pos}/6`, W - 202, 72);
    ctx.fillStyle = '#cfd8dc';
    ctx.font = '600 13px system-ui, sans-serif';
    ctx.fillText(`LAST  ${formatTime(player.lastLap)}`, W - 202, 94);
    ctx.fillText(`BEST  ${formatTime(player.bestLap)}`, W - 202, 112);

    // Speed — bottom right, huge.
    panel(W - 218, H - 92, 200, 78);
    ctx.fillStyle = '#fff';
    ctx.font = '800 46px system-ui, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(String(Math.round(player.speed * 0.58)), W - 66, H - 34);
    ctx.fillStyle = '#ffb347';
    ctx.font = '800 15px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('km/h', W - 58, H - 34);
    if (player.boosting) {
      ctx.fillStyle = '#00e5ff';
      ctx.font = '800 14px system-ui, sans-serif';
      ctx.fillText('BOOST!', W - 202, H - 66);
    }
    if (player.offTrack) {
      ctx.fillStyle = '#ff8a65';
      ctx.font = '800 14px system-ui, sans-serif';
      ctx.fillText('OFF TRACK', W - 202, H - 66);
    }

    // Minimap — bottom left.
    panel(18, H - 128, 208, 114);
    const pts = state.track.samples;
    let minX = 1e9;
    let maxX = -1e9;
    let minY = 1e9;
    let maxY = -1e9;
    for (const p of pts) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    }
    const sx = 184 / (maxX - minX);
    const sy = 90 / (maxY - minY);
    const sc = Math.min(sx, sy);
    const ox = 30 + (184 - (maxX - minX) * sc) / 2;
    const oy = H - 116 + (90 - (maxY - minY) * sc) / 2;
    ctx.strokeStyle = 'rgba(255,255,255,0.75)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    pts.forEach((p, i) => {
      const px = ox + (p.x - minX) * sc;
      const py = oy + (p.y - minY) * sc;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.closePath();
    ctx.stroke();
    for (const car of state.cars) {
      ctx.fillStyle = car.color;
      ctx.beginPath();
      ctx.arc(ox + (car.x - minX) * sc, oy + (car.y - minY) * sc, car.def.player ? 4.5 : 3, 0, Math.PI * 2);
      ctx.fill();
    }

    // Controls hint — bottom centre.
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.font = '600 14px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('↑ gas · ↓ brake / reverse · ← → steer · SPACE drift · P pause · M mute', W / 2, H - 12);

    // Race clock — top centre.
    ctx.fillStyle = 'rgba(8,10,16,0.62)';
    ctx.beginPath();
    ctx.roundRect(W / 2 - 70, 14, 140, 40, 10);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = '800 22px system-ui, sans-serif';
    ctx.fillText(formatTime(state.raceTime), W / 2, 43);
  }

  function drawCountdown(state) {
    const t = state.countdownT;
    const n = Math.min(3, Math.ceil(t)); // ceil(3.15) is 4; the count is 3-2-1.
    ctx.fillStyle = 'rgba(8,10,16,0.45)';
    ctx.fillRect(0, 0, W, H);
    // Lights: one more red lamp each second, all green on GO.
    const litCount = t <= 0.2 ? 3 : 4 - n;
    for (let i = 0; i < 3; i++) {
      const on = i < litCount;
      ctx.fillStyle = t <= 0.2 ? '#37e08b' : on ? '#ff3b30' : '#3a3f47';
      ctx.beginPath();
      ctx.arc(W / 2 - 56 + i * 56, 250, 22, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.4)';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    ctx.fillStyle = '#fff';
    ctx.font = '800 120px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(t <= 0.2 ? 'GO!' : String(Math.max(1, n)), W / 2, 430);
    ctx.font = '600 20px system-ui, sans-serif';
    ctx.fillStyle = '#cfd8dc';
    ctx.fillText('Hold ↑ to launch — brake late, drift the hairpin', W / 2, 480);
  }

  function drawTitle(state) {
    ctx.fillStyle = 'rgba(10,12,18,0.72)';
    ctx.fillRect(0, 0, W, H);
    ctx.textAlign = 'center';
    const grad = ctx.createLinearGradient(W / 2 - 260, 0, W / 2 + 260, 0);
    grad.addColorStop(0, '#ffb347');
    grad.addColorStop(0.5, '#ff5722');
    grad.addColorStop(1, '#e63946');
    ctx.fillStyle = grad;
    ctx.font = '800 84px system-ui, sans-serif';
    ctx.fillText('EMBER RIDGE GP', W / 2, 210);
    ctx.fillStyle = '#fff';
    ctx.font = '600 24px system-ui, sans-serif';
    ctx.fillText('3 laps · 6 cars · one ridge, no brakes spared', W / 2, 258);
    ctx.fillStyle = '#cfd8dc';
    ctx.font = '600 18px system-ui, sans-serif';
    ctx.fillText('↑ gas      ↓ brake / reverse      ← → steer      SPACE drift      P pause      M mute', W / 2, 330);
    ctx.fillText('Grass slows you down. Cyan chevrons boost you. Brake early, exit fast.', W / 2, 362);
    const blink = Math.floor(state.time * 1.6) % 2 === 0;
    if (blink) {
      ctx.fillStyle = '#ffb347';
      ctx.font = '800 28px system-ui, sans-serif';
      ctx.fillText('PRESS ENTER OR CLICK TO START', W / 2, 440);
    }
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.font = '600 15px system-ui, sans-serif';
    ctx.fillText('An original top-down racer — no assets, no network, just canvas and nerve.', W / 2, 500);
  }

  function drawResults(state) {
    ctx.fillStyle = 'rgba(8,10,16,0.66)';
    ctx.fillRect(0, 0, W, H);
    const results = state.results;
    panel(W / 2 - 300, 90, 600, 500);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffb347';
    ctx.font = '800 44px system-ui, sans-serif';
    const you = results.find((r) => r.player);
    ctx.fillText(`FINISH — ${you ? you.posText : ''}`, W / 2, 160);
    ctx.fillStyle = '#fff';
    ctx.font = '600 20px system-ui, sans-serif';
    ctx.fillText(`Total ${formatTime(state.raceTime)}   ·   Best lap ${formatTime(state.player.bestLap)}`, W / 2, 196);
    ctx.textAlign = 'left';
    ctx.font = '600 19px system-ui, sans-serif';
    let y = 240;
    ctx.fillStyle = '#90a4ae';
    ctx.fillText('POS', W / 2 - 260, y);
    ctx.fillText('DRIVER', W / 2 - 190, y);
    ctx.fillText('TIME', W / 2 + 130, y);
    y += 12;
    ctx.strokeStyle = 'rgba(255,255,255,0.2)';
    ctx.beginPath();
    ctx.moveTo(W / 2 - 260, y);
    ctx.lineTo(W / 2 + 260, y);
    ctx.stroke();
    y += 34;
    for (const r of results) {
      ctx.fillStyle = r.player ? '#ffb347' : '#fff';
      ctx.fillText(r.posText, W / 2 - 260, y);
      ctx.fillStyle = r.color;
      ctx.fillRect(W / 2 - 205, y - 13, 16, 16);
      ctx.fillStyle = r.player ? '#ffb347' : '#eceff1';
      ctx.fillText(r.name, W / 2 - 180, y);
      ctx.fillText(r.gap, W / 2 + 130, y);
      y += 36;
    }
    ctx.textAlign = 'center';
    const blink = Math.floor(state.time * 1.6) % 2 === 0;
    if (blink) {
      ctx.fillStyle = '#40c4ff';
      ctx.font = '800 22px system-ui, sans-serif';
      ctx.fillText('PRESS R TO RACE AGAIN', W / 2, 556);
    }
  }

  function drawPause() {
    ctx.fillStyle = 'rgba(8,10,16,0.55)';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#fff';
    ctx.font = '800 56px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('PAUSED', W / 2, 360);
    ctx.font = '600 20px system-ui, sans-serif';
    ctx.fillStyle = '#cfd8dc';
    ctx.fillText('Press P to resume', W / 2, 400);
  }

  return {
    render(state) {
      const base = buildStatic(state.track);
      ctx.clearRect(0, 0, W, H);
      ctx.drawImage(base, 0, 0);
      // Skid marks (persistent, slowly fading).
      for (const s of state.skids) {
        ctx.strokeStyle = `rgba(15,15,18,${s.alpha})`;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(s.x1, s.y1);
        ctx.lineTo(s.x2, s.y2);
        ctx.stroke();
      }
      // Boost glow pulses on the pads.
      const pulse = 0.45 + 0.3 * Math.sin(state.time * 5);
      for (const pad of state.track.boostPads) {
        const s = sampleAt(state.track, pad.along + pad.length / 2);
        ctx.save();
        ctx.translate(s.x, s.y);
        ctx.rotate(s.angle);
        ctx.fillStyle = `rgba(0,229,255,${pulse * 0.25})`;
        ctx.fillRect(-pad.length / 2, -44, pad.length, 88);
        ctx.restore();
      }
      // Cars, slowest first so the leader draws on top.
      const ordered = [...state.cars].sort((a, b) => a.pos - b.pos);
      for (const car of ordered) drawCar(car);
      // Particles.
      for (const p of state.particles) {
        ctx.fillStyle = p.color.replace('A', String(p.alpha));
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
      }
      if (state.phase === 'race' || state.phase === 'over' || state.phase === 'countdown') {
        drawHud(state);
      }
      if (state.phase === 'title') drawTitle(state);
      else if (state.phase === 'countdown') drawCountdown(state);
      else if (state.phase === 'over') drawResults(state);
      if (state.paused) drawPause();
    },
  };
}
