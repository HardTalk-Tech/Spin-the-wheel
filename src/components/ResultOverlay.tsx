"use client";

import { RESULT_INFO, type DrinkKind } from "@/lib/segments";
import Confetti from "./Confetti";

interface Props {
  kind: DrinkKind;
  closing: boolean;
}

/** Full-stage result overlay (closed with Q or the auto-close timer). Animations use only transform/opacity. */
export default function ResultOverlay({ kind, closing }: Props) {
  const info = RESULT_INFO[kind];
  const isShots = kind === "shots";

  return (
    <div
      className={[
        "absolute inset-0 z-20 transition-opacity duration-500",
        closing ? "opacity-0" : "animate-overlay-in",
      ].join(" ")}
      role="dialog"
      aria-label={`Result: ${info.title}`}
    >
      {/* Dim backdrop with a warm spotlight. */}
      <div
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(60% 70% at 50% 45%, rgba(40, 10, 0, 0.55) 0%, rgba(8, 2, 0, 0.88) 70%, rgba(0, 0, 0, 0.94) 100%)",
        }}
      />

      {/* Slowly turning light rays behind the drink. */}
      <div
        className="animate-rays-spin absolute left-1/2 top-[44%] -ml-[600px] -mt-[600px] h-[1200px] w-[1200px] opacity-40"
        style={{
          background:
            "repeating-conic-gradient(from 0deg, rgba(255, 220, 120, 0.55) 0deg 6deg, transparent 6deg 18deg)",
          maskImage: "radial-gradient(circle, black 0%, black 25%, transparent 65%)",
          WebkitMaskImage: "radial-gradient(circle, black 0%, black 25%, transparent 65%)",
        }}
      />
      <div
        className="animate-glow-pulse absolute left-1/2 top-[44%] -ml-[340px] -mt-[340px] h-[680px] w-[680px] rounded-full"
        style={{ background: "radial-gradient(circle, rgba(255, 214, 110, 0.55) 0%, rgba(255, 180, 60, 0) 70%)" }}
      />

      {/* Drink art (none for TRY AGAIN: its title is centred instead). */}
      {info.image && (
        <div className="absolute inset-x-0 top-[44%] flex -translate-y-1/2 justify-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={info.image}
            alt=""
            draggable={false}
            className="animate-pop-in"
            style={{
              height: isShots ? 540 : 600,
              filter: "drop-shadow(0 24px 30px rgba(0, 0, 0, 0.55))",
            }}
          />
        </div>
      )}

      {/* Title. */}
      <div
        className={`absolute inset-x-0 flex justify-center ${info.image ? "bottom-[7%]" : "top-[44%] -translate-y-1/2"}`}
      >
        <h1
          className="animate-title-in font-title leading-none tracking-wide"
          style={{
            fontSize: isShots ? 190 : info.image ? 160 : 220,
            color: info.color,
            WebkitTextStroke: "5px #ffe9a3",
            paintOrder: "stroke fill",
            textShadow: "0 8px 0 #6b3a06, 0 14px 30px rgba(0, 0, 0, 0.6), 0 0 40px rgba(255, 210, 100, 0.45)",
          }}
        >
          {info.title}
        </h1>
      </div>

      <Confetti />
    </div>
  );
}
