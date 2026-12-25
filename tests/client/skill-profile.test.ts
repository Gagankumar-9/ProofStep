import { describe, expect, it } from "vitest";
import { CURATED_PROBLEMS } from "@/lib/data/problems";
import { createInitialProgress } from "@/lib/domain/state-machine";
import { COACHING_STAGES, type RubricScores } from "@/lib/domain/types";
import type { StoredStudioSession } from "@/lib/storage/studio-sessions";
import { computeSkillProfile } from "@/lib/studio/skill-profile";

function makeStoredSession(
  problemId: string,
  scores: RubricScores,
  options?: {
    mastered?: boolean;
    guardrailEventsCount?: number;
  }
): StoredStudioSession {
  const unlockedStages = options?.mastered
    ? [...COACHING_STAGES]
    : ["DECOMPOSE", "DATA_STRUCTURE"];
  const completedStages = options?.mastered
    ? [...COACHING_STAGES]
    : ["DECOMPOSE"];

  return {
    schemaVersion: 1,
    problemId,
    progress: {
      ...createInitialProgress(problemId, "2026-12-24T10:00:00.000Z"),
      currentStage: options?.mastered ? "SYNTHESIS" : "DATA_STRUCTURE",
      unlockedStages: unlockedStages as StoredStudioSession["progress"]["unlockedStages"],
      completedStages: completedStages as StoredStudioSession["progress"]["completedStages"],
      stageBestScores: { DECOMPOSE: scores.decomposition },
      rubricScores: scores,
      stageToken: "signed.token",
      guardrailEventsCount: options?.guardrailEventsCount ?? 0,
      updatedAt: "2026-12-24T10:05:00.000Z",
    },
    turns: [],
    selectedDataStructure: "",
    pseudocodeDraft: "",
    claimedInvariant: "",
    edgeFuzzResult: null,
    latestFlowchartMermaid: null,
    latestTraceHighlightStep: null,
    latestProviderMeta: null,
    latestGuardrail: null,
    savedAt: "2026-12-24T10:05:00.000Z",
  };
}

describe("computeSkillProfile", () => {
  it("returns zero fabricated scores on empty sessions and recommends a Foundational problem", () => {
    const profile = computeSkillProfile([], CURATED_PROBLEMS);

    expect(profile.attemptedCount).toBe(0);
    expect(profile.masteredCount).toBe(0);
    expect(profile.totalCuratedCount).toBe(8);
    expect(profile.overallAverageMastery).toBe(0);
    expect(profile.totalGuardrailInterventions).toBe(0);
    expect(profile.strongestAxis).toBeNull();
    expect(profile.focusAxis).toBeNull();
    for (const axis of profile.axes) {
      expect(axis.averageScore).toBe(0);
    }

    expect(profile.recommendation).not.toBeNull();
    expect(profile.recommendation?.problem.difficulty).toBe("Foundational");
  });

  it("aggregates multi-session rubric averages, identifies strongest/focus axes, and recommends unmastered targets", () => {
    const firstProblem = CURATED_PROBLEMS[0]!;
    const secondProblem = CURATED_PROBLEMS[1]!;

    const sessions: StoredStudioSession[] = [
      makeStoredSession(
        firstProblem.id,
        {
          decomposition: 90,
          dataStructure: 80,
          edgeCases: 50,
          complexity: 70,
        },
        { mastered: true, guardrailEventsCount: 1 }
      ),
      makeStoredSession(
        secondProblem.id,
        {
          decomposition: 86,
          dataStructure: 76,
          edgeCases: 46,
          complexity: 66,
        },
        { mastered: false, guardrailEventsCount: 2 }
      ),
    ];

    const profile = computeSkillProfile(sessions, CURATED_PROBLEMS);

    expect(profile.attemptedCount).toBe(2);
    expect(profile.masteredCount).toBe(1);
    expect(profile.totalGuardrailInterventions).toBe(3);

    expect(profile.axes.find((a) => a.key === "decomposition")?.averageScore).toBe(
      88
    );
    expect(profile.axes.find((a) => a.key === "dataStructure")?.averageScore).toBe(
      78
    );
    expect(profile.axes.find((a) => a.key === "edgeCases")?.averageScore).toBe(48);
    expect(profile.axes.find((a) => a.key === "complexity")?.averageScore).toBe(
      68
    );

    expect(profile.strongestAxis?.key).toBe("decomposition");
    expect(profile.focusAxis?.key).toBe("edgeCases");

    expect(profile.recommendation).not.toBeNull();
    expect(profile.recommendation?.problem.id).toBe(secondProblem.id);
    expect(profile.recommendation?.targetAxis).toBe("edgeCases");
  });

  it("returns null recommendation when all 8 curated problems are mastered", () => {
    const sessions = CURATED_PROBLEMS.map((problem) =>
      makeStoredSession(
        problem.id,
        {
          decomposition: 92,
          dataStructure: 90,
          edgeCases: 88,
          complexity: 94,
        },
        { mastered: true }
      )
    );

    const profile = computeSkillProfile(sessions, CURATED_PROBLEMS);

    expect(profile.attemptedCount).toBe(8);
    expect(profile.masteredCount).toBe(8);
    expect(profile.totalCuratedCount).toBe(8);
    expect(profile.recommendation).toBeNull();
  });
});
