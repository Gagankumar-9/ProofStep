import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();

function listFilesRecursive(dir: string): string[] {
  const entries = readdirSync(dir);
  const collected: string[] = [];

  for (const entry of entries) {
    const fullPath = path.join(dir, entry);
    const stats = statSync(fullPath);
    if (stats.isDirectory()) {
      collected.push(...listFilesRecursive(fullPath));
    } else {
      collected.push(fullPath);
    }
  }

  return collected;
}

function readUtf8(filePath: string): string {
  return readFileSync(filePath, "utf8");
}

function rel(filePath: string): string {
  return path.relative(ROOT, filePath).replace(/\\/g, "/");
}

describe("Static red-team security & architectural audit", () => {
  it("enforces zero unsafe DOM or dynamic-eval sinks across src/", () => {
    const forbiddenSinks = [
      "dangerously" + "SetInnerHTML",
      ".inner" + "HTML",
      "outer" + "HTML",
      "document." + "write",
      "ev" + "al(",
      "new Func" + "tion(",
    ];

    const files = listFilesRecursive(path.join(ROOT, "src"));
    for (const file of files) {
      const content = readUtf8(file);
      for (const sink of forbiddenSinks) {
        expect(
          content.includes(sink),
          `Forbidden DOM/eval sink "${sink}" found in ${rel(file)}`
        ).toBe(false);
      }
    }
  });

  it("enforces zero client secret env names or literal token prefixes across src/, tests/, and scripts/", () => {
    const forbiddenTokens = [
      "NEXT_PUBLIC_" + "ADAPTION",
      "NEXT_PUBLIC_" + "GEMINI",
      "NEXT_PUBLIC_" + "STAGE_TOKEN",
      "pt_" + "live_",
      "AIza" + "Sy",
    ];

    const roots = ["src", "tests", "scripts"].map((dir) =>
      path.join(ROOT, dir)
    );
    for (const dir of roots) {
      const files = listFilesRecursive(dir);
      for (const file of files) {
        const content = readUtf8(file);
        for (const token of forbiddenTokens) {
          expect(
            content.includes(token),
            `Secret identifier "${token}" leaked in ${rel(file)}`
          ).toBe(false);
        }
      }
    }
  });

  it("isolates client components, storage modules, and studio helpers from server-only boundaries", () => {
    const restrictedModules = [
      "server-only",
      "node:crypto",
      "@/lib/env",
      "@/lib/ai/gateway",
      "@/lib/ai/prompts",
      "@/lib/security/stage-token",
      "@/lib/http/handlers",
    ];

    const clientDirs = [
      path.join(ROOT, "src", "components"),
      path.join(ROOT, "src", "lib", "storage"),
      path.join(ROOT, "src", "lib", "studio"),
    ];

    const clientFiles = [
      ...clientDirs.flatMap((dir) => listFilesRecursive(dir)),
      path.join(ROOT, "src", "lib", "http", "client.ts"),
    ];

    for (const file of clientFiles) {
      const content = readUtf8(file);
      for (const mod of restrictedModules) {
        const importPattern = new RegExp(
          `(?:from\\s+["']${mod.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}["']|import\\s+["']${mod.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}["'])`
        );
        expect(
          importPattern.test(content),
          `Client module ${rel(file)} must not import "${mod}"`
        ).toBe(false);
      }
    }
  });

  it("enforces Node runtime, force-dynamic, and AI maxDuration=30 across all API routes", () => {
    const apiDir = path.join(ROOT, "src", "app", "api");
    const routeFiles = listFilesRecursive(apiDir).filter((file) =>
      file.endsWith("route.ts")
    );

    expect(routeFiles.length).toBeGreaterThanOrEqual(4);

    const aiBackedRoutes = new Set(["coach", "edge-fuzz", "intake"]);

    for (const file of routeFiles) {
      const content = readUtf8(file);
      const routeName = path.basename(path.dirname(file));

      expect(
        /export\s+const\s+runtime\s*=\s*["']nodejs["']/.test(content),
        `Route ${rel(file)} must export runtime = "nodejs"`
      ).toBe(true);

      expect(
        /export\s+const\s+dynamic\s*=\s*["']force-dynamic["']/.test(content),
        `Route ${rel(file)} must export dynamic = "force-dynamic"`
      ).toBe(true);

      if (aiBackedRoutes.has(routeName)) {
        expect(
          /export\s+const\s+maxDuration\s*=\s*30\b/.test(content),
          `AI-backed route ${rel(file)} must export maxDuration = 30`
        ).toBe(true);
      }
    }
  });

  it("excludes external mermaid runtime packages in favor of React JSX SVG rendering", () => {
    const pkgRaw = readUtf8(path.join(ROOT, "package.json"));
    const pkg = JSON.parse(pkgRaw) as {
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
    };

    expect(pkg.dependencies?.mermaid).toBeUndefined();
    expect(pkg.devDependencies?.mermaid).toBeUndefined();
  });

  it("enforces zero disallowed styling or placeholder markers in src/", () => {
    const forbiddenMarkers = [
      "backdrop-" + "blur",
      "TO" + "DO",
      "FIX" + "ME",
      "lorem " + "ipsum",
    ];

    const files = listFilesRecursive(path.join(ROOT, "src"));
    for (const file of files) {
      const content = readUtf8(file);
      for (const marker of forbiddenMarkers) {
        expect(
          content.includes(marker),
          `Disallowed marker "${marker}" found in ${rel(file)}`
        ).toBe(false);
      }
    }
  });
});
