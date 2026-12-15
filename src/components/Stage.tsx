"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { labelFont, titleFont } from "@/app/fonts";
import { STAGE_H, STAGE_W } from "@/lib/layout";
import { SEGMENT_DEG, dividerBucket, mod360, type DrinkKind } from "@/lib/segments";
import { createSpinPlan, type SpinPlan } from "@/lib/spinPlan";
import { playChime, playTick, unlockAudio } from "@/lib/sound";
import { BLUR_LEVELS, buildWheelLayers } from "@/lib/wheelArt";
import ResultOverlay from "./ResultOverlay";
import SpinButton from "./SpinButton";
import Wheel from "./Wheel";

type Phase = "loading" | "idle" | "spinning" | "result";

const RESULT_DELAY_MS = 400; // pause after the wheel stops, before the overlay
const OVERLAY_MS = 5000; // auto-close
const OVERLAY_FADE_MS = 500;
const CURSOR_IDLE_MS = 3000;

// Flapper (pointer) model.
const FLAP_MAX_DEG = 11; // deflection when a divider pushes it fully
const FLAP_CONTACT_DEG = 6.5; // divider contact window (landing margin is 7.2°)
const FLAP_OMEGA = 2 * Math.PI * 7; // spring natural frequency (rad/s)
const FLAP_ZETA = 0.32; // damping ratio

// Motion blur = arc the wheel travels during one displayed frame × this "shutter" fraction.
// ~1 makes consecutive frames join up into continuous motion (the eye sees no jumps).
const SHUTTER = 0.9;

function loadImage(src: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.decoding = "async";
    img.onload = () => img.decode().then(() => resolve(img), () => resolve(img));
    img.onerror = () => reject(new Error(`Failed to load ${src}`));
    img.src = src;
  });
}

export default function Stage() {
  const [phase, setPhase] = useState<Phase>("loading");
  const [result, setResult] = useState<DrinkKind | null>(null);
  const [closing, setClosing] = useState(false);
  const [scale, setScale] = useState(1);
  const [cursorHidden, setCursorHidden] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const rotorRef = useRef<HTMLDivElement>(null);
  const layersHostRef = useRef<HTMLDivElement>(null);
  const pointerRef = useRef<HTMLImageElement>(null);

  const phaseRef = useRef<Phase>("loading");
  const rotationRef = useRef(0);
  const rafRef = useRef(0);
  const timersRef = useRef<number[]>([]);

  const setPhaseBoth = (p: Phase) => {
    phaseRef.current = p;
    setPhase(p);
  };

  const later = (fn: () => void, ms: number) => {
    timersRef.current.push(window.setTimeout(fn, ms));
  };
  const clearTimers = () => {
    timersRef.current.forEach(clearTimeout);
    timersRef.current = [];
  };

  // ---- Fit the 1920x1080 stage to the window -------------------------------------
  useEffect(() => {
    const fit = () => setScale(Math.min(window.innerWidth / STAGE_W, window.innerHeight / STAGE_H));
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, []);

  // ---- Preload artwork, build wheel layers ---------------------------------------
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [wheel] = await Promise.all([
        loadImage("/assets/wheel.webp"),
        loadImage("/assets/background.webp"),
        loadImage("/assets/pointer.webp"),
        loadImage("/assets/badge.webp"),
        loadImage("/assets/shot.webp"),
        loadImage("/assets/cola.webp"),
        document.fonts.load(`400 64px ${titleFont.style.fontFamily}`),
      ]);
      const layers = await buildWheelLayers(wheel, labelFont.style.fontFamily);
      if (cancelled) return;
      layers.levels.forEach((c, i) => {
        c.style.opacity = i === 0 ? "1" : "0";
        c.style.willChange = "opacity";
      });
      layersHostRef.current?.replaceChildren(...layers.levels);
      setPhaseBoth("idle");
    })().catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)));
    return () => {
      cancelled = true;
    };
  }, []);

  // ---- Keep the screen awake -----------------------------------------------------
  useEffect(() => {
    let lock: WakeLockSentinel | null = null;
    const acquire = async () => {
      try {
        if ("wakeLock" in navigator && document.visibilityState === "visible") {
          lock = await navigator.wakeLock.request("screen");
        }
      } catch {
        /* not supported or denied: ignore */
      }
    };
    void acquire();
    const onVis = () => void acquire();
    document.addEventListener("visibilitychange", onVis);
    return () => {
      document.removeEventListener("visibilitychange", onVis);
      void lock?.release();
    };
  }, []);

  // ---- Hide the cursor when idle -------------------------------------------------
  useEffect(() => {
    let t = 0;
    const onMove = () => {
      setCursorHidden(false);
      clearTimeout(t);
      t = window.setTimeout(() => setCursorHidden(true), CURSOR_IDLE_MS);
    };
    onMove();
    window.addEventListener("pointermove", onMove);
    return () => {
      clearTimeout(t);
      window.removeEventListener("pointermove", onMove);
    };
  }, []);

  // ---- Overlay -------------------------------------------------------------------
  const closeOverlay = useCallback(() => {
    if (phaseRef.current !== "result") return;
    clearTimers();
    setClosing(true);
    later(() => {
      setResult(null);
      setClosing(false);
      setPhaseBoth("idle");
    }, OVERLAY_FADE_MS);
  }, []);

  const showResult = useCallback(
    (kind: DrinkKind) => {
      setResult(kind);
      setClosing(false);
      setPhaseBoth("result");
      playChime();
      later(closeOverlay, OVERLAY_MS);
    },
    [closeOverlay],
  );

  // ---- The spin ------------------------------------------------------------------
  const runSpin = useCallback(
    (plan: SpinPlan) => {
      const rotor = rotorRef.current;
      const levels = Array.from(layersHostRef.current?.children ?? []) as HTMLElement[];
      const pointer = pointerRef.current;
      if (!rotor || levels.length === 0 || !pointer) return;

      // Show the blur level matching `deg`, crossfading between the two nearest levels.
      // Lower level fully opaque, next level on top at the blend fraction, rest hidden.
      const opacities: number[] = levels.map((_, i) => (i === 0 ? 1 : 0));
      const setBlur = (deg: number) => {
        const top = BLUR_LEVELS.length - 1;
        let j = 0;
        while (j < top && deg >= BLUR_LEVELS[j + 1]) j++;
        const frac = j >= top ? 0 : (deg - BLUR_LEVELS[j]) / (BLUR_LEVELS[j + 1] - BLUR_LEVELS[j]);
        for (let i = 0; i < levels.length; i++) {
          const o = i === j ? 1 : i === j + 1 ? Math.round(frac * 50) / 50 : 0;
          if (o !== opacities[i]) {
            levels[i].style.opacity = String(o);
            opacities[i] = o;
          }
        }
      };

      let startTime = -1;
      let lastTime = 0;
      let lastPos = plan.startDeg;
      let lastBucket = dividerBucket(plan.startDeg);
      let flap = 0; // pointer deflection (deg, positive = tip pushed in spin direction)
      let flapVel = 0;
      let frameDt = 1 / 60; // smoothed display frame interval (s): adapts to 30 / 60 Hz

      const frame = (now: number) => {
        if (startTime < 0) {
          startTime = now;
          lastTime = now;
        }
        const t = now - startTime;
        const dt = Math.min(0.1, (now - lastTime) / 1000);
        lastTime = now;
        if (dt > 0.004) frameDt += (Math.min(dt, 0.05) - frameDt) * 0.25;

        const pos = plan.position(t);
        rotor.style.transform = `rotate(${mod360(pos).toFixed(3)}deg)`;

        // Motion blur matched to how far the wheel moves per displayed frame.
        const spd = plan.speed(t);
        setBlur(spd * frameDt * SHUTTER);

        // Ticks: one per frame at most, when one or more dividers passed the pointer.
        const bucket = dividerBucket(pos);
        if (bucket !== lastBucket && pos > lastPos) playTick(0.45 + spd / 1200);
        lastBucket = bucket;

        // Flapper: the divider ahead pushes the tip; when it slips past, a damped spring
        // swings it back. Integrated in small sub-steps so it is stable at 30 fps.
        const ahead = mod360(-pos - SEGMENT_DEG / 2) % SEGMENT_DEG; // deg until the next divider arrives
        const push = pos > lastPos && ahead < FLAP_CONTACT_DEG ? FLAP_MAX_DEG * (1 - ahead / FLAP_CONTACT_DEG) : 0;
        const steps = Math.max(1, Math.ceil(dt / 0.002));
        const h = dt / steps;
        for (let i = 0; i < steps; i++) {
          const acc = -FLAP_OMEGA * FLAP_OMEGA * flap - 2 * FLAP_ZETA * FLAP_OMEGA * flapVel;
          flapVel += acc * h;
          flap += flapVel * h;
        }
        if (flap < push) {
          flap = push;
          flapVel = 0;
        }
        pointer.style.transform = `rotate(${(-flap).toFixed(2)}deg)`;
        lastPos = pos;

        const settled = Math.abs(flap) < 0.05 && Math.abs(flapVel) < 1;
        if (t < plan.durationMs || !settled) {
          rafRef.current = requestAnimationFrame(frame);
          return;
        }

        // Done.
        rotationRef.current = mod360(plan.endDeg);
        rotor.style.transform = `rotate(${rotationRef.current.toFixed(3)}deg)`;
        pointer.style.transform = "rotate(0deg)";
        setBlur(0);
        later(() => showResult(plan.segment.kind), RESULT_DELAY_MS);
      };

      rafRef.current = requestAnimationFrame(frame);
    },
    [showResult],
  );

  /** Start a spin. `kind` forces the result (operator shortcuts); omitted = fully random. */
  const spin = useCallback((kind?: DrinkKind) => {
    if (phaseRef.current !== "idle") return;
    unlockAudio();
    // Drop focus from a clicked button so a later Space/Enter can't "click" it again.
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    setPhaseBoth("spinning");
    runSpin(createSpinPlan(rotationRef.current, { kind }));
  }, [runSpin]);
  const spinRandom = useCallback(() => spin(), [spin]);

  // ---- Keyboard ------------------------------------------------------------------
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat) return;
      if (e.key === "f" || e.key === "F") {
        if (document.fullscreenElement) void document.exitFullscreen();
        else void document.documentElement.requestFullscreen().catch(() => {});
        return;
      }
      if (phaseRef.current === "result") {
        e.preventDefault();
        closeOverlay();
        return;
      }
      if (e.key === " " || e.key === "Enter") {
        e.preventDefault();
        spin();
      } else if (e.code === "KeyX") {
        spin("shots"); // operator shortcut: guaranteed SHOTS
      } else if (e.code === "KeyZ") {
        spin("soft"); // operator shortcut: guaranteed SOFT DRINKS
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [spin, closeOverlay]);

  useEffect(
    () => () => {
      cancelAnimationFrame(rafRef.current);
      clearTimers();
    },
    [],
  );

  return (
    <main
      className={`fixed inset-0 overflow-hidden bg-black ${cursorHidden ? "hide-cursor" : ""}`}>
      <div
        className="absolute left-1/2 top-1/2 overflow-hidden"
        style={{
          width: STAGE_W,
          height: STAGE_H,
          transform: `translate(-50%, -50%) scale(${scale})`,
          transformOrigin: "center",
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/assets/background.webp"
          alt=""
          draggable={false}
          className="pointer-events-none absolute inset-0 h-full w-full"
        />

        <Wheel
          rotorRef={rotorRef}
          layersHostRef={layersHostRef}
          pointerRef={pointerRef}
          onSpin={spinRandom}
        />

        <SpinButton disabled={phase !== "idle"} onSpin={spinRandom} />

        {result && <ResultOverlay kind={result} closing={closing} onClose={closeOverlay} />}

        {/* Loading cover until all art and fonts are ready. */}
        <div
          className={`absolute inset-0 z-30 flex items-center justify-center bg-black transition-opacity duration-700 ${
            phase === "loading" ? "opacity-100" : "pointer-events-none opacity-0"
          }`}
        >
          <p className="font-label text-3xl font-extrabold tracking-[0.3em] text-amber-200/80">
            {error ? `Could not load: ${error}` : "LOADING…"}
          </p>
        </div>
      </div>
    </main>
  );
}
