import type { AxeMatchers } from "vitest-axe/matchers";

/**
 * vitest-axe 0.1.0 augments the `Vi` namespace, which no longer exists in
 * Vitest 5 — `Assertion` now lives in the `vitest` module. Re-declare the
 * augmentation against the Vitest 5 location so `toHaveNoViolations` typechecks.
 *
 * The interfaces are intentionally empty: they exist only to merge the axe
 * matchers into Vitest's assertion types.
 */
/* eslint-disable @typescript-eslint/no-empty-object-type, @typescript-eslint/no-unused-vars */
declare module "vitest" {
  interface Assertion<R, T> extends AxeMatchers {}
  interface AsymmetricMatchersContaining extends AxeMatchers {}
}
/* eslint-enable @typescript-eslint/no-empty-object-type, @typescript-eslint/no-unused-vars */
