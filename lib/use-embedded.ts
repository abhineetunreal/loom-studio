"use client";

import { useSyncExternalStore } from "react";
import { isInIframe } from "./embed";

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
