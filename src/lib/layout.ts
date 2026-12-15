// All UI is laid out on a fixed 1920x1080 stage that is scaled to fit the screen.
// Wheel geometry measured from 01_Board/HardTalk_Text_Free_4K.png (wheel centred,
// 2068 px across at 4K) and from the pointer/badge positions in HardTalk_Wheel_Overlay.png.
export const STAGE_W = 1920;
export const STAGE_H = 1080;

export const WHEEL = {
  cx: 960,
  cy: 540,
  size: 1034,
} as const;

/** Scale from 4096 px wheel-art space to stage px. */
const k = WHEEL.size / 4096;
const wheelTop = WHEEL.cy - WHEEL.size / 2;

export const POINTER = {
  // Ruby_pointer.png is 898x1751; its visible art starts 9 px from the top.
  height: 130,
  width: (130 * 898) / 1751,
  top: wheelTop + 3 * k - (9 / 1751) * 130,
  /** Pivot at the centre of the gem. */
  originY: "24%",
} as const;

export const BADGE = {
  width: 292,
  cy: wheelTop + 2050 * k,
} as const;

export const SPIN_BUTTON = {
  cx: 1408,
  cy: 1010,
} as const;
