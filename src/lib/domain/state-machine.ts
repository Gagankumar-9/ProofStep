import {
  COACHING_STAGES,
  type CoachingStage,
  type RubricScores,
  type SessionProgress,
} from "./types";

export const STAGE_PASS_THRESHOLD = 70;

export type MasteryTier =
  | "First-Principles Mastery"
  | "Proficient"
  | "Developing"
  | "Needs Work";

export interface RubricBreakdownItem {
  key: keyof RubricScores;
  label: string;
  score: number;
  weight: number;
  weightedContribution: number;
}

export interface MasteryRubricResult {
  weightedTotal: number;
  tier: MasteryTier;
  breakdown: RubricBreakdownItem[];
}

export interface StageOutcome {
  stage: CoachingStage;
  reasoningScore: number;
  stagePassed: boolean;
  rubricScores: RubricScores;
  nextStageToken: string;
  guardrailTriggered: boolean;
  nowIso?: string;
}

export interface SanitizedInputResult {
  cleaned: string;
  truncated: boolean;
  strippedControlChars: boolean;
}

export function getStageIndex(stage: CoachingStage): number {
  return COACHING_STAGES.indexOf(stage);
}

export function getNextStage(stage: CoachingStage): CoachingStage | null {
  const index = getStageIndex(stage);
  const next = COACHING_STAGES[index + 1];
  return next ?? null;
}

/**
 * Returns true only when `stages` is a non-empty contiguous prefix of COACHING_STAGES
 * beginning at "DECOMPOSE", with zero duplicates and zero skipped stages.
 */
export function isValidUnlockedPrefix(
  stages: readonly CoachingStage[]
): boolean {
  if (stages.length === 0 || stages.length > COACHING_STAGES.length) {
    return false;
  }

  for (let i = 0; i < stages.length; i += 1) {
    if (stages[i] !== COACHING_STAGES[i]) {
      return false;
    }
  }

  return true;
}

/**
 * Verifies both prefix integrity and inclusion of the target stage.
 */
export function canAccessStage(
  unlockedStages: readonly CoachingStage[],
  targetStage: CoachingStage
): boolean {
  return (
    isValidUnlockedPrefix(unlockedStages) &&
    unlockedStages.includes(targetStage)
  );
}

export function createInitialProgress(
  problemId: string,
  nowIso: string = new Date().toISOString()
): SessionProgress {
  return {
    schemaVersion: 1,
    problemId,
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
    updatedAt: nowIso,
  };
}

function clampScore(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.max(0, Math.min(100, Math.round(value)));
}

function sortStagesCanonical(stages: Iterable<CoachingStage>): CoachingStage[] {
  const present = new Set(stages);
  return COACHING_STAGES.filter((stage) => present.has(stage));
}

/**
 * Pure, immutable state transition for learner mastery progression.
 * Blocks stage completion and unlocking whenever a guardrail triggers,
 * the stage is not yet unlocked, or the reasoning score falls below STAGE_PASS_THRESHOLD.
 */
export function advanceProgress(
  current: SessionProgress,
  outcome: StageOutcome
): SessionProgress {
  const nowIso = outcome.nowIso ?? new Date().toISOString();
  const stageAuthorized = canAccessStage(current.unlockedStages, outcome.stage);
  const normalizedScore = clampScore(outcome.reasoningScore);
  const guardrailEventsCount =
    current.guardrailEventsCount + (outcome.guardrailTriggered ? 1 : 0);

  if (!stageAuthorized || outcome.guardrailTriggered) {
    return {
      ...current,
      unlockedStages: [...current.unlockedStages],
      completedStages: [...current.completedStages],
      stageBestScores: { ...current.stageBestScores },
      rubricScores: { ...current.rubricScores },
      stageToken: outcome.nextStageToken || current.stageToken,
      guardrailEventsCount,
      updatedAt: nowIso,
    };
  }

  const nextRubricScores: RubricScores = {
    decomposition: Math.max(
      current.rubricScores.decomposition,
      clampScore(outcome.rubricScores.decomposition)
    ),
    dataStructure: Math.max(
      current.rubricScores.dataStructure,
      clampScore(outcome.rubricScores.dataStructure)
    ),
    edgeCases: Math.max(
      current.rubricScores.edgeCases,
      clampScore(outcome.rubricScores.edgeCases)
    ),
    complexity: Math.max(
      current.rubricScores.complexity,
      clampScore(outcome.rubricScores.complexity)
    ),
  };

  const previousStageBest = current.stageBestScores[outcome.stage] ?? 0;
  const nextStageBestScores: Partial<Record<CoachingStage, number>> = {
    ...current.stageBestScores,
    [outcome.stage]: Math.max(previousStageBest, normalizedScore),
  };

  const didPass =
    outcome.stagePassed === true && normalizedScore >= STAGE_PASS_THRESHOLD;

  const nextCompletedStages = didPass
    ? sortStagesCanonical([...current.completedStages, outcome.stage])
    : [...current.completedStages];

  const candidateNextStage = didPass ? getNextStage(outcome.stage) : null;
  const nextUnlockedStages =
    candidateNextStage !== null
      ? sortStagesCanonical([...current.unlockedStages, candidateNextStage])
      : [...current.unlockedStages];

  let nextCurrentStage = current.currentStage;
  if (didPass && candidateNextStage !== null) {
    if (getStageIndex(candidateNextStage) > getStageIndex(current.currentStage)) {
      nextCurrentStage = candidateNextStage;
    }
  }

  return {
    ...current,
    currentStage: nextCurrentStage,
    unlockedStages: nextUnlockedStages,
    completedStages: nextCompletedStages,
    stageBestScores: nextStageBestScores,
    rubricScores: nextRubricScores,
    stageToken: outcome.nextStageToken || current.stageToken,
    guardrailEventsCount,
    updatedAt: nowIso,
  };
}

/**
 * Computes weighted mastery score:
 * Decomposition 25% + Data Structure 30% + Edge-Case Rigor 25% + Complexity Clarity 20%.
 */
export function computeMasteryRubric(
  scores: RubricScores
): MasteryRubricResult {
  const decomposition = clampScore(scores.decomposition);
  const dataStructure = clampScore(scores.dataStructure);
  const edgeCases = clampScore(scores.edgeCases);
  const complexity = clampScore(scores.complexity);

  const weightedTotal = clampScore(
    (decomposition * 25 +
      dataStructure * 30 +
      edgeCases * 25 +
      complexity * 20) /
      100
  );

  let tier: MasteryTier;
  if (weightedTotal >= 85) {
    tier = "First-Principles Mastery";
  } else if (weightedTotal >= 70) {
    tier = "Proficient";
  } else if (weightedTotal >= 45) {
    tier = "Developing";
  } else {
    tier = "Needs Work";
  }

  const breakdown: RubricBreakdownItem[] = [
    {
      key: "decomposition",
      label: "Constraint Decomposition",
      score: decomposition,
      weight: 0.25,
      weightedContribution: (decomposition * 25) / 100,
    },
    {
      key: "dataStructure",
      label: "Data Structure Strategy",
      score: dataStructure,
      weight: 0.3,
      weightedContribution: (dataStructure * 30) / 100,
    },
    {
      key: "edgeCases",
      label: "Edge-Case Rigor",
      score: edgeCases,
      weight: 0.25,
      weightedContribution: (edgeCases * 25) / 100,
    },
    {
      key: "complexity",
      label: "Complexity Clarity",
      score: complexity,
      weight: 0.2,
      weightedContribution: (complexity * 20) / 100,
    },
  ];

  return {
    weightedTotal,
    tier,
    breakdown,
  };
}

// Disallow all Unicode/ASCII Cc control chars except \n (\u000A) and \t (\u0009),
// plus invisible bidi/zero-width formatting characters used in Trojan Source / smuggling.
const DISALLOWED_CONTROL_CHARS_REGEX =
  /[\u0000-\u0008\u000B-\u001F\u007F-\u009F\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g;

/**
 * Strips disallowed ASCII/Unicode control characters while preserving `\n`, `\t`,
 * and legitimate code/math notation (`<`, `>`, `<=`, `[]`, `{}`, backticks).
 */
export function sanitizeUserInput(
  raw: string,
  maxLength = 4000
): SanitizedInputResult {
  const effectiveMax = Math.max(0, Math.floor(maxLength));
  const normalizedNewlines = raw.replace(/\r\n/g, "\n");
  const withoutControls = normalizedNewlines.replace(
    DISALLOWED_CONTROL_CHARS_REGEX,
    ""
  );
  const strippedControlChars = withoutControls !== normalizedNewlines;

  const trimmed = withoutControls.trim();
  const truncated = trimmed.length > effectiveMax;

  let cleaned = truncated ? trimmed.slice(0, effectiveMax) : trimmed;
  if (truncated && cleaned.length > 0) {
    const lastCode = cleaned.charCodeAt(cleaned.length - 1);
    if (lastCode >= 0xd800 && lastCode <= 0xdbff) {
      cleaned = cleaned.slice(0, -1);
    }
    cleaned = cleaned.trim();
  }

  return {
    cleaned,
    truncated,
    strippedControlChars,
  };
}
