// Entry point: input, the animation loop, sounds, and the ?shot= screenshot mode.
import { createRace, startCountdown, stepRace, SCREEN_TITLE, SCREEN_COUNTDOWN, SCREEN_RACE, SCREEN_PAUSED, SCREEN_FINISH } from './game.js';
import { LAPS_TO_WIN } from './track.js';
import { draw } from './render.js';
import { createAudio } from './audio.js';
import { stageShot } from './shots.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const params = new URLSearchParams(window.location.search);
const seed = Number(params.get('seed') || '1') || 1;
const shotName = params.get('shot');
const audio = createAudio();

let race;
let shotRace = null;
if (shotName) {
  // Screenshot mode: stage a deterministic scene and draw it once.
  const staged = stageShot(shotName, seed);
  shotRace = staged.race;
  shotRace.screen = staged.screen;
  draw(ctx, shotRace);
  document.title = `shot:${shotName}`;
} else {
  race = createRace(seed);
  // Debug hook for headless play-tests: read lap, position and screen live.
  window.__race = race;
  bindInput();
  requestAnimationFrame(loop);
}

const keys = new Set();
let lastLapSeen = 1;
let lastCountdownSecond = 4;
let finishPlayed = false;

function bindInput() {
  const down = (e) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) e.preventDefault();
    audio.unlock();
    keys.add(e.key.toLowerCase());
    if (e.key === 'Enter' && race.screen === SCREEN_TITLE) startCountdown(race);
    if (e.key.toLowerCase() === 'p' && (race.screen === SCREEN_RACE || race.screen === SCREEN_PAUSED)) {
      race.screen = race.screen === SCREEN_RACE ? SCREEN_PAUSED : SCREEN_RACE;
    }
    if (e.key.toLowerCase() === 'r') {
      const keepMuted = race.muted;
      const keepAuto = race.autopilot;
      race = createRace(seed);
      race.muted = keepMuted;
      race.autopilot = keepAuto;
      lastLapSeen = 1;
      lastCountdownSecond = 4;
      finishPlayed = false;
    }
    if (e.key.toLowerCase() === 'm') {
      race.muted = !race.muted;
      audio.setMuted(race.muted);
    }
    if (e.key.toLowerCase() === 'o') race.autopilot = !race.autopilot;
  };
  const up = (e) => keys.delete(e.key.toLowerCase());
  window.addEventListener('keydown', down);
  window.addEventListener('keyup', up);
  canvas.addEventListener('click', () => {
    audio.unlock();
    if (race.screen === SCREEN_TITLE) startCountdown(race);
  });
  window.addEventListener('blur', () => keys.clear());
}

function readInput() {
  return {
    throttle: keys.has('arrowup') || keys.has('w'),
    brake: keys.has('arrowdown') || keys.has('s'),
    steer: (keys.has('arrowleft') || keys.has('a') ? -1 : 0) + (keys.has('arrowright') || keys.has('d') ? 1 : 0),
    handbrake: keys.has(' '),
  };
}

let last = performance.now();
function loop(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  const player = race.cars[0];
  if (race.screen === SCREEN_COUNTDOWN) {
    const sec = Math.ceil(race.countdownMs / 1000);
    if (sec !== lastCountdownSecond) {
      lastCountdownSecond = sec;
      audio.countdown(sec <= 1);
    }
  }
  if (race.screen === SCREEN_RACE) {
    if (player.lap !== lastLapSeen) {
      lastLapSeen = player.lap;
      if (player.lap <= LAPS_TO_WIN) audio.lap();
    }
    audio.update(player.speed, player.offTrack, player.spin > 0, true);
  } else {
    audio.update(0, false, false, false);
  }
  stepRace(race, dt, readInput());
  if (race.screen === SCREEN_FINISH && race.results && !finishPlayed) {
    finishPlayed = true;
    audio.finish();
  }
  draw(ctx, race);
  requestAnimationFrame(loop);
}
