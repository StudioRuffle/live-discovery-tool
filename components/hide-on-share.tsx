"use client";

import { usePathname } from "next/navigation";

// The corner logo links into the facilitator tool, which a client reading a
// shared strategy at /s/... should never be sent to.
export function HideOnShare({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  return path?.startsWith("/s/") ? null : <>{children}</>;
}
