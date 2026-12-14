import type { Route } from "./+types/results";
import { Link } from "react-router";
import { DoorOpen, Home } from "lucide-react";

import { GameCard, GameLayout, GameTitle } from "~/components/game/game-layout";
import { Podium, SetList } from "~/components/game/standings";
import { Button } from "~/components/ui/button";
import { useRoomState } from "~/lib/game-engine";
import { buildLeaderboard } from "~/lib/leaderboard";

export function meta({}: Route.MetaArgs) {
  return [{ title: "ChronoJam | Results" }];
}

export default function Results({ params }: Route.ComponentProps) {
  const roomId = params.roomId;
  const { state } = useRoomState(roomId, "player");

  return (
    <GameLayout scene="finale" className="max-w-lg">
      <div className="flex flex-col gap-6">
        <GameTitle className="animate-pop pt-2">Final results</GameTitle>
        <Podium entries={buildLeaderboard(state.participants, state.scores)} />
        <GameCard className="p-5">
          <h2 className="mb-2 font-display text-2xl">Set list</h2>
          <SetList rounds={state.rounds} />
        </GameCard>
        <div className="flex flex-wrap justify-center gap-3">
          <Button asChild variant="accent" size="lg">
            <Link to={`/play/lobby/${roomId}`} viewTransition>
              <DoorOpen className="h-5 w-5" aria-hidden="true" />
              Back to lobby
            </Link>
          </Button>
          <Button asChild variant="outline" size="lg">
            <Link to="/" viewTransition>
              <Home className="h-5 w-5" aria-hidden="true" />
              Home
            </Link>
          </Button>
        </div>
      </div>
    </GameLayout>
  );
}
