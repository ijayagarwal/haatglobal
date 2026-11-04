// @vitest-environment node
// Node env: Web Crypto (crypto.subtle) and next/server responses, no DOM.

import { describe, expect, it } from "vitest";
import { parseMaintenanceFlag } from "@/lib/maintenance/flag";
import { MAINTENANCE_COPY, maintenancePageHtml } from "@/lib/maintenance/page";
import { maintenanceResponse } from "@/lib/maintenance/response";
import {
  bypassDigest,
  constantTimeEqual,
  decideMaintenance,
  isApiPath,
  isMaintenanceExempt,
  MAINTENANCE_BYPASS_COOKIE,
  MAINTENANCE_BYPASS_PARAM,
  type MaintenanceInput,
} from "@/lib/maintenance/rules";

const TOKEN = `${"a".repeat(16)}0123456789abcdef`;
const SITE = "https://haatglobal.com";

function input(path: string, over: Partial<MaintenanceInput> = {}): MaintenanceInput {
  return {
    enabled: true,
    bypassToken: TOKEN,
    method: "GET",
    url: new URL(path, SITE),
    bypassCookie: undefined,
    ...over,
  };
}

describe("parseMaintenanceFlag", () => {
  it.each(["1", "true", "TRUE", " True ", "on", "yes"])("%j → on", (raw) => {
    expect(parseMaintenanceFlag(raw)).toBe(true);
  });

  it.each([undefined, "", "  ", "0", "false", "FALSE", "off", "no"])("%j → off", (raw) => {
    expect(parseMaintenanceFlag(raw)).toBe(false);
  });

  it.each(["ture", "2", "enabled", "maintenance"])("%j → null (invalid)", (raw) => {
    expect(parseMaintenanceFlag(raw)).toBeNull();
  });
});

describe("path rules", () => {
  it("exempts only the health check", () => {
    expect(isMaintenanceExempt("/api/v1/health")).toBe(true);
    expect(isMaintenanceExempt("/api/v1/health/")).toBe(true);
    expect(isMaintenanceExempt("/api/v1/healthz")).toBe(false);
    expect(isMaintenanceExempt("/api/v1/health/extra")).toBe(false);
    expect(isMaintenanceExempt("/")).toBe(false);
    expect(isMaintenanceExempt("/api/v1/webhooks/razorpay")).toBe(false);
    expect(isMaintenanceExempt("/api/v1/cron/daily")).toBe(false);
  });

  it("treats /api and below as API", () => {
    expect(isApiPath("/api")).toBe(true);
    expect(isApiPath("/api/v1/webhooks/stripe")).toBe(true);
    expect(isApiPath("/api/auth/sign-in/email")).toBe(true);
    expect(isApiPath("/apiary")).toBe(false);
    expect(isApiPath("/")).toBe(false);
    expect(isApiPath("/p/handloom-saree")).toBe(false);
  });
});

describe("constantTimeEqual", () => {
  it("compares strings", () => {
    expect(constantTimeEqual("abc", "abc")).toBe(true);
    expect(constantTimeEqual("", "")).toBe(true);
    expect(constantTimeEqual("abc", "abd")).toBe(false);
    expect(constantTimeEqual("abc", "abcd")).toBe(false);
    expect(constantTimeEqual("abcd", "abc")).toBe(false);
    expect(constantTimeEqual("", "a")).toBe(false);
  });
});

describe("bypassDigest", () => {
  it("is a 64-char hex HMAC, stable, and never the token itself", async () => {
    const d = await bypassDigest(TOKEN);
    expect(d).toMatch(/^[0-9a-f]{64}$/);
    expect(d).toBe(await bypassDigest(TOKEN));
    expect(d).not.toContain(TOKEN);
    expect(await bypassDigest(`${TOKEN}x`)).not.toBe(d);
  });

  it("refuses an empty token", async () => {
    await expect(bypassDigest("")).rejects.toThrow();
  });
});

describe("decideMaintenance", () => {
  it("passes everything when maintenance is off", async () => {
    for (const path of ["/", "/api/v1/webhooks/razorpay", "/api/v1/cron/daily"]) {
      expect(await decideMaintenance(input(path, { enabled: false, method: "POST" }))).toEqual({
        action: "pass",
      });
    }
  });

  it("holds pages with the HTML response", async () => {
    expect(await decideMaintenance(input("/"))).toEqual({ action: "hold", format: "html" });
    expect(await decideMaintenance(input("/checkout", { method: "POST" }))).toEqual({
      action: "hold",
      format: "html",
    });
  });

  it("holds webhooks, cron and auth endpoints with JSON", async () => {
    for (const path of [
      "/api/v1/webhooks/razorpay",
      "/api/v1/webhooks/stripe",
      "/api/v1/webhooks/logistics/dhl",
      "/api/v1/cron/daily",
      "/api/v1/cron/escrow-release",
      "/api/auth/sign-in/email",
    ]) {
      expect(await decideMaintenance(input(path, { method: "POST" }))).toEqual({
        action: "hold",
        format: "json",
      });
    }
  });

  it("lets the health check through", async () => {
    expect(await decideMaintenance(input("/api/v1/health"))).toEqual({ action: "pass" });
  });

  it("trades a correct token for a cookie and strips only the parameter", async () => {
    const d = await decideMaintenance(
      input(`/p/saree?colour=madder&${MAINTENANCE_BYPASS_PARAM}=${TOKEN}`),
    );
    expect(d.action).toBe("grant");
    if (d.action !== "grant") return;
    expect(d.cookieValue).toBe(await bypassDigest(TOKEN));
    expect(d.cookieValue).not.toBe(TOKEN);
    const loc = new URL(d.location);
    expect(loc.origin).toBe(SITE);
    expect(loc.pathname).toBe("/p/saree");
    expect(loc.searchParams.get("colour")).toBe("madder");
    expect(loc.searchParams.has(MAINTENANCE_BYPASS_PARAM)).toBe(false);
    expect(d.location).not.toContain(TOKEN);
  });

  it("grants on HEAD as well as GET", async () => {
    const d = await decideMaintenance(
      input(`/?${MAINTENANCE_BYPASS_PARAM}=${TOKEN}`, { method: "HEAD" }),
    );
    expect(d.action).toBe("grant");
  });

  it("still holds on a wrong, empty or oversized token", async () => {
    for (const supplied of [`${TOKEN}x`, TOKEN.slice(1), "", "x".repeat(600)]) {
      expect(await decideMaintenance(input(`/?${MAINTENANCE_BYPASS_PARAM}=${supplied}`))).toEqual({
        action: "hold",
        format: "html",
      });
    }
  });

  it("does not grant on a POST even with the right token", async () => {
    expect(
      await decideMaintenance(
        input(`/api/v1/webhooks/razorpay?${MAINTENANCE_BYPASS_PARAM}=${TOKEN}`, {
          method: "POST",
        }),
      ),
    ).toEqual({ action: "hold", format: "json" });
  });

  it("passes a request with a valid bypass cookie, pages and API alike", async () => {
    const cookie = await bypassDigest(TOKEN);
    expect(await decideMaintenance(input("/", { bypassCookie: cookie }))).toEqual({
      action: "pass",
    });
    expect(
      await decideMaintenance(
        input("/api/auth/sign-in/email", { method: "POST", bypassCookie: cookie }),
      ),
    ).toEqual({ action: "pass" });
  });

  it("holds on an invalid cookie, including the raw token itself", async () => {
    for (const cookie of [TOKEN, "0".repeat(64), "", "nonsense"]) {
      expect(await decideMaintenance(input("/", { bypassCookie: cookie }))).toEqual({
        action: "hold",
        format: "html",
      });
    }
  });

  it("holds a cookie minted for a previous token", async () => {
    const old = await bypassDigest("b".repeat(32));
    expect(await decideMaintenance(input("/", { bypassCookie: old }))).toEqual({
      action: "hold",
      format: "html",
    });
  });

  it("lets nobody through when no bypass token is configured", async () => {
    const cookie = await bypassDigest(TOKEN);
    expect(
      await decideMaintenance(input("/", { bypassToken: undefined, bypassCookie: cookie })),
    ).toEqual({ action: "hold", format: "html" });
    expect(
      await decideMaintenance(
        input(`/?${MAINTENANCE_BYPASS_PARAM}=${TOKEN}`, { bypassToken: undefined }),
      ),
    ).toEqual({ action: "hold", format: "html" });
  });
});

describe("maintenanceResponse", () => {
  const opts = { secureCookie: true, contactEmail: "namaste@haatglobal.com" };

  it("returns null for pass", () => {
    expect(maintenanceResponse({ action: "pass" }, opts)).toBeNull();
  });

  it("serves the page as a 503 with Retry-After and no-store", async () => {
    const res = maintenanceResponse({ action: "hold", format: "html" }, opts);
    expect(res?.status).toBe(503);
    expect(res?.headers.get("retry-after")).toBe("1800");
    expect(res?.headers.get("cache-control")).toBe("no-store");
    expect(res?.headers.get("content-type")).toBe("text/html; charset=utf-8");
    expect(res?.headers.get("content-security-policy")).toContain("default-src 'none'");
    const html = (await res?.text()) ?? "";
    expect(html).toContain(">haat<");
    expect(html).toContain(MAINTENANCE_COPY.heading);
    expect(html).toContain("mailto:namaste@haatglobal.com");
  });

  it("answers API paths with a JSON 503", async () => {
    const res = maintenanceResponse({ action: "hold", format: "json" }, opts);
    expect(res?.status).toBe(503);
    expect(res?.headers.get("retry-after")).toBe("1800");
    expect(res?.headers.get("cache-control")).toBe("no-store");
    expect(res?.headers.get("content-type")).toContain("application/json");
    expect(await res?.json()).toEqual({
      ok: false,
      error: "maintenance",
      message: MAINTENANCE_COPY.apiMessage,
      retryAfterSeconds: 1800,
    });
  });

  it("redirects a grant with an httpOnly, SameSite=Lax, Secure cookie", async () => {
    const cookieValue = await bypassDigest(TOKEN);
    const res = maintenanceResponse(
      { action: "grant", location: `${SITE}/p/saree`, cookieValue },
      opts,
    );
    expect(res?.status).toBe(307);
    expect(res?.headers.get("location")).toBe(`${SITE}/p/saree`);
    expect(res?.headers.get("cache-control")).toBe("no-store");
    const setCookie = res?.headers.get("set-cookie") ?? "";
    expect(setCookie).toContain(`${MAINTENANCE_BYPASS_COOKIE}=${cookieValue}`);
    expect(setCookie).toMatch(/HttpOnly/i);
    expect(setCookie).toMatch(/SameSite=lax/i);
    expect(setCookie).toMatch(/Secure/i);
    expect(setCookie).toMatch(/Path=\//);
    expect(setCookie).toMatch(/Max-Age=43200/);
    expect(setCookie).not.toContain(TOKEN);
  });

  it("omits Secure outside production", async () => {
    const res = maintenanceResponse(
      { action: "grant", location: `${SITE}/`, cookieValue: await bypassDigest(TOKEN) },
      { secureCookie: false },
    );
    expect(res?.headers.get("set-cookie") ?? "").not.toMatch(/Secure/i);
  });
});

describe("maintenancePageHtml", () => {
  it("is self-contained: no scripts, links, images or remote URLs", () => {
    const html = maintenancePageHtml({ contactEmail: "namaste@haatglobal.com" });
    expect(html).not.toMatch(/<script|<link|<img|<iframe|@import|url\(|src=/i);
    expect(html).not.toMatch(/https?:\/\//i);
  });

  it("uses the brand canvas, ink and a serif lowercase wordmark", () => {
    const html = maintenancePageHtml();
    expect(html).toContain("#F5F1EA");
    expect(html).toContain("#14110C");
    expect(html).toMatch(/\.wordmark\{[^}]*font-family:Fraunces[^}]*serif/);
    expect(html).toContain('<div class="wordmark">haat</div>');
  });

  it("uses logical properties only", () => {
    const html = maintenancePageHtml();
    expect(html).not.toMatch(/(margin|padding)-(left|right|top|bottom)\b/);
  });

  it("escapes the contact address and drops the line when unset", () => {
    const html = maintenancePageHtml({ contactEmail: 'x"><script>alert(1)</script>@a.b' });
    expect(html).not.toContain("<script>");
    expect(maintenancePageHtml()).not.toContain("mailto:");
  });
});
