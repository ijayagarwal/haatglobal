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
  if (await getUser()) redirect("/");
  const { next } = await searchParams;
  const safeNext = next?.startsWith("/") ? next : "/";
  return <LoginForm next={safeNext} />;
}
