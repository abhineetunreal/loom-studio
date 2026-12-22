// Embed mode — Loom Studio running inside a host site's iframe (e.g. the
// WordPress "Interactive Design Studio" page on carpetsbazaar.com).
//
// In embed mode the host page owns identity: it shows the only sign-in
// button and hands us an SSO token. We hide our own header / sign-in links
// and, when a sign-in is needed, ask the parent page to handle it via
// postMessage instead of showing Supabase's own auth screens.

import { useSyncExternalStore } from "react";

export const EMBED_COOKIE = "ls_embed";
export const EMBED_COOKIE_MAX_AGE = 60 * 60 * 24; // 1 day

/** Message posted to the parent window when the embedded studio needs a login. */
export const EMBED_SIGNIN_MESSAGE = "loom-studio:sign-in";

/** Cookie options for the embed flag — must be SameSite=None to live inside a 3rd-party iframe. */
export const embedCookieOptions = {
  path: "/",
  maxAge: EMBED_COOKIE_MAX_AGE,
  sameSite: "none" as const,
  secure: true,
  httpOnly: false,
};

/** Client-side check: are we rendered inside another page's iframe? */
export function isInIframe(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.self !== window.top;
  } catch {
    return true; // cross-origin access throws → definitely framed
  }
}

/** Ask the host page to start its own sign-in flow. */
export function requestHostSignIn(): void {
  if (typeof window === "undefined") return;
  window.parent.postMessage({ type: EMBED_SIGNIN_MESSAGE }, "*");
}

const noopSubscribe = () => () => {};

/**
 * React hook: true when embedded. `serverHint` is the ls_embed cookie value
 * known at render time; client-side iframe detection is the fallback.
 * Uses useSyncExternalStore so the value is stable and hydration-safe.
 */
export function useIsEmbedded(serverHint = false): boolean {
  return useSyncExternalStore(
    noopSubscribe,
    () => serverHint || isInIframe(),
    () => serverHint,
  );
}
