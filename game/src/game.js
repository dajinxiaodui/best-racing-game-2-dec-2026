// Race state, car physics, rival AI, laps and collisions. Pure logic, no drawing.
import { buildCentreline, buildHazards, buildScenery, nearestOnTrack, TRACK_HALF_WIDTH, LAPS_TO_WIN, WORLD } from './track.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_COUNTDOWN = 'countdown';
export const SCREEN_RACE = 'race';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_FINISH = 'finish';

export const CAR_COLORS = [
  { name: 'You', body: '#ff5a1f', trim: '#ffd166', dark: '#8f2d05' },
  { name: 'Marina', body: '#12b5a5', trim: '#d8fff8', dark: '#075e55' },
  { name: 'Juno', body: '#7c5cff', trim: '#e3dbff', dark: '#3a2a8f' },
  { name: 'Pip', body: '#84cc16', trim: '#f0ffd0', dark: '#3f6212' },
];
// Rival top speeds (px/s) — close enough that the race stays a fight.
const RIVAL_SPEED = [258, 246, 268];

export function createRace(seed) {
  const centreline = buildCentreline();
  const hazards = buildHazards(seed);
  const scenery = buildScenery(seed);
  const start = centreline.points[0];
  const cars = CAR_COLORS.map((c, i) => {
    // Grid: two rows behind the line, player at the back of the front row.
    const row = i < 2 ? 0 : 1;
    const side = i % 2 === 0 ? -1 : 1;
    const back = 26 + row * 34;
    const nx = Math.cos(start.angle), ny = Math.sin(start.angle);
    return {
      ...c,
      x: start.x - nx * back - ny * side * 15,
      y: start.y - ny * back + nx * side * 15,
      angle: start.angle,
      speed: 0,
      lap: 1,
      progress: 0,
      totalProgress: 0,
      lastLapMs: null,
      bestLapMs: null,
      lapStartMs: 0,
      finished: false,
      finishMs: null,
      spin: 0,          // seconds of reduced grip left (oil slick)
      offTrack: false,
      halfway: false,   // set once the car passes mid-lap, so the start-line
                        // crossing at the race start does not count as a lap
      hint: 0,
      topSpeed: i === 0 ? 292 : RIVAL_SPEED[i - 1],
      lateral: side * 15,
    };
  });
  // Seed each car's progress from its grid spot (just behind the line, near the
  // lap's end) so the first frame does not look like a mid-lap pass.
  for (const car of cars) {
    const near = nearestOnTrack(centreline, car.x, car.y);
    car.progress = near.dist;
    car.hint = near.index;
  }
  return {
    seed,
    centreline,
    hazards,
    scenery,
    cars,
    screen: SCREEN_TITLE,
    countdownMs: 0,
    raceMs: 0,
    message: '',
    messageMs: 0,
    finishedCars: 0,
    results: null,
    muted: false,
    autopilot: false,
  };
}

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }

/** One physics step for a car. `drive` is {throttle, brake, steer, handbrake}. */
function stepCar(race, car, dt, drive) {
  const onGrass = car.offTrack;
  const accel = onGrass ? 130 : 235;
  const maxSpeed = car.topSpeed * (onGrass ? 0.45 : 1);
  const maxReverse = 90;
  if (car.spin > 0) car.spin = Math.max(0, car.spin - dt);
  const grip = car.spin > 0 ? 0.35 : 1;

  if (drive.throttle) car.speed += accel * dt;
  if (drive.brake) car.speed -= (car.speed > 5 ? 420 : 160) * dt;
  if (drive.handbrake) car.speed -= Math.sign(car.speed) * Math.min(Math.abs(car.speed), 520 * dt);
  // Drag + rolling resistance.
  car.speed -= car.speed * (onGrass ? 0.9 : 0.22) * dt;
  car.speed = clamp(car.speed, -maxReverse, maxSpeed);
  if (Math.abs(car.speed) < 2 && !drive.throttle) car.speed = 0;

  const steerAuthority = clamp(Math.abs(car.speed) / 90, 0, 1);
  const steerRate = 2.5 * steerAuthority * grip * (car.speed < 0 ? -1 : 1);
  car.angle += drive.steer * steerRate * dt * (drive.handbrake ? 1.5 : 1);
  if (car.spin > 0) car.angle += Math.sin(race.raceMs / 90) * 1.4 * dt;

  car.x += Math.cos(car.angle) * car.speed * dt;
  car.y += Math.sin(car.angle) * car.speed * dt;

  // Keep the car inside the world; the outer fence is a soft wall.
  if (car.x < 16) { car.x = 16; car.speed *= 0.5; }
  if (car.x > WORLD.width - 16) { car.x = WORLD.width - 16; car.speed *= 0.5; }
  if (car.y < 16) { car.y = 16; car.speed *= 0.5; }
  if (car.y > WORLD.height - 16) { car.y = WORLD.height - 16; car.speed *= 0.5; }
}

function collideHazards(race, car) {
  for (const s of race.hazards.slicks) {
    if (car.spin <= 0 && Math.hypot(car.x - s.x, car.y - s.y) < s.r + 8) {
      car.spin = 0.9;
      car.speed *= 0.55;
      if (car === race.cars[0]) { race.message = 'OIL SLICK!'; race.messageMs = 1200; }
    }
  }
  for (const t of race.hazards.stacks) {
    const d = Math.hypot(car.x - t.x, car.y - t.y);
    if (d < t.r + 10) {
      // Bounce off the stack instead of passing through it.
      const push = (t.r + 10 - d) || 1;
      car.x += ((car.x - t.x) / (d || 1)) * push;
      car.y += ((car.y - t.y) / (d || 1)) * push;
      car.speed *= 0.45;
    }
  }
}

/** Simple car-to-car bump: shove the pair apart and trade a little speed. */
function collideCars(race) {
  const cars = race.cars;
  for (let i = 0; i < cars.length; i += 1) {
    for (let j = i + 1; j < cars.length; j += 1) {
      const a = cars[i], b = cars[j];
      const dx = b.x - a.x, dy = b.y - a.y;
      const d = Math.hypot(dx, dy);
      if (d > 0.01 && d < 26) {
        const push = (26 - d) / 2;
        const ux = dx / d, uy = dy / d;
        a.x -= ux * push; a.y -= uy * push;
        b.x += ux * push; b.y += uy * push;
        const avg = (a.speed + b.speed) / 2;
        a.speed = avg * 0.96; b.speed = avg * 0.96;
      }
    }
  }
}

/** Update lap / progress bookkeeping for one car. */
function updateProgress(race, car, dt) {
  const near = nearestOnTrack(race.centreline, car.x, car.y, car.hint);
  car.hint = near.index;
  car.offTrack = Math.abs(near.lateral) > TRACK_HALF_WIDTH;
  const prev = car.progress;
  car.progress = near.dist;
  // Halfway counts only on a forward pass through mid-lap: the grid sits just
  // behind the line, so a car's opening progress is already near the lap's end
  // and must not arm the lap counter by itself.
  if (prev < race.centreline.length * 0.5 && car.progress > race.centreline.length * 0.5) car.halfway = true;
  // Crossed the start/finish line when progress wraps from near the end to near 0,
  // and only after passing halfway — the grid starts behind the line.
  if (car.halfway && prev > race.centreline.length * 0.85 && car.progress < race.centreline.length * 0.15) {
    car.halfway = false;
    const lapMs = race.raceMs - car.lapStartMs;
    if (car.lap > 0 && lapMs > 8000) { // ignore the opening grid shuffle
      car.lastLapMs = lapMs;
      if (car.bestLapMs === null || lapMs < car.bestLapMs) car.bestLapMs = lapMs;
    }
    car.lap += 1;
    car.lapStartMs = race.raceMs;
    if (car === race.cars[0]) {
      race.message = car.lap > LAPS_TO_WIN ? 'FINISH!' : `LAP ${car.lap} / ${LAPS_TO_WIN}`;
      race.messageMs = 1600;
    }
    if (car.lap > LAPS_TO_WIN && !car.finished) {
      car.finished = true;
      car.finishMs = race.raceMs;
      race.finishedCars += 1;
    }
  }
  car.totalProgress = (Math.min(car.lap, LAPS_TO_WIN + 1) - 1) * race.centreline.length
    + (car.finished ? race.centreline.length : car.progress);
}

/** Rival AI: chase a point ahead on the centreline, with its own racing line. */
function rivalDrive(race, car, dt) {
  const near = nearestOnTrack(race.centreline, car.x, car.y, car.hint);
  const pts = race.centreline.points;
  const look = pts[(near.index + 26) % pts.length];
  // Each rival holds its own lateral line so they don't stack up.
  const wantX = look.x - Math.sin(look.angle) * car.lateral;
  const wantY = look.y + Math.cos(look.angle) * car.lateral;
  const wantAngle = Math.atan2(wantY - car.y, wantX - car.x);
  let diff = wantAngle - car.angle;
  while (diff > Math.PI) diff -= 2 * Math.PI;
  while (diff < -Math.PI) diff += 2 * Math.PI;
  // Rubber-band: a rival far behind the player gets a little extra pace.
  const player = race.cars[0];
  const behind = player.totalProgress - car.totalProgress;
  const boost = behind > 500 ? 1.07 : behind < -500 ? 0.96 : 1;
  const target = car.topSpeed * boost;
  return {
    throttle: car.speed < target,
    brake: Math.abs(diff) > 1.1 && car.speed > 170,
    steer: clamp(diff * 2.2, -1, 1),
    handbrake: false,
  };
}

/** Autopilot for the player car: same idea as the rivals, used by the demo and the screenshots. */
export function autopilotDrive(race) {
  return rivalDrive(race, { ...race.cars[0], topSpeed: 262, lateral: 0 }, 0);
}

export function startCountdown(race) {
  race.screen = SCREEN_COUNTDOWN;
  race.countdownMs = 3200;
  race.raceMs = 0;
  for (const car of race.cars) { car.lapStartMs = 0; car.lap = 1; }
}

export function finishRace(race) {
  race.screen = SCREEN_FINISH;
  const order = [...race.cars].sort((a, b) => (b.finished ? 1 : 0) - (a.finished ? 1 : 0) || b.totalProgress - a.totalProgress);
  // Finish times: cars that crossed get their time; the rest get their gap in laps.
  race.results = order.map((car, i) => ({
    place: i + 1,
    name: car.name,
    color: car.body,
    timeMs: car.finishMs,
    bestLapMs: car.bestLapMs,
    laps: Math.min(car.lap, LAPS_TO_WIN),
    you: car === race.cars[0],
  }));
}

export function playerPosition(race) {
  const order = [...race.cars].sort((a, b) => b.totalProgress - a.totalProgress);
  return order.indexOf(race.cars[0]) + 1;
}

/** Advance the race by dt seconds. `input` is the player's drive state. */
export function stepRace(race, dt, input) {
  if (race.screen === SCREEN_COUNTDOWN) {
    race.countdownMs -= dt * 1000;
    if (race.countdownMs <= 0) { race.screen = SCREEN_RACE; race.raceMs = 0; }
    return;
  }
  if (race.screen !== SCREEN_RACE) return;
  race.raceMs += dt * 1000;
  if (race.messageMs > 0) race.messageMs -= dt * 1000;

  const playerInput = race.autopilot ? autopilotDrive(race) : input;
  stepCar(race, race.cars[0], dt, playerInput);
  for (let i = 1; i < race.cars.length; i += 1) {
    stepCar(race, race.cars[i], dt, rivalDrive(race, race.cars[i], dt));
  }
  collideCars(race);
  for (const car of race.cars) {
    collideHazards(race, car);
    updateProgress(race, car, dt);
  }
  if (race.cars[0].finished && race.finishedCars >= 1) {
    // Let the player see the flag, then show the results once everyone is in
    // or 8 seconds after the player finished.
    if (race.finishedCars === race.cars.length || race.raceMs - (race.cars[0].finishMs || 0) > 8000) {
      finishRace(race);
    }
  }
}

export function formatTime(ms) {
  if (ms === null || ms === undefined) return '--:--.---';
  const m = Math.floor(ms / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  const t = Math.floor(ms % 1000);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(t).padStart(3, '0')}`;
}

export function formatSpeed(pxPerSec) {
  // Pixels per second -> a plausible km/h readout for a kart-scale circuit.
  return Math.round(Math.max(0, pxPerSec) * 0.9);
}
