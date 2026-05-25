import { redirect } from "next/navigation";
import { SignupForm } from "@/components/auth/SignupForm";
import { getUser } from "@/lib/auth/session";

export const metadata = {
  title: "Create your account",
};

export default async function SignupPage() {
  // Already signed in? Don't show signup.
  if (await getUser()) redirect("/");
  return <SignupForm />;
}
