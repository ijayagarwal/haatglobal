// @vitest-environment node

import type { User as SupabaseUser } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { authUserFromBetterAuth, authUserFromSupabase } from "@/lib/auth/auth-user";

function supabaseUser(overrides: Partial<SupabaseUser>): SupabaseUser {
  return {
    id: "8a5c2c0e-7f3e-4f6b-9a51-2f0d1c6b9e11",
    aud: "authenticated",
    app_metadata: {},
    user_metadata: {},
    created_at: "2026-01-01T00:00:00Z",
    ...overrides,
  } as SupabaseUser;
}

describe("authUserFromSupabase", () => {
  it("maps id, email, name and seller intent", () => {
    const user = supabaseUser({
      email: "maker@example.com",
      user_metadata: { name: "Asha", intent: "seller" },
    });
    expect(authUserFromSupabase(user)).toEqual({
      id: user.id,
      email: "maker@example.com",
      name: "Asha",
      intent: "seller",
    });
  });

  it("falls back to Google's full_name when there is no name", () => {
    const user = supabaseUser({ email: "a@b.co", user_metadata: { full_name: "Asha Rao" } });
    expect(authUserFromSupabase(user).name).toBe("Asha Rao");
  });

  it("leaves name and intent out when the metadata has none, and email null when absent", () => {
    expect(authUserFromSupabase(supabaseUser({}))).toEqual({
      id: "8a5c2c0e-7f3e-4f6b-9a51-2f0d1c6b9e11",
      email: null,
    });
  });

  it("keeps an empty-string name, exactly as the pre-AuthUser code read it", () => {
    const user = supabaseUser({ email: "a@b.co", user_metadata: { name: "" } });
    expect(authUserFromSupabase(user).name).toBe("");
  });
});

describe("authUserFromBetterAuth", () => {
  it("maps id, email, name and intent", () => {
    expect(
      authUserFromBetterAuth({
        id: "u1",
        email: "maker@example.com",
        name: "Asha",
        intent: "seller",
      }),
    ).toEqual({ id: "u1", email: "maker@example.com", name: "Asha", intent: "seller" });
  });

  it("treats Better Auth's placeholder empty name and a null intent as absent", () => {
    expect(authUserFromBetterAuth({ id: "u1", email: "a@b.co", name: "", intent: null })).toEqual({
      id: "u1",
      email: "a@b.co",
    });
  });
});
