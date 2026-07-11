import { redirect } from "next/navigation";
import { SignupForm } from "@/components/auth/SignupForm";
import { getUser } from "@/lib/auth/session";

export const metadata = {
  title: "Create your account",
};

export default async function SignupPage({
  searchParams,
}: {
  searchParams: Promise<{ email?: string }>;
}) {
  // Already signed in? Don't show signup.
  if (await getUser()) redirect("/");
  // `email` prefills the field when a visitor arrives from the signup prompt.
  const { email } = await searchParams;
  return <SignupForm initialEmail={typeof email === "string" ? email : ""} />;
}
