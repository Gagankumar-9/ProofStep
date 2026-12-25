import { sanitizeUserInput } from "@/lib/domain/state-machine";
import { ProblemSpecSchema, type ProblemSpec } from "@/lib/domain/types";
import { getProblemById, getProblemBySlug } from "./problems";

const MAX_CUSTOM_ID_LENGTH = 80;
const CUSTOM_ID_PREFIX = "custom-";

function toKebabSegment(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/**
 * Builds a lowercase kebab-case identifier strictly prefixed with "custom-"
 * using only [a-z0-9-], collapsed hyphens, max 80 chars, and no curated ID collision.
 */
export function buildCustomProblemId(
  seedText: string,
  suffix?: string
): string {
  let cleanSeed = toKebabSegment(seedText);
  if (cleanSeed.startsWith(CUSTOM_ID_PREFIX)) {
    cleanSeed = cleanSeed.slice(CUSTOM_ID_PREFIX.length).replace(/^-+/, "");
  }
  if (cleanSeed.length === 0) {
    cleanSeed = "problem";
  }

  const cleanSuffix = suffix ? toKebabSegment(suffix) : "";

  let candidate: string;
  if (cleanSuffix.length > 0) {
    const reserved = CUSTOM_ID_PREFIX.length + 1 + cleanSuffix.length;
    const maxSeedLen = Math.max(1, MAX_CUSTOM_ID_LENGTH - reserved);
    const trimmedSeed = cleanSeed
      .slice(0, maxSeedLen)
      .replace(/-+$/g, "") || "p";
    const fullWithSuffix = `${CUSTOM_ID_PREFIX}${trimmedSeed}-${cleanSuffix}`;
    candidate = fullWithSuffix.slice(0, MAX_CUSTOM_ID_LENGTH).replace(/-+$/g, "");
  } else {
    const maxSeedLen = MAX_CUSTOM_ID_LENGTH - CUSTOM_ID_PREFIX.length;
    const trimmedSeed =
      cleanSeed.slice(0, maxSeedLen).replace(/-+$/g, "") || "problem";
    candidate = `${CUSTOM_ID_PREFIX}${trimmedSeed}`;
  }

  if (!candidate.startsWith(CUSTOM_ID_PREFIX) || candidate === "custom") {
    candidate = `${CUSTOM_ID_PREFIX}problem`;
  }

  if (getProblemById(candidate)) {
    const fallback = `${candidate.slice(0, MAX_CUSTOM_ID_LENGTH - 5)}-usr`;
    return fallback;
  }

  return candidate;
}

const FORBIDDEN_RECORD_KEYS = new Set([
  "__proto__",
  "constructor",
  "prototype",
]);

function sanitizeRecursive(value: unknown): unknown {
  if (typeof value === "string") {
    return sanitizeUserInput(value).cleaned;
  }
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeRecursive(item));
  }
  if (value !== null && typeof value === "object") {
    const result: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value)) {
      if (FORBIDDEN_RECORD_KEYS.has(key)) {
        continue;
      }
      const cleanKey = sanitizeUserInput(key, 120).cleaned;
      if (cleanKey.length === 0 || FORBIDDEN_RECORD_KEYS.has(cleanKey)) {
        continue;
      }
      result[cleanKey] = sanitizeRecursive(val);
    }
    return result;
  }
  return value;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export type NormalizeCustomProblemResult =
  | { ok: true; problem: ProblemSpec }
  | { ok: false; errors: string[] };

function normalizeTraceVariables(raw: unknown): unknown {
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    return trimmed.length > 0 ? { state: trimmed } : {};
  }
  if (isPlainObject(raw)) {
    const normalized: Record<string, string> = {};
    for (const [key, val] of Object.entries(raw)) {
      if (FORBIDDEN_RECORD_KEYS.has(key) || key.trim().length === 0) {
        continue;
      }
      normalized[key] = typeof val === "string" ? val : JSON.stringify(val);
    }
    return normalized;
  }
  return raw;
}

function normalizeTraceStructureState(raw: unknown): unknown {
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    return trimmed.length > 0 ? [trimmed] : [];
  }
  if (Array.isArray(raw)) {
    return raw
      .map((item) => (typeof item === "string" ? item : JSON.stringify(item)))
      .map((item) => item.trim())
      .filter((item) => item.length > 0);
  }
  return raw;
}

/**
 * Sanitizes, normalizes, and validates an untrusted custom problem draft.
 * Forces custom-prefixed ID, non-colliding custom-prefixed slug, sequential trace indices,
 * normalized trace types, at least one optimal trade-off, and unique hidden edge-case IDs.
 */
export function normalizeCustomProblemDraft(
  rawCandidate: unknown,
  options?: { forcedId?: string }
): NormalizeCustomProblemResult {
  if (!isPlainObject(rawCandidate)) {
    return {
      ok: false,
      errors: ["Problem draft must be a non-null JSON object."],
    };
  }

  const sanitized = sanitizeRecursive(rawCandidate);
  if (!isPlainObject(sanitized)) {
    return {
      ok: false,
      errors: ["Problem draft must be a non-null JSON object."],
    };
  }

  const titleValue =
    typeof sanitized.title === "string" ? sanitized.title : "";
  const slugValue = typeof sanitized.slug === "string" ? sanitized.slug : "";
  const rawIdValue = typeof sanitized.id === "string" ? sanitized.id : "";

  const normalizedId = options?.forcedId
    ? buildCustomProblemId(options.forcedId)
    : buildCustomProblemId(rawIdValue || slugValue || titleValue);

  let candidateSlug = toKebabSegment(slugValue || titleValue || normalizedId);
  if (candidateSlug.length === 0) {
    candidateSlug = normalizedId;
  }
  if (!candidateSlug.startsWith(CUSTOM_ID_PREFIX)) {
    candidateSlug = `${CUSTOM_ID_PREFIX}${candidateSlug}`;
  }
  candidateSlug = candidateSlug.slice(0, 120).replace(/-+$/g, "") || normalizedId;
  if (getProblemBySlug(candidateSlug)) {
    const suffix = "-usr";
    const base = candidateSlug
      .slice(0, 120 - suffix.length)
      .replace(/-+$/g, "");
    candidateSlug = `${base}${suffix}`;
    if (getProblemBySlug(candidateSlug)) {
      candidateSlug = normalizedId;
    }
  }

  let normalizedTrace = sanitized.referenceTrace;
  if (
    isPlainObject(sanitized.referenceTrace) &&
    Array.isArray(sanitized.referenceTrace.steps)
  ) {
    normalizedTrace = {
      ...sanitized.referenceTrace,
      steps: sanitized.referenceTrace.steps.map((step, index) =>
        isPlainObject(step)
          ? {
              ...step,
              stepNumber: index + 1,
              variables: normalizeTraceVariables(step.variables),
              structureState: normalizeTraceStructureState(step.structureState),
            }
          : step
      ),
    };
  }

  let normalizedEstimatedMinutes = sanitized.estimatedMinutes;
  if (
    typeof sanitized.estimatedMinutes === "number" ||
    typeof sanitized.estimatedMinutes === "string"
  ) {
    const num = Number(sanitized.estimatedMinutes);
    if (Number.isFinite(num) && num > 0) {
      normalizedEstimatedMinutes = Math.round(num);
    }
  }

  const candidate: Record<string, unknown> = {
    ...sanitized,
    id: normalizedId,
    slug: candidateSlug,
    estimatedMinutes: normalizedEstimatedMinutes,
    isCustom: true,
    referenceTrace: normalizedTrace,
  };

  const errors: string[] = [];

  if (Array.isArray(candidate.dataStructureTradeoffs)) {
    const hasOptimal = candidate.dataStructureTradeoffs.some(
      (row) => isPlainObject(row) && row.verdict === "optimal"
    );
    if (!hasOptimal) {
      errors.push(
        "dataStructureTradeoffs: must include at least one tradeoff with verdict 'optimal'."
      );
    }
  }

  if (Array.isArray(candidate.hiddenEdgeCases)) {
    const seenEdgeIds = new Set<string>();
    let hasDuplicateId = false;
    for (const edge of candidate.hiddenEdgeCases) {
      if (isPlainObject(edge) && typeof edge.id === "string") {
        const edgeId = edge.id.trim();
        if (edgeId.length > 0) {
          if (seenEdgeIds.has(edgeId)) {
            hasDuplicateId = true;
            break;
          }
          seenEdgeIds.add(edgeId);
        }
      }
    }
    if (hasDuplicateId) {
      errors.push("hiddenEdgeCases: edge-case IDs must be unique.");
    }
  }

  const parsed = ProblemSpecSchema.safeParse(candidate);
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const issuePath = issue.path.join(".") || "root";
      errors.push(`${issuePath}: ${issue.message}`);
    }
  }

  if (errors.length > 0 || !parsed.success) {
    return {
      ok: false,
      errors,
    };
  }

  return {
    ok: true,
    problem: parsed.data,
  };
}
