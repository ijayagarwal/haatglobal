import "server-only";

/**
 * requireAmbassador — every studio page calls this itself (layouts don't
 * re-run on client navigation, so the layout's check alone isn't a guard).
 */

import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth/session";
import type { Ambassador, User } from "@/lib/db/schema";
import { getAmbassadorForUser } from "./queries";

export async function requireAmbassador(
  nextPath = "/ambassador",
): Promise<{ profile: User; ambassador: Ambassador }> {
  const profile = await requireUser(nextPath);
  const ambassador = await getAmbassadorForUser(profile.id);
  if (!ambassador) redirect("/ambassadors");
  return { profile, ambassador };
}
