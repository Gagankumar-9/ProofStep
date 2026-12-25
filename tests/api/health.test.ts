import { describe, expect, it } from "vitest";
import { getServerEnv } from "@/lib/env";
import { handleHealthRequest } from "@/lib/http/handlers";

const ADAPTION_SECRET = "adp-top-secret-key-998877";
const GEMINI_SECRET = "AIza-top-secret-gemini-665544";
const SIGNING_SECRET = "s3cr3t-hmac-signing-key-minimum-32-chars";

describe("GET /api/health handler", () => {
  it("returns HTTP 200 with no-store caching and curated problem count without leaking secrets", async () => {
    const env = getServerEnv({
      NODE_ENV: "production",
      AI_PROVIDER: "adaption",
      ADAPTION_API_KEY: ADAPTION_SECRET,
      GEMINI_API_KEY: GEMINI_SECRET,
      STAGE_TOKEN_SECRET: SIGNING_SECRET,
    });

    const response = handleHealthRequest({ envOverride: env });

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store, max-age=0");
    expect(response.headers.get("content-type")).toContain("application/json");

    const rawText = await response.text();
    expect(rawText).not.toContain(ADAPTION_SECRET);
    expect(rawText).not.toContain(GEMINI_SECRET);
    expect(rawText).not.toContain(SIGNING_SECRET);

    const payload = JSON.parse(rawText) as {
      status: string;
      timestamp: string;
      curatedProblemCount: number;
      providerStatus: {
        primaryProvider: string;
        hasFallback: boolean;
        mode: string;
      };
    };

    expect(payload.status).toBe("ok");
    expect(Number.isNaN(Date.parse(payload.timestamp))).toBe(false);
    expect(payload.curatedProblemCount).toBe(8);
    expect(payload.providerStatus).toEqual({
      primaryProvider: "adaption",
      hasFallback: true,
      mode: "live",
    });
  });

  it("reports degraded-offline mode cleanly when no provider keys are set", async () => {
    const env = getServerEnv({
      NODE_ENV: "test",
      AI_PROVIDER: "adaption",
    });

    const response = handleHealthRequest({ envOverride: env });
    const payload = (await response.json()) as {
      providerStatus: { primaryProvider: string; hasFallback: boolean; mode: string };
    };

    expect(payload.providerStatus).toEqual({
      primaryProvider: "adaption",
      hasFallback: false,
      mode: "degraded-offline",
    });
  });
});
