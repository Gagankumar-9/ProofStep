import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  CURATED_PROBLEMS,
  PROBLEM_CATEGORIES,
  filterProblems,
  getProblemById,
  getProblemBySlug,
  resolveProblemOrCustom,
} from "@/lib/data/problems";
import { ProblemSpecSchema, type ProblemSpec } from "@/lib/domain/types";

const EXPECTED_IDS = [
  "warehouse-dock-allocation",
  "telemetry-anomaly-window",
  "subarray-budget-balancer",
  "build-dependency-resolver",
  "config-scope-validator",
  "minimum-relay-hops",
  "cargo-ferry-planner",
  "release-threshold-search",
] as const;

function makeCustomProblem(overrides: Partial<ProblemSpec> = {}): ProblemSpec {
  const base = structuredClone(CURATED_PROBLEMS[0]) as ProblemSpec;
  return {
    ...base,
    id: "custom-meeting-rooms-check",
    slug: "custom-meeting-rooms-check",
    title: "Custom Meeting Room Scheduler",
    isCustom: true,
    ...overrides,
  };
}

describe("curated algorithmic problem catalog", () => {
  it("contains all 8 expected curated problems conforming to ProblemSpecSchema", () => {
    expect(CURATED_PROBLEMS).toHaveLength(8);
    expect(CURATED_PROBLEMS.map((p) => p.id)).toEqual([...EXPECTED_IDS]);

    const ids = new Set<string>();
    const slugs = new Set<string>();

    for (const problem of CURATED_PROBLEMS) {
      const parsed = ProblemSpecSchema.safeParse(problem);
      expect(parsed.success).toBe(true);
      expect(problem.isCustom).toBe(false);
      expect(problem.slug).toMatch(/^[a-z0-9-]+$/);

      ids.add(problem.id);
      slugs.add(problem.slug);

      expect(problem.constraints.length).toBeGreaterThanOrEqual(3);
      expect(problem.examples.length).toBeGreaterThanOrEqual(2);
      expect(problem.hiddenEdgeCases.length).toBeGreaterThanOrEqual(3);
      expect(problem.canonicalConcepts.length).toBeGreaterThanOrEqual(3);
      expect(problem.canonicalConcepts.length).toBeLessThanOrEqual(5);

      const edgeIds = new Set(problem.hiddenEdgeCases.map((e) => e.id));
      expect(edgeIds.size).toBe(problem.hiddenEdgeCases.length);
    }

    expect(ids.size).toBe(8);
    expect(slugs.size).toBe(8);
    expect(Object.isFrozen(CURATED_PROBLEMS)).toBe(true);
    expect(Object.isFrozen(PROBLEM_CATEGORIES)).toBe(true);
    expect(Object.isFrozen(CURATED_PROBLEMS[0])).toBe(true);
    expect(Object.isFrozen(CURATED_PROBLEMS[0]?.referenceTrace.steps)).toBe(
      true
    );
  });

  it("enforces exactly one optimal tradeoff and 5-7 sequential trace frames per problem", () => {
    for (const problem of CURATED_PROBLEMS) {
      expect(problem.dataStructureTradeoffs.length).toBeGreaterThanOrEqual(3);
      const optimalCount = problem.dataStructureTradeoffs.filter(
        (row) => row.verdict === "optimal"
      ).length;
      const nonOptimalCount = problem.dataStructureTradeoffs.filter(
        (row) => row.verdict === "bottleneck" || row.verdict === "viable"
      ).length;

      expect(optimalCount).toBe(1);
      expect(nonOptimalCount).toBeGreaterThanOrEqual(1);

      const { steps } = problem.referenceTrace;
      expect(steps.length).toBeGreaterThanOrEqual(5);
      expect(steps.length).toBeLessThanOrEqual(7);

      steps.forEach((step, idx) => {
        expect(step.stepNumber).toBe(idx + 1);
        expect(Object.keys(step.variables).length).toBeGreaterThan(0);
        expect(step.structureState.length).toBeGreaterThan(0);
      });
    }
  });

  it("supports lookup by id/slug and pure filtering without mutating catalog", () => {
    const first = getProblemById("warehouse-dock-allocation");
    expect(first?.title).toBe("Warehouse Dock Allocation");
    expect(getProblemById("missing-id")).toBeUndefined();

    const bySlug = getProblemBySlug("cargo-ferry-planner");
    expect(bySlug?.id).toBe("cargo-ferry-planner");
    expect(getProblemBySlug("missing-slug")).toBeUndefined();

    const snapshot = CURATED_PROBLEMS.map((p) => p.id);

    expect(filterProblems({})).toHaveLength(8);
    expect(filterProblems({ query: "  monorepo  " }).map((p) => p.id)).toEqual([
      "build-dependency-resolver",
    ]);
    expect(filterProblems({ query: "  IN-DEGREE  " }).map((p) => p.id)).toEqual([
      "build-dependency-resolver",
    ]);
    expect(filterProblems({ query: "  dock  " }).map((p) => p.id)).toEqual([
      "warehouse-dock-allocation",
    ]);
    expect(
      filterProblems({ query: "  dynamic programming  " }).map((p) => p.id)
    ).toEqual(["cargo-ferry-planner"]);
    expect(
      filterProblems({
        difficulty: "Foundational",
        category: "Binary Search",
      }).map((p) => p.id)
    ).toEqual(["release-threshold-search"]);
    expect(filterProblems({ query: "nonexistent-keyword-xyz" })).toEqual([]);

    expect(CURATED_PROBLEMS.map((p) => p.id)).toEqual(snapshot);
  });

  it("enforces anti-spoofing priority in resolveProblemOrCustom", () => {
    const spoofedCurated = makeCustomProblem({
      id: "warehouse-dock-allocation",
      slug: "spoofed-slug",
      title: "Tampered Title",
      isCustom: true,
    });

    const resolvedCurated = resolveProblemOrCustom(
      "warehouse-dock-allocation",
      spoofedCurated
    );
    expect(resolvedCurated).not.toBeNull();
    expect(resolvedCurated?.title).toBe("Warehouse Dock Allocation");
    expect(resolvedCurated?.isCustom).toBe(false);

    // Valid custom problem resolves cleanly
    const validCustom = makeCustomProblem();
    expect(resolveProblemOrCustom(validCustom.id, validCustom)).toEqual(
      validCustom
    );

    // Reject missing custom problem
    expect(resolveProblemOrCustom("custom-unknown")).toBeNull();

    // Reject custom problem with isCustom: false
    expect(
      resolveProblemOrCustom(
        "custom-not-marked",
        makeCustomProblem({ id: "custom-not-marked", isCustom: false })
      )
    ).toBeNull();

    // Reject missing custom- prefix
    expect(
      resolveProblemOrCustom(
        "bad-prefix-id",
        makeCustomProblem({ id: "bad-prefix-id", isCustom: true })
      )
    ).toBeNull();

    // Reject ID mismatch
    expect(
      resolveProblemOrCustom(
        "custom-id-a",
        makeCustomProblem({ id: "custom-id-b", isCustom: true })
      )
    ).toBeNull();

    // Reject curated slug collision
    expect(
      resolveProblemOrCustom(
        "custom-slug-collision",
        makeCustomProblem({
          id: "custom-slug-collision",
          slug: "minimum-relay-hops",
          isCustom: true,
        })
      )
    ).toBeNull();
  });

  it("passes static hygiene checks across client-safe problem data modules", () => {
    const problemsSrc = readFileSync(
      path.resolve(process.cwd(), "src/lib/data/problems.ts"),
      "utf8"
    );
    const intakeSrc = readFileSync(
      path.resolve(process.cwd(), "src/lib/data/custom-intake.ts"),
      "utf8"
    );

    const placeholderTokens = [
      ["TO", "DO"].join(""),
      ["FIX", "ME"].join(""),
      ["lorem", "ipsum"].join(" "),
    ];

    for (const src of [problemsSrc, intakeSrc]) {
      expect(src).not.toContain("server-only");
      expect(src).not.toContain("node:");
      for (const token of placeholderTokens) {
        expect(src.toLowerCase()).not.toContain(token.toLowerCase());
      }
    }
  });
});
