import "server-only";

export interface AIProviderCallInput {
  systemPrompt: string;
  userPrompt: string;
  temperature?: number;
  maxOutputTokens?: number;
  timeoutMs?: number;
}

const DEFAULT_TIMEOUT_MS = 18_000;

export class ProviderCallError extends Error {
  readonly errorCode: string;
  readonly statusCode?: number;

  constructor(errorCode: string, message: string, statusCode?: number) {
    super(message);
    this.name = "ProviderCallError";
    this.errorCode = errorCode;
    this.statusCode = statusCode;
  }
}

function mapHttpStatusToErrorCode(status: number): string {
  if (status === 429) {
    return "http_429";
  }
  if (status === 401 || status === 403) {
    return "http_auth";
  }
  if (status >= 500) {
    return "http_5xx";
  }
  return "http_4xx";
}

function extractAdaptionResponseText(payload: unknown): string | null {
  if (payload === null || typeof payload !== "object") {
    return null;
  }

  const record = payload as Record<string, unknown>;
  if (
    typeof record.output_text === "string" &&
    record.output_text.trim().length > 0
  ) {
    return record.output_text;
  }

  if (!Array.isArray(record.output)) {
    return null;
  }

  const segments: string[] = [];
  for (const item of record.output) {
    if (item === null || typeof item !== "object") {
      continue;
    }
    const content = (item as Record<string, unknown>).content;
    if (!Array.isArray(content)) {
      continue;
    }
    for (const part of content) {
      if (part === null || typeof part !== "object") {
        continue;
      }
      const partObj = part as Record<string, unknown>;
      if (
        partObj.type === "output_text" &&
        typeof partObj.text === "string"
      ) {
        segments.push(partObj.text);
      }
    }
  }

  const joined = segments.join("");
  return joined.trim().length > 0 ? joined : null;
}

function extractGeminiResponseText(payload: unknown): string | null {
  if (payload === null || typeof payload !== "object") {
    return null;
  }

  const candidates = (payload as Record<string, unknown>).candidates;
  if (!Array.isArray(candidates) || candidates.length === 0) {
    return null;
  }

  const first = candidates[0];
  if (first === null || typeof first !== "object") {
    return null;
  }

  const content = (first as Record<string, unknown>).content;
  if (content === null || typeof content !== "object") {
    return null;
  }

  const parts = (content as Record<string, unknown>).parts;
  if (!Array.isArray(parts)) {
    return null;
  }

  const segments: string[] = [];
  for (const part of parts) {
    if (part !== null && typeof part === "object") {
      const text = (part as Record<string, unknown>).text;
      if (typeof text === "string") {
        segments.push(text);
      }
    }
  }

  const joined = segments.join("");
  return joined.trim().length > 0 ? joined : null;
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number,
  fetchImpl: typeof fetch
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort();
  }, timeoutMs);

  try {
    return await fetchImpl(url, {
      ...init,
      signal: controller.signal,
    });
  } catch (error) {
    if (
      error !== null &&
      typeof error === "object" &&
      "name" in error &&
      error.name === "AbortError"
    ) {
      throw new ProviderCallError("timeout", "AI provider request timed out.");
    }
    throw new ProviderCallError(
      "network_error",
      "AI provider network request failed."
    );
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Calls the Adaption Labs Responses API using Bearer token authorization.
 * Never embeds API keys in thrown error messages.
 */
export async function callAdaptionResponses(
  input: AIProviderCallInput,
  config: {
    apiKey: string;
    baseUrl: string;
    model: string;
    fetchImpl?: typeof fetch;
  }
): Promise<string> {
  const fetchImpl = config.fetchImpl ?? globalThis.fetch;
  const endpoint = `${config.baseUrl.replace(/\/+$/, "")}/responses`;
  const timeoutMs = input.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  const response = await fetchWithTimeout(
    endpoint,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${config.apiKey}`,
      },
      body: JSON.stringify({
        model: config.model,
        instructions: input.systemPrompt,
        input: input.userPrompt,
        temperature: input.temperature ?? 0.2,
        max_output_tokens: input.maxOutputTokens ?? 1400,
        stream: false,
        store: false,
      }),
    },
    timeoutMs,
    fetchImpl
  );

  if (!response.ok) {
    const errorCode = mapHttpStatusToErrorCode(response.status);
    throw new ProviderCallError(
      errorCode,
      `Adaption provider failed with HTTP ${response.status}.`,
      response.status
    );
  }

  let json: unknown;
  try {
    json = await response.json();
  } catch {
    throw new ProviderCallError(
      "invalid_response",
      "Adaption provider returned non-JSON payload."
    );
  }

  const text = extractAdaptionResponseText(json);
  if (!text) {
    throw new ProviderCallError(
      "empty_output",
      "Adaption provider returned empty text output."
    );
  }

  return text;
}

/**
 * Calls Google Gemini generateContent strictly passing the API key via `x-goog-api-key`
 * header rather than query parameters so credentials stay out of URLs and logs.
 */
export async function callGeminiGenerateContent(
  input: AIProviderCallInput,
  config: {
    apiKey: string;
    model: string;
    fetchImpl?: typeof fetch;
  }
): Promise<string> {
  const fetchImpl = config.fetchImpl ?? globalThis.fetch;
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    config.model
  )}:generateContent`;
  const timeoutMs = input.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  const response = await fetchWithTimeout(
    endpoint,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": config.apiKey,
      },
      body: JSON.stringify({
        system_instruction: {
          parts: [{ text: input.systemPrompt }],
        },
        contents: [
          {
            role: "user",
            parts: [{ text: input.userPrompt }],
          },
        ],
        generationConfig: {
          temperature: input.temperature ?? 0.2,
          maxOutputTokens: input.maxOutputTokens ?? 1400,
          responseMimeType: "application/json",
        },
      }),
    },
    timeoutMs,
    fetchImpl
  );

  if (!response.ok) {
    const errorCode = mapHttpStatusToErrorCode(response.status);
    throw new ProviderCallError(
      errorCode,
      `Gemini provider failed with HTTP ${response.status}.`,
      response.status
    );
  }

  let json: unknown;
  try {
    json = await response.json();
  } catch {
    throw new ProviderCallError(
      "invalid_response",
      "Gemini provider returned non-JSON payload."
    );
  }

  const text = extractGeminiResponseText(json);
  if (!text) {
    throw new ProviderCallError(
      "empty_output",
      "Gemini provider returned empty text output."
    );
  }

  return text;
}
