import { cookies } from "next/headers";
import { isLocale } from "@orbyte/shared";
import { Shell } from "@/components/Shell";
import { SessionProvider } from "@/lib/session";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const saved = (await cookies()).get("ob_admin_locale")?.value;
  return (
    <SessionProvider initialLocale={isLocale(saved) ? saved : "ar"} fallback={<div className="boot" aria-busy="true" />}>
      <Shell>{children}</Shell>
    </SessionProvider>
  );
}
