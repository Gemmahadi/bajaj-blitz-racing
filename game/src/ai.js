// The rival drivers: each one steers at a point ahead on the centreline, brakes for corners
// it can see coming, and sometimes drifts the hairpin. A light rubber band keeps the field
// close for a whole race (criterion 2), and the same driver steers the player in screenshots.
import { mulberry32 } from './config.js';

/** Per-driver skill: a small top-speed and steering-noise spread so the field separates. */
export function assignSkills(field, seed) {
  const rng = mulberry32(seed);
  field.forEach((v) => {
    if (v.index === 0) {
      v.skill = 1;
      v.lineOffset = -52;
      return;
    }
    v.skill = 0.94 + rng() * 0.09;
    v.rubber = 1;
    // Each rival holds its own line across the road, so faster cars can slip past slower
    // ones instead of queueing bumper-to-bumper behind them.
    v.lineOffset = -52 + v.index * 26 + (rng() - 0.5) * 12;
  });
}

/** Rubber band: a rival far behind the player gains a little top speed, one far ahead loses
 *  a little, so the pack never strings out across the whole lap. */
export function updateRubberBand(field, player) {
  for (const v of field) {
    if (v.index === 0 || v.finished) {
      v.rubber = 1;
      continue;
    }
    const gap = player.prog - v.prog;
    if (gap > 700) v.rubber = 1.07;
    else if (gap > 350) v.rubber = 1.035;
    else if (gap < -700) v.rubber = 0.94;
    else if (gap < -350) v.rubber = 0.97;
    else v.rubber = 1;
  }
}

/** Drive one vehicle: returns {throttle, brake, steer, handbrake} for this step. */
export function driveAI(v, track, time) {
  // Look further ahead the faster we go; aim at a point on our own racing line there.
  const look = 130 + v.speed * 0.42;
  const target = track.ahead(v.sampleIdx, look);
  const off = v.lineOffset || 0;
  const tx = target.x + -Math.sin(target.angle) * off;
  const ty = target.y + Math.cos(target.angle) * off;
  const dx = tx - v.x;
  const dy = ty - v.y;
  const want = Math.atan2(dy, dx);
  let diff = want - v.angle;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;

  // Brake before a sharp corner when we are carrying too much speed for it.
  const curve = track.maxCurveAhead(v.sampleIdx, 320);
  const cornerSpeed = curve > 0.0045 ? 260 : curve > 0.0028 ? 360 : 9999;
  const brake = v.speed > cornerSpeed ? 1 : 0;
  const throttle = brake ? 0 : 1;

  // Steering: proportional to the angle error, with a little per-driver wobble.
  const wobble = Math.sin(time * 1.7 + v.index * 2.4) * 0.05 * v.skill;
  const steer = Math.max(-1, Math.min(1, diff * 2.4 + wobble));

  // The ojek and the blue bajaj drift the hairpin; the rest only when the corner is extreme.
  const driftCorner = curve > 0.0055 && v.speed > 300;
  const handbrake = driftCorner && (v.def.id === 'ojek' || v.def.id === 'biru' || (v.index * 7 + Math.floor(time)) % 5 === 0);

  return { throttle, brake, steer, handbrake };
}

/** The same driver, tuned for the player in staged screenshots: clean, mid-pack pace. */
export function drivePlayerAuto(v, track, time) {
  const input = driveAI(v, track, time);
  // Gentler than the best rivals, so the shot lands in the middle of the pack.
  input.throttle = input.throttle === 1 ? 0.88 : input.throttle;
  return input;
}
