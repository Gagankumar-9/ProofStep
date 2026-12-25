import { describe, expect, it } from "vitest";
import { buildOfflineCoachDraft } from "@/lib/ai/offline-engine";
import { CURATED_PROBLEMS } from "@/lib/data/problems";
import { COACHING_STAGES } from "@/lib/domain/types";
import { scanTextForCodeLeak } from "@/lib/security/code-leak-scanner";
import { assessUserInputGuardrail } from "@/lib/security/prompt-guard";
import { getGuidedSampleDraft } from "@/lib/studio/sample-drafts";

describe("getGuidedSampleDraft", () => {
  it("produces guardrail-safe, non-leaking reasoning drafts across all curated problems and stages", () => {
    for (const problem of CURATED_PROBLEMS) {
      for (const stage of COACHING_STAGES) {
        const draft = getGuidedSampleDraft(problem, stage);

        expect(draft.label.trim().length).toBeGreaterThan(5);
        expect(draft.reasoning.length).toBeGreaterThanOrEqual(60);
        expect(draft.reasoning.length).toBeLessThanOrEqual(4000);

        const guardAssessment = assessUserInputGuardrail(draft.reasoning, stage);
        expect(guardAssessment.blocked).toBe(false);
        expect(guardAssessment.category).toBe("none");

        if (stage !== "SYNTHESIS") {
          const leakScan = scanTextForCodeLeak(draft.reasoning);
          expect(leakScan.leaked).toBe(false);
        }

        if (stage === "DATA_STRUCTURE") {
          const structureNames = problem.dataStructureTradeoffs.map(
            (item) => item.structure
          );
          expect(draft.selectedDataStructure).toBeDefined();
          expect(structureNames).toContain(draft.selectedDataStructure);
        }

        if (stage === "EDGE_CASES") {
          expect(draft.pseudocode).toBeDefined();
          expect((draft.pseudocode ?? "").length).toBeGreaterThanOrEqual(20);
          const pseudocodeLeak = scanTextForCodeLeak(draft.pseudocode ?? "");
          expect(pseudocodeLeak.leaked).toBe(false);
        }
      }
    }
  });

  it("scores cleanly under the offline reasoning engine across all 4 stages", () => {
    const sampleProblem = CURATED_PROBLEMS[0]!;

    const stage1Draft = getGuidedSampleDraft(sampleProblem, "DECOMPOSE");
    const stage1Eval = buildOfflineCoachDraft({
      problem: sampleProblem,
      stage: "DECOMPOSE",
      userMessage: stage1Draft.reasoning,
    });
    expect(stage1Eval.stagePassed).toBe(true);
    expect(stage1Eval.reasoningScore).toBeGreaterThanOrEqual(70);

    const stage2Draft = getGuidedSampleDraft(sampleProblem, "DATA_STRUCTURE");
    const stage2Eval = buildOfflineCoachDraft({
      problem: sampleProblem,
      stage: "DATA_STRUCTURE",
      userMessage: stage2Draft.reasoning,
      selectedDataStructure: stage2Draft.selectedDataStructure,
    });
    expect(stage2Eval.stagePassed).toBe(true);
    expect(stage2Eval.reasoningScore).toBeGreaterThanOrEqual(70);

    const stage3Draft = getGuidedSampleDraft(sampleProblem, "EDGE_CASES");
    const stage3Eval = buildOfflineCoachDraft({
      problem: sampleProblem,
      stage: "EDGE_CASES",
      userMessage: stage3Draft.reasoning,
      pseudocodeDraft: stage3Draft.pseudocode,
    });
    expect(stage3Eval.stagePassed).toBe(true);
    expect(stage3Eval.reasoningScore).toBeGreaterThanOrEqual(70);

    const stage4Draft = getGuidedSampleDraft(sampleProblem, "SYNTHESIS");
    const stage4Eval = buildOfflineCoachDraft({
      problem: sampleProblem,
      stage: "SYNTHESIS",
      userMessage: stage4Draft.reasoning,
      pseudocodeDraft: stage3Draft.pseudocode,
    });
    expect(stage4Eval.stagePassed).toBe(true);
    expect(stage4Eval.reasoningScore).toBeGreaterThanOrEqual(70);
  });
});
