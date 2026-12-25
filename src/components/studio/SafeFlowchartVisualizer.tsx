"use client";

import { Check, Code, Copy, GitBranch } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import {
  parseSafeFlowchart,
  type FlowchartEdge,
  type FlowchartNode,
  type ParsedFlowchart,
} from "@/lib/studio/flowchart-parser";

interface SafeFlowchartVisualizerProps {
  mermaidSource: string | null;
  activeStageLabel: string;
  hasEvaluatedTurn: boolean;
}

interface PositionedNode {
  node: FlowchartNode;
  lines: string[];
  x: number;
  y: number;
  width: number;
  height: number;
}

const NODE_WIDTH = 196;
const DIAMOND_WIDTH = 210;
const BASE_NODE_HEIGHT = 50;
const LINE_HEIGHT = 15;
const RANK_GAP = 64;
const SIBLING_GAP = 32;
const CANVAS_PADDING = 28;

function wrapNodeLabel(label: string, maxChars = 22, maxLines = 3): string[] {
  const words = label.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) {
    return [""];
  }

  const lines: string[] = [];
  let current = "";

  for (const word of words) {
    if (current.length === 0) {
      current = word.length > maxChars ? `${word.slice(0, maxChars - 1)}…` : word;
    } else if (current.length + 1 + word.length <= maxChars) {
      current = `${current} ${word}`;
    } else {
      lines.push(current);
      if (lines.length === maxLines - 1) {
        current = word;
      } else {
        current = word.length > maxChars ? `${word.slice(0, maxChars - 1)}…` : word;
      }
    }

    if (lines.length >= maxLines) {
      break;
    }
  }

  if (lines.length < maxLines && current.length > 0) {
    lines.push(current);
  }

  return lines.slice(0, maxLines);
}

function computeGraphLayout(parsed: ParsedFlowchart): {
  positionedNodes: Map<string, PositionedNode>;
  width: number;
  height: number;
} {
  const isHorizontal = parsed.direction === "LR";
  const rankGroups = new Map<number, FlowchartNode[]>();

  for (const node of parsed.nodes) {
    const group = rankGroups.get(node.rank) ?? [];
    group.push(node);
    rankGroups.set(node.rank, group);
  }

  const sortedRanks = Array.from(rankGroups.keys()).sort((a, b) => a - b);

  // First pass: measure each node and compute max span per rank
  const measured = new Map<
    string,
    { node: FlowchartNode; lines: string[]; width: number; height: number }
  >();
  const rankMaxCrossSize = new Map<number, number>();
  const rankMaxMainSize = new Map<number, number>();

  for (const rank of sortedRanks) {
    const group = (rankGroups.get(rank) ?? []).sort(
      (a, b) => a.order - b.order
    );
    let totalCross = 0;
    let maxMain = 0;

    for (let i = 0; i < group.length; i += 1) {
      const node = group[i]!;
      const lines = wrapNodeLabel(node.label, node.shape === "diamond" ? 18 : 22);
      const width = node.shape === "diamond" ? DIAMOND_WIDTH : NODE_WIDTH;
      const baseHeight =
        node.shape === "diamond"
          ? Math.max(68, 44 + lines.length * LINE_HEIGHT)
          : Math.max(BASE_NODE_HEIGHT, 26 + lines.length * LINE_HEIGHT);

      measured.set(node.id, { node, lines, width, height: baseHeight });

      const crossDim = isHorizontal ? baseHeight : width;
      const mainDim = isHorizontal ? width : baseHeight;
      totalCross += crossDim + (i > 0 ? SIBLING_GAP : 0);
      if (mainDim > maxMain) {
        maxMain = mainDim;
      }
    }

    rankMaxCrossSize.set(rank, totalCross);
    rankMaxMainSize.set(rank, maxMain);
  }

  const maxCrossExtent = Math.max(
    NODE_WIDTH,
    ...Array.from(rankMaxCrossSize.values())
  );

  const positionedNodes = new Map<string, PositionedNode>();
  let mainOffset = CANVAS_PADDING;

  for (const rank of sortedRanks) {
    const group = (rankGroups.get(rank) ?? []).sort(
      (a, b) => a.order - b.order
    );
    const totalCross = rankMaxCrossSize.get(rank) ?? 0;
    const rankMainSize = rankMaxMainSize.get(rank) ?? BASE_NODE_HEIGHT;
    let crossOffset = CANVAS_PADDING + Math.max(0, (maxCrossExtent - totalCross) / 2);

    for (const node of group) {
      const dims = measured.get(node.id)!;
      const x = isHorizontal ? mainOffset : crossOffset;
      const y = isHorizontal ? crossOffset : mainOffset;

      positionedNodes.set(node.id, {
        node,
        lines: dims.lines,
        x,
        y,
        width: dims.width,
        height: dims.height,
      });

      crossOffset += (isHorizontal ? dims.height : dims.width) + SIBLING_GAP;
    }

    mainOffset += rankMainSize + RANK_GAP;
  }

  const totalMainExtent = Math.max(220, mainOffset - RANK_GAP + CANVAS_PADDING);
  const totalCrossWithPad = maxCrossExtent + CANVAS_PADDING * 2;

  return {
    positionedNodes,
    width: isHorizontal ? totalMainExtent : totalCrossWithPad,
    height: isHorizontal ? totalCrossWithPad : totalMainExtent,
  };
}

function buildEdgePath(
  edge: FlowchartEdge,
  fromBox: PositionedNode,
  toBox: PositionedNode,
  direction: ParsedFlowchart["direction"]
): { path: string; labelX: number; labelY: number } {
  const isHorizontal = direction === "LR";

  if (edge.from === edge.to) {
    const sx = fromBox.x + fromBox.width;
    const sy = fromBox.y + fromBox.height * 0.35;
    const ex = fromBox.x + fromBox.width;
    const ey = fromBox.y + fromBox.height * 0.7;
    return {
      path: `M ${sx} ${sy} C ${sx + 44} ${sy - 20}, ${ex + 44} ${ey + 20}, ${ex} ${ey}`,
      labelX: sx + 38,
      labelY: (sy + ey) / 2,
    };
  }

  if (isHorizontal) {
    const isBackEdge = fromBox.x >= toBox.x;
    if (isBackEdge) {
      const sx = fromBox.x + fromBox.width / 2;
      const sy = fromBox.y + fromBox.height;
      const ex = toBox.x + toBox.width / 2;
      const ey = toBox.y + toBox.height;
      const loopY = Math.max(sy, ey) + 42;
      return {
        path: `M ${sx} ${sy} C ${sx} ${loopY}, ${ex} ${loopY}, ${ex} ${ey}`,
        labelX: (sx + ex) / 2,
        labelY: loopY - 6,
      };
    }

    const sx = fromBox.x + fromBox.width;
    const sy = fromBox.y + fromBox.height / 2;
    const ex = toBox.x;
    const ey = toBox.y + toBox.height / 2;
    const midX = (sx + ex) / 2;
    return {
      path: `M ${sx} ${sy} C ${midX} ${sy}, ${midX} ${ey}, ${ex} ${ey}`,
      labelX: midX,
      labelY: (sy + ey) / 2 - 8,
    };
  }

  const isBackEdge = fromBox.y >= toBox.y;
  if (isBackEdge) {
    const sx = fromBox.x + fromBox.width;
    const sy = fromBox.y + fromBox.height / 2;
    const ex = toBox.x + toBox.width;
    const ey = toBox.y + toBox.height / 2;
    const loopX = Math.max(sx, ex) + 46;
    return {
      path: `M ${sx} ${sy} C ${loopX} ${sy}, ${loopX} ${ey}, ${ex} ${ey}`,
      labelX: loopX - 6,
      labelY: (sy + ey) / 2,
    };
  }

  const sx = fromBox.x + fromBox.width / 2;
  const sy = fromBox.y + fromBox.height;
  const ex = toBox.x + toBox.width / 2;
  const ey = toBox.y;
  const midY = (sy + ey) / 2;
  return {
    path: `M ${sx} ${sy} C ${sx} ${midY}, ${ex} ${midY}, ${ex} ${ey}`,
    labelX: (sx + ex) / 2,
    labelY: midY,
  };
}

export function SafeFlowchartVisualizer({
  mermaidSource,
  activeStageLabel,
  hasEvaluatedTurn,
}: SafeFlowchartVisualizerProps) {
  const markerBaseId = useId().replace(/:/g, "");
  const [showSource, setShowSource] = useState(false);
  const [copied, setCopied] = useState(false);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const parsed = useMemo(
    () => parseSafeFlowchart(mermaidSource),
    [mermaidSource]
  );

  const layout = useMemo(
    () => (parsed ? computeGraphLayout(parsed) : null),
    [parsed]
  );

  async function handleCopy() {
    if (!parsed || typeof navigator === "undefined" || !navigator.clipboard) {
      return;
    }
    try {
      await navigator.clipboard.writeText(parsed.sanitizedSource);
      setCopied(true);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => {
        setCopied(false);
      }, 1800);
    } catch {
      setCopied(false);
    }
  }

  if (!parsed || !layout) {
    return (
      <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6">
        <div className="flex items-center gap-2">
          <GitBranch
            className="h-4 w-4 text-[var(--ink-muted)]"
            aria-hidden="true"
          />
          <h3 className="font-serif text-lg font-medium text-[var(--ink-primary)]">
            Live Logic Flowchart
          </h3>
        </div>
        <p className="mt-2.5 text-sm leading-relaxed text-[var(--ink-secondary)]">
          {hasEvaluatedTurn
            ? "No flowchart was emitted for the latest turn (or diagram syntax was withheld by the safety sanitizer)."
            : "Submit a reasoning turn to generate a live logic flowchart from your current stage."}
        </p>
      </div>
    );
  }

  const arrowMarkerId = `arrow-${markerBaseId}`;

  return (
    <div className="space-y-4 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-hairline)] pb-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <GitBranch
            className="h-4 w-4 text-[var(--accent-primary)]"
            aria-hidden="true"
          />
          <h3 className="font-serif text-lg font-medium text-[var(--ink-primary)]">
            Live Logic Flowchart
          </h3>
          <span className="rounded border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-2 py-0.5 font-mono text-[11px] text-[var(--ink-secondary)]">
            {parsed.direction} · {parsed.nodes.length} nodes ·{" "}
            {parsed.edges.length} edges
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2.5 py-1 font-mono text-[11px] font-medium text-[var(--ink-primary)] transition-colors hover:border-[var(--accent-primary)] hover:text-[var(--accent-primary)] cursor-pointer"
          >
            {copied ? (
              <>
                <Check
                  className="h-3 w-3 text-[var(--accent-primary)]"
                  aria-hidden="true"
                />
                <span>Copied</span>
              </>
            ) : (
              <>
                <Copy className="h-3 w-3" aria-hidden="true" />
                <span>Copy Mermaid</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => setShowSource((prev) => !prev)}
            className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2.5 py-1 font-mono text-[11px] font-medium text-[var(--ink-secondary)] transition-colors hover:text-[var(--ink-primary)] cursor-pointer"
          >
            <Code className="h-3 w-3" aria-hidden="true" />
            <span>{showSource ? "Hide Source" : "View Source"}</span>
          </button>
        </div>
      </div>

      {/* Pure React JSX SVG Canvas (zero raw HTML DOM injection) */}
      <div className="overflow-x-auto rounded-md border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-2">
        <svg
          role="img"
          aria-label={`Logic flowchart for ${activeStageLabel} (${parsed.direction}, ${parsed.nodes.length} nodes, ${parsed.edges.length} edges)`}
          viewBox={`0 0 ${layout.width} ${layout.height}`}
          width={layout.width}
          height={layout.height}
          className="mx-auto block max-w-none"
        >
          <defs>
            <marker
              id={arrowMarkerId}
              viewBox="0 0 10 10"
              refX="8.5"
              refY="5"
              markerWidth="6.5"
              markerHeight="6.5"
              orient="auto-start-reverse"
            >
              <path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill="#4B5563" />
            </marker>
          </defs>

          {/* Edges */}
          {parsed.edges.map((edge) => {
            const fromBox = layout.positionedNodes.get(edge.from);
            const toBox = layout.positionedNodes.get(edge.to);
            if (!fromBox || !toBox) {
              return null;
            }
            const geom = buildEdgePath(edge, fromBox, toBox, parsed.direction);
            const pillWidth = edge.label
              ? Math.max(36, edge.label.length * 7 + 14)
              : 0;

            return (
              <g key={edge.id}>
                <path
                  d={geom.path}
                  fill="none"
                  stroke="#6B7280"
                  strokeWidth={edge.style === "thick" ? 2.2 : 1.5}
                  strokeDasharray={edge.style === "dashed" ? "5 4" : undefined}
                  markerEnd={`url(#${arrowMarkerId})`}
                />
                {edge.label ? (
                  <g>
                    <rect
                      x={geom.labelX - pillWidth / 2}
                      y={geom.labelY - 10}
                      width={pillWidth}
                      height={20}
                      rx={4}
                      fill="#FAFAF9"
                      stroke="#E4E4E7"
                      strokeWidth={1}
                    />
                    <text
                      x={geom.labelX}
                      y={geom.labelY + 3.5}
                      textAnchor="middle"
                      fill="#4B5563"
                      fontSize="11"
                      fontFamily="var(--font-mono), monospace"
                    >
                      {edge.label}
                    </text>
                  </g>
                ) : null}
              </g>
            );
          })}

          {/* Nodes */}
          {Array.from(layout.positionedNodes.values()).map((box) => {
            const { node, lines, x, y, width, height } = box;
            const centerX = x + width / 2;
            const centerY = y + height / 2;
            const textStartY =
              centerY - ((lines.length - 1) * LINE_HEIGHT) / 2 + 4;

            return (
              <g key={node.id}>
                {node.shape === "diamond" ? (
                  <polygon
                    points={`${centerX},${y} ${x + width},${centerY} ${centerX},${y + height} ${x},${centerY}`}
                    fill="#F0FDFA"
                    stroke="#0F766E"
                    strokeWidth={1.5}
                  />
                ) : (
                  <rect
                    x={x}
                    y={y}
                    width={width}
                    height={height}
                    rx={
                      node.shape === "stadium"
                        ? height / 2
                        : node.shape === "rounded"
                          ? 14
                          : 6
                    }
                    fill="#FFFFFF"
                    stroke="#D4D4D8"
                    strokeWidth={1.4}
                  />
                )}

                {lines.map((line, lineIdx) => (
                  <text
                    key={`${node.id}-line-${lineIdx}`}
                    x={centerX}
                    y={textStartY + lineIdx * LINE_HEIGHT}
                    textAnchor="middle"
                    fill="#111827"
                    fontSize="12"
                    fontWeight="500"
                    fontFamily="var(--font-sans), sans-serif"
                  >
                    {line}
                  </text>
                ))}
              </g>
            );
          })}
        </svg>
      </div>

      {showSource ? (
        <pre className="overflow-x-auto rounded-md border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-3 font-mono text-xs leading-relaxed text-[var(--ink-primary)]">
          {parsed.sanitizedSource}
        </pre>
      ) : null}
    </div>
  );
}
