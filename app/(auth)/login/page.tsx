import { redirect } from "next/navigation";
import { LoginForm } from "@/components/auth/LoginForm";
import { getUser } from "@/lib/auth/session";

export const metadata = {
  title: "Sign in",
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const { next } = await searchParams;
  const safeNext = next?.startsWith("/") ? next : "/";
  // Already signed in → honour the intended destination, not the
  // homepage. A seller clicking "Already a seller? Sign in"
  // (/login?next=/seller) while holding a session was being bounced
  // to / — which read as "the sign-in button does nothing".
  if (await getUser()) redirect(safeNext);
  return <LoginForm next={safeNext} />;
}
