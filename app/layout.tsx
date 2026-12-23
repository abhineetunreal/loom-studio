// Root layout — minimal shell shared by all route groups.
// AppShell wrapping is done in (main)/layout.tsx, not here.
// Share pages in (share)/ render without AppShell.

import type { Metadata } from "next";
import { Figtree } from "next/font/google";
import { getCurrentTenant } from "@/lib/tenant";
import DiagnosticsScript from "@/components/bug-report/DiagnosticsScript";
import BugReporter from "@/components/bug-report/BugReporter";
import "./globals.css";

const figtree = Figtree({
  variable: "--font-figtree",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

export async function generateMetadata(): Promise<Metadata> {
  const tenant = await getCurrentTenant();
  const title = tenant?.displayName ?? tenant?.name ?? "Loom Studio";
  return {
    title,
    description: "Browse and customize hand-knotted rug designs.",
    icons: tenant?.faviconUrl ? { icon: tenant.faviconUrl } : undefined,
  };
}

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${figtree.variable} h-full antialiased`}>
      <body className="h-full flex flex-col bg-cb-page text-cb-primary">
        <DiagnosticsScript />
        {children}
        <BugReporter />
      </body>
    </html>
  );
}
