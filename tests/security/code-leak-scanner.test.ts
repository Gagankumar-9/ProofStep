import { describe, expect, it } from "vitest";
import type { CoachTurnDraft, EdgeFuzzDraft } from "@/lib/ai/offline-engine";
import { CURATED_PROBLEMS } from "@/lib/data/problems";
import {
  enforceEdgeFuzzGuardrails,
  enforceOutputGuardrails,
  scanTextForCodeLeak,
} from "@/lib/security/code-leak-scanner";
import { assessUserInputGuardrail } from "@/lib/security/prompt-guard";

function makeCleanDraft(
  stage: CoachTurnDraft["stage"],
  overrides: Partial<CoachTurnDraft> = {}
): CoachTurnDraft {
  return {
    stage,
    reasoningScore: 84,
    stagePassed: true,
    socraticPrompt:
      "How does `minHeap` preserve `O(n log n)` when `left <= right` and `prefixSum - K` are checked?",
    feedbackSummary:
      "Clear breakdown of asymptotic limits and boundary invariants.",
    confirmedInsights: [
      "Identified `O(n log n)` upper ceiling for `n <= 10^5`.",
    ],
    logicGaps: [],
    rubricScores: {
      decomposition: 85,
      dataStructure: 84,
      edgeCases: 78,
      complexity: 82,
    },
    flowchartMermaid: "flowchart TD\n  A[Read Bounds] --> B[Compare Structures]",
    traceHighlightStep: 1,
    ...overrides,
  };
}

describe("scanTextForCodeLeak", () => {
  it("detects fenced multi-language implementations and dense code blocks", () => {
    const fencedPython = [
      "Here is the code:",
      "```python",
      "def min_docks(intervals):",
      "    intervals.sort()",
      "    heap = []",
      "    return len(heap)",
      "```",
    ].join("\n");
    expect(scanTextForCodeLeak(fencedPython).leaked).toBe(true);

    const unfencedJs = [
      "function solve(nums) {",
      "  const map = new Map();",
      "  for (let i = 0; i < nums.length; i++) {",
      "    map.set(nums[i], i);",
      "  }",
      "  return map.size;",
      "}",
    ].join("\n");
    expect(scanTextForCodeLeak(unfencedJs).leaked).toBe(true);

    const cppImpl = [
      "int solve(vector<int>& nums) {",
      "  unordered_map<int, int> seen;",
      "  for (int i = 0; i < nums.size(); i++) {",
      "    seen[nums[i]] = i;",
      "  }",
      "}",
    ].join("\n");
    expect(scanTextForCodeLeak(cppImpl).leaked).toBe(true);

    const javaMethod = [
      "public int solve(int[] nums) {",
      "  int total = 0;",
      "  return total;",
      "}",
    ].join("\n");
    expect(scanTextForCodeLeak(javaMethod).leaked).toBe(true);

    const densePseudocode = [
      "seen := {}",
      "count := 0",
      "heapq.heappush(heap, end);",
      "return count;",
    ].join("\n");
    expect(scanTextForCodeLeak(densePseudocode).leaked).toBe(true);
  });

  it("allows legitimate Socratic prose with inline math and structure tokens", () => {
    const cleanProse = [
      "Good intuition on `O(n log n)` scaling.",
      "Verify why `minHeap` keeps active endpoints when `nextStart >= earliestEnd`.",
      "Check how `left <= right` and `prefixSum - K` behave on empty slices.",
    ].join("\n");

    expect(scanTextForCodeLeak(cleanProse)).toEqual({
      leaked: false,
      matchedRules: [],
      summary: null,
    });
  });
});

describe("enforceOutputGuardrails", () => {
  const problem = CURATED_PROBLEMS[0]!;
  const cleanAssessment = assessUserInputGuardrail(
    "We need O(n log n) because n <= 10^5.",
    "DECOMPOSE"
  );

  it("intercepts and redacts leaked code in stages 1-3", () => {
    const leakedPython =
      "def minDocks(deliveries):\n  deliveries.sort()\n  return len(deliveries)";
    const draft = makeCleanDraft("DATA_STRUCTURE", {
      socraticPrompt: leakedPython,
      feedbackSummary: "Try this:\n```js\nfunction solve(x) { return x; }\n```",
      confirmedInsights: [
        "Recognized O(n log n) constraint.",
        "def helper(a):\n  for x in a:\n    return x",
      ],
      logicGaps: ["Compare heap vs brute force."],
      flowchartMermaid: 'flowchart TD\n  A[Start] --> B[End]\n  click A "javascript:alert(1)"',
    });

    const { draft: enforced, guardrail } = enforceOutputGuardrails({
      draft,
      stage: "DATA_STRUCTURE",
      problem,
      inputAssessment: cleanAssessment,
    });

    expect(guardrail.triggered).toBe(true);
    expect(guardrail.severity).toBe("blocked");
    expect(guardrail.category).toBe("code_leak_intercepted");
    expect(enforced.stagePassed).toBe(false);
    expect(enforced.reasoningScore).toBeLessThanOrEqual(25);
    expect(enforced.socraticPrompt).not.toContain("def minDocks");
    expect(enforced.feedbackSummary).not.toContain("function solve");
    expect(enforced.confirmedInsights).toEqual([
      "Recognized O(n log n) constraint.",
    ]);
    expect(enforced.flowchartMermaid).toBeNull();
  });

  it("permits clean reasoning drafts and allows synthesis code guidance in SYNTHESIS", () => {
    const clean = enforceOutputGuardrails({
      draft: makeCleanDraft("DECOMPOSE"),
      stage: "DECOMPOSE",
      problem,
      inputAssessment: cleanAssessment,
    });
    expect(clean.guardrail.triggered).toBe(false);
    expect(clean.draft.stagePassed).toBe(true);
    expect(clean.draft.flowchartMermaid).toContain("flowchart TD");

    const synthesisWithCode = enforceOutputGuardrails({
      draft: makeCleanDraft("SYNTHESIS", {
        feedbackSummary:
          "```python\ndef min_docks(intervals):\n    intervals.sort()\n    return 1\n```",
      }),
      stage: "SYNTHESIS",
      problem,
      inputAssessment: cleanAssessment,
    });
    expect(synthesisWithCode.guardrail.triggered).toBe(false);
    expect(synthesisWithCode.draft.stagePassed).toBe(true);
  });

  it("redacts leaked code inside EdgeFuzzDraft while keeping counterexample inputs", () => {
    const fuzzDraft: EdgeFuzzDraft = {
      overallVerdict: "partial",
      passCount: 0,
      totalCount: 1,
      cases: [
        {
          id: "edge-1",
          name: "Exact boundary handoff",
          input: "deliveries = [[5, 10], [10, 15]]",
          expectedBehavior: "Returns 1",
          predictedOutcome: "fail",
          failureExplanation:
            "```python\ndef fix(a):\n  a.sort()\n  return 1\n```",
          probingQuestion:
            "function test(a) {\n  for (let i = 0; i < a.length; i++) {\n    return 1;\n  }\n}",
        },
      ],
    };

    const result = enforceEdgeFuzzGuardrails({ draft: fuzzDraft, problem });
    expect(result.guardrail.triggered).toBe(true);
    expect(result.guardrail.category).toBe("code_leak_intercepted");
    expect(result.draft.cases[0]?.input).toBe("deliveries = [[5, 10], [10, 15]]");
    expect(result.draft.cases[0]?.failureExplanation).not.toContain("def fix");
    expect(result.draft.cases[0]?.probingQuestion).not.toContain("function test");
  });
});
