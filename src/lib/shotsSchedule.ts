// SHOTS rationing: at most one SHOTS per 8-minute block.
//
// Time is split into fixed 8-minute blocks starting at the event's first spin. Each block
// gets one secret random moment; the first spin at or after that moment lands on SHOTS,
// every other spin lands on SOFT DRINKS. If nobody spins after the moment, that block simply
// has no SHOTS. The moment is drawn lazily when a block sees its first spin – statistically
// identical to drawing it in advance, and blocks without spins cost nothing.
//
// State is persisted (localStorage) so a page reload can't reset the clock. The operator can
// reset it (Shift+R) and force results with X (SHOTS, uses up the block) / Z (SOFT DRINKS).
import { randomRange } from "./random";
import type { DrinkKind } from "./segments";

export const BLOCK_MS = 8 * 60_000;
const STORAGE_KEY = "htw-shots-v1";

interface State {
  /** Wall-clock ms of the event's first spin; null until then. */
  t0: number | null;
  /** Index of the block the moment below belongs to (-1 = none yet). */
  block: number;
  /** Wall-clock ms of this block's secret SHOTS moment. */
  momentMs: number;
  /** SHOTS already given in this block. */
  used: boolean;
}

export interface ScheduleStorage {
  load(): string | null;
  save(value: string): void;
  clear(): void;
}

export interface ScheduleStatus {
  started: boolean;
  /** 1-based block number for display (0 when not started). */
  block: number;
  msLeftInBlock: number;
  used: boolean;
  /** The block's SHOTS moment has passed and SHOTS hasn't been given yet. */
  armed: boolean;
  /** No spin yet in this block, so its secret moment isn't drawn yet. */
  pending: boolean;
}

const EMPTY: State = { t0: null, block: -1, momentMs: 0, used: false };

/** localStorage-backed storage, falling back to memory (private mode, SSR, blocked storage). */
export function browserStorage(): ScheduleStorage {
  let memory: string | null = null;
  const ls = (() => {
    try {
      return typeof window !== "undefined" ? window.localStorage : null;
    } catch {
      return null;
    }
  })();
  return {
    load: () => {
      try {
        return ls ? ls.getItem(STORAGE_KEY) : memory;
      } catch {
        return memory;
      }
    },
    save: (v) => {
      memory = v;
      try {
        ls?.setItem(STORAGE_KEY, v);
      } catch {
        /* quota / blocked: memory copy still works */
      }
    },
    clear: () => {
      memory = null;
      try {
        ls?.removeItem(STORAGE_KEY);
      } catch {
        /* ignore */
      }
    },
  };
}

export function memoryStorage(): ScheduleStorage {
  let v: string | null = null;
  return { load: () => v, save: (x) => void (v = x), clear: () => void (v = null) };
}

export function createShotsSchedule(
  storage: ScheduleStorage = browserStorage(),
  now: () => number = Date.now,
  blockMs: number = BLOCK_MS,
) {
  function read(): State {
    try {
      const raw = storage.load();
      if (!raw) return { ...EMPTY };
      const s = JSON.parse(raw) as Partial<State>;
      if (typeof s.block !== "number" || typeof s.momentMs !== "number" || typeof s.used !== "boolean") {
        return { ...EMPTY };
      }
      return { t0: typeof s.t0 === "number" ? s.t0 : null, block: s.block, momentMs: s.momentMs, used: s.used };
    } catch {
      return { ...EMPTY };
    }
  }

  function write(s: State) {
    storage.save(JSON.stringify(s));
  }

  /** Bring the state up to the block containing `t` (drawing a new secret moment if needed). */
  function roll(s: State, t: number): State {
    if (s.t0 === null) s = { ...EMPTY, t0: t };
    const t0 = s.t0 as number;
    // A clock set backwards before t0 counts as block 0.
    const b = Math.max(0, Math.floor((t - t0) / blockMs));
    if (b !== s.block) {
      s = { t0, block: b, momentMs: t0 + b * blockMs + randomRange(0, blockMs), used: false };
    }
    return s;
  }

  /**
   * Decide the result of a spin starting now. `force` = operator shortcut:
   * "shots" always gives SHOTS (and uses up this block's SHOTS), "soft" always SOFT DRINKS.
   */
  function decide(force?: DrinkKind): DrinkKind {
    const t = now();
    const s = roll(read(), t);
    let kind: DrinkKind;
    if (force === "shots") {
      kind = "shots";
      s.used = true;
    } else if (force === "soft") {
      kind = "soft";
    } else if (!s.used && t >= s.momentMs) {
      kind = "shots";
      s.used = true;
    } else {
      kind = "soft";
    }
    write(s);
    return kind;
  }

  function status(): ScheduleStatus {
    const t = now();
    const s = read();
    if (s.t0 === null) return { started: false, block: 0, msLeftInBlock: blockMs, used: false, armed: false, pending: true };
    const b = Math.max(0, Math.floor((t - s.t0) / blockMs));
    const msLeftInBlock = s.t0 + (b + 1) * blockMs - t;
    // A block that hasn't seen a spin yet has no moment drawn: it is neither used nor known.
    if (b !== s.block) return { started: true, block: b + 1, msLeftInBlock, used: false, armed: false, pending: true };
    return { started: true, block: b + 1, msLeftInBlock, used: s.used, armed: !s.used && t >= s.momentMs, pending: false };
  }

  function reset() {
    storage.clear();
  }

  return { decide, status, reset };
}

export type ShotsSchedule = ReturnType<typeof createShotsSchedule>;
