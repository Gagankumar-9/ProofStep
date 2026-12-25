import { computeMasteryRubric } from "@/lib/domain/state-machine";
import {
  COACHING_STAGES,
  type CoachingStage,
  type EdgeFuzzResponse,
  type ProblemSpec,
  type SessionProgress,
} from "@/lib/domain/types";
import { sanitizeMermaidDiagram } from "@/lib/security/mermaid-sanitizer";
import { computeFuzzSummaryMetrics } from "@/lib/studio/edge-fuzz-helpers";
import { sortTradeoffsForMatrix } from "@/lib/studio/trace-helpers";

const STAGE_DISPLAY_LABELS: Record<CoachingStage, string> = {
  DECOMPOSE: "01 Constraint Decomposition",
  DATA_STRUCTURE: "02 Data Structure & Strategy",
  EDGE_CASES: "03 Edge-Case & Pseudocode",
  SYNTHESIS: "04 Guided Logic Synthesis",
};

/**
 * Generates a traversal-safe lowercase Markdown filename for study dossier exports.
 */
export function buildDossierFilename(slug: string, dateIso?: string): string {
  const cleanSlug = slug
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "");

  const safeSlug = cleanSlug.length > 0 ? cleanSlug.slice(0, 80) : "problem";

  let dateSegment: string;
  if (dateIso && /^\d{4}-\d{2}-\d{2}/.test(dateIso) && !Number.isNaN(Date.parse(dateIso))) {
    dateSegment = dateIso.slice(0, 10);
  } else {
    dateSegment = new Date().toISOString().slice(0, 10);
  }

  return `proofstep-${safeSlug}-${dateSegment}.md`;
}

export function escapeMarkdownTableCell(value: string): string {
  return value
    .replace(/\r?\n/g, " ")
    .replace(/\|/g, "\\|")
    .replace(/\s+/g, " ")
    .trim();
}

function deduplicateNonEmpty(items: readonly string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of items) {
    const trimmed = item.trim();
    if (trimmed.length > 0 && !seen.has(trimmed)) {
      seen.add(trimmed);
      result.push(trimmed);
    }
  }
  return result;
}

export interface StudyDossierParams {
  problem: ProblemSpec;
  progress: SessionProgress;
  confirmedInsights: string[];
  logicGapsResolved: string[];
  selectedDataStructure?: string;
  pseudocodeDraft?: string;
  claimedInvariant?: string;
  edgeFuzzResult?: EdgeFuzzResponse | null;
  flowchartMermaid?: string | null;
  exportedAtIso?: string;
}

/**
 * Builds an anti-spoiler Markdown study dossier strictly honoring stage gates:
 * - Problem data structure tradeoffs appear only after DATA_STRUCTURE completes.
 * - Reference trace summary appears only after SYNTHESIS unlocks.
 * - Unrun hiddenEdgeCases are never emitted; only live edgeFuzzResult cases appear.
 */
export function buildStudyDossierMarkdown(params: StudyDossierParams): string {
  const {
    problem,
    progress,
    confirmedInsights,
    logicGapsResolved,
    selectedDataStructure,
    pseudocodeDraft,
    claimedInvariant,
    edgeFuzzResult,
    flowchartMermaid,
    exportedAtIso,
  } = params;

  const timestamp = exportedAtIso ?? new Date().toISOString();
  const rubric = computeMasteryRubric(progress.rubricScores);
  const stage2Completed = progress.completedStages.includes("DATA_STRUCTURE");
  const stage4Unlocked = progress.unlockedStages.includes("SYNTHESIS");

  const lines: string[] = [];

  // 1. Header
  lines.push(`# ProofStep Study Dossier: ${problem.title}`);
  lines.push("");
  lines.push(`- **Problem ID:** \`${problem.id}\``);
  lines.push(`- **Category:** ${problem.category}`);
  lines.push(`- **Difficulty:** ${problem.difficulty}`);
  lines.push(`- **Exported At:** ${timestamp}`);
  lines.push(
    `- **Weighted Mastery:** ${rubric.weightedTotal}/100 (${rubric.tier})`
  );
  lines.push(
    `- **Stages Verified:** ${progress.completedStages.length} / ${COACHING_STAGES.length}`
  );
  lines.push("");

  // 2. 4-Axis Rubric Breakdown & Stage Checkpoints
  lines.push("## Mastery Rubric & Stage Checkpoints");
  lines.push("");
  lines.push("| Dimension | Weight | Score | Weighted Contribution |");
  lines.push("| --- | --- | --- | --- |");
  for (const axis of rubric.breakdown) {
    const pct = `${Math.round(axis.weight * 100)}%`;
    lines.push(
      `| ${escapeMarkdownTableCell(axis.label)} | ${pct} | ${axis.score}/100 | ${axis.weightedContribution.toFixed(2)} |`
    );
  }
  lines.push("");

  lines.push("### Stage Best Scores");
  lines.push("");
  for (const stage of COACHING_STAGES) {
    const best = progress.stageBestScores[stage];
    const status = progress.completedStages.includes(stage)
      ? "Verified"
      : progress.unlockedStages.includes(stage)
        ? "In Progress"
        : "Locked";
    lines.push(
      `- **${STAGE_DISPLAY_LABELS[stage]}:** ${
        best !== undefined ? `${best}/100` : "—"
      } (${status})`
    );
  }
  lines.push(
    `- **Guardrail Integrity:** ${
      progress.guardrailEventsCount === 0
        ? "Anti-Spoiler Verified (0 shortcuts taken)"
        : `${progress.guardrailEventsCount} guardrail interception(s) enforced`
    }`
  );
  lines.push("");

  // 3. Problem Constraints & Pedagogical Goal
  lines.push("## Problem Constraints & Pedagogical Goal");
  lines.push("");
  lines.push(`**Pedagogical Goal:** ${problem.pedagogicalGoal}`);
  lines.push("");
  lines.push("**Constraints:**");
  for (const constraint of problem.constraints) {
    lines.push(`- ${constraint}`);
  }
  lines.push("");

  // 4. Verified Reasoning Insights
  lines.push("## Verified Reasoning Insights");
  lines.push("");
  const uniqueInsights = deduplicateNonEmpty(confirmedInsights);
  if (uniqueInsights.length === 0) {
    lines.push("- No verified insights recorded yet.");
  } else {
    for (const insight of uniqueInsights) {
      lines.push(`- ${insight}`);
    }
  }

  const uniqueGaps = deduplicateNonEmpty(logicGapsResolved);
  if (uniqueGaps.length > 0) {
    lines.push("");
    lines.push("### Logic Focus Areas Examined");
    lines.push("");
    for (const gap of uniqueGaps) {
      lines.push(`- ${gap}`);
    }
  }
  lines.push("");

  // 5. Chosen Strategy & Gated Complexity Trade-Offs
  lines.push("## Strategy & Complexity Trade-Offs");
  lines.push("");
  if (selectedDataStructure && selectedDataStructure.trim().length > 0) {
    lines.push(
      `- **Selected Data Structure / Strategy:** ${selectedDataStructure.trim()}`
    );
    lines.push("");
  }

  if (stage2Completed) {
    const sortedTradeoffs = sortTradeoffsForMatrix(
      problem.dataStructureTradeoffs
    );
    lines.push("| Structure / Approach | Time | Space | Verdict | Reasoning |");
    lines.push("| --- | --- | --- | --- | --- |");
    for (const row of sortedTradeoffs) {
      lines.push(
        `| ${escapeMarkdownTableCell(row.structure)} | \`${escapeMarkdownTableCell(row.timeComplexity)}\` | \`${escapeMarkdownTableCell(row.spaceComplexity)}\` | ${row.verdict} | ${escapeMarkdownTableCell(row.reasoning)} |`
      );
    }
  } else {
    lines.push(
      "> Stage 02 (Data Structure) is not yet completed; verified complexity trade-off analysis remains locked."
    );
  }
  lines.push("");

  // 6. Pseudocode, Loop Invariant & Edge-Case Fuzz Report (never leaking unrun hiddenEdgeCases)
  lines.push("## Pseudocode, Invariant & Edge-Case Verification");
  lines.push("");
  if (claimedInvariant && claimedInvariant.trim().length > 0) {
    lines.push(`**Claimed Invariant:** ${claimedInvariant.trim()}`);
    lines.push("");
  }
  if (pseudocodeDraft && pseudocodeDraft.trim().length > 0) {
    lines.push("````text");
    lines.push(pseudocodeDraft.trim());
    lines.push("````");
    lines.push("");
  }

  if (edgeFuzzResult) {
    const metrics = computeFuzzSummaryMetrics(edgeFuzzResult);
    lines.push(
      `**Edge-Case Fuzz Verdict:** ${metrics.verdictLabel} (${metrics.passCount}/${metrics.totalCount} passed · ${metrics.passRatePercent}%)`
    );
    lines.push("");
    if (edgeFuzzResult.cases.length > 0) {
      lines.push("| Case | Outcome | Input | Expected Behavior | Diagnosis |");
      lines.push("| --- | --- | --- | --- | --- |");
      for (const item of edgeFuzzResult.cases) {
        lines.push(
          `| ${escapeMarkdownTableCell(item.name)} | ${item.predictedOutcome} | \`${escapeMarkdownTableCell(item.input)}\` | ${escapeMarkdownTableCell(item.expectedBehavior)} | ${escapeMarkdownTableCell(item.failureExplanation || "Passed")} |`
        );
      }
      lines.push("");
    }
  } else {
    lines.push(
      "_No edge-case fuzzer run recorded for this session yet._"
    );
    lines.push("");
  }

  // 7. Sanitized Logic Flowchart
  const safeMermaid = sanitizeMermaidDiagram(flowchartMermaid);
  if (safeMermaid) {
    lines.push("## Logic Flowchart");
    lines.push("");
    lines.push("```mermaid");
    lines.push(safeMermaid);
    lines.push("```");
    lines.push("");
  }

  // 8. Gated Reference Trace Takeaway
  if (stage4Unlocked) {
    lines.push("## Reference Execution Trace Summary");
    lines.push("");
    lines.push(`**Trace Input:** \`${problem.referenceTrace.inputLabel}\``);
    lines.push("");
    for (const step of problem.referenceTrace.steps) {
      lines.push(
        `${step.stepNumber}. **${step.title}** (\`${step.lineFocus}\`) — ${step.note}`
      );
    }
    lines.push("");
  }

  return lines.join("\n");
}
