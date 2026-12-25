"use client";

import { ArrowRight, CheckCircle2, Clock, Trash2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import type { Difficulty, ProblemSpec } from "@/lib/domain/types";
import type { StudioSessionSummary } from "@/lib/storage/studio-sessions";

const DIFFICULTY_STYLES: Record<Difficulty, string> = {
  Foundational:
    "border-[#99F6E4] bg-[#F0FDFA] text-[var(--accent-primary)]",
  Intermediate:
    "border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[var(--ink-secondary)]",
  Challenging:
    "border-[#FDE68A] bg-[#FFFBEB] text-[var(--accent-warn)]",
};

interface ProblemCardProps {
  problem: ProblemSpec;
  sessionSummary?: StudioSessionSummary;
  onDeleteCustom?: (slug: string) => void;
}

export function ProblemCard({
  problem,
  sessionSummary,
  onDeleteCustom,
}: ProblemCardProps) {
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  return (
    <article className="flex min-w-0 flex-col justify-between rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 transition-colors hover:border-[var(--border-strong)]">
      <div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`rounded-md border px-2 py-0.5 font-mono text-[11px] font-medium ${DIFFICULTY_STYLES[problem.difficulty]}`}
            >
              {problem.difficulty}
            </span>
            <span className="text-xs font-medium text-[var(--ink-secondary)]">
              {problem.category}
            </span>
            {problem.isCustom ? (
              <span className="rounded-md border border-[#99F6E4] bg-[#F0FDFA] px-2 py-0.5 font-mono text-[11px] font-medium text-[var(--accent-primary)]">
                Custom
              </span>
            ) : null}
            {sessionSummary ? (
              sessionSummary.isComplete ? (
                <span className="inline-flex items-center gap-1 rounded-md border border-[#99F6E4] bg-[#F0FDFA] px-2 py-0.5 font-mono text-[11px] font-medium text-[var(--accent-primary)]">
                  <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                  <span>Mastered · {sessionSummary.weightedMastery}%</span>
                </span>
              ) : (
                <span className="rounded-md border border-[#FDE68A] bg-[#FFFBEB] px-2 py-0.5 font-mono text-[11px] font-medium text-[var(--accent-warn)]">
                  In Progress · {sessionSummary.completedCount}/
                  {sessionSummary.totalStages}
                </span>
              )
            ) : null}
          </div>

          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1 font-mono text-xs text-[var(--ink-muted)]">
              <Clock className="h-3.5 w-3.5" aria-hidden="true" />~
              {problem.estimatedMinutes} min
            </span>
            {problem.isCustom && onDeleteCustom ? (
              confirmingDelete ? (
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => onDeleteCustom(problem.slug)}
                    className="rounded border border-[#FECACA] bg-[#FEF2F2] px-2 py-0.5 font-mono text-[11px] font-medium text-[var(--accent-danger)] transition-colors hover:bg-[#FEE2E2] cursor-pointer"
                  >
                    Remove
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmingDelete(false)}
                    className="rounded border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-2 py-0.5 font-mono text-[11px] text-[var(--ink-secondary)] transition-colors hover:text-[var(--ink-primary)] cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  aria-label={`Delete custom problem ${problem.title}`}
                  onClick={() => setConfirmingDelete(true)}
                  className="rounded p-1 text-[var(--ink-muted)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--accent-danger)] cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )
            ) : null}
          </div>
        </div>

        <h3 className="mt-3 font-serif text-xl font-medium leading-snug text-[var(--ink-primary)]">
          <Link
            href={`/studio/${problem.slug}`}
            className="transition-colors hover:text-[var(--accent-primary)]"
          >
            {problem.title}
          </Link>
        </h3>

        <p className="mt-2 line-clamp-2 text-sm leading-relaxed text-[var(--ink-secondary)]">
          {problem.statement}
        </p>

        <div className="mt-4 flex flex-wrap gap-1.5">
          {problem.canonicalConcepts.slice(0, 4).map((concept) => (
            <span
              key={concept}
              className="rounded border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-2 py-0.5 font-mono text-[11px] text-[var(--ink-secondary)]"
            >
              {concept}
            </span>
          ))}
        </div>
      </div>

      <div className="mt-5 border-t border-[var(--border-hairline)] pt-3.5">
        <Link
          href={`/studio/${problem.slug}`}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--accent-primary)] transition-colors hover:text-[var(--accent-primary-hover)]"
        >
          <span>
            {sessionSummary
              ? sessionSummary.isComplete
                ? "Review Mastery"
                : "Resume Studio"
              : "Open Reasoning Studio"}
          </span>
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </div>
    </article>
  );
}
