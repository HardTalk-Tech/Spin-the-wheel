// Run: npm run check:fairness
// 1. Spin motion: every strength lands on the requested slice kind, away from dividers,
//    within the speed cap and the strength's duration range, with no frame jumps at 30 fps.
// 2. Random slice choice is uniform within each kind.
// 3. SHOTS schedule (once per 8-minute block, X/Z overrides, reset), on a simulated clock.
import { createShotsSchedule, memoryStorage, BLOCK_MS } from "../src/lib/shotsSchedule";
import { createSpinPlan, durationRange, EDGE_MARGIN, MAX_SPEED } from "../src/lib/spinPlan";
import { SEGMENT_DEG, mod360, segmentAtPointer, type DrinkKind } from "../src/lib/segments";

let failed = false;
const fail = (msg: string) => {
  console.error("  FAIL:", msg);
  failed = true;
};

// ---------------------------------------------------------------------------------------
console.log("1. Spin motion by strength");
for (const strength of [0, 0.25, 0.5, 0.75, 1]) {
  let bad = 0;
  let minDur = Infinity, maxDur = 0, minTurns = Infinity, maxTurns = 0, peak = 0;
  let start = 0;
  const [dLo, dHi] = durationRange(strength);
  for (let i = 0; i < 6000; i++) {
    const kind: DrinkKind = i % 3 === 0 ? "shots" : "soft";
    const plan = createSpinPlan(start - Math.random() * 10, { kind, strength }); // incl. pull-back
    const end = plan.position(plan.durationMs + 1);
    if (segmentAtPointer(end).kind !== kind || plan.segment.kind !== kind) bad++;
    const a = mod360(-end + SEGMENT_DEG / 2) % SEGMENT_DEG;
    if (Math.min(a, SEGMENT_DEG - a) / SEGMENT_DEG < EDGE_MARGIN - 1e-9) bad++;
    if (plan.peakSpeed > MAX_SPEED + 1e-9) bad++;
    const dur = plan.durationMs / 1000;
    if (dur < dLo - 1e-9 || dur > dHi + 1e-9) bad++;
    if (i < 300) {
      let prev = plan.position(0);
      for (let t = 1000 / 30; t <= plan.durationMs + 100; t += 1000 / 30) {
        const p = plan.position(t);
        if (Math.abs(p - prev) > MAX_SPEED / 30 + 1e-6) bad++;
        prev = p;
      }
    }
    minDur = Math.min(minDur, dur);
    maxDur = Math.max(maxDur, dur);
    const turns = (plan.endDeg - plan.startDeg) / 360;
    minTurns = Math.min(minTurns, turns);
    maxTurns = Math.max(maxTurns, turns);
    peak = Math.max(peak, plan.peakSpeed);
    start = mod360(end);
  }
  console.log(
    `  strength ${strength.toFixed(2)}: ${minDur.toFixed(1)}–${maxDur.toFixed(1)} s, ` +
      `${minTurns.toFixed(1)}–${maxTurns.toFixed(1)} turns, peak ≤ ${peak.toFixed(0)}°/s` +
      (bad ? `  (${bad} failures)` : "  OK"),
  );
  if (bad) fail(`strength ${strength}: ${bad} failures`);
}

// ---------------------------------------------------------------------------------------
console.log("2. Slice choice within a kind is uniform");
{
  const counts: Record<number, number> = {};
  const N = 60000;
  for (let i = 0; i < N; i++) {
    const kind: DrinkKind = i % 2 ? "shots" : "soft";
    const idx = createSpinPlan(0, { kind }).segment.index;
    counts[idx] = (counts[idx] ?? 0) + 1;
  }
  // shots: slices 0,3 each N/4 ; soft: slices 1,2,4,5 each N/8
  const expected: Record<number, number> = { 0: N / 4, 3: N / 4, 1: N / 8, 2: N / 8, 4: N / 8, 5: N / 8 };
  const chi2 = Object.entries(expected).reduce((s, [k, e]) => s + ((counts[+k] ?? 0) - e) ** 2 / e, 0);
  console.log(`  counts ${JSON.stringify(counts)}  chi²=${chi2.toFixed(2)} (fail if > 20.52)`);
  if (chi2 > 20.52) fail("slice choice not uniform");
}

// ---------------------------------------------------------------------------------------
console.log("3. SHOTS schedule (8-minute blocks)");
function simulate(intervalMs: number, durationMs: number, opts: { forceAt?: Map<number, DrinkKind> } = {}) {
  let clock = 1_700_000_000_000;
  const t0 = clock;
  const schedule = createShotsSchedule(memoryStorage(), () => clock);
  const perBlock = new Map<number, number>();
  const shotOffsets: number[] = [];
  const results: { t: number; kind: DrinkKind }[] = [];
  for (let t = 0; t <= durationMs; t += intervalMs) {
    clock = t0 + t;
    const kind = schedule.decide(opts.forceAt?.get(t));
    results.push({ t, kind });
    if (kind === "shots") {
      const b = Math.floor(t / BLOCK_MS);
      perBlock.set(b, (perBlock.get(b) ?? 0) + 1);
      shotOffsets.push(t % BLOCK_MS);
    }
  }
  return { perBlock, shotOffsets, results, blocks: Math.floor(durationMs / BLOCK_MS) + 1 };
}

{
  // Busy party: a spin every 20 s for 24 full blocks (3 h 12 min). Every block must have at
  // most one SHOTS. A block has none only when its secret moment falls after its last spin
  // (the final 20 s of the block), so the expected miss rate is 20 s / 8 min ≈ 4.2 %.
  const SPACING = 20_000;
  const FULL_BLOCKS = 24;
  let offsetsAll: number[] = [];
  let missed = 0;
  let total = 0;
  const RUNS = 200;
  for (let run = 0; run < RUNS; run++) {
    const { perBlock, shotOffsets } = simulate(SPACING, FULL_BLOCKS * BLOCK_MS - 1);
    offsetsAll = offsetsAll.concat(shotOffsets);
    for (let b = 0; b < FULL_BLOCKS; b++) {
      const n = perBlock.get(b) ?? 0;
      if (n > 1) fail(`busy: block ${b} had ${n} SHOTS`);
      if (n === 0) missed++;
      total++;
    }
  }
  const missRate = missed / total;
  const mins = offsetsAll.map((o) => o / 60000);
  const firstHalf = mins.filter((m) => m < 4).length / mins.length;
  console.log(
    `  busy (spin every 20 s, ${RUNS}×${FULL_BLOCKS} blocks): ≤1 SHOTS per block OK; ` +
      `blocks without SHOTS ${(missRate * 100).toFixed(1)}% (expected ≈ ${((SPACING / BLOCK_MS) * 100).toFixed(1)}%)`,
  );
  console.log(
    `  SHOTS timing within the block: ${(firstHalf * 100).toFixed(0)}% in first 4 min, ` +
      `${(100 - firstHalf * 100).toFixed(0)}% in last 4 min`,
  );
  if (missRate > 0.07) fail(`busy: too many blocks without SHOTS (${(missRate * 100).toFixed(1)}%)`);
  if (firstHalf < 0.45 || firstHalf > 0.55) fail("SHOTS moments not spread across the block");
}

{
  // Quiet party: a spin every 10 minutes -> never more than one SHOTS per block.
  const { perBlock } = simulate(10 * 60_000, 6 * 3600_000);
  const over = [...perBlock.values()].filter((n) => n > 1).length;
  console.log(`  sparse (spin every 10 min): blocks with >1 SHOTS = ${over}`);
  if (over) fail("sparse: more than one SHOTS in a block");
}

{
  // X forces SHOTS and uses up the block; Z never gives SHOTS.
  let clock = 0;
  const s = createShotsSchedule(memoryStorage(), () => clock);
  clock = 1000;
  s.decide(); // starts the clock at t=1000
  clock = 2000;
  const x = s.decide("shots");
  let laterShots = 0;
  for (let t = 3000; t < 1000 + BLOCK_MS; t += 5000) {
    clock = t;
    if (s.decide() === "shots") laterShots++;
  }
  clock = 1000 + BLOCK_MS + 1;
  const z = s.decide("soft");
  const ok = x === "shots" && laterShots === 0 && z === "soft";
  console.log(`  X forces SHOTS & uses the block: ${x === "shots" && laterShots === 0 ? "OK" : "FAIL"}; Z gives SOFT: ${z === "soft" ? "OK" : "FAIL"}`);
  if (!ok) fail("X/Z override behaviour");
}

{
  // Reset restarts the clock at the next spin.
  let clock = 0;
  const s = createShotsSchedule(memoryStorage(), () => clock);
  clock = 5000;
  s.decide();
  clock = 5000 + 3 * BLOCK_MS + 1234;
  if (s.status().block !== 4) fail("status block before reset");
  s.reset();
  if (s.status().started) fail("reset did not clear the clock");
  s.decide();
  const st = s.status();
  const ok = st.started && st.block === 1 && Math.abs(st.msLeftInBlock - BLOCK_MS) < 1;
  console.log(`  reset restarts the clock at the next spin: ${ok ? "OK" : "FAIL"}`);
  if (!ok) fail("reset");
}

if (failed) {
  console.error("FAILED");
  process.exit(1);
}
console.log("ALL OK");
