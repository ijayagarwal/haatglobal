import { redirect } from "next/navigation";
import { LoginForm } from "@/components/auth/LoginForm";
import { getUser } from "@/lib/auth/session";
import { safeInternalPath } from "@/lib/security/safe-path";

export const metadata = {
  title: "Sign in",
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; email?: string }>;
}) {
  const { next, email } = await searchParams;
  // Same-site paths only — "//evil.com" also starts with a slash.
  const safeNext = safeInternalPath(next);
  // Already signed in → honour the intended destination, not the
  // homepage. A seller clicking "Already a seller? Sign in"
  // (/login?next=/seller) while holding a session was being bounced
  // to / — which read as "the sign-in button does nothing".
  if (await getUser()) redirect(safeNext);
  // `email` prefills the field when a buyer is sent here from signup after
  // hitting an already-registered address.
  return <LoginForm next={safeNext} email={typeof email === "string" ? email : undefined} />;
}
