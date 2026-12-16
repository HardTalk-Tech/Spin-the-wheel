// Six slices as drawn in Wheel_with_drinks.png. Angles are measured clockwise
// from 12 o'clock in the wheel's own (unrotated) frame. Dividers sit at 30° + n·60°.
export type DrinkKind = "shots" | "soft" | "tryagain";

export interface Segment {
  index: number;
  kind: DrinkKind;
  centerDeg: number;
}

export const SEGMENT_COUNT = 6;
export const SEGMENT_DEG = 360 / SEGMENT_COUNT;

const makeSegments = (kinds: DrinkKind[]): Segment[] =>
  kinds.map((kind, index) => ({ index, kind, centerDeg: index * SEGMENT_DEG }));

/** v1 wheel: SHOTS at top and bottom, SOFT DRINKS on the four side slices. */
export const SEGMENTS: Segment[] = makeSegments(["shots", "soft", "soft", "shots", "soft", "soft"]);

/** v2 wheel: SHOTS and TRY AGAIN alternating. */
export const SEGMENTS_V2: Segment[] = makeSegments(["shots", "tryagain", "shots", "tryagain", "shots", "tryagain"]);

export const RESULT_INFO: Record<
  DrinkKind,
  { title: string; image: string | null; color: string }
> = {
  shots: { title: "SHOTS!", image: "/assets/shot.webp", color: "#d6202b" },
  soft: { title: "SOFT DRINKS!", image: "/assets/cola.webp", color: "#1f7a3a" },
  tryagain: { title: "TRY AGAIN!", image: null, color: "#1f7a3a" },
};

/** Normalise any angle into [0, 360). */
export const mod360 = (deg: number) => ((deg % 360) + 360) % 360;

/** Which slice sits under the 12 o'clock pointer for a given wheel rotation (deg, clockwise). */
export function segmentAtPointer(rotationDeg: number, segments: Segment[] = SEGMENTS): Segment {
  // A wheel-frame angle `a` is under the pointer when a + rotation ≡ 0.
  const a = mod360(-rotationDeg + SEGMENT_DEG / 2);
  return segments[Math.floor(a / SEGMENT_DEG) % SEGMENT_COUNT];
}

/** Index of the divider "bucket" the pointer is in; changes by 1 each time a divider passes. */
export const dividerBucket = (rotationDeg: number) =>
  Math.floor((rotationDeg - SEGMENT_DEG / 2) / SEGMENT_DEG);
