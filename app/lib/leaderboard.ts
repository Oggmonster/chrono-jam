import type { RoomParticipant, RoomState } from "~/lib/game-engine";

export type LeaderboardEntry = {
  id: string;
  name: string;
  color: string;
  points: number;
  /** Players on equal points share a rank. */
  rank: number;
};

export function buildLeaderboard(
  participants: Pick<RoomParticipant, "id" | "name" | "color">[],
  scores: RoomState["scores"],
): LeaderboardEntry[] {
  const sorted = participants
    .map(({ id, name, color }) => ({ id, name, color, points: scores[id] ?? 0 }))
    .sort((a, b) => b.points - a.points || a.name.localeCompare(b.name));

  return sorted.map((entry) => ({
    ...entry,
    rank: sorted.findIndex((other) => other.points === entry.points) + 1,
  }));
}

export function ordinal(value: number) {
  const tens = value % 100;
  if (tens >= 11 && tens <= 13) {
    return `${value}th`;
  }

  return `${value}${{ 1: "st", 2: "nd", 3: "rd" }[value % 10] ?? "th"}`;
}
