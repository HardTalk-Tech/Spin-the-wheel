// Builds one spin as a pure function of time: position(t) -> wheel rotation in degrees.
//
// Physically based motion of a hand-spun prize wheel (9–16 s depending on throw strength):
//   1. flick    – a quick hand throw brings the wheel to full speed in ~0.3 s:
//                    v = v0 · sin²(π/2 · u)
//   2. coasting – released at full speed, then slowed by friction (bearing + flapper,
//                 constant) with a little air drag (∝ v²):
//                    dv/dt = −(a + c·v²)
//                 Closed-form solution:  v(t) = √(a/c) · tan(θ0 − k·t),  θ0 = atan(r), k = √(ac)
//                 Friction dominates (small r), so speed falls away gradually and almost
//                 evenly – a touch quicker while fast – and the wheel settles to a natural
//                 stop: no sudden braking, no slow-motion crawl.
//
// The result is decided first (secure random slice + random landing point inside it),
// then the release speed v0 is solved so the wheel stops exactly there.
import { randomInt, randomRange } from "./random";
import { SEGMENTS, SEGMENT_COUNT, SEGMENT_DEG, mod360, type DrinkKind, type Segment } from "./segments";

/** Landing point stays this far (fraction of a slice) away from either divider. */
export const EDGE_MARGIN = 0.12;
/**
 * Peak speed cap. At 30 Hz the wheel then moves ≤ 16° per frame – about a quarter of a
 * 60° slice – so the eye reads the motion as clearly forward (no wagon-wheel flicker or
 * apparent reversal) and motion blur can join the frames up. ~1.3 rev/s is also a
 * realistic hand spin for a large prize wheel.
 */
export const MAX_SPEED = 480;

/**
 * Spin strength 0..1 (from how long Space is held) maps to how hard the wheel is thrown:
 *   gentle (0): ~260°/s release speed, ~9 s spin
 *   full   (1): ~470°/s (cap 480), ~16 s spin, more turns
 */
export const GENTLE = { speed: 260, duration: 9 };
export const FULL = { speed: 470, duration: 16 };
export const DEFAULT_STRENGTH = 0.5;
/** Width of the release-speed window used to snap the stop onto the chosen slice. */
const SPEED_WINDOW = 140;

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Expected duration range (s) for a strength – used by tests. */
export function durationRange(strength: number): [number, number] {
  const d = lerp(GENTLE.duration, FULL.duration, Math.min(1, Math.max(0, strength)));
  return [d - 0.4, d + 0.4];
}

export interface SpinPlan {
  segment: Segment;
  startDeg: number;
  endDeg: number;
  durationMs: number;
  peakSpeed: number;
  /** Rotation in degrees at elapsed time t (ms). Clamped to the plan's ends. */
  position(tMs: number): number;
  /** Angular speed in deg/s at elapsed time t (ms), always ≥ 0 (used for blur). */
  speed(tMs: number): number;
}

export interface SpinOptions {
  /** Force the winning slice (tests only). */
  segmentIndex?: number;
  /**
   * Force the result category (operator shortcut). One of that category's slices is picked
   * at random; the motion is generated exactly like a normal spin.
   */
  kind?: DrinkKind;
  /** How hard the wheel is thrown, 0 (gentle tap) .. 1 (full charge). Default 0.5. */
  strength?: number;
  /** The wheel's slices (default: the v1 wheel). */
  segments?: Segment[];
}

function pickSegment(opts: SpinOptions): Segment {
  const segments = opts.segments ?? SEGMENTS;
  if (opts.segmentIndex !== undefined) return segments[opts.segmentIndex];
  if (opts.kind) {
    const pool = segments.filter((s) => s.kind === opts.kind);
    if (pool.length === 0) throw new Error(`createSpinPlan: no "${opts.kind}" slice on this wheel`);
    return pool[randomInt(pool.length)];
  }
  return segments[randomInt(SEGMENT_COUNT)];
}

export function createSpinPlan(startDeg: number, opts: SpinOptions = {}): SpinPlan {
  const segment = pickSegment(opts);

  // Random landing point inside the slice, away from the dividers.
  const half = SEGMENT_DEG / 2;
  const offset = randomRange(-half + EDGE_MARGIN * SEGMENT_DEG, half - EDGE_MARGIN * SEGMENT_DEG);
  // Wheel-frame angle that must end under the pointer -> required rotation (mod 360).
  const restMod = mod360(-(segment.centerDeg + offset));

  const strength = Math.min(1, Math.max(0, opts.strength ?? DEFAULT_STRENGTH));

  // Timing (seconds): stronger throws spin longer.
  const [dMin, dMax] = durationRange(strength);
  const total = randomRange(dMin, dMax);
  const ta = randomRange(0.25, 0.38); // hand flick
  const td = total - ta; // coasting

  // r = air drag vs friction at release (v0·√(c/a)). Deceleration at release is (1 + r²)×
  // the deceleration at the end. r ≈ 0.9–1.5 → speed falls almost evenly, slightly faster
  // at first, like a real prize wheel.
  const r = randomRange(0.9, 1.5);
  const theta0 = Math.atan(r);
  const k = theta0 / td;
  // Coasting distance = v0 · td · f(r)
  const f = Math.log(1 + r * r) / (2 * r * theta0);

  // Distance covered for a given release speed (push + coast).
  const distPerSpeed = ta / 2 + td * f;

  // Release speed from strength (small natural variation), then snap the stop point to the
  // chosen slice within a window around it (always ≥ SPEED_WINDOW wide so a slice fits).
  const nominalSpeed = lerp(GENTLE.speed, FULL.speed, strength) + randomRange(-10, 10);
  const maxSpeed = Math.min(nominalSpeed + SPEED_WINDOW / 2, MAX_SPEED);
  const minSpeed = Math.min(nominalSpeed - SPEED_WINDOW / 2, MAX_SPEED - SPEED_WINDOW);
  const nominalEnd = startDeg + nominalSpeed * distPerSpeed;
  let endDeg = startDeg + restMod - mod360(startDeg) + 360 * Math.round((nominalEnd - startDeg) / 360);
  const speedFor = (end: number) => (end - startDeg) / distPerSpeed;
  while (speedFor(endDeg) > maxSpeed) endDeg -= 360;
  while (speedFor(endDeg) < minSpeed) endDeg += 360;
  const v0 = speedFor(endDeg);

  // Drag coefficient for this v0 (deg⁻¹): c = θ0·r / (v0·td)
  const c = (theta0 * r) / (v0 * td);
  const cosTheta0 = Math.cos(theta0);

  const t1 = ta;
  const t2 = ta + td;
  const p1 = startDeg + (v0 * ta) / 2;

  function position(tMs: number): number {
    const t = tMs / 1000;
    if (t <= 0) return startDeg;
    if (t < t1) {
      const u = t / ta;
      // ∫ sin²(πu/2) du = u/2 − sin(πu)/(2π)
      return startDeg + v0 * ta * (u / 2 - Math.sin(Math.PI * u) / (2 * Math.PI));
    }
    if (t < t2) {
      const s = t - t1;
      return p1 + Math.log(Math.cos(theta0 - k * s) / cosTheta0) / c;
    }
    return endDeg;
  }

  function speed(tMs: number): number {
    const t = tMs / 1000;
    if (t <= 0 || t >= t2) return 0;
    if (t < t1) {
      const sn = Math.sin((Math.PI / 2) * (t / ta));
      return v0 * sn * sn;
    }
    return (v0 / r) * Math.tan(theta0 - k * (t - t1));
  }

  return {
    segment,
    startDeg,
    endDeg,
    durationMs: t2 * 1000,
    peakSpeed: v0,
    position,
    speed,
  };
}
