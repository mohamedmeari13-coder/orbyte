import type { Metadata } from "next";
import { cookies } from "next/headers";
import { isLocale } from "@orbyte/shared";
import { LoginForm } from "./LoginForm";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage() {
  const saved = (await cookies()).get("ob_admin_locale")?.value;
  return (
    <main className="login" id="main">
      <LoginForm locale={isLocale(saved) ? saved : "ar"} />
    </main>
  );
}
