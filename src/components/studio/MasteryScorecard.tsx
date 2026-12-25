"use client";

import {
  Check,
  CheckCircle2,
  Copy,
  Download,
  Lock,
  ShieldCheck,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  computeMasteryRubric,
  type MasteryTier,
} from "@/lib/domain/state-machine";
import {
  COACHING_STAGES,
  type EdgeFuzzResponse,
  type ProblemSpec,
  type SessionProgress,
} from "@/lib/domain/types";
import {
  buildDossierFilename,
  buildStudyDossierMarkdown,
} from "@/lib/studio/dossier-export";
import { STAGE_METADATA } from "@/lib/studio/stage-meta";

interface MasteryScorecardProps {
  problem: ProblemSpec;
  progress: SessionProgress;
  confirmedInsights: string[];
  logicGapsResolved: string[];
  selectedDataStructure: string;
  pseudocodeDraft: string;
  claimedInvariant: string;
  edgeFuzzResult: EdgeFuzzResponse | null;
  latestFlowchartMermaid: string | null;
}

const TIER_STYLES: Record<MasteryTier, string> = {
  "First-Principles Mastery":
    "border-[#99F6E4] bg-[#F0FDFA] text-[var(--accent-primary)]",
  Proficient:
    "border-[#99F6E4] bg-[#F0FDFA] text-[var(--accent-primary)]",
  Developing:
    "border-[#FDE68A] bg-[#FFFBEB] text-[var(--accent-warn)]",
  "Needs Work":
    "border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[var(--ink-secondary)]",
};

export function MasteryScorecard({
  problem,
  progress,
  confirmedInsights,
  logicGapsResolved,
  selectedDataStructure,
  pseudocodeDraft,
  claimedInvariant,
  edgeFuzzResult,
  latestFlowchartMermaid,
}: MasteryScorecardProps) {
  const [copied, setCopied] = useState(false);
  const [exportNotice, setExportNotice] = useState<string | null>(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const rubric = useMemo(
    () => computeMasteryRubric(progress.rubricScores),
    [progress.rubricScores]
  );

  const uniqueInsights = useMemo(() => {
    const seen = new Set<string>();
    const list: string[] = [];
    for (const raw of confirmedInsights) {
      const cleaned = raw.trim();
      if (cleaned.length > 0 && !seen.has(cleaned)) {
        seen.add(cleaned);
        list.push(cleaned);
      }
      if (list.length >= 6) {
        break;
      }
    }
    return list;
  }, [confirmedInsights]);

  const completedCount = progress.completedStages.length;
  const matrixIncluded = progress.completedStages.includes("DATA_STRUCTURE");
  const traceIncluded = progress.unlockedStages.includes("SYNTHESIS");

  function generateDossierText(): string {
    return buildStudyDossierMarkdown({
      problem,
      progress,
      confirmedInsights,
      logicGapsResolved,
      selectedDataStructure,
      pseudocodeDraft,
      claimedInvariant,
      edgeFuzzResult,
      flowchartMermaid: latestFlowchartMermaid,
    });
  }

  function handleDownloadMarkdown() {
    setExportNotice(null);
    if (typeof window === "undefined" || typeof document === "undefined") {
      setExportNotice("File download is unavailable in this environment.");
      return;
    }

    const markdown = generateDossierText();
    const filename = buildDossierFilename(problem.slug);
    let objectUrl: string | null = null;

    try {
      const blob = new Blob([markdown], {
        type: "text/markdown;charset=utf-8",
      });
      objectUrl = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = objectUrl;
      anchor.download = filename;
      anchor.rel = "noopener noreferrer";
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      setExportNotice(`Downloaded ${filename}`);
    } catch {
      setExportNotice(
        "Unable to download the file in this browser. Try Copy Markdown instead."
      );
    } finally {
      if (objectUrl !== null) {
        const urlToRevoke = objectUrl;
        setTimeout(() => {
          URL.revokeObjectURL(urlToRevoke);
        }, 1000);
      }
    }
  }

  async function handleCopyMarkdown() {
    setExportNotice(null);
    const markdown = generateDossierText();

    if (
      typeof navigator === "undefined" ||
      !navigator.clipboard ||
      typeof navigator.clipboard.writeText !== "function"
    ) {
      setExportNotice(
        "Clipboard write access is unavailable here. Use Download Study Dossier (.md) instead."
      );
      return;
    }

    try {
      await navigator.clipboard.writeText(markdown);
      setCopied(true);
      if (copyTimerRef.current !== null) {
        clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = setTimeout(() => {
        setCopied(false);
      }, 2200);
    } catch {
      setExportNotice(
        "Clipboard permission was denied. Use Download Study Dossier (.md) instead."
      );
    }
  }

  return (
    <section
      aria-label="Mastery scorecard and study dossier export"
      className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5"
    >
      {/* Header: Weighted Mastery Headline + Tier */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[var(--border-hairline)] pb-4">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-wider text-[var(--ink-muted)]">
            4-Axis Mastery Scorecard
          </p>
          <div className="mt-1 flex flex-wrap items-baseline gap-3">
            <span className="font-serif text-3xl font-normal tracking-tight text-[var(--ink-primary)]">
              {rubric.weightedTotal}
              <span className="text-lg text-[var(--ink-muted)]"> / 100</span>
            </span>
            <span
              className={`rounded-md border px-2 py-0.5 font-mono text-[11px] font-medium ${TIER_STYLES[rubric.tier]}`}
            >
              {rubric.tier}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleCopyMarkdown}
            className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--ink-primary)] transition-colors hover:border-[var(--ink-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
          >
            {copied ? (
              <>
                <Check
                  className="h-3.5 w-3.5 text-[var(--accent-primary)]"
                  aria-hidden="true"
                />
                <span>Copied Markdown</span>
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Copy Markdown</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleDownloadMarkdown}
            className="inline-flex items-center gap-1.5 rounded-md bg-[var(--accent-primary)] px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[var(--accent-primary-hover)] cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Download Study Dossier (.md)</span>
          </button>
        </div>
      </div>

      {exportNotice ? (
        <p
          role="status"
          className="mt-3 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-3 py-2 font-mono text-xs text-[var(--ink-secondary)]"
        >
          {exportNotice}
        </p>
      ) : null}

      {/* 4-Axis Flat Progress Bars */}
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        {rubric.breakdown.map((axis) => (
          <div
            key={axis.key}
            className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-[var(--ink-primary)]">
                {axis.label}
              </span>
              <span className="font-mono text-xs text-[var(--ink-secondary)]">
                {axis.score}%{" "}
                <span className="text-[var(--ink-muted)]">
                  ({Math.round(axis.weight * 100)}%)
                </span>
              </span>
            </div>
            <div
              className="mt-2 h-2 w-full overflow-hidden rounded-sm border border-[var(--border-hairline)] bg-[var(--bg-surface)]"
              role="progressbar"
              aria-valuenow={axis.score}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label={axis.label}
            >
              <div
                className="h-full bg-[var(--accent-primary)] transition-[width] duration-300"
                style={{ width: `${axis.score}%` }}
              />
            </div>
          </div>
        ))}
      </div>

      {/* Stage Checkpoints + Guardrail Integrity */}
      <div className="mt-4 grid gap-4 lg:grid-cols-[1fr_220px]">
        <div className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3.5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-mono text-[11px] uppercase tracking-wider text-[var(--ink-secondary)]">
              Stage Checkpoint Ledger
            </h3>
            <span className="font-mono text-[11px] text-[var(--ink-muted)]">
              {completedCount} / {COACHING_STAGES.length} passed
            </span>
          </div>

          <div className="mt-2.5 grid gap-2 sm:grid-cols-2">
            {COACHING_STAGES.map((stage) => {
              const meta = STAGE_METADATA[stage];
              const isCompleted = progress.completedStages.includes(stage);
              const isUnlocked = progress.unlockedStages.includes(stage);
              const bestScore = progress.stageBestScores[stage];

              return (
                <div
                  key={stage}
                  className={`flex items-center justify-between gap-2 rounded border px-2.5 py-2 ${
                    isCompleted
                      ? "border-[#99F6E4] bg-[#F0FDFA]"
                      : isUnlocked
                        ? "border-[var(--border-strong)] bg-[var(--bg-surface)]"
                        : "border-[var(--border-hairline)] bg-[var(--bg-subtle)]"
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    {isCompleted ? (
                      <CheckCircle2
                        className="h-3.5 w-3.5 shrink-0 text-[var(--accent-primary)]"
                        aria-hidden="true"
                      />
                    ) : !isUnlocked ? (
                      <Lock
                        className="h-3.5 w-3.5 shrink-0 text-[var(--ink-muted)]"
                        aria-hidden="true"
                      />
                    ) : (
                      <span
                        className="h-2 w-2 shrink-0 rounded-full bg-[var(--accent-primary)]"
                        aria-hidden="true"
                      />
                    )}
                    <span className="truncate text-xs font-medium text-[var(--ink-primary)]">
                      {meta.code} {meta.shortLabel}
                    </span>
                  </div>

                  <span className="shrink-0 font-mono text-[11px] text-[var(--ink-secondary)]">
                    {bestScore !== undefined
                      ? `${bestScore}%`
                      : isUnlocked
                        ? "Open"
                        : "Locked"}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        <div className="flex flex-col justify-between rounded-md border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3.5">
          <div>
            <div className="flex items-center gap-1.5">
              <ShieldCheck
                className="h-4 w-4 text-[var(--accent-primary)]"
                aria-hidden="true"
              />
              <h3 className="font-mono text-[11px] uppercase tracking-wider text-[var(--ink-secondary)]">
                Guardrail Integrity
              </h3>
            </div>
            <p className="mt-2 font-mono text-sm font-semibold text-[var(--ink-primary)]">
              {progress.guardrailEventsCount === 0
                ? "Clean · 0 blocks"
                : `${progress.guardrailEventsCount} intervention${
                    progress.guardrailEventsCount === 1 ? "" : "s"
                  }`}
            </p>
          </div>
          <p className="mt-2 text-[11px] leading-relaxed text-[var(--ink-muted)]">
            Dossier gating:{" "}
            {matrixIncluded ? "trade-offs unlocked" : "trade-offs withheld"} ·{" "}
            {traceIncluded ? "trace unlocked" : "trace withheld"}.
          </p>
        </div>
      </div>

      {/* Verified Insights Digest */}
      <div className="mt-4 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3.5">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-mono text-[11px] uppercase tracking-wider text-[var(--ink-secondary)]">
            Verified Reasoning Insights
          </h3>
          <span className="font-mono text-[11px] text-[var(--ink-muted)]">
            {uniqueInsights.length} recorded
          </span>
        </div>

        {uniqueInsights.length > 0 ? (
          <ul className="mt-2.5 grid gap-1.5 sm:grid-cols-2">
            {uniqueInsights.map((insight) => (
              <li
                key={insight}
                className="flex items-start gap-2 rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-2 text-xs leading-relaxed text-[var(--ink-primary)]"
              >
                <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--accent-primary)]" />
                <span>{insight}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-xs text-[var(--ink-muted)]">
            Submit turns in the Socratic Coach to earn confirmed reasoning
            insights for your exported study dossier.
          </p>
        )}
      </div>
    </section>
  );
}
