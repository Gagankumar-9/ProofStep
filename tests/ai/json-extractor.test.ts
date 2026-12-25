import { describe, expect, it } from "vitest";
import { z } from "zod";
import {
  extractJsonObjectText,
  parseStructuredJson,
} from "@/lib/ai/json-extractor";

const SampleSchema = z.object({
  score: z.number().int().min(0).max(100),
  note: z.string().min(1),
  tags: z.array(z.string()),
});

describe("extractJsonObjectText and parseStructuredJson", () => {
  it("parses raw JSON cleanly", () => {
    const raw = '{"score": 88, "note": "valid invariant", "tags": ["heap"]}';
    expect(extractJsonObjectText(raw)).toBe(raw);
    expect(parseStructuredJson(raw, SampleSchema)).toEqual({
      ok: true,
      data: { score: 88, note: "valid invariant", tags: ["heap"] },
    });
  });

  it("extracts JSON from markdown code fences even when strings contain backticks", () => {
    const raw = [
      "Here is the evaluation:",
      "```json",
      '{"score": 91, "note": "Use ```pseudocode``` carefully", "tags": ["bfs"]}',
      "```",
      "Let me know if you need more detail.",
    ].join("\n");

    const parsed = parseStructuredJson(raw, SampleSchema);
    expect(parsed).toEqual({
      ok: true,
      data: {
        score: 91,
        note: "Use ```pseudocode``` carefully",
        tags: ["bfs"],
      },
    });
  });

  it("extracts outer JSON objects containing nested objects and markdown code fences inside string fields", () => {
    const NestedSchema = z.object({
      prompt: z.string(),
      nested: z.object({ x: z.number() }),
    });
    const raw = JSON.stringify({
      prompt: "```python\ndef solve():\n  return 1\n```",
      nested: { x: 42 },
    });

    const parsed = parseStructuredJson(raw, NestedSchema);
    expect(parsed).toEqual({
      ok: true,
      data: {
        prompt: "```python\ndef solve():\n  return 1\n```",
        nested: { x: 42 },
      },
    });
  });

  it("handles leading prose quotes and braces nested inside quoted string fields", () => {
    const raw =
      'Here is "the" structured result: {"score": 76, "note": "Check {a} and \\"}\\" edge", "tags": ["dp", "0/1"]} Thanks!';

    const parsed = parseStructuredJson(raw, SampleSchema);
    expect(parsed).toEqual({
      ok: true,
      data: {
        score: 76,
        note: 'Check {a} and "}" edge',
        tags: ["dp", "0/1"],
      },
    });
  });

  it("recovers from trailing commas while preserving comma-brace inside strings", () => {
    const raw = `{
      "score": 82,
      "note": "keep literal ,} inside string",
      "tags": ["deque", "window",],
    }`;

    const parsed = parseStructuredJson(raw, SampleSchema);
    expect(parsed).toEqual({
      ok: true,
      data: {
        score: 82,
        note: "keep literal ,} inside string",
        tags: ["deque", "window"],
      },
    });
  });

  it("fails cleanly without throwing on unparseable or schema-invalid payloads", () => {
    expect(extractJsonObjectText("")).toBeNull();
    expect(extractJsonObjectText("no json braces here")).toBeNull();

    const invalidSyntax = parseStructuredJson("{score: invalid}", SampleSchema);
    expect(invalidSyntax.ok).toBe(false);

    const schemaMismatch = parseStructuredJson(
      '{"score": 150, "note": "too high", "tags": []}',
      SampleSchema
    );
    expect(schemaMismatch.ok).toBe(false);
    if (!schemaMismatch.ok) {
      expect(schemaMismatch.error).toContain("score");
    }
  });
});
