import type { ComponentProps, CSSProperties, ReactNode } from "react";

import { cn } from "~/lib/utils";

export type Scene = "lobby" | "listen" | "hurry" | "reveal" | "win" | "miss" | "finale";

export function GameLayout({
  children,
  className,
  scene = "lobby",
}: {
  children: ReactNode;
  className?: string;
  scene?: Scene;
}) {
  return (
    <main className="scene" data-scene={scene}>
      <div className="scene-grooves" aria-hidden="true" />
      <div className={cn("mx-auto w-full min-w-0 max-w-full", className)}>{children}</div>
    </main>
  );
}

export function GameCard({ className, children, ...props }: ComponentProps<"section">) {
  return (
    <section className={cn("sticker max-w-full rounded-3xl", className)} {...props}>
      {children}
    </section>
  );
}

export function GameTitle({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <h1 className={cn("text-balance text-center font-display text-4xl leading-[0.95] md:text-5xl", className)}>
      {children}
    </h1>
  );
}

export function GameSubtitle({ className, children }: { className?: string; children: ReactNode }) {
  return <p className={cn("text-balance text-center text-lg font-medium leading-snug", className)}>{children}</p>;
}

const equalizerPattern = [
  [620, 0],
  [880, 120],
  [540, 260],
  [760, 60],
  [980, 320],
  [680, 180],
  [820, 400],
] as const;

export function Equalizer({ className, bars = 5 }: { className?: string; bars?: number }) {
  return (
    <div className={cn("flex h-6 items-end gap-1 text-coral", className)} aria-hidden="true">
      {Array.from({ length: bars }, (_, index) => {
        const [speed, delay] = equalizerPattern[index % equalizerPattern.length]!;
        return (
          <span
            key={index}
            className="eq-bar h-full min-w-1 flex-1 rounded-full bg-current"
            style={{ "--eq-speed": `${speed}ms`, "--eq-delay": `-${delay + index * 37}ms` } as CSSProperties}
          />
        );
      })}
    </div>
  );
}

const catImages = {
  default: "/images/cat-mascot.webp",
  thinking: "/images/cat-thinking.webp",
  celebrate: "/images/cat-celebrate.webp",
  chill: "/images/cat-chill.webp",
};

const catSizes = {
  sm: "h-16",
  md: "h-28",
  lg: "h-40",
  xl: "h-56",
};

export function CatMascot({
  variant = "default",
  className,
  size = "md",
}: {
  variant?: keyof typeof catImages;
  className?: string;
  size?: keyof typeof catSizes;
}) {
  return (
    <img
      src={catImages[variant]}
      alt=""
      draggable={false}
      className={cn("w-auto select-none object-contain", catSizes[size], className)}
    />
  );
}

/** Player avatar: initial on their colour, optionally dimmed or ticked while waiting for a guess. */
export function Avatar({ name, color, className }: { name: string; color: string; className?: string }) {
  return (
    <span
      className={cn(
        "inline-grid h-10 w-10 shrink-0 place-items-center rounded-full border-[3px] border-ink font-display text-base leading-none text-ink",
        className,
      )}
      style={{ backgroundColor: color }}
      aria-hidden="true"
    >
      {name.charAt(0).toUpperCase()}
    </span>
  );
}

/** Full-screen "ROUND 3" wipe. Purely decorative and never blocks input. */
export function RoundSting({ round, total }: { round: number; total: number }) {
  const last = round === total && total > 1;
  return (
    <div className="round-sting" aria-hidden="true">
      <p className="text-center font-display text-[clamp(3.5rem,18vw,11rem)] leading-[0.85]">
        {last ? (
          <>
            Last
            <br />
            song!
          </>
        ) : (
          <>
            Round
            <br />
            {round}
          </>
        )}
      </p>
    </div>
  );
}
