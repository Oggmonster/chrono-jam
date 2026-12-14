import type { CSSProperties } from "react";
import type { Route } from "./+types/home";
import { Link } from "react-router";

import { CatMascot } from "~/components/game/cat-mascot";
import { GameLayout } from "~/components/game/game-layout";
import { VinylTimer } from "~/components/game/vinyl";
import { Button } from "~/components/ui/button";

export function meta({}: Route.MetaArgs) {
  return [
    { title: "ChronoJam" },
    {
      name: "description",
      content: "The music quiz for your living room. Hear a song, name it before the record runs out.",
    },
  ];
}

function BrandWord({ word, offset, className }: { word: string; offset: number; className?: string }) {
  return (
    <span className={className} aria-hidden="true">
      {[...word].map((letter, index) => (
        <span key={index} className="brand-letter" style={{ "--i": index + offset } as CSSProperties}>
          {letter}
        </span>
      ))}
    </span>
  );
}

export default function Home() {
  return (
    <GameLayout className="max-w-5xl">
      <div className="grid min-h-[calc(100dvh-2.5rem)] content-center items-center gap-8 lg:grid-cols-[1.1fr_1fr] lg:gap-14">
        <div className="flex flex-col items-center gap-6 text-center lg:items-start lg:self-end lg:text-left">
          <h1 className="brand" aria-label="ChronoJam">
            <BrandWord word="Chrono" offset={0} className="block" />
            <BrandWord word="Jam" offset={6} className="brand-jam block" />
          </h1>
          <p className="max-w-sm text-balance text-xl font-semibold leading-snug lg:text-2xl">
            Hear a song. Name it before the record runs out.
          </p>
        </div>

        <div className="relative order-first mx-auto w-[min(62vw,34dvh)] lg:order-none lg:row-span-2 lg:w-full lg:max-w-md" aria-hidden="true">
          <VinylTimer progress={64} seconds={29} playing className="scratched w-full" />
          <CatMascot mood="dj" className="absolute -bottom-[8%] -left-[16%] h-[56%]" />
        </div>

        <div className="flex w-full max-w-md flex-col gap-4 justify-self-center lg:self-start lg:justify-self-start">
          <Button asChild size="xl">
            <Link to="/play/join" viewTransition>
              Join a game
            </Link>
          </Button>
          <Button asChild size="xl" variant="accent">
            <Link to="/host/lobby" viewTransition>
              Host a game
            </Link>
          </Button>
          <p className="text-center font-medium lg:text-left">Hosting needs Spotify Premium. Joining is free.</p>
        </div>
      </div>
    </GameLayout>
  );
}
