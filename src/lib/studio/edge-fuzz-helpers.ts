import type { EdgeFuzzResponse, ProblemSpec } from "@/lib/domain/types";

export const EDGE_FUZZ_LIMITS = {
  minPseudocode: 10,
  maxPseudocode: 4000,
  minInvariant: 5,
  maxInvariant: 1000,
} as const;

export interface EdgeFuzzInputValidation {
  valid: boolean;
  pseudocodeError: string | null;
  invariantError: string | null;
}

export interface FuzzSummaryMetrics {
  passCount: number;
  failCount: number;
  uncertainCount: number;
  totalCount: number;
  passRatePercent: number;
  verdictLabel: "Robust" | "Partial Coverage" | "Flawed";
}

/**
 * Validates Stage 03 pseudocode and claimed invariant lengths against
 * the server EdgeFuzzRequestSchema limits.
 */
export function validateEdgeFuzzInputs(
  pseudocode: string,
  claimedInvariant: string
): EdgeFuzzInputValidation {
  const trimmedPseudo = pseudocode.trim();
  const trimmedInvariant = claimedInvariant.trim();

  let pseudocodeError: string | null = null;
  if (trimmedPseudo.length < EDGE_FUZZ_LIMITS.minPseudocode) {
    pseudocodeError = `Pseudocode must be at least ${EDGE_FUZZ_LIMITS.minPseudocode} characters.`;
  } else if (trimmedPseudo.length > EDGE_FUZZ_LIMITS.maxPseudocode) {
    pseudocodeError = `Pseudocode cannot exceed ${EDGE_FUZZ_LIMITS.maxPseudocode} characters.`;
  }

  let invariantError: string | null = null;
  if (trimmedInvariant.length < EDGE_FUZZ_LIMITS.minInvariant) {
    invariantError = `Claimed invariant must be at least ${EDGE_FUZZ_LIMITS.minInvariant} characters.`;
  } else if (trimmedInvariant.length > EDGE_FUZZ_LIMITS.maxInvariant) {
    invariantError = `Claimed invariant cannot exceed ${EDGE_FUZZ_LIMITS.maxInvariant} characters.`;
  }

  return {
    valid: pseudocodeError === null && invariantError === null,
    pseudocodeError,
    invariantError,
  };
}

/**
 * Computes deterministic scorecard metrics from EdgeFuzzResponse cases.
 */
export function computeFuzzSummaryMetrics(
  result: EdgeFuzzResponse
): FuzzSummaryMetrics {
  let passCount = 0;
  let failCount = 0;
  let uncertainCount = 0;

  for (const item of result.cases) {
    if (item.predictedOutcome === "pass") {
      passCount += 1;
    } else if (item.predictedOutcome === "fail") {
      failCount += 1;
    } else {
      uncertainCount += 1;
    }
  }

  const totalCount = result.cases.length;
  const passRatePercent =
    totalCount === 0 ? 0 : Math.round((passCount / totalCount) * 100);

  let verdictLabel: FuzzSummaryMetrics["verdictLabel"];
  if (result.overallVerdict === "robust") {
    verdictLabel = "Robust";
  } else if (result.overallVerdict === "partial") {
    verdictLabel = "Partial Coverage";
  } else {
    verdictLabel = "Flawed";
  }

  return {
    passCount,
    failCount,
    uncertainCount,
    totalCount,
    passRatePercent,
    verdictLabel,
  };
}

/**
 * Generates an intentionally naive, non-spoiler baseline draft scoped solely
 * to problem.title so learners can observe how the fuzzer detects boundary flaws.
 */
export function buildNaiveBaselineDraft(problem: ProblemSpec): {
  pseudocode: string;
  claimedInvariant: string;
} {
  const pseudocode = [
    `// Naive baseline outline for ${problem.title}`,
    "result = 0",
    "for i from 0 to n - 1:",
    "  for j from i + 1 to n - 1:",
    "    combine(result, input[i], input[j])",
    "return result",
  ].join("\n");

  const claimedInvariant = `Scanning candidate elements linearly or pairwise for ${problem.title} updates result without special-case guards.`;

  return {
    pseudocode,
    claimedInvariant,
  };
}

/**
 * Formats live Edge-Case Fuzzer findings into a concise Stage 03 coaching note
 * ready to load into the Socratic Coach composer.
 */
export function buildCoachFollowupFromFuzzResult(
  result: EdgeFuzzResponse
): string {
  const metrics = computeFuzzSummaryMetrics(result);
  const unresolved = result.cases.filter(
    (item) => item.predictedOutcome !== "pass"
  );

  if (unresolved.length === 0) {
    const verifiedNames = result.cases.map((item) => item.name).join("; ");
    const baseText = `My edge-case stress test passed ${metrics.passCount}/${metrics.totalCount} adversarial cases (${metrics.passRatePercent}%). Verified invariants cover: ${verifiedNames || "all armed boundary conditions"}. Please review my edge-case guards for Stage 03 mastery.`;
    return baseText.slice(0, 3900);
  }

  const lines = [
    `Edge-Case Fuzzer audit (${metrics.passCount}/${metrics.totalCount} passed, verdict: ${metrics.verdictLabel}) surfaced unresolved boundary cases:`,
    ...unresolved.map((item) => {
      const tag = item.predictedOutcome === "fail" ? "FAIL" : "UNCERTAIN";
      return `- [${tag}] ${item.name} (${item.input})`;
    }),
    "Here is how I will adjust my invariant and pseudocode guards to handle these cases cleanly:",
  ];

  return lines.join("\n").slice(0, 3900);
}
