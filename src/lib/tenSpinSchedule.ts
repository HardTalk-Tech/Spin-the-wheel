// v2 SHOTS rationing: exactly 3 SHOTS in every block of 10 spins, at random positions.
//
// With n spins left in the block and k SHOTS still to give, each spin is SHOTS with
// probability k / n. That is the same as secretly picking k of the n remaining positions
// at random, and it re-spreads the SHOTS still owed whenever the operator forces a result:
//   X (force SHOTS): SHOTS, and one owed SHOTS is used up (if any are left; past the cap
//                    the block simply ends with more than 3).
//   Z (force TRY AGAIN): TRY AGAIN; owed SHOTS that no longer fit in the spins left are dropped.
// Forced spins count as one of the block's 10 spins. State is memory-only: a reload starts
// a fresh block.
import { randomInt } from "./random";
import type { DrinkKind } from "./segments";

export const BLOCK_SPINS = 10;
export const SHOTS_PER_BLOCK = 3;

export interface TenSpinStatus {
  /** 1-based block number. */
  block: number;
  /** Spins already taken in this block (0..BLOCK_SPINS-1). */
  spinsDone: number;
  /** SHOTS still to be given in this block. */
  shotsLeft: number;
}

export function createTenSpinSchedule(blockSpins = BLOCK_SPINS, shotsPerBlock = SHOTS_PER_BLOCK) {
  let block = 0;
  let spinsDone = 0;
  let shotsLeft = shotsPerBlock;

  function decide(force?: DrinkKind): DrinkKind {
    const n = blockSpins - spinsDone; // spins left, including this one
    let kind: DrinkKind;
    if (force === "shots") {
      kind = "shots";
      shotsLeft = Math.max(0, shotsLeft - 1);
    } else if (force) {
      kind = "tryagain";
      shotsLeft = Math.min(shotsLeft, n - 1);
    } else if (randomInt(n) < shotsLeft) {
      kind = "shots";
      shotsLeft--;
    } else {
      kind = "tryagain";
    }
    spinsDone++;
    if (spinsDone >= blockSpins) {
      block++;
      spinsDone = 0;
      shotsLeft = shotsPerBlock;
    }
    return kind;
  }

  function status(): TenSpinStatus {
    return { block: block + 1, spinsDone, shotsLeft };
  }

  function reset() {
    block = 0;
    spinsDone = 0;
    shotsLeft = shotsPerBlock;
  }

  return { decide, status, reset };
}

export type TenSpinSchedule = ReturnType<typeof createTenSpinSchedule>;
