"use client";

import type { Ref } from "react";
import { BADGE, POINTER, WHEEL } from "@/lib/layout";

interface WheelProps {
  rotorRef: Ref<HTMLDivElement>;
  layersHostRef: Ref<HTMLDivElement>;
  pointerRef: Ref<HTMLImageElement>;
  onSpin: () => void;
}

/**
 * Presentational wheel. The rotor (stacked sharp + motion-blur canvases) is rotated imperatively by the
 * stage's animation loop through `rotorRef`; nothing here re-renders while spinning.
 */
export default function Wheel({ rotorRef, layersHostRef, pointerRef, onSpin }: WheelProps) {
  return (
    <>
      {/* Static shadow under the wheel. A round wheel's shadow never changes, so it is kept
          off the rotating layer (a filter there would be re-rendered every frame). */}
      <div
        className="pointer-events-none absolute rounded-full"
        style={{
          left: WHEEL.cx - WHEEL.size / 2 + 6,
          top: WHEEL.cy - WHEEL.size / 2 + 6,
          width: WHEEL.size - 12,
          height: WHEEL.size - 12,
          boxShadow: "0 18px 34px rgba(80, 40, 10, 0.38)",
        }}
      />

      {/* Rotating part: wheel art + labels. One composited layer. */}
      <div
        className="absolute"
        style={{
          left: WHEEL.cx - WHEEL.size / 2,
          top: WHEEL.cy - WHEEL.size / 2,
          width: WHEEL.size,
          height: WHEEL.size,
        }}
      >
        <div ref={rotorRef} className="absolute inset-0" style={{ willChange: "transform" }}>
          {/* Canvases are inserted here at start-up, stacked: sharp at the bottom. */}
          <div
            ref={layersHostRef}
            className="absolute inset-0 [&>canvas]:absolute [&>canvas]:inset-0 [&>canvas]:h-full [&>canvas]:w-full"
          />
        </div>
      </div>

      {/* Click/tap target over the wheel face. */}
      <button
        type="button"
        aria-label="Spin the wheel"
        onClick={onSpin}
        className="absolute cursor-pointer rounded-full outline-none"
        style={{
          left: WHEEL.cx - WHEEL.size / 2,
          top: WHEEL.cy - WHEEL.size / 2,
          width: WHEEL.size,
          height: WHEEL.size,
        }}
      />

      {/* Fixed centre badge. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/assets/badge.webp"
        alt="HardTalk"
        draggable={false}
        className="pointer-events-none absolute"
        style={{
          width: BADGE.width,
          left: WHEEL.cx - BADGE.width / 2,
          top: BADGE.cy,
          transform: "translateY(-50%)",
          filter: "drop-shadow(0 4px 6px rgba(0,0,0,0.35))",
        }}
      />

      {/* Fixed pointer at 12 o'clock; swings like a flapper when dividers pass. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        ref={pointerRef}
        src="/assets/pointer.webp"
        alt=""
        draggable={false}
        className="pointer-events-none absolute"
        style={{
          width: POINTER.width,
          height: POINTER.height,
          left: WHEEL.cx - POINTER.width / 2,
          top: POINTER.top,
          transformOrigin: `50% ${POINTER.originY}`,
          willChange: "transform",
          filter: "drop-shadow(0 6px 5px rgba(60, 20, 0, 0.45))",
        }}
      />
    </>
  );
}
