import { defineConfig, devices } from "@playwright/test";

const E2E_PORT = 3198;
const explicitBaseUrl = process.env.E2E_BASE_URL?.trim();
const baseURL = explicitBaseUrl
  ? explicitBaseUrl.replace(/\/+$/, "")
  : `http://127.0.0.1:${E2E_PORT}`;

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 60_000,
  expect: {
    timeout: 15_000,
  },
  reporter: "list",
  use: {
    baseURL,
    trace: "retain-on-failure",
    viewport: { width: 1440, height: 900 },
  },
  projects: [
    {
      name: "chromium",
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 1440, height: 900 },
      },
    },
  ],
  webServer: explicitBaseUrl
    ? undefined
    : {
        command: `node node_modules/next/dist/bin/next start -p ${E2E_PORT} -H 127.0.0.1`,
        url: `${baseURL}/api/health`,
        reuseExistingServer: false,
        timeout: 60_000,
        env: {
          ...process.env,
          AI_PROVIDER: process.env.E2E_LIVE === "1" ? "adaption" : "offline",
          STAGE_TOKEN_SECRET:
            process.env.STAGE_TOKEN_SECRET ??
            "e2e-playwright-signing-secret-min-32-chars",
          RATE_LIMIT_MAX_REQUESTS:
            process.env.RATE_LIMIT_MAX_REQUESTS ?? "200",
        },
      },
});
