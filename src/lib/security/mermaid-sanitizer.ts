const MAX_DIAGRAM_CHARS = 2000;
const MAX_DIAGRAM_LINES = 30;

const HEADER_REGEX = /^flowchart\s+(TD|TB|LR)$/;
const EDGE_REGEX = /(-->|-.->|==>)/;
const SAFE_LINE_CHARS_REGEX = /^[A-Za-z0-9_.\s\[\]()\-|>="':+,/*{}?&]+$/;
const NODE_OR_SUBGRAPH_LINE_REGEX =
  /^(?:subgraph\s+[A-Za-z0-9_.\s\[\]"':-]+|end|direction\s+(?:TD|TB|LR|RL)|[A-Za-z0-9_]+(?:\[[^\]]+\]|\([^)]+\)|\{[^}]+\})?)$/;

const DANGEROUS_DIRECTIVES: ReadonlyArray<RegExp> = [
  /%%\{/,
  /(?:^|;)\s*click\s+/im,
  /\bhref\b/i,
  /javascript:/i,
  /vbscript:/i,
  /data:/i,
  /<script/i,
  /<\/script/i,
  /<iframe/i,
  /<svg/i,
  /<img/i,
  /\bonerror\b/i,
  /\bonload\b/i,
  /\bonclick\b/i,
  /\beval\s*\(/i,
  /(?:^|;)\s*style\s+/im,
  /(?:^|;)\s*classdef\s+/im,
  /(?:^|;)\s*linkstyle\s+/im,
];

/**
 * Validates and normalizes a Mermaid flowchart diagram, rejecting scriptable
 * directives, click handlers, HTML tags, oversized inputs, and invalid syntax.
 */
export function sanitizeMermaidDiagram(
  raw: string | null | undefined
): string | null {
  if (typeof raw !== "string") {
    return null;
  }

  const trimmed = raw.trim();
  if (trimmed.length === 0 || trimmed.length > MAX_DIAGRAM_CHARS) {
    return null;
  }

  for (const pattern of DANGEROUS_DIRECTIVES) {
    if (pattern.test(trimmed)) {
      return null;
    }
  }

  const lines = trimmed
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  if (lines.length < 2 || lines.length > MAX_DIAGRAM_LINES) {
    return null;
  }

  const firstLine = lines[0];
  if (!firstLine) {
    return null;
  }

  const headerMatch = HEADER_REGEX.exec(firstLine);
  if (!headerMatch) {
    return null;
  }

  const normalizedHeader = `flowchart ${headerMatch[1]}`;
  const bodyLines = lines.slice(1);
  let hasEdge = false;

  for (const line of bodyLines) {
    if (line.includes("<")) {
      return null;
    }
    if (!SAFE_LINE_CHARS_REGEX.test(line)) {
      return null;
    }

    if (EDGE_REGEX.test(line)) {
      hasEdge = true;
      continue;
    }

    // Disallow stray `>` outside Mermaid arrow syntax
    if (line.includes(">")) {
      return null;
    }

    if (!NODE_OR_SUBGRAPH_LINE_REGEX.test(line)) {
      return null;
    }
  }

  if (!hasEdge) {
    return null;
  }

  return [normalizedHeader, ...bodyLines].join("\n");
}

function collapseMultilineBracketLabels(source: string): string {
  let result = "";
  let bracketDepth = 0;
  let braceDepth = 0;
  let parenDepth = 0;

  for (let i = 0; i < source.length; i += 1) {
    const ch = source.charAt(i);
    if (ch === "[") {
      bracketDepth += 1;
    } else if (ch === "]" && bracketDepth > 0) {
      bracketDepth -= 1;
    } else if (ch === "{") {
      braceDepth += 1;
    } else if (ch === "}" && braceDepth > 0) {
      braceDepth -= 1;
    } else if (ch === "(") {
      parenDepth += 1;
    } else if (ch === ")" && parenDepth > 0) {
      parenDepth -= 1;
    }

    if (
      (ch === "\n" || ch === "\r") &&
      (bracketDepth > 0 || braceDepth > 0 || parenDepth > 0)
    ) {
      if (!result.endsWith(" ")) {
        result += " ";
      }
      continue;
    }

    result += ch;
  }

  return result;
}

function sanitizeLabelContent(label: string): string {
  return label
    .replace(/`/g, "")
    .replace(/<=/g, " lte ")
    .replace(/>=/g, " gte ")
    .replace(/\s<\s/g, " lt ")
    .replace(/\s>\s/g, " gt ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Safely normalizes harmless LLM Mermaid formatting quirks (such as leading
 * `graph TD`, multi-line node labels, `-- label -->` arrows, and `<=`/`>=`
 * comparisons inside labels) before enforcing strict `sanitizeMermaidDiagram` XSS checks.
 */
export function normalizeLlmFlowchartMermaid(
  raw: string | null | undefined
): string | null {
  if (typeof raw !== "string") {
    return null;
  }

  const trimmed = raw.trim();
  if (trimmed.length === 0 || trimmed.length > MAX_DIAGRAM_CHARS) {
    return null;
  }

  for (const pattern of DANGEROUS_DIRECTIVES) {
    if (pattern.test(trimmed)) {
      return null;
    }
  }

  if (/<[A-Za-z/?!]/.test(trimmed)) {
    return null;
  }

  const singleLineLabels = collapseMultilineBracketLabels(trimmed);
  const lines = singleLineLabels
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  if (lines.length < 2) {
    return sanitizeMermaidDiagram(raw);
  }

  const headerNormalized = lines[0]?.replace(
    /^(?:graph|flowchart)\s+(TD|TB|LR)\s*;?$/i,
    (_, dir: string) => `flowchart ${dir.toUpperCase()}`
  );

  const normalizedBody = lines.slice(1).map((line) => {
    let cleaned = line.replace(/;\s*$/, "");
    cleaned = cleaned.replace(
      /--\s+([A-Za-z0-9_.\s,'":+/*?&-]+?)\s+-->/g,
      (_, label: string) => ` -->|${sanitizeLabelContent(label)}| `
    );
    cleaned = sanitizeLabelContent(cleaned);
    return cleaned.replace(/\s{2,}/g, " ").trim();
  });

  return sanitizeMermaidDiagram(
    [headerNormalized ?? "", ...normalizedBody].join("\n")
  );
}
