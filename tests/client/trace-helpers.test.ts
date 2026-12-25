import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { CURATED_PROBLEMS } from "@/lib/data/problems";
import type { DataStructureTradeoff, TraceStep } from "@/lib/domain/types";
import {
  clampTraceStepIndex,
  computeVariableDiff,
  sortTradeoffsForMatrix,
} from "@/lib/studio/trace-helpers";

function makeStep(
  stepNumber: number,
  variables: Record<string, string>
): TraceStep {
  return {
    stepNumber,
    title: `Step ${stepNumber}`,
    lineFocus: "step()",
    variables,
    structureName: "stack",
    structureState: ["item"],
    note: "Invariant holds.",
  };
}

describe("trace-helpers", () => {
  it("keeps trace-helpers free of server-only and node:* imports", () => {
    const src = readFileSync(
      path.resolve(process.cwd(), "src/lib/studio/trace-helpers.ts"),
      "utf8"
    );
    expect(src).not.toContain("server-only");
    expect(src).not.toContain("node:");
  });

  it("computes variable diffs accurately on frame 0 and subsequent transitions", () => {
    const step1 = makeStep(1, { i: "0", maxDocks: "1" });
    const frame0Diff = computeVariableDiff(step1, null);
    expect(frame0Diff).toEqual([
      { key: "i", value: "0", changed: false, isNew: false },
      { key: "maxDocks", value: "1", changed: false, isNew: false },
    ]);

    const step2 = makeStep(2, { i: "1", maxDocks: "1", minEnd: "50" });
    const frame1Diff = computeVariableDiff(step2, step1);
    expect(frame1Diff).toEqual([
      { key: "i", value: "1", changed: true, isNew: false },
      { key: "maxDocks", value: "1", changed: false, isNew: false },
      { key: "minEnd", value: "50", changed: false, isNew: true },
    ]);
  });

  it("clamps trace step indices safely across boundaries and nullish inputs", () => {
    expect(clampTraceStepIndex(null, 5)).toBe(0);
    expect(clampTraceStepIndex(undefined, 5)).toBe(0);
    expect(clampTraceStepIndex(Number.NaN, 5)).toBe(0);
    expect(clampTraceStepIndex(-4, 5)).toBe(0);
    expect(clampTraceStepIndex(2, 5)).toBe(2);
    expect(clampTraceStepIndex(99, 5)).toBe(4);
    expect(clampTraceStepIndex(3, 0)).toBe(0);
  });

  it("sorts tradeoffs optimal -> viable -> bottleneck without mutating the source array", () => {
    const raw: DataStructureTradeoff[] = [
      {
        structure: "Brute Force",
        timeComplexity: "O(n^2)",
        spaceComplexity: "O(1)",
        verdict: "bottleneck",
        reasoning: "Too slow.",
      },
      {
        structure: "Sorted Two-Pointer",
        timeComplexity: "O(n log n)",
        spaceComplexity: "O(n)",
        verdict: "viable",
        reasoning: "Good alternative.",
      },
      {
        structure: "Hash Index",
        timeComplexity: "O(n)",
        spaceComplexity: "O(n)",
        verdict: "optimal",
        reasoning: "Fastest linear scan.",
      },
    ];
    const snapshot = structuredClone(raw);

    const sorted = sortTradeoffsForMatrix(raw);
    expect(raw).toEqual(snapshot);
    expect(sorted.map((item) => item.verdict)).toEqual([
      "optimal",
      "viable",
      "bottleneck",
    ]);

    for (const problem of CURATED_PROBLEMS) {
      const problemSorted = sortTradeoffsForMatrix(
        problem.dataStructureTradeoffs
      );
      expect(problemSorted[0]?.verdict).toBe("optimal");
    }
  });
});
