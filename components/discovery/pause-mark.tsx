// The brand pause mark, with a soft coral glow behind it. Used on the hold screens (phones and the big screen).
export function PauseMark({ className = "h-36 w-36", float = true }: { className?: string; float?: boolean }) {
  return (
    <div className={`relative grid place-items-center ${className}`}>
      <div aria-hidden="true" className="absolute inset-[-18%] rounded-full bg-[radial-gradient(circle,rgba(255,34,82,0.42),transparent_66%)] blur-2xl" />
      {/* eslint-disable-next-line @next/next/no-img-element -- fixed local brand asset */}
      <img src="/brand/emoji/pause_3.png" alt="" className={`relative h-full w-full object-contain ${float ? "float" : ""}`} />
    </div>
  );
}
