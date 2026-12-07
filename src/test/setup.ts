import "@testing-library/jest-dom/vitest";
import { afterEach, expect, vi } from "vitest";
import { cleanup } from "@testing-library/react";

// vitest-axe 0.1.0 ships an empty `vitest-axe/extend-expect` entry point
// (0 bytes in the installed package), so the matcher is never registered by
// importing it. Register the matcher directly instead. Neither the static
// import nor the dynamic import's types resolve the matcher (the package's
// matchers.d.ts re-exports it as a type-only declaration from a module with
// no runtime file), so the dynamic import — never elided by the compiler —
// is cast to the matcher shape Vitest expects.
type AxeMatcher = (results: unknown) => {
  actual: unknown;
  message: () => string;
  pass: boolean;
};
const { toHaveNoViolations } =
  (await import("vitest-axe/matchers")) as unknown as {
    toHaveNoViolations: AxeMatcher;
  };
expect.extend({ toHaveNoViolations });

// Vitest runs with globals: false, so Testing Library's auto-cleanup is not
// registered — unmount after every test instead.
afterEach(() => {
  cleanup();
});

// jsdom has no matchMedia; the theme provider reads the OS preference.
// Guarded: the engine stream's tests run in a node environment where
// `window` does not exist, and the shared setup file must not break them.
if (typeof window !== "undefined") {
  Object.defineProperty(window, "matchMedia", {
    value: vi.fn().mockImplementation((query: string) => ({
      addEventListener: vi.fn(),
      addListener: vi.fn(),
      dispatchEvent: vi.fn(),
      matches: false,
      media: query,
      onchange: null,
      removeEventListener: vi.fn(),
      removeListener: vi.fn(),
    })),
    writable: true,
  });
}
