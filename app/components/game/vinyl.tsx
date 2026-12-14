import { CatFace, CatMascot, PeekingCat, type CatMood } from "~/components/game/cat-mascot";
import { cn } from "~/lib/utils";

const RING_RADIUS = 95;
const RING_LENGTH = 2 * Math.PI * RING_RADIUS;
// Degrees. From the middle of the grooves to just outside the label; 7 and up would touch the label.
const ARM_RESTING = -20;
const ARM_START = -5;
const ARM_END = 6;

function Disc({ labelColor }: { labelColor: string }) {
  return (
    <g className="vinyl-disc">
      <circle cx="100" cy="100" r="86" fill="#170a1b" stroke="var(--ink)" strokeWidth="3" />
      {[77, 69, 61, 53, 45].map((radius) => (
        <circle key={radius} cx="100" cy="100" r={radius} fill="none" stroke="#fff" strokeOpacity="0.13" />
      ))}
      <path d="M100 100 L50 30 A86 86 0 0 1 82 16 Z" fill="#fff" fillOpacity="0.16" />
      <path d="M100 100 L150 170 A86 86 0 0 1 118 184 Z" fill="#fff" fillOpacity="0.16" />
      <circle cx="100" cy="100" r="34" fill={labelColor} stroke="var(--ink)" strokeWidth="3" />
      <CatFace x={74} y={74} size={52} />
    </g>
  );
}

/**
 * The round timer: a record whose tonearm travels from the grooves in to the label as time runs out, with a ring around it for an exact read.
 */
export function VinylTimer({
  progress,
  seconds,
  playing,
  urgent = false,
  className,
}: {
  /** Share of the phase that is left, 0-100. */
  progress: number;
  seconds: number;
  playing: boolean;
  urgent?: boolean;
  className?: string;
}) {
  const remaining = Math.max(0, Math.min(100, progress)) / 100;
  const armAngle = playing ? ARM_START + (1 - remaining) * (ARM_END - ARM_START) : ARM_RESTING;

  return (
    <svg
      viewBox="0 0 206 206"
      className={cn("vinyl block overflow-visible", className)}
      data-playing={playing}
      role="timer"
      aria-label={`${seconds} seconds left`}
    >
      <circle cx="100" cy="100" r={RING_RADIUS} fill="none" stroke="currentColor" strokeOpacity="0.18" strokeWidth="7" />
      <circle
        className="vinyl-ring"
        cx="100"
        cy="100"
        r={RING_RADIUS}
        fill="none"
        stroke={urgent ? "#ffffff" : "var(--butter)"}
        strokeWidth="7"
        strokeLinecap="round"
        strokeDasharray={RING_LENGTH}
        strokeDashoffset={RING_LENGTH * (1 - remaining)}
        transform="rotate(-90 100 100)"
      />
      <Disc labelColor={urgent ? "var(--butter)" : "var(--coral)"} />
      <g className="vinyl-arm" style={{ rotate: `${armAngle}deg` }}>
        <path
          d="M178 26 L172 104 L150 132"
          fill="none"
          stroke="var(--ink)"
          strokeWidth="13"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M178 26 L172 104 L150 132"
          fill="none"
          stroke="#ffffff"
          strokeWidth="6.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <rect
          x="138"
          y="126"
          width="18"
          height="24"
          rx="5"
          fill="var(--butter)"
          stroke="var(--ink)"
          strokeWidth="3.5"
          transform="rotate(38 147 138)"
        />
        <circle cx="178" cy="26" r="14" fill="var(--lilac)" stroke="var(--ink)" strokeWidth="3.5" />
        <circle cx="178" cy="26" r="4" fill="var(--ink)" />
      </g>
    </svg>
  );
}

/** The answer: the album cover lands and its record slides out behind it. */
export function AlbumSleeve({
  coverUrl,
  title,
  cat,
  className,
}: {
  coverUrl?: string;
  title: string;
  /** Lets the cat pop up behind the cover, in this mood. Needs room above: a third of the width. */
  cat?: CatMood;
  className?: string;
}) {
  return (
    <div className={cn("relative aspect-square -translate-x-[14%]", className)}>
      <div className="sleeve-record absolute inset-[3%]">
        <svg viewBox="0 0 200 200" className="h-full w-full" aria-hidden="true">
          <circle cx="100" cy="100" r="98" fill="#170a1b" stroke="var(--ink)" strokeWidth="3" />
          {[88, 78, 68, 58, 48].map((radius) => (
            <circle key={radius} cx="100" cy="100" r={radius} fill="none" stroke="#fff" strokeOpacity="0.13" />
          ))}
          <path d="M100 100 L43 20 A98 98 0 0 1 80 4 Z" fill="#fff" fillOpacity="0.18" />
          <path d="M100 100 L157 180 A98 98 0 0 1 120 196 Z" fill="#fff" fillOpacity="0.18" />
          <circle cx="100" cy="100" r="36" fill="var(--coral)" stroke="var(--ink)" strokeWidth="3" />
          <circle cx="100" cy="100" r="6" fill="var(--ink)" />
        </svg>
      </div>
      <div className="sleeve-cover absolute inset-0 overflow-hidden rounded-xl border-4 border-ink bg-coral">
        {coverUrl ? (
          <img src={coverUrl} alt={`${title} cover art`} className="h-full w-full object-cover" />
        ) : (
          <div className="grid h-full w-full place-items-center">
            <CatMascot mood="celebrate" className="h-3/5" />
          </div>
        )}
      </div>
      {cat ? <PeekingCat mood={cat} delayMs={520} className="left-[6%] w-[46%]" /> : null}
    </div>
  );
}
