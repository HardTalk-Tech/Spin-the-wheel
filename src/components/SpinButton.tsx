"use client";

import { SPIN_BUTTON } from "@/lib/layout";

export default function SpinButton({ disabled, onSpin }: { disabled: boolean; onSpin: () => void }) {
  return (
    <button
      type="button"
      onClick={onSpin}
      disabled={disabled}
      className={[
        "absolute -translate-x-1/2 -translate-y-1/2 cursor-pointer rounded-full p-[5px] outline-none",
        "transition-[opacity,filter] duration-500",
        disabled ? "opacity-55 saturate-50" : "",
      ].join(" ")}
      style={{
        left: SPIN_BUTTON.cx,
        top: SPIN_BUTTON.cy,
        background: "linear-gradient(160deg, #fff6c2 0%, #f3b23a 30%, #9a5a10 55%, #ffe38a 78%, #b06d14 100%)",
        boxShadow: "0 10px 24px rgba(70, 30, 0, 0.45), 0 0 0 2px rgba(120, 60, 0, 0.6)",
      }}
    >
      <span
        className={[
          "block rounded-full px-14 py-3 font-title text-[52px] leading-none tracking-wider text-white",
          disabled ? "" : "animate-button-breathe",
        ].join(" ")}
        style={{
          background: "radial-gradient(120% 140% at 50% 0%, #e8333d 0%, #b3121c 55%, #6e070e 100%)",
          textShadow: "0 3px 0 #6e070e, 0 0 14px rgba(255, 220, 120, 0.6)",
          boxShadow: "inset 0 3px 8px rgba(255,255,255,0.35), inset 0 -6px 10px rgba(0,0,0,0.35)",
        }}
      >
        SPIN me
      </span>
    </button>
  );
}
