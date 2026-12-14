import { describe, expect, it } from "vitest";

import { nameIdeas, pickNameIdea } from "~/lib/name-ideas";

describe("name ideas", () => {
  it("fits the name field and has no doubles", () => {
    expect(nameIdeas.every((name) => name.length <= 20)).toBe(true);
    expect(new Set(nameIdeas).size).toBe(nameIdeas.length);
  });

  it("never suggests the same name twice in a row", () => {
    for (const random of [0, 0.5, 0.999]) {
      expect(pickNameIdea(nameIdeas[0], () => random)).not.toBe(nameIdeas[0]);
    }
  });
});
