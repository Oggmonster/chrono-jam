import { useEffect, useState } from "react";
import type { Route } from "./+types/play-lobby";
import { Link, useNavigate } from "react-router";
import { ArrowLeftRight, Check, Loader2 } from "lucide-react";

import { CatMascot } from "~/components/game/cat-mascot";
import { Avatar, Equalizer, GameCard, GameLayout, GameTitle } from "~/components/game/game-layout";
import { Button } from "~/components/ui/button";
import { useRoomState } from "~/lib/game-engine";
import { useLobbyPreload } from "~/lib/lobby-preload";
import { usePlayerPresence } from "~/lib/player-presence";
import { getPlayerSession, type PlayerSession } from "~/lib/player-session";
import { cn } from "~/lib/utils";

export function meta({}: Route.MetaArgs) {
  return [{ title: "ChronoJam | Player Lobby" }];
}

export default function PlayLobby({ params }: Route.ComponentProps) {
  const roomId = params.roomId;
  const navigate = useNavigate();
  const room = useRoomState(roomId, "player");
  const running = room.state.lifecycle === "running";
  const [playerSession, setPlayerSession] = useState<PlayerSession | null>(null);
  usePlayerPresence(playerSession, room.controls);
  const preload = useLobbyPreload(roomId, room.state.lifecycle === "lobby", room.state.playlistIds);

  useEffect(() => {
    setPlayerSession(getPlayerSession(roomId));
  }, [roomId]);

  useEffect(() => {
    if (!running || !playerSession) {
      return;
    }

    navigate(`/play/game/${roomId}`, { replace: true, viewTransition: true });
  }, [navigate, playerSession, roomId, running]);

  useEffect(() => {
    if (!playerSession || room.state.lifecycle !== "lobby") {
      return;
    }

    const publishReadiness = () => {
      room.controls.updatePreload({
        playerId: playerSession.id,
        gamePackLoaded: preload.gamePackLoaded,
        autocompleteLoaded: preload.autocompleteLoaded,
        gamePackHash: preload.gamePackHash,
      });
    };

    publishReadiness();
    const interval = window.setInterval(publishReadiness, 3_000);
    return () => {
      window.clearInterval(interval);
    };
  }, [
    playerSession,
    preload.autocompleteLoaded,
    preload.gamePackHash,
    preload.gamePackLoaded,
    room.controls,
    room.state.lifecycle,
  ]);

  return (
    <GameLayout className="max-w-md">
      <div className="flex flex-col items-center gap-5 pt-2">
        <CatMascot mood={!playerSession ? "thinking" : preload.ready ? "wave" : "groove"} size="xl" />

        <div className="animate-pop text-center" role="status">
          <GameTitle>{!playerSession ? "Hold on!" : preload.ready ? "You're in!" : "Warming up"}</GameTitle>
          <p className="mt-2 text-balance text-xl font-semibold">
            {!playerSession
              ? "Pick a name first, then you can play."
              : preload.ready
                ? "Keep this open. The music starts any second."
                : "Loading tonight's records."}
          </p>
        </div>

        {preload.error ? (
          <p role="alert" className="font-semibold text-destructive">
            The songs didn't load. Refresh the page to try again.
          </p>
        ) : null}

        {!playerSession ? (
          <Button asChild size="xl">
            <Link to={`/play/join?room=${roomId}`} viewTransition>
              Pick a name
            </Link>
          </Button>
        ) : (
          <Equalizer bars={14} className="h-14 w-full max-w-72" />
        )}

        <GameCard className="w-full p-5">
          <div className="mb-3 flex items-baseline justify-between gap-3">
            <h2 className="font-display text-2xl leading-none">Room {roomId}</h2>
            <p className="font-semibold text-ink-soft">{room.state.gameSongCount} songs</p>
          </div>
          {room.state.participants.length === 0 ? (
            <p className="text-lg font-medium text-ink-soft">Nobody here yet.</p>
          ) : (
            <ul className="flex flex-wrap gap-2">
              {room.state.participants.map((player) => {
                const readiness = room.state.preloadReadiness[player.id];
                const ready = Boolean(readiness?.gamePackLoaded) && Boolean(readiness?.autocompleteLoaded);
                return (
                  <li
                    key={player.id}
                    className={cn(
                      "animate-pop flex max-w-full items-center gap-2 rounded-full border-[3px] border-ink py-1 pl-1 pr-3 transition-colors",
                      player.id === playerSession?.id ? "bg-butter" : ready ? "bg-mint" : "bg-white",
                    )}
                  >
                    <Avatar name={player.name} color={player.color} className="h-8 w-8 text-sm" />
                    <span className="truncate text-lg font-bold">{player.name}</span>
                    {ready ? (
                      <Check className="h-4 w-4 shrink-0" strokeWidth={3.5} aria-label="Ready" />
                    ) : (
                      <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-label="Loading" />
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </GameCard>

        <Button asChild variant="ghost">
          <Link to="/play/join" viewTransition>
            <ArrowLeftRight className="h-5 w-5" aria-hidden="true" />
            Change room
          </Link>
        </Button>
      </div>
    </GameLayout>
  );
}
