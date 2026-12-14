import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { Crown, Music } from "lucide-react";

import { CatMascot } from "~/components/game/cat-mascot";
import { Confetti } from "~/components/game/confetti";
import { Avatar } from "~/components/game/game-layout";
import type { RoomRound } from "~/lib/game-engine";
import type { LeaderboardEntry } from "~/lib/leaderboard";
import { cn } from "~/lib/utils";

const useIsomorphicLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

/** Counts up to the new value so points feel earned. */
export function CountUp({ value, className }: { value: number; className?: string }) {
  const [shown, setShown] = useState(value);
  const shownRef = useRef(value);

  useEffect(() => {
    const from = shownRef.current;
    if (from === value) {
      return;
    }

    const startedAt = performance.now();
    let frame = 0;
    const step = (now: number) => {
      const progress = Math.min(1, (now - startedAt) / 600);
      const next = Math.round(from + (value - from) * (1 - (1 - progress) ** 3));
      shownRef.current = next;
      setShown(next);
      if (progress < 1) {
        frame = requestAnimationFrame(step);
      }
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [value]);

  return (
    <span key={value} className={cn("inline-block tabular-nums", className)}>
      {shown}
    </span>
  );
}

/** Slides rows to their new place when the ranking changes (FLIP). */
function useRankingAnimation(order: string) {
  const listRef = useRef<HTMLOListElement | null>(null);
  const topsRef = useRef(new Map<string, number>());

  useIsomorphicLayoutEffect(() => {
    const list = listRef.current;
    if (!list) {
      return;
    }

    const nextTops = new Map<string, number>();
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    for (const row of Array.from(list.children) as HTMLElement[]) {
      const id = row.dataset.id ?? "";
      const top = row.offsetTop;
      nextTops.set(id, top);
      const previous = topsRef.current.get(id);
      if (previous !== undefined && previous !== top && !reduceMotion) {
        row.animate([{ transform: `translateY(${previous - top}px)` }, { transform: "none" }], {
          duration: 560,
          easing: "cubic-bezier(0.2, 0.9, 0.25, 1)",
        });
      }
    }
    topsRef.current = nextTops;
  }, [order]);

  return listRef;
}

export function Standings({
  entries,
  highlightId,
  lockedInIds,
  gains,
  className,
}: {
  entries: LeaderboardEntry[];
  highlightId?: string;
  /** While a song plays: who has already submitted a guess. */
  lockedInIds?: Set<string>;
  /** Points won this round, shown next to the total. */
  gains?: Record<string, number>;
  className?: string;
}) {
  const listRef = useRankingAnimation(entries.map((entry) => entry.id).join("|"));

  if (entries.length === 0) {
    return <p className={cn("py-3 text-center font-medium text-ink-soft", className)}>No players in the room yet.</p>;
  }

  return (
    <ol ref={listRef} className={cn("relative flex flex-col gap-2", className)}>
      {entries.map((entry) => {
        const gain = gains?.[entry.id] ?? 0;
        return (
          <li
            key={entry.id}
            data-id={entry.id}
            className={cn(
              "flex items-center gap-3 rounded-2xl px-3 py-2",
              entry.id === highlightId ? "bg-butter" : "bg-muted",
            )}
          >
            <span className="w-6 text-center font-display text-lg leading-none">{entry.rank}</span>
            <Avatar name={entry.name} color={entry.color} className="h-9 w-9 text-sm" />
            <span className="min-w-0 flex-1 truncate text-lg font-semibold">{entry.name}</span>
            {lockedInIds?.has(entry.id) ? (
              <span className="animate-stamp rounded-full border-2 border-ink bg-mint px-2 text-sm font-bold">
                Locked in
              </span>
            ) : null}
            {gain > 0 ? (
              <span className="animate-pop rounded-full border-2 border-ink bg-mint px-2 text-sm font-bold">+{gain}</span>
            ) : null}
            <CountUp value={entry.points} className={cn("font-display text-2xl leading-none", gain > 0 && "animate-tick")} />
          </li>
        );
      })}
    </ol>
  );
}

const podiumSlots = [
  { index: 1, height: "h-28", color: "bg-lilac", delay: 450 },
  { index: 0, height: "h-40", color: "bg-butter", delay: 1150 },
  { index: 2, height: "h-20", color: "bg-sky", delay: 100 },
];

/** Third, second, then the winner with confetti. */
export function Podium({ entries }: { entries: LeaderboardEntry[] }) {
  const rest = entries.slice(3);

  return (
    <div className="flex flex-col gap-5">
      <Confetti delayMs={1500} count={180} />
      <div className="grid grid-cols-3 items-end gap-2 border-b-[6px] border-ink px-1 pt-28 sm:gap-3">
        {podiumSlots.map((slot) => {
          const entry = entries[slot.index];
          if (!entry) {
            return <div key={slot.index} />;
          }

          const winner = slot.index === 0;
          return (
            <div key={entry.id} className="flex min-w-0 flex-col items-center">
              <div
                className="animate-pop relative flex w-full flex-col items-center gap-1 pb-2"
                style={{ animationDelay: `${slot.delay + 250}ms` }}
              >
                {winner ? (
                  <>
                    <CatMascot mood="celebrate" className="absolute bottom-full -mb-2" />
                    <Crown className="relative -mb-3 h-9 w-9 fill-butter text-ink" strokeWidth={2.5} />
                  </>
                ) : null}
                <Avatar name={entry.name} color={entry.color} className={winner ? "h-16 w-16 text-2xl" : "h-12 w-12 text-xl"} />
                <p className="w-full truncate text-center text-lg font-bold leading-tight">{entry.name}</p>
              </div>
              <div
                className={cn(
                  "podium-bar grid w-full place-items-center rounded-t-2xl border-[3px] border-b-0 border-ink text-ink",
                  slot.height,
                  slot.color,
                )}
                style={{ animationDelay: `${slot.delay}ms` } as CSSProperties}
              >
                <div className="text-center">
                  <p className="font-display text-4xl leading-none">{entry.points}</p>
                  <p className="text-sm font-semibold">{entry.points === 1 ? "point" : "points"}</p>
                </div>
              </div>
            </div>
          );
        })}
      </div>
      {rest.length > 0 ? (
        <div className="sticker rounded-3xl p-3">
          <Standings entries={rest} />
        </div>
      ) : null}
      {entries.length === 0 ? (
        <p className="text-center text-lg font-semibold">Nobody joined this one.</p>
      ) : null}
    </div>
  );
}

export function SetList({ rounds }: { rounds: RoomRound[] }) {
  if (rounds.length === 0) {
    return <p className="font-medium text-ink-soft">No songs were played.</p>;
  }

  return (
    <ol className="divide-y-2 divide-ink/10">
      {rounds.map((round) => (
        <li key={round.id} className="flex items-center gap-3 py-2">
          {round.coverUrl ? (
            <img
              src={round.coverUrl}
              alt=""
              className="h-12 w-12 shrink-0 rounded-lg border-2 border-ink object-cover"
              loading="lazy"
            />
          ) : (
            <span className="grid h-12 w-12 shrink-0 place-items-center rounded-lg border-2 border-ink bg-lilac">
              <Music className="h-5 w-5" aria-hidden="true" />
            </span>
          )}
          <div className="min-w-0 flex-1">
            <p className="truncate font-bold leading-tight">{round.title}</p>
            <p className="truncate text-ink-soft">{round.artist}</p>
          </div>
          <span className="font-display text-lg">{round.year}</span>
        </li>
      ))}
    </ol>
  );
}
