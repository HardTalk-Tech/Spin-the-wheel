// Converts the source artwork in ../HardTalk_Christmas into display-sized WebP files
// in public/assets. Sized for a 1920x1080 stage (with headroom for crisp scaling).
// Skips files that are already newer than their source.
import sharp from "sharp";
import { mkdir, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const SRC = path.resolve(root, "..", "HardTalk_Christmas");
const OUT = path.join(root, "public", "assets");

const jobs = [
  // Room with Santa and elves, no wheel.
  { src: "04_Christmas/Party_background_4K.png", out: "background.webp", width: 1920, height: 1080, quality: 88 },
  { src: "03_Parts/Ruby_pointer.png", out: "pointer.webp", height: 300, quality: 92 },
  { src: "03_Parts/Cola.png", out: "cola.webp", height: 1000, quality: 90 },
];

const SCRIPT = fileURLToPath(import.meta.url);

/** True if `out` must be rebuilt: missing, or older than any source or this script. */
async function needsBuild(out, ...srcs) {
  if (process.argv.includes("--force")) return true;
  try {
    const o = await stat(out);
    for (const s of [...srcs, SCRIPT]) if ((await stat(s)).mtimeMs > o.mtimeMs) return true;
    return false;
  } catch {
    return true;
  }
}

async function isFresh(src, out) {
  try {
    const [s, o] = await Promise.all([stat(src), stat(out)]);
    return o.mtimeMs >= s.mtimeMs;
  } catch {
    return false;
  }
}

try {
  await stat(SRC);
} catch {
  // e.g. on a CI/Vercel build: the committed public/assets are used as-is.
  console.log(`assets: source folder not found (${SRC}), using committed public/assets`);
  process.exit(0);
}

await mkdir(OUT, { recursive: true });

for (const job of jobs) {
  const src = path.join(SRC, job.src);
  const out = path.join(OUT, job.out);
  if (await isFresh(src, out)) continue;
  await sharp(src)
    .resize({ width: job.width, height: job.height, fit: "fill", kernel: "lanczos3" })
    .webp({ quality: job.quality, alphaQuality: 100, effort: 6 })
    .toFile(out);
  console.log(`assets: ${job.src} -> public/assets/${job.out}`);
}

// Centre badge: the white HardTalk logo placed on the blank black badge.
// The logo PNG has lots of off-centre padding and a speech-bubble tail that hangs below
// the text, so it is cropped to the art and centred on the text + bubble box ("body"),
// letting the tail hang naturally.
{
  const badgeSrc = path.join(SRC, "03_Parts/Blank_badge.png"); // 1692x384
  const logoSrc = path.join(SRC, "06_Optional_brand/HardTalk_white.png"); // 842x596
  const out = path.join(OUT, "badge.webp");
  if (await needsBuild(out, badgeSrc, logoSrc)) {
    const LOGO = { left: 108, top: 241, width: 632, height: 105 }; // full art incl. tail
    const BODY = { top: 241, bottom: 322 }; // text + bubble box, without the tail
    const BADGE_CENTER = { x: 846, y: 192.5 }; // centre of the black inner pill
    const SCALE = 2.05;

    const w = Math.round(LOGO.width * SCALE);
    const h = Math.round(LOGO.height * SCALE);
    const logo = await sharp(logoSrc)
      .extract(LOGO)
      .resize({ width: w, height: h, kernel: "lanczos3" })
      .png()
      .toBuffer();
    const bodyCenterInLogo = ((BODY.top + BODY.bottom + 1) / 2 - LOGO.top) * SCALE;
    const left = Math.round(BADGE_CENTER.x - w / 2);
    const top = Math.round(BADGE_CENTER.y - bodyCenterInLogo);

    const composed = await sharp(badgeSrc).composite([{ input: logo, left, top }]).png().toBuffer();
    await sharp(composed)
      .resize({ width: 846, kernel: "lanczos3" })
      .webp({ quality: 95, alphaQuality: 100, effort: 6 })
      .toFile(out);
    console.log("assets: Blank_badge.png + HardTalk_white.png -> public/assets/badge.webp");
  }
}

// ---------------------------------------------------------------------------------------
// Rotating wheel with ONE shot glass per SHOTS slice (the supplied art has a pair).
// Blank_wheel + Drinks_layer reproduces Wheel_with_drinks exactly, so the wheel is rebuilt
// from those: the shot pairs are erased from the drinks layer and replaced by the left glass
// of each pair (the glasses only touch at x≈2047), centred on the slice, 20% larger, with a
// recreated soft shadow. Coordinates are in the 4096 px wheel art.
{
  const blankSrc = path.join(SRC, "02_Wheel/HardTalk_Wheel_Blank.png");
  const drinksSrc = path.join(SRC, "03_Parts/Drinks_layer.png");
  const out = path.join(OUT, "wheel.webp");
  if (await needsBuild(out, blankSrc, drinksSrc)) {
    const CENTER_X = 2048;
    const GLASS_SCALE = 1.2;
    const SHADOW_RGB = "rgb(97,53,18)"; // sampled from the original glass shadows
    // Per SHOTS slice: area holding the pair (+ shadow), and the left glass crop.
    // Left glass: opaque x 1661..2046 (centre 1853.5); glass base at the crop's bottom edge.
    const slots = [
      { clear: { x0: 1580, x1: 2520, y0: 620, y1: 1150 }, glass: { left: 1600, top: 640, width: 448, height: 450 } },
      { clear: { x0: 1580, x1: 2520, y0: 2820, y1: 3350 }, glass: { left: 1600, top: 2840, width: 448, height: 450 } },
    ];
    const GLASS_CENTER_IN_CROP = 1853.5 - 1600;

    // Drinks layer with the pairs erased.
    const { data, info } = await sharp(drinksSrc).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const original = Buffer.from(data);
    for (const { clear } of slots) {
      for (let y = clear.y0; y < clear.y1; y++) {
        for (let x = clear.x0; x < clear.x1; x++) data[(y * info.width + x) * 4 + 3] = 0;
      }
    }
    const layers = [
      { input: await sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } }).png().toBuffer(), left: 0, top: 0 },
    ];

    for (const { glass } of slots) {
      // Glass only: the original shadow (faint, alpha ≲ 0.2) around the base would be cut
      // off at the crop edge, so faint pixels in the bottom rows are removed; a fresh
      // shadow is drawn below.
      const { data: g } = await sharp(original, { raw: { width: info.width, height: info.height, channels: 4 } })
        .extract(glass)
        .raw()
        .toBuffer({ resolveWithObject: true });
      for (let y = glass.height - 60; y < glass.height; y++) {
        for (let x = 0; x < glass.width; x++) {
          const i = (y * glass.width + x) * 4 + 3;
          if (g[i] < 110) g[i] = 0;
        }
      }
      const crop = await sharp(g, { raw: { width: glass.width, height: glass.height, channels: 4 } }).png().toBuffer();
      const w = Math.round(glass.width * GLASS_SCALE);
      const h = Math.round(glass.height * GLASS_SCALE);
      const scaled = await sharp(crop).resize({ width: w, height: h, kernel: "lanczos3" }).png().toBuffer();
      const left = Math.round(CENTER_X - GLASS_CENTER_IN_CROP * GLASS_SCALE);
      const baseY = glass.top + glass.height; // bottom of the glass stays where it was
      const top = baseY - h;

      // Soft elliptical contact shadow, mostly showing just below the base.
      const rx = Math.round(((2046 - 1661) / 2) * GLASS_SCALE * 0.9);
      const sw = rx * 2 + 160;
      const sh = 170;
      const shadowSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="${sw}" height="${sh}">
        <defs><filter id="b" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="11"/></filter></defs>
        <ellipse cx="${sw / 2}" cy="${sh / 2}" rx="${rx}" ry="30" fill="${SHADOW_RGB}" fill-opacity="0.34" filter="url(#b)"/>
      </svg>`;
      layers.push({ input: Buffer.from(shadowSvg), left: Math.round(CENTER_X - sw / 2), top: Math.round(baseY - 6 - sh / 2) });
      layers.push({ input: scaled, left, top });
    }

    const composed = await sharp(blankSrc).ensureAlpha().composite(layers).png().toBuffer();
    await sharp(composed)
      .resize({ width: 1280, height: 1280, kernel: "lanczos3" })
      .webp({ quality: 92, alphaQuality: 100, effort: 6 })
      .toFile(out);
    console.log("assets: Wheel_Blank + Drinks_layer (single shot glasses) -> public/assets/wheel.webp");
  }
}

// ---------------------------------------------------------------------------------------
// v2 wheel: SHOTS / TRY AGAIN alternating (slices 0, 2, 4 = SHOTS). The face is rebuilt
// from the parts (Mint_ivory_face, Gold_dividers, Gold_rim): the ivory top slice is copied,
// rotated by 120° and 240°, onto slices 2 and 4, so SHOTS slices are ivory and TRY AGAIN
// slices mint. Each SHOTS slice gets the same single upright shot glass as v1; TRY AGAIN
// slices get only a text label (drawn at runtime). Coordinates are in the 4096 px wheel art.
{
  const faceSrc = path.join(SRC, "03_Parts/Mint_ivory_face.png");
  const dividersSrc = path.join(SRC, "03_Parts/Gold_dividers.png");
  const rimSrc = path.join(SRC, "03_Parts/Gold_rim.png");
  const drinksSrc = path.join(SRC, "03_Parts/Drinks_layer.png");
  const out = path.join(OUT, "wheel-v2.webp");
  if (await needsBuild(out, faceSrc, dividersSrc, rimSrc, drinksSrc)) {
    const ART = 4096;
    const C = ART / 2;
    const GLASS_SCALE = 1.2;
    const SHADOW_RGB = "rgb(97,53,18)";
    const GLASS = { left: 1600, top: 640, width: 448, height: 450 }; // left glass of the top pair
    const GLASS_CENTER_IN_CROP = 1853.5 - 1600;
    // Glass centre x and base y per SHOTS slice: the top one where v1 has it, the two lower
    // ones where the colas sit on those slices in Drinks_layer (bbox centres, y 2106..2894).
    const SPOTS = [
      { cx: 2048, baseY: GLASS.top + GLASS.height },
      { cx: 3174, baseY: 2500 + Math.round((GLASS.height * GLASS_SCALE) / 2) },
      { cx: 938, baseY: 2500 + Math.round((GLASS.height * GLASS_SCALE) / 2) },
    ];

    // Face rotated by `deg` (clockwise) about its centre, same canvas size.
    const rotatedFace = async (deg) => {
      const buf = await sharp(faceSrc).ensureAlpha().rotate(deg, { background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();
      const m = await sharp(buf).metadata();
      return sharp(buf)
        .extract({ left: Math.round((m.width - ART) / 2), top: Math.round((m.height - ART) / 2), width: ART, height: ART })
        .png()
        .toBuffer();
    };
    // Wedge mask for the slice centred at `deg` (a hair wider each side; the gold dividers hide the seam).
    const wedge = (deg) => {
      const r = ART;
      const pt = (a) => {
        const t = (a * Math.PI) / 180;
        return `${(C + r * Math.sin(t)).toFixed(1)},${(C - r * Math.cos(t)).toFixed(1)}`;
      };
      return Buffer.from(
        `<svg xmlns="http://www.w3.org/2000/svg" width="${ART}" height="${ART}"><path d="M${C},${C} L${pt(deg - 30.2)} A${r},${r} 0 0 1 ${pt(deg + 30.2)} Z" fill="#fff"/></svg>`,
      );
    };
    // [rotation, target slice centre]: the ivory top slice onto 120° and 240°, and the mint
    // 120° slice onto the bottom (180°), which is ivory in the source face.
    const sliceCopies = [];
    for (const [rot, target] of [[120, 120], [240, 240], [60, 180]]) {
      const piece = await sharp(await rotatedFace(rot)).composite([{ input: wedge(target), blend: "dest-in" }]).png().toBuffer();
      sliceCopies.push({ input: piece, left: 0, top: 0 });
    }

    // Single glass (same prep as v1: faint shadow pixels in the bottom rows removed).
    const { data, info } = await sharp(drinksSrc).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const { data: g } = await sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } })
      .extract(GLASS)
      .raw()
      .toBuffer({ resolveWithObject: true });
    for (let y = GLASS.height - 60; y < GLASS.height; y++) {
      for (let x = 0; x < GLASS.width; x++) {
        const i = (y * GLASS.width + x) * 4 + 3;
        if (g[i] < 110) g[i] = 0;
      }
    }
    const w = Math.round(GLASS.width * GLASS_SCALE);
    const h = Math.round(GLASS.height * GLASS_SCALE);
    const scaled = await sharp(await sharp(g, { raw: { width: GLASS.width, height: GLASS.height, channels: 4 } }).png().toBuffer())
      .resize({ width: w, height: h, kernel: "lanczos3" })
      .png()
      .toBuffer();
    const rx = Math.round(((2046 - 1661) / 2) * GLASS_SCALE * 0.9);
    const sw = rx * 2 + 160;
    const sh = 170;
    const shadowSvg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${sw}" height="${sh}">
      <defs><filter id="b" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="11"/></filter></defs>
      <ellipse cx="${sw / 2}" cy="${sh / 2}" rx="${rx}" ry="30" fill="${SHADOW_RGB}" fill-opacity="0.34" filter="url(#b)"/>
    </svg>`);
    const glasses = SPOTS.flatMap(({ cx, baseY }) => [
      { input: shadowSvg, left: Math.round(cx - sw / 2), top: Math.round(baseY - 6 - sh / 2) },
      { input: scaled, left: Math.round(cx - GLASS_CENTER_IN_CROP * GLASS_SCALE), top: baseY - h },
    ]);

    const composed = await sharp(faceSrc)
      .ensureAlpha()
      .composite([...sliceCopies, { input: dividersSrc }, { input: rimSrc }, ...glasses])
      .png()
      .toBuffer();
    await sharp(composed)
      .resize({ width: 1280, height: 1280, kernel: "lanczos3" })
      .webp({ quality: 92, alphaQuality: 100, effort: 6 })
      .toFile(out);
    console.log("assets: Mint_ivory_face (recoloured) + dividers + rim + shot glasses -> public/assets/wheel-v2.webp");
  }
}

// Result-screen art: the left glass of Shot_pair.png (the rims touch at x≈888).
{
  const src = path.join(SRC, "03_Parts/Shot_pair.png");
  const out = path.join(OUT, "shot.webp");
  if (await needsBuild(out, src)) {
    const glass = await sharp(src).extract({ left: 0, top: 0, width: 887, height: 863 }).png().toBuffer();
    await sharp(glass)
      .trim({ threshold: 1 })
      .resize({ height: 1000, kernel: "lanczos3" })
      .webp({ quality: 90, alphaQuality: 100, effort: 6 })
      .toFile(out);
    console.log("assets: Shot_pair.png (left glass) -> public/assets/shot.webp");
  }
}
