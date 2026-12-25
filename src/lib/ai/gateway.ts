import "server-only";

import type { z } from "zod";
import type { ProviderMeta } from "@/lib/domain/types";
import { getServerEnv, type ServerEnv } from "@/lib/env";
import { parseStructuredJson } from "./json-extractor";
import {
  ProviderCallError,
  callAdaptionResponses,
  callGeminiGenerateContent,
} from "./providers";

export type LiveAIProvider = "adaption" | "gemini";

export interface GatewayAttempt {
  provider: LiveAIProvider;
  ok: boolean;
  errorCode?: string;
}

export interface StructuredGatewayResponse<T> {
  data: T;
  providerMeta: ProviderMeta;
  attempts: GatewayAttempt[];
}

/**
 * Resolves ordered live providers based on AI_PROVIDER preference and configured keys.
 */
export function resolveProviderOrder(env: ServerEnv): LiveAIProvider[] {
  if (env.AI_PROVIDER === "offline") {
    return [];
  }

  const order: LiveAIProvider[] = [];
  if (env.AI_PROVIDER === "adaption") {
    if (env.ADAPTION_API_KEY) {
      order.push("adaption");
    }
    if (env.GEMINI_API_KEY) {
      order.push("gemini");
    }
    return order;
  }

  if (env.GEMINI_API_KEY) {
    order.push("gemini");
  }
  if (env.ADAPTION_API_KEY) {
    order.push("adaption");
  }
  return order;
}

function classifyProviderError(error: unknown): string {
  if (error instanceof ProviderCallError) {
    return error.errorCode;
  }
  return "network_error";
}

/**
 * Triple-layer AI gateway: executes ordered live providers with structured JSON
 * extraction and Zod validation, failing over cleanly to deterministic offline fallback.
 */
export async function generateStructuredResponse<T>(params: {
  systemPrompt: string;
  userPrompt: string;
  schema: z.ZodType<T>;
  offlineFallback: () => T;
  temperature?: number;
  maxOutputTokens?: number;
  timeoutMs?: number;
  envOverride?: ServerEnv;
  fetchImpl?: typeof fetch;
}): Promise<StructuredGatewayResponse<T>> {
  const env = params.envOverride ?? getServerEnv();
  const startedAt = Date.now();
  const order = resolveProviderOrder(env);
  const attempts: GatewayAttempt[] = [];

  for (let index = 0; index < order.length; index += 1) {
    const provider = order[index];
    if (!provider) {
      continue;
    }

    try {
      const rawText =
        provider === "adaption"
          ? await callAdaptionResponses(
              {
                systemPrompt: params.systemPrompt,
                userPrompt: params.userPrompt,
                temperature: params.temperature,
                maxOutputTokens: params.maxOutputTokens,
                timeoutMs: params.timeoutMs,
              },
              {
                apiKey: env.ADAPTION_API_KEY ?? "",
                baseUrl: env.ADAPTION_BASE_URL,
                model: env.ADAPTION_MODEL,
                fetchImpl: params.fetchImpl,
              }
            )
          : await callGeminiGenerateContent(
              {
                systemPrompt: params.systemPrompt,
                userPrompt: params.userPrompt,
                temperature: params.temperature,
                maxOutputTokens: params.maxOutputTokens,
                timeoutMs: params.timeoutMs,
              },
              {
                apiKey: env.GEMINI_API_KEY ?? "",
                model: env.GEMINI_MODEL,
                fetchImpl: params.fetchImpl,
              }
            );

      const parsed = parseStructuredJson(rawText, params.schema);
      if (parsed.ok) {
        attempts.push({ provider, ok: true });
        return {
          data: parsed.data,
          providerMeta: {
            provider,
            latencyMs: Math.max(0, Date.now() - startedAt),
            fallbackUsed: index > 0,
          },
          attempts,
        };
      }

      attempts.push({
        provider,
        ok: false,
        errorCode: "schema_invalid",
      });
    } catch (error) {
      attempts.push({
        provider,
        ok: false,
        errorCode: classifyProviderError(error),
      });
    }
  }

  const fallbackCandidate = params.offlineFallback();
  const validatedFallback = params.schema.parse(fallbackCandidate);

  return {
    data: validatedFallback,
    providerMeta: {
      provider: "offline",
      latencyMs: Math.max(0, Date.now() - startedAt),
      fallbackUsed: env.AI_PROVIDER !== "offline",
    },
    attempts,
  };
}
