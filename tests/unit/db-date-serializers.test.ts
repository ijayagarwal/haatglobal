// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  DRIZZLE_PASSTHROUGH_TYPE_IDS,
  installDateSerializers,
  serializeDateParam,
} from "@/lib/db/date-serializers";

describe("Date params on postgres.js (the admin dashboard crash)", () => {
  it("turns a Date into an ISO string and leaves everything else alone", () => {
    const d = new Date("2026-10-10T11:22:01.754Z");
    expect(serializeDateParam(d)).toBe("2026-10-10T11:22:01.754Z");
    expect(serializeDateParam("2026-10-10T00:00:00.000Z")).toBe("2026-10-10T00:00:00.000Z");
    expect(serializeDateParam(42)).toBe(42);
    expect(serializeDateParam(null)).toBeNull();
  });

  it("replaces drizzle's pass-through serializers on every timestamp type id", () => {
    const passThrough = (v: unknown) => v;
    const client = {
      options: {
        serializers: Object.fromEntries(
          DRIZZLE_PASSTHROUGH_TYPE_IDS.map((id) => [id, passThrough]),
        ) as Record<number, (value: unknown) => unknown>,
      },
    };
    installDateSerializers(client);
    for (const id of DRIZZLE_PASSTHROUGH_TYPE_IDS) {
      expect(client.options.serializers[id](new Date(0))).toBe("1970-01-01T00:00:00.000Z");
    }
    // 1184 (timestamptz) is the id postgres.js infers for a JS Date.
    expect(DRIZZLE_PASSTHROUGH_TYPE_IDS).toContain(1184);
  });
});
