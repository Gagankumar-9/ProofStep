import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import {
  CoachingStageSchema,
  type CoachingStage,
} from "@/lib/domain/types";
import { isValidUnlockedPrefix } from "@/lib/domain/state-machine";
import { getServerEnv } from "@/lib/env";

export const DEFAULT_STAGE_TOKEN_TTL_SECONDS = 24 * 60 * 60;

const BASE64URL_SEGMENT_REGEX = /^[A-Za-z0-9_-]+$/;

const StageTokenPayloadSchema = z.object({
  v: z.literal(1),
  problemId: z.string().min(1),
  unlockedStages: z.array(CoachingStageSchema).min(1),
  iat: z.number().int().nonnegative(),
  exp: z.number().int().positive(),
});

export type StageTokenPayload = z.infer<typeof StageTokenPayloadSchema>;

export type StageTokenFailureReason =
  | "malformed"
  | "invalid_signature"
  | "expired"
  | "problem_mismatch"
  | "invalid_stages";

export type StageTokenVerificationResult =
  | { valid: true; payload: StageTokenPayload }
  | { valid: false; reason: StageTokenFailureReason };

export type StageAuthorizationResult =
  | { authorized: true; unlockedStages: CoachingStage[] }
  | { authorized: false; reason: string };

function resolveSigningSecret(secretOverride?: string): string {
  const secret = secretOverride ?? getServerEnv().STAGE_TOKEN_SECRET;
  if (!secret || secret.trim().length === 0) {
    throw new Error("Stage token signing secret must be non-empty.");
  }
  return secret;
}

function signEncodedPayload(encodedPayload: string, secret: string): string {
  return createHmac("sha256", secret)
    .update(encodedPayload)
    .digest("base64url");
}

/**
 * Issues an HMAC-SHA256 signed stage progression token.
 * Rejects non-contiguous stage prefixes prior to signing.
 */
export function issueStageToken(
  params: {
    problemId: string;
    unlockedStages: CoachingStage[];
    ttlSeconds?: number;
    nowEpochSec?: number;
  },
  secretOverride?: string
): string {
  const problemId = params.problemId.trim();
  if (problemId.length === 0) {
    throw new Error("Cannot issue stage token for an empty problemId.");
  }

  if (!isValidUnlockedPrefix(params.unlockedStages)) {
    throw new Error(
      "Cannot issue stage token with non-contiguous or empty unlockedStages."
    );
  }

  const ttlSeconds = params.ttlSeconds ?? DEFAULT_STAGE_TOKEN_TTL_SECONDS;
  if (!Number.isFinite(ttlSeconds) || ttlSeconds <= 0) {
    throw new Error("Stage token TTL must be a positive number of seconds.");
  }

  const iat = Math.floor(params.nowEpochSec ?? Date.now() / 1000);
  const exp = iat + Math.floor(ttlSeconds);

  const payload: StageTokenPayload = {
    v: 1,
    problemId,
    unlockedStages: [...params.unlockedStages],
    iat,
    exp,
  };

  const encodedPayload = Buffer.from(JSON.stringify(payload), "utf8").toString(
    "base64url"
  );
  const secret = resolveSigningSecret(secretOverride);
  const signature = signEncodedPayload(encodedPayload, secret);

  return `${encodedPayload}.${signature}`;
}

/**
 * Verifies an HMAC-SHA256 stage token using constant-time digest comparison.
 * Rejects malformed tokens, tampered payloads/signatures, expired tokens,
 * cross-problem token replays, and non-contiguous stage prefixes.
 */
export function verifyStageToken(
  token: string,
  expectedProblemId: string,
  options?: { secretOverride?: string; nowEpochSec?: number }
): StageTokenVerificationResult {
  if (typeof token !== "string" || token.length === 0) {
    return { valid: false, reason: "malformed" };
  }

  const parts = token.split(".");
  if (parts.length !== 2) {
    return { valid: false, reason: "malformed" };
  }

  const encodedPayload = parts[0];
  const encodedSignature = parts[1];
  if (
    !encodedPayload ||
    !encodedSignature ||
    !BASE64URL_SEGMENT_REGEX.test(encodedPayload) ||
    !BASE64URL_SEGMENT_REGEX.test(encodedSignature)
  ) {
    return { valid: false, reason: "malformed" };
  }

  const secret = resolveSigningSecret(options?.secretOverride);
  const expectedSignature = signEncodedPayload(encodedPayload, secret);

  const providedBuffer = Buffer.from(encodedSignature, "utf8");
  const expectedBuffer = Buffer.from(expectedSignature, "utf8");

  if (
    providedBuffer.length !== expectedBuffer.length ||
    !timingSafeEqual(providedBuffer, expectedBuffer)
  ) {
    return { valid: false, reason: "invalid_signature" };
  }

  let parsedJson: unknown;
  try {
    const rawJson = Buffer.from(encodedPayload, "base64url").toString("utf8");
    parsedJson = JSON.parse(rawJson);
  } catch {
    return { valid: false, reason: "malformed" };
  }

  const parsedPayload = StageTokenPayloadSchema.safeParse(parsedJson);
  if (!parsedPayload.success) {
    return { valid: false, reason: "malformed" };
  }

  const payload = parsedPayload.data;

  if (!isValidUnlockedPrefix(payload.unlockedStages)) {
    return { valid: false, reason: "invalid_stages" };
  }

  if (payload.problemId !== expectedProblemId) {
    return { valid: false, reason: "problem_mismatch" };
  }

  const nowEpochSec = Math.floor(options?.nowEpochSec ?? Date.now() / 1000);
  if (payload.exp <= nowEpochSec) {
    return { valid: false, reason: "expired" };
  }

  return {
    valid: true,
    payload: {
      ...payload,
      unlockedStages: [...payload.unlockedStages],
    },
  };
}

/**
 * Enforces server-side stage authorization:
 * - "DECOMPOSE" is always authorized (preserving valid unlocked stages if supplied,
 *   or safely resetting to ["DECOMPOSE"] when absent/invalid/expired).
 * - All stages beyond "DECOMPOSE" require a valid token for `problemId` whose
 *   `unlockedStages` includes `targetStage`.
 */
export function assertStageAuthorized(params: {
  targetStage: CoachingStage;
  stageToken?: string | null;
  problemId: string;
  secretOverride?: string;
  nowEpochSec?: number;
}): StageAuthorizationResult {
  const { targetStage, stageToken, problemId, secretOverride, nowEpochSec } =
    params;

  if (targetStage === "DECOMPOSE") {
    if (stageToken) {
      const verification = verifyStageToken(stageToken, problemId, {
        secretOverride,
        nowEpochSec,
      });
      if (verification.valid) {
        return {
          authorized: true,
          unlockedStages: verification.payload.unlockedStages,
        };
      }
    }

    return {
      authorized: true,
      unlockedStages: ["DECOMPOSE"],
    };
  }

  if (!stageToken || stageToken.trim().length === 0) {
    return { authorized: false, reason: "missing_stage_token" };
  }

  const verification = verifyStageToken(stageToken, problemId, {
    secretOverride,
    nowEpochSec,
  });

  if (!verification.valid) {
    return { authorized: false, reason: verification.reason };
  }

  if (!verification.payload.unlockedStages.includes(targetStage)) {
    return { authorized: false, reason: "stage_locked" };
  }

  return {
    authorized: true,
    unlockedStages: verification.payload.unlockedStages,
  };
}
