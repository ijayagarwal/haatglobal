/**
 * Drizzle database client.
 *
 * Import { db } from "@/lib/db/client" in server code (Server Components,
 * Server Actions, Route Handlers, jobs). Never import in client components.
 *
 * Uses the postgres.js driver. `prepare: false` keeps us compatible with the
 * Supabase transaction pooler (pgbouncer) if/when DATABASE_URL points there;
 * harmless on the direct connection.
 *
 * A single connection pool is reused across hot reloads in dev via a global
 * to avoid exhausting connections.
 */

import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { env } from "@/lib/env";
import { installDateSerializers } from "./date-serializers";
import * as schema from "./schema";

const globalForDb = globalThis as unknown as {
  __haatPgClient?: ReturnType<typeof postgres>;
};

const client =
  globalForDb.__haatPgClient ??
  postgres(env.DATABASE_URL, {
    prepare: false,
    max: env.NODE_ENV === "production" ? 10 : 5,
  });

if (env.NODE_ENV !== "production") {
  globalForDb.__haatPgClient = client;
}

export const db = drizzle(client, { schema, casing: "snake_case" });

// After drizzle(): it swaps postgres.js's timestamp serializers for
// pass-throughs, which crashes any raw sql`` holding a JS Date
// (lib/db/date-serializers.ts). Restore Date → ISO for those.
installDateSerializers(client);

export type Database = typeof db;
