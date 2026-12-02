// Arcade top-down physics: one step per vehicle. Forward/lateral velocity split, so a drift
// (Space) keeps the heading turning while the velocity slides sideways, leaving skid marks.
// Off-track (sidewalk/grass) caps speed; boost pads add speed; cones and rivals collide.
import { STEP, TRACK_HALF_WIDTH } from './config.js';
import { MAX_STEP_DELTA } from './track.js';

/** Steering input -1..1, throttle 0..1, brake 0..1, handbrake boolean. */
export function stepVehicle(v, track, input, dt, effects) {
  const d = v.def;
  const fx = Math.cos(v.angle);
  const fy = Math.sin(v.angle);
  // Split velocity into forward and lateral parts.
  let fwd = v.vx * fx + v.vy * fy;
  let lat = -v.vx * fy + v.vy * fx;

  const onRoad = track.onTrack(v.x, v.y, v.sampleIdx);
  v.offTrack = !onRoad;
  const surfaceTop = d.topSpeed * (onRoad ? 1 : 0.55);
  const surfaceAccel = d.accel * (onRoad ? 1 : 0.6);

  // Boost pad: +55% top speed while the timer runs, with a short cooldown per pad.
  if (v.boostTimer > 0) {
    v.boostTimer -= dt;
    v.boosting = Math.max(0, v.boostTimer);
  } else {
    v.boosting = 0;
  }
  const topSpeed = surfaceTop * (v.boostTimer > 0 ? 1.55 : 1) * (v.rubber || 1);

  // Engine / brake.
  if (input.throttle > 0) {
    fwd += surfaceAccel * input.throttle * dt;
    if (fwd > topSpeed) fwd = Math.max(topSpeed, fwd - surfaceAccel * 2.2 * dt);
  } else if (input.brake > 0) {
    if (fwd > 30) fwd -= surfaceAccel * 1.6 * input.brake * dt;
    else fwd = Math.max(-140, fwd - 160 * input.brake * dt); // reverse, capped
  }
  // Drag + rolling resistance; stronger off-road.
  const drag = onRoad ? 0.35 : 1.1;
  fwd -= fwd * drag * dt;
  if (Math.abs(fwd) < 4 && input.throttle === 0) fwd = 0;

  // Steering: less bite at very low speed, sharper while drifting.
  const speedFactor = Math.min(1, Math.abs(fwd) / 220);
  const dir = fwd >= 0 ? 1 : -1;
  const wantDrift = input.handbrake && Math.abs(fwd) > 170;
  v.drifting = wantDrift;
  const steerRate = d.steer * (wantDrift ? 1.65 : 1) * speedFactor;
  const steerAngle = input.steer * steerRate * dt * dir;
  v.angle += steerAngle;
  v.steerVis = input.steer;

  // Lateral grip: high on tarmac, low while drifting or sliding off-road.
  const grip = wantDrift ? d.grip * 0.35 : d.grip * (onRoad ? 1 : 0.55);
  lat -= lat * Math.min(1, grip * dt);
  // Drifting keeps a little sideways slide even with grip.
  if (wantDrift) lat += input.steer * 26 * dt;

  // Recombine.
  const nfx = Math.cos(v.angle);
  const nfy = Math.sin(v.angle);
  v.vx = nfx * fwd + -nfy * lat;
  v.vy = nfy * fwd + nfx * lat;
  v.x += v.vx * dt;
  v.y += v.vy * dt;
  v.speed = Math.hypot(v.vx, v.vy);

  // Skid marks + smoke while drifting hard or sliding off-road at speed.
  if (effects && (wantDrift || (Math.abs(lat) > 90 && v.speed > 240))) {
    effects.addSkid(v.x - nfx * d.length * 0.32, v.y - nfy * d.length * 0.32, v.x, v.y);
    if (wantDrift && Math.random() < 0.6) effects.addSmoke(v.x - nfx * d.length * 0.4, v.y - nfy * d.length * 0.4);
  }

  if (v.flash > 0) v.flash -= dt * 2;
  if (v.boostCooldown > 0) v.boostCooldown -= dt;

  // Boost pads: a pad is a point on the centreline; crossing within 90 px of it fires.
  for (let i = 0; i < track.boostPads.length; i += 1) {
    const pad = track.boostPads[i];
    const dx = v.x - pad.x;
    const dy = v.y - pad.y;
    if (dx * dx + dy * dy < 95 * 95 && v.lastPad !== i && v.boostCooldown <= 0) {
      v.lastPad = i;
      v.boostTimer = 1.15;
      v.boostCooldown = 2.5;
      if (effects) effects.onBoost(v);
    }
  }
  // Cones: knock one and it flies — a small speed tax and a flash.
  for (const cone of track.cones) {
    if (cone.hit) continue;
    const dx = v.x - cone.x;
    const dy = v.y - cone.y;
    const r = v.def.radius + 12;
    if (dx * dx + dy * dy < r * r) {
      cone.hit = true;
      cone.hitT = 0;
      v.speed *= 0.82;
      v.vx *= 0.82;
      v.vy *= 0.82;
      v.flash = 1;
      if (effects) effects.onCone(v);
    }
  }
}

/** Advance every vehicle's lap bookkeeping from its nearest centreline sample. */
export function updateProgress(v, track) {
  const { index, s } = track.distanceToTrack(v.x, v.y, v.sampleIdx);
  v.sampleIdx = index;
  let delta = s - v.sPrev;
  if (delta > track.length / 2) delta -= track.length;
  if (delta < -track.length / 2) delta += track.length;
  // Safety net: one step can never gain more than MAX_STEP_DELTA, whatever the lookup did.
  delta = Math.max(-MAX_STEP_DELTA, Math.min(MAX_STEP_DELTA, delta));
  v.prog += delta;
  v.sPrev = s;
  // Wrong way: moving backwards along the track for a sustained stretch.
  const along = delta / STEP;
  if (along < -60 && v.speed > 60) v.wrongWayT += STEP;
  else v.wrongWayT = Math.max(0, v.wrongWayT - STEP * 2);
  v.wrongWay = v.wrongWayT > 1.2;
}

/** Circle-vs-circle shoves between vehicles, with a speed tax on the hit. */
export function collideVehicles(field, effects) {
  for (let i = 0; i < field.length; i += 1) {
    for (let j = i + 1; j < field.length; j += 1) {
      const a = field[i];
      const b = field[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const r = a.def.radius + b.def.radius - 6;
      const d2 = dx * dx + dy * dy;
      if (d2 >= r * r || d2 === 0) continue;
      const d = Math.sqrt(d2);
      const nx = dx / d;
      const ny = dy / d;
      const overlap = (r - d) / 2;
      a.x -= nx * overlap;
      a.y -= ny * overlap;
      b.x += nx * overlap;
      b.y += ny * overlap;
      // Exchange a little velocity along the normal; both lose a little speed.
      const rvx = b.vx - a.vx;
      const rvy = b.vy - a.vy;
      const vn = rvx * nx + rvy * ny;
      if (vn < 0) {
        const impulse = -vn * 0.45;
        a.vx -= nx * impulse;
        a.vy -= ny * impulse;
        b.vx += nx * impulse;
        b.vy += ny * impulse;
      }
      // A light speed tax on a real hit only: cars in a pack touch for many steps, and a
      // per-step tax would grind a whole group to a halt.
      if (vn < -30) {
        a.vx *= 0.985;
        a.vy *= 0.985;
        b.vx *= 0.985;
        b.vy *= 0.985;
      }
      if (effects) effects.onBump(a, b, vn);
    }
  }
}

/** Keep a vehicle inside the world; the circuit never leaves it, so this is a guard rail. */
export function clampToWorld(v, w, h) {
  const m = 40;
  if (v.x < m) { v.x = m; v.vx = Math.abs(v.vx) * 0.4; }
  if (v.x > w - m) { v.x = w - m; v.vx = -Math.abs(v.vx) * 0.4; }
  if (v.y < m) { v.y = m; v.vy = Math.abs(v.vy) * 0.4; }
  if (v.y > h - m) { v.y = h - m; v.vy = -Math.abs(v.vy) * 0.4; }
}
