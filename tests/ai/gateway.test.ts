import { describe, expect, it, vi } from "vitest";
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
  callAdaptionResponses,
  callGeminiGenerateContent,
} from "@/lib/ai/providers";
import { CURATED_PROBLEMS } from "@/lib/data/problems";
import {
  CoachTurnResponseSchema,
  EdgeFuzzResponseSchema,
  ProblemSpecSchema,
} from "@/lib/domain/types";
import { getServerEnv, type ServerEnv } from "@/lib/env";

const EvalSchema = z.object({
  verdict: z.string().min(1),
  score: z.number().int().min(0).max(100),
});

function makeEnv(overrides: Record<string, string | undefined>): ServerEnv {
  return getServerEnv({
    NODE_ENV: "test",
    ...overrides,
  });
}

describe("AI provider adapters and gateway failover", () => {
  it("calls Adaption Responses API with Bearer auth and store:false", async () => {
    const fetchMock = vi.fn<typeof fetch>(async () => {
      return new Response(
        JSON.stringify({
          output_text: '{"verdict": "strong", "score": 88}',
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    });

    const env = makeEnv({
      AI_PROVIDER: "adaption",
      ADAPTION_API_KEY: "adp-secret-key-xyz",
      GEMINI_API_KEY: "gem-secret-key-abc",
    });

    const result = await generateStructuredResponse({
      systemPrompt: "Evaluate reasoning.",
      userPrompt: "Input bounds force O(n log n).",
      schema: EvalSchema,
      offlineFallback: () => ({ verdict: "offline", score: 50 }),
      envOverride: env,
      fetchImpl: fetchMock,
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("https://api.prod.adaptionlabs.ai/api/v1/responses");
    expect(init?.method).toBe("POST");
    expect(init?.headers).toEqual({
      "Content-Type": "application/json",
      Authorization: "Bearer adp-secret-key-xyz",
    });
    expect(JSON.parse(String(init?.body))).toMatchObject({
      model: "gemma-4-31b-it",
      instructions: "Evaluate reasoning.",
      input: "Input bounds force O(n log n).",
      stream: false,
      store: false,
    });

    expect(result.data).toEqual({ verdict: "strong", score: 88 });
    expect(result.providerMeta.provider).toBe("adaption");
    expect(result.providerMeta.fallbackUsed).toBe(false);
    expect(result.attempts).toEqual([{ provider: "adaption", ok: true }]);
  });

  it("extracts Adaption output[].content[].text when output_text is omitted", async () => {
    const fetchMock = vi.fn<typeof fetch>(async () => {
      return new Response(
        JSON.stringify({
          output: [
            {
              content: [
                { type: "output_text", text: '{"verdict": "nested",' },
                { type: "output_text", text: '"score": 77}' },
              ],
            },
          ],
        }),
        { status: 200 }
      );
    });

    const raw = await callAdaptionResponses(
      { systemPrompt: "sys", userPrompt: "usr" },
      {
        apiKey: "adp-key",
        baseUrl: "https://api.prod.adaptionlabs.ai/api/v1/",
        model: "gemma-4-31b-it",
        fetchImpl: fetchMock,
      }
    );

    expect(raw).toBe('{"verdict": "nested","score": 77}');
    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      "https://api.prod.adaptionlabs.ai/api/v1/responses"
    );
  });

  it("calls Gemini with x-goog-api-key header and never puts the key in the URL", async () => {
    const geminiKey = "AIza-super-secret-gemini-key";
    const fetchMock = vi.fn<typeof fetch>(async () => {
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [{ text: '{"verdict": "gemini-ok", "score": 92}' }],
              },
            },
          ],
        }),
        { status: 200 }
      );
    });

    const env = makeEnv({
      AI_PROVIDER: "gemini",
      GEMINI_API_KEY: geminiKey,
      ADAPTION_API_KEY: "adp-backup",
    });

    const result = await generateStructuredResponse({
      systemPrompt: "sys",
      userPrompt: "usr",
      schema: EvalSchema,
      offlineFallback: () => ({ verdict: "offline", score: 50 }),
      envOverride: env,
      fetchImpl: fetchMock,
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(String(url)).toBe(
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent"
    );
    expect(String(url)).not.toContain("?key=");
    expect(String(url)).not.toContain(geminiKey);
    expect(init?.headers).toEqual({
      "Content-Type": "application/json",
      "x-goog-api-key": geminiKey,
    });
    expect(result.data).toEqual({ verdict: "gemini-ok", score: 92 });
    expect(result.providerMeta.provider).toBe("gemini");
    expect(result.providerMeta.fallbackUsed).toBe(false);
  });

  it("never leaks API keys in thrown provider error messages", async () => {
    const secret = "sk-never-leak-this-secret-token";
    const fetchMock = vi.fn<typeof fetch>(async () => {
      return new Response("Unauthorized", { status: 401 });
    });

    await expect(
      callAdaptionResponses(
        { systemPrompt: "sys", userPrompt: "usr" },
        {
          apiKey: secret,
          baseUrl: "https://api.prod.adaptionlabs.ai/api/v1",
          model: "gemma-4-31b-it",
          fetchImpl: fetchMock,
        }
      )
    ).rejects.toSatisfy((err: Error) => !err.message.includes(secret));

    await expect(
      callGeminiGenerateContent(
        { systemPrompt: "sys", userPrompt: "usr" },
        {
          apiKey: secret,
          model: "gemini-2.5-flash",
          fetchImpl: fetchMock,
        }
      )
    ).rejects.toSatisfy((err: Error) => !err.message.includes(secret));
  });

  it("fails over cleanly from Adaption HTTP 500 or timeout to Gemini", async () => {
    const abortError = new Error("Aborted");
    abortError.name = "AbortError";

    const fetchMock = vi
      .fn<typeof fetch>()
      .mockRejectedValueOnce(abortError)
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [{ text: '{"verdict": "recovered", "score": 81}' }],
                },
              },
            ],
          }),
          { status: 200 }
        )
      );

    const env = makeEnv({
      AI_PROVIDER: "adaption",
      ADAPTION_API_KEY: "adp-key",
      GEMINI_API_KEY: "gem-key",
    });

    const result = await generateStructuredResponse({
      systemPrompt: "sys",
      userPrompt: "usr",
      schema: EvalSchema,
      offlineFallback: () => ({ verdict: "offline", score: 50 }),
      envOverride: env,
      fetchImpl: fetchMock,
    });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(result.data).toEqual({ verdict: "recovered", score: 81 });
    expect(result.providerMeta.provider).toBe("gemini");
    expect(result.providerMeta.fallbackUsed).toBe(true);
    expect(result.attempts).toEqual([
      { provider: "adaption", ok: false, errorCode: "timeout" },
      { provider: "gemini", ok: true },
    ]);
  });

  it("fails over from malformed primary JSON to valid secondary output", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ output_text: "not valid json output" }),
          { status: 200 }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [
                    { text: '```json\n{"verdict": "valid-secondary", "score": 85}\n```' },
                  ],
                },
              },
            ],
          }),
          { status: 200 }
        )
      );

    const env = makeEnv({
      AI_PROVIDER: "adaption",
      ADAPTION_API_KEY: "adp-key",
      GEMINI_API_KEY: "gem-key",
    });

    const result = await generateStructuredResponse({
      systemPrompt: "sys",
      userPrompt: "usr",
      schema: EvalSchema,
      offlineFallback: () => ({ verdict: "offline", score: 40 }),
      envOverride: env,
      fetchImpl: fetchMock,
    });

    expect(result.data).toEqual({ verdict: "valid-secondary", score: 85 });
    expect(result.providerMeta.provider).toBe("gemini");
    expect(result.providerMeta.fallbackUsed).toBe(true);
    expect(result.attempts).toEqual([
      { provider: "adaption", ok: false, errorCode: "schema_invalid" },
      { provider: "gemini", ok: true },
    ]);
  });

  it("falls back to deterministic offline generator when both live providers fail", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response("Service Unavailable", { status: 503 }))
      .mockResolvedValueOnce(new Response("Rate Limited", { status: 429 }));

    const env = makeEnv({
      AI_PROVIDER: "adaption",
      ADAPTION_API_KEY: "adp-key",
      GEMINI_API_KEY: "gem-key",
    });

    const result = await generateStructuredResponse({
      systemPrompt: "sys",
      userPrompt: "usr",
      schema: EvalSchema,
      offlineFallback: () => ({ verdict: "offline-fallback", score: 62 }),
      envOverride: env,
      fetchImpl: fetchMock,
    });

    expect(result.data).toEqual({ verdict: "offline-fallback", score: 62 });
    expect(result.providerMeta.provider).toBe("offline");
    expect(result.providerMeta.fallbackUsed).toBe(true);
    expect(result.attempts).toEqual([
      { provider: "adaption", ok: false, errorCode: "http_5xx" },
      { provider: "gemini", ok: false, errorCode: "http_429" },
    ]);
  });

  it("executes offline directly without calling fetch when AI_PROVIDER=offline", async () => {
    const fetchMock = vi.fn<typeof fetch>();
    const env = makeEnv({
      AI_PROVIDER: "offline",
      ADAPTION_API_KEY: "adp-key",
      GEMINI_API_KEY: "gem-key",
    });

    const result = await generateStructuredResponse({
      systemPrompt: "sys",
      userPrompt: "usr",
      schema: EvalSchema,
      offlineFallback: () => ({ verdict: "offline-direct", score: 75 }),
      envOverride: env,
      fetchImpl: fetchMock,
    });

    expect(fetchMock).not.toHaveBeenCalled();
    expect(result.data).toEqual({ verdict: "offline-direct", score: 75 });
    expect(result.providerMeta.provider).toBe("offline");
    expect(result.providerMeta.fallbackUsed).toBe(false);
    expect(result.attempts).toEqual([]);
  });
});

describe("deterministic offline reasoning engine", () => {
  it("produces schema-valid coach drafts without dumping solution code in stages 1-3", () => {
    const problem = CURATED_PROBLEMS[0]!;

    const draft = buildOfflineCoachDraft({
      problem,
      stage: "DECOMPOSE",
      userMessage:
        "Since deliveries.length <= 10^5, an O(n^2) sweep will time out, so we need O(n log n) via chronological event sweep and half-open interval boundary handling.",
    });

    expect(CoachTurnDraftSchema.safeParse(draft).success).toBe(true);
    expect(draft.stagePassed).toBe(true);
    expect(draft.socraticPrompt).not.toContain("```");
    expect(draft.feedbackSummary).not.toContain("```");

    const fullResponse = CoachTurnResponseSchema.safeParse({
      ...draft,
      unlockedStages: ["DECOMPOSE", "DATA_STRUCTURE"],
      nextStageToken: "payload.signature",
      guardrail: {
        triggered: false,
        severity: "none",
        category: "none",
        reason: null,
      },
      providerMeta: {
        provider: "offline",
        latencyMs: 2,
        fallbackUsed: false,
      },
    });
    expect(fullResponse.success).toBe(true);
  });

  it("produces schema-valid edge fuzz drafts and custom intake ProblemSpecs", () => {
    const problem = CURATED_PROBLEMS[0]!;

    const fuzzDraft = buildOfflineEdgeFuzzDraft({
      problem,
      pseudocode:
        "sort deliveries by start; if nextStart >= minHeap.peek(): minHeap.pop(); minHeap.push(end)",
      claimedInvariant:
        "minHeap contains active dock end times; touching boundary nextStart >= earliestEnd reuses dock",
    });

    expect(EdgeFuzzDraftSchema.safeParse(fuzzDraft).success).toBe(true);
    expect(fuzzDraft.totalCount).toBe(problem.hiddenEdgeCases.length);
    expect(
      EdgeFuzzResponseSchema.safeParse({
        ...fuzzDraft,
        guardrail: {
          triggered: false,
          severity: "none",
          category: "none",
          reason: null,
        },
        providerMeta: {
          provider: "offline",
          latencyMs: 1,
          fallbackUsed: false,
        },
      }).success
    ).toBe(true);

    const customProblem = buildOfflineCustomIntakeDraft({
      rawPrompt:
        "Given an array of daily stock temperatures where length <= 10^5, compute for each day how many days to wait until a warmer temperature occurs in O(n) time.",
      titleHint: "Daily Temperature Horizon",
    });

    expect(ProblemSpecSchema.safeParse(customProblem).success).toBe(true);
    expect(customProblem.isCustom).toBe(true);
    expect(customProblem.id.startsWith("custom-")).toBe(true);
    expect(customProblem.referenceTrace.steps).toHaveLength(5);
  });
});
