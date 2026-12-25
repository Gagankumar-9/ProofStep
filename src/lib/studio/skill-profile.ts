import { computeMasteryRubric } from "@/lib/domain/state-machine";
import type { ProblemSpec } from "@/lib/domain/types";
import type { StoredStudioSession } from "@/lib/storage/studio-sessions";

export type SkillAxisKey =
  | "decomposition"
  | "dataStructure"
  | "edgeCases"
  | "complexity";

export interface SkillAxisSummary {
  key: SkillAxisKey;
  label: string;
  weightPercent: number;
  averageScore: number;
}

export interface AdaptiveRecommendation {
  problem: ProblemSpec;
  reason: string;
  targetAxis: SkillAxisKey;
}

export interface CrossProblemSkillProfile {
  attemptedCount: number;
  masteredCount: number;
  totalCuratedCount: number;
  overallAverageMastery: number;
  totalGuardrailInterventions: number;
  axes: SkillAxisSummary[];
  strongestAxis: SkillAxisSummary | null;
  focusAxis: SkillAxisSummary | null;
  recommendation: AdaptiveRecommendation | null;
}

interface AxisDefinition {
  key: SkillAxisKey;
  label: string;
  weightPercent: number;
}

const AXIS_DEFINITIONS: readonly AxisDefinition[] = [
  { key: "decomposition", label: "Constraint Decomposition", weightPercent: 25 },
  { key: "dataStructure", label: "Data Structure Strategy", weightPercent: 30 },
  { key: "edgeCases", label: "Edge-Case Rigor", weightPercent: 25 },
  { key: "complexity", label: "Complexity Clarity", weightPercent: 20 },
];

function scoreAxisFit(problem: ProblemSpec, targetAxis: SkillAxisKey): number {
  const categoryLower = problem.category.toLowerCase();

  switch (targetAxis) {
    case "decomposition":
      if (
        categoryLower.includes("binary search") ||
        categoryLower.includes("sliding window") ||
        categoryLower.includes("prefix")
      ) {
        return 25;
      }
      return problem.difficulty === "Foundational" ? 20 : 10;

    case "dataStructure":
      if (
        categoryLower.includes("heap") ||
        categoryLower.includes("hash") ||
        categoryLower.includes("stack") ||
        categoryLower.includes("graph")
      ) {
        return 25;
      }
      return problem.difficulty === "Intermediate" ? 18 : 10;

    case "edgeCases":
      if (
        categoryLower.includes("stack") ||
        categoryLower.includes("sliding window") ||
        categoryLower.includes("graph") ||
        problem.hiddenEdgeCases.length >= 4
      ) {
        return 25;
      }
      return 12;

    case "complexity":
      if (
        problem.difficulty === "Challenging" ||
        categoryLower.includes("dynamic programming") ||
        categoryLower.includes("heap")
      ) {
        return 25;
      }
      return problem.difficulty === "Intermediate" ? 18 : 10;
  }
}

function selectRecommendation(
  sessions: readonly StoredStudioSession[],
  curatedProblems: readonly ProblemSpec[],
  focusAxis: SkillAxisSummary
): AdaptiveRecommendation | null {
  const sessionByProblemId = new Map<string, StoredStudioSession>();
  const masteredIds = new Set<string>();

  for (const session of sessions) {
    sessionByProblemId.set(session.problemId, session);
    if (session.progress.completedStages.includes("SYNTHESIS")) {
      masteredIds.add(session.problemId);
    }
  }

  const unmasteredCurated = curatedProblems.filter(
    (problem) => !masteredIds.has(problem.id)
  );
  if (unmasteredCurated.length === 0) {
    return null;
  }

  let bestProblem = unmasteredCurated[0]!;
  let bestScore = -1;

  for (const problem of unmasteredCurated) {
    const inProgress = sessionByProblemId.has(problem.id);
    const axisFit = scoreAxisFit(problem, focusAxis.key);
    const candidateScore = (inProgress ? 40 : 0) + axisFit;

    if (candidateScore > bestScore) {
      bestScore = candidateScore;
      bestProblem = problem;
    }
  }

  const existing = sessionByProblemId.get(bestProblem.id);
  const reason = existing
    ? `Resume your in-progress reasoning (${existing.progress.completedStages.length}/4 stages verified) to raise ${focusAxis.label} (${focusAxis.averageScore}% avg).`
    : `Targets your current focus axis (${focusAxis.label}, ${focusAxis.averageScore}% avg) across ${bestProblem.category} (${bestProblem.difficulty}).`;

  return {
    problem: bestProblem,
    reason,
    targetAxis: focusAxis.key,
  };
}

/**
 * Computes an honest cross-problem reasoning profile solely from saved sessions.
 * Never fabricates scores when zero sessions exist.
 */
export function computeSkillProfile(
  sessions: readonly StoredStudioSession[],
  curatedProblems: readonly ProblemSpec[]
): CrossProblemSkillProfile {
  const totalCuratedCount = curatedProblems.length;

  if (sessions.length === 0) {
    const baselineProblem =
      curatedProblems.find((problem) => problem.difficulty === "Foundational") ??
      curatedProblems[0] ??
      null;

    return {
      attemptedCount: 0,
      masteredCount: 0,
      totalCuratedCount,
      overallAverageMastery: 0,
      totalGuardrailInterventions: 0,
      axes: AXIS_DEFINITIONS.map((def) => ({
        ...def,
        averageScore: 0,
      })),
      strongestAxis: null,
      focusAxis: null,
      recommendation: baselineProblem
        ? {
            problem: baselineProblem,
            reason:
              "Recommended starting problem to calibrate your 4-axis reasoning baseline.",
            targetAxis: "decomposition",
          }
        : null,
    };
  }

  let decompositionSum = 0;
  let dataStructureSum = 0;
  let edgeCasesSum = 0;
  let complexitySum = 0;
  let weightedMasterySum = 0;
  let masteredCount = 0;
  let totalGuardrailInterventions = 0;

  for (const session of sessions) {
    const scores = session.progress.rubricScores;
    decompositionSum += scores.decomposition;
    dataStructureSum += scores.dataStructure;
    edgeCasesSum += scores.edgeCases;
    complexitySum += scores.complexity;

    weightedMasterySum += computeMasteryRubric(scores).weightedTotal;
    if (session.progress.completedStages.includes("SYNTHESIS")) {
      masteredCount += 1;
    }
    totalGuardrailInterventions += session.progress.guardrailEventsCount;
  }

  const count = sessions.length;
  const averages: Record<SkillAxisKey, number> = {
    decomposition: Math.round(decompositionSum / count),
    dataStructure: Math.round(dataStructureSum / count),
    edgeCases: Math.round(edgeCasesSum / count),
    complexity: Math.round(complexitySum / count),
  };

  const axes: SkillAxisSummary[] = AXIS_DEFINITIONS.map((def) => ({
    ...def,
    averageScore: averages[def.key],
  }));

  let strongestAxis = axes[0] ?? null;
  let focusAxis = axes[0] ?? null;

  for (const axis of axes) {
    if (strongestAxis && axis.averageScore > strongestAxis.averageScore) {
      strongestAxis = axis;
    }
    if (focusAxis && axis.averageScore < focusAxis.averageScore) {
      focusAxis = axis;
    }
  }

  const recommendation = focusAxis
    ? selectRecommendation(sessions, curatedProblems, focusAxis)
    : null;

  return {
    attemptedCount: count,
    masteredCount,
    totalCuratedCount,
    overallAverageMastery: Math.round(weightedMasterySum / count),
    totalGuardrailInterventions,
    axes,
    strongestAxis,
    focusAxis,
    recommendation,
  };
}
