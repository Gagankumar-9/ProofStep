import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { buildOfflineCoachDraft } from "@/lib/ai/offline-engine";
import { CURATED_PROBLEMS } from "@/lib/data/problems";
import { COACHING_STAGES } from "@/lib/domain/types";
import { parseSafeFlowchart } from "@/lib/studio/flowchart-parser";

describe("parseSafeFlowchart", () => {
  it("keeps flowchart-parser free of server-only and node:* imports", () => {
    const src = readFileSync(
      path.resolve(process.cwd(), "src/lib/studio/flowchart-parser.ts"),
      "utf8"
    );
    expect(src).not.toContain("server-only");
    expect(src).not.toContain("node:");
  });

  it("parses TD, TB, and LR diagrams with node shapes, edge styles, labels, and chained edges", () => {
    const tdDiagram = [
      "flowchart TD",
      '  A(["Start"]) --> B["Read Bounds"] --> C{Sorted?}',
      "  C -->|Yes| D(Run Two Pointers)",
      "  C -.->|No| E[Sort Array]",
      "  E ==> D",
    ].join("\n");

    const parsedTd = parseSafeFlowchart(tdDiagram);
    expect(parsedTd).not.toBeNull();
    if (!parsedTd) {
      return;
    }

    expect(parsedTd.direction).toBe("TD");
    expect(parsedTd.nodes).toHaveLength(5);
    expect(parsedTd.edges).toHaveLength(5);

    const byId = new Map(parsedTd.nodes.map((n) => [n.id, n]));
    expect(byId.get("A")?.shape).toBe("stadium");
    expect(byId.get("A")?.label).toBe("Start");
    expect(byId.get("B")?.shape).toBe("rect");
    expect(byId.get("C")?.shape).toBe("diamond");
    expect(byId.get("D")?.shape).toBe("rounded");

    expect(parsedTd.edges[2]).toMatchObject({
      from: "C",
      to: "D",
      label: "Yes",
      style: "solid",
    });
    expect(parsedTd.edges[3]).toMatchObject({
      from: "C",
      to: "E",
      label: "No",
      style: "dashed",
    });
    expect(parsedTd.edges[4]).toMatchObject({
      from: "E",
      to: "D",
      label: null,
      style: "thick",
    });

    const tbDiagram = "flowchart TB\n  A[Init] -- step --> B[End]";
    const parsedTb = parseSafeFlowchart(tbDiagram);
    expect(parsedTb?.direction).toBe("TB");
    expect(parsedTb?.edges[0]?.label).toBe("step");

    const lrDiagram = "flowchart LR\n  A[Left] --> B[Right]";
    expect(parseSafeFlowchart(lrDiagram)?.direction).toBe("LR");
  });

  it("handles cyclic flowcharts cleanly without infinite loops", () => {
    const cyclic = [
      "flowchart TD",
      "  A[Check Queue] --> B[Pop Node]",
      "  B --> C[Update Neighbors]",
      "  C -->|loop| A",
    ].join("\n");

    const parsed = parseSafeFlowchart(cyclic);
    expect(parsed).not.toBeNull();
    expect(parsed?.nodes).toHaveLength(3);
    expect(parsed?.edges).toHaveLength(3);
  });

  it("handles nested parentheses inside rounded node labels cleanly", () => {
    const nested =
      "flowchart TD\n  A(Sort intervals in O(N log N)) --> B(Push end time in O(log N))";
    const parsed = parseSafeFlowchart(nested);
    expect(parsed).not.toBeNull();
    expect(parsed?.nodes[0]?.label).toBe("Sort intervals in O(N log N)");
    expect(parsed?.nodes[1]?.label).toBe("Push end time in O(log N)");
    expect(parsed?.edges).toHaveLength(1);
  });

  it("strictly returns null on XSS vectors and invalid diagrams", () => {
    const unsafe = [
      'flowchart TD\n  A[Start] --> B[End]\n  click A "javascript:alert(1)"',
      "flowchart TD\n  A[<script>alert(1)</script>] --> B[End]",
      '%%{init: {"securityLevel": "loose"}}%%\nflowchart TD\n  A --> B',
      "flowchart TD\n  A[Start] --> B[End]\n  style A fill:#f00",
      "flowchart TD\n  A[Standalone node]",
      null,
      undefined,
    ];

    for (const candidate of unsafe) {
      expect(parseSafeFlowchart(candidate)).toBeNull();
    }
  });

  it("parses every offline-generated flowchart across all 8 curated problems and 4 stages", () => {
    for (const problem of CURATED_PROBLEMS) {
      for (const stage of COACHING_STAGES) {
        const draft = buildOfflineCoachDraft({
          problem,
          stage,
          userMessage:
            "Analyzing input bounds <= 10^5, optimal O(n log n) invariant, and boundary guards.",
        });

        const parsed = parseSafeFlowchart(draft.flowchartMermaid);
        expect(parsed).not.toBeNull();
        expect(parsed?.nodes.length).toBeGreaterThanOrEqual(2);
        expect(parsed?.edges.length).toBeGreaterThanOrEqual(1);
      }
    }
  });
});
