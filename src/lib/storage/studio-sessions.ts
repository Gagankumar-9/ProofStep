import { z } from "zod";
import {
  computeMasteryRubric,
  isValidUnlockedPrefix,
} from "@/lib/domain/state-machine";
import {
  COACHING_STAGES,
  CoachingStageSchema,
  EdgeFuzzResponseSchema,
  GuardrailStatusSchema,
  ProviderMetaSchema,
  SessionProgressSchema,
} from "@/lib/domain/types";

export const STUDIO_SESSIONS_STORAGE_KEY = "proofstep:studio-sessions:v1";
export const MAX_STUDIO_SESSIONS = 24;
export const MAX_STORED_TURNS = 40;
export const STUDIO_SESSIONS_UPDATED_EVENT = "proofstep:studio-sessions-updated";

export const StoredCoachMetaSchema = z.object({
  reasoningScore: z.number().int().min(0).max(100),
  stagePassed: z.boolean(),
  feedbackSummary: z.string(),
  confirmedInsights: z.array(z.string()),
  logicGaps: z.array(z.string()),
  socraticPrompt: z.string(),
  guardrail: GuardrailStatusSchema,
  providerMeta: ProviderMetaSchema,
});

export type StoredCoachMeta = z.infer<typeof StoredCoachMetaSchema>;

export const StoredStudioTurnSchema = z
  .object({
    id: z.string().min(1),
    stage: CoachingStageSchema,
    role: z.enum(["user", "coach"]),
    content: z.string(),
    timestamp: z.string().min(1),
    coachMeta: StoredCoachMetaSchema.optional(),
  })
  .refine(
    (turn) => turn.role !== "coach" || turn.coachMeta !== undefined,
    "Coach turns require coachMeta."
  );

export type StoredStudioTurn = z.infer<typeof StoredStudioTurnSchema>;

export const StoredStudioSessionSchema = z.object({
  schemaVersion: z.literal(1),
  problemId: z.string().min(1),
  progress: SessionProgressSchema,
  turns: z.array(StoredStudioTurnSchema).max(MAX_STORED_TURNS),
  selectedDataStructure: z.string().max(120),
  pseudocodeDraft: z.string().max(4000),
  claimedInvariant: z.string().max(1000),
  edgeFuzzResult: EdgeFuzzResponseSchema.nullable(),
  latestFlowchartMermaid: z.string().max(2500).nullable(),
  latestTraceHighlightStep: z.number().int().min(0).nullable(),
  latestProviderMeta: ProviderMetaSchema.nullable(),
  latestGuardrail: GuardrailStatusSchema.nullable(),
  savedAt: z.string().min(1),
});

export type StoredStudioSession = z.infer<typeof StoredStudioSessionSchema>;

export interface StudioSessionSummary {
  problemId: string;
  completedCount: number;
  totalStages: number;
  weightedMastery: number;
  tier: string;
  isComplete: boolean;
  updatedAt: string;
}

function resolveStorage(explicitStorage?: Storage): Storage | null {
  if (explicitStorage) {
    return explicitStorage;
  }
  if (typeof window === "undefined") {
    return null;
  }
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function notifySessionsUpdated(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(STUDIO_SESSIONS_UPDATED_EVENT));
  }
}

function parseTimestampMs(iso: string): number {
  const parsed = Date.parse(iso);
  return Number.isFinite(parsed) ? parsed : 0;
}

function validateSessionRecord(candidate: unknown): StoredStudioSession | null {
  const parsed = StoredStudioSessionSchema.safeParse(candidate);
  if (!parsed.success) {
    return null;
  }

  const session = parsed.data;
  if (session.problemId !== session.progress.problemId) {
    return null;
  }
  if (!isValidUnlockedPrefix(session.progress.unlockedStages)) {
    return null;
  }
  return session;
}

function persistSessions(storage: Storage, sessions: StoredStudioSession[]): boolean {
  let candidate = sessions.slice(0, MAX_STUDIO_SESSIONS);
  while (candidate.length >= 0) {
    try {
      storage.setItem(STUDIO_SESSIONS_STORAGE_KEY, JSON.stringify(candidate));
      return true;
    } catch {
      if (candidate.length === 0) {
        return false;
      }
      candidate = candidate.slice(0, candidate.length - 1);
    }
  }
  return false;
}

/**
 * Loads all schema-valid, contiguous-prefix studio sessions ordered newest first.
 * Safely drops tampered, corrupt, or non-contiguous records without throwing.
 */
export function loadAllStoredSessions(
  explicitStorage?: Storage
): StoredStudioSession[] {
  const storage = resolveStorage(explicitStorage);
  if (!storage) {
    return [];
  }

  let raw: string | null;
  try {
    raw = storage.getItem(STUDIO_SESSIONS_STORAGE_KEY);
  } catch {
    return [];
  }

  if (!raw || raw.trim().length === 0) {
    return [];
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(raw);
  } catch {
    return [];
  }

  if (!Array.isArray(parsedJson)) {
    return [];
  }

  const validByProblemId = new Map<string, StoredStudioSession>();
  for (const item of parsedJson) {
    const valid = validateSessionRecord(item);
    if (!valid) {
      continue;
    }
    const existing = validByProblemId.get(valid.problemId);
    if (
      !existing ||
      parseTimestampMs(valid.savedAt) > parseTimestampMs(existing.savedAt)
    ) {
      validByProblemId.set(valid.problemId, valid);
    }
  }

  return Array.from(validByProblemId.values())
    .sort((a, b) => parseTimestampMs(b.savedAt) - parseTimestampMs(a.savedAt))
    .slice(0, MAX_STUDIO_SESSIONS);
}

/**
 * Loads a single problem's saved studio session, or null if absent/corrupt.
 */
export function loadStudioSession(
  problemId: string,
  explicitStorage?: Storage
): StoredStudioSession | null {
  if (!problemId || problemId.trim().length === 0) {
    return null;
  }
  const all = loadAllStoredSessions(explicitStorage);
  return all.find((session) => session.problemId === problemId) ?? null;
}

/**
 * Validates, trims turns to 40, enforces the 24-session LRU cap, persists
 * to localStorage, and dispatches the studio sessions update event.
 */
export function saveStudioSession(
  session: StoredStudioSession,
  explicitStorage?: Storage
): boolean {
  const normalizedCandidate: StoredStudioSession = {
    ...session,
    turns:
      session.turns.length > MAX_STORED_TURNS
        ? session.turns.slice(-MAX_STORED_TURNS)
        : session.turns,
  };

  const valid = validateSessionRecord(normalizedCandidate);
  if (!valid) {
    return false;
  }

  const storage = resolveStorage(explicitStorage);
  if (!storage) {
    return false;
  }

  const existing = loadAllStoredSessions(storage).filter(
    (entry) => entry.problemId !== valid.problemId
  );

  const merged = [valid, ...existing]
    .sort((a, b) => {
      if (a.problemId === valid.problemId && b.problemId !== valid.problemId) {
        return parseTimestampMs(b.savedAt) > parseTimestampMs(a.savedAt) ? 1 : -1;
      }
      return parseTimestampMs(b.savedAt) - parseTimestampMs(a.savedAt);
    })
    .slice(0, MAX_STUDIO_SESSIONS);

  const persisted = persistSessions(storage, merged);
  if (persisted) {
    notifySessionsUpdated();
  }
  return persisted;
}

/**
 * Removes a single problem's studio session from localStorage.
 */
export function clearStudioSession(
  problemId: string,
  explicitStorage?: Storage
): void {
  const storage = resolveStorage(explicitStorage);
  if (!storage) {
    return;
  }

  const remaining = loadAllStoredSessions(storage).filter(
    (entry) => entry.problemId !== problemId
  );

  if (persistSessions(storage, remaining)) {
    notifySessionsUpdated();
  }
}

/**
 * Summarizes all valid persisted sessions keyed by problemId for library badges.
 */
export function loadAllSessionSummaries(
  explicitStorage?: Storage
): Record<string, StudioSessionSummary> {
  const sessions = loadAllStoredSessions(explicitStorage);
  const summaries: Record<string, StudioSessionSummary> = {};

  for (const session of sessions) {
    const rubric = computeMasteryRubric(session.progress.rubricScores);
    const completedCount = session.progress.completedStages.length;
    const isComplete = session.progress.completedStages.includes("SYNTHESIS");

    summaries[session.problemId] = {
      problemId: session.problemId,
      completedCount,
      totalStages: COACHING_STAGES.length,
      weightedMastery: rubric.weightedTotal,
      tier: rubric.tier,
      isComplete,
      updatedAt: session.progress.updatedAt || session.savedAt,
    };
  }

  return summaries;
}
