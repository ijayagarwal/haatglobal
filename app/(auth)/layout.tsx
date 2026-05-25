import Link from "next/link";
import { Wordmark } from "@/components/brand/Wordmark";

/**
 * Auth surface layout — calm, centred, single-column. Used by signup, login,
 * and seller signup. Bone canvas, wordmark up top, generous breathing room.
 */
export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="bg-bone text-ink flex min-h-screen flex-col">
      <header className="flex items-center justify-between px-6 py-6 md:px-12">
        <Link href="/" aria-label="haat home">
          <Wordmark variant="full" size={32} />
        </Link>
        <Link href="/" className="text-body-sm text-stone hover:text-ink transition-colors">
          ← Back to haat
        </Link>
      </header>
      <main className="flex flex-1 items-center justify-center px-6 py-12">
        <div className="w-full max-w-md">{children}</div>
      </main>
    </div>
  );
}
