import { z } from "zod";
import { ProblemSpecSchema, type ProblemSpec } from "@/lib/domain/types";

export const CUSTOM_PROBLEMS_STORAGE_KEY = "proofstep:custom-problems:v1";
export const MAX_SAVED_CUSTOM_PROBLEMS = 12;
export const CUSTOM_PROBLEMS_CHANGED_EVENT = "proofstep:custom-problems-changed";

export const StoredCustomProblemSchema = z.object({
  problem: ProblemSpecSchema,
  initialStageToken: z.string().min(1),
  createdAt: z.string().min(1),
});

export type StoredCustomProblem = z.infer<typeof StoredCustomProblemSchema>;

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

function notifyCustomProblemsChanged(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(CUSTOM_PROBLEMS_CHANGED_EVENT));
  }
}

function persistCustomProblems(
  storage: Storage,
  records: StoredCustomProblem[]
): void {
  let candidate = records.slice(0, MAX_SAVED_CUSTOM_PROBLEMS);
  while (candidate.length >= 0) {
    try {
      storage.setItem(CUSTOM_PROBLEMS_STORAGE_KEY, JSON.stringify(candidate));
      return;
    } catch {
      if (candidate.length === 0) {
        return;
      }
      candidate = candidate.slice(0, candidate.length - 1);
    }
  }
}

/**
 * Loads validated custom problem records from browser storage.
 * Safely drops corrupt or schema-incompatible entries without throwing.
 */
export function loadCustomProblems(
  explicitStorage?: Storage
): StoredCustomProblem[] {
  const storage = resolveStorage(explicitStorage);
  if (!storage) {
    return [];
  }

  let raw: string | null;
  try {
    raw = storage.getItem(CUSTOM_PROBLEMS_STORAGE_KEY);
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

  const validRecords: StoredCustomProblem[] = [];
  for (const item of parsedJson) {
    const parsed = StoredCustomProblemSchema.safeParse(item);
    if (!parsed.success) {
      continue;
    }
    const { problem } = parsed.data;
    if (!problem.isCustom || !problem.id.startsWith("custom-")) {
      continue;
    }
    validRecords.push(parsed.data);
    if (validRecords.length >= MAX_SAVED_CUSTOM_PROBLEMS) {
      break;
    }
  }

  return validRecords;
}

/**
 * Saves a custom problem record at the front of the MRU list, enforcing a
 * maximum capacity of 12 problems and evicting the oldest entries.
 */
export function saveCustomProblem(
  record: StoredCustomProblem,
  explicitStorage?: Storage
): StoredCustomProblem[] {
  const validated = StoredCustomProblemSchema.parse(record);
  const existing = loadCustomProblems(explicitStorage);

  const deduped = existing.filter(
    (entry) =>
      entry.problem.slug !== validated.problem.slug &&
      entry.problem.id !== validated.problem.id
  );
  const updated = [validated, ...deduped].slice(0, MAX_SAVED_CUSTOM_PROBLEMS);

  const storage = resolveStorage(explicitStorage);
  if (storage) {
    persistCustomProblems(storage, updated);
    notifyCustomProblemsChanged();
  }

  return updated;
}

export function getCustomProblemBySlug(
  slug: string,
  explicitStorage?: Storage
): StoredCustomProblem | undefined {
  return loadCustomProblems(explicitStorage).find(
    (entry) => entry.problem.slug === slug
  );
}

export function deleteCustomProblem(
  slug: string,
  explicitStorage?: Storage
): StoredCustomProblem[] {
  const existing = loadCustomProblems(explicitStorage);
  const remaining = existing.filter((entry) => entry.problem.slug !== slug);

  const storage = resolveStorage(explicitStorage);
  if (storage) {
    persistCustomProblems(storage, remaining);
    notifyCustomProblemsChanged();
  }

  return remaining;
}

export type CustomProblemFilterInput = {
  query?: string;
  difficulty?: ProblemSpec["difficulty"];
  category?: string;
};
