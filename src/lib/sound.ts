// Web Audio sound effects generated in code (no files).
// The context is created on the first user gesture (spin press) to satisfy autoplay rules.

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let noise: AudioBuffer | null = null;

export function unlockAudio() {
  if (typeof window === "undefined") return;
  if (!ctx) {
    ctx = new AudioContext({ latencyHint: "interactive" });
    master = ctx.createGain();
    master.gain.value = 0.8;
    master.connect(ctx.destination);

    // 50 ms of white noise, reused for every tick.
    noise = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.05), ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }
  if (ctx.state === "suspended") void ctx.resume();
}

/** Short wooden/plastic "clack" as a divider hits the flapper. `strength` 0..1. */
export function playTick(strength = 1) {
  if (!ctx || !master || !noise || ctx.state !== "running") return;
  const t = ctx.currentTime;
  const s = Math.max(0.35, Math.min(1, strength));

  // Noise burst through a band-pass: the click body.
  const src = ctx.createBufferSource();
  src.buffer = noise;
  src.playbackRate.value = 0.9 + Math.random() * 0.2;
  const bp = ctx.createBiquadFilter();
  bp.type = "bandpass";
  bp.frequency.value = 2400 + Math.random() * 500;
  bp.Q.value = 2.2;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.55 * s, t + 0.002);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.035);
  src.connect(bp).connect(g).connect(master);
  src.start(t);
  src.stop(t + 0.05);

  // A tiny pitched knock underneath.
  const osc = ctx.createOscillator();
  osc.type = "triangle";
  osc.frequency.setValueAtTime(1100, t);
  osc.frequency.exponentialRampToValueAtTime(420, t + 0.03);
  const og = ctx.createGain();
  og.gain.setValueAtTime(0.0001, t);
  og.gain.exponentialRampToValueAtTime(0.18 * s, t + 0.002);
  og.gain.exponentialRampToValueAtTime(0.0001, t + 0.04);
  osc.connect(og).connect(master);
  osc.start(t);
  osc.stop(t + 0.05);
}

/** Bell-like rising arpeggio for the result. */
export function playChime() {
  if (!ctx || !master || ctx.state !== "running") return;
  const notes = [1046.5, 1318.5, 1568.0, 2093.0]; // C6 E6 G6 C7
  const start = ctx.currentTime + 0.02;
  notes.forEach((f, i) => bell(f, start + i * 0.11, i === notes.length - 1 ? 2.2 : 1.2));
}

function bell(freq: number, t: number, decay: number) {
  if (!ctx || !master) return;
  // Inharmonic partials give a bell/glockenspiel colour.
  const partials: [number, number][] = [
    [1, 0.5],
    [2.76, 0.18],
    [5.4, 0.08],
    [8.93, 0.04],
  ];
  for (const [ratio, amp] of partials) {
    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.value = freq * ratio;
    const g = ctx.createGain();
    const d = decay / ratio ** 0.6;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(amp * 0.5, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    osc.connect(g).connect(master);
    osc.start(t);
    osc.stop(t + d + 0.05);
  }
}
