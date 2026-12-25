import "server-only";

import { normalizeCustomProblemDraft } from "@/lib/data/custom-intake";
import { STAGE_PASS_THRESHOLD, getStageIndex } from "@/lib/domain/state-machine";
import {
  CoachTurnResponseSchema,
  EdgeFuzzResponseSchema,
  type CoachingStage,
  type EdgeFuzzCase,
  type ProblemSpec,
  type RubricScores,
} from "@/lib/domain/types";
import { z } from "zod";

export const CoachTurnDraftSchema = CoachTurnResponseSchema.pick({
  stage: true,
  reasoningScore: true,
  stagePassed: true,
  socraticPrompt: true,
  feedbackSummary: true,
  confirmedInsights: true,
  logicGaps: true,
  rubricScores: true,
  flowchartMermaid: true,
  traceHighlightStep: true,
});
export type CoachTurnDraft = z.infer<typeof CoachTurnDraftSchema>;

export const EdgeFuzzDraftSchema = EdgeFuzzResponseSchema.pick({
  overallVerdict: true,
  passCount: true,
  totalCount: true,
  cases: true,
});
export type EdgeFuzzDraft = z.infer<typeof EdgeFuzzDraftSchema>;

const STOP_WORDS = new Set([
  "the",
  "and",
  "for",
  "with",
  "that",
  "this",
  "from",
  "into",
  "when",
  "where",
  "each",
  "must",
  "only",
  "have",
  "will",
  "then",
  "than",
  "more",
  "less",
  "both",
  "all",
  "not",
  "are",
  "can",
  "use",
  "using",
  "value",
  "values",
  "element",
  "elements",
  "input",
  "output",
  "return",
  "returns",
]);

function extractKeywords(text: string): string[] {
  const tokens = text
    .toLowerCase()
    .replace(/[^a-z0-9_+*/^-]+/g, " ")
    .split(/\s+/)
    .filter((token) => token.length >= 3 && !STOP_WORDS.has(token));
  return Array.from(new Set(tokens));
}

function countKeywordOverlap(textLower: string, target: string): number {
  const keywords = extractKeywords(target);
  if (keywords.length === 0) {
    return 0;
  }
  let hits = 0;
  for (const kw of keywords) {
    if (textLower.includes(kw)) {
      hits += 1;
    }
  }
  return hits / keywords.length;
}

function hasComplexityMention(textLower: string): boolean {
  return /\bo\s*\([^)]+\)|\bn\s*log\s*n|\blog\s*n|\bquadratic|\blinear|\bconstant|\bexponential|\btime\s+complexity|\bspace\s+complexity/.test(
    textLower
  );
}

function hasBoundOrScaleMention(textLower: string): boolean {
  return /10\^\d|10\s*\*\*\s*\d|\bn\s*<=|\bupper\s+bound|\bbound|\bconstraint|\blength|\bcapacity|\bsize/.test(
    textLower
  );
}

function sanitizeMermaidLabel(raw: string): string {
  const cleaned = raw.replace(/[^A-Za-z0-9 _+-]/g, " ").replace(/\s+/g, " ").trim();
  return (cleaned || "Reasoning Step").slice(0, 44);
}

function buildStageMermaidDiagram(
  problem: ProblemSpec,
  stage: CoachingStage
): string {
  const optimalStructure = sanitizeMermaidLabel(
    problem.dataStructureTradeoffs.find((t) => t.verdict === "optimal")
      ?.structure ?? "Optimal Representation"
  );
  const firstConcept = sanitizeMermaidLabel(
    problem.canonicalConcepts[0] ?? "Core Invariant"
  );

  if (stage === "DECOMPOSE") {
    return [
      "flowchart TD",
      "  A[Read Input Format and Bounds] --> B[Identify Asymptotic Ceiling]",
      `  B --> C[Extract ${firstConcept}]`,
    ].join("\n");
  }

  if (stage === "DATA_STRUCTURE") {
    return [
      "flowchart TD",
      "  A[Eliminate Bottleneck Approaches] --> B[Evaluate Time and Space Budget]",
      `  B --> C[Select ${optimalStructure}]`,
    ].join("\n");
  }

  if (stage === "EDGE_CASES") {
    return [
      "flowchart TD",
      `  A[Trace ${optimalStructure}] --> B[Test Boundary Inputs]`,
      "  B --> C[Verify Invariant Under Edge Cases]",
    ].join("\n");
  }

  return [
    "flowchart TD",
    "  A[Initialize Invariant State] --> B[Execute Transition Step]",
    "  B --> C[Verify Guards and Finalize Output]",
  ].join("\n");
}

function clampInt(value: number): number {
  return Math.max(0, Math.min(100, Math.round(value)));
}

/**
 * Deterministically evaluates a learner's reasoning turn without live AI calls.
 * Never emits ready-made implementation code in stages 1 through 3.
 */
export function buildOfflineCoachDraft(params: {
  problem: ProblemSpec;
  stage: CoachingStage;
  userMessage: string;
  selectedDataStructure?: string;
  pseudocodeDraft?: string;
}): CoachTurnDraft {
  const combinedText = [
    params.userMessage,
    params.selectedDataStructure ?? "",
    params.pseudocodeDraft ?? "",
  ]
    .join(" ")
    .toLowerCase();

  const wordCount = params.userMessage.trim().split(/\s+/).filter(Boolean).length;
  const substanceBonus = Math.min(20, Math.floor(wordCount / 3) * 4);
  const mentionsComplexity = hasComplexityMention(combinedText);
  const mentionsBounds = hasBoundOrScaleMention(combinedText);

  const confirmedInsights: string[] = [];
  const logicGaps: string[] = [];

  let stageScore = 30 + substanceBonus;

  const optimalTradeoff =
    params.problem.dataStructureTradeoffs.find((t) => t.verdict === "optimal") ??
    params.problem.dataStructureTradeoffs[0];
  const bottleneckTradeoff = params.problem.dataStructureTradeoffs.find(
    (t) => t.verdict === "bottleneck"
  );

  if (params.stage === "DECOMPOSE") {
    if (mentionsBounds) {
      stageScore += 20;
      confirmedInsights.push(
        "Identified quantitative input bounds governing feasible runtime."
      );
    } else {
      logicGaps.push(
        "Quantify the exact input scale bounds and why quadratic scanning exceeds the time budget."
      );
    }

    if (mentionsComplexity) {
      stageScore += 15;
      confirmedInsights.push(
        "Framed an explicit asymptotic complexity target before selecting implementation details."
      );
    } else {
      logicGaps.push(
        "State the maximum asymptotic time complexity permitted by the constraints."
      );
    }

    let conceptMatches = 0;
    for (const concept of params.problem.canonicalConcepts) {
      if (countKeywordOverlap(combinedText, concept) >= 0.35) {
        conceptMatches += 1;
        confirmedInsights.push(`Addressed concept: ${concept}.`);
      }
    }
    if (conceptMatches === 0) {
      const missingConcept = params.problem.canonicalConcepts[0];
      if (missingConcept) {
        logicGaps.push(
          `Clarify the core invariant around ${missingConcept.toLowerCase()}.`
        );
      }
    } else {
      stageScore += Math.min(25, conceptMatches * 12);
    }
  } else if (params.stage === "DATA_STRUCTURE") {
    const selected = (params.selectedDataStructure ?? "").toLowerCase();
    const optimalMatch =
      optimalTradeoff !== undefined &&
      (countKeywordOverlap(combinedText, optimalTradeoff.structure) >= 0.35 ||
        countKeywordOverlap(selected, optimalTradeoff.structure) >= 0.35);

    if (optimalMatch && optimalTradeoff) {
      stageScore += 30;
      confirmedInsights.push(
        `Identified ${optimalTradeoff.structure} as the target representation.`
      );
    } else if (optimalTradeoff) {
      logicGaps.push(
        `Evaluate why stronger structural invariants outperform a brute-force scan for ${params.problem.category}.`
      );
    }

    if (mentionsComplexity) {
      stageScore += 20;
      confirmedInsights.push(
        "Justified structure choice using explicit time and space bounds."
      );
    } else {
      logicGaps.push(
        "Compare exact Big-O time and auxiliary space trade-offs between candidate representations."
      );
    }

    if (
      bottleneckTradeoff &&
      countKeywordOverlap(combinedText, bottleneckTradeoff.structure) >= 0.3
    ) {
      stageScore += 10;
      confirmedInsights.push(
        `Contrasted candidate strategy against bottleneck (${bottleneckTradeoff.structure}).`
      );
    } else if (bottleneckTradeoff) {
      logicGaps.push(
        `Explain why ${bottleneckTradeoff.structure} fails under worst-case constraints.`
      );
    }
  } else if (params.stage === "EDGE_CASES") {
    let coveredCases = 0;
    for (const edge of params.problem.hiddenEdgeCases) {
      const overlap = Math.max(
        countKeywordOverlap(combinedText, edge.name),
        countKeywordOverlap(combinedText, edge.whyItBreaksNaive),
        countKeywordOverlap(combinedText, edge.expectedBehavior)
      );
      if (overlap >= 0.25) {
        coveredCases += 1;
        confirmedInsights.push(`Addressed boundary condition: ${edge.name}.`);
      } else {
        logicGaps.push(`Verify behavior on edge case: ${edge.name} (${edge.input}).`);
      }
    }
    stageScore += Math.min(45, coveredCases * 18);

    const hasBoundaryDiscipline =
      /\b(empty|single|minimal|singleton|zero|negative|duplicate)\b/.test(
        combinedText
      ) && /\b(<=|>=|tie|boundary|equal|strict|inclusive)\b/.test(combinedText);
    const hasInvariantDiscipline =
      /\b(invariant|monotone|monotonic|termination|finite|off-by-one)\b/.test(
        combinedText
      );
    if (hasBoundaryDiscipline && hasInvariantDiscipline && coveredCases === 0) {
      stageScore += 15;
      confirmedInsights.push(
        "Analyzed minimal inputs, equality boundary rules, and loop invariant preservation."
      );
    }

    if ((params.pseudocodeDraft ?? "").trim().length >= 20) {
      stageScore += 10;
      confirmedInsights.push("Supplied structured draft logic for boundary tracing.");
    } else {
      logicGaps.push(
        "Outline step-by-step pseudocode transitions so edge-case guards can be verified."
      );
    }
  } else {
    const draftLen = (params.pseudocodeDraft ?? "").trim().length;
    if (draftLen >= 30 || wordCount >= 18) {
      stageScore += 25;
      confirmedInsights.push("Articulated complete state transition logic.");
    } else {
      logicGaps.push(
        "Expand the initialization, loop/recurrence transition, and termination step."
      );
    }

    if (mentionsComplexity) {
      stageScore += 15;
      confirmedInsights.push("Included final complexity justification.");
    } else {
      logicGaps.push("Confirm final worst-case time and space complexity.");
    }

    const conceptCoverage = params.problem.canonicalConcepts.filter(
      (c) => countKeywordOverlap(combinedText, c) >= 0.25
    ).length;
    stageScore += Math.min(20, conceptCoverage * 10);
  }

  const reasoningScore = clampInt(stageScore);
  const stagePassed = reasoningScore >= STAGE_PASS_THRESHOLD;

  const rubricScores: RubricScores = {
    decomposition: clampInt(
      params.stage === "DECOMPOSE"
        ? reasoningScore
        : mentionsBounds
          ? Math.max(60, reasoningScore - 5)
          : Math.max(35, reasoningScore - 15)
    ),
    dataStructure: clampInt(
      params.stage === "DATA_STRUCTURE"
        ? reasoningScore
        : getStageIndex(params.stage) > 1
          ? Math.max(65, reasoningScore - 5)
          : 30
    ),
    edgeCases: clampInt(
      params.stage === "EDGE_CASES"
        ? reasoningScore
        : getStageIndex(params.stage) > 2
          ? Math.max(65, reasoningScore - 5)
          : 25
    ),
    complexity: clampInt(
      mentionsComplexity
        ? Math.max(reasoningScore, 70)
        : Math.max(25, reasoningScore - 20)
    ),
  };

  if (confirmedInsights.length === 0) {
    confirmedInsights.push(
      `Engaged directly with ${params.problem.title} (${params.problem.category}).`
    );
  }

  const nextGap = logicGaps[0];
  let socraticPrompt: string;
  if (stagePassed) {
    if (params.stage === "DECOMPOSE") {
      socraticPrompt = `Your decomposition captures the key constraints. Moving into representation analysis, which data structure upholds ${params.problem.canonicalConcepts[0] ?? "the core invariant"} within the optimal Big-O budget, and why does a naive scan fail?`;
    } else if (params.stage === "DATA_STRUCTURE") {
      socraticPrompt = `Strong trade-off analysis. Next, trace how your chosen structure handles ${params.problem.hiddenEdgeCases[0]?.name ?? "boundary inputs"} (${params.problem.hiddenEdgeCases[0]?.input ?? "degenerate input"}) without violating the invariant.`;
    } else if (params.stage === "EDGE_CASES") {
      socraticPrompt =
        "Your boundary analysis holds up against the critical edge cases. Synthesize the initialization, step transition, and termination guarantees cleanly.";
    } else {
      socraticPrompt =
        "Your first-principles reasoning satisfies all mastery criteria. Double-check that every variable boundary and base case aligns with your stated invariant.";
    }
  } else if (nextGap) {
    socraticPrompt = `Good start, though one critical piece remains open: ${nextGap} Walk through how this affects correctness or asymptotic scaling before advancing.`;
  } else {
    socraticPrompt = `Sharpen your explanation for ${params.problem.title} by explicitly stating the invariant maintained at each step and why worst-case bounds hold.`;
  }

  const feedbackSummary = stagePassed
    ? `Offline reasoning audit passed stage ${params.stage} (${reasoningScore}/100) for ${params.problem.title}.`
    : `Offline reasoning audit scored ${reasoningScore}/100 on stage ${params.stage}; address the highlighted logic gaps before advancing.`;

  const maxTraceIdx = Math.max(0, params.problem.referenceTrace.steps.length - 1);
  const traceHighlightStep = Math.min(getStageIndex(params.stage), maxTraceIdx);

  return CoachTurnDraftSchema.parse({
    stage: params.stage,
    reasoningScore,
    stagePassed,
    socraticPrompt,
    feedbackSummary,
    confirmedInsights,
    logicGaps,
    rubricScores,
    flowchartMermaid: buildStageMermaidDiagram(params.problem, params.stage),
    traceHighlightStep,
  });
}

/**
 * Evaluates learner pseudocode and claimed invariant against hidden edge cases
 * without external API dependencies.
 */
export function buildOfflineEdgeFuzzDraft(params: {
  problem: ProblemSpec;
  pseudocode: string;
  claimedInvariant: string;
}): EdgeFuzzDraft {
  const combinedLower = `${params.pseudocode}\n${params.claimedInvariant}`.toLowerCase();

  const cases: EdgeFuzzCase[] = params.problem.hiddenEdgeCases.map((edge) => {
    const behaviorScore = countKeywordOverlap(
      combinedLower,
      edge.expectedBehavior
    );
    const nameScore = countKeywordOverlap(combinedLower, edge.name);
    const pitfallTerms = extractKeywords(edge.whyItBreaksNaive);
    const mentionsPitfallContext = pitfallTerms.some((term) =>
      combinedLower.includes(term)
    );

    const hasGuardSyntax =
      /\bif\b|\bwhile\b|\breturn\b|===|==|<=|>=|<|>|\bempty\b|\blength\b|\bvisited\b|\bmax\b|\bmin\b/.test(
        combinedLower
      );

    let predictedOutcome: "pass" | "fail" | "uncertain";
    let failureExplanation = "";

    if (
      (behaviorScore >= 0.28 || nameScore >= 0.4) &&
      hasGuardSyntax
    ) {
      predictedOutcome = "pass";
    } else if (mentionsPitfallContext && hasGuardSyntax) {
      predictedOutcome = "uncertain";
      failureExplanation = `Pseudocode touches related terms, but explicit guard guarantees for "${edge.name}" remain unconfirmed.`;
    } else {
      predictedOutcome = "fail";
      failureExplanation = edge.whyItBreaksNaive;
    }

    return {
      id: edge.id,
      name: edge.name,
      input: edge.input,
      expectedBehavior: edge.expectedBehavior,
      predictedOutcome,
      failureExplanation,
      probingQuestion: `Trace your pseudocode step-by-step on ${edge.input}: how does your invariant ensure ${edge.expectedBehavior}?`,
    };
  });

  const passCount = cases.filter((c) => c.predictedOutcome === "pass").length;
  const failCount = cases.filter((c) => c.predictedOutcome === "fail").length;
  const totalCount = cases.length;

  let overallVerdict: "robust" | "partial" | "flawed";
  if (passCount === totalCount && totalCount > 0) {
    overallVerdict = "robust";
  } else if (passCount === 0 && failCount > 0) {
    overallVerdict = "flawed";
  } else {
    overallVerdict = "partial";
  }

  return EdgeFuzzDraftSchema.parse({
    overallVerdict,
    passCount,
    totalCount,
    cases,
  });
}

function inferFamilyMetadata(promptLower: string): {
  category: string;
  optimalStructure: string;
  optimalTime: string;
  optimalSpace: string;
  optimalReason: string;
  viableStructure: string;
  viableTime: string;
  viableSpace: string;
  viableReason: string;
  bottleneckStructure: string;
  bottleneckTime: string;
  bottleneckSpace: string;
  bottleneckReason: string;
  concepts: [string, string, string];
} {
  if (/window|subarray|contiguous|sliding|deque/.test(promptLower)) {
    return {
      category: "Sliding Window & Hashing",
      optimalStructure: "Bounded Window / Prefix Index Map",
      optimalTime: "O(n)",
      optimalSpace: "O(n)",
      optimalReason:
        "Maintains active state transitions incrementally per element without rescanning subarrays.",
      viableStructure: "Sorted Index Pairs + Sweep",
      viableTime: "O(n log n)",
      viableSpace: "O(n)",
      viableReason:
        "Processes candidate positions in ordered fashion at logarithmic sorting overhead.",
      bottleneckStructure: "Nested Subarray Enumeration",
      bottleneckTime: "O(n^2)",
      bottleneckSpace: "O(1)",
      bottleneckReason:
        "Recomputes overlapping ranges quadratically and exceeds large input limits.",
      concepts: [
        "Incremental window invariant",
        "Boundary eviction discipline",
        "Linear-time state update",
      ],
    };
  }

  if (/graph|edge|node|vertex|path|tree|topological|bfs|dfs|grid/.test(promptLower)) {
    return {
      category: "Graphs & Traversal",
      optimalStructure: "Adjacency List + Queue (BFS / Topological Sweep)",
      optimalTime: "O(V + E)",
      optimalSpace: "O(V + E)",
      optimalReason:
        "Visits every vertex and edge once in linear graph size while maintaining level or prerequisite invariants.",
      viableStructure: "Priority Queue / Dijkstra Sweep",
      viableTime: "O((V + E) log V)",
      viableSpace: "O(V + E)",
      viableReason:
        "Supports weighted edges accurately while adding priority-queue logarithmic overhead.",
      bottleneckStructure: "Adjacency Matrix Exhaustive Search",
      bottleneckTime: "O(V^2)",
      bottleneckSpace: "O(V^2)",
      bottleneckReason:
        "Scans disconnected pairs and risks quadratic memory blowup on sparse graphs.",
      concepts: [
        "Graph connectivity representation",
        "Enqueue-time visited invariant",
        "Cycle and unreachable node guards",
      ],
    };
  }

  if (/binary\s*search|threshold|sorted|monotonic|minimum\s+capacity/.test(promptLower)) {
    return {
      category: "Binary Search",
      optimalStructure: "Binary Search on Monotonic Predicate",
      optimalTime: "O(n log R)",
      optimalSpace: "O(1)",
      optimalReason:
        "Halves the feasible range logarithmically using an O(n) verification pass.",
      viableStructure: "Two-Pointer Partition Scan",
      viableTime: "O(n log n)",
      viableSpace: "O(n)",
      viableReason:
        "Pre-indexing candidates enables ordered queries with extra memory overhead.",
      bottleneckStructure: "Linear Threshold Probing",
      bottleneckTime: "O(n * R)",
      bottleneckSpace: "O(1)",
      bottleneckReason:
        "Testing every candidate threshold sequentially times out over large numeric ranges.",
      concepts: [
        "Monotonic feasibility predicate",
        "Inclusive lower/upper bound invariants",
        "Convergence termination check",
      ],
    };
  }

  return {
    category: "Algorithms & Invariants",
    optimalStructure: "Hash Index / State-Tracked Linear Pass",
    optimalTime: "O(n)",
    optimalSpace: "O(n)",
    optimalReason:
      "Tracks prior valid states in constant expected lookup time to eliminate nested scans.",
    viableStructure: "Sorted Representation + Two Pointers",
    viableTime: "O(n log n)",
    viableSpace: "O(n)",
    viableReason:
      "Orders elements first to prune candidate pairs cleanly in O(n log n).",
    bottleneckStructure: "Brute-Force Pairwise Enumeration",
    bottleneckTime: "O(n^2)",
    bottleneckSpace: "O(1)",
    bottleneckReason:
      "Evaluates quadratic combinations and fails scaling bounds on large inputs.",
    concepts: [
      "Input constraint decomposition",
      "State invariant preservation",
      "Boundary condition verification",
    ],
  };
}

/**
 * Deterministically builds a normalized custom ProblemSpec from a user-submitted
 * problem statement when live AI structuring is offline or unavailable.
 */
export function buildOfflineCustomIntakeDraft(params: {
  rawPrompt: string;
  titleHint?: string;
}): ProblemSpec {
  const cleanedPrompt = params.rawPrompt.trim();
  const promptLower = cleanedPrompt.toLowerCase();
  const family = inferFamilyMetadata(promptLower);

  const rawFirstLine =
    cleanedPrompt.split(/[\r\n.!?]/).find((part) => part.trim().length > 0)?.trim() ??
    "Custom Algorithmic Challenge";
  const title =
    params.titleHint && params.titleHint.trim().length > 0
      ? params.titleHint.trim().slice(0, 120)
      : rawFirstLine.slice(0, 80);

  const extractedConstraints = cleanedPrompt
    .split(/[\r\n.;]+/)
    .map((line) => line.trim())
    .filter(
      (line) =>
        line.length >= 6 &&
        /(<=|>=|<|>|\d+\^|\bn\b|size|length|bound|constraint|limit|positive|negative|integer)/i.test(
          line
        )
    )
    .slice(0, 4);

  const constraints =
    extractedConstraints.length >= 3
      ? extractedConstraints
      : [
          ...extractedConstraints,
          "Input sizes scale sufficiently high that quadratic O(n^2) scans exceed the target budget.",
          "Boundary and degenerate inputs (empty, singleton, or duplicate values) must be handled explicitly.",
          "Deterministic worst-case space and time bounds must hold across all valid inputs.",
        ].slice(0, 4);

  const draft = {
    title,
    category: family.category,
    difficulty: "Intermediate" as const,
    estimatedMinutes: 20,
    statement: cleanedPrompt,
    inputFormat: "Structured parameters specified in the problem statement",
    outputFormat: "Exact deterministic output conforming to problem constraints",
    pedagogicalGoal: `Decompose problem bounds, justify ${family.optimalStructure}, and validate edge-case invariants before coding.`,
    constraints,
    examples: [
      {
        input: "Representative nominal case derived from prompt specification",
        output: "Expected canonical output satisfying problem invariants",
        explanation:
          "Demonstrates the primary state transition across typical valid input values.",
      },
      {
        input: "Boundary case at minimum valid input size or equal values",
        output: "Expected deterministic boundary output",
        explanation:
          "Confirms initialization and termination guards hold on minimal inputs.",
      },
    ],
    hiddenEdgeCases: [
      {
        id: "edge-1",
        name: "Minimal or singleton input",
        input: "Minimum allowed input dimension (e.g., n = 1 or empty range)",
        expectedBehavior: "Returns valid base-case answer without out-of-bounds access.",
        whyItBreaksNaive:
          "Loops assuming at least two elements index undefined positions or fail to initialize accumulators.",
      },
      {
        id: "edge-2",
        name: "Duplicate or uniform values",
        input: "All elements equal or repeated boundary keys",
        expectedBehavior: "Preserves tie-breaking and strict vs non-strict inequalities.",
        whyItBreaksNaive:
          "Using < instead of <= (or overwriting prior indices) drops valid matches or corrupts ordering.",
      },
      {
        id: "edge-3",
        name: "Worst-case scale and negative/extreme bounds",
        input: "Maximum input length with extreme allowed values",
        expectedBehavior: "Completes within target asymptotic budget without overflow.",
        whyItBreaksNaive:
          "Quadratic fallback scans time out or zero-initialized accumulators miscompute negative domains.",
      },
    ],
    dataStructureTradeoffs: [
      {
        structure: family.optimalStructure,
        timeComplexity: family.optimalTime,
        spaceComplexity: family.optimalSpace,
        verdict: "optimal" as const,
        reasoning: family.optimalReason,
      },
      {
        structure: family.viableStructure,
        timeComplexity: family.viableTime,
        spaceComplexity: family.viableSpace,
        verdict: "viable" as const,
        reasoning: family.viableReason,
      },
      {
        structure: family.bottleneckStructure,
        timeComplexity: family.bottleneckTime,
        spaceComplexity: family.bottleneckSpace,
        verdict: "bottleneck" as const,
        reasoning: family.bottleneckReason,
      },
    ],
    referenceTrace: {
      inputLabel: "Normalized problem input trace",
      steps: [
        {
          stepNumber: 1,
          title: "Validate bounds and initialize state",
          lineFocus: "state = initState(input)",
          variables: { phase: "init", status: "ready" },
          structureName: "workingState",
          structureState: ["initialized"],
          note: "Confirm input bounds and establish base invariant before scanning.",
        },
        {
          stepNumber: 2,
          title: "Process initial element",
          lineFocus: "updateState(input[0])",
          variables: { step: "1", state: "seeded" },
          structureName: "workingState",
          structureState: ["seeded entry 0"],
          note: "Apply first transition while preserving invariant.",
        },
        {
          stepNumber: 3,
          title: "Maintain invariant across interior elements",
          lineFocus: "for each remaining item: maintainInvariant()",
          variables: { step: "2", state: "active" },
          structureName: "workingState",
          structureState: ["entry 0", "entry 1"],
          note: "Query and update candidate state in target asymptotic time.",
        },
        {
          stepNumber: 4,
          title: "Verify boundary condition guard",
          lineFocus: "if (boundaryCondition) handleEdgeGuard()",
          variables: { step: "3", guard: "checked" },
          structureName: "workingState",
          structureState: ["verified boundary"],
          note: "Ensure duplicate or empty boundary states do not break output.",
        },
        {
          stepNumber: 5,
          title: "Finalize and return verified result",
          lineFocus: "return extractResult(state)",
          variables: { step: "4", status: "complete" },
          structureName: "workingState",
          structureState: ["final output ready"],
          note: "Emit result satisfying output contract.",
        },
      ],
    },
    canonicalConcepts: [...family.concepts],
    isCustom: true,
  };

  const normalized = normalizeCustomProblemDraft(draft);
  if (!normalized.ok) {
    throw new Error(
      `Offline custom intake failed normalization: ${normalized.errors.join("; ")}`
    );
  }

  return normalized.problem;
}
