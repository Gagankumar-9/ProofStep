import { describe, expect, it } from "vitest";
import {
  buildCustomProblemId,
  normalizeCustomProblemDraft,
} from "@/lib/data/custom-intake";
import { CURATED_PROBLEMS } from "@/lib/data/problems";
import { ProblemSpecSchema } from "@/lib/domain/types";

function makeRawDraft(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  const template = structuredClone(CURATED_PROBLEMS[0]) as Record<string, unknown>;
  return {
    ...template,
    id: "raw-id-without-prefix",
    slug: "warehouse-dock-allocation", // intentionally collides with curated slug
    title: "  Custom Interval Merger \u0007\u202E ",
    isCustom: false,
    referenceTrace: {
      inputLabel: "intervals = [[1, 3], [2, 6]]",
      steps: (
        (template.referenceTrace as { steps: Array<Record<string, unknown>> })
          .steps
      ).map((step, index) => ({
        ...step,
        stepNumber: 90 + index, // intentionally scrambled numbers
      })),
    },
    ...overrides,
  };
}

describe("buildCustomProblemId", () => {
  it("normalizes uppercase and special characters into safe custom- kebab IDs", () => {
    const id = buildCustomProblemId("  Meeting Rooms II!! @2026  ");
    expect(id).toBe("custom-meeting-rooms-ii-2026");
    expect(id).toMatch(/^custom-[a-z0-9-]+$/);
    expect(id.length).toBeLessThanOrEqual(80);
  });

  it("falls back safely on empty/punctuation seeds and enforces 80-char cap", () => {
    expect(buildCustomProblemId("!!!@@@###")).toBe("custom-problem");
    expect(buildCustomProblemId("")).toBe("custom-problem");

    const longId = buildCustomProblemId("word ".repeat(40), "ab12");
    expect(longId.startsWith("custom-")).toBe(true);
    expect(longId.endsWith("-ab12")).toBe(true);
    expect(longId.length).toBeLessThanOrEqual(80);
    expect(longId).toMatch(/^custom-[a-z0-9-]+$/);
  });

  it("avoids double-prefixing seeds that already start with custom-", () => {
    expect(buildCustomProblemId("custom-my-problem")).toBe("custom-my-problem");
  });
});

describe("normalizeCustomProblemDraft", () => {
  it("sanitizes strings, forces isCustom, re-indexes trace steps, and prevents slug collisions", () => {
    const result = normalizeCustomProblemDraft(makeRawDraft(), {
      forcedId: "custom-user-session-01",
    });

    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }

    const { problem } = result;
    expect(ProblemSpecSchema.safeParse(problem).success).toBe(true);
    expect(problem.isCustom).toBe(true);
    expect(problem.id).toBe("custom-user-session-01");
    expect(problem.title).toBe("Custom Interval Merger");
    expect(problem.slug).not.toBe("warehouse-dock-allocation");
    expect(
      CURATED_PROBLEMS.some((curated) => curated.slug === problem.slug)
    ).toBe(false);

    problem.referenceTrace.steps.forEach((step, idx) => {
      expect(step.stepNumber).toBe(idx + 1);
    });
  });

  it("rejects non-object inputs cleanly", () => {
    for (const invalid of [null, undefined, "string", 42, ["array"]]) {
      const result = normalizeCustomProblemDraft(invalid);
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.errors.length).toBeGreaterThan(0);
      }
    }
  });

  it("rejects drafts without an optimal tradeoff or with duplicate edge-case IDs", () => {
    const noOptimal = makeRawDraft({
      dataStructureTradeoffs: [
        {
          structure: "Approach A",
          timeComplexity: "O(n^2)",
          spaceComplexity: "O(1)",
          verdict: "bottleneck",
          reasoning: "Too slow for large inputs.",
        },
        {
          structure: "Approach B",
          timeComplexity: "O(n log n)",
          spaceComplexity: "O(n)",
          verdict: "viable",
          reasoning: "Reasonable alternative.",
        },
        {
          structure: "Approach C",
          timeComplexity: "O(n^3)",
          spaceComplexity: "O(1)",
          verdict: "bottleneck",
          reasoning: "Exceeds limits.",
        },
      ],
    });

    const noOptimalResult = normalizeCustomProblemDraft(noOptimal);
    expect(noOptimalResult.ok).toBe(false);
    if (!noOptimalResult.ok) {
      expect(
        noOptimalResult.errors.some((err) => err.includes("optimal"))
      ).toBe(true);
    }

    const dupEdge = makeRawDraft({
      hiddenEdgeCases: [
        {
          id: "dup-edge",
          name: "Case 1",
          input: "x = 1",
          expectedBehavior: "Returns 1",
          whyItBreaksNaive: "Naive fails.",
        },
        {
          id: "dup-edge",
          name: "Case 2",
          input: "x = 2",
          expectedBehavior: "Returns 2",
          whyItBreaksNaive: "Naive fails.",
        },
        {
          id: "edge-3",
          name: "Case 3",
          input: "x = 3",
          expectedBehavior: "Returns 3",
          whyItBreaksNaive: "Naive fails.",
        },
      ],
    });

    const dupEdgeResult = normalizeCustomProblemDraft(dupEdge);
    expect(dupEdgeResult.ok).toBe(false);
    if (!dupEdgeResult.ok) {
      expect(
        dupEdgeResult.errors.some((err) => err.includes("unique"))
      ).toBe(true);
    }
  });

  it("returns clean Zod validation errors when required fields are missing", () => {
    const incomplete = makeRawDraft({
      constraints: ["Only one constraint"],
      examples: [],
    });

    const result = normalizeCustomProblemDraft(incomplete);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors.some((err) => err.startsWith("constraints:"))).toBe(
        true
      );
      expect(result.errors.some((err) => err.startsWith("examples:"))).toBe(
        true
      );
    }
  });

  it("coerces LLM stringified trace variables, structureState strings, and enforces custom- slugs", () => {
    const template = structuredClone(CURATED_PROBLEMS[0]) as Record<string, unknown>;
    const rawSteps = (
      template.referenceTrace as { steps: Array<Record<string, unknown>> }
    ).steps;

    const llmShapedDraft = makeRawDraft({
      id: "server-maint-merge-001",
      slug: "server-maintenance-window-merge",
      estimatedMinutes: 45.4,
      referenceTrace: {
        inputLabel: "[[10, 20], [1, 5]]",
        steps: rawSteps.map((step, index) => ({
          ...step,
          variables:
            index === 0
              ? "intervals = [[1, 5], [10, 20]]"
              : { count: index + 1, active: [1, 5] },
          structureState:
            index === 0 ? "[[1, 5], [10, 20]]" : [[1, 5], 10],
        })),
      },
    });

    const normalized = normalizeCustomProblemDraft(llmShapedDraft);
    expect(normalized.ok).toBe(true);
    if (!normalized.ok) {
      return;
    }

    expect(normalized.problem.slug).toBe("custom-server-maintenance-window-merge");
    expect(normalized.problem.estimatedMinutes).toBe(45);
    expect(normalized.problem.referenceTrace.steps[0]?.variables).toEqual({
      state: "intervals = [[1, 5], [10, 20]]",
    });
    expect(normalized.problem.referenceTrace.steps[0]?.structureState).toEqual([
      "[[1, 5], [10, 20]]",
    ]);
    expect(normalized.problem.referenceTrace.steps[1]?.variables).toEqual({
      count: "2",
      active: "[1,5]",
    });
  });
});
