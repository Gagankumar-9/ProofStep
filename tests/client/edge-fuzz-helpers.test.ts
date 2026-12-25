import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { CURATED_PROBLEMS } from "@/lib/data/problems";
import type { EdgeFuzzResponse } from "@/lib/domain/types";
import {
  EDGE_FUZZ_LIMITS,
  buildCoachFollowupFromFuzzResult,
  buildNaiveBaselineDraft,
  computeFuzzSummaryMetrics,
  validateEdgeFuzzInputs,
} from "@/lib/studio/edge-fuzz-helpers";

function makeFuzzResponse(
  overrides: Partial<EdgeFuzzResponse> = {}
): EdgeFuzzResponse {
  return {
    overallVerdict: "partial",
    passCount: 1,
    totalCount: 3,
    cases: [
      {
        id: "edge-1",
        name: "Exact boundary handoff",
        input: "deliveries = [[5, 10], [10, 15]]",
        expectedBehavior: "Returns 1",
        predictedOutcome: "pass",
        failureExplanation: "",
        probingQuestion: "Why does >= free the dock?",
      },
      {
        id: "edge-2",
        name: "Unsorted arrivals",
        input: "deliveries = [[15, 25], [0, 10]]",
        expectedBehavior: "Returns 1",
        predictedOutcome: "fail",
        failureExplanation: "Missing sort by arrival.",
        probingQuestion: "How does unsorted order affect dock reuse?",
      },
      {
        id: "edge-3",
        name: "Long anchor interval",
        input: "deliveries = [[0, 100], [10, 20]]",
        expectedBehavior: "Returns 2",
        predictedOutcome: "uncertain",
        failureExplanation: "Unclear tracking of still-active intervals.",
        probingQuestion: "Which end times stay active?",
      },
    ],
    guardrail: {
      triggered: false,
      severity: "none",
      category: "none",
      reason: null,
    },
    providerMeta: {
      provider: "offline",
      latencyMs: 3,
      fallbackUsed: false,
    },
    ...overrides,
  };
}

describe("edge-fuzz-helpers", () => {
  it("keeps edge-fuzz-helpers free of server-only and node:* imports", () => {
    const src = readFileSync(
      path.resolve(process.cwd(), "src/lib/studio/edge-fuzz-helpers.ts"),
      "utf8"
    );
    expect(src).not.toContain("server-only");
    expect(src).not.toContain("node:");
  });

  it("validates pseudocode and claimed invariant length boundaries", () => {
    expect(
      validateEdgeFuzzInputs("for x in items: check(x)", "invariant holds")
    ).toEqual({
      valid: true,
      pseudocodeError: null,
      invariantError: null,
    });

    const tooShort = validateEdgeFuzzInputs("short", "inv");
    expect(tooShort.valid).toBe(false);
    expect(tooShort.pseudocodeError).toContain(
      String(EDGE_FUZZ_LIMITS.minPseudocode)
    );
    expect(tooShort.invariantError).toContain(
      String(EDGE_FUZZ_LIMITS.minInvariant)
    );

    const tooLong = validateEdgeFuzzInputs(
      "x".repeat(EDGE_FUZZ_LIMITS.maxPseudocode + 1),
      "y".repeat(EDGE_FUZZ_LIMITS.maxInvariant + 1)
    );
    expect(tooLong.valid).toBe(false);
    expect(tooLong.pseudocodeError).toContain(
      String(EDGE_FUZZ_LIMITS.maxPseudocode)
    );
    expect(tooLong.invariantError).toContain(
      String(EDGE_FUZZ_LIMITS.maxInvariant)
    );
  });

  it("computes deterministic scorecard metrics across robust, partial, flawed, and empty outcomes", () => {
    expect(computeFuzzSummaryMetrics(makeFuzzResponse())).toEqual({
      passCount: 1,
      failCount: 1,
      uncertainCount: 1,
      totalCount: 3,
      passRatePercent: 33,
      verdictLabel: "Partial Coverage",
    });

    expect(
      computeFuzzSummaryMetrics(
        makeFuzzResponse({
          overallVerdict: "robust",
          cases: [
            {
              id: "edge-1",
              name: "Case 1",
              input: "x = 1",
              expectedBehavior: "Returns 1",
              predictedOutcome: "pass",
              failureExplanation: "",
              probingQuestion: "Confirmed?",
            },
            {
              id: "edge-2",
              name: "Case 2",
              input: "x = 2",
              expectedBehavior: "Returns 2",
              predictedOutcome: "pass",
              failureExplanation: "",
              probingQuestion: "Confirmed?",
            },
          ],
        })
      )
    ).toEqual({
      passCount: 2,
      failCount: 0,
      uncertainCount: 0,
      totalCount: 2,
      passRatePercent: 100,
      verdictLabel: "Robust",
    });

    expect(
      computeFuzzSummaryMetrics(
        makeFuzzResponse({
          overallVerdict: "flawed",
          cases: [],
        })
      )
    ).toEqual({
      passCount: 0,
      failCount: 0,
      uncertainCount: 0,
      totalCount: 0,
      passRatePercent: 0,
      verdictLabel: "Flawed",
    });
  });

  it("builds valid naive baselines with zero optimal trade-offs or hidden edge-case leaks", () => {
    for (const problem of CURATED_PROBLEMS) {
      const draft = buildNaiveBaselineDraft(problem);
      expect(
        validateEdgeFuzzInputs(draft.pseudocode, draft.claimedInvariant).valid
      ).toBe(true);

      const combinedLower =
        `${draft.pseudocode}\n${draft.claimedInvariant}`.toLowerCase();
      const optimalTradeoff = problem.dataStructureTradeoffs.find(
        (t) => t.verdict === "optimal"
      );

      if (optimalTradeoff) {
        expect(combinedLower).not.toContain(
          optimalTradeoff.reasoning.toLowerCase()
        );
      }

      for (const edge of problem.hiddenEdgeCases) {
        expect(combinedLower).not.toContain(edge.name.toLowerCase());
        expect(combinedLower).not.toContain(edge.input.toLowerCase());
        expect(combinedLower).not.toContain(edge.whyItBreaksNaive.toLowerCase());
      }
    }
  });

  it("formats actionable coach follow-up drafts for both failing and passing runs", () => {
    const partialNote = buildCoachFollowupFromFuzzResult(makeFuzzResponse());
    expect(partialNote).toContain("[FAIL] Unsorted arrivals");
    expect(partialNote).toContain("[UNCERTAIN] Long anchor interval");
    expect(partialNote).toContain("1/3 passed");

    const allPassedNote = buildCoachFollowupFromFuzzResult(
      makeFuzzResponse({
        overallVerdict: "robust",
        cases: [
          {
            id: "edge-1",
            name: "Exact boundary handoff",
            input: "[[5, 10], [10, 15]]",
            expectedBehavior: "Returns 1",
            predictedOutcome: "pass",
            failureExplanation: "",
            probingQuestion: "Confirmed?",
          },
        ],
      })
    );
    expect(allPassedNote).toContain("1/1 adversarial cases (100%)");
    expect(allPassedNote).toContain("Exact boundary handoff");
  });
});
