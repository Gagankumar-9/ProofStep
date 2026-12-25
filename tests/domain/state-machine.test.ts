import { describe, expect, it } from "vitest";
import {
  STAGE_PASS_THRESHOLD,
  advanceProgress,
  canAccessStage,
  computeMasteryRubric,
  createInitialProgress,
  getNextStage,
  getStageIndex,
  isValidUnlockedPrefix,
  sanitizeUserInput,
} from "@/lib/domain/state-machine";
import { COACHING_STAGES, type RubricScores } from "@/lib/domain/types";

describe("stage helpers and prefix integrity", () => {
  it("computes stage indices and sequential next stages", () => {
    expect(STAGE_PASS_THRESHOLD).toBe(70);
    expect(COACHING_STAGES.map(getStageIndex)).toEqual([0, 1, 2, 3]);
    expect(getNextStage("DECOMPOSE")).toBe("DATA_STRUCTURE");
    expect(getNextStage("DATA_STRUCTURE")).toBe("EDGE_CASES");
    expect(getNextStage("EDGE_CASES")).toBe("SYNTHESIS");
    expect(getNextStage("SYNTHESIS")).toBeNull();
  });

  it("validates contiguous prefixes starting at DECOMPOSE", () => {
    expect(isValidUnlockedPrefix(["DECOMPOSE"])).toBe(true);
    expect(isValidUnlockedPrefix(["DECOMPOSE", "DATA_STRUCTURE"])).toBe(true);
    expect(
      isValidUnlockedPrefix(["DECOMPOSE", "DATA_STRUCTURE", "EDGE_CASES"])
    ).toBe(true);
    expect(
      isValidUnlockedPrefix([
        "DECOMPOSE",
        "DATA_STRUCTURE",
        "EDGE_CASES",
        "SYNTHESIS",
      ])
    ).toBe(true);

    expect(isValidUnlockedPrefix([])).toBe(false);
    expect(isValidUnlockedPrefix(["DATA_STRUCTURE"])).toBe(false);
    expect(isValidUnlockedPrefix(["DECOMPOSE", "EDGE_CASES"])).toBe(false);
    expect(isValidUnlockedPrefix(["DECOMPOSE", "SYNTHESIS"])).toBe(false);
    expect(isValidUnlockedPrefix(["DECOMPOSE", "DECOMPOSE"])).toBe(false);
    expect(
      isValidUnlockedPrefix(["DATA_STRUCTURE", "DECOMPOSE"])
    ).toBe(false);
  });

  it("blocks stage skipping via canAccessStage", () => {
    expect(canAccessStage(["DECOMPOSE"], "DECOMPOSE")).toBe(true);
    expect(canAccessStage(["DECOMPOSE"], "DATA_STRUCTURE")).toBe(false);
    expect(canAccessStage(["DECOMPOSE"], "EDGE_CASES")).toBe(false);
    expect(canAccessStage(["DECOMPOSE"], "SYNTHESIS")).toBe(false);

    // Corrupted non-contiguous stage arrays must also be rejected
    expect(canAccessStage(["DECOMPOSE", "SYNTHESIS"], "SYNTHESIS")).toBe(false);
    expect(canAccessStage(["EDGE_CASES"], "EDGE_CASES")).toBe(false);
  });
});

describe("createInitialProgress and advanceProgress", () => {
  it("initializes progress strictly at DECOMPOSE with zeroed scores", () => {
    const progress = createInitialProgress("prob-1", "2026-12-23T00:00:00Z");

    expect(progress).toEqual({
      schemaVersion: 1,
      problemId: "prob-1",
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
      updatedAt: "2026-12-23T00:00:00Z",
    });
  });

  it("advances sequentially, preserves immutability, and retains best scores", () => {
    const initial = createInitialProgress("prob-1", "2026-12-23T00:00:00Z");
    const snapshot = structuredClone(initial);

    // Attempt with score below threshold (69) does not unlock stage 2
    const belowPass = advanceProgress(initial, {
      stage: "DECOMPOSE",
      reasoningScore: 69,
      stagePassed: true,
      rubricScores: {
        decomposition: 69,
        dataStructure: 10,
        edgeCases: 0,
        complexity: 50,
      },
      nextStageToken: "tok-1",
      guardrailTriggered: false,
      nowIso: "2026-12-23T00:01:00Z",
    });

    expect(initial).toEqual(snapshot);
    expect(belowPass.unlockedStages).toEqual(["DECOMPOSE"]);
    expect(belowPass.completedStages).toEqual([]);
    expect(belowPass.currentStage).toBe("DECOMPOSE");
    expect(belowPass.stageBestScores.DECOMPOSE).toBe(69);

    // Passing DECOMPOSE with score >= 70 unlocks DATA_STRUCTURE
    const afterStage1 = advanceProgress(belowPass, {
      stage: "DECOMPOSE",
      reasoningScore: 84,
      stagePassed: true,
      rubricScores: {
        decomposition: 84,
        dataStructure: 25,
        edgeCases: 15,
        complexity: 65,
      },
      nextStageToken: "tok-2",
      guardrailTriggered: false,
      nowIso: "2026-12-23T00:02:00Z",
    });

    expect(afterStage1.unlockedStages).toEqual([
      "DECOMPOSE",
      "DATA_STRUCTURE",
    ]);
    expect(afterStage1.completedStages).toEqual(["DECOMPOSE"]);
    expect(afterStage1.currentStage).toBe("DATA_STRUCTURE");
    expect(afterStage1.stageBestScores.DECOMPOSE).toBe(84);

    // Follow-up lower score on DECOMPOSE must never overwrite earned mastery
    const followUp = advanceProgress(afterStage1, {
      stage: "DECOMPOSE",
      reasoningScore: 55,
      stagePassed: false,
      rubricScores: {
        decomposition: 50,
        dataStructure: 10,
        edgeCases: 10,
        complexity: 40,
      },
      nextStageToken: "tok-2",
      guardrailTriggered: false,
      nowIso: "2026-12-23T00:03:00Z",
    });

    expect(followUp.stageBestScores.DECOMPOSE).toBe(84);
    expect(followUp.rubricScores).toEqual({
      decomposition: 84,
      dataStructure: 25,
      edgeCases: 15,
      complexity: 65,
    });
  });

  it("blocks advancement when guardrailTriggered is true or stage is locked", () => {
    const initial = createInitialProgress("prob-1", "2026-12-23T00:00:00Z");

    const blockedByGuardrail = advanceProgress(initial, {
      stage: "DECOMPOSE",
      reasoningScore: 95,
      stagePassed: true,
      rubricScores: {
        decomposition: 95,
        dataStructure: 95,
        edgeCases: 95,
        complexity: 95,
      },
      nextStageToken: "tok-guard",
      guardrailTriggered: true,
      nowIso: "2026-12-23T00:01:00Z",
    });

    expect(blockedByGuardrail.unlockedStages).toEqual(["DECOMPOSE"]);
    expect(blockedByGuardrail.completedStages).toEqual([]);
    expect(blockedByGuardrail.stageBestScores).toEqual({});
    expect(blockedByGuardrail.guardrailEventsCount).toBe(1);

    const blockedSkip = advanceProgress(initial, {
      stage: "SYNTHESIS",
      reasoningScore: 100,
      stagePassed: true,
      rubricScores: {
        decomposition: 100,
        dataStructure: 100,
        edgeCases: 100,
        complexity: 100,
      },
      nextStageToken: "tok-skip",
      guardrailTriggered: false,
      nowIso: "2026-12-23T00:02:00Z",
    });

    expect(blockedSkip.unlockedStages).toEqual(["DECOMPOSE"]);
    expect(blockedSkip.completedStages).toEqual([]);
    expect(blockedSkip.currentStage).toBe("DECOMPOSE");
  });
});

describe("computeMasteryRubric", () => {
  it("applies 25/30/25/20 weights accurately and handles tier boundaries", () => {
    const uniform = (score: number): RubricScores => ({
      decomposition: score,
      dataStructure: score,
      edgeCases: score,
      complexity: score,
    });

    expect(computeMasteryRubric(uniform(0))).toMatchObject({
      weightedTotal: 0,
      tier: "Needs Work",
    });
    expect(computeMasteryRubric(uniform(44))).toMatchObject({
      weightedTotal: 44,
      tier: "Needs Work",
    });
    expect(computeMasteryRubric(uniform(45))).toMatchObject({
      weightedTotal: 45,
      tier: "Developing",
    });
    expect(computeMasteryRubric(uniform(69))).toMatchObject({
      weightedTotal: 69,
      tier: "Developing",
    });
    expect(computeMasteryRubric(uniform(70))).toMatchObject({
      weightedTotal: 70,
      tier: "Proficient",
    });
    expect(computeMasteryRubric(uniform(84))).toMatchObject({
      weightedTotal: 84,
      tier: "Proficient",
    });
    expect(computeMasteryRubric(uniform(85))).toMatchObject({
      weightedTotal: 85,
      tier: "First-Principles Mastery",
    });
    expect(computeMasteryRubric(uniform(100))).toMatchObject({
      weightedTotal: 100,
      tier: "First-Principles Mastery",
    });

    // Asymmetric weighting: 100*0.25 + 80*0.30 + 60*0.25 + 50*0.20 = 25 + 24 + 15 + 10 = 74
    const weighted = computeMasteryRubric({
      decomposition: 100,
      dataStructure: 80,
      edgeCases: 60,
      complexity: 50,
    });
    expect(weighted.weightedTotal).toBe(74);
    expect(weighted.tier).toBe("Proficient");
    expect(weighted.breakdown.map((b) => b.weightedContribution)).toEqual([
      25, 24, 15, 10,
    ]);
  });
});

describe("sanitizeUserInput", () => {
  it("strips control characters while preserving newlines, tabs, and code/math symbols", () => {
    const raw =
      "  \u0000for (i = 0; i <= n; i++) {\n\tif (arr[i] < target && arr[i] > 0) {\n\t\t`ok`\n\t}\n}\u0007\u202E  ";
    const result = sanitizeUserInput(raw);

    expect(result.strippedControlChars).toBe(true);
    expect(result.truncated).toBe(false);
    expect(result.cleaned).toBe(
      "for (i = 0; i <= n; i++) {\n\tif (arr[i] < target && arr[i] > 0) {\n\t\t`ok`\n\t}\n}"
    );
  });

  it("normalizes CRLF without flagging control chars and enforces maxLength", () => {
    const crlf = sanitizeUserInput("line1\r\nline2");
    expect(crlf.strippedControlChars).toBe(false);
    expect(crlf.cleaned).toBe("line1\nline2");

    const overMax = sanitizeUserInput("x".repeat(4050));
    expect(overMax.truncated).toBe(true);
    expect(overMax.cleaned.length).toBe(4000);
  });
});
