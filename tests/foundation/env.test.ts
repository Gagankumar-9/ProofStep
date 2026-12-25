import { describe, expect, it } from "vitest";
import { getActiveProviderStatus, getServerEnv } from "@/lib/env";

const VALID_SECRET = "a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4";

describe("getServerEnv", () => {
  it("applies defaults and returns a frozen object when optional vars are omitted in development", () => {
    const env = getServerEnv({ NODE_ENV: "development" });

    expect(Object.isFrozen(env)).toBe(true);
    expect(env.NODE_ENV).toBe("development");
    expect(env.AI_PROVIDER).toBe("adaption");
    expect(env.ADAPTION_BASE_URL).toBe("https://api.prod.adaptionlabs.ai/api/v1");
    expect(env.ADAPTION_MODEL).toBe("gemma-4-31b-it");
    expect(env.GEMINI_MODEL).toBe("gemini-2.5-flash");
    expect(env.RATE_LIMIT_MAX_REQUESTS).toBe(30);
    expect(env.RATE_LIMIT_WINDOW_MS).toBe(60_000);
    expect(env.ADAPTION_API_KEY).toBeUndefined();
    expect(env.GEMINI_API_KEY).toBeUndefined();
    expect(env.STAGE_TOKEN_SECRET.length).toBeGreaterThanOrEqual(32);
  });

  it("treats blank optional API keys from .env.example as undefined", () => {
    const env = getServerEnv({
      NODE_ENV: "development",
      ADAPTION_API_KEY: "",
      GEMINI_API_KEY: "   ",
      STAGE_TOKEN_SECRET: "",
    });

    expect(env.ADAPTION_API_KEY).toBeUndefined();
    expect(env.GEMINI_API_KEY).toBeUndefined();
    expect(env.STAGE_TOKEN_SECRET.length).toBeGreaterThanOrEqual(32);
  });

  it("rejects invalid AI_PROVIDER values", () => {
    expect(() =>
      getServerEnv({ NODE_ENV: "development", AI_PROVIDER: "openai" })
    ).toThrow(/AI_PROVIDER/);

    expect(() =>
      getServerEnv({ NODE_ENV: "development", AI_PROVIDER: "" })
    ).toThrow(/AI_PROVIDER/);
  });

  it("enforces positive integer rate limit values", () => {
    const valid = getServerEnv({
      NODE_ENV: "development",
      RATE_LIMIT_MAX_REQUESTS: "45",
      RATE_LIMIT_WINDOW_MS: "120000",
    });
    expect(valid.RATE_LIMIT_MAX_REQUESTS).toBe(45);
    expect(valid.RATE_LIMIT_WINDOW_MS).toBe(120_000);

    for (const invalid of ["0", "-5", "12.5", "abc", ""]) {
      expect(() =>
        getServerEnv({
          NODE_ENV: "development",
          RATE_LIMIT_MAX_REQUESTS: invalid,
        })
      ).toThrow(/RATE_LIMIT_MAX_REQUESTS/);

      expect(() =>
        getServerEnv({
          NODE_ENV: "development",
          RATE_LIMIT_WINDOW_MS: invalid,
        })
      ).toThrow(/RATE_LIMIT_WINDOW_MS/);
    }
  });

  it("rejects invalid ADAPTION_BASE_URL values", () => {
    expect(() =>
      getServerEnv({
        NODE_ENV: "development",
        ADAPTION_BASE_URL: "not-a-url",
      })
    ).toThrow(/ADAPTION_BASE_URL/);

    expect(() =>
      getServerEnv({
        NODE_ENV: "development",
        ADAPTION_BASE_URL: "ftp://api.adaptionlabs.ai/v1",
      })
    ).toThrow(/ADAPTION_BASE_URL/);
  });

  describe("STAGE_TOKEN_SECRET behavior in development vs production", () => {
    it("generates a consistent ephemeral CSPRNG secret in development when unset", () => {
      const first = getServerEnv({ NODE_ENV: "development" });
      const second = getServerEnv({ NODE_ENV: "test" });

      expect(first.STAGE_TOKEN_SECRET.length).toBeGreaterThanOrEqual(32);
      expect(first.STAGE_TOKEN_SECRET).toBe(second.STAGE_TOKEN_SECRET);
    });

    it("rejects an explicitly provided short STAGE_TOKEN_SECRET in development", () => {
      expect(() =>
        getServerEnv({
          NODE_ENV: "development",
          STAGE_TOKEN_SECRET: "too-short-secret",
        })
      ).toThrow(/STAGE_TOKEN_SECRET/);
    });

    it("requires STAGE_TOKEN_SECRET of at least 32 characters in production", () => {
      expect(() => getServerEnv({ NODE_ENV: "production" })).toThrow(
        /STAGE_TOKEN_SECRET/
      );

      expect(() =>
        getServerEnv({
          NODE_ENV: "production",
          STAGE_TOKEN_SECRET: "",
        })
      ).toThrow(/STAGE_TOKEN_SECRET/);

      expect(() =>
        getServerEnv({
          NODE_ENV: "production",
          STAGE_TOKEN_SECRET: "x".repeat(31),
        })
      ).toThrow(/STAGE_TOKEN_SECRET/);

      const prod = getServerEnv({
        NODE_ENV: "production",
        STAGE_TOKEN_SECRET: VALID_SECRET,
      });
      expect(prod.STAGE_TOKEN_SECRET).toBe(VALID_SECRET);
    });
  });
});

describe("getActiveProviderStatus", () => {
  it("never leaks raw API keys or signing secrets", () => {
    const adaptionSecret = "sk-adaption-super-secret-value-123";
    const geminiSecret = "AIza-gemini-super-secret-value-456";
    const status = getActiveProviderStatus({
      NODE_ENV: "production",
      AI_PROVIDER: "adaption",
      ADAPTION_API_KEY: adaptionSecret,
      GEMINI_API_KEY: geminiSecret,
      STAGE_TOKEN_SECRET: VALID_SECRET,
    });

    const serialized = JSON.stringify(status);
    expect(Object.isFrozen(status)).toBe(true);
    expect(Object.keys(status).sort()).toEqual([
      "hasFallback",
      "mode",
      "primaryProvider",
    ]);
    expect(serialized).not.toContain(adaptionSecret);
    expect(serialized).not.toContain(geminiSecret);
    expect(serialized).not.toContain(VALID_SECRET);
  });

  it("reports live and degraded-offline states accurately across providers", () => {
    expect(
      getActiveProviderStatus({
        NODE_ENV: "development",
        AI_PROVIDER: "adaption",
        ADAPTION_API_KEY: "adp-key",
        GEMINI_API_KEY: "gem-key",
      })
    ).toEqual({
      primaryProvider: "adaption",
      hasFallback: true,
      mode: "live",
    });

    expect(
      getActiveProviderStatus({
        NODE_ENV: "development",
        AI_PROVIDER: "adaption",
        ADAPTION_API_KEY: "adp-key",
      })
    ).toEqual({
      primaryProvider: "adaption",
      hasFallback: false,
      mode: "live",
    });

    expect(
      getActiveProviderStatus({
        NODE_ENV: "development",
        AI_PROVIDER: "adaption",
        GEMINI_API_KEY: "gem-key",
      })
    ).toEqual({
      primaryProvider: "adaption",
      hasFallback: true,
      mode: "live",
    });

    expect(
      getActiveProviderStatus({
        NODE_ENV: "development",
        AI_PROVIDER: "adaption",
      })
    ).toEqual({
      primaryProvider: "adaption",
      hasFallback: false,
      mode: "degraded-offline",
    });

    expect(
      getActiveProviderStatus({
        NODE_ENV: "development",
        AI_PROVIDER: "gemini",
        GEMINI_API_KEY: "gem-key",
      })
    ).toEqual({
      primaryProvider: "gemini",
      hasFallback: false,
      mode: "live",
    });

    expect(
      getActiveProviderStatus({
        NODE_ENV: "development",
        AI_PROVIDER: "gemini",
      })
    ).toEqual({
      primaryProvider: "gemini",
      hasFallback: false,
      mode: "degraded-offline",
    });

    expect(
      getActiveProviderStatus({
        NODE_ENV: "development",
        AI_PROVIDER: "offline",
        ADAPTION_API_KEY: "adp-key",
        GEMINI_API_KEY: "gem-key",
      })
    ).toEqual({
      primaryProvider: "offline",
      hasFallback: false,
      mode: "degraded-offline",
    });
  });
});
