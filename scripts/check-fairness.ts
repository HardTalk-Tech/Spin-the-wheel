// Run: npm run check:fairness
// Simulates many spins and checks fairness, landing accuracy, margins and motion limits.
import { createSpinPlan, EDGE_MARGIN, MAX_SPEED } from "../src/lib/spinPlan";
import { SEGMENT_COUNT, SEGMENT_DEG, mod360, segmentAtPointer } from "../src/lib/segments";

const N = Number(process.argv[2] ?? 60000);
const counts = new Array(SEGMENT_COUNT).fill(0);
let failures = 0;
let start = 0;
let minDur = Infinity, maxDur = 0, maxSpeedSeen = 0, minTurns = Infinity, maxTurns = 0;

for (let i = 0; i < N; i++) {
  const plan = createSpinPlan(start);
  counts[plan.segment.index]++;

  const end = plan.position(plan.durationMs + 1);
  const landed = segmentAtPointer(end);
  if (landed.index !== plan.segment.index) failures++;
  if (Math.abs(end - plan.endDeg) > 1e-6) failures++;

  // Distance from the nearest divider, as a fraction of a slice.
  const a = mod360(-end + SEGMENT_DEG / 2) % SEGMENT_DEG;
  const edge = Math.min(a, SEGMENT_DEG - a) / SEGMENT_DEG;
  if (edge < EDGE_MARGIN - 1e-9) failures++;

  // Continuity: sample at 30 fps and make sure no frame jumps more than the speed cap allows.
  if (i < 2000) {
    let prev = plan.position(0);
    for (let t = 1000 / 30; t <= plan.durationMs + 100; t += 1000 / 30) {
      const p = plan.position(t);
      if (Math.abs(p - prev) > MAX_SPEED / 30 + 1e-6) failures++;
      prev = p;
    }
  }

  minDur = Math.min(minDur, plan.durationMs);
  maxDur = Math.max(maxDur, plan.durationMs);
  maxSpeedSeen = Math.max(maxSpeedSeen, plan.peakSpeed);
  const turns = (plan.endDeg - plan.startDeg) / 360;
  minTurns = Math.min(minTurns, turns);
  maxTurns = Math.max(maxTurns, turns);
  start = mod360(end);
}

console.log(`spins: ${N}`);
counts.forEach((c, i) => {
  const pct = (100 * c) / N;
  console.log(`  slice ${i}: ${c}  (${pct.toFixed(2)}%, expected ${(100 / SEGMENT_COUNT).toFixed(2)}%)`);
});
const shots = counts[0] + counts[3];
console.log(`shots ${(100 * shots / N).toFixed(2)}%  soft drinks ${(100 * (N - shots) / N).toFixed(2)}%`);
console.log(`duration ${(minDur / 1000).toFixed(2)}–${(maxDur / 1000).toFixed(2)} s, turns ${minTurns.toFixed(1)}–${maxTurns.toFixed(1)}, peak ≤ ${maxSpeedSeen.toFixed(0)}°/s`);

// Chi-square goodness of fit, 5 degrees of freedom; 99.9% critical value = 20.52.
const expected = N / SEGMENT_COUNT;
const chi2 = counts.reduce((s, c) => s + (c - expected) ** 2 / expected, 0);
console.log(`chi² = ${chi2.toFixed(2)} (fail if > 20.52)`);

if (failures > 0 || chi2 > 20.52) {
  console.error(`FAILED: ${failures} landing/motion failures, chi²=${chi2.toFixed(2)}`);
  process.exit(1);
}
console.log("OK");

// Forced spins (operator shortcuts X / Z) must always land on the requested category.
for (const kind of ["shots", "soft"] as const) {
  let bad = 0;
  for (let i = 0; i < 5000; i++) {
    const p = createSpinPlan(Math.random() * 360, { kind });
    if (p.segment.kind !== kind || segmentAtPointer(p.position(p.durationMs + 1)).kind !== kind) bad++;
  }
  console.log(`forced ${kind}: ${bad === 0 ? "OK" : `${bad} FAILURES`}`);
  if (bad) process.exit(1);
}
