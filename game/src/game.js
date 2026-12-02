// Bajaj Blitz — the loop and the race. Screens: menu → countdown → race → finish, with a
// pause overlay. Laps come from continuous centreline progress, positions from progress (or
// finish time once a vehicle is done), and the camera chases the player with a lookahead.
import { STEP, LAPS, WORLD, VIEW, PLAZA, BEST_LAP_KEY, BEST_RACE_KEY } from './config.js';
import { Track } from './track.js';
import { createField, placeOnGrid } from './vehicles.js';
import { stepVehicle, updateProgress, collideVehicles, clampToWorld } from './physics.js';
import { assignSkills, updateRubberBand, driveAI, drivePlayerAuto } from './ai.js';
import { createAudio } from './audio.js';
import { createInput, ACTION_CONFIRM, ACTION_PAUSE, ACTION_MUTE } from './input.js';
import { createRenderer, SCREEN_MENU, SCREEN_COUNTDOWN, SCREEN_RACE, SCREEN_PAUSED, SCREEN_FINISH, MENU_BUTTONS, FINISH_BUTTONS } from './render.js';

const MAX_FRAME = 0.25;
const COUNTDOWN_SECONDS = 3;

export function createGame(canvas, statusEl, opts = {}) {
  const track = new Track();
  const renderer = createRenderer(canvas, track);
  const audio = createAudio();
  const input = createInput(canvas);

  const params = new URLSearchParams(window.location.search);
  const autoDrive = params.get('auto') === '1';

  const g = {
    screen: SCREEN_MENU,
    mode: 'gp',
    field: [],
    player: null,
    time: 0,
    raceTimeMs: 0,
    lapStartMs: 0,
    bestLapMs: readBest(BEST_LAP_KEY),
    bestRaceMs: readBest(BEST_RACE_KEY),
    countdownElapsed: 0,
    countdownNum: 3,
    goFlash: 0,
    position: 1,
    results: [],
    hoverButton: null,
    camera: { x: WORLD.width / 2, y: WORLD.height / 2, shakeX: 0, shakeY: 0 },
    shake: 0,
    skids: [],
    smoke: [],
    muted: false,
    pausedFrom: null,
  };

  const effects = {
    addSkid(x1, y1, x2, y2) {
      g.skids.push({ x1, y1, x2, y2, life: 1 });
      if (g.skids.length > 500) g.skids.shift();
    },
    addSmoke(x, y) {
      g.smoke.push({ x, y, r: 6 + Math.random() * 6, life: 1, vx: (Math.random() - 0.5) * 30, vy: (Math.random() - 0.5) * 30 });
      if (g.smoke.length > 140) g.smoke.shift();
    },
    onBoost(v) {
      if (v.index === 0) {
        audio.boost();
        g.shake = Math.max(g.shake, 5);
      }
    },
    onCone(v) {
      if (v.index === 0) {
        audio.thud();
        g.shake = Math.max(g.shake, 7);
      }
    },
    onBump(a, b) {
      if (a.index === 0 || b.index === 0) {
        audio.thud();
        g.shake = Math.max(g.shake, 6);
      }
    },
  };

  function readBest(key) {
    try {
      return Number.parseInt(window.localStorage.getItem(key) ?? '0', 10) || 0;
    } catch {
      return 0;
    }
  }

  function saveBest(key, ms) {
    try {
      window.localStorage.setItem(key, String(ms));
    } catch {
      // Storage can be off: the best then lasts this visit only.
    }
  }

  function announce(message) {
    if (statusEl) statusEl.textContent = message;
  }

  /** Set up a fresh race: grid, timers, cones and skid marks cleared. */
  function startRace(mode) {
    g.mode = mode;
    g.field = mode === 'tt' ? createField().slice(0, 1) : createField();
    g.player = g.field[0];
    assignSkills(g.field, 20261202);
    placeOnGrid(g.field, track);
    for (const cone of track.cones) {
      cone.hit = false;
      cone.hitT = 0;
    }
    g.skids.length = 0;
    g.smoke.length = 0;
    g.raceTimeMs = 0;
    g.lapStartMs = 0;
    g.position = mode === 'tt' ? 1 : g.field.length;
    g.results = [];
    g.countdownElapsed = 0;
    g.countdownNum = 3;
    g.goFlash = 0;
    g.screen = SCREEN_COUNTDOWN;
    audio.countdown(false);
    announce(mode === 'tt' ? 'Time Trial. 3 lap solo.' : 'Grand Prix. 3 lap, 5 rival.');
  }

  function toMenu() {
    g.screen = SCREEN_MENU;
    g.field = createField();
    g.player = g.field[0];
    placeOnGrid(g.field, track);
    announce('Bajaj Blitz. Pilih mode balapan.');
  }

  /** Lap bookkeeping for one vehicle; returns true when it just crossed the finish line. */
  function checkLap(v) {
    // prog starts slightly negative (the grid sits behind the line), so the lap never
    // drops below 1 and the first crossing is not mistaken for a completed lap.
    const lap = Math.max(1, Math.floor(v.prog / track.length) + 1);
    if (lap === v.lap) return false;
    const prevLap = v.lap;
    v.lap = lap;
    if (v.index === 0 && lap > prevLap && lap >= 2 && lap <= LAPS) {
      const lapMs = g.raceTimeMs - g.lapStartMs;
      v.lastLap = lapMs;
      if (!v.bestLap || lapMs < v.bestLap) v.bestLap = lapMs;
      if (!g.bestLapMs || lapMs < g.bestLapMs) {
        g.bestLapMs = lapMs;
        saveBest(BEST_LAP_KEY, lapMs);
      }
      g.lapStartMs = g.raceTimeMs;
      audio.chime();
      announce(`Lap ${lap} dari ${LAPS}. Waktu lap ${renderer.fmtTime(lapMs)}.`);
    }
    return true;
  }

  function rankField() {
    return [...g.field].sort((a, b) => {
      if (a.finished && b.finished) return a.finishTime - b.finishTime;
      if (a.finished) return -1;
      if (b.finished) return 1;
      return b.prog - a.prog;
    });
  }

  function updatePosition() {
    if (g.mode === 'tt') {
      g.position = 1;
      return;
    }
    g.position = rankField().findIndex((v) => v.index === 0) + 1;
  }

  function finishRace() {
    const p = g.player;
    const total = g.raceTimeMs;
    const finalLap = total - g.lapStartMs;
    if (!p.bestLap || finalLap < p.bestLap) p.bestLap = finalLap;
    if (!g.bestLapMs || finalLap < g.bestLapMs) {
      g.bestLapMs = finalLap;
      saveBest(BEST_LAP_KEY, finalLap);
    }
    if (g.mode === 'tt' && (!g.bestRaceMs || total < g.bestRaceMs)) {
      g.bestRaceMs = total;
      saveBest(BEST_RACE_KEY, total);
    }
    // Results: finished vehicles by time, the rest by an estimated finish from their pace.
    const rows = g.field.map((v) => {
      const est = v.finished ? v.finishTime : total + ((LAPS * track.length - v.prog) / 380) * 1000;
      return { index: v.index, name: v.def.name, title: v.def.title, time: est, timeText: renderer.fmtTime(Math.round(est)) };
    });
    rows.sort((a, b) => a.time - b.time);
    rows.forEach((r, i) => { r.pos = i + 1; });
    g.results = rows;
    g.position = rows.find((r) => r.index === 0).pos;
    g.screen = SCREEN_FINISH;
    audio.fanfare();
    announce(`Finish! Posisi ${g.position} dari ${g.field.length}. Total ${renderer.fmtTime(total)}.`);
  }

  function stepRace(dt) {
    g.raceTimeMs += dt * 1000;
    if (g.goFlash > 0) g.goFlash -= dt;
    // AI rivals + the player (human keys, or the autopilot in ?auto=1 test runs,
    // or an injected stage input while a screenshot scene is being staged).
    for (const v of g.field) {
      const inputState = v.index === 0
        ? (g.stageInput || (autoDrive ? drivePlayerAuto(v, track, g.time) : input.driving()))
        : driveAI(v, track, g.time);
      stepVehicle(v, track, inputState, dt, effects);
    }
    collideVehicles(g.field, effects);
    for (const v of g.field) {
      clampToWorld(v, WORLD.width, WORLD.height);
      updateProgress(v, track);
      checkLap(v);
      if (!v.finished && v.prog >= LAPS * track.length) {
        v.finished = true;
        v.finishTime = g.raceTimeMs;
      }
    }
    updateRubberBand(g.field, g.player);
    updatePosition();
    if (g.player.prog >= LAPS * track.length) finishRace();
    // Skid + smoke decay.
    for (const s of g.skids) s.life -= dt * 0.22;
    g.skids = g.skids.filter((s) => s.life > 0);
    for (const p of g.smoke) {
      p.life -= dt * 1.5;
      p.r += 26 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
    g.smoke = g.smoke.filter((p) => p.life > 0);
  }

  function updateCamera(dt) {
    const p = g.player;
    let tx;
    let ty;
    if (g.screen === SCREEN_MENU) {
      // Slow orbit around the roundabout while the menu is up.
      const a = g.time * 0.06;
      tx = PLAZA.x + Math.cos(a) * 620;
      ty = PLAZA.y + Math.sin(a) * 620;
    } else if (p) {
      tx = p.x + p.vx * 0.32;
      ty = p.y + p.vy * 0.32;
    } else {
      tx = WORLD.width / 2;
      ty = WORLD.height / 2;
    }
    const k = 1 - Math.pow(0.001, dt);
    g.camera.x += (tx - g.camera.x) * k;
    g.camera.y += (ty - g.camera.y) * k;
    // Keep the view inside the world.
    g.camera.x = Math.max(VIEW.width / 2 - 80, Math.min(WORLD.width - VIEW.width / 2 + 80, g.camera.x));
    g.camera.y = Math.max(VIEW.height / 2 - 80, Math.min(WORLD.height - VIEW.height / 2 + 80, g.camera.y));
    g.shake = Math.max(0, g.shake - dt * 22);
    g.camera.shakeX = (Math.random() - 0.5) * g.shake;
    g.camera.shakeY = (Math.random() - 0.5) * g.shake;
  }

  function inRect(click, b) {
    return click && click.x >= b.x && click.x <= b.x + b.w && click.y >= b.y && click.y <= b.y + b.h;
  }

  function handleActions() {
    const actions = input.takeActions();
    const click = input.takeClick();
    if (actions & ACTION_MUTE) {
      g.muted = !g.muted;
      audio.setMuted(g.muted);
      announce(g.muted ? 'Suara mati.' : 'Suara hidup.');
    }
    if (g.screen === SCREEN_MENU) {
      if (click) {
        for (const b of MENU_BUTTONS) {
          if (inRect(click, b)) {
            audio.unlock();
            startRace(b.id);
            return;
          }
        }
      }
      if (actions & ACTION_CONFIRM) {
        audio.unlock();
        startRace('gp');
      }
      return;
    }
    if (g.screen === SCREEN_FINISH) {
      if (click) {
        for (const b of FINISH_BUTTONS) {
          if (inRect(click, b)) {
            audio.unlock();
            if (b.id === 'again') startRace(g.mode);
            else toMenu();
            return;
          }
        }
      }
      if (actions & ACTION_CONFIRM) {
        audio.unlock();
        startRace(g.mode);
      }
      return;
    }
    if (actions & ACTION_PAUSE) {
      if (g.screen === SCREEN_RACE || g.screen === SCREEN_COUNTDOWN) {
        g.pausedFrom = g.screen;
        g.screen = SCREEN_PAUSED;
        announce('Jeda.');
      } else if (g.screen === SCREEN_PAUSED) {
        g.screen = g.pausedFrom || SCREEN_RACE;
        announce('Lanjut balapan.');
      }
    }
  }

  function step(dt) {
    g.time += dt;
    if (g.screen === SCREEN_COUNTDOWN) {
      const prevNum = g.countdownNum;
      g.countdownElapsed += dt;
      g.countdownNum = g.countdownElapsed < COUNTDOWN_SECONDS
        ? COUNTDOWN_SECONDS - Math.floor(g.countdownElapsed)
        : 0;
      if (g.countdownNum !== prevNum && g.countdownNum > 0) audio.countdown(false);
      if (g.countdownElapsed >= COUNTDOWN_SECONDS) {
        g.screen = SCREEN_RACE;
        g.goFlash = 0.8;
        audio.countdown(true);
        announce('GO!');
      }
    } else if (g.screen === SCREEN_RACE) {
      stepRace(dt);
    }
    updateCamera(dt);
    audio.update(g.player ? g.player.speed : 0, g.player ? g.player.def.topSpeed : 1, g.player ? g.player.drifting : false, g.screen === SCREEN_RACE);
  }

  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    let acc = dt;
    if (g.screen === SCREEN_COUNTDOWN || g.screen === SCREEN_RACE) {
      while (acc >= STEP) {
        step(STEP);
        acc -= STEP;
      }
    } else {
      // Menu + pause + finish still animate the camera and the lampions.
      g.time += dt;
      updateCamera(dt);
    }
    renderer.draw(g);
  }

  // Leaving the tab pauses a running race rather than letting rivals drive off unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && (g.screen === SCREEN_RACE || g.screen === SCREEN_COUNTDOWN)) {
      g.pausedFrom = g.screen;
      g.screen = SCREEN_PAUSED;
      announce('Jeda.');
    }
  });

  let last = performance.now();
  toMenu();
  announce('Bajaj Blitz. Pilih mode balapan.');
  if (!opts.shot) requestAnimationFrame(frame);

  // Staging hooks for ?shot= scenes (shots.js): drive the real rules forward from a fresh
  // race and paint the frame, instead of running the live loop.
  g.track = track;
  g.renderer = renderer;
  g.startRace = startRace;
  g.stepSim = step;
  g.stageInput = null;
  /** Park vehicle `v` on the centreline at arc position `s`, at speed `speed` along the road. */
  g.placeAt = (v, s, lateral, speed) => {
    const p = track.sampleAt(s);
    const nx = -Math.sin(p.angle);
    const ny = Math.cos(p.angle);
    v.x = p.x + nx * lateral;
    v.y = p.y + ny * lateral;
    v.angle = p.angle;
    v.vx = Math.cos(p.angle) * speed;
    v.vy = Math.sin(p.angle) * speed;
    v.speed = speed;
    v.sPrev = p.s;
    v.sampleIdx = Math.round(p.s / 6) % track.count;
    v.prog = p.s;
    v.lap = 1;
  };

  // Live probe for playtests: lap, position, speed and the whole field's progress.
  window.__bb = {
    get screen() { return g.screen; },
    get mode() { return g.mode; },
    get lap() { return g.player ? g.player.lap : 0; },
    get position() { return g.position; },
    get speedKmh() { return g.player ? Math.round(g.player.speed * 0.32) : 0; },
    get raceTimeMs() { return g.raceTimeMs; },
    get bestLapMs() { return g.bestLapMs; },
    get laps() { return g.field.map((v) => v.lap); },
    get progs() { return g.field.map((v) => Math.round(v.prog)); },
    get finished() { return g.field.map((v) => v.finished); },
    get results() { return g.results; },
    get playerX() { return g.player ? Math.round(g.player.x) : 0; },
    get playerY() { return g.player ? Math.round(g.player.y) : 0; },
  };
  return g;
}

// ---- boot ----
// ?shot=race|start|drift|finish stages a real race forward and paints one frozen frame for a
// screenshot (window.__shotReady signals the shot); anything else runs the live game.
const canvas = document.getElementById('game');
const statusEl = document.getElementById('status');
const bootParams = new URLSearchParams(window.location.search);
const bootShot = bootParams.get('shot');
const game = createGame(canvas, statusEl, { shot: Boolean(bootShot) });
if (bootShot) {
  import('./shots.js').then((m) => m.runShot(bootShot, game)).catch((err) => {
    console.error('shot staging failed', err);
    window.__shotReady = true;
  });
}
