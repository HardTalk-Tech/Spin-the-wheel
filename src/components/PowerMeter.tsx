"use client";

import type { Ref } from "react";
import { WHEEL } from "@/lib/layout";

const W = 560;
const H = 50;

interface Props {
  visible: boolean;
  /** Fill element: the stage's charge loop sets `transform: scaleX(0..1)` on it directly. */
  fillRef: Ref<HTMLDivElement>;
  /** Container: gets the `meter-full` class from the charge loop at 100 %. */
  frameRef: Ref<HTMLDivElement>;
}

/** Gold "POWER" meter shown under the wheel while Space / X / Z is held. */
export default function PowerMeter({ visible, fillRef, frameRef }: Props) {
  return (
    <div
      ref={frameRef}
      className={`pointer-events-none absolute z-10 rounded-full p-[5px] transition-opacity duration-200 ${
        visible ? "opacity-100" : "opacity-0"
      }`}
      style={{
        width: W,
        height: H,
        left: WHEEL.cx - W / 2,
        top: 1000 - H / 2,
        background: "linear-gradient(160deg, #fff6c2 0%, #f3b23a 30%, #9a5a10 55%, #ffe38a 78%, #b06d14 100%)",
        boxShadow: "0 10px 24px rgba(70, 30, 0, 0.45), 0 0 0 2px rgba(120, 60, 0, 0.6)",
      }}
    >
      <div className="relative h-full w-full overflow-hidden rounded-full bg-[#2a0508]">
        <div
          ref={fillRef}
          className="absolute inset-0 origin-left rounded-full"
          style={{
            transform: "scaleX(0)",
            willChange: "transform",
            background: "linear-gradient(90deg, #8f1119 0%, #d6202b 40%, #f2b230 80%, #fff3b0 100%)",
            boxShadow: "inset 0 2px 6px rgba(255,255,255,0.35)",
          }}
        />
        <span
          className="absolute inset-0 flex items-center justify-center font-title text-[26px] leading-none tracking-[0.3em] text-white"
          style={{ textShadow: "0 2px 0 #6e070e, 0 0 10px rgba(0,0,0,0.6)" }}
        >
          POWER
        </span>
      </div>
    </div>
  );
}
