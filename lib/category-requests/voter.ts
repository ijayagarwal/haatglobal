import "server-only";

/**
 * Voter identity for category demand votes.
 *
 * A "voter" is either a signed-in user (`user:<id>`) or an anonymous visitor
 * keyed by a long-lived cookie (`anon:<uuid>`). This lets anyone vote without
 * forcing a login, while still deduping one upvote per category per voter.
 */

import { randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { getProfile } from "@/lib/auth/session";

const VOTER_COOKIE = "haat_voter";
const ONE_YEAR = 60 * 60 * 24 * 365;

/** The voter key for reads — null when anonymous and no cookie exists yet. */
export async function resolveVoterKey(): Promise<string | null> {
  const profile = await getProfile();
  if (profile) return `user:${profile.id}`;
  const store = await cookies();
  const anon = store.get(VOTER_COOKIE)?.value;
  return anon ? `anon:${anon}` : null;
}

/** The voter key for writes — mints + sets the anonymous cookie if needed. */
export async function ensureVoterKey(): Promise<string> {
  const profile = await getProfile();
  if (profile) return `user:${profile.id}`;
  const store = await cookies();
  let anon = store.get(VOTER_COOKIE)?.value;
  if (!anon) {
    anon = randomUUID();
    store.set(VOTER_COOKIE, anon, {
      maxAge: ONE_YEAR,
      sameSite: "lax",
      path: "/",
      httpOnly: true,
    });
  }
  return `anon:${anon}`;
}
