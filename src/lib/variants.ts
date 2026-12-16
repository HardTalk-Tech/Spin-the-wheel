// Per-route wheel setup. v1 (/) is the original SHOTS vs SOFT DRINKS wheel on the 8-minute
// schedule; v2 (/v2) is SHOTS vs TRY AGAIN with exactly 3 SHOTS per 10 spins.
import { SEGMENTS, SEGMENTS_V2, type DrinkKind, type Segment } from "./segments";
import { createShotsSchedule } from "./shotsSchedule";
import { BLOCK_SPINS, createTenSpinSchedule } from "./tenSpinSchedule";
import { LABELS, LABELS_V2, type Label } from "./wheelArt";

/** What the stage needs from a result schedule. */
export interface ResultSchedule {
  /** Result of a spin starting now; `force` = operator shortcut. */
  decide(force?: DrinkKind): DrinkKind;
  reset(): void;
  /** One-line operator status (Shift+S). */
  statusText(): string;
}

export interface WheelVariant {
  segments: Segment[];
  labels: Label[];
  wheelImage: string;
  /** Result the operator's Z key forces (X always forces SHOTS). */
  otherKind: DrinkKind;
  /** Images to preload besides the wheel/background/pointer/badge. */
  resultImages: string[];
  createSchedule(): ResultSchedule;
  resetToast: string;
}

export const V1: WheelVariant = {
  segments: SEGMENTS,
  labels: LABELS,
  wheelImage: "/assets/wheel.webp",
  otherKind: "soft",
  resultImages: ["/assets/shot.webp", "/assets/cola.webp"],
  createSchedule() {
    // Dev-only test hook: ?blockMs=60000 shortens the 8-minute block. Never in production.
    const blockMs =
      process.env.NODE_ENV !== "production"
        ? Number(new URLSearchParams(window.location.search).get("blockMs")) || undefined
        : undefined;
    const s = createShotsSchedule(undefined, undefined, blockMs);
    return {
      decide: s.decide,
      reset: s.reset,
      statusText() {
        const st = s.status();
        if (!st.started) return "Clock not started · starts on the first spin";
        const m = Math.floor(st.msLeftInBlock / 60000);
        const sec = Math.floor((st.msLeftInBlock % 60000) / 1000);
        const shots = st.used ? "used" : st.armed ? "ARMED · next spin" : st.pending ? "pending (random)" : "waiting";
        return `Block ${st.block} · ${m}:${String(sec).padStart(2, "0")} left · SHOTS: ${shots}`;
      },
    };
  },
  resetToast: "Schedule reset · 8-minute clock restarts on the next spin",
};

export const V2: WheelVariant = {
  segments: SEGMENTS_V2,
  labels: LABELS_V2,
  wheelImage: "/assets/wheel-v2.webp",
  otherKind: "tryagain",
  resultImages: ["/assets/shot.webp"],
  createSchedule() {
    const s = createTenSpinSchedule();
    return {
      decide: s.decide,
      reset: s.reset,
      statusText() {
        const st = s.status();
        return `Block ${st.block} · next spin ${st.spinsDone + 1}/${BLOCK_SPINS} · SHOTS left: ${st.shotsLeft}`;
      },
    };
  },
  resetToast: `Block reset · new block of ${BLOCK_SPINS} spins starts now`,
};
