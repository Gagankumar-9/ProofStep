import type { z } from "zod";

function scanBalancedObject(source: string, startIndex: number): string | null {
  let depth = 0;
  let objectStart = -1;
  let inString = false;
  let escaped = false;

  for (let i = startIndex; i < source.length; i += 1) {
    const ch = source.charAt(i);

    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === "\\") {
        escaped = true;
      } else if (ch === "\"") {
        inString = false;
      }
      continue;
    }

    if (ch === "\"") {
      // Only enter JSON string mode when already inside a JSON object so stray
      // quotes in prose preceding the object do not mask opening braces.
      if (depth > 0) {
        inString = true;
      }
      continue;
    }

    if (ch === "{") {
      if (depth === 0) {
        objectStart = i;
      }
      depth += 1;
      continue;
    }

    if (ch === "}") {
      if (depth > 0) {
        depth -= 1;
        if (depth === 0 && objectStart !== -1) {
          return source.slice(objectStart, i + 1);
        }
      }
    }
  }

  return null;
}

/**
 * Extracts a balanced JSON object from raw LLM output, handling plain JSON,
 * markdown fences, leading/trailing prose, and braces inside quoted strings.
 */
export function extractJsonObjectText(rawText: string): string | null {
  if (typeof rawText !== "string") {
    return null;
  }

  const trimmed = rawText.trim();
  if (trimmed.length === 0) {
    return null;
  }

  const firstBraceIndex = trimmed.indexOf("{");
  const fenceStartRegex = /```(?:json)?\s*/gi;
  const firstFence = fenceStartRegex.exec(trimmed);

  // Only prioritize markdown fences when a fence precedes the first JSON brace
  // (e.g., ```json\n{...}\n```), not when fences appear inside JSON string values.
  if (
    firstFence !== null &&
    (firstBraceIndex === -1 || firstFence.index < firstBraceIndex)
  ) {
    fenceStartRegex.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = fenceStartRegex.exec(trimmed)) !== null) {
      const afterFence = match.index + match[0].length;
      const candidate = scanBalancedObject(trimmed, afterFence);
      if (candidate !== null) {
        return candidate;
      }
    }
  }

  const primaryCandidate = scanBalancedObject(trimmed, 0);
  if (primaryCandidate !== null) {
    return primaryCandidate;
  }

  if (firstFence !== null) {
    fenceStartRegex.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = fenceStartRegex.exec(trimmed)) !== null) {
      const afterFence = match.index + match[0].length;
      const candidate = scanBalancedObject(trimmed, afterFence);
      if (candidate !== null) {
        return candidate;
      }
    }
  }

  return null;
}

/**
 * Strips trailing commas immediately preceding `}` or `]` outside string literals.
 */
function stripTrailingCommas(jsonText: string): string {
  let result = "";
  let inString = false;
  let escaped = false;

  for (let i = 0; i < jsonText.length; i += 1) {
    const ch = jsonText.charAt(i);

    if (inString) {
      result += ch;
      if (escaped) {
        escaped = false;
      } else if (ch === "\\") {
        escaped = true;
      } else if (ch === "\"") {
        inString = false;
      }
      continue;
    }

    if (ch === "\"") {
      inString = true;
      result += ch;
      continue;
    }

    if (ch === ",") {
      let j = i + 1;
      while (j < jsonText.length && /\s/.test(jsonText.charAt(j))) {
        j += 1;
      }
      const nextNonSpace = jsonText.charAt(j);
      if (nextNonSpace === "}" || nextNonSpace === "]") {
        continue;
      }
    }

    result += ch;
  }

  return result;
}

export type StructuredJsonParseResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string };

/**
 * Extracts, parses (recovering from safe trailing commas), and validates structured JSON
 * against a Zod v4 schema without throwing uncaught exceptions.
 */
export function parseStructuredJson<T>(
  rawText: string,
  schema: z.ZodType<T>
): StructuredJsonParseResult<T> {
  const extracted = extractJsonObjectText(rawText);
  if (!extracted) {
    return {
      ok: false,
      error: "No balanced JSON object found in model output.",
    };
  }

  let parsedValue: unknown;
  try {
    parsedValue = JSON.parse(extracted);
  } catch {
    try {
      const repaired = stripTrailingCommas(extracted);
      parsedValue = JSON.parse(repaired);
    } catch {
      return {
        ok: false,
        error: "Extracted JSON object could not be parsed.",
      };
    }
  }

  const validation = schema.safeParse(parsedValue);
  if (!validation.success) {
    const issueSummary = validation.error.issues
      .map((issue) => `${issue.path.join(".") || "root"}: ${issue.message}`)
      .join("; ");
    return {
      ok: false,
      error: `Structured output validation failed: ${issueSummary}`,
    };
  }

  return {
    ok: true,
    data: validation.data,
  };
}
