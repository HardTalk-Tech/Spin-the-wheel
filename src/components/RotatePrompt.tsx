/**
 * Full-screen "turn your phone sideways" message. Pure CSS: it is only displayed while the
 * viewport is portrait (taller than wide), so it appears/disappears instantly on rotation
 * and never affects the TV, laptops or landscape phones.
 */
export default function RotatePrompt() {
  return (
    <div
      className="fixed inset-0 z-50 hidden flex-col items-center justify-center gap-8 px-8 text-center portrait:flex"
      style={{
        background:
          "radial-gradient(120% 80% at 50% 35%, #8f1119 0%, #4a070c 55%, #1a0204 100%)",
      }}
      role="alert"
    >
      {/* Soft gold glow behind the phone. */}
      <div
        className="pointer-events-none absolute left-1/2 top-[38%] h-72 w-72 -translate-x-1/2 -translate-y-1/2 rounded-full"
        style={{ background: "radial-gradient(circle, rgba(255, 210, 110, 0.35) 0%, rgba(255, 210, 110, 0) 70%)" }}
      />

      {/* Phone that turns sideways. */}
      <div className="animate-rotate-phone relative h-36 w-[76px]">
        <div
          className="absolute inset-0 rounded-[18px] p-[5px]"
          style={{
            background: "linear-gradient(160deg, #fff6c2 0%, #f3b23a 35%, #9a5a10 60%, #ffe38a 85%)",
            boxShadow: "0 10px 24px rgba(0, 0, 0, 0.45)",
          }}
        >
          <div className="flex h-full w-full items-center justify-center rounded-[13px] bg-[#1d0306]">
            <span className="font-title text-[26px] leading-none text-[#f2b230]">↻</span>
          </div>
        </div>
      </div>

      <div className="relative">
        <h1
          className="font-title text-[40px] leading-[1.05] tracking-wide text-white"
          style={{ textShadow: "0 4px 0 #6e070e, 0 0 18px rgba(255, 210, 100, 0.45)" }}
        >
          Turn your phone
          <br />
          sideways
        </h1>
        <p className="font-label mt-4 text-base font-extrabold uppercase tracking-[0.25em] text-[#ffe38a]">
          to spin the wheel
        </p>
      </div>
    </div>
  );
}
