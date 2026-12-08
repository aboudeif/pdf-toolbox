import { afterEach, describe, expect, it, vi } from "vitest";

import { PATREON_URL, hasPatreonLink } from "./support";

describe("Patreon wiring", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("has no Patreon URL yet — the link stays hidden until Abdullah provides one", () => {
    expect(PATREON_URL).toBe("");
    expect(hasPatreonLink).toBe(false);
  });
});
