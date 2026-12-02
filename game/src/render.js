// Everything the eye sees: a pre-rendered night-city layer (buildings, road, plaza, stalls),
// then the live layer (boost pads, cones, skids, smoke, vehicles, gantry), then the HUD,
// minimap and screens. The camera follows the player with a velocity lookahead.
import { VIEW, WORLD, PALETTE, FONT, FONT_DISPLAY, TRACK_HALF_WIDTH, SIDEWALK_HALF_WIDTH, PLAZA, FINISH_X, GANTRY_TEXT, KMH_PER_PX, mulberry32 } from './config.js';
import { drawVehicle } from './vehicles.js';

export const SCREEN_MENU = 'menu';
export const SCREEN_COUNTDOWN = 'countdown';
export const SCREEN_RACE = 'race';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_FINISH = 'finish';

export const MENU_BUTTONS = [
  { id: 'gp', label: 'GRAND PRIX', sub: '3 lap · 5 rival · Pasar Malam', x: 340, y: 400, w: 600, h: 64 },
  { id: 'tt', label: 'TIME TRIAL', sub: '3 lap solo · kejar best lap', x: 340, y: 480, w: 600, h: 64 },
];
export const FINISH_BUTTONS = [
  { id: 'again', label: 'BALAPAN LAGI', x: 390, y: 596, w: 220, h: 56 },
  { id: 'menu', label: 'MENU', x: 670, y: 596, w: 220, h: 56 },
];

const MINIMAP = { x: 1030, y: 16, w: 234, h: 156 };

export function createRenderer(canvas, track) {
  const ctx = canvas.getContext('2d');
  canvas.width = VIEW.width;
  canvas.height = VIEW.height;
  const staticLayer = buildStaticLayer(track);
  const minimapPts = track.samples.filter((_, i) => i % 4 === 0);

  // ---- static night city, painted once into a world-sized offscreen canvas ----
  function buildStaticLayer(tr) {
    const layer = document.createElement('canvas');
    layer.width = WORLD.width;
    layer.height = WORLD.height;
    const c = layer.getContext('2d');
    const rng = mulberry32(99);
    // Night ground.
    c.fillStyle = PALETTE.ground;
    c.fillRect(0, 0, WORLD.width, WORLD.height);
    // Faint city-block grid.
    c.strokeStyle = 'rgba(255,255,255,0.03)';
    c.lineWidth = 2;
    for (let x = 0; x <= WORLD.width; x += 180) {
      c.beginPath(); c.moveTo(x, 0); c.lineTo(x, WORLD.height); c.stroke();
    }
    for (let y = 0; y <= WORLD.height; y += 180) {
      c.beginPath(); c.moveTo(0, y); c.lineTo(WORLD.width, y); c.stroke();
    }
    // Buildings: a coarse grid, kept clear of the road and the plaza.
    for (let gx = 90; gx < WORLD.width; gx += 260) {
      for (let gy = 90; gy < WORLD.height; gy += 260) {
        const bx = gx + rng() * 90;
        const by = gy + rng() * 90;
        const bw = 90 + rng() * 90;
        const bh = 70 + rng() * 80;
        const { dist } = tr.distanceToTrackGlobal(bx + bw / 2, by + bh / 2);
        if (dist < TRACK_HALF_WIDTH + 210) continue;
        if (Math.hypot(bx + bw / 2 - PLAZA.x, by + bh / 2 - PLAZA.y) < PLAZA.radius + 130) continue;
        c.fillStyle = rng() < 0.5 ? '#1d2637' : '#232c40';
        c.fillRect(bx, by, bw, bh);
        c.strokeStyle = 'rgba(255,255,255,0.05)';
        c.strokeRect(bx, by, bw, bh);
        // Lit windows.
        for (let wx = bx + 10; wx < bx + bw - 12; wx += 22) {
          for (let wy = by + 10; wy < by + bh - 12; wy += 24) {
            if (rng() < 0.42) {
              c.fillStyle = rng() < 0.8 ? 'rgba(255, 209, 102, 0.75)' : 'rgba(120, 200, 255, 0.7)';
              c.fillRect(wx, wy, 10, 12);
            }
          }
        }
        // A neon sign on some roofs.
        if (rng() < 0.3) {
          c.fillStyle = ['#ff5d8f', '#3fc1e8', '#ffb020'][Math.floor(rng() * 3)];
          c.fillRect(bx + 8, by - 6, bw - 16, 5);
        }
      }
    }
    // Trees.
    for (const t of tr.trees) {
      c.fillStyle = 'rgba(0,0,0,0.3)';
      c.beginPath(); c.arc(t.x + 3, t.y + 4, t.r, 0, Math.PI * 2); c.fill();
      c.fillStyle = t.shade < 0.5 ? '#1d4a2a' : '#276035';
      c.beginPath(); c.arc(t.x, t.y, t.r, 0, Math.PI * 2); c.fill();
      c.fillStyle = 'rgba(255,255,255,0.06)';
      c.beginPath(); c.arc(t.x - t.r * 0.3, t.y - t.r * 0.3, t.r * 0.5, 0, Math.PI * 2); c.fill();
    }
    paintRoad(c, tr);
    paintPlaza(c);
    paintKiosks(c, tr);
    paintFinishLine(c, tr);
    return layer;
  }

  function traceCentre(c, tr, width) {
    c.beginPath();
    c.moveTo(tr.samples[0].x, tr.samples[0].y);
    for (let i = 1; i < tr.samples.length; i += 1) c.lineTo(tr.samples[i].x, tr.samples[i].y);
    c.closePath();
    c.lineWidth = width;
    c.lineJoin = 'round';
    c.lineCap = 'round';
  }

  function paintRoad(c, tr) {
    // Sidewalk band.
    traceCentre(c, tr, SIDEWALK_HALF_WIDTH * 2);
    c.strokeStyle = PALETTE.sidewalk;
    c.stroke();
    // Red-white curb: short dashes alternating along both edges.
    for (let i = 0; i < tr.samples.length; i += 1) {
      const p = tr.samples[i];
      if (i % 24 >= 12) continue;
      const nx = -Math.sin(p.angle);
      const ny = Math.cos(p.angle);
      c.fillStyle = (Math.floor(i / 24) % 2 === 0) ? PALETTE.curbRed : PALETTE.curbWhite;
      c.beginPath();
      c.arc(p.x + nx * (TRACK_HALF_WIDTH + 8), p.y + ny * (TRACK_HALF_WIDTH + 8), 7, 0, Math.PI * 2);
      c.arc(p.x - nx * (TRACK_HALF_WIDTH + 8), p.y - ny * (TRACK_HALF_WIDTH + 8), 7, 0, Math.PI * 2);
      c.fill();
    }
    // Asphalt.
    traceCentre(c, tr, TRACK_HALF_WIDTH * 2);
    c.strokeStyle = PALETTE.asphalt;
    c.stroke();
    // Edge lines.
    traceCentre(c, tr, TRACK_HALF_WIDTH * 2 - 6);
    c.strokeStyle = PALETTE.lineWhite;
    c.lineWidth = 2;
    c.setLineDash([]);
    c.stroke();
    // Centre dashes.
    c.setLineDash([26, 30]);
    c.lineWidth = 4;
    c.strokeStyle = PALETTE.lineYellow;
    traceCentre(c, tr, 0);
    c.stroke();
    c.setLineDash([]);
  }

  function paintPlaza(c) {
    // The roundabout island: paved circle, fountain rings, golden statue.
    c.fillStyle = PALETTE.plaza;
    c.beginPath(); c.arc(PLAZA.x, PLAZA.y, PLAZA.radius, 0, Math.PI * 2); c.fill();
    c.strokeStyle = 'rgba(255,255,255,0.14)';
    c.lineWidth = 3;
    c.beginPath(); c.arc(PLAZA.x, PLAZA.y, PLAZA.radius - 4, 0, Math.PI * 2); c.stroke();
    c.fillStyle = '#3a3350';
    c.beginPath(); c.arc(PLAZA.x, PLAZA.y, PLAZA.fountain + 26, 0, Math.PI * 2); c.fill();
    c.fillStyle = PALETTE.fountain;
    c.beginPath(); c.arc(PLAZA.x, PLAZA.y, PLAZA.fountain, 0, Math.PI * 2); c.fill();
    c.fillStyle = 'rgba(255,255,255,0.35)';
    c.beginPath(); c.arc(PLAZA.x, PLAZA.y, PLAZA.fountain * 0.55, 0, Math.PI * 2); c.fill();
    // Statue: golden figure on a pedestal, seen from above.
    c.fillStyle = '#8a6d2f';
    c.beginPath(); c.arc(PLAZA.x, PLAZA.y, 26, 0, Math.PI * 2); c.fill();
    c.fillStyle = PALETTE.gold;
    c.beginPath(); c.arc(PLAZA.x, PLAZA.y, 18, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#fff3c4';
    c.beginPath(); c.arc(PLAZA.x, PLAZA.y, 8, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#fff';
    c.font = `bold 26px ${FONT}`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText('BUNDARAN HI', PLAZA.x, PLAZA.y + PLAZA.fountain + 58);
  }

  function paintKiosks(c, tr) {
    for (const k of tr.kiosks) {
      c.save();
      c.translate(k.x, k.y);
      c.rotate(k.angle);
      // Stall body + striped awning.
      c.fillStyle = '#3a2c22';
      c.fillRect(-34, -24, 68, 48);
      for (let i = 0; i < 6; i += 1) {
        c.fillStyle = i % 2 === 0 ? k.awning : '#f5f0e6';
        c.fillRect(-34 + i * 12, -32, 12, 12);
      }
      c.fillStyle = '#ffd166';
      c.fillRect(-28, -14, 56, 8);
      c.fillStyle = '#fff';
      c.font = `bold 11px ${FONT}`;
      c.textAlign = 'center';
      c.fillText(k.label, 0, 16);
      c.restore();
    }
  }

  function paintFinishLine(c, tr) {
    // Checkered strip across the road at FINISH_X on the start straight.
    const y = 1980;
    const sq = 15;
    for (let row = 0; row < 2; row += 1) {
      for (let col = 0; col < 12; col += 1) {
        c.fillStyle = (row + col) % 2 === 0 ? '#fff' : '#111';
        c.fillRect(FINISH_X - sq + row * sq, y - TRACK_HALF_WIDTH + col * sq, sq, sq);
      }
    }
  }

  // ---- per-frame live layer ----
  function drawWorld(g) {
    const cam = g.camera;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = PALETTE.night;
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    ctx.setTransform(1, 0, 0, 1, VIEW.width / 2 - cam.x + cam.shakeX, VIEW.height / 2 - cam.y + cam.shakeY);
    ctx.drawImage(staticLayer, 0, 0);
    drawLampions(g.time);
    drawBoostPads(g);
    drawCones(g);
    drawSkids(g);
    drawSmoke(g);
    // Vehicles, player last so it reads on top.
    const sorted = [...g.field].sort((a, b) => a.index - b.index);
    for (const v of sorted) drawVehicle(ctx, v, g.time);
    drawGantry(g);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }

  function drawLampions(time) {
    for (const l of track.lampions) {
      const tw = 0.55 + 0.45 * Math.sin(time * 2.2 + l.phase);
      ctx.globalAlpha = tw;
      ctx.fillStyle = l.color;
      ctx.beginPath();
      ctx.arc(l.x, l.y, l.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = tw * 0.25;
      ctx.beginPath();
      ctx.arc(l.x, l.y, l.r * 2.4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawBoostPads(g) {
    for (const pad of track.boostPads) {
      const pulse = 0.7 + 0.3 * Math.sin(g.time * 6);
      ctx.save();
      ctx.translate(pad.x, pad.y);
      ctx.rotate(pad.angle);
      ctx.globalAlpha = pulse;
      ctx.fillStyle = PALETTE.boost;
      for (let i = -1; i <= 1; i += 1) {
        ctx.beginPath();
        ctx.moveTo(-58 + i * 4, -52);
        ctx.lineTo(-30 + i * 4, 0);
        ctx.lineTo(-58 + i * 4, 52);
        ctx.lineTo(-44 + i * 4, 52);
        ctx.lineTo(-16 + i * 4, 0);
        ctx.lineTo(-44 + i * 4, -52);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  function drawCones(g) {
    for (const cone of track.cones) {
      if (cone.hit) continue;
      ctx.save();
      ctx.translate(cone.x, cone.y);
      ctx.fillStyle = '#ff6d2d';
      ctx.beginPath();
      ctx.moveTo(0, -13);
      ctx.lineTo(10, 9);
      ctx.lineTo(-10, 9);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.fillRect(-6, -2, 12, 4);
      ctx.fillStyle = '#c33';
      ctx.fillRect(-11, 9, 22, 4);
      ctx.restore();
    }
  }

  function drawSkids(g) {
    ctx.strokeStyle = PALETTE.skid;
    ctx.lineWidth = 7;
    ctx.lineCap = 'round';
    for (const s of g.skids) {
      ctx.globalAlpha = Math.min(0.8, s.life);
      ctx.beginPath();
      ctx.moveTo(s.x1, s.y1);
      ctx.lineTo(s.x2, s.y2);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  function drawSmoke(g) {
    for (const p of g.smoke) {
      ctx.globalAlpha = Math.max(0, p.life * 0.5);
      ctx.fillStyle = PALETTE.smoke;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawGantry(g) {
    // Two posts + the banner across the road at the finish line.
    const y = 1980;
    ctx.fillStyle = '#20242e';
    ctx.fillRect(FINISH_X - 4, y - TRACK_HALF_WIDTH - 26, 8, 26);
    ctx.fillRect(FINISH_X - 4, y + TRACK_HALF_WIDTH, 8, 26);
    ctx.fillStyle = '#11141b';
    ctx.fillRect(FINISH_X - 130, y - TRACK_HALF_WIDTH - 26, 260, 22);
    ctx.strokeStyle = PALETTE.gold;
    ctx.lineWidth = 2;
    ctx.strokeRect(FINISH_X - 130, y - TRACK_HALF_WIDTH - 26, 260, 22);
    ctx.fillStyle = PALETTE.gold;
    ctx.font = `bold 15px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(GANTRY_TEXT, FINISH_X, y - TRACK_HALF_WIDTH - 14);
  }

  // ---- HUD ----
  function panel(x, y, w, h, alpha = 0.72) {
    ctx.fillStyle = `rgba(10, 14, 24, ${alpha})`;
    roundRectPath(x, y, w, h, 10);
    ctx.fill();
    ctx.strokeStyle = PALETTE.hudBorder;
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  function roundRectPath(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function fmtTime(ms) {
    if (!ms && ms !== 0) return '--:--.---';
    const total = Math.max(0, ms);
    const m = Math.floor(total / 60000);
    const s = Math.floor((total % 60000) / 1000);
    const mm = Math.floor(total % 1000);
    return `${m}:${String(s).padStart(2, '0')}.${String(mm).padStart(3, '0')}`;
  }

  function ordinal(n) {
    if (n === 1) return '1st';
    if (n === 2) return '2nd';
    if (n === 3) return '3rd';
    return `${n}th`;
  }

  function drawHUD(g) {
    const p = g.player;
    const kmh = Math.round(p.speed * KMH_PER_PX);
    // Top-left: lap + position.
    panel(16, 16, 210, 92);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `bold 13px ${FONT}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText('LAP', 32, 40);
    ctx.fillStyle = PALETTE.text;
    ctx.font = `bold 34px ${FONT_DISPLAY}`;
    ctx.fillText(`${Math.min(p.lap, 3)}/3`, 32, 76);
    ctx.fillStyle = PALETTE.accent;
    ctx.font = `bold 30px ${FONT_DISPLAY}`;
    ctx.textAlign = 'right';
    ctx.fillText(ordinal(g.position), 208, 74);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `bold 13px ${FONT}`;
    ctx.fillText(`/ ${g.field.length}`, 208, 96);
    ctx.textAlign = 'left';
    // Top-centre: race clock + best lap.
    panel(500, 16, 280, 64);
    ctx.fillStyle = PALETTE.text;
    ctx.font = `bold 26px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText(fmtTime(g.raceTimeMs), 640, 44);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `bold 13px ${FONT}`;
    ctx.fillText(`BEST LAP  ${fmtTime(g.bestLapMs)}`, 640, 66);
    // Bottom-right: speed + boost.
    panel(1050, 600, 214, 104);
    ctx.fillStyle = PALETTE.text;
    ctx.font = `bold 46px ${FONT_DISPLAY}`;
    ctx.textAlign = 'right';
    ctx.fillText(String(kmh), 1196, 652);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `bold 15px ${FONT}`;
    ctx.fillText('km/h', 1248, 652);
    // Boost meter.
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    roundRectPath(1066, 668, 182, 12, 6);
    ctx.fill();
    const boostFrac = p.boostTimer > 0 ? 1 : Math.max(0, 1 - p.boostCooldown / 2.5);
    ctx.fillStyle = boostFrac >= 1 ? PALETTE.boost : '#2f9e4f';
    if (boostFrac > 0.02) {
      roundRectPath(1066, 668, 182 * boostFrac, 12, 6);
      ctx.fill();
    }
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `bold 11px ${FONT}`;
    ctx.textAlign = 'left';
    ctx.fillText(p.boostTimer > 0 ? 'BOOST!' : 'BOOST', 1066, 696);
    // Bottom-left: controls hint.
    ctx.fillStyle = 'rgba(10, 14, 24, 0.55)';
    roundRectPath(16, 676, 384, 28, 8);
    ctx.fill();
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `12px ${FONT}`;
    ctx.fillText('↑ gas · ↓ rem · ← → belok · SPACE drift · P jeda · M suara', 28, 695);
    if (g.mode === 'tt') {
      ctx.fillStyle = PALETTE.accent;
      ctx.font = `bold 13px ${FONT}`;
      ctx.fillText('TIME TRIAL', 32, 120);
    }
    // Wrong-way flash.
    if (p.wrongWay && g.screen === SCREEN_RACE) {
      const blink = Math.sin(g.time * 10) > 0;
      if (blink) {
        ctx.fillStyle = PALETTE.red;
        ctx.font = `bold 34px ${FONT_DISPLAY}`;
        ctx.textAlign = 'center';
        ctx.fillText('⚠ SALAH ARAH — PUTAR BALIK!', 640, 150);
      }
    }
    drawMinimap(g);
  }

  function drawMinimap(g) {
    panel(MINIMAP.x, MINIMAP.y, MINIMAP.w, MINIMAP.h);
    const sx = MINIMAP.w / WORLD.width;
    const sy = MINIMAP.h / WORLD.height;
    const ox = MINIMAP.x;
    const oy = MINIMAP.y;
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    minimapPts.forEach((pt, i) => {
      const x = ox + pt.x * sx;
      const y = oy + pt.y * sy;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.closePath();
    ctx.stroke();
    // Finish marker.
    ctx.fillStyle = PALETTE.gold;
    ctx.fillRect(ox + FINISH_X * sx - 3, oy + 1980 * sy - 3, 6, 6);
    for (const v of g.field) {
      ctx.fillStyle = v.def.body;
      ctx.beginPath();
      ctx.arc(ox + v.x * sx, oy + v.y * sy, v.index === 0 ? 5 : 3.5, 0, Math.PI * 2);
      ctx.fill();
      if (v.index === 0) {
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    }
  }

  function drawCountdown(g) {
    const n = g.countdownNum;
    ctx.fillStyle = 'rgba(5, 8, 16, 0.45)';
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    // Start lights.
    const lit = n === 0 ? 3 : 4 - n;
    for (let i = 0; i < 3; i += 1) {
      const x = 560 + i * 80;
      ctx.fillStyle = '#1c2230';
      ctx.beginPath();
      ctx.arc(x, 240, 30, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = i < lit ? '#ff3b30' : '#3a4150';
      if (n === 0) ctx.fillStyle = '#39d353';
      ctx.beginPath();
      ctx.arc(x, 240, 24, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = PALETTE.text;
    ctx.font = `bold 120px ${FONT_DISPLAY}`;
    ctx.textAlign = 'center';
    ctx.fillText(n === 0 ? 'GO!' : String(n), 640, 430);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `bold 20px ${FONT}`;
    ctx.fillText(n === 0 ? 'GAS!' : 'Siap-siap…', 640, 480);
  }

  function drawMenu(g) {
    ctx.fillStyle = 'rgba(5, 8, 16, 0.62)';
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.accent;
    ctx.font = `bold 26px ${FONT}`;
    ctx.fillText('★ PASAR MALAM ★', 640, 128);
    ctx.fillStyle = '#ff7a1a';
    ctx.font = `bold 92px ${FONT_DISPLAY}`;
    ctx.fillText('BAJAJ BLITZ', 640, 220);
    ctx.fillStyle = PALETTE.text;
    ctx.font = `bold 30px ${FONT}`;
    ctx.fillText('GRAND PRIX', 640, 262);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `18px ${FONT}`;
    ctx.fillText('Balapan 3 lap keliling Bundaran HI — 6 kendaraan khas Jakarta, 1 juara.', 640, 296);
    ctx.fillText('Boost hijau · drift di hairpin · jangan nabrak cone!', 640, 324);
    for (const b of MENU_BUTTONS) {
      const hover = g.hoverButton === b.id;
      ctx.fillStyle = hover ? '#ff7a1a' : 'rgba(255, 122, 26, 0.85)';
      roundRectPath(b.x, b.y, b.w, b.h, 12);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.font = `bold 28px ${FONT_DISPLAY}`;
      ctx.fillText(b.label, 640, b.y + 30);
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.font = `14px ${FONT}`;
      ctx.fillText(b.sub, 640, b.y + 52);
    }
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `15px ${FONT}`;
    ctx.fillText('↑↓ gas/rem · ←→ belok · SPACE drift (handbrake) · P jeda · M suara · klik tombol / Enter', 640, 590);
    if (g.bestLapMs) {
      ctx.fillStyle = PALETTE.gold;
      ctx.font = `bold 16px ${FONT}`;
      ctx.fillText(`Best lap kamu: ${fmtTime(g.bestLapMs)}`, 640, 622);
    }
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.font = `13px ${FONT}`;
    ctx.fillText('Bajaj Blitz — game orisinal GEMMA WORKS · semua gambar & suara digambar/dibuat kode', 640, 692);
  }

  function drawPaused(g) {
    ctx.fillStyle = 'rgba(5, 8, 16, 0.6)';
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    ctx.fillStyle = PALETTE.text;
    ctx.font = `bold 64px ${FONT_DISPLAY}`;
    ctx.textAlign = 'center';
    ctx.fillText('JEDA', 640, 330);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `20px ${FONT}`;
    ctx.fillText('Tekan P / Esc / Enter untuk lanjut · M untuk suara', 640, 380);
  }

  function drawFinish(g) {
    ctx.fillStyle = 'rgba(5, 8, 16, 0.66)';
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    ctx.textAlign = 'center';
    ctx.fillStyle = g.position === 1 ? PALETTE.gold : PALETTE.text;
    ctx.font = `bold 56px ${FONT_DISPLAY}`;
    ctx.fillText(g.position === 1 ? '🏆 JUARA 1!' : `FINISH — ${ordinal(g.position)}`, 640, 105);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `18px ${FONT}`;
    ctx.fillText(g.mode === 'tt' ? 'Time Trial · 3 lap' : 'Grand Prix · 3 lap · 6 kendaraan', 640, 146);
    // Results table.
    panel(330, 172, 620, 380);
    ctx.textAlign = 'left';
    ctx.font = `bold 15px ${FONT}`;
    ctx.fillStyle = PALETTE.muted;
    ctx.fillText('POS', 360, 196);
    ctx.fillText('PEMBALAP', 420, 196);
    ctx.fillText('KENDARAAN', 590, 196);
    ctx.textAlign = 'right';
    ctx.fillText('WAKTU', 920, 196);
    ctx.strokeStyle = PALETTE.hudBorder;
    ctx.beginPath();
    ctx.moveTo(360, 206);
    ctx.lineTo(920, 206);
    ctx.stroke();
    g.results.forEach((r, i) => {
      const y = 240 + i * 52;
      const isPlayer = r.index === 0;
      if (isPlayer) {
        ctx.fillStyle = 'rgba(255, 176, 32, 0.16)';
        roundRectPath(346, y - 26, 588, 44, 8);
        ctx.fill();
      }
      ctx.fillStyle = isPlayer ? PALETTE.accent : PALETTE.text;
      ctx.font = `bold 22px ${FONT_DISPLAY}`;
      ctx.textAlign = 'left';
      ctx.fillText(ordinal(r.pos), 360, y);
      ctx.font = `bold 19px ${FONT}`;
      ctx.fillText(r.name, 420, y);
      ctx.fillStyle = isPlayer ? PALETTE.text : PALETTE.muted;
      ctx.font = `16px ${FONT}`;
      ctx.fillText(r.title, 590, y);
      ctx.textAlign = 'right';
      ctx.fillText(r.timeText, 920, y);
    });
    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.text;
    ctx.font = `bold 20px ${FONT}`;
    ctx.fillText(`Total: ${fmtTime(g.raceTimeMs)}   ·   Best lap: ${fmtTime(g.bestLapMs)}`, 640, 578);
    for (const b of FINISH_BUTTONS) {
      ctx.fillStyle = b.id === 'again' ? '#ff7a1a' : 'rgba(255,255,255,0.16)';
      roundRectPath(b.x, b.y, b.w, b.h, 12);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.font = `bold 22px ${FONT_DISPLAY}`;
      ctx.fillText(b.label, b.x + b.w / 2, b.y + 36);
    }
  }

  return {
    draw(g) {
      if (g.screen === SCREEN_MENU) {
        drawWorld(g);
        drawMenu(g);
        return;
      }
      drawWorld(g);
      if (g.screen === SCREEN_COUNTDOWN) {
        drawHUD(g);
        drawCountdown(g);
      } else if (g.screen === SCREEN_RACE) {
        drawHUD(g);
      } else if (g.screen === SCREEN_PAUSED) {
        drawHUD(g);
        drawPaused(g);
      } else if (g.screen === SCREEN_FINISH) {
        drawFinish(g);
      }
    },
    fmtTime,
    ordinal,
  };
}
