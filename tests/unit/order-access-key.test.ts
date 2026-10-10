// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/env", () => ({
  env: { SUPABASE_SERVICE_ROLE_KEY: "test-service-role-key", ORDER_LINK_SECRET: undefined },
}));
const profile = vi.hoisted(() => ({ current: null as null | Record<string, unknown> }));
vi.mock("@/lib/auth/session", () => ({ getProfile: async () => profile.current }));

import {
  isValidOrderAccessKey,
  orderAccessKey,
  orderTrackingPath,
  resolveOrderViewer,
} from "@/lib/orders/access-key";

const ORDER = { orderNumber: "HT-2026-000123", userId: "user-1", buyerEmail: "ana@example.com" };
const GUEST = { orderNumber: "HT-2026-000124", userId: null, buyerEmail: "Guest@Example.com" };

beforeEach(() => {
  profile.current = null;
});

describe("order access keys", () => {
  it("are stable per order and differ between orders", () => {
    expect(orderAccessKey(ORDER.orderNumber)).toBe(orderAccessKey(ORDER.orderNumber));
    expect(orderAccessKey(ORDER.orderNumber)).not.toBe(orderAccessKey(GUEST.orderNumber));
    expect(orderAccessKey(ORDER.orderNumber)).toHaveLength(32);
  });

  it("validate only the order's own key", () => {
    const key = orderAccessKey(ORDER.orderNumber);
    expect(isValidOrderAccessKey(ORDER.orderNumber, key)).toBe(true);
    expect(isValidOrderAccessKey(GUEST.orderNumber, key)).toBe(false);
    expect(isValidOrderAccessKey(ORDER.orderNumber, `${key.slice(0, 31)}x`)).toBe(false);
    expect(isValidOrderAccessKey(ORDER.orderNumber, null)).toBe(false);
    expect(isValidOrderAccessKey(ORDER.orderNumber, ["array"])).toBe(false);
  });

  it("build tracking paths with the key", () => {
    expect(orderTrackingPath(ORDER.orderNumber)).toBe(
      `/orders/${ORDER.orderNumber}?k=${orderAccessKey(ORDER.orderNumber)}`,
    );
  });
});

describe("resolveOrderViewer", () => {
  it("lets the signed-in owner in without a key", async () => {
    profile.current = { id: "user-1", type: "buyer", email: "ana@example.com" };
    expect(await resolveOrderViewer(ORDER, null)).toEqual({ viewer: "owner", signedIn: true });
  });

  it("lets an admin in", async () => {
    profile.current = { id: "admin-1", type: "admin", email: "ops@haat.example" };
    expect((await resolveOrderViewer(ORDER, null)).viewer).toBe("admin");
  });

  it("matches a guest order to the buyer's account by email, case-insensitively", async () => {
    profile.current = { id: "user-9", type: "buyer", email: "guest@example.com" };
    expect((await resolveOrderViewer(GUEST, null)).viewer).toBe("owner");
  });

  it("refuses a stranger — signed in or not — without the key", async () => {
    expect(await resolveOrderViewer(ORDER, null)).toEqual({ viewer: null, signedIn: false });
    profile.current = { id: "user-2", type: "buyer", email: "someone@example.com" };
    expect(await resolveOrderViewer(ORDER, "not-the-key")).toEqual({
      viewer: null,
      signedIn: true,
    });
  });

  it("opens with the order's key (guest email links)", async () => {
    const key = orderAccessKey(GUEST.orderNumber);
    expect(await resolveOrderViewer(GUEST, key)).toEqual({ viewer: "link", signedIn: false });
  });
});
