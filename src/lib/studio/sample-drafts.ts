import type { CoachingStage, ProblemSpec } from "@/lib/domain/types";

export interface GuidedSampleDraft {
  label: string;
  reasoning: string;
  selectedDataStructure?: string;
  pseudocode?: string;
}

function getOptimalStructure(problem: ProblemSpec): string {
  return (
    problem.dataStructureTradeoffs.find((item) => item.verdict === "optimal")
      ?.structure ??
    problem.dataStructureTradeoffs[0]?.structure ??
    "Targeted Index Structure"
  );
}

function getBottleneckStructure(problem: ProblemSpec): string {
  return (
    problem.dataStructureTradeoffs.find((item) => item.verdict === "bottleneck")
      ?.structure ?? "exhaustive pairwise scanning"
  );
}

/**
 * Generates a realistic, first-principles sample reasoning draft scoped strictly
 * to the active coaching stage without leaking executable implementation syntax.
 */
export function getGuidedSampleDraft(
  problem: ProblemSpec,
  stage: CoachingStage
): GuidedSampleDraft {
  const primaryConstraint =
    problem.constraints[0] ?? "large input size up to standard runtime bounds";
  const secondaryConstraint =
    problem.constraints[1] ?? "strict memory and edge-case boundaries";
  const conceptsList = problem.canonicalConcepts.slice(0, 3).join(", ");
  const firstConcept =
    problem.canonicalConcepts[0] ?? "the core problem invariant";
  const optimalStructure = getOptimalStructure(problem);
  const bottleneckStructure = getBottleneckStructure(problem);

  switch (stage) {
    case "DECOMPOSE":
      return {
        label: "Sample First-Principles Decomposition",
        reasoning: [
          `For ${problem.title}, the upper scale constraint (${primaryConstraint}) with (${secondaryConstraint}) establishes our runtime upper bound: an O(n^2) quadratic scan or exhaustive search would exceed the budget on worst-case inputs.`,
          `Instead, we target near-linear or O(n log n) time complexity while transforming (${problem.inputFormat}) into (${problem.outputFormat}).`,
          `The central invariant builds directly on ${conceptsList} (${problem.pedagogicalGoal}): as elements are processed in order, we separate expired or invalidated history from live active candidates so each transition depends only on the current minimal frontier rather than rescanning all past pairs.`,
        ].join(" "),
      };

    case "DATA_STRUCTURE":
      return {
        label: "Sample Strategy & Trade-off Justification",
        selectedDataStructure: optimalStructure,
        reasoning: [
          `I select ${optimalStructure} as the primary representation for ${problem.title} because the constraints (${primaryConstraint}) demand fast incremental state updates and queries rather than re-scanning prior history.`,
          `While ${bottleneckStructure} creates an O(n^2) or excessive memory bottleneck on large scales, ${optimalStructure} keeps worst-case time complexity tight within O(n log n) or O(n) with predictable auxiliary space complexity.`,
          `On every processed element, ${optimalStructure} preserves ${firstConcept.toLowerCase()} so stale candidates can be discarded or queried without scanning the full dataset.`,
        ].join(" "),
      };

    case "EDGE_CASES": {
      const pseudocode = [
        `Validate Bounds: check minimal sizes for ${problem.title} and handle empty or single-item inputs explicitly.`,
        `Initialize State: prepare working structures tracking ${firstConcept.toLowerCase()} with neutral baseline values.`,
        `Process Stream: inspect elements in sequence while enforcing inclusive (<=) versus strict (<) boundary comparisons.`,
        `Expire Stale Entries: prune invalidated or closed candidates before updating accumulators so duplicates never double-count.`,
        `Finalize Output: aggregate remaining active state after termination and confirm output limits hold.`,
      ].join("\n");

      return {
        label: "Sample Edge-Case & Invariant Defense",
        pseudocode,
        reasoning: [
          `Boundary verification for ${problem.title} must guard against minimal inputs (empty or length one), exact tie-breaks on equal values (using inclusive <= comparisons rather than strict < when releasing or grouping), duplicate entries, and extreme numeric ranges described in (${primaryConstraint}).`,
          `Before each transition in the draft steps, our loop invariant ensures ${firstConcept.toLowerCase()} stays consistent and monotone where required, preventing off-by-one drift or stale state at termination.`,
          `Walking through both minimal degenerate cases and saturated boundary cases confirms termination in finite steps with exact output parity.`,
        ].join(" "),
      };
    }

    case "SYNTHESIS":
      return {
        label: "Sample End-to-End Synthesis Summary",
        reasoning: [
          `Putting every verified piece together for ${problem.title}: begin by parsing (${problem.inputFormat}) and short-circuiting trivial minimal inputs safely.`,
          `Initialize ${optimalStructure} to uphold ${conceptsList} across the full traversal, enforcing every boundary check and tie-break validated during edge-case verification.`,
          `Each input item enters and exits the primary structure at most once or triggers a single logarithmic adjustment, proving optimal worst-case time complexity and controlled auxiliary space complexity under (${primaryConstraint}).`,
        ].join(" "),
      };
  }
}
