// Builds the rotating wheel layers once at start-up: the wheel art + slice labels (drawn
// with the real web font), plus a ladder of copies with increasing rotational motion blur.
// Each frame the stage shows the blur level matching how far the wheel actually moved
// during that frame (like a camera shutter), so fast spins look continuous on a 30 Hz
// display instead of strobing or ghosting.

/** Blur amount (degrees of arc) of each layer; level 0 is the sharp wheel. */
export const BLUR_LEVELS = [0, 2.5, 5, 8, 12];

/** Source-art coordinate space of Wheel_with_drinks.png. */
const ART = 4096;

export interface Label {
  lines: string[];
  x: number; // centre, art px
  y: number; // first baseline centre, art px
  color: string;
  size: number; // art px
}

const SHOTS = "#d6202b";
const SOFT = "#1f7a3a";

// Positions measured from the drink bounding boxes in 03_Parts/Drinks_layer.png.
export const LABELS: Label[] = [
  { lines: ["SHOTS"], x: 2048, y: 1236, color: SHOTS, size: 132 },
  { lines: ["SOFT", "DRINKS"], x: 3148, y: 1712, color: SOFT, size: 108 },
  { lines: ["SOFT", "DRINKS"], x: 3164, y: 3024, color: SOFT, size: 108 },
  { lines: ["SHOTS"], x: 2048, y: 3436, color: SHOTS, size: 132 },
  { lines: ["SOFT", "DRINKS"], x: 932, y: 3024, color: SOFT, size: 108 },
  { lines: ["SOFT", "DRINKS"], x: 948, y: 1712, color: SOFT, size: 108 },
];

// v2 wheel (SHOTS / TRY AGAIN alternating, see build-assets.mjs). SHOTS labels sit under the
// glass like v1's top one; TRY AGAIN slices have no picture, so their label is centred on the
// slice (≈1250 art px from the hub along the slice's centre line).
export const LABELS_V2: Label[] = [
  { lines: ["SHOTS"], x: 2048, y: 1236, color: SHOTS, size: 132 },
  { lines: ["TRY", "AGAIN"], x: 3130, y: 1365, color: SOFT, size: 124 },
  { lines: ["SHOTS"], x: 3174, y: 2930, color: SHOTS, size: 132 },
  { lines: ["TRY", "AGAIN"], x: 2048, y: 3240, color: SOFT, size: 124 },
  { lines: ["SHOTS"], x: 938, y: 2930, color: SHOTS, size: 132 },
  { lines: ["TRY", "AGAIN"], x: 966, y: 1365, color: SOFT, size: 124 },
];

export interface WheelLayers {
  /** One canvas per entry of BLUR_LEVELS, sharp first. */
  levels: HTMLCanvasElement[];
}

function makeCanvas(size: number) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const ctx = c.getContext("2d");
  if (!ctx) throw new Error("2D canvas not available");
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  return [c, ctx] as const;
}

function drawLabels(ctx: CanvasRenderingContext2D, size: number, fontFamily: string, labels: Label[]) {
  const k = size / ART;
  ctx.save();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineJoin = "round";
  for (const l of labels) {
    const px = l.size * k;
    ctx.font = `900 ${px}px ${fontFamily}`;
    l.lines.forEach((line, i) => {
      const x = l.x * k;
      const y = (l.y + i * l.size * 1.02) * k;
      // Soft drop shadow, white keyline, then coloured fill (like the reference).
      ctx.shadowColor = "rgba(60, 30, 0, 0.35)";
      ctx.shadowBlur = px * 0.12;
      ctx.shadowOffsetY = px * 0.05;
      ctx.lineWidth = px * 0.16;
      ctx.strokeStyle = "rgba(255, 255, 255, 0.95)";
      ctx.strokeText(line, x, y);
      ctx.shadowColor = "transparent";
      ctx.fillStyle = l.color;
      ctx.fillText(line, x, y);
    });
  }
  ctx.restore();
}

/** Draw `src` rotated by `deg` about the canvas centre. */
function drawRotated(ctx: CanvasRenderingContext2D, src: CanvasImageSource, size: number, deg: number) {
  ctx.save();
  ctx.translate(size / 2, size / 2);
  ctx.rotate((deg * Math.PI) / 180);
  ctx.drawImage(src, -size / 2, -size / 2, size, size);
  ctx.restore();
}

/**
 * Rotational box blur over `spreadDeg`, by repeated doubling: each pass averages the
 * image with a copy rotated by twice the previous step, giving 2^passes evenly spaced
 * copies with only `passes` draws (and little 8-bit rounding error).
 */
function rotationalBlur(src: HTMLCanvasElement, size: number, spreadDeg: number) {
  // Enough copies that neighbouring copies are ≤ 0.1° apart (~1 px at the rim: no banding).
  const passes = Math.max(2, Math.ceil(Math.log2(spreadDeg / 0.1)));
  const copies = 2 ** passes;
  const step = spreadDeg / copies;
  let [a, actx] = makeCanvas(size);
  let [b, bctx] = makeCanvas(size);
  actx.drawImage(src, 0, 0);
  for (let p = 0; p < passes; p++) {
    bctx.clearRect(0, 0, size, size);
    bctx.globalAlpha = 1;
    bctx.drawImage(a, 0, 0);
    bctx.globalAlpha = 0.5;
    drawRotated(bctx, a, size, step * 2 ** p);
    [a, b] = [b, a];
    [actx, bctx] = [bctx, actx];
  }
  // Copies span 0..(copies-1)·step; rotate back so the blur is centred.
  const [out, octx] = makeCanvas(size);
  drawRotated(octx, a, size, -((copies - 1) * step) / 2);
  return out;
}

export async function buildWheelLayers(
  wheel: HTMLImageElement,
  fontFamily: string,
  size = 1280,
  labels: Label[] = LABELS,
): Promise<WheelLayers> {
  await document.fonts.load(`900 64px ${fontFamily}`);
  const [sharp, ctx] = makeCanvas(size);
  ctx.drawImage(wheel, 0, 0, size, size);
  drawLabels(ctx, size, fontFamily, labels);
  const levels = BLUR_LEVELS.map((deg) => (deg === 0 ? sharp : rotationalBlur(sharp, size, deg)));
  return { levels };
}
