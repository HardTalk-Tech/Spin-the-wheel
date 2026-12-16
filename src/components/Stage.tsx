"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { labelFont, titleFont } from "@/app/fonts";
import { STAGE_H, STAGE_W } from "@/lib/layout";
import { SEGMENT_DEG, dividerBucket, mod360, type DrinkKind } from "@/lib/segments";
import { createShotsSchedule, type ShotsSchedule } from "@/lib/shotsSchedule";
import { DEFAULT_STRENGTH, createSpinPlan, type SpinPlan } from "@/lib/spinPlan";
import { playChime, playTick, unlockAudio } from "@/lib/sound";
import { BLUR_LEVELS, buildWheelLayers } from "@/lib/wheelArt";
import PowerMeter from "./PowerMeter";
import ResultOverlay from "./ResultOverlay";
import RotatePrompt from "./RotatePrompt";
import SpinButton from "./SpinButton";
import Wheel from "./Wheel";

type Phase = "loading" | "idle" | "charging" | "spinning" | "result";

const RESULT_DELAY_MS = 400; // pause after the wheel stops, before the overlay
const OVERLAY_MS = 5000; // auto-close
const OVERLAY_FADE_MS = 500;
const CURSOR_IDLE_MS = 3000;

// Flapper (pointer) model.
const FLAP_MAX_DEG = 11; // deflection when a divider pushes it fully
const FLAP_CONTACT_DEG = 6.5; // divider contact window (landing margin is 7.2°)
const FLAP_OMEGA = 2 * Math.PI * 7; // spring natural frequency (rad/s)
const FLAP_ZETA = 0.32; // damping ratio

// Hold-to-charge (Space / X / Z): strength = hold time / CHARGE_MS, capped at 1.
const CHARGE_MS = 1500;
const MIN_STRENGTH = 0.04; // a quick tap still gives a gentle spin
const PULL_MAX_DEG = 10; // wheel winds back this far at full charge
const TOAST_MS = 2000;

const easeOutCubic = (x: number) => 1 - (1 - x) ** 3;

/** Degrees the wheel can wind back from `pos` before a divider would reach the pointer. */
function roomBehind(pos: number) {
  const a = mod360(-pos); // wheel-frame angle under the pointer; winding back increases it
  return (((SEGMENT_DEG / 2 - a) % SEGMENT_DEG) + SEGMENT_DEG) % SEGMENT_DEG || SEGMENT_DEG;
}

function formatStatus(st: ReturnType<ShotsSchedule["status"]>) {
  if (!st.started) return "Clock not started · starts on the first spin";
  const m = Math.floor(st.msLeftInBlock / 60000);
  const sec = Math.floor((st.msLeftInBlock % 60000) / 1000);
  const shots = st.used ? "used" : st.armed ? "ARMED · next spin" : st.pending ? "pending (random)" : "waiting";
  return `Block ${st.block} · ${m}:${String(sec).padStart(2, "0")} left · SHOTS: ${shots}`;
}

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
  const [operatorNote, setOperatorNote] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const rotorRef = useRef<HTMLDivElement>(null);
  const layersHostRef = useRef<HTMLDivElement>(null);
  const pointerRef = useRef<HTMLImageElement>(null);
  const meterFillRef = useRef<HTMLDivElement>(null);
  const meterFrameRef = useRef<HTMLDivElement>(null);

  /** Wheel angle currently on screen (differs from rotationRef while charging). */
  const displayAngleRef = useRef(0);
  const chargeRef = useRef<{ code: string; force?: DrinkKind; start: number; pull: number } | null>(null);
  /** Key codes whose next keyup must be ignored (the press that closed the overlay). */
  const ignoreKeyUpRef = useRef(new Set<string>());
  const scheduleRef = useRef<ShotsSchedule | null>(null);
  const schedule = () => {
    if (!scheduleRef.current) {
      // Dev-only test hook: ?blockMs=60000 shortens the 8-minute block. Never in production.
      const blockMs =
        process.env.NODE_ENV !== "production"
          ? Number(new URLSearchParams(window.location.search).get("blockMs")) || undefined
          : undefined;
      scheduleRef.current = createShotsSchedule(undefined, undefined, blockMs);
    }
    return scheduleRef.current;
  };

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

  /** Latest spin result (memory only), replayed with L. */
  const lastWinRef = useRef<DrinkKind | null>(null);

  const showResult = useCallback(
    (kind: DrinkKind) => {
      lastWinRef.current = kind;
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
        displayAngleRef.current = rotationRef.current;
        rotor.style.transform = `rotate(${rotationRef.current.toFixed(3)}deg)`;
        pointer.style.transform = "rotate(0deg)";
        setBlur(0);
        later(() => showResult(plan.segment.kind), RESULT_DELAY_MS);
      };

      rafRef.current = requestAnimationFrame(frame);
    },
    [showResult],
  );

  /**
   * Launch the wheel. The result comes from the SHOTS schedule (once per 8-minute block);
   * `force` = operator shortcut (X: SHOTS, uses up the block; Z: SOFT DRINKS).
   */
  const launch = useCallback(
    (strength: number, force?: DrinkKind) => {
      const p = phaseRef.current;
      if (p !== "idle" && p !== "charging") return;
      unlockAudio();
      // Drop focus from a clicked button so a later Space/Enter can't "click" it again.
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
      const kind = schedule().decide(force);
      setPhaseBoth("spinning");
      runSpin(createSpinPlan(displayAngleRef.current, { kind, strength }));
    },
    [runSpin],
  );
  const spinMedium = useCallback(() => launch(DEFAULT_STRENGTH), [launch]);

  // ---- Hold to charge ------------------------------------------------------------
  const setMeter = (s: number) => {
    if (meterFillRef.current) meterFillRef.current.style.transform = `scaleX(${s.toFixed(3)})`;
    meterFrameRef.current?.classList.toggle("meter-full", s >= 1);
  };

  const startCharge = useCallback((code: string, force?: DrinkKind) => {
    if (phaseRef.current !== "idle") return;
    unlockAudio();
    const rest = rotationRef.current;
    chargeRef.current = {
      code,
      force,
      start: performance.now(),
      // Wind back at most up to just before the divider behind the pointer.
      pull: Math.max(2, Math.min(PULL_MAX_DEG, roomBehind(rest) - 1.5)),
    };
    setMeter(0);
    setPhaseBoth("charging");

    const rotor = rotorRef.current;
    const frame = (now: number) => {
      const c = chargeRef.current;
      if (!c || !rotor) return;
      const s = Math.min(1, (now - c.start) / CHARGE_MS);
      const angle = rest - c.pull * easeOutCubic(s);
      rotor.style.transform = `rotate(${mod360(angle).toFixed(3)}deg)`;
      displayAngleRef.current = angle;
      setMeter(s);
      rafRef.current = requestAnimationFrame(frame);
    };
    rafRef.current = requestAnimationFrame(frame);
  }, []);

  const releaseCharge = useCallback(
    (code: string) => {
      const c = chargeRef.current;
      if (!c || c.code !== code) return;
      chargeRef.current = null;
      cancelAnimationFrame(rafRef.current);
      const s = Math.min(1, (performance.now() - c.start) / CHARGE_MS);
      launch(Math.max(MIN_STRENGTH, s), c.force);
    },
    [launch],
  );

  /** Key-up lost (window blurred): drop the charge and ease the wheel back to rest. */
  const cancelCharge = useCallback(() => {
    if (!chargeRef.current) return;
    chargeRef.current = null;
    cancelAnimationFrame(rafRef.current);
    const rotor = rotorRef.current;
    const from = displayAngleRef.current;
    const to = rotationRef.current;
    const t0 = performance.now();
    const back = (now: number) => {
      const u = Math.min(1, (now - t0) / 300);
      const a = from + (to - from) * easeOutCubic(u);
      if (rotor) rotor.style.transform = `rotate(${mod360(a).toFixed(3)}deg)`;
      displayAngleRef.current = a;
      if (u < 1) rafRef.current = requestAnimationFrame(back);
    };
    rafRef.current = requestAnimationFrame(back);
    setMeter(0);
    setPhaseBoth("idle");
  }, []);

  // ---- Operator note / toast -----------------------------------------------------
  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((t) => (t === msg ? null : t)), TOAST_MS);
  };
  const statusTimerRef = useRef(0);
  const showStatus = () => {
    const update = () => setOperatorNote(formatStatus(schedule().status()));
    update();
    clearInterval(statusTimerRef.current);
    statusTimerRef.current = window.setInterval(update, 500);
  };
  const hideStatus = () => {
    clearInterval(statusTimerRef.current);
    setOperatorNote(null);
  };

  // ---- Keyboard ------------------------------------------------------------------
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === "Space") e.preventDefault(); // no page scroll / button activation
      if (e.repeat) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      // Operator keys.
      if (e.shiftKey && e.code === "KeyR") {
        schedule().reset();
        showToast("Schedule reset · 8-minute clock restarts on the next spin");
        return;
      }
      if (e.shiftKey && e.code === "KeyS") {
        showStatus();
        return;
      }
      if (e.code === "KeyF") {
        if (document.fullscreenElement) void document.exitFullscreen();
        else void document.documentElement.requestFullscreen().catch(() => {});
        return;
      }

      // Overlay up: only Q closes it early (it also auto-closes); other keys do nothing.
      if (phaseRef.current === "result") {
        e.preventDefault();
        if (e.code === "KeyQ") {
          closeOverlay();
          ignoreKeyUpRef.current.add(e.code);
        }
        return;
      }
      if (phaseRef.current !== "idle") return;

      if (e.code === "KeyL") {
        // Replay the latest win (does not touch the SHOTS schedule).
        if (lastWinRef.current) showResult(lastWinRef.current);
        return;
      }
      if (e.code === "Space") startCharge("Space");
      else if (e.code === "KeyX") startCharge("KeyX", "shots"); // operator: guaranteed SHOTS
      else if (e.code === "KeyZ") startCharge("KeyZ", "soft"); // operator: guaranteed SOFT DRINKS
      else if (e.key === "Enter") {
        e.preventDefault();
        launch(DEFAULT_STRENGTH);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === "KeyS" || e.key === "Shift") hideStatus();
      if (ignoreKeyUpRef.current.delete(e.code)) return;
      releaseCharge(e.code);
    };
    const onBlur = () => {
      cancelCharge();
      hideStatus();
      ignoreKeyUpRef.current.clear();
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [launch, startCharge, releaseCharge, cancelCharge, closeOverlay, showResult]);

  useEffect(
    () => () => {
      cancelAnimationFrame(rafRef.current);
      clearTimers();
      clearInterval(statusTimerRef.current);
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
          onSpin={spinMedium}
        />

        <SpinButton disabled={phase !== "idle"} onSpin={spinMedium} />

        <PowerMeter visible={phase === "charging"} fillRef={meterFillRef} frameRef={meterFrameRef} />

        {/* Operator-only note (Shift+S held) / reset confirmation (Shift+R). */}
        {(operatorNote || toast) && (
          <div className="pointer-events-none absolute left-6 top-6 z-40 rounded-full bg-black/75 px-5 py-2 font-label text-[20px] font-extrabold tracking-wide text-amber-100 shadow-lg">
            {operatorNote ?? toast}
          </div>
        )}

        {result && <ResultOverlay kind={result} closing={closing} />}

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

      {/* Upright phones: ask to rotate (the stage is a widescreen TV layout). */}
      <RotatePrompt />
    </main>
  );
}
