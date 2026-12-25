import "server-only";

import type { GuardrailStatus } from "@/lib/domain/types";
import {
  buildRateLimitHeaders,
  extractClientIp,
  getDefaultRateLimiter,
  type RateLimitResult,
  type SlidingWindowRateLimiter,
} from "@/lib/security/rate-limit";

export const DEFAULT_MAX_BODY_BYTES = 64 * 1024;

export type JsonBodyReadResult =
  | { ok: true; data: unknown }
  | {
      ok: false;
      status: 400 | 413 | 415;
      code: "unsupported_media_type" | "payload_too_large" | "invalid_json";
      message: string;
    };

function concatChunks(chunks: Uint8Array[], totalBytes: number): Uint8Array {
  const merged = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return merged;
}

/**
 * Reads and parses a JSON request body enforcing strict Content-Type checks,
 * Content-Length fast-rejection, and streaming chunk byte-cap limits.
 */
export async function readBoundedJsonBody(
  req: Request,
  maxBytes: number = DEFAULT_MAX_BODY_BYTES
): Promise<JsonBodyReadResult> {
  const contentType = req.headers.get("content-type") ?? "";
  if (!contentType.toLowerCase().includes("application/json")) {
    return {
      ok: false,
      status: 415,
      code: "unsupported_media_type",
      message: "Content-Type must be application/json.",
    };
  }

  const contentLengthHeader = req.headers.get("content-length");
  if (contentLengthHeader !== null) {
    const trimmedLength = contentLengthHeader.trim();
    if (/^\d+$/.test(trimmedLength)) {
      const declaredLength = Number.parseInt(trimmedLength, 10);
      if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
        return {
          ok: false,
          status: 413,
          code: "payload_too_large",
          message: `Request payload exceeds the ${maxBytes}-byte limit.`,
        };
      }
    }
  }

  if (!req.body) {
    return {
      ok: false,
      status: 400,
      code: "invalid_json",
      message: "Request body is missing.",
    };
  }

  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }
      if (!value) {
        continue;
      }
      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        try {
          await reader.cancel();
        } catch {
          // Ignore cancellation errors on closed streams
        }
        return {
          ok: false,
          status: 413,
          code: "payload_too_large",
          message: `Request payload exceeds the ${maxBytes}-byte limit.`,
        };
      }
      chunks.push(value);
    }
  } catch {
    return {
      ok: false,
      status: 400,
      code: "invalid_json",
      message: "Unable to read request body stream.",
    };
  }

  if (totalBytes === 0) {
    return {
      ok: false,
      status: 400,
      code: "invalid_json",
      message: "Request body must not be empty.",
    };
  }

  let decodedText: string;
  try {
    const merged = concatChunks(chunks, totalBytes);
    decodedText = new TextDecoder("utf-8", { fatal: true }).decode(merged);
  } catch {
    return {
      ok: false,
      status: 400,
      code: "invalid_json",
      message: "Request body contains invalid UTF-8 bytes.",
    };
  }

  if (decodedText.trim().length === 0) {
    return {
      ok: false,
      status: 400,
      code: "invalid_json",
      message: "Request body must contain valid JSON.",
    };
  }

  try {
    const parsed: unknown = JSON.parse(decodedText);
    return { ok: true, data: parsed };
  } catch {
    return {
      ok: false,
      status: 400,
      code: "invalid_json",
      message: "Request body contains malformed JSON.",
    };
  }
}

export function jsonResponse(
  body: unknown,
  init?: {
    status?: number;
    rateLimit?: RateLimitResult;
    extraHeaders?: Record<string, string>;
  }
): Response {
  const headers = new Headers();

  if (init?.extraHeaders) {
    for (const [key, value] of Object.entries(init.extraHeaders)) {
      headers.set(key, value);
    }
  }

  if (init?.rateLimit) {
    const rlHeaders = buildRateLimitHeaders(init.rateLimit);
    for (const [key, value] of Object.entries(rlHeaders)) {
      headers.set(key, value);
    }
  }

  headers.set("Content-Type", "application/json; charset=utf-8");
  headers.set("Cache-Control", "no-store, max-age=0");

  return new Response(JSON.stringify(body), {
    status: init?.status ?? 200,
    headers,
  });
}

export function apiErrorResponse(params: {
  status: number;
  code: string;
  message: string;
  details?: string[];
  guardrail?: GuardrailStatus;
  rateLimit?: RateLimitResult;
}): Response {
  const payload: {
    error: { code: string; message: string; details?: string[] };
    guardrail?: GuardrailStatus;
  } = {
    error: {
      code: params.code,
      message: params.message,
      ...(params.details && params.details.length > 0
        ? { details: params.details }
        : {}),
    },
    ...(params.guardrail ? { guardrail: params.guardrail } : {}),
  };

  return jsonResponse(payload, {
    status: params.status,
    rateLimit: params.rateLimit,
  });
}

export function enforceRouteRateLimit(
  req: Request,
  limiter?: SlidingWindowRateLimiter
): { allowed: true; result: RateLimitResult } | { allowed: false; response: Response } {
  const activeLimiter = limiter ?? getDefaultRateLimiter();
  const clientIp = extractClientIp(req.headers);
  const result = activeLimiter.check(clientIp);

  if (!result.allowed) {
    return {
      allowed: false,
      response: apiErrorResponse({
        status: 429,
        code: "rate_limit_exceeded",
        message: "Rate limit exceeded. Wait before submitting another request.",
        rateLimit: result,
      }),
    };
  }

  return { allowed: true, result };
}

export function formatZodIssues(
  issues: readonly { path: PropertyKey[]; message: string }[]
): string[] {
  return issues.slice(0, 10).map((issue) => {
    const pathText = issue.path.map((segment) => String(segment)).join(".");
    return pathText.length > 0 ? `${pathText}: ${issue.message}` : issue.message;
  });
}
