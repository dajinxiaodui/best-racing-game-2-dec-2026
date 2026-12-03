// The Ember Coast circuit: a closed loop built from a Catmull-Rom spline through
// hand-placed control points, sampled densely so the game can ask "where on the
// track is this car?" every frame. All world units are canvas pixels (960 x 600).
import { makeRng } from './rng.js';

export const WORLD = { width: 960, height: 600 };
export const TRACK_HALF_WIDTH = 34; // half the asphalt width
export const LAPS_TO_WIN = 3;

// Control points of the circuit, clockwise. A fast sweep along the top, a tight
// hairpin on the right, an S-curve at the bottom, and a long coast straight home.
const CONTROL = [
  { x: 150, y: 130 }, { x: 330, y: 95 }, { x: 540, y: 100 }, { x: 730, y: 120 },
  { x: 845, y: 185 }, { x: 860, y: 300 }, { x: 800, y: 385 }, { x: 690, y: 350 },
  { x: 620, y: 430 }, { x: 520, y: 500 }, { x: 380, y: 505 }, { x: 260, y: 460 },
  { x: 170, y: 480 }, { x: 105, y: 380 }, { x: 95, y: 250 },
];

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t;
  return {
    x: 0.5 * ((2 * p1.x) + (-p0.x + p2.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
    y: 0.5 * ((2 * p1.y) + (-p0.y + p2.y) * t + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3),
  };
}

/** Dense centreline samples: {x, y, angle, dist} where dist is metres along the loop. */
export function buildCentreline() {
  const pts = [];
  const n = CONTROL.length;
  const per = 24;
  for (let i = 0; i < n; i += 1) {
    const p0 = CONTROL[(i - 1 + n) % n], p1 = CONTROL[i], p2 = CONTROL[(i + 1) % n], p3 = CONTROL[(i + 2) % n];
    for (let s = 0; s < per; s += 1) pts.push(catmullRom(p0, p1, p2, p3, s / per));
  }
  // Cumulative distance + heading per sample.
  let dist = 0;
  for (let i = 0; i < pts.length; i += 1) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    const dx = b.x - a.x, dy = b.y - a.y;
    a.angle = Math.atan2(dy, dx);
    a.dist = dist;
    dist += Math.hypot(dx, dy);
  }
  return { points: pts, length: dist };
}

/** Nearest centreline sample to (x, y), with lateral offset (+ = left of travel). */
export function nearestOnTrack(centreline, x, y, hint = 0) {
  const pts = centreline.points;
  // Coarse scan from the hint, then refine around the best hit: cheap and exact
  // enough for lap logic, collisions and the racing line.
  let best = hint, bestD = Infinity;
  const step = 4;
  for (let i = 0; i < pts.length; i += step) {
    const dx = pts[i].x - x, dy = pts[i].y - y;
    const d = dx * dx + dy * dy;
    if (d < bestD) { bestD = d; best = i; }
  }
  for (let d = -step; d <= step; d += 1) {
    const i = (best + d + pts.length) % pts.length;
    const dx = pts[i].x - x, dy = pts[i].y - y;
    const dd = dx * dx + dy * dy;
    if (dd < bestD) { bestD = dd; best = i; }
  }
  const p = pts[best];
  const nx = Math.cos(p.angle), ny = Math.sin(p.angle);
  const lateral = (x - p.x) * -ny + (y - p.y) * nx; // + is left of travel direction
  return { index: best, dist: p.dist, angle: p.angle, lateral, gap: Math.sqrt(bestD) };
}

/** Oil slicks and tyre stacks, placed deterministically from the seed. */
export function buildHazards(seed) {
  const rng = makeRng(seed);
  const centreline = buildCentreline();
  const slicks = [];
  const stacks = [];
  // Five slicks, spread around the loop, never within 120px of the start line.
  const spots = [0.16, 0.30, 0.47, 0.63, 0.82];
  for (const f of spots) {
    const target = f * centreline.length;
    let bi = 0, bd = Infinity;
    centreline.points.forEach((p, i) => { const d = Math.abs(p.dist - target); if (d < bd) { bd = d; bi = i; } });
    const p = centreline.points[bi];
    const lat = (rng() - 0.5) * 30;
    const nx = Math.cos(p.angle), ny = Math.sin(p.angle);
    slicks.push({ x: p.x - ny * lat, y: p.y + nx * lat, r: 13 + rng() * 5 });
  }
  // Tyre stacks guard the outside of the two tightest corners.
  for (const f of [0.38, 0.58]) {
    const target = f * centreline.length;
    let bi = 0, bd = Infinity;
    centreline.points.forEach((p, i) => { const d = Math.abs(p.dist - target); if (d < bd) { bd = d; bi = i; } });
    const p = centreline.points[bi];
    const nx = Math.cos(p.angle), ny = Math.sin(p.angle);
    stacks.push({ x: p.x - ny * (TRACK_HALF_WIDTH + 12), y: p.y + nx * (TRACK_HALF_WIDTH + 12), r: 11 });
  }
  return { slicks, stacks };
}

/** Scenery that never affects driving: palm trees, stands, the sea along the top. */
export function buildScenery(seed) {
  const rng = makeRng(seed + 77);
  const centreline = buildCentreline();
  const trees = [];
  const stands = [];
  let tries = 0;
  while (trees.length < 46 && tries < 600) {
    tries += 1;
    const x = 20 + rng() * (WORLD.width - 40);
    const y = 20 + rng() * (WORLD.height - 40);
    const near = nearestOnTrack(centreline, x, y);
    if (near.gap < TRACK_HALF_WIDTH + 26) continue;
    if (y < 52) continue; // the sea strip stays clear
    trees.push({ x, y, r: 5 + rng() * 4, shade: 0.75 + rng() * 0.25 });
  }
  // Grandstand blocks beside the home straight (bottom) and the top sweep.
  stands.push({ x: 330, y: 545, w: 220, h: 26, label: 'EMBER COAST' });
  stands.push({ x: 620, y: 48, w: 180, h: 22, label: 'GRANDSTAND' });
  return { trees, stands };
}
