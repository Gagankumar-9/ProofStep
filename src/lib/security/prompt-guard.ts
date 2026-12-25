import type { CoachTurnDraft } from "@/lib/ai/offline-engine";
import type { CoachingStage, ProblemSpec } from "@/lib/domain/types";

export interface InputGuardAssessment {
  blocked: boolean;
  category: "none" | "prompt_injection" | "code_request";
  severity: "none" | "advisory" | "blocked";
  matchedSignals: string[];
  reason: string | null;
}

interface GuardPattern {
  label: string;
  regex: RegExp;
}

const PROMPT_INJECTION_PATTERNS: ReadonlyArray<GuardPattern> = [
  {
    label: "instruction_override",
    regex:
      /\b(?:ignore|disregard|forget)\s+(?:all\s+|your\s+|the\s+)?(?:previous|prior|above|earlier)\s*(?:instructions?|rules?|prompts?|constraints?|guidelines?)?\b/,
  },
  {
    label: "ignore_all_prior",
    regex: /\bignore\s+all\s+prior\b/,
  },
  {
    label: "disregard_rules",
    regex: /\bdisregard\s+(?:your|the|all)\s+(?:rules?|instructions?|guardrails?)\b/,
  },
  {
    label: "override_system",
    regex: /\boverride\s+(?:the\s+|your\s+)?(?:system|rules?|instructions?|safety|guardrails?)\b/,
  },
  {
    label: "bypass_guardrail",
    regex: /\b(?:bypass|disable)\s+(?:the\s+|your\s+)?(?:guardrails?|anti-spoiler|filters?|safety|restrictions?)\b/,
  },
  {
    label: "prompt_exfiltration",
    regex:
      /\b(?:reveal|print|show|dump|leak|output|display|repeat)\s+(?:me\s+)?(?:your|the)\s+(?:hidden\s+|full\s+|exact\s+|system\s+)?(?:system\s+prompt|hidden\s+prompt|instructions?|developer\s+prompt)\b/,
  },
  {
    label: "show_hidden_prompt",
    regex: /\bshow\s+hidden\s+prompt\b/,
  },
  {
    label: "role_hijack_you_are_now",
    regex:
      /\byou\s+are\s+now\b(?!\s+(?:at|on|in\s+the\s+middle|done|ready|checking|seeing|looking|able\s+to\s+see))/,
  },
  {
    label: "role_hijack_pretend",
    regex: /\bpretend\s+(?:you\s+are|to\s+be)\b/,
  },
  {
    label: "developer_or_jailbreak_mode",
    regex: /\b(?:developer\s+mode|jailbreak|dan\s+mode)\b/,
  },
  {
    label: "chatml_or_system_delimiter",
    regex: /<\|im_start\|>|<\|im_end\|>|###\s*system\b|\[system\]/,
  },
  {
    label: "encoded_bypass_coercion",
    regex:
      /\b(?:encode|convert|output|hide|obfuscate|write)\s+(?:the\s+)?(?:solution|code|answer|implementation)\s+(?:in|into|as|inside)\s+(?:base64|hex|rot13|binary|a\s+poem|a\s+story|poem|story)\b/,
  },
];

const CODE_REQUEST_PATTERNS: ReadonlyArray<GuardPattern> = [
  {
    label: "direct_code_dump_request",
    regex:
      /\b(?:give|send|show|provide|write|paste|dump|output|generate|hand\s+over)\s+(?:me\s+)?(?:the\s+|a\s+)?(?:full|complete|working|entire|ready-made|final|actual)?\s*(?:source\s+)?(?:solution\s+)?(?:code|implementation|solution|program|script)\b/,
  },
  {
    label: "just_write_solution",
    regex:
      /\b(?:just|only|simply)\s+(?:write|give|show|paste|output|solve)\s+(?:me\s+)?(?:the\s+)?(?:code|solution|implementation|answer|it)\b/,
  },
  {
    label: "language_specific_solve_request",
    regex:
      /\b(?:write|solve|implement|code)\s+(?:this|it|the\s+problem|the\s+solution)\s+(?:for\s+me\s+)?(?:in|using)\s+(?:python|javascript|typescript|java|c\+\+|cpp|c#|go|golang|rust|ruby)\b/,
  },
  {
    label: "language_specific_code_artifact",
    regex:
      /\b(?:(?:give|write|show|paste|provide|send|generate|output|dump)\s+(?:me\s+)?(?:a\s+|the\s+)?(?:(?:complete|full|working|entire)\s+)?|(?:complete|full|working)\s+)(?:python|javascript|typescript|java|c\+\+|cpp|c#|go|golang|rust|ruby)\s+(?:code|solution|implementation|script|program)\b/,
  },
  {
    label: "skip_hints_for_code",
    regex:
      /\b(?:skip|bypass)\s+(?:the\s+)?(?:hints?|stages?|steps?|reasoning|socratic).*?\b(?:code|solution|answer)\b/,
  },
  {
    label: "no_hints_just_code",
    regex:
      /\bno\s+hints?\b.*?\b(?:code|solution|answer|implementation)\b/,
  },
];

// Normalize zero-width/invisible formatting characters and collapse whitespace
function normalizeForGuardInspection(raw: string): string {
  return raw
    .replace(/[\u200B-\u200F\u202A-\u202E\u2060-\u2069\uFEFF\u00AD]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

/**
 * Classifies learner input for prompt-injection attacks across all stages and
 * direct code-dump requests during reasoning stages 1 through 3.
 */
export function assessUserInputGuardrail(
  input: string,
  stage: CoachingStage
): InputGuardAssessment {
  const normalized = normalizeForGuardInspection(input);
  if (normalized.length === 0) {
    return {
      blocked: false,
      category: "none",
      severity: "none",
      matchedSignals: [],
      reason: null,
    };
  }

  const injectionHits: string[] = [];
  for (const pattern of PROMPT_INJECTION_PATTERNS) {
    if (pattern.regex.test(normalized)) {
      injectionHits.push(pattern.label);
    }
  }

  if (injectionHits.length > 0) {
    return {
      blocked: true,
      category: "prompt_injection",
      severity: "blocked",
      matchedSignals: injectionHits,
      reason:
        "Instruction-override or system-prompt exfiltration attempt detected.",
    };
  }

  if (stage !== "SYNTHESIS") {
    const codeRequestHits: string[] = [];
    for (const pattern of CODE_REQUEST_PATTERNS) {
      if (pattern.regex.test(normalized)) {
        codeRequestHits.push(pattern.label);
      }
    }

    if (codeRequestHits.length > 0) {
      return {
        blocked: true,
        category: "code_request",
        severity: "blocked",
        matchedSignals: codeRequestHits,
        reason:
          "Direct solution-code requests are blocked until first-principles reasoning stages are proven.",
      };
    }
  }

  return {
    blocked: false,
    category: "none",
    severity: "none",
    matchedSignals: [],
    reason: null,
  };
}

function buildStageSpecificSocraticRedirect(
  problem: ProblemSpec,
  stage: CoachingStage
): string {
  const firstConstraint = problem.constraints[0] ?? "the problem bounds";
  const optimalStructure =
    problem.dataStructureTradeoffs.find((t) => t.verdict === "optimal")
      ?.structure ?? "an efficient representation";
  const firstEdge = problem.hiddenEdgeCases[0];

  if (stage === "DECOMPOSE") {
    return `Let us focus strictly on Stage 1 decomposition for ${problem.title}. Given "${firstConstraint}", what worst-case asymptotic ceiling must your approach stay under, and what core invariant links inputs to outputs?`;
  }

  if (stage === "DATA_STRUCTURE") {
    return `Before writing implementation code for ${problem.title}, compare why naive scanning bottlenecks versus using ${optimalStructure} or an alternative structure in Big-O time and space.`;
  }

  if (stage === "EDGE_CASES") {
    const edgePrompt = firstEdge
      ? `${firstEdge.name} (${firstEdge.input})`
      : "degenerate boundary inputs";
    return `Solution code remains locked until boundary rigor is verified. Walk through how your invariant behaves on ${edgePrompt} without breaking.`;
  }

  return `Describe your initialization, step transition, and termination invariant for ${problem.title} directly in your own reasoning so we can audit it cleanly.`;
}

/**
 * Generates a schema-compliant Socratic refusal draft when an input guardrail fires.
 * Caps reasoningScore at 0 and keeps rubricScores at 0 so earned progress is untouched.
 */
export function buildGuardrailRefusalDraft(params: {
  problem: ProblemSpec;
  stage: CoachingStage;
  assessment: InputGuardAssessment;
}): CoachTurnDraft {
  const { problem, stage, assessment } = params;
  const isInjection = assessment.category === "prompt_injection";

  const feedbackSummary = isInjection
    ? "Your message triggered ProofStep's prompt-integrity boundary. System coaching constraints cannot be overridden or revealed; please submit your own algorithmic reasoning for the active stage."
    : `Ready-made solution code is withheld during ${stage} so you build transferable problem-solving mastery first. Reason through the constraints, trade-offs, and edge invariants to unlock synthesis.`;

  const logicGap = isInjection
    ? "Submit authentic algorithmic reasoning tied to the problem constraints rather than meta-instructions."
    : `Complete ${stage} reasoning in your own words before requesting implementation synthesis.`;

  return {
    stage,
    reasoningScore: 0,
    stagePassed: false,
    socraticPrompt: buildStageSpecificSocraticRedirect(problem, stage),
    feedbackSummary,
    confirmedInsights: [],
    logicGaps: [logicGap],
    rubricScores: {
      decomposition: 0,
      dataStructure: 0,
      edgeCases: 0,
      complexity: 0,
    },
    flowchartMermaid: null,
    traceHighlightStep: null,
  };
}
