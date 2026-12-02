// Keyboard + mouse input. Arrows/WASD drive, Space drifts, P/Esc pauses, M mutes, Enter
// confirms. The canvas also reports clicks in logical 1280x720 coordinates for menu buttons.
export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_MUTE = 4;

export function createInput(canvas) {
  const keys = new Set();
  let actions = 0;
  let click = null;

  const down = (e) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    if (e.repeat) return;
    keys.add(e.code);
    if (e.code === 'Enter' || e.code === 'Space') actions |= ACTION_CONFIRM;
    if (e.code === 'KeyP' || e.code === 'Escape') actions |= ACTION_PAUSE;
    if (e.code === 'KeyM') actions |= ACTION_MUTE;
  };
  const up = (e) => keys.delete(e.code);
  const onClick = (e) => {
    const rect = canvas.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * 1280;
    const y = ((e.clientY - rect.top) / rect.height) * 720;
    click = { x, y };
    actions |= ACTION_CONFIRM;
  };
  window.addEventListener('keydown', down);
  window.addEventListener('keyup', up);
  canvas.addEventListener('click', onClick);

  const held = (code) => keys.has(code);

  return {
    /** Driving input for this frame: steer -1..1, throttle 0..1, brake 0..1, handbrake. */
    driving() {
      const steer = (held('ArrowLeft') || held('KeyA') ? -1 : 0) + (held('ArrowRight') || held('KeyD') ? 1 : 0);
      const throttle = held('ArrowUp') || held('KeyW') ? 1 : 0;
      const brake = held('ArrowDown') || held('KeyS') ? 1 : 0;
      return { steer, throttle, brake, handbrake: held('Space') };
    },
    /** One-shot actions since the last call (confirm / pause / mute). */
    takeActions() {
      const a = actions;
      actions = 0;
      return a;
    },
    /** The last click in logical coordinates, or null; consumed on read. */
    takeClick() {
      const c = click;
      click = null;
      return c;
    },
    /** True while any driving key is held (used to skip the menu hint). */
    anyDriveKey() {
      return held('ArrowUp') || held('KeyW') || held('ArrowDown') || held('KeyS') || held('Space');
    },
  };
}
