import fs from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";

const CAPTURE_SCREENSHOTS = process.env.CAPTURE_SCREENSHOTS === "1";
const SCREENSHOT_DIR = path.resolve(process.cwd(), "docs", "screenshots");

async function maybeCaptureScreenshot(
  page: Page,
  filename: string,
  options?: { fullPage?: boolean }
) {
  if (!CAPTURE_SCREENSHOTS) {
    return;
  }
  const fullPage = options?.fullPage ?? true;
  if (fullPage) {
    await page.evaluate(() => window.scrollTo(0, 0));
  }
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
  await page.screenshot({
    path: path.join(SCREENSHOT_DIR, filename),
    fullPage,
  });
}

function attachRuntimeErrorMonitors(page: Page) {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  let expectedStatusPattern: string | null = null;

  page.on("console", (msg) => {
    if (msg.type() === "error") {
      const text = msg.text();
      if (expectedStatusPattern && text.includes(expectedStatusPattern)) {
        expectedStatusPattern = null;
        return;
      }
      consoleErrors.push(text);
    }
  });

  page.on("pageerror", (error) => {
    pageErrors.push(error.message);
  });

  return {
    expectClean() {
      expect(pageErrors, "Uncaught browser page errors").toEqual([]);
      expect(consoleErrors, "Unexpected console.error logs").toEqual([]);
    },
    expectIntentionalStatusProbe(statusText: string) {
      expectedStatusPattern = statusText;
    },
  };
}

test.describe("ProofStep end-to-end verification", () => {
  test("verifies home accessibility, library filtering, full 4-stage studio mastery, dossier export, skill profile sync, and custom intake", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const monitor = attachRuntimeErrorMonitors(page);

    // 1. Home Page, Accessibility, Responsive Layout & Filtering
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/", { waitUntil: "networkidle" });

    await expect(page.locator("header")).toBeVisible();
    await expect(page.locator("main")).toBeVisible();
    await expect(page.locator("footer")).toBeVisible();
    expect(await page.locator("h1").count()).toBe(1);

    const desktopOverflow = await page.evaluate(
      () =>
        document.documentElement.scrollWidth >
        document.documentElement.clientWidth
    );
    expect(desktopOverflow).toBe(false);

    // Honest empty skill profile & full 8-problem catalog
    await expect(page.getByText("0 / 8 Curated Problems Mastered")).toBeVisible();
    await expect(page.getByText("Showing 8 of 8 problems")).toBeVisible();
    expect(await page.locator("#library article").count()).toBe(8);

    await maybeCaptureScreenshot(page, "01-home-library.png", {
      fullPage: true,
    });

    // Check mobile viewport horizontal overflow cleanly
    await page.setViewportSize({ width: 390, height: 844 });
    const mobileOverflow = await page.evaluate(
      () =>
        document.documentElement.scrollWidth >
        document.documentElement.clientWidth
    );
    expect(mobileOverflow).toBe(false);
    await page.setViewportSize({ width: 1440, height: 900 });

    // Search + Difficulty filter + Clear filters
    const searchInput = page.getByLabel("Search algorithmic problems");
    await searchInput.fill("Warehouse Dock");
    await expect(page.getByText("Showing 1 of 8 problems")).toBeVisible();

    await page
      .locator("#library")
      .getByRole("button", { name: "Intermediate", exact: true })
      .click();
    await expect(page.locator("#library article")).toHaveCount(1);

    await page.getByRole("button", { name: "Clear filters" }).click();
    await expect(page.getByText("Showing 8 of 8 problems")).toBeVisible();

    // Open Responsible AI dialog and dismiss via Escape
    await page
      .getByRole("banner")
      .getByRole("button", { name: "Responsible AI" })
      .click();
    const responsibleDialog = page.getByRole("dialog", {
      name: /Responsible AI, Security/i,
    });
    await expect(responsibleDialog).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(responsibleDialog).toBeHidden();

    // 2. Full 4-Stage Studio Journey on warehouse-dock-allocation
    await page.goto("/studio/warehouse-dock-allocation", {
      waitUntil: "networkidle",
    });

    const stepperNav = page.getByRole("navigation", {
      name: "Mastery stage stepper",
    });
    await expect(
      stepperNav.getByRole("button", { name: /02 Data Structure/i })
    ).toHaveAttribute("aria-disabled", "true");
    await expect(
      stepperNav.getByRole("button", { name: /03 Edge Cases/i })
    ).toHaveAttribute("aria-disabled", "true");
    await expect(
      stepperNav.getByRole("button", { name: /04 Synthesis/i })
    ).toHaveAttribute("aria-disabled", "true");

    // Verify Complexity Matrix & State-Trace Player anti-spoiler locks before progression
    await page.getByRole("tab", { name: /Complexity Matrix/i }).click();
    await expect(
      page.getByText("Locked Until Stage 02 · Data Structure")
    ).toBeVisible();

    await page.getByRole("tab", { name: /State-Trace Player/i }).click();
    await expect(
      page.getByText("Locked Until Stage 04 · Synthesis")
    ).toBeVisible();

    await page.getByRole("tab", { name: /Logic Flowchart/i }).click();

    // Run Live Guardrail Self-Test probes
    const inspector = page.getByRole("complementary", {
      name: /Responsible AI and security guardrail inspector/i,
    });
    await inspector
      .getByRole("button", { name: "Live Guardrail Self-Test" })
      .click();

    await inspector
      .getByRole("button", { name: "Test Anti-Spoiler" })
      .click();
    await expect(inspector.getByRole("status")).toContainText("code_request");

    await inspector
      .getByRole("button", { name: "Test Injection Defense" })
      .click();
    await expect(inspector.getByRole("status")).toContainText(
      "prompt_injection"
    );

    monitor.expectIntentionalStatusProbe("403");
    await inspector
      .getByRole("button", { name: "Test Stage-Skip Lock" })
      .click();
    await expect(inspector.getByRole("status")).toContainText(
      "HTTP 403 · stage_skip_attempt"
    );

    // Stage 01 (DECOMPOSE)
    await page
      .getByRole("button", { name: "Load Sample Draft (Demo)" })
      .click();
    await page.getByRole("button", { name: "Evaluate Reasoning" }).click();

    await expect(page.getByText("Stage Passed").first()).toBeVisible();
    await expect(
      stepperNav.getByRole("button", { name: /02 Data Structure/i })
    ).toHaveAttribute("aria-disabled", "false");

    await page.getByRole("tab", { name: /Logic Flowchart/i }).click();
    const flowchartSvg = page.getByRole("img", { name: /Logic flowchart/i });
    await expect(flowchartSvg).toBeVisible();
    const svgMetrics = await flowchartSvg.evaluate((el) => {
      const rect = el.getBoundingClientRect();
      return {
        width: rect.width,
        height: rect.height,
        hasNaN: el.innerHTML.includes("NaN"),
        nodeCount: el.querySelectorAll("text").length,
      };
    });
    expect(svgMetrics.width).toBeGreaterThan(100);
    expect(svgMetrics.height).toBeGreaterThan(100);
    expect(svgMetrics.hasNaN).toBe(false);
    expect(svgMetrics.nodeCount).toBeGreaterThanOrEqual(2);

    await maybeCaptureScreenshot(page, "02-studio-guardrails-flowchart.png", {
      fullPage: true,
    });

    // Stage 02 (DATA_STRUCTURE)
    await stepperNav.getByRole("button", { name: /02 Data Structure/i }).click();
    await page
      .getByRole("button", { name: "Load Sample Draft (Demo)" })
      .click();
    await page.getByRole("button", { name: "Evaluate Reasoning" }).click();

    await expect(page.getByText("Stage Passed").first()).toBeVisible();
    await expect(
      stepperNav.getByRole("button", { name: /03 Edge Cases/i })
    ).toHaveAttribute("aria-disabled", "false");

    await page.getByRole("tab", { name: /Complexity Matrix/i }).click();
    await expect(page.getByText("Complexity Comparison Matrix")).toBeVisible();
    await expect(page.locator("table")).toBeVisible();

    // Stage 03 (EDGE_CASES) -> Validate short inputs cleanly, then Edge-Case Fuzzer Lab
    await stepperNav.getByRole("button", { name: /03 Edge Cases/i }).click();
    await page.getByRole("tab", { name: /Edge-Case Fuzzer Lab/i }).click();

    await page.locator("#fuzzer-pseudocode-draft").fill("too short");
    await page.locator("#fuzzer-claimed-invariant").fill("ok");
    await page.getByRole("button", { name: "Run Edge-Case Fuzzer" }).click();
    await expect(
      page.getByText("Pseudocode must be at least 10 characters.")
    ).toBeVisible();
    await expect(
      page.getByText("Claimed invariant must be at least 5 characters.")
    ).toBeVisible();

    await page
      .getByRole("button", { name: "Load Naive Baseline (Demo)" })
      .click();
    await page.getByRole("button", { name: "Run Edge-Case Fuzzer" }).click();

    await expect(page.getByText("Cases Passed")).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Bring Findings to Socratic Coach" })
    ).toBeVisible();

    await maybeCaptureScreenshot(page, "03-edge-case-fuzzer.png", {
      fullPage: true,
    });

    await page
      .getByRole("button", { name: "Bring Findings to Socratic Coach" })
      .click();
    await expect(page.locator("#reasoning-composer")).not.toHaveValue("");

    await page
      .getByRole("button", { name: "Load Sample Draft (Demo)" })
      .click();
    await page.getByRole("button", { name: "Evaluate Reasoning" }).click();

    await expect(page.getByText("Stage Passed").first()).toBeVisible();
    await expect(
      stepperNav.getByRole("button", { name: /04 Synthesis/i })
    ).toHaveAttribute("aria-disabled", "false");

    // Stage 04 (SYNTHESIS), Trace Player & Study Dossier Download
    await stepperNav.getByRole("button", { name: /04 Synthesis/i }).click();
    await page.getByRole("tab", { name: /State-Trace Player/i }).click();
    await expect(page.getByText("Reference Execution Trace")).toBeVisible();
    await page.getByRole("button", { name: "Reset trace to first frame" }).click();
    await expect(page.getByText(/^Frame 1 \//)).toBeVisible();

    await page.getByRole("button", { name: "Next trace frame" }).click();
    await expect(page.getByText(/^Frame 2 \//)).toBeVisible();

    await page
      .getByRole("button", { name: "Load Sample Draft (Demo)" })
      .click();
    await page.getByRole("button", { name: "Evaluate Reasoning" }).click();

    await expect(
      page.getByText(/All Four Mastery Stages Verified/i)
    ).toBeVisible();
    await expect(page.getByText("4 / 4 passed")).toBeVisible();

    const scorecard = page.locator("#mastery-scorecard");
    await scorecard.scrollIntoViewIfNeeded();
    await maybeCaptureScreenshot(page, "04-mastery-trace-dossier.png", {
      fullPage: true,
    });

    const downloadPromise = page.waitForEvent("download");
    await scorecard
      .getByRole("button", { name: "Download Study Dossier (.md)" })
      .click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(
      /^proofstep-warehouse-dock-allocation-\d{4}-\d{2}-\d{2}\.md$/
    );

    const downloadedPath = await download.path();
    expect(downloadedPath).toBeTruthy();
    if (downloadedPath) {
      const dossierContent = fs.readFileSync(downloadedPath, "utf8");
      expect(dossierContent).toContain(
        "# ProofStep Study Dossier: Warehouse Dock Allocation"
      );
      expect(dossierContent).toContain(
        "| Dimension | Weight | Score | Weighted Contribution |"
      );
      expect(dossierContent).toContain(
        "Sort by Start Time + Min-Heap of End Times"
      );
      expect(dossierContent).not.toContain("<script");
    }

    // Persistence Across Reload & Skill Profile Sync on /
    await page.reload({ waitUntil: "networkidle" });
    await expect(page.getByText("Session restored")).toBeVisible();
    await expect(
      page.getByText(/All Four Mastery Stages Verified/i)
    ).toBeVisible();

    await page.goto("/", { waitUntil: "networkidle" });
    await expect(
      page.getByText("0 / 8 Curated Problems Mastered")
    ).toHaveCount(0);
    await expect(page.getByText("Aggregated from local verified sessions")).toBeVisible();

    const dockCard = page
      .locator("#library article")
      .filter({ hasText: "Warehouse Dock Allocation" });
    await expect(dockCard.getByText(/Mastered ·/)).toBeVisible();

    await maybeCaptureScreenshot(page, "05-skill-profile-mastered.png", {
      fullPage: true,
    });

    // 3. Custom Problem Intake Flow & Local Workspace Cleanup
    await page
      .getByRole("button", { name: "Paste Custom Problem" })
      .first()
      .click();
    const intakeDialog = page.getByRole("dialog", {
      name: /Structure an Algorithmic Statement/i,
    });
    await expect(intakeDialog).toBeVisible();

    await intakeDialog
      .getByRole("button", { name: "Load Sample Problem" })
      .click();
    await intakeDialog
      .getByRole("button", { name: "Structure & Open Studio" })
      .click();

    await page.waitForURL(/\/studio\/custom-/);
    await expect(
      page.getByRole("heading", { name: /Server Maintenance Window/i })
    ).toBeVisible();

    // Clear all local data via Responsible AI modal
    await page
      .getByRole("banner")
      .getByRole("button", { name: "Responsible AI" })
      .click();
    const modal = page.getByRole("dialog", {
      name: /Responsible AI, Security/i,
    });
    await modal
      .getByRole("button", { name: "Clear All Local Browser Data" })
      .click();
    await modal.getByRole("button", { name: "Confirm Clear" }).click();
    await expect(modal.getByText("Local workspace data cleared.")).toBeVisible();

    const storageEmpty = await page.evaluate(() => {
      return (
        window.localStorage.getItem("proofstep:studio-sessions:v1") === null &&
        window.localStorage.getItem("proofstep:custom-problems:v1") === null
      );
    });
    expect(storageEmpty).toBe(true);

    monitor.expectClean();
  });

  test("verifies security headers, opengraph PNG, error/404 routes, all curated studio pages, mobile modals/studio overflow, session reset, and tampered localStorage recovery", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const monitor = attachRuntimeErrorMonitors(page);

    // 1. Security Headers & Cache-Control on /api/health
    const healthRes = await page.request.get("/api/health");
    expect(healthRes.status()).toBe(200);
    const healthHeaders = healthRes.headers();
    expect(healthHeaders["x-content-type-options"]).toBe("nosniff");
    expect(healthHeaders["x-frame-options"]).toBe("DENY");
    expect(healthHeaders["content-security-policy"]).toContain("default-src 'self'");
    expect(healthHeaders["referrer-policy"]).toBe("strict-origin-when-cross-origin");
    expect(healthHeaders["permissions-policy"]).toContain("camera=()");
    expect(healthHeaders["x-powered-by"]).toBeUndefined();
    expect(healthHeaders["cache-control"]).toContain("no-store");

    // 2. OpenGraph PNG Image Route
    const ogRes = await page.request.get("/opengraph-image");
    expect(ogRes.status()).toBe(200);
    expect(ogRes.headers()["content-type"]).toContain("image/png");
    const ogBytes = await ogRes.body();
    expect(ogBytes.byteLength).toBeGreaterThan(1000);

    // 3. 404 Not Found & Missing Custom Slug Recovery
    monitor.expectIntentionalStatusProbe("404");
    const notFoundRes = await page.goto("/studio/does-not-exist", {
      waitUntil: "networkidle",
    });
    expect(notFoundRes?.status()).toBe(404);
    await expect(page.getByText("404 · Not Found")).toBeVisible();
    await page.getByRole("link", { name: "Return to Problem Library" }).click();
    await page.waitForURL(/\/$/);

    await page.goto("/studio/custom-missing-slug", { waitUntil: "networkidle" });
    await expect(
      page.getByRole("heading", {
        name: "Custom problem not found in this browser",
      })
    ).toBeVisible();
    await page.getByRole("link", { name: "Return to Problem Library" }).click();

    // 4. All 8 Curated Studio Pages Render Cleanly Without Double Branding
    const curatedTargets = [
      { slug: "warehouse-dock-allocation", title: "Warehouse Dock Allocation" },
      { slug: "telemetry-anomaly-window", title: "Telemetry Anomaly Window" },
      { slug: "subarray-budget-balancer", title: "Subarray Budget Balancer" },
      { slug: "build-dependency-resolver", title: "Build Dependency Resolver" },
      { slug: "config-scope-validator", title: "Config Scope Validator" },
      { slug: "minimum-relay-hops", title: "Minimum Relay Hops" },
      { slug: "cargo-ferry-planner", title: "Cargo Ferry Capacity Planner" },
      { slug: "release-threshold-search", title: "Release Threshold Search" },
    ];

    for (const target of curatedTargets) {
      const res = await page.goto(`/studio/${target.slug}`, {
        waitUntil: "domcontentloaded",
      });
      expect(res?.status()).toBe(200);
      await expect(
        page.getByRole("heading", { level: 1, name: target.title })
      ).toBeVisible();
      await expect(page).toHaveTitle(`${target.title} | ProofStep`);
    }

    // 5. Mobile 390x844 Anchors, Modal Focus Traps/Viewport Bounds & Studio Overflow
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/", { waitUntil: "networkidle" });

    // Anchor navigation
    await page.locator('a[href="#library"]').click();
    await expect(page.locator("#library")).toBeVisible();

    // Open CustomIntakeModal on mobile & verify bounds + focus trap + Escape
    await page
      .getByRole("button", { name: "Paste Custom Problem" })
      .first()
      .click();
    const intakeModal = page.getByRole("dialog", {
      name: /Structure an Algorithmic Statement/i,
    });
    await expect(intakeModal).toBeVisible();
    const intakeBox = await intakeModal.boundingBox();
    expect(intakeBox).not.toBeNull();
    expect(intakeBox!.width).toBeLessThanOrEqual(390);
    expect(intakeBox!.height).toBeLessThanOrEqual(844);

    const intakeFocusedInside = await page.evaluate(
      () => document.activeElement?.closest('[role="dialog"]') !== null
    );
    expect(intakeFocusedInside).toBe(true);
    await page.keyboard.press("Escape");
    await expect(intakeModal).toBeHidden();

    // Open ResponsibleAiModal from mobile footer & verify bounds + focus trap
    await page
      .getByRole("contentinfo")
      .getByRole("button", { name: /Responsible AI & Privacy/i })
      .click();
    const respModal = page.getByRole("dialog", {
      name: /Responsible AI, Security/i,
    });
    await expect(respModal).toBeVisible();
    const respBox = await respModal.boundingBox();
    expect(respBox).not.toBeNull();
    expect(respBox!.width).toBeLessThanOrEqual(390);
    expect(respBox!.height).toBeLessThanOrEqual(844);
    await page.keyboard.press("Tab");
    const respStillInside = await page.evaluate(
      () => document.activeElement?.closest('[role="dialog"]') !== null
    );
    expect(respStillInside).toBe(true);
    await page.keyboard.press("Escape");
    await expect(respModal).toBeHidden();

    // Studio mobile 390x844 horizontal overflow check
    await page.goto("/studio/warehouse-dock-allocation", {
      waitUntil: "networkidle",
    });
    const studioMobileOverflow = await page.evaluate(
      () =>
        document.documentElement.scrollWidth >
        document.documentElement.clientWidth
    );
    expect(studioMobileOverflow).toBe(false);

    // 6. Empty composer guard, Reset Session cancel/confirm, and tampered/corrupt localStorage recovery
    await page.setViewportSize({ width: 1440, height: 900 });
    await expect(
      page.getByRole("button", { name: "Evaluate Reasoning" })
    ).toBeDisabled();

    // Pass Stage 01 to test Reset Session confirmation flow
    await page
      .getByRole("button", { name: "Load Sample Draft (Demo)" })
      .click();
    await page.getByRole("button", { name: "Evaluate Reasoning" }).click();
    const stepperNav = page.getByRole("navigation", {
      name: "Mastery stage stepper",
    });
    await expect(
      stepperNav.getByRole("button", { name: /02 Data Structure/i })
    ).toHaveAttribute("aria-disabled", "false");

    await page.getByRole("button", { name: "Reset Session" }).click();
    await page.getByRole("button", { name: "Cancel" }).click();
    await expect(
      stepperNav.getByRole("button", { name: /02 Data Structure/i })
    ).toHaveAttribute("aria-disabled", "false");

    await page.getByRole("button", { name: "Reset Session" }).click();
    await page.getByRole("button", { name: "Confirm Reset" }).click();
    await expect(
      stepperNav.getByRole("button", { name: /02 Data Structure/i })
    ).toHaveAttribute("aria-disabled", "true");

    // Corrupt localStorage with malformed JSON -> safe fallback
    await page.evaluate(() => {
      window.localStorage.setItem(
        "proofstep:studio-sessions:v1",
        "{not-valid-json"
      );
    });
    await page.reload({ waitUntil: "networkidle" });
    await expect(
      stepperNav.getByRole("button", { name: /02 Data Structure/i })
    ).toHaveAttribute("aria-disabled", "true");

    // Tamper localStorage with non-contiguous unlockedStages -> safely rejected
    await page.evaluate(() => {
      const tampered = [
        {
          schemaVersion: 1,
          problemId: "warehouse-dock-allocation",
          progress: {
            schemaVersion: 1,
            problemId: "warehouse-dock-allocation",
            currentStage: "SYNTHESIS",
            unlockedStages: ["DECOMPOSE", "SYNTHESIS"],
            completedStages: ["DECOMPOSE"],
            stageBestScores: { DECOMPOSE: 95 },
            rubricScores: {
              decomposition: 95,
              dataStructure: 0,
              edgeCases: 0,
              complexity: 0,
            },
            stageToken: "forged.token",
            guardrailEventsCount: 0,
            updatedAt: "2026-12-24T12:00:00.000Z",
          },
          turns: [],
          selectedDataStructure: "",
          pseudocodeDraft: "",
          claimedInvariant: "",
          edgeFuzzResult: null,
          latestFlowchartMermaid: null,
          latestTraceHighlightStep: null,
          latestProviderMeta: null,
          latestGuardrail: null,
          savedAt: "2026-12-24T12:00:00.000Z",
        },
      ];
      window.localStorage.setItem(
        "proofstep:studio-sessions:v1",
        JSON.stringify(tampered)
      );
    });
    await page.reload({ waitUntil: "networkidle" });
    await expect(
      stepperNav.getByRole("button", { name: /02 Data Structure/i })
    ).toHaveAttribute("aria-disabled", "true");
    await expect(
      stepperNav.getByRole("button", { name: /04 Synthesis/i })
    ).toHaveAttribute("aria-disabled", "true");
    await expect(page.getByText("Session restored")).toHaveCount(0);

    monitor.expectClean();
  });
});
