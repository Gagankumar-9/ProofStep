import { sanitizeMermaidDiagram } from "@/lib/security/mermaid-sanitizer";

export type FlowchartDirection = "TD" | "TB" | "LR";
export type FlowchartNodeShape = "rect" | "rounded" | "diamond" | "stadium";

export interface FlowchartNode {
  id: string;
  label: string;
  shape: FlowchartNodeShape;
  rank: number;
  order: number;
}

export interface FlowchartEdge {
  id: string;
  from: string;
  to: string;
  label: string | null;
  style: "solid" | "dashed" | "thick";
}

export interface ParsedFlowchart {
  direction: FlowchartDirection;
  nodes: FlowchartNode[];
  edges: FlowchartEdge[];
  sanitizedSource: string;
}

interface ParsedNodeToken {
  id: string;
  label: string;
  shape: FlowchartNodeShape;
  hasExplicitShape: boolean;
  nextIndex: number;
}

interface ParsedConnectorToken {
  style: "solid" | "dashed" | "thick";
  label: string | null;
  nextIndex: number;
}

const SKIP_LINE_REGEX = /^(?:subgraph\b|end\b|direction\b)/i;
const NODE_ID_REGEX = /^[A-Za-z0-9_]+/;

function stripSurroundingQuotes(raw: string): string {
  const trimmed = raw.trim();
  if (
    trimmed.length >= 2 &&
    ((trimmed.startsWith('"') && trimmed.endsWith('"')) ||
      (trimmed.startsWith("'") && trimmed.endsWith("'")))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

function skipWhitespace(source: string, index: number): number {
  let cursor = index;
  while (cursor < source.length && /\s/.test(source.charAt(cursor))) {
    cursor += 1;
  }
  return cursor;
}

function readNodeToken(
  line: string,
  startIndex: number
): ParsedNodeToken | null {
  const cursor = skipWhitespace(line, startIndex);
  const slice = line.slice(cursor);
  const idMatch = NODE_ID_REGEX.exec(slice);
  if (!idMatch) {
    return null;
  }

  const id = idMatch[0];
  const nextIdx = cursor + id.length;
  const remaining = line.slice(nextIdx);

  if (remaining.startsWith("([")) {
    const closeIdx = line.indexOf("])", nextIdx + 2);
    if (closeIdx !== -1) {
      const inner = stripSurroundingQuotes(line.slice(nextIdx + 2, closeIdx));
      return {
        id,
        label: inner || id,
        shape: "stadium",
        hasExplicitShape: true,
        nextIndex: closeIdx + 2,
      };
    }
  }

  const opener = remaining.charAt(0);
  if (opener === "[" || opener === "(" || opener === "{") {
    const closer = opener === "[" ? "]" : opener === "(" ? ")" : "}";
    let depth = 1;
    let closeIdx = -1;
    for (let cursorIdx = nextIdx + 1; cursorIdx < line.length; cursorIdx += 1) {
      const ch = line.charAt(cursorIdx);
      if (ch === opener) {
        depth += 1;
      } else if (ch === closer) {
        depth -= 1;
        if (depth === 0) {
          closeIdx = cursorIdx;
          break;
        }
      }
    }
    if (closeIdx !== -1) {
      const inner = stripSurroundingQuotes(line.slice(nextIdx + 1, closeIdx));
      const shape: FlowchartNodeShape =
        opener === "["
          ? "rect"
          : opener === "("
            ? "rounded"
            : "diamond";
      return {
        id,
        label: inner || id,
        shape,
        hasExplicitShape: true,
        nextIndex: closeIdx + 1,
      };
    }
  }

  return {
    id,
    label: id,
    shape: "rect",
    hasExplicitShape: false,
    nextIndex: nextIdx,
  };
}

function readPipeEdgeLabel(
  line: string,
  startIndex: number
): { label: string | null; nextIndex: number } {
  const cursor = skipWhitespace(line, startIndex);
  if (line.charAt(cursor) !== "|") {
    return { label: null, nextIndex: startIndex };
  }
  const closePipe = line.indexOf("|", cursor + 1);
  if (closePipe === -1) {
    return { label: null, nextIndex: startIndex };
  }
  const label = stripSurroundingQuotes(line.slice(cursor + 1, closePipe));
  return {
    label: label.length > 0 ? label : null,
    nextIndex: closePipe + 1,
  };
}

function readConnectorToken(
  line: string,
  startIndex: number
): ParsedConnectorToken | null {
  const cursor = skipWhitespace(line, startIndex);
  const rest = line.slice(cursor);

  const inlineLabeledMatch = /^--\s+([^->\n]+?)\s+-->/.exec(rest);
  if (inlineLabeledMatch) {
    const labelText = stripSurroundingQuotes(inlineLabeledMatch[1] ?? "");
    return {
      style: "solid",
      label: labelText.length > 0 ? labelText : null,
      nextIndex: cursor + inlineLabeledMatch[0].length,
    };
  }

  const arrowSpecs: ReadonlyArray<{
    token: string;
    style: "solid" | "dashed" | "thick";
  }> = [
    { token: "-.->", style: "dashed" },
    { token: "==>", style: "thick" },
    { token: "-->", style: "solid" },
  ];

  for (const spec of arrowSpecs) {
    if (rest.startsWith(spec.token)) {
      const pipe = readPipeEdgeLabel(line, cursor + spec.token.length);
      return {
        style: spec.style,
        label: pipe.label,
        nextIndex: pipe.nextIndex,
      };
    }
  }

  // Inline text edge syntax: `-- label -->`, `-. label .->`, `== label ==>`
  const inlineMatchers: ReadonlyArray<{
    prefix: string;
    suffix: string;
    style: "solid" | "dashed" | "thick";
  }> = [
    { prefix: "-- ", suffix: " -->", style: "solid" },
    { prefix: "-. ", suffix: " .->", style: "dashed" },
    { prefix: "== ", suffix: " ==>", style: "thick" },
  ];

  for (const matcher of inlineMatchers) {
    if (rest.startsWith(matcher.prefix)) {
      const endArrowIdx = line.indexOf(
        matcher.suffix,
        cursor + matcher.prefix.length
      );
      if (endArrowIdx !== -1) {
        const rawLabel = line.slice(
          cursor + matcher.prefix.length,
          endArrowIdx
        );
        const label = stripSurroundingQuotes(rawLabel);
        return {
          style: matcher.style,
          label: label.length > 0 ? label : null,
          nextIndex: endArrowIdx + matcher.suffix.length,
        };
      }
    }
  }

  return null;
}

function assignRanksAndOrders(
  nodeMap: Map<string, Omit<FlowchartNode, "rank" | "order"> & { hasExplicitShape: boolean }>,
  edges: FlowchartEdge[]
): FlowchartNode[] {
  const nodeIds = Array.from(nodeMap.keys());
  const adj = new Map<string, string[]>();
  const inDegree = new Map<string, number>();

  for (const id of nodeIds) {
    adj.set(id, []);
    inDegree.set(id, 0);
  }

  for (const edge of edges) {
    adj.get(edge.from)?.push(edge.to);
    inDegree.set(edge.to, (inDegree.get(edge.to) ?? 0) + 1);
  }

  const ranks = new Map<string, number>();
  const remainingInDegree = new Map(inDegree);
  const visited = new Set<string>();
  const queue: string[] = [];

  for (const id of nodeIds) {
    if ((remainingInDegree.get(id) ?? 0) === 0) {
      queue.push(id);
      ranks.set(id, 0);
    }
  }

  if (queue.length === 0 && nodeIds[0] !== undefined) {
    queue.push(nodeIds[0]);
    ranks.set(nodeIds[0], 0);
  }

  // Process topological DAG paths and break cycles cleanly if unvisited nodes remain
  while (visited.size < nodeIds.length) {
    if (queue.length === 0) {
      const nextUnvisited = nodeIds.find((id) => !visited.has(id));
      if (!nextUnvisited) {
        break;
      }
      if (!ranks.has(nextUnvisited)) {
        ranks.set(nextUnvisited, 0);
      }
      queue.push(nextUnvisited);
    }

    const current = queue.shift();
    if (!current || visited.has(current)) {
      continue;
    }

    visited.add(current);
    const currentRank = ranks.get(current) ?? 0;
    const neighbors = adj.get(current) ?? [];

    for (const neighbor of neighbors) {
      if (visited.has(neighbor)) {
        continue;
      }
      const nextRank = currentRank + 1;
      const prevBest = ranks.get(neighbor) ?? 0;
      if (nextRank > prevBest) {
        ranks.set(neighbor, nextRank);
      }
      const updatedDeg = Math.max(0, (remainingInDegree.get(neighbor) ?? 1) - 1);
      remainingInDegree.set(neighbor, updatedDeg);
      if (updatedDeg === 0) {
        queue.push(neighbor);
      }
    }

    // If queue drained while neighbors only had cycle back-edges, enqueue next ranked unvisited node
    if (queue.length === 0) {
      const nextRanked = nodeIds.find(
        (id) => !visited.has(id) && ranks.has(id)
      );
      if (nextRanked) {
        queue.push(nextRanked);
      }
    }
  }

  const orderCounter = new Map<number, number>();
  return nodeIds.map((id) => {
    const base = nodeMap.get(id)!;
    const rank = ranks.get(id) ?? 0;
    const order = orderCounter.get(rank) ?? 0;
    orderCounter.set(rank, order + 1);
    return {
      id: base.id,
      label: base.label,
      shape: base.shape,
      rank,
      order,
    };
  });
}

/**
 * Sanitizes and parses a Mermaid flowchart into an immutable graph model
 * suitable for pure React JSX SVG rendering without raw DOM HTML injection.
 */
export function parseSafeFlowchart(
  rawMermaid: string | null | undefined
): ParsedFlowchart | null {
  const sanitized = sanitizeMermaidDiagram(rawMermaid);
  if (!sanitized) {
    return null;
  }

  const lines = sanitized.split("\n");
  const headerLine = lines[0] ?? "";
  const headerMatch = /^flowchart\s+(TD|TB|LR)$/.exec(headerLine);
  if (!headerMatch || !headerMatch[1]) {
    return null;
  }
  const direction = headerMatch[1] as FlowchartDirection;

  const nodeMap = new Map<
    string,
    Omit<FlowchartNode, "rank" | "order"> & { hasExplicitShape: boolean }
  >();
  const edges: FlowchartEdge[] = [];

  function upsertNode(token: ParsedNodeToken) {
    const existing = nodeMap.get(token.id);
    if (!existing) {
      nodeMap.set(token.id, {
        id: token.id,
        label: token.label,
        shape: token.shape,
        hasExplicitShape: token.hasExplicitShape,
      });
      return;
    }

    if (!existing.hasExplicitShape && token.hasExplicitShape) {
      nodeMap.set(token.id, {
        id: token.id,
        label: token.label,
        shape: token.shape,
        hasExplicitShape: true,
      });
    }
  }

  for (const line of lines.slice(1)) {
    if (SKIP_LINE_REGEX.test(line)) {
      continue;
    }

    const firstNode = readNodeToken(line, 0);
    if (!firstNode) {
      continue;
    }
    upsertNode(firstNode);

    let currentLeft = firstNode;
    let cursor = firstNode.nextIndex;

    while (cursor < line.length) {
      const connector = readConnectorToken(line, cursor);
      if (!connector) {
        break;
      }

      const rightNode = readNodeToken(line, connector.nextIndex);
      if (!rightNode) {
        break;
      }
      upsertNode(rightNode);

      edges.push({
        id: `edge-${edges.length + 1}`,
        from: currentLeft.id,
        to: rightNode.id,
        label: connector.label,
        style: connector.style,
      });

      currentLeft = rightNode;
      cursor = rightNode.nextIndex;
    }
  }

  if (nodeMap.size === 0 || edges.length === 0) {
    return null;
  }

  const nodes = assignRanksAndOrders(nodeMap, edges);
  return {
    direction,
    nodes,
    edges,
    sanitizedSource: sanitized,
  };
}
