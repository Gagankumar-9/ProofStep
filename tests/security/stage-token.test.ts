import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  assertStageAuthorized,
  issueStageToken,
  verifyStageToken,
} from "@/lib/security/stage-token";

const SECRET_A = "a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6";
const SECRET_B = "z9y8x7w6v5u4z9y8x7w6v5u4z9y8x7w6v5u4";

describe("stage-token HMAC signing and verification", () => {
  it("issues and verifies valid tokens across contiguous stage prefixes", () => {
    const now = 1_700_000_000;
    const token = issueStageToken(
      {
        problemId: "two-sum-invariant",
        unlockedStages: ["DECOMPOSE", "DATA_STRUCTURE"],
        ttlSeconds: 3600,
        nowEpochSec: now,
      },
      SECRET_A
    );

    const verified = verifyStageToken(token, "two-sum-invariant", {
      secretOverride: SECRET_A,
      nowEpochSec: now + 3599,
    });

    expect(verified).toEqual({
      valid: true,
      payload: {
        v: 1,
        problemId: "two-sum-invariant",
        unlockedStages: ["DECOMPOSE", "DATA_STRUCTURE"],
        iat: now,
        exp: now + 3600,
      },
    });
  });

  it("rejects single-byte payload tampering and signature tampering", () => {
    const now = 1_700_000_000;
    const token = issueStageToken(
      {
        problemId: "two-sum-invariant",
        unlockedStages: ["DECOMPOSE", "DATA_STRUCTURE"],
        nowEpochSec: now,
      },
      SECRET_A
    );

    const [encodedPayload, encodedSig] = token.split(".") as [string, string];

    const flippedPayloadChar = encodedPayload[0] === "A" ? "B" : "A";
    const tamperedPayloadToken = `${flippedPayloadChar}${encodedPayload.slice(1)}.${encodedSig}`;
    expect(
      verifyStageToken(tamperedPayloadToken, "two-sum-invariant", {
        secretOverride: SECRET_A,
        nowEpochSec: now + 10,
      })
    ).toEqual({ valid: false, reason: "invalid_signature" });

    const flippedSigChar = encodedSig[0] === "A" ? "B" : "A";
    const tamperedSigToken = `${encodedPayload}.${flippedSigChar}${encodedSig.slice(1)}`;
    expect(
      verifyStageToken(tamperedSigToken, "two-sum-invariant", {
        secretOverride: SECRET_A,
        nowEpochSec: now + 10,
      })
    ).toEqual({ valid: false, reason: "invalid_signature" });

    expect(
      verifyStageToken(token, "two-sum-invariant", {
        secretOverride: SECRET_B,
        nowEpochSec: now + 10,
      })
    ).toEqual({ valid: false, reason: "invalid_signature" });
  });

  it("rejects malformed tokens, cross-problem replays, and expired tokens", () => {
    const now = 1_700_000_000;
    const token = issueStageToken(
      {
        problemId: "problem-a",
        unlockedStages: ["DECOMPOSE", "DATA_STRUCTURE"],
        ttlSeconds: 600,
        nowEpochSec: now,
      },
      SECRET_A
    );

    for (const malformed of ["", "abc", "a.b.c", ".sig", "pay.", "a!b.c$d"]) {
      expect(
        verifyStageToken(malformed, "problem-a", {
          secretOverride: SECRET_A,
          nowEpochSec: now + 10,
        })
      ).toEqual({ valid: false, reason: "malformed" });
    }

    // Cross-problem replay must fail
    expect(
      verifyStageToken(token, "problem-b", {
        secretOverride: SECRET_A,
        nowEpochSec: now + 10,
      })
    ).toEqual({ valid: false, reason: "problem_mismatch" });

    // Expiration boundary: exp <= now is expired
    expect(
      verifyStageToken(token, "problem-a", {
        secretOverride: SECRET_A,
        nowEpochSec: now + 600,
      })
    ).toEqual({ valid: false, reason: "expired" });

    expect(
      verifyStageToken(token, "problem-a", {
        secretOverride: SECRET_A,
        nowEpochSec: now + 601,
      })
    ).toEqual({ valid: false, reason: "expired" });
  });

  it("rejects non-contiguous stages on both mint and verification", () => {
    expect(() =>
      issueStageToken(
        {
          problemId: "problem-a",
          unlockedStages: [],
        },
        SECRET_A
      )
    ).toThrow(/non-contiguous/);

    expect(() =>
      issueStageToken(
        {
          problemId: "problem-a",
          unlockedStages: ["DECOMPOSE", "EDGE_CASES"],
        },
        SECRET_A
      )
    ).toThrow(/non-contiguous/);

    // Construct a syntactically validly signed token carrying skipped stages
    const now = 1_700_000_000;
    const payload = {
      v: 1,
      problemId: "problem-a",
      unlockedStages: ["DECOMPOSE", "SYNTHESIS"],
      iat: now,
      exp: now + 3600,
    };
    const encodedPayload = Buffer.from(JSON.stringify(payload), "utf8").toString(
      "base64url"
    );
    const sig = createHmac("sha256", SECRET_A)
      .update(encodedPayload)
      .digest("base64url");

    expect(
      verifyStageToken(`${encodedPayload}.${sig}`, "problem-a", {
        secretOverride: SECRET_A,
        nowEpochSec: now + 10,
      })
    ).toEqual({ valid: false, reason: "invalid_stages" });
  });
});

describe("assertStageAuthorized", () => {
  it("always authorizes DECOMPOSE and strictly enforces token authorization for stages 2-4", () => {
    const now = 1_700_000_000;

    // DECOMPOSE without token
    expect(
      assertStageAuthorized({
        targetStage: "DECOMPOSE",
        stageToken: null,
        problemId: "prob-1",
        secretOverride: SECRET_A,
        nowEpochSec: now,
      })
    ).toEqual({ authorized: true, unlockedStages: ["DECOMPOSE"] });

    // DECOMPOSE with expired or cross-problem token falls back safely
    const otherToken = issueStageToken(
      {
        problemId: "prob-other",
        unlockedStages: ["DECOMPOSE", "DATA_STRUCTURE"],
        nowEpochSec: now,
      },
      SECRET_A
    );
    expect(
      assertStageAuthorized({
        targetStage: "DECOMPOSE",
        stageToken: otherToken,
        problemId: "prob-1",
        secretOverride: SECRET_A,
        nowEpochSec: now + 10,
      })
    ).toEqual({ authorized: true, unlockedStages: ["DECOMPOSE"] });

    // DECOMPOSE with valid same-problem token preserves existing unlocked stages
    const stage2Token = issueStageToken(
      {
        problemId: "prob-1",
        unlockedStages: ["DECOMPOSE", "DATA_STRUCTURE"],
        nowEpochSec: now,
      },
      SECRET_A
    );
    expect(
      assertStageAuthorized({
        targetStage: "DECOMPOSE",
        stageToken: stage2Token,
        problemId: "prob-1",
        secretOverride: SECRET_A,
        nowEpochSec: now + 10,
      })
    ).toEqual({
      authorized: true,
      unlockedStages: ["DECOMPOSE", "DATA_STRUCTURE"],
    });

    // Stage 2 requires token
    expect(
      assertStageAuthorized({
        targetStage: "DATA_STRUCTURE",
        stageToken: undefined,
        problemId: "prob-1",
        secretOverride: SECRET_A,
        nowEpochSec: now,
      })
    ).toEqual({ authorized: false, reason: "missing_stage_token" });

    // Stage 2 authorized with stage2Token, Stage 3/4 locked
    expect(
      assertStageAuthorized({
        targetStage: "DATA_STRUCTURE",
        stageToken: stage2Token,
        problemId: "prob-1",
        secretOverride: SECRET_A,
        nowEpochSec: now + 10,
      })
    ).toEqual({
      authorized: true,
      unlockedStages: ["DECOMPOSE", "DATA_STRUCTURE"],
    });

    expect(
      assertStageAuthorized({
        targetStage: "EDGE_CASES",
        stageToken: stage2Token,
        problemId: "prob-1",
        secretOverride: SECRET_A,
        nowEpochSec: now + 10,
      })
    ).toEqual({ authorized: false, reason: "stage_locked" });

    expect(
      assertStageAuthorized({
        targetStage: "SYNTHESIS",
        stageToken: stage2Token,
        problemId: "prob-1",
        secretOverride: SECRET_A,
        nowEpochSec: now + 10,
      })
    ).toEqual({ authorized: false, reason: "stage_locked" });

    // Full unlock authorizes SYNTHESIS
    const fullToken = issueStageToken(
      {
        problemId: "prob-1",
        unlockedStages: [
          "DECOMPOSE",
          "DATA_STRUCTURE",
          "EDGE_CASES",
          "SYNTHESIS",
        ],
        nowEpochSec: now,
      },
      SECRET_A
    );
    expect(
      assertStageAuthorized({
        targetStage: "SYNTHESIS",
        stageToken: fullToken,
        problemId: "prob-1",
        secretOverride: SECRET_A,
        nowEpochSec: now + 10,
      })
    ).toEqual({
      authorized: true,
      unlockedStages: [
        "DECOMPOSE",
        "DATA_STRUCTURE",
        "EDGE_CASES",
        "SYNTHESIS",
      ],
    });
  });
});
