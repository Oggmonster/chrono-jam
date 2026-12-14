import { useEffect, useMemo, useRef, useState } from "react";
import type { Route } from "./+types/play-game";
import { flushSync } from "react-dom";
import { Link, useNavigate } from "react-router";
import { Check, DoorOpen, Home, X } from "lucide-react";

import { Confetti } from "~/components/game/confetti";
import {
  CatMascot,
  Equalizer,
  GameCard,
  GameLayout,
  GameTitle,
  RoundSting,
  type Scene,
} from "~/components/game/game-layout";
import { GuessField } from "~/components/game/guess-field";
import { CountUp, Podium, SetList, Standings } from "~/components/game/standings";
import { AlbumSleeve, VinylTimer } from "~/components/game/vinyl";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import type { AutocompleteItem } from "~/lib/autocomplete";
import { phaseDurations, useRoomState } from "~/lib/game-engine";
import { buildAutocompletePackForGamePack, loadGamePack, type CatalogAutocompletePack } from "~/lib/gamepack";
import { buildLeaderboard, ordinal } from "~/lib/leaderboard";
import { pickMusicQuote } from "~/lib/music-quotes";
import { usePlayerPresence } from "~/lib/player-presence";
import { getPlayerSession, type PlayerSession } from "~/lib/player-session";
import { cn } from "~/lib/utils";

export function meta({}: Route.MetaArgs) {
  return [{ title: "ChronoJam | Play" }];
}

type PendingGuess = {
  trackId: string;
  artistId: string;
};

type GuessFieldName = "track" | "artist";

const HURRY_SECONDS = 10;
const OWN_EDIT_GRACE_MS = 2_500;
const HOST_AWAY_MS = 4_000;

const verdicts = {
  2: { title: "Nailed it!", scene: "win", cat: "celebrate" },
  1: { title: "So close!", scene: "reveal", cat: "default" },
  0: { title: "Not this one", scene: "miss", cat: "chill" },
} as const;

export default function PlayGame({ params }: Route.ComponentProps) {
  const roomId = params.roomId;
  const navigate = useNavigate();
  const room = useRoomState(roomId, "player");
  const { state, round, remainingMs, synced } = room;
  const [playerSession, setPlayerSession] = useState<PlayerSession | null>(null);
  usePlayerPresence(playerSession, room.controls);

  const [autocomplete, setAutocomplete] = useState<CatalogAutocompletePack>({
    tracks: { items: [], prefixIndex: {} },
    artists: { items: [], prefixIndex: {} },
  });
  const playlistKey = state.playlistIds.join(",");
  const trackLookup = useMemo(
    () => new Map(autocomplete.tracks.items.map((item) => [item.id, item] as const)),
    [autocomplete.tracks.items],
  );
  const artistLookup = useMemo(
    () => new Map(autocomplete.artists.items.map((item) => [item.id, item] as const)),
    [autocomplete.artists.items],
  );

  const [trackQuery, setTrackQuery] = useState("");
  const [artistQuery, setArtistQuery] = useState("");
  const [selectedTrack, setSelectedTrack] = useState<AutocompleteItem | null>(null);
  const [selectedArtist, setSelectedArtist] = useState<AutocompleteItem | null>(null);
  const [focusedField, setFocusedField] = useState<GuessFieldName | null>(null);
  const [pendingGuess, setPendingGuess] = useState<PendingGuess | null>(null);
  const trackInputRef = useRef<HTMLInputElement | null>(null);
  const artistInputRef = useRef<HTMLInputElement | null>(null);

  const running = state.lifecycle === "running";
  const finished = state.lifecycle === "finished";
  const listening = running && state.phase === "LISTEN";
  const submission = playerSession ? state.guessSubmissions[`${playerSession.id}:${round.id}`] : undefined;
  const submittedTrackId = submission?.trackId ?? "";
  const submittedArtistId = submission?.artistId ?? "";
  const savedTrackId = pendingGuess?.trackId ?? selectedTrack?.id ?? submittedTrackId;
  const savedArtistId = pendingGuess?.artistId ?? selectedArtist?.id ?? submittedArtistId;
  const eligible = playerSession ? state.allowedPlayerIds.includes(playerSession.id) : false;
  const canEditGuess = listening && eligible;

  const leaderboard = useMemo(
    () => buildLeaderboard(state.participants, state.scores),
    [state.participants, state.scores],
  );
  const me = leaderboard.find((entry) => entry.id === playerSession?.id);
  const score = playerSession ? (state.scores[playerSession.id] ?? 0) : 0;
  const roundPlayers = state.roundBreakdowns[round.id]?.players;
  const myBreakdown = playerSession ? roundPlayers?.[playerSession.id] : undefined;
  const gains = useMemo(
    () =>
      Object.fromEntries(Object.values(roundPlayers ?? {}).map((player) => [player.playerId, player.points.total])),
    [roundPlayers],
  );

  useEffect(() => {
    setPlayerSession(getPlayerSession(roomId));
  }, [roomId]);

  useEffect(() => {
    let cancelled = false;

    const hydrateAutocomplete = async () => {
      try {
        const loaded = await loadGamePack(roomId, playlistKey.split(",").filter(Boolean));
        if (!cancelled) {
          setAutocomplete(buildAutocompletePackForGamePack(loaded.pack));
        }
      } catch {
        // Keep empty suggestions if catalog loading fails.
      }
    };

    void hydrateAutocomplete();
    return () => {
      cancelled = true;
    };
  }, [playlistKey, roomId]);

  // Fresh fields for every song.
  useEffect(() => {
    setTrackQuery("");
    setArtistQuery("");
    setSelectedTrack(null);
    setSelectedArtist(null);
    setPendingGuess(null);
    setFocusedField(null);
  }, [round.id]);

  useEffect(() => {
    if (!listening) {
      (document.activeElement as HTMLElement | null)?.blur?.();
    }
    window.scrollTo({ top: 0 });
  }, [listening, state.phase, state.lifecycle]);

  // The room is back in the lobby: wait there with everyone else.
  useEffect(() => {
    if (synced && !running && !finished) {
      navigate(`/play/lobby/${roomId}`, { replace: true, viewTransition: true });
    }
  }, [finished, navigate, roomId, running, synced]);

  // Adopt what the server has, e.g. after reloading the page mid-song.
  useEffect(() => {
    if (pendingGuess) {
      return;
    }

    const nextTrack = trackLookup.get(submittedTrackId);
    if (nextTrack && selectedTrack?.id !== nextTrack.id) {
      setSelectedTrack(nextTrack);
    } else if (!submittedTrackId && selectedTrack) {
      setSelectedTrack(null);
    }

    const nextArtist = artistLookup.get(submittedArtistId);
    if (nextArtist && selectedArtist?.id !== nextArtist.id) {
      setSelectedArtist(nextArtist);
    } else if (!submittedArtistId && selectedArtist) {
      setSelectedArtist(null);
    }
  }, [artistLookup, pendingGuess, selectedArtist, selectedTrack, submittedArtistId, submittedTrackId, trackLookup]);

  // A room update sent just before ours can still carry the old answer, so the player's own edit
  // wins for a moment before the room is trusted again.
  useEffect(() => {
    if (!pendingGuess) {
      return;
    }

    const settleTimer = window.setTimeout(() => setPendingGuess(null), OWN_EDIT_GRACE_MS);
    return () => window.clearTimeout(settleTimer);
  }, [pendingGuess]);

  const submitGuess = (trackId: string, artistId: string) => {
    if (!playerSession || !eligible) {
      return;
    }

    setPendingGuess({ trackId, artistId });
    room.controls.submitGuess({ playerId: playerSession.id, roundId: round.id, trackId, artistId });
  };

  const setFieldFocus = (field: GuessFieldName, focused: boolean) => {
    setFocusedField((current) => (focused ? field : current === field ? null : current));
  };

  const selectTrack = (item: AutocompleteItem) => {
    // The next field has to be in place before it gets the focus, or iOS scrolls to where it was.
    flushSync(() => {
      setSelectedTrack(item);
      setFocusedField(savedArtistId ? null : "artist");
      setTrackQuery("");
      submitGuess(item.id, savedArtistId);
    });
    // Jump ahead inside the tap, so phones keep the keyboard up.
    if (!savedArtistId) {
      artistInputRef.current?.focus({ preventScroll: true });
    }
  };

  const selectArtist = (item: AutocompleteItem) => {
    flushSync(() => {
      setSelectedArtist(item);
      setFocusedField(savedTrackId ? null : "track");
      setArtistQuery("");
      submitGuess(savedTrackId, item.id);
    });
    if (!savedTrackId) {
      trackInputRef.current?.focus({ preventScroll: true });
    }
  };

  const clearTrack = () => {
    // Render the input right away so it can be focused inside the tap (iOS ignores later focus calls).
    // The guess goes in the same update, or the old answer is adopted straight back from the room.
    flushSync(() => {
      setSelectedTrack(null);
      setFocusedField("track");
      submitGuess("", savedArtistId);
    });
    trackInputRef.current?.focus({ preventScroll: true });
  };

  const clearArtist = () => {
    flushSync(() => {
      setSelectedArtist(null);
      setFocusedField("artist");
      submitGuess(savedTrackId, "");
    });
    artistInputRef.current?.focus({ preventScroll: true });
  };

  const seconds = Math.ceil(remainingMs / 1000);
  const progress = running ? (remainingMs / phaseDurations[state.phase]) * 100 : 0;
  const typing = focusedField !== null;
  const urgent = listening && seconds <= HURRY_SECONDS;
  // Time is up but the host's phone, which runs the game, hasn't moved on.
  const hostAway = running && room.now - state.phaseEndsAt > HOST_AWAY_MS;
  const isLastRound = state.roundIndex >= state.rounds.length - 1;
  const bothLocked = Boolean(selectedTrack && selectedArtist);
  const trackCorrect = Boolean(myBreakdown?.guessCorrect.track);
  const artistCorrect = Boolean(myBreakdown?.guessCorrect.artist);
  const verdict = verdicts[(Number(trackCorrect) + Number(artistCorrect)) as 0 | 1 | 2];
  const scene: Scene = finished
    ? "finale"
    : listening
      ? urgent
        ? "hurry"
        : "listen"
      : running && state.phase === "REVEAL"
        ? eligible
          ? verdict.scene
          : "reveal"
        : "lobby";

  if (finished) {
    return (
      <GameLayout scene={scene} className="max-w-lg">
        <div className="flex flex-col gap-6">
          <div className="animate-pop pt-2 text-center">
            <GameTitle>{me ? (me.rank === 1 ? "You win!" : `You're ${ordinal(me.rank)}!`) : "That's a wrap!"}</GameTitle>
          </div>
          <Podium entries={leaderboard} />
          <GameCard className="p-5">
            <h2 className="mb-2 font-display text-2xl">Tonight's set list</h2>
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

  const header = (
    <header className="flex items-center justify-between gap-3">
      <Badge className="shrink-0">
        Song {state.roundIndex + 1}/{state.rounds.length}
      </Badge>
      {playerSession ? (
        <Badge variant="warning" className="min-w-0 shrink">
          <span className="truncate">{playerSession.name}</span>
          <CountUp value={score} className="font-display font-normal" />
        </Badge>
      ) : null}
    </header>
  );

  if (listening) {
    return (
      <GameLayout scene={scene} className="max-w-lg">
        <RoundSting key={state.roundIndex} round={state.roundIndex + 1} total={state.rounds.length} />
        {/* While typing on a phone everything above the field shrinks to one line, so the field, its
            list and the clock all fit above the keyboard without scrolling. */}
        <div className={cn("flex flex-col gap-4", typing && "pointer-coarse:gap-2")}>
          <div className={cn(typing && "pointer-coarse:hidden")}>{header}</div>

          <section className={cn("flex items-center gap-5", typing && "pointer-coarse:gap-3")}>
            <VinylTimer
              progress={progress}
              seconds={seconds}
              playing
              urgent={urgent}
              className={cn("w-[46vw] max-w-56 shrink-0", typing && "pointer-coarse:w-12")}
            />
            <div className={cn("min-w-0 flex-1", typing && "pointer-coarse:flex pointer-coarse:items-center pointer-coarse:gap-3")}>
              <p
                key={urgent ? seconds : "steady"}
                className={cn(
                  "animate-tick origin-left font-display text-7xl leading-none tabular-nums",
                  typing && "pointer-coarse:text-4xl",
                )}
              >
                {seconds}
              </p>
              <p className={cn("mt-1 text-balance text-lg font-semibold leading-tight", typing && "pointer-coarse:mt-0")}>
                {hostAway ? "Waiting for the host" : urgent ? "Hurry, lock it in!" : "What's this song?"}
              </p>
              <Equalizer
                bars={7}
                className={cn("mt-3 h-8 max-w-32", urgent ? "text-white" : "text-mint", typing && "pointer-coarse:hidden")}
              />
            </div>
          </section>

          {eligible ? (
            <section className="flex flex-col gap-4">
              <GuessField
                id="track-guess"
                label="Song"
                placeholder="Start typing the title"
                index={autocomplete.tracks}
                query={trackQuery}
                selected={selectedTrack}
                focused={focusedField === "track"}
                disabled={!canEditGuess}
                inputRef={trackInputRef}
                onFocusChange={(focused) => setFieldFocus("track", focused)}
                onQueryChange={setTrackQuery}
                onSelect={selectTrack}
                onClear={clearTrack}
              />
              <GuessField
                id="artist-guess"
                label="Artist"
                placeholder="Start typing the artist"
                index={autocomplete.artists}
                query={artistQuery}
                selected={selectedArtist}
                focused={focusedField === "artist"}
                disabled={!canEditGuess}
                inputRef={artistInputRef}
                onFocusChange={(focused) => setFieldFocus("artist", focused)}
                onQueryChange={setArtistQuery}
                onSelect={selectArtist}
                onClear={clearArtist}
              />
              {bothLocked ? (
                <div className="animate-pop flex items-center justify-center gap-4 pt-2" role="status">
                  <CatMascot variant="chill" size="md" className="animate-bob" />
                  <p className="max-w-40 text-balance font-display text-2xl leading-none">All locked in!</p>
                </div>
              ) : (
                <p className="text-center font-medium opacity-80">One point each. Change your mind until time runs out.</p>
              )}
            </section>
          ) : (
            <GameCard className="flex flex-col items-center gap-3 p-5 text-center">
              <CatMascot variant="thinking" size="md" />
              <p className="text-lg font-semibold">
                {playerSession
                  ? "This game started without you. Enjoy the music, you're in for the next one."
                  : "You haven't joined this room yet."}
              </p>
              {!playerSession ? (
                <Button asChild>
                  <Link to={`/play/join?room=${roomId}`} viewTransition>
                    Join the room
                  </Link>
                </Button>
              ) : null}
            </GameCard>
          )}
        </div>
      </GameLayout>
    );
  }

  const revealing = running && state.phase === "REVEAL";

  return (
    <GameLayout scene={scene} className="max-w-lg">
      {revealing && trackCorrect && artistCorrect ? <Confetti key={round.id} /> : null}
      <div className="flex flex-col gap-5">
        {header}

        {revealing ? (
          <>
            {eligible ? (
              <h1 className={cn("text-center font-display text-5xl leading-none", trackCorrect || artistCorrect ? "animate-stamp" : "animate-shake")}>
                {verdict.title}
              </h1>
            ) : null}
            <AlbumSleeve
              key={round.id}
              coverUrl={round.coverUrl}
              title={round.title}
              className="mx-auto w-[min(56vw,34dvh)]"
            />
            <div className="animate-slide-up text-center">
              <h2 className="text-balance font-display text-3xl leading-none">{round.title}</h2>
              <p className="mt-2 text-balance text-xl font-bold">
                {round.artist}, {round.year}
              </p>
            </div>
            {eligible ? (
              <div className="stagger-children grid grid-cols-2 gap-3">
                <ResultTile label="Song" guess={trackLookup.get(submittedTrackId)?.display} correct={trackCorrect} />
                <ResultTile label="Artist" guess={artistLookup.get(submittedArtistId)?.display} correct={artistCorrect} />
              </div>
            ) : null}
          </>
        ) : (
          <>
            <div className="flex items-center justify-between gap-4">
              <div>
                <h1 className="font-display text-3xl leading-none">
                  {!running ? "Hang tight" : isLastRound ? "And the winner is…" : "Get ready"}
                </h1>
                {running ? (
                  <p className="mt-2 text-lg font-bold">
                    {isLastRound ? "Results" : "Next song"} in{" "}
                    <span key={seconds} className="animate-tick inline-block font-display text-2xl">
                      {seconds}
                    </span>
                  </p>
                ) : null}
              </div>
              <CatMascot variant={verdict.cat} size="md" className="animate-bob shrink-0" />
            </div>
            <GameCard className="animate-slide-up p-3">
              <Standings entries={leaderboard} highlightId={playerSession?.id} gains={gains} />
            </GameCard>
            <p className="text-balance px-4 text-center text-lg font-medium">
              {pickMusicQuote(`${roomId}:${state.phaseStartedAt}:${state.roundIndex}`)}
            </p>
          </>
        )}
      </div>
    </GameLayout>
  );
}

function ResultTile({ label, guess, correct }: { label: string; guess?: string; correct: boolean }) {
  return (
    <div className={cn("sticker rounded-2xl px-4 py-3", correct ? "bg-mint" : "bg-white")}>
      <p className="flex items-center justify-between font-bold">
        {label}
        <span className="flex items-center gap-1 font-display text-lg">
          {correct ? (
            <>
              <Check className="h-5 w-5" strokeWidth={4} aria-label="Correct" />
              +1
            </>
          ) : (
            <X className="h-5 w-5 text-destructive" strokeWidth={4} aria-label="Wrong" />
          )}
        </span>
      </p>
      <p className={cn("truncate font-medium", !correct && guess && "line-through decoration-2", !guess && "text-ink-soft")}>
        {guess ?? "No guess"}
      </p>
    </div>
  );
}
