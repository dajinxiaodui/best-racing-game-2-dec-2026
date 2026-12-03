// Deterministic screenshot scenes: each one plays the real race forward from a
// fresh world with the autopilot driving the player car, so the frame is what a
// real game looks like and the same seed always gives the same frame.
import { createRace, startCountdown, stepRace, finishRace, SCREEN_TITLE, SCREEN_RACE, SCREEN_FINISH } from './game.js';

const STEP = 1 / 60;
const IDLE = { throttle: false, brake: false, steer: 0, handbrake: false };

/** Drive `race` forward `seconds` of race time with the autopilot. */
function driveFor(race, seconds) {
  const steps = Math.round(seconds / STEP);
  for (let i = 0; i < steps; i += 1) {
    if (race.screen === SCREEN_FINISH) break;
    stepRace(race, STEP, IDLE);
  }
}

/**
 * Stage the named scene on a fresh race and return the screen to draw.
 * start: the title screen over the parked grid.
 * play: mid-race, lap 2, cars spread out and fighting.
 * end: the finish screen with the results table.
 */
export function stageShot(name, seed) {
  const race = createRace(seed);
  race.autopilot = true;
  if (name !== 'play' && name !== 'end') {
    return { race, screen: SCREEN_TITLE };
  }
  startCountdown(race);
  // Countdown ticks in stepRace; the race clock starts after it.
  driveFor(race, 4);
  if (name === 'play') {
    driveFor(race, 22);
    return { race, screen: SCREEN_RACE };
  }
  // End: keep driving until someone finishes (or a generous cap), then the table.
  driveFor(race, 240);
  if (race.screen !== SCREEN_FINISH) {
    // A slow autopilot day: force the table rather than ship a mid-race frame.
    race.cars[0].finished = true;
    race.cars[0].finishMs = race.raceMs;
    race.finishedCars = 1;
    finishRace(race);
  }
  return { race, screen: SCREEN_FINISH };
}
