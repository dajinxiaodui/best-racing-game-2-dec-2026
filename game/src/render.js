// All canvas drawing: the coast, the circuit, the cars, the HUD and the screens.
import { WORLD, TRACK_HALF_WIDTH, LAPS_TO_WIN } from './track.js';
import { SCREEN_TITLE, SCREEN_COUNTDOWN, SCREEN_RACE, SCREEN_PAUSED, SCREEN_FINISH, playerPosition, formatTime, formatSpeed } from './game.js';

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawTrack(ctx, race) {
  const pts = race.centreline.points;
  // Asphalt: one thick stroked loop, then a thinner darker centre, then edge lines.
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.beginPath();
  pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
  ctx.closePath();
  ctx.strokeStyle = '#3d4450';
  ctx.lineWidth = TRACK_HALF_WIDTH * 2 + 10;
  ctx.stroke();
  ctx.strokeStyle = '#4a505c';
  ctx.lineWidth = TRACK_HALF_WIDTH * 2;
  ctx.stroke();
  // Centre dashes.
  ctx.strokeStyle = 'rgba(255,255,255,0.55)';
  ctx.lineWidth = 3;
  ctx.setLineDash([18, 26]);
  ctx.stroke();
  ctx.setLineDash([]);
  // Edge lines.
  ctx.strokeStyle = '#f5f0e6';
  ctx.lineWidth = 3;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    pts.forEach((p, i) => {
      const x = p.x - Math.sin(p.angle) * TRACK_HALF_WIDTH * side;
      const y = p.y + Math.cos(p.angle) * TRACK_HALF_WIDTH * side;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.closePath();
    ctx.stroke();
  }
  // Kerbs: red/white blocks on the outside of the two tight corners.
  for (const f of [0.38, 0.58]) {
    const idx = Math.floor(f * pts.length);
    for (let k = -4; k <= 4; k += 1) {
      const p = pts[(idx + k + pts.length) % pts.length];
      const px = p.x - Math.sin(p.angle) * (TRACK_HALF_WIDTH + 6);
      const py = p.y + Math.cos(p.angle) * (TRACK_HALF_WIDTH + 6);
      ctx.fillStyle = k % 2 === 0 ? '#e63946' : '#f5f0e6';
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(p.angle);
      ctx.fillRect(-7, -5, 14, 10);
      ctx.restore();
    }
  }
  // Start/finish line: chequered band across the asphalt at sample 0.
  const s = pts[0];
  ctx.save();
  ctx.translate(s.x, s.y);
  ctx.rotate(s.angle);
  for (let r = -2; r < 2; r += 1) {
    for (let c = -3; c < 3; c += 1) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#111' : '#fff';
      ctx.fillRect(c * 11, r * 9, 11, 9);
    }
  }
  ctx.restore();
}

function drawHazards(ctx, race) {
  for (const s of race.hazards.slicks) {
    ctx.fillStyle = 'rgba(20,16,28,0.85)';
    ctx.beginPath();
    ctx.ellipse(s.x, s.y, s.r, s.r * 0.7, 0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(120,90,200,0.35)';
    ctx.beginPath();
    ctx.ellipse(s.x - 3, s.y - 2, s.r * 0.45, s.r * 0.28, 0.4, 0, Math.PI * 2);
    ctx.fill();
  }
  for (const t of race.hazards.stacks) {
    ctx.fillStyle = '#222';
    ctx.beginPath();
    ctx.arc(t.x, t.y, t.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#e63946';
    ctx.beginPath();
    ctx.arc(t.x, t.y, t.r - 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#222';
    ctx.beginPath();
    ctx.arc(t.x, t.y, t.r - 7, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawScenery(ctx, race) {
  // The sea along the top edge, with a sandy beach.
  ctx.fillStyle = '#1d7fb8';
  ctx.fillRect(0, 0, WORLD.width, 34);
  ctx.fillStyle = '#e8d8a0';
  ctx.fillRect(0, 34, WORLD.width, 12);
  ctx.fillStyle = 'rgba(255,255,255,0.5)';
  for (let x = 20; x < WORLD.width; x += 90) {
    ctx.beginPath();
    ctx.ellipse(x, 18, 26, 4, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // Grandstands.
  for (const st of race.scenery.stands) {
    ctx.fillStyle = '#5b6470';
    roundRect(ctx, st.x, st.y, st.w, st.h, 4);
    ctx.fill();
    ctx.fillStyle = '#ffd166';
    ctx.font = 'bold 11px "Trebuchet MS", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(st.label, st.x + st.w / 2, st.y + st.h / 2);
  }
  // Palm trees: trunk + canopy.
  for (const t of race.scenery.trees) {
    ctx.strokeStyle = '#7a5230';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(t.x, t.y + 4);
    ctx.lineTo(t.x + 2, t.y - 4);
    ctx.stroke();
    ctx.fillStyle = `rgba(34,139,60,${t.shade})`;
    ctx.beginPath();
    ctx.arc(t.x + 2, t.y - 6, t.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = `rgba(60,180,80,${t.shade})`;
    ctx.beginPath();
    ctx.arc(t.x, t.y - 8, t.r * 0.6, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawCar(ctx, car, isPlayer) {
  ctx.save();
  ctx.translate(car.x, car.y);
  ctx.rotate(car.angle);
  // Shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.beginPath();
  ctx.ellipse(1, 3, 15, 9, 0, 0, Math.PI * 2);
  ctx.fill();
  // Body.
  ctx.fillStyle = car.dark;
  roundRect(ctx, -15, -9, 30, 18, 5);
  ctx.fill();
  ctx.fillStyle = car.body;
  roundRect(ctx, -15, -8, 30, 16, 5);
  ctx.fill();
  // Nose + cockpit + rear wing.
  ctx.fillStyle = car.trim;
  ctx.beginPath();
  ctx.moveTo(15, -6); ctx.lineTo(19, 0); ctx.lineTo(15, 6); ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#1b263b';
  roundRect(ctx, -3, -6, 9, 12, 3);
  ctx.fill();
  ctx.fillStyle = car.dark;
  ctx.fillRect(-16, -9, 4, 18);
  // Wheels.
  ctx.fillStyle = '#111';
  ctx.fillRect(-10, -11, 8, 4);
  ctx.fillRect(-10, 7, 8, 4);
  ctx.fillRect(6, -11, 8, 4);
  ctx.fillRect(6, 7, 8, 4);
  if (isPlayer) {
    ctx.strokeStyle = '#ffd166';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 21, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

function drawMinimap(ctx, race) {
  const x0 = WORLD.width - 172, y0 = WORLD.height - 128, w = 152, h = 96;
  ctx.fillStyle = 'rgba(10,20,32,0.72)';
  roundRect(ctx, x0, y0, w, h, 8);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.25)';
  ctx.lineWidth = 1;
  ctx.stroke();
  const sx = w / WORLD.width, sy = h / WORLD.height;
  ctx.strokeStyle = '#c8ccd4';
  ctx.lineWidth = 4;
  ctx.beginPath();
  race.centreline.points.forEach((p, i) => {
    const x = x0 + p.x * sx, y = y0 + p.y * sy;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  });
  ctx.closePath();
  ctx.stroke();
  for (const car of race.cars) {
    ctx.fillStyle = car.body;
    ctx.beginPath();
    ctx.arc(x0 + car.x * sx, y0 + car.y * sy, car === race.cars[0] ? 5 : 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 1;
    ctx.stroke();
  }
}

function drawHud(ctx, race) {
  const player = race.cars[0];
  const pos = playerPosition(race);
  // Top bar.
  ctx.fillStyle = 'rgba(10,20,32,0.78)';
  roundRect(ctx, 12, 10, 330, 56, 8);
  ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.font = 'bold 22px "Trebuchet MS", sans-serif';
  const suffix = pos === 1 ? 'st' : pos === 2 ? 'nd' : pos === 3 ? 'rd' : 'th';
  ctx.fillText(`LAP ${Math.min(player.lap, LAPS_TO_WIN)}/${LAPS_TO_WIN}`, 26, 34);
  ctx.fillStyle = '#ffd166';
  ctx.fillText(`${pos}${suffix}`, 150, 34);
  ctx.fillStyle = '#9fb3c8';
  ctx.font = '13px "Trebuchet MS", sans-serif';
  ctx.fillText(`TIME ${formatTime(race.raceMs)}`, 26, 56);
  ctx.fillText(`BEST ${formatTime(player.bestLapMs)}`, 190, 56);
  // Speedo, bottom left.
  ctx.fillStyle = 'rgba(10,20,32,0.78)';
  roundRect(ctx, 12, WORLD.height - 66, 150, 56, 8);
  ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 30px "Trebuchet MS", sans-serif';
  ctx.fillText(`${formatSpeed(player.speed)}`, 26, WORLD.height - 26);
  ctx.fillStyle = '#9fb3c8';
  ctx.font = '13px "Trebuchet MS", sans-serif';
  ctx.fillText('km/h', 96, WORLD.height - 26);
  // Last lap, under the speedo readout line.
  ctx.fillStyle = '#9fb3c8';
  ctx.font = '12px "Trebuchet MS", sans-serif';
  ctx.fillText(`LAST ${formatTime(player.lastLapMs)}`, 26, WORLD.height - 78);
  // Position list, top right.
  const order = [...race.cars].sort((a, b) => b.totalProgress - a.totalProgress);
  ctx.fillStyle = 'rgba(10,20,32,0.78)';
  roundRect(ctx, WORLD.width - 182, 10, 170, 96, 8);
  ctx.fill();
  order.forEach((car, i) => {
    const y = 34 + i * 20;
    ctx.fillStyle = car.body;
    ctx.beginPath();
    ctx.arc(WORLD.width - 164, y - 4, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = car === player ? '#ffd166' : '#e8eef4';
    ctx.font = (car === player ? 'bold ' : '') + '14px "Trebuchet MS", sans-serif';
    ctx.fillText(`${i + 1}. ${car.name}${car.finished ? '  ✓' : ''}`, WORLD.width - 150, y);
  });
  // Centre flash message.
  if (race.messageMs > 0 && race.message) {
    ctx.font = 'bold 34px "Trebuchet MS", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(10,20,32,0.6)';
    const w = ctx.measureText(race.message).width + 36;
    roundRect(ctx, WORLD.width / 2 - w / 2, 84, w, 52, 10);
    ctx.fill();
    ctx.fillStyle = '#ffd166';
    ctx.fillText(race.message, WORLD.width / 2, 120);
    ctx.textAlign = 'left';
  }
  drawMinimap(ctx, race);
}

function overlay(ctx, title, lines, accent) {
  ctx.fillStyle = 'rgba(8,16,28,0.72)';
  ctx.fillRect(0, 0, WORLD.width, WORLD.height);
  ctx.textAlign = 'center';
  ctx.fillStyle = accent || '#ffd166';
  ctx.font = 'bold 46px "Trebuchet MS", sans-serif';
  ctx.fillText(title, WORLD.width / 2, 210);
  ctx.fillStyle = '#e8eef4';
  ctx.font = '20px "Trebuchet MS", sans-serif';
  lines.forEach((line, i) => ctx.fillText(line, WORLD.width / 2, 262 + i * 34));
  ctx.textAlign = 'left';
}

export function draw(ctx, race) {
  // Grass base with a mown checker.
  ctx.fillStyle = '#3f9e4d';
  ctx.fillRect(0, 0, WORLD.width, WORLD.height);
  ctx.fillStyle = 'rgba(255,255,255,0.045)';
  const cell = 60;
  for (let y = 0; y < WORLD.height / cell; y += 1) {
    for (let x = 0; x < WORLD.width / cell; x += 1) {
      if ((x + y) % 2 === 0) ctx.fillRect(x * cell, y * cell, cell, cell);
    }
  }
  drawScenery(ctx, race);
  drawTrack(ctx, race);
  drawHazards(ctx, race);
  // Cars, backmarkers first so the leader draws on top.
  const order = [...race.cars].sort((a, b) => a.totalProgress - b.totalProgress);
  for (const car of order) drawCar(ctx, car, car === race.cars[0]);

  if (race.screen === SCREEN_TITLE) {
    overlay(ctx, 'EMBER COAST', ['GRAND PRIX', '', '3 laps · 4 cars · one coast road', 'Press ENTER or click to race', '↑ accelerate · ← → steer · Space handbrake']);
  } else if (race.screen === SCREEN_COUNTDOWN) {
    drawHud(ctx, race);
    const n = Math.ceil(race.countdownMs / 1000);
    ctx.textAlign = 'center';
    ctx.font = 'bold 110px "Trebuchet MS", sans-serif';
    ctx.fillStyle = n === 1 ? '#84cc16' : '#ffd166';
    ctx.strokeStyle = 'rgba(0,0,0,0.5)';
    ctx.lineWidth = 8;
    const label = n > 1 ? String(n - 1) : 'GO!';
    ctx.strokeText(label, WORLD.width / 2, 330);
    ctx.fillText(label, WORLD.width / 2, 330);
    ctx.textAlign = 'left';
  } else if (race.screen === SCREEN_RACE || race.screen === SCREEN_PAUSED) {
    drawHud(ctx, race);
    if (race.screen === SCREEN_PAUSED) {
      overlay(ctx, 'PAUSED', ['Press P to keep racing', 'R restarts the race']);
    }
  } else if (race.screen === SCREEN_FINISH) {
    drawHud(ctx, race);
    ctx.fillStyle = 'rgba(8,16,28,0.78)';
    roundRect(ctx, WORLD.width / 2 - 250, 110, 500, 330, 14);
    ctx.fill();
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd166';
    ctx.font = 'bold 34px "Trebuchet MS", sans-serif';
    ctx.fillText('RACE RESULTS', WORLD.width / 2, 158);
    ctx.font = '20px "Trebuchet MS", sans-serif';
    race.results.forEach((r, i) => {
      const y = 200 + i * 40;
      ctx.fillStyle = r.you ? '#ffd166' : '#e8eef4';
      const time = r.timeMs !== null && r.timeMs !== undefined ? formatTime(r.timeMs) : `${r.laps}/${LAPS_TO_WIN} laps`;
      ctx.fillText(`${r.place}. ${r.name}${r.you ? '  (YOU)' : ''}   ${time}`, WORLD.width / 2, y);
      ctx.fillStyle = '#9fb3c8';
      ctx.font = '14px "Trebuchet MS", sans-serif';
      ctx.fillText(`best lap ${formatTime(r.bestLapMs)}`, WORLD.width / 2, y + 17);
      ctx.font = '20px "Trebuchet MS", sans-serif';
    });
    ctx.fillStyle = '#e8eef4';
    ctx.font = '17px "Trebuchet MS", sans-serif';
    ctx.fillText('Press R to race again', WORLD.width / 2, 412);
    ctx.textAlign = 'left';
  }
}
