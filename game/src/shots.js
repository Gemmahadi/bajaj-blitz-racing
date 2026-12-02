// Screenshot scenes behind ?shot=race|start|drift|finish. Each one plays the real rules
// forward from a fresh race — the player steered by the same autopilot that drives the AI,
// the countdown and the drift by real inputs — so the frame is what a short game really looks
// like, and the same scene always gives the same frame.
import { STEP } from './config.js';
import { drivePlayerAuto } from './ai.js';

/** Step the countdown away (3 seconds) without driving. */
function skipCountdown(g) {
  for (let i = 0; i < 3.05 / STEP; i += 1) g.stepSim(STEP);
}

/** Step the race with the autopilot steering the player, for `seconds` of race time. */
function autopilotFor(g, seconds) {
  const steps = Math.round(seconds / STEP);
  for (let i = 0; i < steps; i += 1) {
    g.stageInput = drivePlayerAuto(g.player, g.track, g.time);
    g.stepSim(STEP);
  }
  g.stageInput = null;
}

export function runShot(name, g) {
  if (name === 'start') {
    // Countdown frozen on "2": two red lights lit, the grid lined up behind the gantry.
    g.startRace('gp');
    for (let i = 0; i < 1.3 / STEP; i += 1) g.stepSim(STEP);
  } else if (name === 'drift') {
    // Drive the real race to the hairpin entry, then hold the drift: handbrake on, steering
    // into the left-hander, smoke + skids. Rivals are pulled into the frame for the shot.
    g.startRace('gp');
    skipCountdown(g);
    let guard = 0;
    while (g.player.prog < 0.24 * g.track.length && guard < 60 / STEP) {
      g.stageInput = drivePlayerAuto(g.player, g.track, g.time);
      g.stepSim(STEP);
      guard += 1;
    }
    g.stageInput = null;
    const s = g.player.sPrev;
    g.field.forEach((v, i) => {
      if (i > 0) g.placeAt(v, s + (i % 2 ? 120 : -160) - i * 50, i % 2 ? -32 : 32, 400);
    });
    const steps = Math.round(0.9 / STEP);
    for (let i = 0; i < steps; i += 1) {
      g.stageInput = { throttle: 1, brake: 0, steer: -0.6, handbrake: true };
      g.stepSim(STEP);
    }
    g.stageInput = null;
  } else if (name === 'finish') {
    // A whole race, autopilot at the wheel, until the player crosses the line: the results table.
    g.startRace('gp');
    skipCountdown(g);
    let guard = 0;
    while (g.screen !== 'finish' && guard < 240 / STEP) {
      g.stageInput = drivePlayerAuto(g.player, g.track, g.time);
      g.stepSim(STEP);
      guard += 1;
    }
    g.stageInput = null;
  } else {
    // 'race' (and any unknown name): mid-race, lap 2, in the middle of the pack.
    g.startRace('gp');
    skipCountdown(g);
    let guard = 0;
    while (g.player.lap < 2 && guard < 120 / STEP) {
      g.stageInput = drivePlayerAuto(g.player, g.track, g.time);
      g.stepSim(STEP);
      guard += 1;
    }
    autopilotFor(g, 4);
  }

  // Paint twice (the first frame settles fonts and the camera), then signal the shot.
  let painted = 0;
  function paint() {
    g.renderer.draw(g);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}
