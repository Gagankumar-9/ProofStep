import { describe, expect, it } from "vitest";
import { CURATED_PROBLEMS } from "@/lib/data/problems";
import { createInitialProgress } from "@/lib/domain/state-machine";
import {
  COACHING_STAGES,
  type EdgeFuzzResponse,
  type SessionProgress,
} from "@/lib/domain/types";
import {
  buildDossierFilename,
  buildStudyDossierMarkdown,
} from "@/lib/studio/dossier-export";

const SAMPLE_PROBLEM = CURATED_PROBLEMS[0]!;

describe("dossier-export utilities", () => {
  it("builds traversal-safe lowercase markdown filenames", () => {
    expect(
      buildDossierFilename("warehouse-dock-allocation", "2026-12-24T15:30:00Z")
    ).toBe("proofstep-warehouse-dock-allocation-2026-12-24.md");

    const sanitized = buildDossierFilename(
      "../../etc/passwd?token=abc<script>",
      "2026-12-24"
    );
    expect(sanitized).toBe("proofstep-etc-passwd-token-abc-script-2026-12-24.md");
    expect(sanitized).not.toContain("..");
    expect(sanitized).not.toContain("/");

    expect(buildDossierFilename("!!!///", "2026-12-24")).toBe(
      "proofstep-problem-2026-12-24.md"
    );
  });

  it("enforces strict anti-spoiler gates during Stage 01 before strategy or trace unlock", () => {
    const stage1Progress: SessionProgress = {
      ...createInitialProgress(SAMPLE_PROBLEM.id, "2026-12-24T10:00:00.000Z"),
      stageBestScores: { DECOMPOSE: 62 },
      rubricScores: {
        decomposition: 62,
        dataStructure: 0,
        edgeCases: 0,
        complexity: 30,
      },
    };

    const markdown = buildStudyDossierMarkdown({
      problem: SAMPLE_PROBLEM,
      progress: stage1Progress,
      confirmedInsights: [
        "Identified N up to 10^5 implies O(N log N) upper bound.",
        "Identified N up to 10^5 implies O(N log N) upper bound.",
      ],
      logicGapsResolved: [],
      exportedAtIso: "2026-12-24T10:05:00.000Z",
    });

    expect(markdown).toContain(`# ProofStep Study Dossier: ${SAMPLE_PROBLEM.title}`);
    expect(markdown).toContain("| Constraint Decomposition | 25% | 62/100 |");
    expect(markdown).toContain("| Data Structure Strategy | 30% | 0/100 |");
    expect(markdown).toContain("Stage 02 (Data Structure) is not yet completed");
    expect(markdown).not.toContain("## Reference Execution Trace Summary");
    expect(markdown).not.toContain(SAMPLE_PROBLEM.referenceTrace.inputLabel);

    for (const tradeoff of SAMPLE_PROBLEM.dataStructureTradeoffs) {
      expect(markdown).not.toContain(tradeoff.reasoning);
    }
    for (const edge of SAMPLE_PROBLEM.hiddenEdgeCases) {
      expect(markdown).not.toContain(edge.whyItBreaksNaive);
      expect(markdown).not.toContain(edge.name);
    }
  });

  it("unlocks sorted strategy trade-offs after Stage 02 while keeping reference trace gated", () => {
    const stage2DoneProgress: SessionProgress = {
      schemaVersion: 1,
      problemId: SAMPLE_PROBLEM.id,
      currentStage: "EDGE_CASES",
      unlockedStages: ["DECOMPOSE", "DATA_STRUCTURE", "EDGE_CASES"],
      completedStages: ["DECOMPOSE", "DATA_STRUCTURE"],
      stageBestScores: { DECOMPOSE: 85, DATA_STRUCTURE: 82 },
      rubricScores: {
        decomposition: 85,
        dataStructure: 82,
        edgeCases: 40,
        complexity: 75,
      },
      stageToken: "signed.token",
      guardrailEventsCount: 1,
      updatedAt: "2026-12-24T10:30:00.000Z",
    };

    const markdown = buildStudyDossierMarkdown({
      problem: SAMPLE_PROBLEM,
      progress: stage2DoneProgress,
      confirmedInsights: ["Sorted intervals + min-heap track earliest finishing dock."],
      logicGapsResolved: ["Clarify equal start/end dock release timing."],
      selectedDataStructure: "Sort + Min-Heap | optimal",
      exportedAtIso: "2026-12-24T10:31:00.000Z",
    });

    expect(markdown).toContain("| Structure / Approach | Time | Space | Verdict | Reasoning |");
    const optimal = SAMPLE_PROBLEM.dataStructureTradeoffs.find(
      (t) => t.verdict === "optimal"
    )!;
    expect(markdown).toContain(optimal.structure);
    expect(markdown).toContain("1 guardrail interception(s) enforced");
    expect(markdown).not.toContain("## Reference Execution Trace Summary");
    expect(markdown).not.toContain(SAMPLE_PROBLEM.referenceTrace.inputLabel);
  });

  it("includes live tested edge-fuzz results, reference trace after Stage 04 unlock, and sanitizes mermaid and tables", () => {
    const masteredProgress: SessionProgress = {
      schemaVersion: 1,
      problemId: SAMPLE_PROBLEM.id,
      currentStage: "SYNTHESIS",
      unlockedStages: [...COACHING_STAGES],
      completedStages: [...COACHING_STAGES],
      stageBestScores: {
        DECOMPOSE: 92,
        DATA_STRUCTURE: 90,
        EDGE_CASES: 88,
        SYNTHESIS: 94,
      },
      rubricScores: {
        decomposition: 92,
        dataStructure: 90,
        edgeCases: 88,
        complexity: 94,
      },
      stageToken: "signed.final",
      guardrailEventsCount: 0,
      updatedAt: "2026-12-24T11:00:00.000Z",
    };

    const liveFuzz: EdgeFuzzResponse = {
      overallVerdict: "robust",
      passCount: 1,
      totalCount: 1,
      cases: [
        {
          id: "fuzz-custom-1",
          name: "Back-to-back | boundary",
          input: "[[0, 5],\n[5, 10]]",
          expectedBehavior: "1 dock | reused",
          predictedOutcome: "pass",
          failureExplanation: "Heap releases dock when minEnd <= start.",
          probingQuestion: "Confirmed boundary equality check.",
        },
      ],
      guardrail: {
        triggered: false,
        severity: "none",
        category: "none",
        reason: null,
      },
      providerMeta: {
        provider: "offline",
        latencyMs: 8,
        fallbackUsed: false,
      },
    };

    const safeExport = buildStudyDossierMarkdown({
      problem: SAMPLE_PROBLEM,
      progress: masteredProgress,
      confirmedInsights: ["Heap tracks active docks cleanly."],
      logicGapsResolved: [],
      selectedDataStructure: "Min-Heap",
      pseudocodeDraft: "sort by start\npush end times to minHeap",
      claimedInvariant: "Heap size equals concurrent active docks",
      edgeFuzzResult: liveFuzz,
      flowchartMermaid: "flowchart TD\nA[Sort] --> B[Min-Heap]",
      exportedAtIso: "2026-12-24T11:05:00.000Z",
    });

    expect(safeExport).toContain("Weighted Mastery:** 91/100 (First-Principles Mastery)");
    expect(safeExport).toContain("Back-to-back \\| boundary");
    expect(safeExport).toContain("1 dock \\| reused");
    expect(safeExport).toContain("## Logic Flowchart");
    expect(safeExport).toContain("flowchart TD\nA[Sort] --> B[Min-Heap]");
    expect(safeExport).toContain("## Reference Execution Trace Summary");
    expect(safeExport).toContain(SAMPLE_PROBLEM.referenceTrace.inputLabel);

    for (const hidden of SAMPLE_PROBLEM.hiddenEdgeCases) {
      expect(safeExport).not.toContain(hidden.whyItBreaksNaive);
    }

    const unsafeMermaidExport = buildStudyDossierMarkdown({
      problem: SAMPLE_PROBLEM,
      progress: masteredProgress,
      confirmedInsights: [],
      logicGapsResolved: [],
      flowchartMermaid:
        'flowchart TD\nA[Start] --> B[End]\nclick A "javascript:alert(1)"',
      exportedAtIso: "2026-12-24T11:05:00.000Z",
    });

    expect(unsafeMermaidExport).not.toContain("## Logic Flowchart");
    expect(unsafeMermaidExport).not.toContain("javascript:alert");
  });
});
