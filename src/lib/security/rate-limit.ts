import "server-only";

import { getServerEnv } from "@/lib/env";

const DEFAULT_MAX_TRACKED_KEYS = 5000;
const MAX_IP_LENGTH = 64;

export interface RateLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  resetAtEpochMs: number;
  retryAfterSeconds: number;
}

export interface SlidingWindowRateLimiter {
  check(key: string, nowMs?: number): RateLimitResult;
  getTrackedKeyCount(): number;
}

function sanitizeIpToken(rawToken: string): string | null {
  const trimmed = rawToken.trim();
  if (trimmed.length === 0) {
    return null;
  }

  // Strip optional port suffix from bracketed IPv6 e.g. [2001:db8::1]:443
  let candidate = trimmed;
  if (candidate.startsWith("[")) {
    const closeBracket = candidate.indexOf("]");
    if (closeBracket > 1) {
      candidate = candidate.slice(1, closeBracket);
    }
  } else if (
    candidate.includes(".") &&
    candidate.indexOf(":") > 0 &&
    candidate.indexOf(":") === candidate.lastIndexOf(":")
  ) {
    // Strip optional :port from IPv4:port
    candidate = candidate.slice(0, candidate.indexOf(":"));
  }

  const cleaned = candidate.replace(/[^A-Za-z0-9.:_-]/g, "").slice(0, MAX_IP_LENGTH);
  if (cleaned.length === 0) {
    return null;
  }

  return cleaned;
}

/**
 * Extracts and sanitizes a client IP identifier from trusted proxy headers.
 * Checks x-forwarded-for (first valid entry), x-real-ip, and cf-connecting-ip.
 */
export function extractClientIp(headers: Headers): string {
  const forwardedFor = headers.get("x-forwarded-for");
  if (forwardedFor) {
    const entries = forwardedFor.split(",");
    for (const entry of entries) {
      const sanitized = sanitizeIpToken(entry);
      if (sanitized) {
        return sanitized;
      }
    }
  }

  const realIp = headers.get("x-real-ip");
  if (realIp) {
    const sanitized = sanitizeIpToken(realIp);
    if (sanitized) {
      return sanitized;
    }
  }

  const cfConnectingIp = headers.get("cf-connecting-ip");
  if (cfConnectingIp) {
    const sanitized = sanitizeIpToken(cfConnectingIp);
    if (sanitized) {
      return sanitized;
    }
  }

  return "unknown";
}

/**
 * Creates a memory-bounded sliding-window rate limiter with LRU/oldest-key eviction.
 */
export function createSlidingWindowRateLimiter(options?: {
  maxRequests?: number;
  windowMs?: number;
  maxTrackedKeys?: number;
}): SlidingWindowRateLimiter {
  const needsEnvDefaults =
    options?.maxRequests === undefined || options?.windowMs === undefined;
  const envDefaults = needsEnvDefaults ? getServerEnv() : undefined;

  const maxRequests = Math.max(
    1,
    Math.floor(options?.maxRequests ?? envDefaults?.RATE_LIMIT_MAX_REQUESTS ?? 30)
  );
  const windowMs = Math.max(
    1,
    Math.floor(options?.windowMs ?? envDefaults?.RATE_LIMIT_WINDOW_MS ?? 60_000)
  );
  const maxTrackedKeys = Math.max(
    1,
    Math.floor(options?.maxTrackedKeys ?? DEFAULT_MAX_TRACKED_KEYS)
  );

  const buckets = new Map<string, number[]>();

  return {
    check(rawKey: string, nowMs: number = Date.now()): RateLimitResult {
      const key =
        rawKey
          .trim()
          .replace(/[^A-Za-z0-9.:_-]/g, "")
          .slice(0, 128) || "unknown";

      const windowStart = nowMs - windowMs;
      const existing = buckets.get(key);
      const active = existing
        ? existing.filter((timestamp) => timestamp > windowStart)
        : [];

      if (active.length < maxRequests) {
        active.push(nowMs);
        // Re-insert so recently checked keys stay at the tail of Map iteration order
        if (existing !== undefined) {
          buckets.delete(key);
        }
        buckets.set(key, active);

        while (buckets.size > maxTrackedKeys) {
          const oldestKey = buckets.keys().next().value;
          if (oldestKey === undefined) {
            break;
          }
          buckets.delete(oldestKey);
        }

        const oldestTs = active[0] ?? nowMs;
        const resetAtEpochMs = oldestTs + windowMs;
        return {
          allowed: true,
          limit: maxRequests,
          remaining: Math.max(0, maxRequests - active.length),
          resetAtEpochMs,
          retryAfterSeconds: 0,
        };
      }

      // Refresh order with pruned timestamps when throttled
      buckets.delete(key);
      buckets.set(key, active);

      const oldestTs = active[0] ?? nowMs;
      const resetAtEpochMs = oldestTs + windowMs;
      const retryAfterSeconds = Math.max(
        1,
        Math.ceil((resetAtEpochMs - nowMs) / 1000)
      );

      return {
        allowed: false,
        limit: maxRequests,
        remaining: 0,
        resetAtEpochMs,
        retryAfterSeconds,
      };
    },

    getTrackedKeyCount(): number {
      return buckets.size;
    },
  };
}

let defaultRateLimiter: SlidingWindowRateLimiter | undefined;

export function getDefaultRateLimiter(): SlidingWindowRateLimiter {
  if (!defaultRateLimiter) {
    defaultRateLimiter = createSlidingWindowRateLimiter();
  }
  return defaultRateLimiter;
}

export function buildRateLimitHeaders(
  result: RateLimitResult
): Record<string, string> {
  const headers: Record<string, string> = {
    "X-RateLimit-Limit": String(result.limit),
    "X-RateLimit-Remaining": String(result.remaining),
    "X-RateLimit-Reset": String(Math.ceil(result.resetAtEpochMs / 1000)),
  };

  if (!result.allowed) {
    headers["Retry-After"] = String(result.retryAfterSeconds);
  }

  return headers;
}
