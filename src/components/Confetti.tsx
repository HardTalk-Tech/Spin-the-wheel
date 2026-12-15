"use client";

import { useEffect, useRef } from "react";
import { STAGE_H, STAGE_W } from "@/lib/layout";

const COLORS = ["#d6202b", "#1f7a3a", "#f2b230", "#ffe38a", "#ffffff", "#2fa84f", "#ff4d5a"];
const COUNT = 140;

interface Piece {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vr: number;
  w: number;
  h: number;
  color: string;
  round: boolean;
  wobble: number;
  wobbleSpeed: number;
}

/** Lightweight canvas confetti burst (two side cannons + gentle fall). Runs only while mounted. */
export default function Confetti() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;

    const pieces: Piece[] = Array.from({ length: COUNT }, (_, i) => {
      const fromLeft = i % 2 === 0;
      const angle = (fromLeft ? -60 : -120) + (Math.random() - 0.5) * 50;
      const speed = 1500 + Math.random() * 1200;
      const rad = (angle * Math.PI) / 180;
      return {
        x: fromLeft ? 120 : STAGE_W - 120,
        y: STAGE_H - 80,
        vx: Math.cos(rad) * speed,
        vy: Math.sin(rad) * speed,
        rot: Math.random() * Math.PI * 2,
        vr: (Math.random() - 0.5) * 14,
        w: 12 + Math.random() * 12,
        h: 7 + Math.random() * 8,
        color: COLORS[(Math.random() * COLORS.length) | 0],
        round: Math.random() < 0.25,
        wobble: Math.random() * Math.PI * 2,
        wobbleSpeed: 6 + Math.random() * 6,
      };
    });

    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      ctx.clearRect(0, 0, STAGE_W, STAGE_H);
      for (const p of pieces) {
        p.vy += 1150 * dt; // gravity
        const drag = Math.pow(0.2, dt); // air drag
        p.vx *= drag;
        p.vy = Math.min(p.vy * drag, 260 + p.w * 6); // terminal fall speed
        p.wobble += p.wobbleSpeed * dt;
        p.x += (p.vx + Math.sin(p.wobble) * 40) * dt;
        p.y += p.vy * dt;
        p.rot += p.vr * dt;
        if (p.y > STAGE_H + 40) continue;

        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.scale(1, Math.cos(p.wobble)); // paper flip
        ctx.fillStyle = p.color;
        if (p.round) {
          ctx.beginPath();
          ctx.arc(0, 0, p.h * 0.6, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        }
        ctx.restore();
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  return (
    <canvas
      ref={ref}
      width={STAGE_W}
      height={STAGE_H}
      className="pointer-events-none absolute inset-0 h-full w-full"
    />
  );
}
