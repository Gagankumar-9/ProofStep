"use client";

import { Lock } from "lucide-react";
import { useMemo } from "react";
import type { DataStructureTradeoff } from "@/lib/domain/types";
import { sortTradeoffsForMatrix } from "@/lib/studio/trace-helpers";

interface ComplexityMatrixPanelProps {
  tradeoffs: readonly DataStructureTradeoff[];
  unlocked: boolean;
}

const VERDICT_BADGE_STYLES: Record<
  DataStructureTradeoff["verdict"],
  { label: string; classes: string }
> = {
  optimal: {
    label: "Optimal",
    classes: "border-[#99F6E4] bg-[#F0FDFA] text-[var(--accent-primary)]",
  },
  viable: {
    label: "Viable",
    classes:
      "border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[var(--ink-secondary)]",
  },
  bottleneck: {
    label: "Bottleneck",
    classes: "border-[#FDE68A] bg-[#FFFBEB] text-[var(--accent-warn)]",
  },
};

export function ComplexityMatrixPanel({
  tradeoffs,
  unlocked,
}: ComplexityMatrixPanelProps) {
  const orderedTradeoffs = useMemo(
    () => sortTradeoffsForMatrix(tradeoffs),
    [tradeoffs]
  );

  if (!unlocked) {
    return (
      <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6">
        <div className="flex items-start gap-3">
          <div className="rounded-md border border-[#FDE68A] bg-[#FFFBEB] p-2 text-[var(--accent-warn)]">
            <Lock className="h-4 w-4" aria-hidden="true" />
          </div>
          <div>
            <p className="font-mono text-[11px] uppercase tracking-wider text-[var(--accent-warn)]">
              Locked Until Stage 02 · Data Structure
            </p>
            <h3 className="mt-1 font-serif text-lg font-medium text-[var(--ink-primary)]">
              Asymptotic Time &amp; Space Complexity Matrix
            </h3>
            <p className="mt-1.5 text-sm leading-relaxed text-[var(--ink-secondary)]">
              The complete trade-off comparison across candidate approaches
              unlocks once <strong>Stage 02 (Data Structure)</strong> reaches a
              reasoning score of 70 or higher.
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5">
      <div className="border-b border-[var(--border-hairline)] pb-3">
        <p className="font-mono text-[11px] uppercase tracking-wider text-[var(--accent-primary)]">
          Verified Trade-Off Analysis
        </p>
        <h3 className="mt-0.5 font-serif text-lg font-medium text-[var(--ink-primary)]">
          Complexity Comparison Matrix
        </h3>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-[var(--border-hairline)] font-mono text-[11px] uppercase tracking-wider text-[var(--ink-muted)]">
              <th className="py-2.5 pr-4 font-medium">Approach / Structure</th>
              <th className="py-2.5 pr-4 font-medium">Time</th>
              <th className="py-2.5 pr-4 font-medium">Space</th>
              <th className="py-2.5 pr-4 font-medium">Verdict</th>
              <th className="py-2.5 font-medium">First-Principles Reasoning</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border-hairline)]">
            {orderedTradeoffs.map((row) => {
              const badge = VERDICT_BADGE_STYLES[row.verdict];
              return (
                <tr key={row.structure} className="align-top">
                  <td className="py-3 pr-4 font-semibold text-[var(--ink-primary)]">
                    {row.structure}
                  </td>
                  <td className="py-3 pr-4 whitespace-nowrap">
                    <span className="rounded border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 py-0.5 font-mono text-[11px] text-[var(--ink-primary)]">
                      {row.timeComplexity}
                    </span>
                  </td>
                  <td className="py-3 pr-4 whitespace-nowrap">
                    <span className="rounded border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 py-0.5 font-mono text-[11px] text-[var(--ink-primary)]">
                      {row.spaceComplexity}
                    </span>
                  </td>
                  <td className="py-3 pr-4 whitespace-nowrap">
                    <span
                      className={`inline-block rounded border px-2 py-0.5 font-mono text-[11px] font-semibold ${badge.classes}`}
                    >
                      {badge.label}
                    </span>
                  </td>
                  <td className="py-3 leading-relaxed text-[var(--ink-secondary)]">
                    {row.reasoning}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
