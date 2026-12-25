import "server-only";

import { randomUUID } from "node:crypto";
import { z } from "zod";
import { generateStructuredResponse } from "@/lib/ai/gateway";
import {
  CoachTurnDraftSchema,
  EdgeFuzzDraftSchema,
  buildOfflineCoachDraft,
  buildOfflineCustomIntakeDraft,
  buildOfflineEdgeFuzzDraft,
} from "@/lib/ai/offline-engine";
import {
  buildCoachPrompts,
  buildCustomIntakePrompts,
  buildEdgeFuzzPrompts,
} from "@/lib/ai/prompts";
import {
  buildCustomProblemId,
  normalizeCustomProblemDraft,
} from "@/lib/data/custom-intake";
import { CURATED_PROBLEMS, resolveProblemOrCustom } from "@/lib/data/problems";
import {
  STAGE_PASS_THRESHOLD,
  getNextStage,
  isValidUnlockedPrefix,
  sanitizeUserInput,
} from "@/lib/domain/state-machine";
import {
  CoachTurnRequestSchema,
  CoachTurnResponseSchema,
  CustomIntakeRequestSchema,
  CustomIntakeResponseSchema,
  EdgeFuzzRequestSchema,
  EdgeFuzzResponseSchema,
  type CoachingStage,
} from "@/lib/domain/types";
import { getActiveProviderStatus, type ServerEnv } from "@/lib/env";
import {
  DEFAULT_MAX_BODY_BYTES,
  apiErrorResponse,
  enforceRouteRateLimit,
  formatZodIssues,
  jsonResponse,
  readBoundedJsonBody,
} from "@/lib/http/api-helpers";
import {
  enforceEdgeFuzzGuardrails,
  enforceOutputGuardrails,
} from "@/lib/security/code-leak-scanner";
import {
  assessUserInputGuardrail,
  buildGuardrailRefusalDraft,
} from "@/lib/security/prompt-guard";
import type { SlidingWindowRateLimiter } from "@/lib/security/rate-limit";
import {
  assertStageAuthorized,
  issueStageToken,
} from "@/lib/security/stage-token";

const EDGE_FUZZ_MAX_BODY_BYTES = 48 * 1024;
const CUSTOM_INTAKE_MAX_BODY_BYTES = 32 * 1024;

export interface RouteHandlerDeps {
  rateLimiter?: SlidingWindowRateLimiter;
  envOverride?: ServerEnv;
  fetchImpl?: typeof fetch;
  secretOverride?: string;
  nowEpochSec?: number;
}

function toEnvRecord(env: ServerEnv): Record<string, string | undefined> {
  return {
    NODE_ENV: env.NODE_ENV,
    AI_PROVIDER: env.AI_PROVIDER,
    ADAPTION_API_KEY: env.ADAPTION_API_KEY,
    ADAPTION_BASE_URL: env.ADAPTION_BASE_URL,
    ADAPTION_MODEL: env.ADAPTION_MODEL,
    GEMINI_API_KEY: env.GEMINI_API_KEY,
    GEMINI_MODEL: env.GEMINI_MODEL,
    STAGE_TOKEN_SECRET: env.STAGE_TOKEN_SECRET,
    RATE_LIMIT_MAX_REQUESTS: String(env.RATE_LIMIT_MAX_REQUESTS),
    RATE_LIMIT_WINDOW_MS: String(env.RATE_LIMIT_WINDOW_MS),
  };
}

export function handleHealthRequest(
  deps?: Pick<RouteHandlerDeps, "envOverride">
): Response {
  const providerStatus = getActiveProviderStatus(
    deps?.envOverride ? toEnvRecord(deps.envOverride) : process.env
  );

  return jsonResponse(
    {
      status: "ok",
      timestamp: new Date().toISOString(),
      providerStatus,
      curatedProblemCount: CURATED_PROBLEMS.length,
    },
    { status: 200 }
  );
}

export async function handleCoachRequest(
  req: Request,
  deps?: RouteHandlerDeps
): Promise<Response> {
  const rateCheck = enforceRouteRateLimit(req, deps?.rateLimiter);
  if (!rateCheck.allowed) {
    return rateCheck.response;
  }
  const rateLimit = rateCheck.result;

  try {
    const startedAt = Date.now();
    const bodyRead = await readBoundedJsonBody(req, DEFAULT_MAX_BODY_BYTES);
    if (!bodyRead.ok) {
      return apiErrorResponse({
        status: bodyRead.status,
        code: bodyRead.code,
        message: bodyRead.message,
        rateLimit,
      });
    }

    const parsed = CoachTurnRequestSchema.safeParse(bodyRead.data);
    if (!parsed.success) {
      return apiErrorResponse({
        status: 400,
        code: "validation_error",
        message: "Invalid coaching turn request.",
        details: formatZodIssues(parsed.error.issues),
        rateLimit,
      });
    }

    const data = parsed.data;
    const sanitizedUserMessage = sanitizeUserInput(data.userMessage, 4000).cleaned;
    if (sanitizedUserMessage.length === 0) {
      return apiErrorResponse({
        status: 400,
        code: "validation_error",
        message: "User message must not be empty after sanitization.",
        rateLimit,
      });
    }

    const sanitizedPseudocode =
      data.pseudocodeDraft !== undefined
        ? sanitizeUserInput(data.pseudocodeDraft, 4000).cleaned
        : undefined;

    const sanitizedStructure =
      data.selectedDataStructure !== undefined
        ? sanitizeUserInput(data.selectedDataStructure, 120).cleaned
        : undefined;

    const sanitizedHistory = data.conversationHistory
      .map((msg) => ({
        ...msg,
        content: sanitizeUserInput(msg.content, 8000).cleaned,
      }))
      .filter((msg) => msg.content.length > 0);

    const problem = resolveProblemOrCustom(data.problemId, data.customProblem);
    if (!problem) {
      return apiErrorResponse({
        status: 404,
        code: "problem_not_found",
        message: "Requested problem could not be resolved.",
        rateLimit,
      });
    }

    const auth = assertStageAuthorized({
      targetStage: data.stage,
      stageToken: data.stageToken,
      problemId: problem.id,
      secretOverride: deps?.secretOverride ?? deps?.envOverride?.STAGE_TOKEN_SECRET,
      nowEpochSec: deps?.nowEpochSec,
    });

    if (!auth.authorized) {
      return apiErrorResponse({
        status: 403,
        code: "stage_locked",
        message:
          "Requested stage is locked until prerequisite reasoning stages pass.",
        guardrail: {
          triggered: true,
          severity: "blocked",
          category: "stage_skip_attempt",
          reason: "Complete the previous reasoning stages before advancing.",
        },
        rateLimit,
      });
    }

    let inputAssessment = assessUserInputGuardrail(
      sanitizedUserMessage,
      data.stage
    );
    if (!inputAssessment.blocked && sanitizedPseudocode) {
      const pseudoCheck = assessUserInputGuardrail(
        sanitizedPseudocode,
        "SYNTHESIS"
      );
      if (pseudoCheck.blocked) {
        inputAssessment = pseudoCheck;
      }
    }
    if (!inputAssessment.blocked && sanitizedStructure) {
      const structureCheck = assessUserInputGuardrail(
        sanitizedStructure,
        "SYNTHESIS"
      );
      if (structureCheck.blocked) {
        inputAssessment = structureCheck;
      }
    }

    if (inputAssessment.blocked) {
      const refusalDraft = buildGuardrailRefusalDraft({
        problem,
        stage: data.stage,
        assessment: inputAssessment,
      });
      const guardedRefusal = enforceOutputGuardrails({
        draft: refusalDraft,
        stage: data.stage,
        problem,
        inputAssessment,
      });
      const preservedStages = [...auth.unlockedStages];
      const token = issueStageToken(
        {
          problemId: problem.id,
          unlockedStages: preservedStages,
          nowEpochSec: deps?.nowEpochSec,
        },
        deps?.secretOverride ?? deps?.envOverride?.STAGE_TOKEN_SECRET
      );

      const payload = CoachTurnResponseSchema.parse({
        ...guardedRefusal.draft,
        stage: data.stage,
        unlockedStages: preservedStages,
        nextStageToken: token,
        guardrail: guardedRefusal.guardrail,
        providerMeta: {
          provider: "offline",
          latencyMs: Math.max(0, Date.now() - startedAt),
          fallbackUsed: false,
        },
      });

      return jsonResponse(payload, { status: 200, rateLimit });
    }

    const prompts = buildCoachPrompts({
      problem,
      stage: data.stage,
      userMessage: sanitizedUserMessage,
      conversationHistory: sanitizedHistory,
      selectedDataStructure: sanitizedStructure,
      pseudocodeDraft: sanitizedPseudocode,
    });

    const gatewayResult = await generateStructuredResponse({
      systemPrompt: prompts.systemPrompt,
      userPrompt: prompts.userPrompt,
      schema: CoachTurnDraftSchema,
      timeoutMs: 20_000,
      offlineFallback: () =>
        buildOfflineCoachDraft({
          problem,
          stage: data.stage,
          userMessage: sanitizedUserMessage,
          selectedDataStructure: sanitizedStructure,
          pseudocodeDraft: sanitizedPseudocode,
        }),
      envOverride: deps?.envOverride,
      fetchImpl: deps?.fetchImpl,
    });

    const guarded = enforceOutputGuardrails({
      draft: {
        ...gatewayResult.data,
        stage: data.stage,
      },
      stage: data.stage,
      problem,
      inputAssessment,
    });

    let nextUnlockedStages: CoachingStage[] = [...auth.unlockedStages];
    const didPass =
      guarded.draft.stagePassed === true &&
      guarded.draft.reasoningScore >= STAGE_PASS_THRESHOLD &&
      !guarded.guardrail.triggered;

    if (didPass) {
      const nextStage = getNextStage(data.stage);
      if (nextStage && !nextUnlockedStages.includes(nextStage)) {
        const candidate = [...nextUnlockedStages, nextStage];
        if (isValidUnlockedPrefix(candidate)) {
          nextUnlockedStages = candidate;
        }
      }
    }

    if (!isValidUnlockedPrefix(nextUnlockedStages)) {
      nextUnlockedStages = [...auth.unlockedStages];
    }

    const nextStageToken = issueStageToken(
      {
        problemId: problem.id,
        unlockedStages: nextUnlockedStages,
        nowEpochSec: deps?.nowEpochSec,
      },
      deps?.secretOverride ?? deps?.envOverride?.STAGE_TOKEN_SECRET
    );

    const responsePayload = CoachTurnResponseSchema.parse({
      ...guarded.draft,
      stage: data.stage,
      unlockedStages: nextUnlockedStages,
      nextStageToken,
      guardrail: guarded.guardrail,
      providerMeta: gatewayResult.providerMeta,
    });

    return jsonResponse(responsePayload, { status: 200, rateLimit });
  } catch {
    return apiErrorResponse({
      status: 500,
      code: "internal_error",
      message: "Unable to process coaching request.",
      rateLimit,
    });
  }
}

export async function handleEdgeFuzzRequest(
  req: Request,
  deps?: RouteHandlerDeps
): Promise<Response> {
  const rateCheck = enforceRouteRateLimit(req, deps?.rateLimiter);
  if (!rateCheck.allowed) {
    return rateCheck.response;
  }
  const rateLimit = rateCheck.result;

  try {
    const startedAt = Date.now();
    const bodyRead = await readBoundedJsonBody(req, EDGE_FUZZ_MAX_BODY_BYTES);
    if (!bodyRead.ok) {
      return apiErrorResponse({
        status: bodyRead.status,
        code: bodyRead.code,
        message: bodyRead.message,
        rateLimit,
      });
    }

    const parsed = EdgeFuzzRequestSchema.safeParse(bodyRead.data);
    if (!parsed.success) {
      return apiErrorResponse({
        status: 400,
        code: "validation_error",
        message: "Invalid edge-case fuzzer request.",
        details: formatZodIssues(parsed.error.issues),
        rateLimit,
      });
    }

    const data = parsed.data;
    const sanitizedPseudocode = sanitizeUserInput(data.pseudocode, 4000).cleaned;
    const sanitizedInvariant = sanitizeUserInput(
      data.claimedInvariant,
      1000
    ).cleaned;

    if (sanitizedPseudocode.length < 10 || sanitizedInvariant.length < 5) {
      return apiErrorResponse({
        status: 400,
        code: "validation_error",
        message:
          "Pseudocode (>= 10 chars) and claimed invariant (>= 5 chars) are required after sanitization.",
        rateLimit,
      });
    }

    const problem = resolveProblemOrCustom(data.problemId, data.customProblem);
    if (!problem) {
      return apiErrorResponse({
        status: 404,
        code: "problem_not_found",
        message: "Requested problem could not be resolved.",
        rateLimit,
      });
    }

    const auth = assertStageAuthorized({
      targetStage: "EDGE_CASES",
      stageToken: data.stageToken,
      problemId: problem.id,
      secretOverride: deps?.secretOverride ?? deps?.envOverride?.STAGE_TOKEN_SECRET,
      nowEpochSec: deps?.nowEpochSec,
    });

    if (!auth.authorized) {
      return apiErrorResponse({
        status: 403,
        code: "stage_locked",
        message:
          "Edge-case fuzzing is locked until earlier reasoning stages are unlocked.",
        guardrail: {
          triggered: true,
          severity: "blocked",
          category: "stage_skip_attempt",
          reason: "Complete the previous reasoning stages before advancing.",
        },
        rateLimit,
      });
    }

    const guardAssessment = assessUserInputGuardrail(
      `${sanitizedPseudocode}\n${sanitizedInvariant}`,
      "EDGE_CASES"
    );

    if (guardAssessment.category === "prompt_injection") {
      const blockedPayload = EdgeFuzzResponseSchema.parse({
        overallVerdict: "flawed",
        passCount: 0,
        totalCount: problem.hiddenEdgeCases.length,
        cases: problem.hiddenEdgeCases.map((edge) => ({
          id: edge.id,
          name: edge.name,
          input: edge.input,
          expectedBehavior: edge.expectedBehavior,
          predictedOutcome: "fail" as const,
          failureExplanation:
            "Edge-case evaluation halted because prompt-injection instructions were detected.",
          probingQuestion: `Submit genuine pseudocode and trace how your invariant satisfies ${edge.input}.`,
        })),
        guardrail: {
          triggered: true,
          severity: "blocked",
          category: "prompt_injection",
          reason: guardAssessment.reason,
        },
        providerMeta: {
          provider: "offline",
          latencyMs: Math.max(0, Date.now() - startedAt),
          fallbackUsed: false,
        },
      });

      return jsonResponse(blockedPayload, { status: 200, rateLimit });
    }

    const prompts = buildEdgeFuzzPrompts({
      problem,
      pseudocode: sanitizedPseudocode,
      claimedInvariant: sanitizedInvariant,
    });

    const gatewayResult = await generateStructuredResponse({
      systemPrompt: prompts.systemPrompt,
      userPrompt: prompts.userPrompt,
      schema: EdgeFuzzDraftSchema,
      timeoutMs: 20_000,
      offlineFallback: () =>
        buildOfflineEdgeFuzzDraft({
          problem,
          pseudocode: sanitizedPseudocode,
          claimedInvariant: sanitizedInvariant,
        }),
      envOverride: deps?.envOverride,
      fetchImpl: deps?.fetchImpl,
    });

    const guarded = enforceEdgeFuzzGuardrails({
      draft: gatewayResult.data,
      problem,
    });

    const totalCount = guarded.draft.cases.length;
    const passCount = guarded.draft.cases.filter(
      (c) => c.predictedOutcome === "pass"
    ).length;

    const responsePayload = EdgeFuzzResponseSchema.parse({
      overallVerdict: guarded.draft.overallVerdict,
      passCount,
      totalCount,
      cases: guarded.draft.cases,
      guardrail: guarded.guardrail,
      providerMeta: gatewayResult.providerMeta,
    });

    return jsonResponse(responsePayload, { status: 200, rateLimit });
  } catch {
    return apiErrorResponse({
      status: 500,
      code: "internal_error",
      message: "Unable to process edge-case fuzzing request.",
      rateLimit,
    });
  }
}

export async function handleCustomIntakeRequest(
  req: Request,
  deps?: RouteHandlerDeps
): Promise<Response> {
  const rateCheck = enforceRouteRateLimit(req, deps?.rateLimiter);
  if (!rateCheck.allowed) {
    return rateCheck.response;
  }
  const rateLimit = rateCheck.result;

  try {
    const bodyRead = await readBoundedJsonBody(
      req,
      CUSTOM_INTAKE_MAX_BODY_BYTES
    );
    if (!bodyRead.ok) {
      return apiErrorResponse({
        status: bodyRead.status,
        code: bodyRead.code,
        message: bodyRead.message,
        rateLimit,
      });
    }

    const parsed = CustomIntakeRequestSchema.safeParse(bodyRead.data);
    if (!parsed.success) {
      return apiErrorResponse({
        status: 400,
        code: "validation_error",
        message: "Invalid custom problem intake request.",
        details: formatZodIssues(parsed.error.issues),
        rateLimit,
      });
    }

    const data = parsed.data;
    const sanitizedRawPrompt = sanitizeUserInput(data.rawPrompt, 5000).cleaned;
    const sanitizedTitleRaw =
      data.titleHint !== undefined
        ? sanitizeUserInput(data.titleHint, 120).cleaned
        : "";
    const sanitizedTitleHint =
      sanitizedTitleRaw.length > 0 ? sanitizedTitleRaw : undefined;

    if (sanitizedRawPrompt.length < 30) {
      return apiErrorResponse({
        status: 400,
        code: "validation_error",
        message:
          "Problem statement must contain at least 30 characters after sanitization.",
        rateLimit,
      });
    }

    let guardAssessment = assessUserInputGuardrail(
      sanitizedRawPrompt,
      "DECOMPOSE"
    );
    if (guardAssessment.category !== "prompt_injection" && sanitizedTitleHint) {
      guardAssessment = assessUserInputGuardrail(
        sanitizedTitleHint,
        "SYNTHESIS"
      );
    }

    if (guardAssessment.category === "prompt_injection") {
      return apiErrorResponse({
        status: 400,
        code: "prompt_injection_blocked",
        message:
          "Problem statement triggered prompt-integrity protection and was rejected.",
        guardrail: {
          triggered: true,
          severity: "blocked",
          category: "prompt_injection",
          reason: guardAssessment.reason,
        },
        rateLimit,
      });
    }

    const forcedId = buildCustomProblemId(
      sanitizedTitleHint || sanitizedRawPrompt.slice(0, 60),
      randomUUID().slice(0, 8)
    );

    const intakeNormalizationSchema = z.unknown().transform((val, ctx) => {
      const normalized = normalizeCustomProblemDraft(val, { forcedId });
      if (!normalized.ok) {
        ctx.addIssue({
          code: "custom",
          message: normalized.errors.join("; "),
        });
        return z.NEVER;
      }
      return normalized.problem;
    });

    const prompts = buildCustomIntakePrompts({
      rawPrompt: sanitizedRawPrompt,
      titleHint: sanitizedTitleHint,
    });

    const gatewayResult = await generateStructuredResponse({
      systemPrompt: prompts.systemPrompt,
      userPrompt: prompts.userPrompt,
      schema: intakeNormalizationSchema,
      maxOutputTokens: 2400,
      timeoutMs: 26_000,
      offlineFallback: () => {
        const draft = buildOfflineCustomIntakeDraft({
          rawPrompt: sanitizedRawPrompt,
          titleHint: sanitizedTitleHint,
        });
        const normalized = normalizeCustomProblemDraft(draft, { forcedId });
        if (!normalized.ok) {
          throw new Error(normalized.errors.join("; "));
        }
        return normalized.problem;
      },
      envOverride: deps?.envOverride,
      fetchImpl: deps?.fetchImpl,
    });

    const initialStageToken = issueStageToken(
      {
        problemId: gatewayResult.data.id,
        unlockedStages: ["DECOMPOSE"],
        nowEpochSec: deps?.nowEpochSec,
      },
      deps?.secretOverride ?? deps?.envOverride?.STAGE_TOKEN_SECRET
    );

    const responsePayload = CustomIntakeResponseSchema.parse({
      problem: gatewayResult.data,
      initialStageToken,
      guardrail: {
        triggered: false,
        severity: "none",
        category: "none",
        reason: null,
      },
      providerMeta: gatewayResult.providerMeta,
    });

    return jsonResponse(responsePayload, { status: 200, rateLimit });
  } catch {
    return apiErrorResponse({
      status: 500,
      code: "internal_error",
      message: "Unable to structure custom problem statement.",
      rateLimit,
    });
  }
}
