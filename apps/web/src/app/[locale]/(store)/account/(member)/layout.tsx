import type { Metadata } from "next";
import type { ReactNode } from "react";
import { AccountShell } from "@/components/account/Account";

export const metadata: Metadata = { robots: { index: false } };

export default function MemberLayout({ children }: { children: ReactNode }) {
  return (
    <div className="wrap page">
      <AccountShell>{children}</AccountShell>
    </div>
  );
}
