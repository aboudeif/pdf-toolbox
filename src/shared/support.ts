/**
 * Support links (desktop v0.2.0).
 *
 * The Patreon URL has NOT been provided yet, so PATREON_URL stays empty
 * until Abdullah shares it. Nothing may invent a Patreon URL or
 * username here. While it is empty, `hasPatreonLink` is false and the
 * "Support the developer" link in the AppShell footer stays hidden.
 * `.github/FUNDING.yml` is also pending for the same reason — it needs
 * a real Patreon username.
 */
export const PATREON_URL = "";

export const hasPatreonLink = PATREON_URL.length > 0;
