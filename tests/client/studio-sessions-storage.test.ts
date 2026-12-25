import { describe, expect, it } from "vitest";
import { advanceProgress, createInitialProgress } from "@/lib/domain/state-machine";
import type {
  CoachingStage,
  EdgeFuzzResponse,
  GuardrailStatus,
  ProviderMeta,
} from "@/lib/domain/types";
import {
  MAX_STORED_TURNS,
  MAX_STUDIO_SESSIONS,
  STUDIO_SESSIONS_STORAGE_KEY,
  clearStudioSession,
  loadAllSessionSummaries,
  loadAllStoredSessions,
  loadStudioSession,
  saveStudioSession,
  type StoredStudioSession,
  type StoredStudioTurn,
} from "@/lib/storage/studio-sessions";

function createMemoryStorage(options?: { failAfterCount?: number }): Storage {
  const store = new Map<string, string>();
  let setCount = 0;

  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.get(key) ?? null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      setCount += 1;
      if (
        options?.failAfterCount !== undefined &&
        setCount > options.failAfterCount &&
        value.length > 500
      ) {
        throw new Error("QuotaExceededError");
      }
      store.set(key, value);
    },
  };
}

const SAMPLE_GUARDRAIL: GuardrailStatus = {
  triggered: false,
  severity: "none",
  category: "none",
  reason: null,
};

const SAMPLE_PROVIDER: ProviderMeta = {
  provider: "offline",
  latencyMs: 12,
  fallbackUsed: false,
};

const SAMPLE_EDGE_FUZZ: EdgeFuzzResponse = {
  overallVerdict: "partial",
  passCount: 2,
  totalCount: 3,
  cases: [
    {
      id: "edge-1",
      name: "Same-timestamp handover",
      input: "[[0, 5], [5, 10]]",
      expectedBehavior: "Requires 1 dock",
      predictedOutcome: "fail",
      failureExplanation: "Strict comparison keeps finished interval active.",
      probingQuestion: "What changes if <= replaces < when releasing docks?",
    },
  ],
  guardrail: SAMPLE_GUARDRAIL,
  providerMeta: SAMPLE_PROVIDER,
};

function makeTurn(
  index: number,
  role: "user" | "coach",
  stage: CoachingStage = "DECOMPOSE"
): StoredStudioTurn {
  if (role === "user") {
    return {
      id: `usr-${index}`,
      stage,
      role: "user",
      content: `Reasoning turn ${index}`,
      timestamp: `2026-12-24T10:${String(index % 60).padStart(2, "0")}:00.000Z`,
    };
  }
  return {
    id: `coach-${index}`,
    stage,
    role: "coach",
    content: `Feedback summary ${index}`,
    timestamp: `2026-12-24T10:${String(index % 60).padStart(2, "0")}:05.000Z`,
    coachMeta: {
      reasoningScore: 80,
      stagePassed: true,
      feedbackSummary: `Feedback summary ${index}`,
      confirmedInsights: [`Insight ${index}`],
      logicGaps: [],
      socraticPrompt: `Next question ${index}`,
      guardrail: SAMPLE_GUARDRAIL,
      providerMeta: SAMPLE_PROVIDER,
    },
  };
}

function makeSession(
  problemId: string,
  savedAt: string,
  overrides?: Partial<StoredStudioSession>
): StoredStudioSession {
  const initial = createInitialProgress(problemId, savedAt);
  const afterDecompose = advanceProgress(initial, {
    stage: "DECOMPOSE",
    reasoningScore: 84,
    stagePassed: true,
    rubricScores: {
      decomposition: 84,
      dataStructure: 40,
      edgeCases: 20,
      complexity: 50,
    },
    nextStageToken: "signed.token",
    guardrailTriggered: false,
    nowIso: savedAt,
  });

  return {
    schemaVersion: 1,
    problemId,
    progress: afterDecompose,
    turns: [makeTurn(1, "user"), makeTurn(2, "coach")],
    selectedDataStructure: "Min-Heap",
    pseudocodeDraft: "sort intervals by start",
    claimedInvariant: "Heap tracks active dock end times",
    edgeFuzzResult: SAMPLE_EDGE_FUZZ,
    latestFlowchartMermaid: "flowchart TD\nA[Start] --> B[Sort]",
    latestTraceHighlightStep: 1,
    latestProviderMeta: SAMPLE_PROVIDER,
    latestGuardrail: SAMPLE_GUARDRAIL,
    savedAt,
    ...overrides,
  };
}

describe("studio-sessions localStorage store", () => {
  it("operates safely during SSR when window is undefined", () => {
    expect(loadAllStoredSessions()).toEqual([]);
    expect(loadStudioSession("warehouse-dock-allocation")).toBeNull();
    expect(loadAllSessionSummaries()).toEqual({});
    expect(() => clearStudioSession("warehouse-dock-allocation")).not.toThrow();
    expect(
      saveStudioSession(
        makeSession("warehouse-dock-allocation", "2026-12-24T10:00:00.000Z")
      )
    ).toBe(false);
  });

  it("saves and restores complete session state cleanly", () => {
    const storage = createMemoryStorage();
    const session = makeSession(
      "warehouse-dock-allocation",
      "2026-12-24T10:00:00.000Z"
    );

    expect(saveStudioSession(session, storage)).toBe(true);

    const loaded = loadStudioSession("warehouse-dock-allocation", storage);
    expect(loaded).not.toBeNull();
    expect(loaded?.problemId).toBe("warehouse-dock-allocation");
    expect(loaded?.progress.unlockedStages).toEqual([
      "DECOMPOSE",
      "DATA_STRUCTURE",
    ]);
    expect(loaded?.turns).toHaveLength(2);
    expect(loaded?.selectedDataStructure).toBe("Min-Heap");
    expect(loaded?.edgeFuzzResult?.overallVerdict).toBe("partial");
    expect(loaded?.latestFlowchartMermaid).toContain("flowchart TD");
  });

  it("rejects tampered non-contiguous unlockedStages, mismatched IDs, and schema drift", () => {
    const storage = createMemoryStorage();
    const valid = makeSession(
      "warehouse-dock-allocation",
      "2026-12-24T10:00:00.000Z"
    );

    const tamperedSkippedStage = {
      ...valid,
      problemId: "tampered-skip",
      progress: {
        ...valid.progress,
        problemId: "tampered-skip",
        unlockedStages: ["DECOMPOSE", "SYNTHESIS"],
      },
    };

    const driftedSchema = {
      ...valid,
      schemaVersion: 99,
      problemId: "drifted-problem",
    };

    const mismatchedIds = {
      ...valid,
      problemId: "mismatch-a",
      progress: {
        ...valid.progress,
        problemId: "mismatch-b",
      },
    };

    storage.setItem(
      STUDIO_SESSIONS_STORAGE_KEY,
      JSON.stringify([valid, tamperedSkippedStage, driftedSchema, mismatchedIds])
    );

    const all = loadAllStoredSessions(storage);
    expect(all).toHaveLength(1);
    expect(all[0]?.problemId).toBe("warehouse-dock-allocation");
    expect(loadStudioSession("tampered-skip", storage)).toBeNull();
  });

  it("discards malformed JSON safely without throwing", () => {
    const storage = createMemoryStorage();
    storage.setItem(STUDIO_SESSIONS_STORAGE_KEY, "{not-valid-json");
    expect(loadAllStoredSessions(storage)).toEqual([]);

    storage.setItem(STUDIO_SESSIONS_STORAGE_KEY, JSON.stringify({ nope: true }));
    expect(loadAllStoredSessions(storage)).toEqual([]);
  });

  it("enforces the 24-session LRU cap by evicting the oldest entries", () => {
    const storage = createMemoryStorage();

    for (let i = 1; i <= MAX_STUDIO_SESSIONS + 2; i++) {
      const hour = String(Math.floor(i / 60)).padStart(2, "0");
      const minute = String(i % 60).padStart(2, "0");
      const savedAt = `2026-12-24T${hour}:${minute}:00.000Z`;
      expect(saveStudioSession(makeSession(`prob-${i}`, savedAt), storage)).toBe(
        true
      );
    }

    const loaded = loadAllStoredSessions(storage);
    expect(loaded).toHaveLength(MAX_STUDIO_SESSIONS);
    expect(loaded[0]?.problemId).toBe(`prob-${MAX_STUDIO_SESSIONS + 2}`);
    expect(loadStudioSession("prob-1", storage)).toBeNull();
    expect(loadStudioSession("prob-2", storage)).toBeNull();
    expect(loadStudioSession("prob-3", storage)).not.toBeNull();
  });

  it("trims stored turns cleanly to the latest 40 turns", () => {
    const storage = createMemoryStorage();
    const turns: StoredStudioTurn[] = [];
    for (let i = 1; i <= MAX_STORED_TURNS + 6; i++) {
      turns.push(makeTurn(i, i % 2 === 1 ? "user" : "coach"));
    }

    const session = makeSession(
      "telemetry-anomaly-window",
      "2026-12-24T11:00:00.000Z",
      { turns }
    );
    expect(saveStudioSession(session, storage)).toBe(true);

    const loaded = loadStudioSession("telemetry-anomaly-window", storage);
    expect(loaded?.turns).toHaveLength(MAX_STORED_TURNS);
    expect(loaded?.turns[0]?.id).toBe("usr-7");
    expect(loaded?.turns[MAX_STORED_TURNS - 1]?.id).toBe(
      `coach-${MAX_STORED_TURNS + 6}`
    );
  });

  it("clears individual sessions and summarizes active mastery accurately", () => {
    const storage = createMemoryStorage();

    const inProgress = makeSession(
      "warehouse-dock-allocation",
      "2026-12-24T10:00:00.000Z"
    );

    const completed = makeSession(
      "config-scope-validator",
      "2026-12-24T11:00:00.000Z",
      {
        progress: {
          schemaVersion: 1,
          problemId: "config-scope-validator",
          currentStage: "SYNTHESIS",
          unlockedStages: [
            "DECOMPOSE",
            "DATA_STRUCTURE",
            "EDGE_CASES",
            "SYNTHESIS",
          ],
          completedStages: [
            "DECOMPOSE",
            "DATA_STRUCTURE",
            "EDGE_CASES",
            "SYNTHESIS",
          ],
          stageBestScores: {
            DECOMPOSE: 90,
            DATA_STRUCTURE: 88,
            EDGE_CASES: 86,
            SYNTHESIS: 92,
          },
          rubricScores: {
            decomposition: 90,
            dataStructure: 88,
            edgeCases: 86,
            complexity: 92,
          },
          stageToken: "signed.final",
          guardrailEventsCount: 0,
          updatedAt: "2026-12-24T11:00:00.000Z",
        },
      }
    );

    saveStudioSession(inProgress, storage);
    saveStudioSession(completed, storage);

    const summaries = loadAllSessionSummaries(storage);
    expect(summaries["warehouse-dock-allocation"]).toMatchObject({
      completedCount: 1,
      totalStages: 4,
      isComplete: false,
    });
    expect(summaries["config-scope-validator"]).toMatchObject({
      completedCount: 4,
      totalStages: 4,
      isComplete: true,
      weightedMastery: 89,
      tier: "First-Principles Mastery",
    });

    clearStudioSession("warehouse-dock-allocation", storage);
    expect(loadStudioSession("warehouse-dock-allocation", storage)).toBeNull();
    expect(loadStudioSession("config-scope-validator", storage)).not.toBeNull();
  });

  it("drops oldest sessions gracefully when storage quota is exceeded", () => {
    const storage = createMemoryStorage({ failAfterCount: 1 });
    saveStudioSession(
      makeSession("prob-older", "2026-12-24T09:00:00.000Z"),
      storage
    );

    const savedSecond = saveStudioSession(
      makeSession("prob-newer", "2026-12-24T10:00:00.000Z"),
      storage
    );
    expect(savedSecond).toBe(true);
  });
});
