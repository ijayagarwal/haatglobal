/**
 * GET /api/v1/health — liveness + DB connectivity check.
 *
 * Importing { db } pulls in lib/env, so a successful 200 also proves env
 * validation passed. Used by the status page (P6.C073) and uptime monitors.
 */

import { sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/lib/db/client";
import { env } from "@/lib/env";

export const dynamic = "force-dynamic";

export async function GET() {
  const checks: Record<string, "ok" | "fail"> = {};
  let healthy = true;

  // Database
  try {
    await db.execute(sql`select 1`);
    checks.database = "ok";
  } catch {
    checks.database = "fail";
    healthy = false;
  }

  return NextResponse.json(
    {
      status: healthy ? "ok" : "degraded",
      env: env.NODE_ENV,
      // True during the cutover window: the proxy is answering 503 to
      // everything except this route (lib/maintenance).
      maintenance: env.MAINTENANCE_MODE,
      checks,
      timestamp: new Date().toISOString(),
    },
    { status: healthy ? 200 : 503 },
  );
}
