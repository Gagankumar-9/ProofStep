import { describe, expect, it } from "vitest";
import { getSecurityHeaders } from "@/lib/security/headers";

const REQUIRED_HEADER_KEYS = [
  "Content-Security-Policy",
  "X-Content-Type-Options",
  "X-Frame-Options",
  "Referrer-Policy",
  "Permissions-Policy",
  "Strict-Transport-Security",
] as const;

function toHeaderMap(
  headers: ReadonlyArray<{ key: string; value: string }>
): Record<string, string> {
  return Object.fromEntries(headers.map((h) => [h.key, h.value]));
}

describe("getSecurityHeaders", () => {
  it("includes all six mandatory security headers with hardened values", () => {
    for (const isDev of [false, true]) {
      const headers = getSecurityHeaders(isDev);
      const map = toHeaderMap(headers);

      for (const key of REQUIRED_HEADER_KEYS) {
        expect(map[key]).toBeDefined();
      }

      expect(map["X-Content-Type-Options"]).toBe("nosniff");
      expect(map["X-Frame-Options"]).toBe("DENY");
      expect(map["Referrer-Policy"]).toBe("strict-origin-when-cross-origin");
      expect(map["Permissions-Policy"]).toBe(
        "camera=(), microphone=(), geolocation=(), payment=()"
      );
      expect(map["Strict-Transport-Security"]).toBe(
        "max-age=63072000; includeSubDomains; preload"
      );
    }
  });

  it("enforces hardened CSP and strictly excludes unsafe-eval in production", () => {
    const map = toHeaderMap(getSecurityHeaders(false));
    const csp = map["Content-Security-Policy"] ?? "";

    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("base-uri 'self'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("form-action 'self'");
    expect(csp).toContain("img-src 'self' data: blob:");
    expect(csp).toContain("font-src 'self' data:");
    expect(csp).toContain("style-src 'self' 'unsafe-inline'");
    expect(csp).toContain("script-src 'self' 'unsafe-inline'");
    expect(csp).not.toContain("'unsafe-eval'");
  });

  it("permits unsafe-eval in script-src only when isDev is true", () => {
    const map = toHeaderMap(getSecurityHeaders(true));
    const csp = map["Content-Security-Policy"] ?? "";

    expect(csp).toContain("script-src 'self' 'unsafe-inline' 'unsafe-eval'");
  });
});
