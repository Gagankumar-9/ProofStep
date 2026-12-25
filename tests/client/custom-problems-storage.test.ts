import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { CURATED_PROBLEMS } from "@/lib/data/problems";
import type { ProblemSpec } from "@/lib/domain/types";
import {
  CUSTOM_PROBLEMS_STORAGE_KEY,
  MAX_SAVED_CUSTOM_PROBLEMS,
  deleteCustomProblem,
  getCustomProblemBySlug,
  loadCustomProblems,
  saveCustomProblem,
  type StoredCustomProblem,
} from "@/lib/storage/custom-problems";

function createMemoryStorage(options?: {
  throwOnSetOnce?: boolean;
}): Storage {
  const map = new Map<string, string>();
  let shouldThrowOnce = options?.throwOnSetOnce ?? false;

  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      return map.get(key) ?? null;
    },
    key(index: number) {
      return Array.from(map.keys())[index] ?? null;
    },
    removeItem(key: string) {
      map.delete(key);
    },
    setItem(key: string, value: string) {
      if (shouldThrowOnce) {
        shouldThrowOnce = false;
        throw new Error("QuotaExceededError");
      }
      map.set(key, value);
    },
  };
}

function makeRecord(index: number): StoredCustomProblem {
  const template = structuredClone(CURATED_PROBLEMS[0]) as ProblemSpec;
  const slug = `custom-problem-${index}`;
  return {
    problem: {
      ...template,
      id: slug,
      slug,
      title: `Custom Problem ${index}`,
      isCustom: true,
    },
    initialStageToken: `token.${index}`,
    createdAt: `2026-12-23T10:00:${String(index % 60).padStart(2, "0")}Z`,
  };
}

describe("custom-problems localStorage helper", () => {
  it("keeps client helpers free of server-only and node:* imports", () => {
    for (const relPath of [
      "src/lib/storage/custom-problems.ts",
      "src/lib/http/client.ts",
    ]) {
      const src = readFileSync(path.resolve(process.cwd(), relPath), "utf8");
      expect(src).not.toContain("server-only");
      expect(src).not.toContain("node:");
    }
  });

  it("saves, loads, looks up by slug, and deletes custom records safely", () => {
    const storage = createMemoryStorage();
    const rec1 = makeRecord(1);
    const rec2 = makeRecord(2);

    saveCustomProblem(rec1, storage);
    saveCustomProblem(rec2, storage);

    const loaded = loadCustomProblems(storage);
    expect(loaded).toHaveLength(2);
    expect(loaded[0]?.problem.slug).toBe("custom-problem-2");
    expect(loaded[1]?.problem.slug).toBe("custom-problem-1");

    expect(getCustomProblemBySlug("custom-problem-1", storage)).toEqual(rec1);
    expect(getCustomProblemBySlug("missing", storage)).toBeUndefined();

    const remaining = deleteCustomProblem("custom-problem-2", storage);
    expect(remaining).toHaveLength(1);
    expect(remaining[0]?.problem.slug).toBe("custom-problem-1");
  });

  it("enforces the 12-item capacity cap by evicting oldest entries", () => {
    expect(MAX_SAVED_CUSTOM_PROBLEMS).toBe(12);
    const storage = createMemoryStorage();

    for (let i = 1; i <= 14; i += 1) {
      saveCustomProblem(makeRecord(i), storage);
    }

    const loaded = loadCustomProblems(storage);
    expect(loaded).toHaveLength(12);
    expect(loaded[0]?.problem.slug).toBe("custom-problem-14");
    expect(loaded[11]?.problem.slug).toBe("custom-problem-3");
    expect(getCustomProblemBySlug("custom-problem-1", storage)).toBeUndefined();
    expect(getCustomProblemBySlug("custom-problem-2", storage)).toBeUndefined();
  });

  it("recovers cleanly from corrupt JSON, invalid schema entries, and quota errors", () => {
    const storage = createMemoryStorage();
    storage.setItem(CUSTOM_PROBLEMS_STORAGE_KEY, "{not valid json");
    expect(loadCustomProblems(storage)).toEqual([]);

    const validRec = makeRecord(10);
    const invalidNotCustom = {
      ...makeRecord(11),
      problem: {
        ...makeRecord(11).problem,
        isCustom: false,
      },
    };
    storage.setItem(
      CUSTOM_PROBLEMS_STORAGE_KEY,
      JSON.stringify([validRec, { corrupt: true }, invalidNotCustom])
    );

    const filtered = loadCustomProblems(storage);
    expect(filtered).toEqual([validRec]);

    const quotaStorage = createMemoryStorage({ throwOnSetOnce: true });
    const afterQuotaSave = saveCustomProblem(makeRecord(20), quotaStorage);
    expect(afterQuotaSave).toHaveLength(1);
  });

  it("degrades safely in SSR environments where window is undefined", () => {
    expect(typeof window).toBe("undefined");
    expect(loadCustomProblems()).toEqual([]);
    expect(getCustomProblemBySlug("custom-problem-1")).toBeUndefined();
    expect(saveCustomProblem(makeRecord(1))).toEqual([makeRecord(1)]);
    expect(deleteCustomProblem("custom-problem-1")).toEqual([]);
  });
});
