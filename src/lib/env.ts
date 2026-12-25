import "server-only";

import { randomBytes } from "node:crypto";
import { z } from "zod";

export const AI_PROVIDERS = ["adaption", "gemini", "offline"] as const;
export type AIProvider = (typeof AI_PROVIDERS)[number];

const DEFAULT_ADAPTION_BASE_URL = "https://api.prod.adaptionlabs.ai/api/v1";
const DEFAULT_ADAPTION_MODEL = "gemma-4-31b-it";
const DEFAULT_GEMINI_MODEL = "gemini-2.5-flash";
const DEFAULT_RATE_LIMIT_MAX_REQUESTS = 30;
const DEFAULT_RATE_LIMIT_WINDOW_MS = 60_000;
const MIN_STAGE_TOKEN_SECRET_LENGTH = 32;

const emptyToUndefined = (value: unknown): unknown => {
  if (typeof value === "string" && value.trim() === "") {
    return undefined;
  }
  return value;
};

const optionalNonEmptyString = z.preprocess(
  emptyToUndefined,
  z.string().trim().min(1).optional()
);

const httpUrlSchema = z
  .string()
  .trim()
  .url()
  .refine(
    (value) => value.startsWith("https://") || value.startsWith("http://"),
    "URL must use http or https protocol"
  );

const rawServerEnvSchema = z.object({
  NODE_ENV: z.preprocess(
    emptyToUndefined,
    z.enum(["development", "test", "production"]).default("development")
  ),
  AI_PROVIDER: z.enum(AI_PROVIDERS).default("adaption"),
  ADAPTION_API_KEY: optionalNonEmptyString,
  ADAPTION_BASE_URL: z.preprocess(
    emptyToUndefined,
    httpUrlSchema.default(DEFAULT_ADAPTION_BASE_URL)
  ),
  ADAPTION_MODEL: z.preprocess(
    emptyToUndefined,
    z.string().trim().min(1).default(DEFAULT_ADAPTION_MODEL)
  ),
  GEMINI_API_KEY: optionalNonEmptyString,
  GEMINI_MODEL: z.preprocess(
    emptyToUndefined,
    z.string().trim().min(1).default(DEFAULT_GEMINI_MODEL)
  ),
  STAGE_TOKEN_SECRET: optionalNonEmptyString,
  RATE_LIMIT_MAX_REQUESTS: z.coerce
    .number()
    .int()
    .positive()
    .default(DEFAULT_RATE_LIMIT_MAX_REQUESTS),
  RATE_LIMIT_WINDOW_MS: z.coerce
    .number()
    .int()
    .positive()
    .default(DEFAULT_RATE_LIMIT_WINDOW_MS),
});

export type ServerEnv = Readonly<{
  NODE_ENV: "development" | "test" | "production";
  AI_PROVIDER: AIProvider;
  ADAPTION_API_KEY: string | undefined;
  ADAPTION_BASE_URL: string;
  ADAPTION_MODEL: string;
  GEMINI_API_KEY: string | undefined;
  GEMINI_MODEL: string;
  STAGE_TOKEN_SECRET: string;
  RATE_LIMIT_MAX_REQUESTS: number;
  RATE_LIMIT_WINDOW_MS: number;
}>;

export type ProviderStatus = Readonly<{
  primaryProvider: AIProvider;
  hasFallback: boolean;
  mode: "live" | "degraded-offline";
}>;

let devEphemeralSecret: string | undefined;

function getDevEphemeralSecret(): string {
  if (!devEphemeralSecret) {
    devEphemeralSecret = randomBytes(32).toString("hex");
  }
  return devEphemeralSecret;
}

const serverEnvSchema = rawServerEnvSchema
  .superRefine((data, ctx) => {
    if (data.NODE_ENV === "production") {
      if (
        !data.STAGE_TOKEN_SECRET ||
        data.STAGE_TOKEN_SECRET.length < MIN_STAGE_TOKEN_SECRET_LENGTH
      ) {
        ctx.addIssue({
          code: "custom",
          path: ["STAGE_TOKEN_SECRET"],
          message: `STAGE_TOKEN_SECRET is required in production and must be at least ${MIN_STAGE_TOKEN_SECRET_LENGTH} characters.`,
        });
      }
      return;
    }

    if (
      data.STAGE_TOKEN_SECRET !== undefined &&
      data.STAGE_TOKEN_SECRET.length < MIN_STAGE_TOKEN_SECRET_LENGTH
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["STAGE_TOKEN_SECRET"],
        message: `STAGE_TOKEN_SECRET must be at least ${MIN_STAGE_TOKEN_SECRET_LENGTH} characters when set.`,
      });
    }
  })
  .transform((data): ServerEnv => {
    const stageTokenSecret =
      data.STAGE_TOKEN_SECRET ?? getDevEphemeralSecret();

    return Object.freeze({
      NODE_ENV: data.NODE_ENV,
      AI_PROVIDER: data.AI_PROVIDER,
      ADAPTION_API_KEY: data.ADAPTION_API_KEY,
      ADAPTION_BASE_URL: data.ADAPTION_BASE_URL,
      ADAPTION_MODEL: data.ADAPTION_MODEL,
      GEMINI_API_KEY: data.GEMINI_API_KEY,
      GEMINI_MODEL: data.GEMINI_MODEL,
      STAGE_TOKEN_SECRET: stageTokenSecret,
      RATE_LIMIT_MAX_REQUESTS: data.RATE_LIMIT_MAX_REQUESTS,
      RATE_LIMIT_WINDOW_MS: data.RATE_LIMIT_WINDOW_MS,
    });
  });

/**
 * Parses and validates server-only environment configuration using Zod.
 * Accepts an optional environment object override for isolated unit tests.
 */
export function getServerEnv(
  envSource: Record<string, string | undefined> = process.env
): ServerEnv {
  const result = serverEnvSchema.safeParse(envSource);
  if (!result.success) {
    const formatted = result.error.issues
      .map((issue) => `${issue.path.join(".") || "env"}: ${issue.message}`)
      .join("; ");
    throw new Error(`Invalid server environment configuration: ${formatted}`);
  }
  return result.data;
}

/**
 * Returns non-secret metadata describing the active AI reasoning provider state.
 * Never returns API keys, URLs with credentials, or signing secrets.
 */
export function getActiveProviderStatus(
  envSource: Record<string, string | undefined> = process.env
): ProviderStatus {
  const env = getServerEnv(envSource);
  const hasAdaptionKey = Boolean(env.ADAPTION_API_KEY);
  const hasGeminiKey = Boolean(env.GEMINI_API_KEY);

  if (env.AI_PROVIDER === "offline") {
    return Object.freeze({
      primaryProvider: "offline",
      hasFallback: false,
      mode: "degraded-offline",
    });
  }

  if (env.AI_PROVIDER === "adaption") {
    const hasLiveProvider = hasAdaptionKey || hasGeminiKey;
    return Object.freeze({
      primaryProvider: "adaption",
      hasFallback: hasGeminiKey,
      mode: hasLiveProvider ? "live" : "degraded-offline",
    });
  }

  const hasLiveProvider = hasGeminiKey || hasAdaptionKey;
  return Object.freeze({
    primaryProvider: "gemini",
    hasFallback: hasAdaptionKey,
    mode: hasLiveProvider ? "live" : "degraded-offline",
  });
}
