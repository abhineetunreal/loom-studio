"use client";

import { useState } from "react";

type Props = {
  /** Whether the user has already requested (server-provided initial state). */
  requested: boolean;
};

/**
 * Shown in the trial banner. A trial user (full catalogue, codes/save locked)
 * clicks this to explicitly ask the brand's team for full access — which fires
 * the notification and flags them in the admin list. Before they click, they
 * simply appear in the list as a known trial user with no request indication.
 */
export default function RequestAccessButton({ requested }: Props) {
  const [state, setState] = useState<"idle" | "sending" | "done">(
    requested ? "done" : "idle"
  );

  if (state === "done") {
    return (
      <span>
        Thanks — your request is in. We usually approve within a day; yarn codes
        and saving unlock once we have.
      </span>
    );
  }

  async function request() {
    setState("sending");
    try {
      const res = await fetch("/api/access/request", { method: "POST" });
      if (!res.ok) throw new Error("request failed");
      setState("done");
    } catch {
      setState("idle");
    }
  }

  return (
    <>
      <span>You have the full catalogue to explore.</span>
      <button
        type="button"
        onClick={request}
        disabled={state === "sending"}
        className="font-medium underline underline-offset-2 hover:text-amber-900 transition-colors disabled:opacity-50"
      >
        {state === "sending" ? "Sending…" : "Request full access to unlock yarn codes & saving →"}
      </button>
    </>
  );
}
