import { describe, expect, it } from "vitest";
import {
  buildRateLimitHeaders,
  createSlidingWindowRateLimiter,
  extractClientIp,
} from "@/lib/security/rate-limit";

describe("extractClientIp", () => {
  it("resolves IP headers in precedence order and extracts first valid forwarded entry", () => {
    const forwarded = new Headers({
      "x-forwarded-for": "203.0.113.10, 70.41.3.18",
      "x-real-ip": "198.51.100.2",
      "cf-connecting-ip": "192.0.2.3",
    });
    expect(extractClientIp(forwarded)).toBe("203.0.113.10");

    const realIpOnly = new Headers({
      "x-forwarded-for": "   ,   ",
      "x-real-ip": "198.51.100.2:8443",
      "cf-connecting-ip": "192.0.2.3",
    });
    expect(extractClientIp(realIpOnly)).toBe("198.51.100.2");

    const cfOnly = new Headers({
      "cf-connecting-ip": "[2001:db8::1]:443",
    });
    expect(extractClientIp(cfOnly)).toBe("2001:db8::1");

    expect(extractClientIp(new Headers())).toBe("unknown");
  });

  it("sanitizes hostile header values and caps length at 64 chars", () => {
    const hostile = new Headers({
      "x-forwarded-for": "10.0.0.1<script>alert(1)</script>;drop",
    });
    const extracted = extractClientIp(hostile);
    expect(extracted).not.toContain("<");
    expect(extracted).not.toContain(";");

    const longHeader = new Headers({
      "x-real-ip": "a".repeat(120),
    });
    expect(extractClientIp(longHeader).length).toBe(64);
  });
});

describe("createSlidingWindowRateLimiter", () => {
  it("allows requests within quota, blocks on threshold, and recovers after windowMs", () => {
    const limiter = createSlidingWindowRateLimiter({
      maxRequests: 3,
      windowMs: 10_000,
    });

    const t0 = 1_700_000_000_000;
    const r1 = limiter.check("203.0.113.1", t0);
    expect(r1).toMatchObject({ allowed: true, limit: 3, remaining: 2, retryAfterSeconds: 0 });

    const r2 = limiter.check("203.0.113.1", t0 + 2_000);
    expect(r2).toMatchObject({ allowed: true, limit: 3, remaining: 1 });

    const r3 = limiter.check("203.0.113.1", t0 + 5_000);
    expect(r3).toMatchObject({ allowed: true, limit: 3, remaining: 0 });

    // 4th request at t0 + 6000 must be blocked; oldest request at t0 expires at t0 + 10000
    const blocked = limiter.check("203.0.113.1", t0 + 6_000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.remaining).toBe(0);
    expect(blocked.resetAtEpochMs).toBe(t0 + 10_000);
    expect(blocked.retryAfterSeconds).toBe(4);

    // At t0 + 10_000 the t0 timestamp slides out of window, freeing 1 slot
    const recovered = limiter.check("203.0.113.1", t0 + 10_000);
    expect(recovered.allowed).toBe(true);
    expect(recovered.remaining).toBe(0);
  });

  it("evicts oldest tracked keys when exceeding maxTrackedKeys", () => {
    const limiter = createSlidingWindowRateLimiter({
      maxRequests: 1,
      windowMs: 60_000,
      maxTrackedKeys: 2,
    });

    const t0 = 1_700_000_000_000;
    expect(limiter.check("ip-1", t0).allowed).toBe(true);
    expect(limiter.check("ip-1", t0 + 10).allowed).toBe(false);
    expect(limiter.check("ip-2", t0 + 20).allowed).toBe(true);
    expect(limiter.getTrackedKeyCount()).toBe(2);

    // Adding ip-3 overflows capacity 2 and evicts oldest (ip-1)
    expect(limiter.check("ip-3", t0 + 30).allowed).toBe(true);
    expect(limiter.getTrackedKeyCount()).toBe(2);

    // ip-1 was evicted, so it gets a fresh bucket
    expect(limiter.check("ip-1", t0 + 40).allowed).toBe(true);
  });

  it("builds standard rate limit headers including Retry-After only when blocked", () => {
    const allowedHeaders = buildRateLimitHeaders({
      allowed: true,
      limit: 30,
      remaining: 29,
      resetAtEpochMs: 1_700_000_060_000,
      retryAfterSeconds: 0,
    });
    expect(allowedHeaders).toEqual({
      "X-RateLimit-Limit": "30",
      "X-RateLimit-Remaining": "29",
      "X-RateLimit-Reset": "1700000060",
    });
    expect(allowedHeaders["Retry-After"]).toBeUndefined();

    const blockedHeaders = buildRateLimitHeaders({
      allowed: false,
      limit: 30,
      remaining: 0,
      resetAtEpochMs: 1_700_000_045_500,
      retryAfterSeconds: 46,
    });
    expect(blockedHeaders).toEqual({
      "X-RateLimit-Limit": "30",
      "X-RateLimit-Remaining": "0",
      "X-RateLimit-Reset": "1700000046",
      "Retry-After": "46",
    });
  });
});
