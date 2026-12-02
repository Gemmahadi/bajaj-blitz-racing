// The six vehicles: state, reset to the grid, and the top-down silhouette each one is told
// apart by — the three-wheel bajaj, the narrow ojek, the sedan taxi, the long angkot bus and
// the pickup bed. All drawing is code; there are no image assets.
import { VEHICLES } from './config.js';

/** One racer: position, heading, velocity, race progress and lap bookkeeping. */
export function createVehicle(def, index) {
  return {
    def,
    index,
    x: 0, y: 0, angle: 0,
    vx: 0, vy: 0,
    speed: 0,
    steerVis: 0,
    drifting: false,
    boosting: 0,
    offTrack: false,
    // Race progress: continuous metres along the centreline; lap = floor(prog / length) + 1.
    prog: 0, sPrev: 0, sampleIdx: 0,
    lap: 1, finished: false, finishTime: 0,
    lapStart: 0, lastLap: 0, bestLap: 0,
    wrongWay: 0, wrongWayT: 0,
    boostTimer: 0, boostCooldown: 0,
    // Rubber-band and skill jitter, set by ai.js.
    rubber: 1, skill: 1,
    // Cone-hit flash and the last boost pad this vehicle already used.
    flash: 0, lastPad: -1,
  };
}

export function createField() {
  return VEHICLES.map((def, i) => createVehicle(def, i));
}

/** Park the field on the grid behind the finish line, two abreast, player at the back. */
export function placeOnGrid(field, track) {
  const start = track.sampleAt(track.length - 60);
  field.forEach((v, i) => {
    const row = Math.floor(i / 2);
    const side = i % 2 === 0 ? -1 : 1;
    const back = 70 + row * 62;
    const s = track.length - back;
    const p = track.sampleAt(s);
    const nx = -Math.sin(p.angle);
    const ny = Math.cos(p.angle);
    v.x = p.x + nx * side * 42;
    v.y = p.y + ny * side * 42;
    v.angle = p.angle;
    v.vx = 0; v.vy = 0; v.speed = 0;
    v.prog = s - track.length; // just behind the line: lap 1 starts on crossing it
    v.sPrev = s;
    v.sampleIdx = Math.round(s / 6) % track.count;
    v.lap = 1; v.finished = false; v.finishTime = 0;
    v.lapStart = 0; v.lastLap = 0; v.bestLap = 0;
    v.wrongWayT = 0; v.boostTimer = 0; v.boostCooldown = 0; v.flash = 0; v.lastPad = -1;
  });
  return start;
}

/** Draw one vehicle at its position, rotated to its heading. Forward is +x of the shape. */
export function drawVehicle(ctx, v, time) {
  const d = v.def;
  const L = d.length;
  const W = d.width;
  ctx.save();
  ctx.translate(v.x, v.y);
  ctx.rotate(v.angle);
  // Soft shadow under the body.
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath();
  ctx.ellipse(2, 4, L * 0.55, W * 0.55, 0, 0, Math.PI * 2);
  ctx.fill();
  // Headlight glow when it is dark out (always) — two small cones ahead.
  ctx.fillStyle = 'rgba(255, 240, 180, 0.10)';
  ctx.beginPath();
  ctx.moveTo(L * 0.4, -W * 0.3);
  ctx.lineTo(L * 1.5, -W * 0.75);
  ctx.lineTo(L * 1.5, W * 0.75);
  ctx.lineTo(L * 0.4, W * 0.3);
  ctx.closePath();
  ctx.fill();

  if (d.kind === 'bajaj') drawBajaj(ctx, d, L, W);
  else if (d.kind === 'motor') drawMotor(ctx, d, L, W);
  else if (d.kind === 'sedan') drawSedan(ctx, d, L, W);
  else if (d.kind === 'bus') drawBus(ctx, d, L, W);
  else drawPickup(ctx, d, L, W);

  // Boost flame behind the tail.
  if (v.boosting > 0) {
    const flick = 14 + Math.sin(time * 40) * 6;
    ctx.fillStyle = 'rgba(57, 211, 83, 0.85)';
    ctx.beginPath();
    ctx.moveTo(-L * 0.5, -7);
    ctx.lineTo(-L * 0.5 - flick, 0);
    ctx.lineTo(-L * 0.5, 7);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(220, 255, 220, 0.9)';
    ctx.beginPath();
    ctx.moveTo(-L * 0.5, -3.5);
    ctx.lineTo(-L * 0.5 - flick * 0.55, 0);
    ctx.lineTo(-L * 0.5, 3.5);
    ctx.closePath();
    ctx.fill();
  }
  // Cone-hit flash.
  if (v.flash > 0) {
    ctx.fillStyle = `rgba(255, 255, 255, ${Math.min(0.5, v.flash)})`;
    ctx.beginPath();
    ctx.ellipse(0, 0, L * 0.55, W * 0.55, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/** The bajaj: round three-wheeler — wide cabin at the back, narrow nose, one front wheel. */
function drawBajaj(ctx, d, L, W) {
  // Rear wheels.
  ctx.fillStyle = '#14161a';
  ctx.fillRect(-L * 0.42, -W * 0.52, 10, 7);
  ctx.fillRect(-L * 0.42, W * 0.52 - 7, 10, 7);
  // Cabin body: rounded back, tapering nose.
  ctx.fillStyle = d.body;
  ctx.beginPath();
  ctx.moveTo(-L * 0.5, -W * 0.42);
  ctx.quadraticCurveTo(-L * 0.55, 0, -L * 0.5, W * 0.42);
  ctx.lineTo(L * 0.18, W * 0.5);
  ctx.quadraticCurveTo(L * 0.42, W * 0.28, L * 0.5, 0);
  ctx.quadraticCurveTo(L * 0.42, -W * 0.28, L * 0.18, -W * 0.5);
  ctx.closePath();
  ctx.fill();
  // Roof canopy over the cabin.
  ctx.fillStyle = d.trim;
  ctx.beginPath();
  ctx.moveTo(-L * 0.44, -W * 0.36);
  ctx.lineTo(-L * 0.05, -W * 0.36);
  ctx.lineTo(-L * 0.05, W * 0.36);
  ctx.lineTo(-L * 0.44, W * 0.36);
  ctx.closePath();
  ctx.fill();
  // Windshield.
  ctx.fillStyle = '#bfe6f5';
  ctx.beginPath();
  ctx.moveTo(L * 0.02, -W * 0.3);
  ctx.lineTo(L * 0.26, -W * 0.22);
  ctx.lineTo(L * 0.26, W * 0.22);
  ctx.lineTo(L * 0.02, W * 0.3);
  ctx.closePath();
  ctx.fill();
  // Single front wheel + headlight.
  ctx.fillStyle = '#14161a';
  ctx.beginPath();
  ctx.arc(L * 0.52, 0, 4.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fff6c9';
  ctx.beginPath();
  ctx.arc(L * 0.46, 0, 2.5, 0, Math.PI * 2);
  ctx.fill();
}

/** The ojek: a narrow motorbike with a rider leaning forward. */
function drawMotor(ctx, d, L, W) {
  ctx.fillStyle = '#14161a';
  ctx.beginPath();
  ctx.arc(-L * 0.32, 0, 6, 0, Math.PI * 2);
  ctx.arc(L * 0.38, 0, 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = d.body;
  ctx.lineWidth = 7;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-L * 0.32, 0);
  ctx.lineTo(L * 0.38, 0);
  ctx.stroke();
  // Rider: helmet dot + body.
  ctx.fillStyle = d.trim;
  ctx.beginPath();
  ctx.arc(-L * 0.05, 0, 7.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#222';
  ctx.beginPath();
  ctx.arc(L * 0.08, 0, 5, 0, Math.PI * 2);
  ctx.fill();
  // Front fairing.
  ctx.fillStyle = d.body;
  ctx.beginPath();
  ctx.moveTo(L * 0.3, -6);
  ctx.lineTo(L * 0.5, 0);
  ctx.lineTo(L * 0.3, 6);
  ctx.closePath();
  ctx.fill();
}

/** The taxi: a sedan with a roof sign and a checker stripe. */
function drawSedan(ctx, d, L, W) {
  ctx.fillStyle = '#14161a';
  ctx.fillRect(-L * 0.38, -W * 0.55, 9, 7);
  ctx.fillRect(-L * 0.38, W * 0.55 - 7, 9, 7);
  ctx.fillRect(L * 0.32, -W * 0.55, 9, 7);
  ctx.fillRect(L * 0.32, W * 0.55 - 7, 9, 7);
  ctx.fillStyle = d.body;
  roundRect(ctx, -L * 0.5, -W * 0.5, L, W, 9);
  ctx.fill();
  // Checker stripe down the middle.
  ctx.fillStyle = '#111';
  for (let i = 0; i < 6; i += 1) {
    ctx.fillRect(-L * 0.5 + i * (L / 6), -4, L / 12, 8);
  }
  // Cabin + windshield.
  ctx.fillStyle = '#bfe6f5';
  roundRect(ctx, -L * 0.12, -W * 0.38, L * 0.34, W * 0.76, 5);
  ctx.fill();
  // Roof sign.
  ctx.fillStyle = '#fff';
  roundRect(ctx, -L * 0.1, -W * 0.22, L * 0.2, W * 0.44, 3);
  ctx.fill();
  ctx.fillStyle = '#111';
  ctx.font = `bold ${Math.round(W * 0.32)}px ${'Arial'}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('TAXI', 0, 0);
}

/** The angkot: a long minibus with windows and a roof rack. */
function drawBus(ctx, d, L, W) {
  ctx.fillStyle = '#14161a';
  ctx.fillRect(-L * 0.36, -W * 0.55, 10, 7);
  ctx.fillRect(-L * 0.36, W * 0.55 - 7, 10, 7);
  ctx.fillRect(L * 0.3, -W * 0.55, 10, 7);
  ctx.fillRect(L * 0.3, W * 0.55 - 7, 10, 7);
  ctx.fillStyle = d.body;
  roundRect(ctx, -L * 0.5, -W * 0.5, L, W, 7);
  ctx.fill();
  // Window band.
  ctx.fillStyle = '#bfe6f5';
  roundRect(ctx, -L * 0.38, -W * 0.4, L * 0.62, W * 0.8, 4);
  ctx.fill();
  ctx.strokeStyle = d.body;
  ctx.lineWidth = 2;
  for (let i = 0; i < 3; i += 1) {
    const x = -L * 0.22 + i * L * 0.16;
    ctx.beginPath();
    ctx.moveTo(x, -W * 0.4);
    ctx.lineTo(x, W * 0.4);
    ctx.stroke();
  }
  // Roof rack + destination board.
  ctx.fillStyle = d.trim;
  ctx.fillRect(-L * 0.44, -W * 0.2, L * 0.12, W * 0.4);
  ctx.fillStyle = '#fff';
  ctx.fillRect(L * 0.4, -W * 0.3, L * 0.08, W * 0.6);
}

/** The pickup: cab up front, open bed at the back with cargo. */
function drawPickup(ctx, d, L, W) {
  ctx.fillStyle = '#14161a';
  ctx.fillRect(-L * 0.38, -W * 0.55, 9, 7);
  ctx.fillRect(-L * 0.38, W * 0.55 - 7, 9, 7);
  ctx.fillRect(L * 0.32, -W * 0.55, 9, 7);
  ctx.fillRect(L * 0.32, W * 0.55 - 7, 9, 7);
  ctx.fillStyle = d.body;
  roundRect(ctx, -L * 0.5, -W * 0.5, L, W, 6);
  ctx.fill();
  // Open bed.
  ctx.fillStyle = '#1c1f26';
  roundRect(ctx, -L * 0.46, -W * 0.38, L * 0.42, W * 0.76, 3);
  ctx.fill();
  // Cargo crates in the bed.
  ctx.fillStyle = d.trim;
  ctx.fillRect(-L * 0.4, -W * 0.28, L * 0.14, W * 0.56);
  ctx.fillRect(-L * 0.22, -W * 0.28, L * 0.14, W * 0.56);
  // Cab + windshield.
  ctx.fillStyle = '#bfe6f5';
  roundRect(ctx, L * 0.02, -W * 0.38, L * 0.3, W * 0.76, 4);
  ctx.fill();
  ctx.fillStyle = d.body;
  ctx.fillRect(L * 0.3, -W * 0.38, L * 0.06, W * 0.76);
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
