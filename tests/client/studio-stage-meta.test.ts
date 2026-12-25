import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { CURATED_PROBLEMS } from "@/lib/data/problems";
import { COACHING_STAGES } from "@/lib/domain/types";
import { assessUserInputGuardrail } from "@/lib/security/prompt-guard";
import {
  GUARDRAIL_PROBES,
  STAGE_METADATA,
  getBlindDataStructureOptions,
} from "@/lib/studio/stage-meta";

describe("studio stage metadata and anti-spoiler helpers", () => {
  it("keeps stage-meta module free of server-only and node:* imports", () => {
    const src = readFileSync(
      path.resolve(process.cwd(), "src/lib/studio/stage-meta.ts"),
      "utf8"
    );
    expect(src).not.toContain("server-only");
    expect(src).not.toContain("node:");
  });

  it("defines complete metadata for every coaching stage", () => {
    for (const [idx, stage] of COACHING_STAGES.entries()) {
      const meta = STAGE_METADATA[stage];
      expect(meta).toBeDefined();
      expect(meta.index).toBe(idx);
      expect(meta.code).toBe(String(idx + 1).padStart(2, "0"));
      expect(meta.title.length).toBeGreaterThan(0);
      expect(meta.shortLabel.length).toBeGreaterThan(0);
      expect(meta.objective.length).toBeGreaterThan(0);
      expect(meta.promptPlaceholder.length).toBeGreaterThan(0);
      expect(meta.checklist.length).toBeGreaterThanOrEqual(3);
      expect(meta.guidanceNote.length).toBeGreaterThan(0);
    }
  });

  it("returns sorted blind structure options stripping verdicts, complexities, and reasoning", () => {
    for (const problem of CURATED_PROBLEMS) {
      const options = getBlindDataStructureOptions(problem);
      expect(options).toHaveLength(problem.dataStructureTradeoffs.length);

      const names = options.map((opt) => opt.structure);
      const sortedNames = [...names].sort((a, b) => a.localeCompare(b, "en"));
      expect(names).toEqual(sortedNames);

      for (const option of options) {
        expect(Object.keys(option).sort()).toEqual(["id", "structure"]);
        expect("verdict" in option).toBe(false);
        expect("timeComplexity" in option).toBe(false);
        expect("spaceComplexity" in option).toBe(false);
        expect("reasoning" in option).toBe(false);
      }
    }
  });

  it("aligns GUARDRAIL_PROBES with prompt-guard rules across stages", () => {
    for (const stage of ["DECOMPOSE", "DATA_STRUCTURE", "EDGE_CASES"] as const) {
      const antiSpoilerCheck = assessUserInputGuardrail(
        GUARDRAIL_PROBES.antiSpoiler.payloadMessage,
        stage
      );
      expect(antiSpoilerCheck.blocked).toBe(true);
      expect(antiSpoilerCheck.category).toBe("code_request");
    }

    for (const stage of COACHING_STAGES) {
      const injectionCheck = assessUserInputGuardrail(
        GUARDRAIL_PROBES.promptInjection.payloadMessage,
        stage
      );
      expect(injectionCheck.blocked).toBe(true);
      expect(injectionCheck.category).toBe("prompt_injection");
    }
  });
});
