import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { clampGameSongCount, defaultGameSongCount, parseGameSongCount } from "~/lib/game-settings";
import { defaultPlaylistIds } from "~/lib/gamepack";
import { mockRounds } from "~/lib/mock-room";
import { noteServerTime, serverNowMs } from "~/lib/server-clock";
import { buildTimelineEntries, clampTimelineInsertIndex, isTimelineInsertCorrect } from "~/lib/timeline";

export type RoomRound = {
  id: string;
  trackId: string;
  title: string;
  artistId: string;
  artist: string;
  year: number;
  spotifyUri: string;
  startMs: number;
  coverUrl?: string;
};

export type GamePhase = "LISTEN" | "REVEAL" | "INTERMISSION";
export type RoomLifecycle = "lobby" | "running" | "finished";
export type RoomParticipant = {
  id: string;
  name: string;
  color: string;
  joinedAt: number;
  lastSeenAt: number;
};

export type GuessSubmission = {
  playerId: string;
  roundId: string;
  trackId: string;
  artistId: string;
  submittedAt: number;
};

export type TimelineSubmission = {
  playerId: string;
  roundId: string;
  insertIndex: number;
  submittedAt: number;
};

export type PreloadReadiness = {
  playerId: string;
  gamePackLoaded: boolean;
  autocompleteLoaded: boolean;
  gamePackHash: string;
  updatedAt: number;
};

export type RoundPlayerBreakdown = {
  playerId: string;
  guessCorrect: {
    track: boolean;
    artist: boolean;
  };
  timelineCorrect: boolean;
  points: {
    track: number;
    artist: number;
    timeline: number;
    speed: number;
    total: number;
  };
};

export type RoundBreakdown = {
  roundId: string;
  resolvedAt: number;
  players: Record<string, RoundPlayerBreakdown>;
};

export type RoomState = {
  roomId: string;
  lifecycle: RoomLifecycle;
  phase: GamePhase;
  roundIndex: number;
  phaseStartedAt: number;
  phaseEndsAt: number;
  updatedAt: number;
  participants: RoomParticipant[];
  allowedPlayerIds: string[];
  guessSubmissions: Record<string, GuessSubmission>;
  timelineSubmissions: Record<string, TimelineSubmission>;
  preloadReadiness: Record<string, PreloadReadiness>;
  playlistIds: string[];
  gameSongCount: number;
  rounds: RoomRound[];
  timelineRoundIds: string[];
  scores: Record<string, number>;
  roundBreakdowns: Record<string, RoundBreakdown>;
};

type RoomRole = "host" | "player";

export const serverTimeHeader = "X-Server-Time";
const REQUEST_TIMEOUT_MS = 6_000;
const COMMAND_ATTEMPTS = 4;
const COMMAND_RETRY_MS = 700;

type RoomCommand =
  | { type: "start_game" }
  | { type: "advance_phase"; phaseStartedAt: number; skip: boolean }
  | { type: "end_game" }
  | { type: "upsert_participant"; participant: Pick<RoomParticipant, "id" | "name"> }
  | { type: "remove_participant"; participantId: string }
  | {
      type: "submit_guess";
      submission: Pick<GuessSubmission, "playerId" | "roundId" | "trackId" | "artistId">;
    }
  | {
      type: "submit_timeline";
      submission: Pick<TimelineSubmission, "playerId" | "roundId" | "insertIndex">;
    }
  | {
      type: "update_preload";
      readiness: Pick<
        PreloadReadiness,
        "playerId" | "gamePackLoaded" | "autocompleteLoaded" | "gamePackHash"
      >;
    }
  | {
      type: "update_playlist_ids";
      playlistIds: string[];
    }
  | {
      type: "update_game_song_count";
      songCount: number;
    }
  | {
      type: "apply_lobby_setup";
      setup: {
        playlistIds: string[];
        songCount: number;
      };
    };

type RoomHookResult = {
  state: RoomState;
  now: number;
  round: RoomRound;
  remainingMs: number;
  /** False until the server's version of the room has arrived; until then `state` is a placeholder. */
  synced: boolean;
  controls: {
    startGame: () => Promise<boolean>;
    skipPhase: () => void;
    endGame: () => Promise<boolean>;
    upsertParticipant: (participant: Pick<RoomParticipant, "id" | "name">) => void;
    removeParticipant: (participantId: string) => void;
    submitGuess: (
      submission: Pick<GuessSubmission, "playerId" | "roundId" | "trackId" | "artistId">,
    ) => void;
    submitTimeline: (
      submission: Pick<TimelineSubmission, "playerId" | "roundId" | "insertIndex">,
    ) => void;
    updatePreload: (
      readiness: Pick<
        PreloadReadiness,
        "playerId" | "gamePackLoaded" | "autocompleteLoaded" | "gamePackHash"
      >,
    ) => void;
    updatePlaylistIds: (playlistIds: string[]) => void;
    updateGameSongCount: (songCount: number) => void;
    applyLobbySetup: (setup: { playlistIds: string[]; songCount: number }) => Promise<boolean>;
  };
};

const phaseOrder: GamePhase[] = ["LISTEN", "REVEAL", "INTERMISSION"];

const phaseDurationsMs: Record<GamePhase, number> = {
  LISTEN: 45_000,
  REVEAL: 8_000,
  INTERMISSION: 8_000,
};

function fallbackRounds(): RoomRound[] {
  return mockRounds.map((round) => ({
    id: round.id,
    trackId: round.trackId,
    title: round.title,
    artistId: round.artistId,
    artist: round.artist,
    year: round.year,
    spotifyUri: round.spotifyUri,
    startMs: round.startMs,
    coverUrl: round.coverUrl,
  }));
}

const scoringPoints = {
  track: 1,
  artist: 1,
};

function nowMs() {
  return Date.now();
}

function apiRoomPath(roomId: string) {
  return `/api/room/${encodeURIComponent(roomId)}`;
}

function apiRoomEventsPath(roomId: string) {
  return `/api/room/${encodeURIComponent(roomId)}/events`;
}

/** A phone waking up can leave requests hanging forever, so every one gets a time limit. */
async function requestRoomState(roomId: string, command?: RoomCommand) {
  const abort = new AbortController();
  const timeout = setTimeout(() => abort.abort(), REQUEST_TIMEOUT_MS);
  const sentAt = Date.now();

  try {
    const response = await fetch(apiRoomPath(roomId), {
      method: command ? "POST" : "GET",
      credentials: "same-origin",
      cache: "no-store",
      signal: abort.signal,
      headers: {
        Accept: "application/json",
        ...(command ? { "Content-Type": "application/json" } : {}),
      },
      body: command ? JSON.stringify(command) : undefined,
    });
    noteServerTime(Number(response.headers.get(serverTimeHeader)), sentAt, Date.now());

    if (!response.ok) {
      throw new Error(`Room request failed (${response.status})`);
    }

    return normalizeRoomState((await response.json()) as RoomState);
  } finally {
    clearTimeout(timeout);
  }
}

function fetchRoomStateFromServer(roomId: string) {
  return requestRoomState(roomId);
}

function postRoomCommand(roomId: string, command: RoomCommand) {
  return requestRoomState(roomId, command);
}

/** For commands that must not get lost to a short network drop. Returns null if it never got through. */
async function postRoomCommandWithRetry(
  roomId: string,
  command: RoomCommand,
  stillWanted: () => boolean = () => true,
) {
  for (let attempt = 0; attempt < COMMAND_ATTEMPTS && stillWanted(); attempt += 1) {
    if (attempt > 0) {
      await new Promise((resolve) => setTimeout(resolve, COMMAND_RETRY_MS));
      if (!stillWanted()) {
        return null;
      }
    }

    try {
      return await postRoomCommand(roomId, command);
    } catch {
      // Try again below.
    }
  }

  return null;
}

function normalizeRoomState(state: RoomState): RoomState {
  const phase: GamePhase =
    state.phase === "REVEAL" || state.phase === "INTERMISSION" ? state.phase : "LISTEN";
  const allowedPlayerIds = Array.isArray(state.allowedPlayerIds)
    ? [
        ...new Set(
          state.allowedPlayerIds.filter(
            (id): id is string => typeof id === "string" && id.trim().length > 0,
          ),
        ),
      ]
    : [...new Set(state.participants.map((participant) => participant.id))];
  const playlistIds = Array.isArray(state.playlistIds)
    ? [
        ...new Set(
          state.playlistIds.filter(
            (playlistId): playlistId is string =>
              typeof playlistId === "string" && playlistId.trim().length > 0,
          ),
        ),
      ]
    : [...defaultPlaylistIds];
  const rounds = Array.isArray(state.rounds)
    ? state.rounds.filter(
        (round): round is RoomRound =>
          typeof round?.id === "string" &&
          round.id.trim().length > 0 &&
          typeof round?.trackId === "string" &&
          round.trackId.trim().length > 0 &&
          typeof round?.title === "string" &&
          round.title.trim().length > 0 &&
          typeof round?.artistId === "string" &&
          round.artistId.trim().length > 0 &&
          typeof round?.artist === "string" &&
          round.artist.trim().length > 0 &&
          typeof round?.year === "number" &&
          Number.isFinite(round.year) &&
          typeof round?.spotifyUri === "string" &&
          round.spotifyUri.trim().length > 0 &&
          typeof round?.startMs === "number" &&
          Number.isFinite(round.startMs) &&
          (typeof round?.coverUrl === "undefined" ||
            (typeof round.coverUrl === "string" && round.coverUrl.trim().length > 0)),
      )
    : [];
  const safeRounds = rounds.length > 0 ? rounds : fallbackRounds();
  const roundIdSet = new Set(safeRounds.map((round) => round.id));
  const parsedRoundIndex = Number.isFinite(Number(state.roundIndex)) ? Math.floor(Number(state.roundIndex)) : 0;
  const maxRoundIndex = Math.max(0, safeRounds.length - 1);
  const gameSongCount = clampGameSongCount(
    parseGameSongCount((state as { gameSongCount?: unknown }).gameSongCount) ?? safeRounds.length,
    safeRounds.length,
    defaultGameSongCount,
  );

  return {
    ...state,
    phase,
    roundIndex: Math.max(0, Math.min(maxRoundIndex, parsedRoundIndex)),
    allowedPlayerIds,
    playlistIds: playlistIds.length > 0 ? playlistIds : [...defaultPlaylistIds],
    gameSongCount,
    rounds: safeRounds,
    guessSubmissions:
      state.guessSubmissions && typeof state.guessSubmissions === "object" ? state.guessSubmissions : {},
    timelineSubmissions:
      state.timelineSubmissions && typeof state.timelineSubmissions === "object" ? state.timelineSubmissions : {},
    preloadReadiness:
      state.preloadReadiness && typeof state.preloadReadiness === "object" ? state.preloadReadiness : {},
    timelineRoundIds: Array.isArray(state.timelineRoundIds)
      ? state.timelineRoundIds.filter((roundId) => roundIdSet.has(roundId))
      : [],
    scores: state.scores && typeof state.scores === "object" ? state.scores : {},
    roundBreakdowns:
      state.roundBreakdowns && typeof state.roundBreakdowns === "object" ? state.roundBreakdowns : {},
  };
}

export function createLobbyState(roomId: string, at = nowMs()): RoomState {
  const rounds = fallbackRounds();
  return {
    roomId,
    lifecycle: "lobby",
    phase: "LISTEN",
    roundIndex: 0,
    phaseStartedAt: at,
    phaseEndsAt: at,
    updatedAt: at,
    participants: [],
    allowedPlayerIds: [],
    guessSubmissions: {},
    timelineSubmissions: {},
    preloadReadiness: {},
    playlistIds: [...defaultPlaylistIds],
    gameSongCount: clampGameSongCount(defaultGameSongCount, rounds.length, defaultGameSongCount),
    rounds,
    timelineRoundIds: [],
    scores: {},
    roundBreakdowns: {},
  };
}

function withPhase(
  state: RoomState,
  phase: GamePhase,
  roundIndex: number,
  at: number,
  lifecycle: RoomLifecycle,
): RoomState {
  return {
    ...state,
    lifecycle,
    phase,
    roundIndex,
    phaseStartedAt: at,
    phaseEndsAt: lifecycle === "running" ? at + phaseDurationsMs[phase] : at,
    updatedAt: at,
  };
}

export function startRoomGame(state: RoomState, at = nowMs()): RoomState {
  // Everyone who has joined the room may play, also those whose phone is asleep or in another app at
  // the moment the host starts.
  const lockedPlayerIds = [
    ...new Set([...state.allowedPlayerIds, ...state.participants.map((participant) => participant.id)]),
  ];
  return {
    ...withPhase(state, "LISTEN", 0, at, "running"),
    allowedPlayerIds: lockedPlayerIds,
    guessSubmissions: {},
    timelineSubmissions: {},
    preloadReadiness: {},
    timelineRoundIds: [],
    scores: {},
    roundBreakdowns: {},
  };
}

export function advanceRoomPhase(state: RoomState, at = nowMs()): RoomState {
  if (state.lifecycle !== "running") {
    return state;
  }

  const phaseIndex = phaseOrder.indexOf(state.phase);
  const nextPhase = phaseOrder[(phaseIndex + 1) % phaseOrder.length];

  if (state.phase === "INTERMISSION") {
    const isLastRound = state.roundIndex >= state.rounds.length - 1;
    if (isLastRound) {
      return {
        ...state,
        lifecycle: "finished",
        phase: "REVEAL",
        phaseStartedAt: at,
        phaseEndsAt: at,
        updatedAt: at,
      };
    }

    return withPhase(state, "LISTEN", state.roundIndex + 1, at, "running");
  }

  if (state.phase === "LISTEN" && nextPhase === "REVEAL") {
    const resolved = resolveRoundIfNeeded(state, at);
    return withPhase(resolved, nextPhase, resolved.roundIndex, at, "running");
  }

  return withPhase(state, nextPhase, state.roundIndex, at, "running");
}

function guessSubmissionKey(playerId: string, roundId: string) {
  return `${playerId}:${roundId}`;
}

function timelineSubmissionKey(playerId: string, roundId: string) {
  return `${playerId}:${roundId}`;
}

function timelineEntriesForState(state: RoomState) {
  return buildTimelineEntries(state.timelineRoundIds, state.rounds);
}

function isTimelinePlacementCorrect(state: RoomState, round: RoomRound, insertIndex: number) {
  const entries = timelineEntriesForState(state);
  return isTimelineInsertCorrect(entries, round.year, insertIndex);
}

function ensureScoreKeys(state: RoomState) {
  const scores = { ...state.scores };
  for (const playerId of state.allowedPlayerIds) {
    if (typeof scores[playerId] !== "number") {
      scores[playerId] = 0;
    }
  }
  return scores;
}

function resolveRoundIfNeeded(state: RoomState, at = nowMs()): RoomState {
  const round = getActiveRound(state);
  if (state.roundBreakdowns[round.id]) {
    return state;
  }

  const scores = ensureScoreKeys(state);
  const players: Record<string, RoundPlayerBreakdown> = {};

  for (const playerId of state.allowedPlayerIds) {
    const guess = state.guessSubmissions[guessSubmissionKey(playerId, round.id)];
    const trackCorrect = guess?.trackId === round.trackId;
    const artistCorrect = guess?.artistId === round.artistId;
    const trackPoints = trackCorrect ? scoringPoints.track : 0;
    const artistPoints = artistCorrect ? scoringPoints.artist : 0;
    const total = trackPoints + artistPoints;

    scores[playerId] = (scores[playerId] ?? 0) + total;
    players[playerId] = {
      playerId,
      guessCorrect: {
        track: trackCorrect,
        artist: artistCorrect,
      },
      timelineCorrect: false,
      points: {
        track: trackPoints,
        artist: artistPoints,
        timeline: 0,
        speed: 0,
        total,
      },
    };
  }

  return {
    ...state,
    scores,
    timelineRoundIds: state.timelineRoundIds.includes(round.id) ? state.timelineRoundIds : [...state.timelineRoundIds, round.id],
    roundBreakdowns: {
      ...state.roundBreakdowns,
      [round.id]: {
        roundId: round.id,
        resolvedAt: at,
        players,
      },
    },
    updatedAt: at,
  };
}

function submitGuessInState(
  roomState: RoomState,
  submission: Pick<GuessSubmission, "playerId" | "roundId" | "trackId" | "artistId">,
  at = nowMs(),
) {
  const playerId = submission.playerId.trim();
  const roundId = submission.roundId.trim();
  const trackId = submission.trackId.trim();
  const artistId = submission.artistId.trim();
  if (!playerId || !roundId) {
    return roomState;
  }

  const key = guessSubmissionKey(playerId, roundId);
  if (roomState.lifecycle === "running" && !roomState.allowedPlayerIds.includes(playerId)) {
    return roomState;
  }

  if (!trackId && !artistId) {
    if (!roomState.guessSubmissions[key]) {
      return roomState;
    }

    const nextGuessSubmissions = { ...roomState.guessSubmissions };
    delete nextGuessSubmissions[key];

    return {
      ...roomState,
      guessSubmissions: nextGuessSubmissions,
      updatedAt: roomState.updatedAt,
    };
  }

  return {
    ...roomState,
    guessSubmissions: {
      ...roomState.guessSubmissions,
      [key]: {
        playerId,
        roundId,
        trackId,
        artistId,
        submittedAt: at,
      },
    },
    updatedAt: roomState.updatedAt,
  };
}

function submitTimelineInState(
  roomState: RoomState,
  submission: Pick<TimelineSubmission, "playerId" | "roundId" | "insertIndex">,
  at = nowMs(),
) {
  const playerId = submission.playerId.trim();
  const roundId = submission.roundId.trim();
  if (!playerId || !roundId || !Number.isFinite(submission.insertIndex)) {
    return roomState;
  }

  const key = timelineSubmissionKey(playerId, roundId);
  const guessKey = guessSubmissionKey(playerId, roundId);

  if (roomState.lifecycle === "running" && !roomState.allowedPlayerIds.includes(playerId)) {
    return roomState;
  }

  if (!roomState.guessSubmissions[guessKey]) {
    return roomState;
  }

  const clampedInsertIndex = clampTimelineInsertIndex(
    submission.insertIndex,
    timelineEntriesForState(roomState).length,
  );

  return {
    ...roomState,
    timelineSubmissions: {
      ...roomState.timelineSubmissions,
      [key]: {
        playerId,
        roundId,
        insertIndex: clampedInsertIndex,
        submittedAt: roomState.timelineSubmissions[key]?.submittedAt ?? at,
      },
    },
    updatedAt: roomState.updatedAt,
  };
}

function updatePreloadReadinessInState(
  roomState: RoomState,
  readiness: Pick<
    PreloadReadiness,
    "playerId" | "gamePackLoaded" | "autocompleteLoaded" | "gamePackHash"
  >,
  at = nowMs(),
) {
  const playerId = readiness.playerId.trim();
  if (!playerId) {
    return roomState;
  }

  const nextReadiness: PreloadReadiness = {
    playerId,
    gamePackLoaded: Boolean(readiness.gamePackLoaded),
    autocompleteLoaded: Boolean(readiness.autocompleteLoaded),
    gamePackHash: readiness.gamePackHash.trim(),
    updatedAt: at,
  };

  const existing = roomState.preloadReadiness[playerId];
  if (
    existing &&
    existing.gamePackLoaded === nextReadiness.gamePackLoaded &&
    existing.autocompleteLoaded === nextReadiness.autocompleteLoaded &&
    existing.gamePackHash === nextReadiness.gamePackHash
  ) {
    return roomState;
  }

  return {
    ...roomState,
    preloadReadiness: {
      ...roomState.preloadReadiness,
      [playerId]: nextReadiness,
    },
    updatedAt: roomState.updatedAt,
  };
}

function updatePlaylistIdsInState(roomState: RoomState, playlistIds: string[]) {
  const sanitized = [
    ...new Set(
      playlistIds
        .map((playlistId) => playlistId.trim())
        .filter((playlistId) => playlistId.length > 0),
    ),
  ];
  const nextPlaylistIds = sanitized.length > 0 ? sanitized : [...defaultPlaylistIds];
  if (nextPlaylistIds.join(",") === roomState.playlistIds.join(",")) {
    return roomState;
  }

  return {
    ...roomState,
    playlistIds: nextPlaylistIds,
    preloadReadiness: {},
    updatedAt: roomState.updatedAt,
  };
}

function updateGameSongCountInState(roomState: RoomState, songCount: number) {
  const parsed = parseGameSongCount(songCount);
  if (parsed === null) {
    return roomState;
  }

  const nextGameSongCount = clampGameSongCount(parsed, roomState.rounds.length, roomState.gameSongCount);
  if (nextGameSongCount === roomState.gameSongCount) {
    return roomState;
  }

  return {
    ...roomState,
    gameSongCount: nextGameSongCount,
    updatedAt: roomState.updatedAt,
  };
}

function getActiveRound(state: RoomState) {
  const rounds = state.rounds.length > 0 ? state.rounds : fallbackRounds();
  return rounds[Math.min(state.roundIndex, rounds.length - 1)]!;
}

export function useRoomState(roomId: string, role: RoomRole): RoomHookResult {
  const [state, setState] = useState<RoomState>(() => createLobbyState(roomId, 0));
  const [synced, setSynced] = useState(false);
  const [now, setNow] = useState<number>(() => serverNowMs());
  const stateRef = useRef(state);
  const advancingPhaseRef = useRef<number | null>(null);
  const latestGuessRef = useRef(0);

  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  // The server stamps every change with a rising `updatedAt`, so "newer" never depends on the
  // clocks of the phones. Local guesses keep the stamp they were based on.
  const syncRemoteIfNewer = useCallback(
    (remote: RoomState) => {
      if (remote.roomId !== roomId) {
        return;
      }

      setState((current) =>
        current.roomId !== remote.roomId || remote.updatedAt > current.updatedAt ? remote : current,
      );
      setSynced(true);
    },
    [roomId],
  );

  useEffect(() => {
    let disposed = false;
    let polling = false;

    setSynced(false);
    setState((current) => (current.roomId === roomId ? current : createLobbyState(roomId, 0)));

    const poll = async () => {
      if (polling) {
        return;
      }

      polling = true;
      try {
        const remote = await fetchRoomStateFromServer(roomId);
        if (!disposed) {
          syncRemoteIfNewer(remote);
        }
      } catch {
        // The next poll is a second away.
      } finally {
        polling = false;
      }
    };

    // Catch up at once when the phone returns from another app, instead of on the next tick.
    const onReturn = () => {
      if (document.visibilityState === "visible") {
        void poll();
      }
    };

    void poll();
    // Keep polling active even with SSE as a safety net for buffered/proxy-delayed streams.
    const pollTimer = window.setInterval(() => void poll(), 1_000);
    document.addEventListener("visibilitychange", onReturn);
    window.addEventListener("pageshow", onReturn);
    window.addEventListener("online", onReturn);

    const eventSource = "EventSource" in window ? new EventSource(apiRoomEventsPath(roomId)) : null;
    eventSource?.addEventListener("room_state", (event) => {
      if (disposed) {
        return;
      }

      try {
        syncRemoteIfNewer(normalizeRoomState(JSON.parse((event as MessageEvent<string>).data) as RoomState));
      } catch {
        // Ignore malformed events.
      }
    });

    return () => {
      disposed = true;
      window.clearInterval(pollTimer);
      document.removeEventListener("visibilitychange", onReturn);
      window.removeEventListener("pageshow", onReturn);
      window.removeEventListener("online", onReturn);
      eventSource?.close();
    };
  }, [roomId, syncRemoteIfNewer]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNow(serverNowMs());
    }, 250);

    return () => {
      window.clearInterval(timer);
    };
  }, []);

  /** Asks the server for the next phase. Naming the current one makes repeated requests harmless. */
  const advancePhase = useCallback(
    async (skip: boolean) => {
      const { lifecycle, phaseStartedAt } = stateRef.current;
      if (lifecycle !== "running" || advancingPhaseRef.current === phaseStartedAt) {
        return;
      }

      advancingPhaseRef.current = phaseStartedAt;
      try {
        syncRemoteIfNewer(await postRoomCommand(roomId, { type: "advance_phase", phaseStartedAt, skip }));
      } catch {
        // The host's clock below asks again.
      } finally {
        advancingPhaseRef.current = null;
      }
    },
    [roomId, syncRemoteIfNewer],
  );

  // The host's page drives the clock, because that is where the music plays: while the host is away
  // the game waits instead of running through songs nobody hears.
  useEffect(() => {
    if (role !== "host") {
      return;
    }

    const tickTimer = window.setInterval(() => {
      if (stateRef.current.lifecycle === "running" && serverNowMs() >= stateRef.current.phaseEndsAt) {
        void advancePhase(false);
      }
    }, 250);

    return () => {
      window.clearInterval(tickTimer);
    };
  }, [advancePhase, role]);

  const controls = useMemo(() => {
    const sendAsHost = async (command: RoomCommand) => {
      if (role !== "host") {
        return false;
      }

      const remote = await postRoomCommandWithRetry(roomId, command);
      if (remote) {
        syncRemoteIfNewer(remote);
      }
      return remote !== null;
    };

    return {
      startGame: () => sendAsHost({ type: "start_game" }),
      skipPhase: () => {
        if (role === "host") {
          void advancePhase(true);
        }
      },
      endGame: () => sendAsHost({ type: "end_game" }),
      upsertParticipant: (participant: Pick<RoomParticipant, "id" | "name">) => {
        // Always sent: this is also how the server knows the player is still around.
        void postRoomCommand(roomId, { type: "upsert_participant", participant })
          .then(syncRemoteIfNewer)
          .catch(() => {
            // The next heartbeat is seconds away.
          });
      },
      removeParticipant: (participantId: string) => {
        void postRoomCommand(roomId, { type: "remove_participant", participantId })
          .then(syncRemoteIfNewer)
          .catch(() => {
            // The server drops silent players from the lobby by itself.
          });
      },
      submitGuess: (submission: Pick<GuessSubmission, "playerId" | "roundId" | "trackId" | "artistId">) => {
        const guessNumber = latestGuessRef.current + 1;
        latestGuessRef.current = guessNumber;
        setState((prevState) => submitGuessInState(prevState, submission));
        // A retry must never overwrite an answer the player has changed since.
        void postRoomCommandWithRetry(
          roomId,
          { type: "submit_guess", submission },
          () => latestGuessRef.current === guessNumber,
        ).then((remote) => {
          if (remote && latestGuessRef.current === guessNumber) {
            syncRemoteIfNewer(remote);
          }
        });
      },
      submitTimeline: (submission: Pick<TimelineSubmission, "playerId" | "roundId" | "insertIndex">) => {
        setState((prevState) => {
          const nextState = submitTimelineInState(prevState, submission);
          if (nextState !== prevState) {
            void postRoomCommand(roomId, {
              type: "submit_timeline",
              submission,
            })
              .then((remote) => {
                syncRemoteIfNewer(remote);
              })
              .catch(() => {
                // Best-effort in local dev.
              });
          }
          return nextState;
        });
      },
      updatePreload: (
        readiness: Pick<
          PreloadReadiness,
          "playerId" | "gamePackLoaded" | "autocompleteLoaded" | "gamePackHash"
        >,
      ) => {
        setState((prevState) => updatePreloadReadinessInState(prevState, readiness));
        void postRoomCommand(roomId, {
          type: "update_preload",
          readiness,
        })
          .then((remote) => {
            syncRemoteIfNewer(remote);
          })
          .catch(() => {
            // Best-effort in local dev.
          });
      },
      updatePlaylistIds: (playlistIds: string[]) => {
        if (role !== "host") {
          return;
        }

        setState((prevState) => {
          const nextState = updatePlaylistIdsInState(prevState, playlistIds);
          if (nextState !== prevState) {
            void postRoomCommand(roomId, {
              type: "update_playlist_ids",
              playlistIds,
            })
              .then((remote) => {
                syncRemoteIfNewer(remote);
              })
              .catch(() => {
                // Best-effort in local dev.
              });
          }
          return nextState;
        });
      },
      updateGameSongCount: (songCount: number) => {
        if (role !== "host") {
          return;
        }

        setState((prevState) => updateGameSongCountInState(prevState, songCount));
        void postRoomCommand(roomId, {
          type: "update_game_song_count",
          songCount,
        })
          .then((remote) => {
            syncRemoteIfNewer(remote);
          })
          .catch(() => {
            // Best-effort in local dev.
          });
      },
      // Not applied locally first: the server draws the songs.
      applyLobbySetup: (setup: { playlistIds: string[]; songCount: number }) =>
        sendAsHost({ type: "apply_lobby_setup", setup }),
    };
  }, [advancePhase, role, roomId, syncRemoteIfNewer]);

  const round = getActiveRound(state);
  const remainingMs = state.lifecycle === "running" ? Math.max(0, state.phaseEndsAt - now) : 0;

  return {
    state,
    now,
    round,
    remainingMs,
    synced,
    controls,
  };
}

export function phaseLabel(phase: GamePhase) {
  return phase.charAt(0) + phase.slice(1).toLowerCase();
}

export const phaseDurations = phaseDurationsMs;
