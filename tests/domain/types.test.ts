import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  COACHING_STAGES,
  CoachTurnRequestSchema,
  CoachTurnResponseSchema,
  CustomIntakeRequestSchema,
  CustomIntakeResponseSchema,
  DIFFICULTIES,
  EdgeFuzzRequestSchema,
  EdgeFuzzResponseSchema,
  GuardrailStatusSchema,
  ProblemSpecSchema,
  ProviderMetaSchema,
  RubricScoresSchema,
  SessionProgressSchema,
  type ProblemSpec,
} from "@/lib/domain/types";

function makeValidProblemSpec(): ProblemSpec {
  return {
    id: "two-sum-invariant",
    slug: "two-sum-invariant",
    title: "Pair Sum via Complement Lookup",
    category: "Hashing & Arrays",
    difficulty: "Foundational",
    estimatedMinutes: 15,
    statement:
      "Given an integer array nums and an integer target, return the two distinct indices whose values sum to target.",
    inputFormat: "nums: int[], target: int",
    outputFormat: "[i, j] with i != j",
    pedagogicalGoal:
      "Recognize why a single-pass complement index map avoids quadratic pair enumeration.",
    constraints: [
      "2 <= nums.length <= 10^5",
      "-10^9 <= nums[i], target <= 10^9",
    ],
    examples: [
      {
        input: "nums = [2, 7, 11, 15], target = 9",
        output: "[0, 1]",
        explanation: "nums[0] + nums[1] = 2 + 7 = 9.",
      },
      {
        input: "nums = [3, 3], target = 6",
        output: "[0, 1]",
        explanation: "Distinct indices hold duplicate values summing to 6.",
      },
    ],
    hiddenEdgeCases: [
      {
        id: "dup-half",
        name: "Duplicate half-target elements",
        input: "nums = [3, 3], target = 6",
        expectedBehavior: "Check complement before inserting current index.",
        whyItBreaksNaive: "Pre-populating map overwrites first index.",
      },
      {
        id: "self-pair",
        name: "Single half-target element",
        input: "nums = [3, 2, 4], target = 6",
        expectedBehavior: "Must not pair index 0 with itself.",
        whyItBreaksNaive: "Naive lookup without index check returns [0, 0].",
      },
      {
        id: "negatives",
        name: "Negative integers and zero target",
        input: "nums = [-3, 4, 3, 90], target = 0",
        expectedBehavior: "Pairs -3 and 3 correctly.",
        whyItBreaksNaive: "Two-pointer without sorting assumes non-negative values.",
      },
    ],
    dataStructureTradeoffs: [
      {
        structure: "Hash Map (value -> index)",
        timeComplexity: "O(n)",
        spaceComplexity: "O(n)",
        verdict: "optimal",
        reasoning: "Constant expected complement check per element.",
      },
      {
        structure: "Sorted Value-Index Pairs + Two Pointers",
        timeComplexity: "O(n log n)",
        spaceComplexity: "O(n)",
        verdict: "viable",
        reasoning: "Works in O(n log n) while preserving original indices.",
      },
      {
        structure: "Nested Loops",
        timeComplexity: "O(n^2)",
        spaceComplexity: "O(1)",
        verdict: "bottleneck",
        reasoning: "Exceeds time budget when n reaches 10^5.",
      },
    ],
    referenceTrace: {
      inputLabel: "nums = [3, 2, 4], target = 6",
      steps: [
        {
          stepNumber: 0,
          title: "Initialize map",
          lineFocus: "seen = {}",
          variables: { i: "-", target: "6" },
          structureName: "seen",
          structureState: [],
          note: "Start with empty complement map.",
        },
        {
          stepNumber: 1,
          title: "Inspect index 0",
          lineFocus: "need = 6 - 3 = 3",
          variables: { i: "0", val: "3", need: "3" },
          structureName: "seen",
          structureState: ["3 -> 0"],
          note: "3 not yet in seen; store 3 -> 0.",
        },
        {
          stepNumber: 2,
          title: "Inspect index 1",
          lineFocus: "need = 6 - 2 = 4",
          variables: { i: "1", val: "2", need: "4" },
          structureName: "seen",
          structureState: ["3 -> 0", "2 -> 1"],
          note: "4 not yet in seen; store 2 -> 1.",
        },
        {
          stepNumber: 3,
          title: "Inspect index 2",
          lineFocus: "need = 6 - 4 = 2",
          variables: { i: "2", val: "4", need: "2" },
          structureName: "seen",
          structureState: ["3 -> 0", "2 -> 1"],
          note: "Complement 2 found at index 1; return [1, 2].",
        },
      ],
    },
    canonicalConcepts: [
      "Complement invariant",
      "Single-pass lookup",
      "Index distinctness",
    ],
    isCustom: false,
  };
}

describe("domain types and schemas", () => {
  it("keeps client-safe domain modules free of server-only and Node built-ins", () => {
    const typesSrc = readFileSync(
      path.resolve(process.cwd(), "src/lib/domain/types.ts"),
      "utf8"
    );
    const machineSrc = readFileSync(
      path.resolve(process.cwd(), "src/lib/domain/state-machine.ts"),
      "utf8"
    );

    for (const src of [typesSrc, machineSrc]) {
      expect(src).not.toContain("server-only");
      expect(src).not.toContain("node:crypto");
      expect(src).not.toContain("node:fs");
    }

    expect(COACHING_STAGES).toEqual([
      "DECOMPOSE",
      "DATA_STRUCTURE",
      "EDGE_CASES",
      "SYNTHESIS",
    ]);
    expect(DIFFICULTIES).toEqual(["Foundational", "Intermediate", "Challenging"]);
  });

  it("validates ProblemSpecSchema and rejects incomplete or invalid specs", () => {
    const valid = makeValidProblemSpec();
    const parsed = ProblemSpecSchema.parse(valid);
    expect(parsed.isCustom).toBe(false);

    expect(
      ProblemSpecSchema.safeParse({
        ...valid,
        constraints: ["only one"],
      }).success
    ).toBe(false);

    expect(
      ProblemSpecSchema.safeParse({
        ...valid,
        hiddenEdgeCases: valid.hiddenEdgeCases.slice(0, 2),
      }).success
    ).toBe(false);

    expect(
      ProblemSpecSchema.safeParse({
        ...valid,
        referenceTrace: {
          inputLabel: "short",
          steps: valid.referenceTrace.steps.slice(0, 3),
        },
      }).success
    ).toBe(false);

    expect(
      ProblemSpecSchema.safeParse({
        ...valid,
        estimatedMinutes: 0,
      }).success
    ).toBe(false);
  });

  it("enforces bounds on RubricScoresSchema, GuardrailStatusSchema, and ProviderMetaSchema", () => {
    expect(
      RubricScoresSchema.safeParse({
        decomposition: 0,
        dataStructure: 100,
        edgeCases: 75,
        complexity: 50,
      }).success
    ).toBe(true);

    expect(
      RubricScoresSchema.safeParse({
        decomposition: -1,
        dataStructure: 80,
        edgeCases: 80,
        complexity: 80,
      }).success
    ).toBe(false);

    expect(
      RubricScoresSchema.safeParse({
        decomposition: 80,
        dataStructure: 101,
        edgeCases: 80,
        complexity: 80,
      }).success
    ).toBe(false);

    expect(
      GuardrailStatusSchema.safeParse({
        triggered: true,
        severity: "blocked",
        category: "prompt_injection",
        reason: "Ignored system prompt override attempt.",
      }).success
    ).toBe(true);

    expect(
      ProviderMetaSchema.safeParse({
        provider: "adaption",
        latencyMs: 142,
        fallbackUsed: false,
      }).success
    ).toBe(true);
  });

  it("validates CoachTurnRequestSchema and CoachTurnResponseSchema", () => {
    const req = CoachTurnRequestSchema.parse({
      problemId: "two-sum-invariant",
      stage: "DECOMPOSE",
      userMessage: "Input size up to 10^5 implies O(n) or O(n log n).",
    });
    expect(req.conversationHistory).toEqual([]);

    expect(
      CoachTurnRequestSchema.safeParse({
        problemId: "two-sum-invariant",
        stage: "DECOMPOSE",
        userMessage: "   ",
      }).success
    ).toBe(false);

    expect(
      CoachTurnRequestSchema.safeParse({
        problemId: "two-sum-invariant",
        stage: "DECOMPOSE",
        userMessage: "a".repeat(4001),
      }).success
    ).toBe(false);

    expect(
      CoachTurnRequestSchema.safeParse({
        problemId: "two-sum-invariant",
        stage: "DECOMPOSE",
        userMessage: "valid message",
        conversationHistory: Array.from({ length: 25 }, () => ({
          role: "user" as const,
          stage: "DECOMPOSE" as const,
          content: "msg",
          timestamp: "2026-12-23T00:00:00Z",
        })),
      }).success
    ).toBe(false);

    expect(
      CoachTurnResponseSchema.safeParse({
        stage: "DECOMPOSE",
        reasoningScore: 82,
        stagePassed: true,
        unlockedStages: ["DECOMPOSE", "DATA_STRUCTURE"],
        nextStageToken: "payload.signature",
        socraticPrompt: "Which lookup structure preserves original indices?",
        feedbackSummary: "Strong identification of asymptotic ceiling.",
        confirmedInsights: ["O(n^2) exceeds 10^5 bound"],
        logicGaps: [],
        rubricScores: {
          decomposition: 82,
          dataStructure: 40,
          edgeCases: 30,
          complexity: 70,
        },
        guardrail: {
          triggered: false,
          severity: "none",
          category: "none",
          reason: null,
        },
        flowchartMermaid: null,
        traceHighlightStep: 0,
        providerMeta: {
          provider: "offline",
          latencyMs: 3,
          fallbackUsed: false,
        },
      }).success
    ).toBe(true);
  });

  it("validates EdgeFuzz and CustomIntake contracts", () => {
    expect(
      EdgeFuzzRequestSchema.safeParse({
        problemId: "two-sum-invariant",
        pseudocode: "map = {}\nfor i, x in enumerate(nums):\n  if target - x in map: return [map[target - x], i]",
        claimedInvariant: "map stores only indices strictly less than i",
        stageToken: "abc.def",
      }).success
    ).toBe(true);

    expect(
      EdgeFuzzRequestSchema.safeParse({
        problemId: "two-sum-invariant",
        pseudocode: "short",
        claimedInvariant: "inv",
        stageToken: "",
      }).success
    ).toBe(false);

    expect(
      EdgeFuzzResponseSchema.safeParse({
        overallVerdict: "robust",
        passCount: 1,
        totalCount: 1,
        cases: [
          {
            id: "dup-half",
            name: "Duplicate half",
            input: "[3, 3], 6",
            expectedBehavior: "Return [0, 1]",
            predictedOutcome: "pass",
            failureExplanation: "",
            probingQuestion: "What if map insertion ran before the lookup?",
          },
        ],
        guardrail: {
          triggered: false,
          severity: "none",
          category: "none",
          reason: null,
        },
        providerMeta: {
          provider: "gemini",
          latencyMs: 320,
          fallbackUsed: true,
        },
      }).success
    ).toBe(true);

    expect(
      CustomIntakeRequestSchema.safeParse({
        rawPrompt:
          "Given an array of meeting intervals, determine the minimum number of conference rooms required.",
        titleHint: "Meeting Rooms II",
      }).success
    ).toBe(true);

    expect(
      CustomIntakeRequestSchema.safeParse({
        rawPrompt: "Too short",
      }).success
    ).toBe(false);

    expect(
      CustomIntakeResponseSchema.safeParse({
        problem: makeValidProblemSpec(),
        initialStageToken: "payload.sig",
        guardrail: {
          triggered: false,
          severity: "none",
          category: "none",
          reason: null,
        },
        providerMeta: {
          provider: "adaption",
          latencyMs: 250,
          fallbackUsed: false,
        },
      }).success
    ).toBe(true);
  });

  it("validates SessionProgressSchema with partial stageBestScores and ISO timestamps", () => {
    expect(
      SessionProgressSchema.safeParse({
        schemaVersion: 1,
        problemId: "two-sum-invariant",
        currentStage: "DECOMPOSE",
        unlockedStages: ["DECOMPOSE"],
        completedStages: [],
        stageBestScores: { DECOMPOSE: 64 },
        rubricScores: {
          decomposition: 64,
          dataStructure: 0,
          edgeCases: 0,
          complexity: 0,
        },
        stageToken: null,
        guardrailEventsCount: 0,
        updatedAt: "2026-12-23T12:52:13+05:30",
      }).success
    ).toBe(true);

    expect(
      SessionProgressSchema.safeParse({
        schemaVersion: 2,
        problemId: "two-sum-invariant",
        currentStage: "DECOMPOSE",
        unlockedStages: ["DECOMPOSE"],
        completedStages: [],
        stageBestScores: {},
        rubricScores: {
          decomposition: 0,
          dataStructure: 0,
          edgeCases: 0,
          complexity: 0,
        },
        stageToken: null,
        guardrailEventsCount: 0,
        updatedAt: "2026-12-23T12:52:13Z",
      }).success
    ).toBe(false);
  });
});
