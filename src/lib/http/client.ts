import { z } from "zod";
import {
  CoachTurnResponseSchema,
  CustomIntakeResponseSchema,
  EdgeFuzzResponseSchema,
  GuardrailStatusSchema,
  type CoachTurnRequest,
  type CoachTurnResponse,
  type CustomIntakeResponse,
  type EdgeFuzzRequest,
  type EdgeFuzzResponse,
  type GuardrailStatus,
} from "@/lib/domain/types";

export const HealthStatusSchema = z.object({
  status: z.literal("ok"),
  timestamp: z.string().min(1),
  providerStatus: z.object({
    primaryProvider: z.enum(["adaption", "gemini", "offline"]),
    hasFallback: z.boolean(),
    mode: z.enum(["live", "degraded-offline"]),
  }),
  curatedProblemCount: z.number().int().nonnegative(),
});

export type HealthStatus = z.infer<typeof HealthStatusSchema>;

const ApiErrorBodySchema = z.object({
  error: z
    .object({
      code: z.string().optional(),
      message: z.string().optional(),
      details: z.array(z.string()).optional(),
    })
    .optional(),
});

export type ClientErrorResult = {
  ok: false;
  status: number;
  code: string;
  message: string;
  details?: string[];
  guardrail?: GuardrailStatus;
  retryAfterSeconds?: number;
};

export type CustomIntakeSubmitResult =
  | { ok: true; data: CustomIntakeResponse }
  | ClientErrorResult;

export type CoachTurnClientResult =
  | { ok: true; data: CoachTurnResponse }
  | ClientErrorResult;

export type EdgeFuzzClientResult =
  | { ok: true; data: EdgeFuzzResponse }
  | ClientErrorResult;

function parseRetryAfterSeconds(headers: Headers): number | undefined {
  const raw = headers.get("retry-after");
  if (!raw) {
    return undefined;
  }
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) {
    return undefined;
  }
  const parsed = Number.parseInt(trimmed, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : undefined;
}

function buildHttpErrorResult(
  response: Response,
  parsedJson: unknown,
  fallbackMessage: string
): ClientErrorResult {
  const retryAfterSeconds = parseRetryAfterSeconds(response.headers);
  const errorParsed = ApiErrorBodySchema.safeParse(parsedJson);

  let guardrail: GuardrailStatus | undefined;
  if (
    parsedJson !== null &&
    typeof parsedJson === "object" &&
    "guardrail" in parsedJson
  ) {
    const guardrailParsed = GuardrailStatusSchema.safeParse(
      (parsedJson as Record<string, unknown>).guardrail
    );
    if (guardrailParsed.success) {
      guardrail = guardrailParsed.data;
    }
  }

  if (errorParsed.success && errorParsed.data.error) {
    return {
      ok: false,
      status: response.status,
      code: errorParsed.data.error.code ?? "request_failed",
      message: errorParsed.data.error.message ?? fallbackMessage,
      details: errorParsed.data.error.details,
      guardrail,
      ...(retryAfterSeconds !== undefined ? { retryAfterSeconds } : {}),
    };
  }

  return {
    ok: false,
    status: response.status,
    code: "request_failed",
    message: fallbackMessage,
    ...(guardrail ? { guardrail } : {}),
    ...(retryAfterSeconds !== undefined ? { retryAfterSeconds } : {}),
  };
}

async function postJsonValidated<TResponse>(params: {
  url: string;
  body: unknown;
  schema: z.ZodType<TResponse>;
  invalidSchemaMessage: string;
  fallbackHttpPrefix: string;
  networkErrorMessage: string;
  fetchImpl?: typeof fetch;
}): Promise<{ ok: true; data: TResponse } | ClientErrorResult> {
  try {
    const fetchFn = params.fetchImpl;
    const init: RequestInit = {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(params.body),
    };
    const response = fetchFn
      ? await fetchFn(params.url, init)
      : await globalThis.fetch(params.url, init);

    let parsedJson: unknown = null;
    try {
      parsedJson = await response.json();
    } catch {
      parsedJson = null;
    }

    if (response.ok) {
      const validated = params.schema.safeParse(parsedJson);
      if (!validated.success) {
        return {
          ok: false,
          status: response.status,
          code: "invalid_response",
          message: params.invalidSchemaMessage,
        };
      }
      return {
        ok: true,
        data: validated.data,
      };
    }

    return buildHttpErrorResult(
      response,
      parsedJson,
      `${params.fallbackHttpPrefix} (HTTP ${response.status}).`
    );
  } catch {
    return {
      ok: false,
      status: 0,
      code: "network_error",
      message: params.networkErrorMessage,
    };
  }
}

/**
 * Fetches live engine health metadata from GET /api/health.
 * Returns null gracefully on network or schema errors without throwing.
 */
export async function fetchHealthStatus(
  fetchImpl?: typeof fetch
): Promise<HealthStatus | null> {
  try {
    const init: RequestInit = {
      method: "GET",
      cache: "no-store",
    };
    const response = fetchImpl
      ? await fetchImpl("/api/health", init)
      : await globalThis.fetch("/api/health", init);

    if (!response.ok) {
      return null;
    }

    const json: unknown = await response.json();
    const parsed = HealthStatusSchema.safeParse(json);
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/**
 * Submits a raw algorithmic problem statement to POST /api/intake and parses
 * either the structured ProblemSpec response or sanitized guardrail/error details.
 */
export async function submitCustomProblemIntake(
  input: { rawPrompt: string; titleHint?: string },
  fetchImpl?: typeof fetch
): Promise<CustomIntakeSubmitResult> {
  const payload =
    input.titleHint && input.titleHint.trim().length > 0
      ? { rawPrompt: input.rawPrompt, titleHint: input.titleHint.trim() }
      : { rawPrompt: input.rawPrompt };

  return postJsonValidated({
    url: "/api/intake",
    body: payload,
    schema: CustomIntakeResponseSchema,
    invalidSchemaMessage: "Server returned an unexpected custom intake payload.",
    fallbackHttpPrefix: "Intake request failed",
    networkErrorMessage:
      "Unable to reach the intake service. Check connectivity and try again.",
    fetchImpl,
  });
}

/**
 * Submits a reasoning turn to POST /api/coach and validates the response schema,
 * surfacing structured guardrail refusals, stage-lock rejections, and Retry-After headers.
 */
export async function submitCoachTurn(
  input: CoachTurnRequest,
  fetchImpl?: typeof fetch
): Promise<CoachTurnClientResult> {
  return postJsonValidated({
    url: "/api/coach",
    body: input,
    schema: CoachTurnResponseSchema,
    invalidSchemaMessage:
      "Server returned an unexpected coaching response payload.",
    fallbackHttpPrefix: "Coaching request failed",
    networkErrorMessage:
      "Unable to reach the coaching service. Check connectivity and retry.",
    fetchImpl,
  });
}

/**
 * Submits learner pseudocode and claimed invariant to POST /api/edge-fuzz
 * and validates the EdgeFuzzResponse payload or structured error response.
 */
export async function submitEdgeFuzz(
  input: EdgeFuzzRequest,
  fetchImpl?: typeof fetch
): Promise<EdgeFuzzClientResult> {
  return postJsonValidated({
    url: "/api/edge-fuzz",
    body: input,
    schema: EdgeFuzzResponseSchema,
    invalidSchemaMessage:
      "Server returned an unexpected edge-case fuzzer payload.",
    fallbackHttpPrefix: "Edge-case fuzzer request failed",
    networkErrorMessage:
      "Unable to reach the edge-case fuzzer service. Check connectivity and retry.",
    fetchImpl,
  });
}
