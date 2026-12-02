// Ember Ridge GP — keyboard and mouse input, with edge-triggered presses
// (Enter to start, R to restart, P to pause, M to mute).
export function createInput(canvas) {
  const keys = new Set();
  const pressed = new Set();
  let click = null;

  const down = (e) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
      e.preventDefault();
    }
    if (!e.repeat) pressed.add(e.code);
    keys.add(e.code);
  };
  const up = (e) => keys.delete(e.code);
  window.addEventListener('keydown', down);
  window.addEventListener('keyup', up);
  canvas.addEventListener('mousedown', (e) => {
    const rect = canvas.getBoundingClientRect();
    click = {
      x: ((e.clientX - rect.left) / rect.width) * 1280,
      y: ((e.clientY - rect.top) / rect.height) * 720,
    };
  });

  return {
    held(code) {
      return keys.has(code);
    },
    // True once per physical press; consumed when read.
    wasPressed(code) {
      if (pressed.has(code)) {
        pressed.delete(code);
        return true;
      }
      return false;
    },
    takeClick() {
      const c = click;
      click = null;
      return c;
    },
    // Driving input for the player car: arrows or WASD, Space to drift.
    drive() {
      const left = keys.has('ArrowLeft') || keys.has('KeyA');
      const right = keys.has('ArrowRight') || keys.has('KeyD');
      const upKey = keys.has('ArrowUp') || keys.has('KeyW');
      const downKey = keys.has('ArrowDown') || keys.has('KeyS');
      return {
        throttle: upKey ? 1 : 0,
        brake: downKey ? 1 : 0,
        steer: (left ? -1 : 0) + (right ? 1 : 0),
        drift: keys.has('Space'),
      };
    },
    endFrame() {
      pressed.clear();
    },
  };
}
