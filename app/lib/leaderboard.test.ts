import { describe, expect, it } from "vitest";

import { buildLeaderboard, ordinal } from "~/lib/leaderboard";

const players = [
  { id: "a", name: "Alex", color: "#111" },
  { id: "b", name: "Bea", color: "#222" },
  { id: "c", name: "Cleo", color: "#333" },
  { id: "d", name: "Dana", color: "#444" },
];

describe("buildLeaderboard", () => {
  it("sorts by points, then name, and shares ranks on ties", () => {
    const board = buildLeaderboard(players, { a: 2, b: 5, d: 2 });
    expect(board.map(({ id, points, rank }) => [id, points, rank])).toEqual([
      ["b", 5, 1],
      ["a", 2, 2],
      ["d", 2, 2],
      ["c", 0, 4],
    ]);
  });
});

describe("ordinal", () => {
  it("handles the irregular ones", () => {
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 112].map(ordinal)).toEqual([
      "1st",
      "2nd",
      "3rd",
      "4th",
      "11th",
      "12th",
      "13th",
      "21st",
      "22nd",
      "112th",
    ]);
  });
});
