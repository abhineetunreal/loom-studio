"use client";

import Link from "next/link";
import { requestHostSignIn } from "@/lib/embed";
import { useIsEmbedded } from "@/lib/use-embedded";

type Props = {
  className?: string;
  children: React.ReactNode;
  /** Server-side knowledge that we're embedded (from the ls_embed cookie). */
  embedded?: boolean;
};

/**
 * Sign-in link that knows about embed mode.
 * - Standalone studio → normal link to /auth/signin (Supabase auth screens)
 * - Embedded in a host site → asks the parent page to sign the user in,
 *   so the host (WordPress) stays the single identity provider.
 */
export default function SignInLink({ className, children, embedded = false }: Props) {
  const framed = useIsEmbedded(embedded);

  if (framed) {
    return (
      <button type="button" onClick={requestHostSignIn} className={className}>
        {children}
      </button>
    );
  }

  return (
    <Link href="/auth/signin" className={className}>
      {children}
    </Link>
  );
}
