# HardTalk Christmas Wheel

Spin-the-wheel for the big screen: Next.js (static export) + Tailwind CSS.

## At the event (offline)

Double-click `start-wheel.bat`. It builds once if needed, serves the site on
http://localhost:3000 and opens the browser. Press **F** for fullscreen.

Or by hand: `npm run build`, then `npm run serve`.

## Controls

| Input | Action |
| --- | --- |
| **Space** (hold, then release) | Spin. Hold longer for a stronger throw: a quick tap is gentle (~9 s), a full 1.5 s charge is strongest (~16 s). The POWER meter fills and the wheel winds back while held. |
| Enter, click the wheel, SPIN button | Spin at medium strength |
| Any key / click on the result | Close the result early (it closes by itself after 5 s) |
| F | Toggle fullscreen |
| **X** (hold, then release) | Operator: spin that always lands on **SHOTS** (also uses up the current block's SHOTS) |
| **Z** (hold, then release) | Operator: spin that always lands on **SOFT DRINKS** |
| Shift + S (hold) | Operator: show the SHOTS schedule status in the top-left corner |
| Shift + R | Operator: reset the 8-minute clock (it restarts on the next spin) |

Sound starts on the first spin (browser autoplay rule). The cursor hides after 3 s idle.
Upright phones show a "turn your phone sideways" screen.

## SHOTS rule

Results are not purely random. **SHOTS comes up at most once per 8-minute block**:

- The clock starts at the first spin of the event and is saved in the browser, so a reload doesn't reset it.
  Press **Shift + R** before the event to clear any rehearsal spins.
- Each 8-minute block has one secret random moment. The first spin after that moment lands on SHOTS.
  Every other spin lands on SOFT DRINKS.
- If nobody spins between the moment and the end of the block, that block has no SHOTS.
- X forces SHOTS any time (and counts as that block's SHOTS). Z forces SOFT DRINKS.

## Development

- `npm run dev`: dev server.
- `npm run assets`: regenerate `public/assets` from `../HardTalk_Christmas` (runs automatically before `dev` and `build`; skipped when that folder is absent, e.g. on Vercel).
- `npm run check:fairness`: checks spin landing accuracy and motion limits at every strength, and
  simulates hours of spins to verify the SHOTS rule (≤ 1 per block, X/Z overrides, reset).
- Dev only: `http://localhost:3000/?blockMs=30000` shortens the 8-minute block for testing. It is
  ignored in production builds.

## Deploying

`out/` is a plain static site: upload it anywhere, or connect the repo to Vercel. The generated
`public/assets` are committed so the build doesn't need the source artwork.

## How it works

- `src/lib/shotsSchedule.ts`: decides SHOTS or SOFT DRINKS for each spin (the 8-minute rule).
- `src/lib/spinPlan.ts`: picks a random slice of the decided kind and a random landing point inside
  it (never within 12% of a divider). The motion (quick hand flick, then coasting under
  friction + light air drag, 9–16 s depending on strength) is then solved to stop exactly there.
- `src/lib/wheelArt.ts`: draws the wheel and labels to a canvas at start-up and bakes a ladder of
  rotational motion-blur copies (0–12°). Each frame shows the blur matching the arc the wheel
  moves in that frame (adapts to 30/60 Hz). Top speed is capped at 480°/s (≤ 16° per frame at
  30 Hz) so fast spins don't strobe, ghost or appear to run backwards.
- `src/components/Stage.tsx`: 1920×1080 stage scaled to the screen. A single `requestAnimationFrame`
  loop writes `transform` and `opacity` only, plus the pointer-flapper spring and tick sounds.
