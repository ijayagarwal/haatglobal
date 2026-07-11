"use client";

/**
 * <SignupPromptModal /> — a gentle, one-time invitation for anonymous
 * visitors to create an account, so we can serve them (saved wishlist,
 * order tracking, one cart everywhere) and grow the signed-in base.
 *
 * Mounted in the storefront layout ONLY for signed-out visitors. It opens a
 * few seconds after arrival, and never nags:
 *   • once shown this session (sessionStorage), it won't re-open on
 *     in-session navigation or reload;
 *   • once dismissed or acted on, it stays away for a week (localStorage).
 *
 * The email field carries into /signup?email=… so the account form is
 * pre-filled — one less thing to type.
 */

import { Heart, Package, UsersThree } from "@phosphor-icons/react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Wordmark } from "@/components/brand/Wordmark";
import { Button } from "@/components/ui/Button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/Dialog";
import { Input } from "@/components/ui/Input";

const DISMISS_KEY = "haat_signup_prompt_until"; // localStorage: ms timestamp to suppress until
const SESSION_KEY = "haat_signup_prompt_seen"; // sessionStorage: shown this session
const DELAY_MS = 6000;
const SUPPRESS_MS = 7 * 24 * 60 * 60 * 1000; // a week after dismiss

const PERKS = [
  { Icon: Heart, text: "Save the pieces you love" },
  { Icon: Package, text: "Track every order to your door" },
  { Icon: UsersThree, text: "One cart across all your devices" },
] as const;

export function SignupPromptModal() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");

  useEffect(() => {
    // Respect prior suppression before arming the timer.
    try {
      if (sessionStorage.getItem(SESSION_KEY)) return;
      const until = Number(localStorage.getItem(DISMISS_KEY) ?? "0");
      if (until && Date.now() < until) return;
    } catch {
      // storage blocked (private mode) — fall through and show once.
    }
    const t = setTimeout(() => {
      setOpen(true);
      try {
        sessionStorage.setItem(SESSION_KEY, "1");
      } catch {
        // ignore
      }
    }, DELAY_MS);
    return () => clearTimeout(t);
  }, []);

  function suppressForAWeek() {
    try {
      localStorage.setItem(DISMISS_KEY, String(Date.now() + SUPPRESS_MS));
    } catch {
      // ignore
    }
  }

  function onOpenChange(next: boolean) {
    setOpen(next);
    if (!next) suppressForAWeek();
  }

  function goToSignup() {
    suppressForAWeek();
    const trimmed = email.trim();
    router.push(trimmed ? `/signup?email=${encodeURIComponent(trimmed)}` : "/signup");
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent aria-describedby={undefined} className="max-w-md">
        <div className="flex flex-col">
          <Wordmark variant="full" size={30} />
          <DialogTitle className="mt-5">Make haat yours.</DialogTitle>
          <p className="text-body-sm text-stone mt-2 leading-relaxed">
            Create a free account to keep what you love and follow every order — it takes a moment.
          </p>

          <ul className="mt-5 flex flex-col gap-3">
            {PERKS.map(({ Icon, text }) => (
              <li key={text} className="text-body-sm text-ink flex items-center gap-3">
                <Icon size={20} weight="light" className="text-stone shrink-0" aria-hidden />
                {text}
              </li>
            ))}
          </ul>

          <form
            className="mt-6 flex flex-col gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              goToSignup();
            }}
          >
            <Input
              type="email"
              name="email"
              autoComplete="email"
              placeholder="you@example.com"
              aria-label="Email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
            <Button type="submit" fullWidth>
              Create your account
            </Button>
          </form>

          <p className="text-caption text-stone mt-4 text-center">
            Already with us?{" "}
            <button
              type="button"
              onClick={() => {
                suppressForAWeek();
                router.push("/login");
              }}
              className="text-ink underline underline-offset-4 hover:text-madder"
            >
              Sign in
            </button>
          </p>
        </div>
      </DialogContent>
    </Dialog>
  );
}
