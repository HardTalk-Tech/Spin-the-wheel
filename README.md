# HardTalk Christmas Wheel

Spin-the-wheel for the big screen: Next.js (static export) + Tailwind CSS.

## At the event (offline)

Double-click `start-wheel.bat`. It builds once if needed, serves the site on
http://localhost:3000 and opens the browser. Press **F** for fullscreen.

Or by hand: `npm run build`, then `npm run serve`.

## Controls

| Input | Action |
| --- | --- |
| Space / Enter, click the wheel, SPIN button | Spin (ignored while spinning) |
| Any key / click on the result | Close the result early (it closes by itself after 5 s) |
| F | Toggle fullscreen |
| X | Operator shortcut: spin that always lands on **SHOTS** |
| Z | Operator shortcut: spin that always lands on **SOFT DRINKS** |

Sound starts on the first spin (browser autoplay rule). The cursor hides after 3 s idle.

## Development

- `npm run dev`: dev server.
- `npm run assets`: regenerate `public/assets` from `../HardTalk_Christmas` (runs automatically before `dev` and `build`; skipped when that folder is absent, e.g. on Vercel).
- `npm run check:fairness`: simulates 60,000 spins and checks equal odds per slice, landing accuracy and motion limits.

## Deploying

`out/` is a plain static site: upload it anywhere, or connect the repo to Vercel. The generated
`public/assets` are committed so the build doesn't need the source artwork.

## How it works

- `src/lib/spinPlan.ts`: the winning slice comes from `crypto.getRandomValues` with rejection
  sampling. The landing point is random inside the slice (never within 12% of a divider). The
  motion (quick hand flick, then coasting under friction + light air drag, ~15 s) is then solved to
  stop exactly there.
- `src/lib/wheelArt.ts`: draws the wheel and labels to a canvas at start-up and bakes a ladder of
  rotational motion-blur copies (0–12°). Each frame shows the blur matching the arc the wheel
  moves in that frame (adapts to 30/60 Hz). Top speed is capped at 480°/s (≤ 16° per frame at
  30 Hz) so fast spins don't strobe, ghost or appear to run backwards.
- `src/components/Stage.tsx`: 1920×1080 stage scaled to the screen. A single `requestAnimationFrame`
  loop writes `transform` and `opacity` only, plus the pointer-flapper spring and tick sounds.
