import { type FormEvent, useEffect, useRef, useState } from "react";
import type { Route } from "./+types/play-join";
import { Link, useNavigate, useSearchParams } from "react-router";
import { ArrowLeft, Dices, Loader2 } from "lucide-react";

import { PeekingCat } from "~/components/game/cat-mascot";
import { GameCard, GameLayout, GameTitle } from "~/components/game/game-layout";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { pickNameIdea } from "~/lib/name-ideas";
import { createPlayerId, getPlayerSession, savePlayerSession } from "~/lib/player-session";
import { normalizeRoomCode } from "~/lib/room-code";

export function meta({}: Route.MetaArgs) {
  return [{ title: "ChronoJam | Join" }];
}

const lastNameKey = "chronojam:player-name";

export default function PlayJoin() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const invitedRoom = normalizeRoomCode(searchParams.get("room") ?? "");
  const [roomCode, setRoomCode] = useState(invitedRoom);
  const nameInputRef = useRef<HTMLInputElement | null>(null);
  const [playerName, setPlayerName] = useState("");
  // Picked after loading: the server would draw a different name than the browser.
  const [nameIdea, setNameIdea] = useState("");
  const [joinError, setJoinError] = useState("");
  const [joining, setJoining] = useState(false);
  const [nameFocused, setNameFocused] = useState(false);

  useEffect(() => {
    setNameIdea(pickNameIdea());
  }, []);

  useEffect(() => {
    setPlayerName((current) => current || (window.localStorage.getItem(lastNameKey) ?? ""));
    if (invitedRoom) {
      nameInputRef.current?.focus();
    }
  }, [invitedRoom]);

  const look = nameFocused ? Math.min(1, playerName.length / 8 - 1) : Math.min(1, roomCode.length / 2 - 1);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const normalized = normalizeRoomCode(roomCode);
    const trimmedName = playerName.trim() || nameIdea;
    if (!normalized) {
      return;
    }
    if (!trimmedName) {
      return;
    }

    setJoinError("");
    setJoining(true);
    const existingSession = getPlayerSession(normalized);
    const candidateId = existingSession?.id ?? createPlayerId();

    try {
      const response = await fetch(`/api/room/${encodeURIComponent(normalized)}`, {
        method: "GET",
        credentials: "same-origin",
        headers: {
          Accept: "application/json",
        },
      });

      if (response.ok) {
        const room = (await response.json()) as {
          lifecycle?: string;
          allowedPlayerIds?: string[];
        };
        const running = room.lifecycle === "running";
        const allowedPlayerIds = Array.isArray(room.allowedPlayerIds) ? room.allowedPlayerIds : [];
        if (running && !allowedPlayerIds.includes(candidateId)) {
          setJoinError("That game is already running. Hop in when the next one starts.");
          return;
        }
      }
    } catch {
      // Let join continue if the check endpoint is temporarily unavailable.
    } finally {
      setJoining(false);
    }

    savePlayerSession(normalized, {
      id: candidateId,
      name: trimmedName,
    });

    window.localStorage.setItem(lastNameKey, trimmedName);
    navigate(`/play/lobby/${normalized}`, { viewTransition: true });
  };

  return (
    <GameLayout className="max-w-md">
      <div className="flex flex-col items-center pt-2">
        <GameTitle className="animate-pop">Who's playing?</GameTitle>

        <GameCard className="animate-slide-up relative mt-32 w-full p-5">
          {/* Reads along with whatever is being typed. */}
          <PeekingCat look={look} delayMs={260} className="left-1/2 w-44 -translate-x-1/2" />
          <form className="flex flex-col gap-4" onSubmit={submit}>
            <label className="flex flex-col gap-1 text-lg font-bold">
              Room code
              <Input
                value={roomCode}
                onChange={(event) => {
                  setRoomCode(event.target.value.toUpperCase());
                  setJoinError("");
                }}
                placeholder="1234"
                maxLength={8}
                autoComplete="off"
                autoCorrect="off"
                spellCheck={false}
                className="h-20 text-center font-display text-5xl font-normal tracking-wide placeholder:font-normal placeholder:text-ink/20"
              />
            </label>

            <div className="flex flex-col gap-1">
              <label htmlFor="player-name" className="text-lg font-bold">
                Your name
              </label>
              <div className="flex gap-2">
                <Input
                  id="player-name"
                  ref={nameInputRef}
                  value={playerName}
                  onChange={(event) => {
                    setPlayerName(event.target.value);
                    setJoinError("");
                  }}
                  onFocus={() => setNameFocused(true)}
                  onBlur={() => setNameFocused(false)}
                  placeholder={nameIdea}
                  maxLength={20}
                  autoComplete="given-name"
                  enterKeyHint="go"
                  className="h-14 min-w-0 flex-1 text-xl"
                />
                <Button
                  type="button"
                  variant="accent"
                  aria-label="Suggest a name"
                  className="h-14 w-14 shrink-0 px-0"
                  onClick={() => {
                    const idea = pickNameIdea(playerName || nameIdea);
                    setNameIdea(idea);
                    setPlayerName(idea);
                    setJoinError("");
                  }}
                >
                  <Dices key={nameIdea} className="animate-pop h-7 w-7" aria-hidden="true" />
                </Button>
              </div>
            </div>

            {joinError ? (
              <p role="alert" className="animate-shake font-semibold text-destructive">
                {joinError}
              </p>
            ) : null}

            <Button type="submit" size="xl" className="mt-1" disabled={!roomCode.trim() || !(playerName.trim() || nameIdea) || joining}>
              {joining ? <Loader2 className="h-7 w-7 animate-spin" aria-label="Joining" /> : "Let's go"}
            </Button>
          </form>
        </GameCard>

        <Button asChild variant="ghost" className="mt-5">
          <Link to="/" viewTransition>
            <ArrowLeft className="h-5 w-5" aria-hidden="true" />
            Back
          </Link>
        </Button>
      </div>
    </GameLayout>
  );
}
