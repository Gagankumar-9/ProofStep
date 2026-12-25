import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  normalizeLlmFlowchartMermaid,
  sanitizeMermaidDiagram,
} from "@/lib/security/mermaid-sanitizer";

describe("sanitizeMermaidDiagram", () => {
  it("keeps mermaid-sanitizer free of server-only and Node built-ins", () => {
    const src = readFileSync(
      path.resolve(process.cwd(), "src/lib/security/mermaid-sanitizer.ts"),
      "utf8"
    );
    expect(src).not.toContain("server-only");
    expect(src).not.toContain("node:");
  });

  it("allows valid flowchart TD, TB, and LR diagrams", () => {
    const td = [
      "flowchart TD",
      "  A[Parse Input Bounds] --> B{Sorted By Start?}",
      "  B -->|Yes| C[Push End To Min-Heap]",
      "  B -->|No| D[Sort First]",
    ].join("\n");
    expect(sanitizeMermaidDiagram(td)).toBe(
      [
        "flowchart TD",
        "A[Parse Input Bounds] --> B{Sorted By Start?}",
        "B -->|Yes| C[Push End To Min-Heap]",
        "B -->|No| D[Sort First]",
      ].join("\n")
    );

    const tb = "flowchart TB\n  A[Init] --> B[Verify]";
    expect(sanitizeMermaidDiagram(tb)).toBe("flowchart TB\nA[Init] --> B[Verify]");

    const lr = "flowchart LR\n  Start([Init]) ==> Mid[Check] -.-> Done[Return]";
    expect(sanitizeMermaidDiagram(lr)).toBe(
      "flowchart LR\nStart([Init]) ==> Mid[Check] -.-> Done[Return]"
    );
  });

  it("rejects XSS vectors, directives, and unsafe syntax", () => {
    const unsafeInputs = [
      'flowchart TD\n  A[Start] --> B[End]\n  click A "javascript:alert(1)"',
      '%%{init: {"theme": "base", "securityLevel": "loose"}}%%\nflowchart TD\n  A --> B',
      "flowchart TD\n  A[<script>alert(1)</script>] --> B[Safe]",
      'flowchart TD\n  A[<img src=x onerror=alert(1)>] --> B[End]',
      'flowchart TD\n  A[Link] --> B[href="https://evil.test"]',
      'flowchart TD\n  A[Run] --> B[data:text/html,xss]',
      'flowchart TD\n  A[Run] --> B[vbscript:msgbox(1)]',
      "flowchart TD\n  A[Start] --> B[End]\n  style A fill:#f00",
      "flowchart TD\n  A[Start] --> B[End]\n  classDef bad fill:#000",
      "flowchart TD\n  A[Start] --> B[End]\n  linkStyle 0 stroke:#f00",
      "flowchart TD\n  A[Eval] --> B[eval(alert)]",
      "graph TD\n  A[Only flowchart header allowed] --> B[End]",
      "flowchart TD\n  A[No edges here]",
      "",
      null,
      undefined,
    ];

    for (const candidate of unsafeInputs) {
      expect(sanitizeMermaidDiagram(candidate)).toBeNull();
    }
  });

  it("rejects oversized diagrams exceeding 30 lines or 2000 characters", () => {
    const thirtyOneLines = [
      "flowchart TD",
      ...Array.from({ length: 31 }, (_, i) => `  N${i}[Node ${i}] --> N${i + 1}[Node ${i + 1}]`),
    ].join("\n");
    expect(sanitizeMermaidDiagram(thirtyOneLines)).toBeNull();

    const overCharLimit = `flowchart TD\n  A[${"x".repeat(2000)}] --> B[End]`;
    expect(sanitizeMermaidDiagram(overCharLimit)).toBeNull();
  });

  it("normalizes harmless LLM Mermaid quirks while rejecting XSS vectors", () => {
    const llmQuirkDiagram = [
      "graph TD",
      "  A[Sort Intervals & Track] --> B{Heap Not Empty AND",
      "MinEnd <= CurrentStart?}",
      "  B -- Yes --> C[Reuse Dock]",
      "  B -- No --> D[Allocate Dock]",
    ].join("\n");

    const normalized = normalizeLlmFlowchartMermaid(llmQuirkDiagram);
    expect(normalized).not.toBeNull();
    expect(normalized).toContain("flowchart TD");
    expect(normalized).toContain("A[Sort Intervals & Track]");
    expect(normalized).toContain("{Heap Not Empty AND MinEnd lte CurrentStart?}");
    expect(normalized).toContain("B -->|Yes| C[Reuse Dock]");
    expect(normalized).toContain("B -->|No| D[Allocate Dock]");

    const unsafeVectors = [
      'graph TD\n  A[Start] --> B[End]\n  click A "javascript:alert(1)"',
      "graph TD\n  A[<script>alert(1)</script>] --> B[Safe]",
      "graph TD\n  A[<img src=x onerror=alert(1)>] --> B[End]",
      '%%{init: {"securityLevel": "loose"}}%%\ngraph TD\n  A --> B',
    ];
    for (const unsafe of unsafeVectors) {
      expect(normalizeLlmFlowchartMermaid(unsafe)).toBeNull();
    }
  });
});
