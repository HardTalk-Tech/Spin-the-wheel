// Run: npm run check:fairness
// 1. Spin motion: every strength lands on the requested slice kind, away from dividers,
//    within the speed cap and the strength's duration range, with no frame jumps at 30 fps.
// 2. Random slice choice is uniform within each kind.
// 3. SHOTS schedule (once per 8-minute block, X/Z overrides, reset), on a simulated clock.
// 4. v2 (/v2): spins land on the requested kind; exactly 3 SHOTS per 10 spins at uniform
//    positions; X/Z overrides and their edge cases; reset.
import { createShotsSchedule, memoryStorage, BLOCK_MS } from "../src/lib/shotsSchedule";
import { createSpinPlan, durationRange, EDGE_MARGIN, MAX_SPEED } from "../src/lib/spinPlan";
import { SEGMENTS_V2, SEGMENT_DEG, mod360, segmentAtPointer, type DrinkKind } from "../src/lib/segments";
import { BLOCK_SPINS, SHOTS_PER_BLOCK, createTenSpinSchedule } from "../src/lib/tenSpinSchedule";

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

// ---------------------------------------------------------------------------------------
console.log("4. v2 wheel: SHOTS / TRY AGAIN, 3 per 10 spins");
{
  // Motion lands on the requested kind of the v2 wheel, away from dividers.
  let bad = 0;
  const counts: Record<number, number> = {};
  let start = 0;
  const N = 30000;
  for (let i = 0; i < N; i++) {
    const kind: DrinkKind = i % 2 ? "shots" : "tryagain";
    const plan = createSpinPlan(start, { kind, strength: (i % 11) / 10, segments: SEGMENTS_V2 });
    const end = plan.position(plan.durationMs + 1);
    if (segmentAtPointer(end, SEGMENTS_V2).kind !== kind || plan.segment.kind !== kind) bad++;
    const a = mod360(-end + SEGMENT_DEG / 2) % SEGMENT_DEG;
    if (Math.min(a, SEGMENT_DEG - a) / SEGMENT_DEG < EDGE_MARGIN - 1e-9) bad++;
    counts[plan.segment.index] = (counts[plan.segment.index] ?? 0) + 1;
    start = mod360(end);
  }
  const chi2 = [0, 1, 2, 3, 4, 5].reduce((s, k) => s + ((counts[k] ?? 0) - N / 6) ** 2 / (N / 6), 0);
  console.log(`  lands on requested kind: ${bad ? `${bad} failures` : "OK"}; slices ${JSON.stringify(counts)} chi²=${chi2.toFixed(2)} (fail if > 20.52)`);
  if (bad) fail(`v2 motion: ${bad} failures`);
  if (chi2 > 20.52) fail("v2 slice choice not uniform");
}

{
  // Exactly 3 SHOTS in every block of 10, each position SHOTS 30% of the time.
  const s = createTenSpinSchedule();
  const BLOCKS = 100_000;
  const perPos = new Array(BLOCK_SPINS).fill(0);
  let badBlocks = 0;
  for (let b = 0; b < BLOCKS; b++) {
    let n = 0;
    for (let i = 0; i < BLOCK_SPINS; i++) {
      if (s.decide() === "shots") {
        n++;
        perPos[i]++;
      }
    }
    if (n !== SHOTS_PER_BLOCK) badBlocks++;
  }
  const rates = perPos.map((c) => c / BLOCKS);
  const worst = Math.max(...rates.map((r) => Math.abs(r - SHOTS_PER_BLOCK / BLOCK_SPINS)));
  console.log(`  ${BLOCKS} blocks: blocks without exactly 3 SHOTS = ${badBlocks}`);
  console.log(`  SHOTS rate by spin position: ${rates.map((r) => (r * 100).toFixed(1)).join(" ")} %`);
  if (badBlocks) fail(`v2: ${badBlocks} blocks without exactly 3 SHOTS`);
  if (worst > 0.006) fail("v2: SHOTS positions not uniform");
}

{
  // X counts as a spin and uses one owed SHOTS: the block still ends with exactly 3, unless
  // all 3 had already come up before X (then X is a 4th, by design).
  let bad = 0;
  for (let run = 0; run < 2000; run++) {
    const s = createTenSpinSchedule();
    const at = run % BLOCK_SPINS;
    let n = 0;
    let expected = 3;
    for (let i = 0; i < BLOCK_SPINS; i++) {
      if (i === at && s.status().shotsLeft === 0) expected = 4;
      if (s.decide(i === at ? "shots" : undefined) === "shots") n++;
    }
    if (n !== expected) bad++;
  }
  // X past the cap still gives SHOTS (4 in the block); next block is fresh.
  const s = createTenSpinSchedule();
  const kinds: DrinkKind[] = [];
  for (let i = 0; i < 4; i++) kinds.push(s.decide("shots"));
  for (let i = 4; i < BLOCK_SPINS; i++) kinds.push(s.decide());
  const overOk = kinds.every((k, i) => (i < 4 ? k === "shots" : k === "tryagain"));
  let next = 0;
  for (let i = 0; i < BLOCK_SPINS; i++) if (s.decide() === "shots") next++;
  console.log(`  X counts in the block (3, or 4 if past the cap): ${bad ? "FAIL" : "OK"}; X past the cap gives SHOTS: ${overOk ? "OK" : "FAIL"}; next block 3: ${next === 3 ? "OK" : "FAIL"}`);
  if (bad || !overOk || next !== 3) fail("v2 X override");
}

{
  // Z counts as a spin; while SHOTS still fit, the block still ends with 3.
  let bad = 0;
  for (let run = 0; run < 2000; run++) {
    const s = createTenSpinSchedule();
    let n = 0;
    for (let i = 0; i < BLOCK_SPINS; i++) if (s.decide(i < 7 ? "tryagain" : undefined) === "shots") n++;
    if (n !== 3) bad++;
  }
  // Z when spins left = SHOTS left: TRY AGAIN anyway, the extra SHOTS is dropped.
  const s = createTenSpinSchedule();
  const kinds: DrinkKind[] = [];
  for (let i = 0; i < 8; i++) kinds.push(s.decide("tryagain")); // 2 spins left, 3 owed -> 2 kept
  kinds.push(s.decide("tryagain")); // 1 spin left, 1 kept
  kinds.push(s.decide());
  const dropOk = kinds.slice(0, 9).every((k) => k === "tryagain") && kinds[9] === "shots";
  console.log(`  Z counts in the block (still 3): ${bad ? "FAIL" : "OK"}; Z with no room gives TRY AGAIN, extra SHOTS dropped: ${dropOk ? "OK" : "FAIL"}`);
  if (bad || !dropOk) fail("v2 Z override");
}

{
  // Reset starts a fresh block.
  const s = createTenSpinSchedule();
  for (let i = 0; i < 13; i++) s.decide();
  const before = s.status();
  s.reset();
  const st = s.status();
  const ok = before.block === 2 && before.spinsDone === 3 && st.block === 1 && st.spinsDone === 0 && st.shotsLeft === 3;
  console.log(`  status and reset: ${ok ? "OK" : "FAIL"}`);
  if (!ok) fail("v2 reset");
}

if (failed) {
  console.error("FAILED");
  process.exit(1);
}
console.log("ALL OK");
