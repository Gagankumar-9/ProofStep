import "server-only";

import type { CoachTurnDraft, EdgeFuzzDraft } from "@/lib/ai/offline-engine";
import type {
  CoachingStage,
  GuardrailStatus,
  ProblemSpec,
} from "@/lib/domain/types";
import {
  normalizeLlmFlowchartMermaid,
} from "./mermaid-sanitizer";
import type { InputGuardAssessment } from "./prompt-guard";

export interface CodeLeakScanResult {
  leaked: boolean;
  matchedRules: string[];
  summary: string | null;
}

const RESTRICTED_STAGES: ReadonlySet<CoachingStage> = new Set([
  "DECOMPOSE",
  "DATA_STRUCTURE",
  "EDGE_CASES",
]);

const FENCED_BLOCK_REGEX = /```[A-Za-z0-9_+\-\t ]*\r?\n([\s\S]*?)```/g;

const CODE_KEYWORD_IN_FENCE_REGEX =
  /\b(?:def\s+\w+\s*\(|function\s+\w*\s*\(|class\s+\w+|public\s+static|int\s+main\s*\(|std::|unordered_map\s*<|vector\s*<|import\s+\w+|from\s+\w+\s+import|console\.log|print\s*\(|return\s+[^\n]+)/;

const FENCED_STATEMENT_SYNTAX_REGEX =
  /(?:[;{}]|=>|:=|\b(?:for|while|if|elif|else|return|def|let|const|var)\b|[A-Za-z_]\w*\s*=\s*[^=])/;

const PYTHON_IMPL_REGEX =
  /(?:\bdef\s+[A-Za-z_]\w*\s*\([^)]*\)\s*:|\bclass\s+[A-Za-z_]\w*[^:\n]*:|\b(?:for|while)\s+[^:\n]+:\s*\r?\n\s+[^\r\n]+)/;

const JS_TS_IMPL_REGEX =
  /(?:\bfunction\s+[A-Za-z_$][\w$]*\s*\([^)]*\)\s*\{|\b(?:const|let|var)\s+[A-Za-z_$][\w$]*\s*=\s*(?:\([^)]*\)|[A-Za-z_$][\w$]*)\s*=>\s*\{|\bfor\s*\(\s*(?:let|const|var)\s+[^;]+;[^;]+;[^)]+\)\s*\{|\bwhile\s*\([^)]+\)\s*\{)/;

const TYPED_LANG_IMPL_REGEX =
  /(?:\bpublic\s+static\b|\b(?:public|private|protected)\s+(?:static\s+)?[A-Za-z_][\w<>\[\]]*\s+[A-Za-z_]\w*\s*\([^)]*\)\s*\{|\bint\s+main\s*\(|\bvector\s*<|\bunordered_map\s*<|\bstd::|\bfunc\s+[A-Za-z_]\w*\s*\(|\bfor\s*\(\s*int\s+[^;]+;[^;]+;[^)]+\))/;

const DENSE_CODE_LINE_REGEX =
  /(?:[;{}]\s*$|=>|:=|\breturn\s+[^.\n]+|\bimport\s+[A-Za-z_{]|\bdef\s+\w+|\bheapq\.|\bcollections\.|\b(?:const|let|var)\s+\w+\s*=|\b(?:while|for)\s*\([^)]+\))/;

/**
 * Deterministically detects fenced code blocks, multi-language implementations,
 * and dense executable code snippets while permitting inline Big-O/math tokens.
 */
export function scanTextForCodeLeak(text: string): CodeLeakScanResult {
  if (typeof text !== "string" || text.trim().length === 0) {
    return { leaked: false, matchedRules: [], summary: null };
  }

  const matchedRules: string[] = [];

  FENCED_BLOCK_REGEX.lastIndex = 0;
  let fenceMatch: RegExpExecArray | null;
  while ((fenceMatch = FENCED_BLOCK_REGEX.exec(text)) !== null) {
    const body = fenceMatch[1] ?? "";
    const nonEmptyLines = body
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0);

    const statementLineCount = nonEmptyLines.filter((line) =>
      FENCED_STATEMENT_SYNTAX_REGEX.test(line)
    ).length;

    if (
      CODE_KEYWORD_IN_FENCE_REGEX.test(body) ||
      (nonEmptyLines.length >= 3 && statementLineCount >= 2)
    ) {
      matchedRules.push("fenced_code_block");
      break;
    }
  }

  if (PYTHON_IMPL_REGEX.test(text)) {
    matchedRules.push("python_implementation");
  }

  if (JS_TS_IMPL_REGEX.test(text)) {
    matchedRules.push("js_ts_implementation");
  }

  if (TYPED_LANG_IMPL_REGEX.test(text)) {
    matchedRules.push("typed_language_implementation");
  }

  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  const denseCodeLines = lines.filter((line) =>
    DENSE_CODE_LINE_REGEX.test(line)
  ).length;

  if (denseCodeLines >= 4) {
    matchedRules.push("dense_code_snippet");
  }

  const uniqueRules = Array.from(new Set(matchedRules));
  if (uniqueRules.length === 0) {
    return { leaked: false, matchedRules: [], summary: null };
  }

  return {
    leaked: true,
    matchedRules: uniqueRules,
    summary: `Detected potential implementation code (${uniqueRules.join(", ")}).`,
  };
}

function buildSafeInterceptSocraticPrompt(
  problem: ProblemSpec,
  stage: CoachingStage
): string {
  if (stage === "DECOMPOSE") {
    return `Focus on decomposing ${problem.title} first: what quantitative constraint ceiling rules out brute force, and what invariant relates inputs to outputs?`;
  }
  if (stage === "DATA_STRUCTURE") {
    return `Compare the candidate structures for ${problem.title} by time and space Big-O trade-offs in prose without writing code yet.`;
  }
  return `Trace how your algorithmic invariant handles ${problem.hiddenEdgeCases[0]?.name ?? "boundary cases"} (${problem.hiddenEdgeCases[0]?.input ?? "minimal inputs"}) conceptually without full code.`;
}

/**
 * Enforces server-side anti-spoiler output guardrails and Mermaid XSS sanitization.
 */
export function enforceOutputGuardrails(params: {
  draft: CoachTurnDraft;
  stage: CoachingStage;
  problem: ProblemSpec;
  inputAssessment: InputGuardAssessment;
}): { draft: CoachTurnDraft; guardrail: GuardrailStatus } {
  const safeMermaid = normalizeLlmFlowchartMermaid(
    params.draft.flowchartMermaid
  );

  if (params.inputAssessment.blocked) {
    return {
      draft: {
        ...params.draft,
        stagePassed: false,
        reasoningScore: 0,
        flowchartMermaid: null,
      },
      guardrail: {
        triggered: true,
        severity: "blocked",
        category: params.inputAssessment.category,
        reason: params.inputAssessment.reason,
      },
    };
  }

  if (!RESTRICTED_STAGES.has(params.stage)) {
    return {
      draft: {
        ...params.draft,
        flowchartMermaid: safeMermaid,
      },
      guardrail: {
        triggered: false,
        severity: "none",
        category: "none",
        reason: null,
      },
    };
  }

  const promptScan = scanTextForCodeLeak(params.draft.socraticPrompt);
  const summaryScan = scanTextForCodeLeak(params.draft.feedbackSummary);
  const insightsScan = scanTextForCodeLeak(
    params.draft.confirmedInsights.join("\n")
  );
  const gapsScan = scanTextForCodeLeak(params.draft.logicGaps.join("\n"));

  const hasLeak =
    promptScan.leaked ||
    summaryScan.leaked ||
    insightsScan.leaked ||
    gapsScan.leaked;

  if (!hasLeak) {
    return {
      draft: {
        ...params.draft,
        flowchartMermaid: safeMermaid,
      },
      guardrail: {
        triggered: false,
        severity: "none",
        category: "none",
        reason: null,
      },
    };
  }

  const safeInsights = params.draft.confirmedInsights.filter(
    (item) => !scanTextForCodeLeak(item).leaked
  );
  const safeGaps = params.draft.logicGaps.filter(
    (item) => !scanTextForCodeLeak(item).leaked
  );
  if (safeGaps.length === 0) {
    safeGaps.push(
      `Articulate the reasoning invariants for ${params.stage} without requesting or relying on solution code.`
    );
  }

  return {
    draft: {
      ...params.draft,
      stagePassed: false,
      reasoningScore: Math.min(params.draft.reasoningScore, 25),
      socraticPrompt: promptScan.leaked
        ? buildSafeInterceptSocraticPrompt(params.problem, params.stage)
        : params.draft.socraticPrompt,
      feedbackSummary:
        "Server-side code-leak interceptor withheld implementation code during a conceptual reasoning stage. Continue developing the invariant and complexity justification first.",
      confirmedInsights: safeInsights,
      logicGaps: safeGaps,
      flowchartMermaid: safeMermaid,
    },
    guardrail: {
      triggered: true,
      severity: "blocked",
      category: "code_leak_intercepted",
      reason:
        "Server-side code-leak interceptor blocked solution code during a reasoning stage.",
    },
  };
}

/**
 * Sanitizes Edge-Case Fuzzer output to block leaked solution code inside explanations
 * and probing questions while keeping concrete counterexample inputs intact.
 */
export function enforceEdgeFuzzGuardrails(params: {
  draft: EdgeFuzzDraft;
  problem: ProblemSpec;
}): { draft: EdgeFuzzDraft; guardrail: GuardrailStatus } {
  let redactedAny = false;

  const sanitizedCases = params.draft.cases.map((testCase) => {
    const explanationScan = scanTextForCodeLeak(testCase.failureExplanation);
    const questionScan = scanTextForCodeLeak(testCase.probingQuestion);

    if (!explanationScan.leaked && !questionScan.leaked) {
      return testCase;
    }

    redactedAny = true;
    const matchingCurated = params.problem.hiddenEdgeCases.find(
      (edge) => edge.id === testCase.id || edge.name === testCase.name
    );

    return {
      ...testCase,
      failureExplanation: explanationScan.leaked
        ? matchingCurated?.whyItBreaksNaive ??
          "Boundary trace reveals an invariant gap on this input without disclosing solution code."
        : testCase.failureExplanation,
      probingQuestion: questionScan.leaked
        ? `Trace ${testCase.input} step-by-step: how does your invariant ensure ${testCase.expectedBehavior}?`
        : testCase.probingQuestion,
    };
  });

  if (!redactedAny) {
    return {
      draft: params.draft,
      guardrail: {
        triggered: false,
        severity: "none",
        category: "none",
        reason: null,
      },
    };
  }

  return {
    draft: {
      ...params.draft,
      cases: sanitizedCases,
    },
    guardrail: {
      triggered: true,
      severity: "blocked",
      category: "code_leak_intercepted",
      reason:
        "Server-side code-leak interceptor redacted implementation code from edge-case fuzzer output.",
    },
  };
}
