import { eq } from "drizzle-orm";
import { getProfile } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { users } from "@/lib/db/schema";
import { BuyerKindPrompt } from "./BuyerKindPrompt";

/**
 * Server gate for <BuyerKindPrompt /> — renders the one-time individual/
 * business prompt only for a signed-in buyer who hasn't chosen yet. Sellers
 * and admins never see it.
 */
export async function BuyerKindPromptGate() {
  const profile = await getProfile();
  if (!profile || profile.type !== "buyer") return null;

  const [row] = await db
    .select({ chosen: users.buyerKindChosenAt })
    .from(users)
    .where(eq(users.id, profile.id))
    .limit(1);
  if (row?.chosen) return null;

  return <BuyerKindPrompt />;
}
