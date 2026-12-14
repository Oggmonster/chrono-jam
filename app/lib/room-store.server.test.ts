import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  advancePhase,
  applyRoomLobbySetup,
  endGame,
  getRoomState,
  removeParticipant,
  startGame,
  upsertGuessSubmission,
  upsertParticipant,
} from "~/lib/room-store.server";

const room = "T3ST";
const alex = { id: "alex", name: "Alex" };
const bea = { id: "bea", name: "Bea" };
const ids = (state: { participants: { id: string }[] }) => state.participants.map(({ id }) => id);

beforeEach(() => {
  vi.useFakeTimers({ now: 1_000_000 });
  globalThis.__chronojamRoomStore = undefined;
  upsertParticipant(room, alex);
  upsertParticipant(room, bea);
});

afterEach(() => {
  vi.useRealTimers();
});

describe("coming back to a room", () => {
  it("lets in a player whose phone was away when the host started", () => {
    vi.advanceTimersByTime(60_000);
    upsertParticipant(room, bea);
    expect(ids(getRoomState(room))).toEqual(["bea"]);

    expect(startGame(room).allowedPlayerIds).toContain("alex");
    expect(ids(upsertParticipant(room, alex))).toContain("alex");
  });

  it("keeps players and their answers through a long absence mid-game", () => {
    const started = startGame(room);
    const round = started.rounds[0]!;
    upsertGuessSubmission(room, { playerId: "alex", roundId: round.id, trackId: round.trackId, artistId: round.artistId });
    vi.advanceTimersByTime(10 * 60_000);

    const revealed = advancePhase(room, { phaseStartedAt: started.phaseStartedAt, skip: false });
    expect(ids(revealed)).toEqual(["alex", "bea"]);
    expect(revealed.scores.alex).toBe(2);
  });

  it("does not lose a player who reloads the page mid-game", () => {
    startGame(room);
    expect(ids(removeParticipant(room, "alex"))).toContain("alex");
  });

  it("gives a returning player a colour nobody else has", () => {
    removeParticipant(room, "alex");
    const colors = upsertParticipant(room, alex).participants.map(({ color }) => color);
    expect(new Set(colors).size).toBe(2);
  });

  it("still keeps out people who never joined before the start", () => {
    startGame(room);
    expect(ids(upsertParticipant(room, { id: "late", name: "Late" }))).not.toContain("late");
  });
});

describe("running the game", () => {
  it("moves one phase per request, however late or often it is asked", () => {
    const { phaseStartedAt } = startGame(room);
    expect(advancePhase(room, { phaseStartedAt, skip: false }).phase).toBe("LISTEN");

    vi.advanceTimersByTime(10 * 60_000);
    const revealed = advancePhase(room, { phaseStartedAt, skip: false });
    expect(revealed).toMatchObject({ phase: "REVEAL", roundIndex: 0, phaseStartedAt: Date.now() });
    expect(advancePhase(room, { phaseStartedAt, skip: true })).toBe(revealed);
  });

  it("stamps every change later than the one before", () => {
    const first = startGame(room);
    const second = advancePhase(room, { phaseStartedAt: first.phaseStartedAt, skip: true });
    expect(second.updatedAt).toBeGreaterThan(first.updatedAt);
  });

  it("returns everyone to the lobby when the host ends the game", () => {
    const started = startGame(room);
    const lobby = endGame(room);
    expect(lobby).toMatchObject({ lifecycle: "lobby", scores: {}, guessSubmissions: {}, playlistIds: started.playlistIds });
    expect(lobby.gameSongCount).toBe(started.gameSongCount);
    expect(ids(lobby)).toEqual(["alex", "bea"]);
  });

  it("ignores lobby settings while a game is running", () => {
    const started = startGame(room);
    expect(applyRoomLobbySetup(room, { playlistIds: started.playlistIds, songCount: 10 })).toBe(started);
  });
});
