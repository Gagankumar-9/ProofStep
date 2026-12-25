"use client";

import {
  AlertTriangle,
  ArrowRight,
  Check,
  FileText,
  Loader2,
  RotateCcw,
  Send,
  ShieldAlert,
} from "lucide-react";
import { useEffect, useMemo, useState, type FormEvent, type KeyboardEvent } from "react";
import {
  canAccessStage,
  computeMasteryRubric,
  getNextStage,
} from "@/lib/domain/state-machine";
import type {
  CoachTurnResponse,
  CoachingStage,
  ProblemSpec,
  SessionProgress,
} from "@/lib/domain/types";
import type { ClientErrorResult } from "@/lib/http/client";
import { getGuidedSampleDraft } from "@/lib/studio/sample-drafts";
import { STAGE_METADATA } from "@/lib/studio/stage-meta";
import { DataStructureBench } from "./DataStructureBench";

export type CoachThreadEntry =
  | {
      id: string;
      role: "user";
      stage: CoachingStage;
      content: string;
      timestamp: string;
    }
  | {
      id: string;
      role: "coach";
      stage: CoachingStage;
      response: CoachTurnResponse;
      timestamp: string;
    };

interface SocraticCoachPanelProps {
  problem: ProblemSpec;
  activeStage: CoachingStage;
  progress: SessionProgress;
  entries: CoachThreadEntry[];
  draftMessage: string;
  selectedStructure: string;
  pseudocodeDraft: string;
  submitting: boolean;
  errorState: ClientErrorResult | null;
  onDraftMessageChange: (value: string) => void;
  onSelectedStructureChange: (value: string) => void;
  onPseudocodeDraftChange: (value: string) => void;
  onSubmitTurn: () => void;
  onRetryTurn: () => void;
  onSelectStage: (stage: CoachingStage) => void;
}

function getStarterPrompts(
  problem: ProblemSpec,
  stage: CoachingStage
): string[] {
  const firstConstraint = problem.constraints[0] ?? "the problem bounds";
  const firstConcept = problem.canonicalConcepts[0] ?? "the core invariant";

  switch (stage) {
    case "DECOMPOSE":
      return [
        `Given "${firstConstraint}", an O(n^2) approach would exceed the time budget. Instead we need to maintain ${firstConcept.toLowerCase()} within...`,
        `Let me verify the domain boundaries for ${problem.title}: inputs follow (${problem.inputFormat}) and outputs require (${problem.outputFormat}).`,
      ];
    case "DATA_STRUCTURE":
      return [
        `I am selecting a candidate representation to preserve ${firstConcept.toLowerCase()} in optimal time while avoiding quadratic rescanning because...`,
        `Comparing the auxiliary space and worst-case lookup/update cost of my chosen structure against a naive scan...`,
      ];
    case "EDGE_CASES":
      return [
        `My pseudocode initializes state cleanly before the main pass and handles minimal, duplicate, or boundary equality inputs by...`,
        `To prove termination and avoid off-by-one indexing errors, my loop invariant preserves...`,
      ];
    case "SYNTHESIS":
      return [
        `Synthesizing the full algorithm: initialize state, transition each element while maintaining ${firstConcept.toLowerCase()}, guard boundary inputs, and return in...`,
        `Here is my complete structured logic along with worst-case time and auxiliary space complexity justification...`,
      ];
  }
}

export function SocraticCoachPanel({
  problem,
  activeStage,
  progress,
  entries,
  draftMessage,
  selectedStructure,
  pseudocodeDraft,
  submitting,
  errorState,
  onDraftMessageChange,
  onSelectedStructureChange,
  onPseudocodeDraftChange,
  onSubmitTurn,
  onRetryTurn,
  onSelectStage,
}: SocraticCoachPanelProps) {
  const [threadScope, setThreadScope] = useState<"stage" | "all">("stage");
  const [retryCountdown, setRetryCountdown] = useState<number>(0);
  const [sampleNotice, setSampleNotice] = useState<string | null>(null);

  useEffect(() => {
    setSampleNotice(null);
  }, [activeStage, problem.id]);

  useEffect(() => {
    const initialSeconds = errorState?.retryAfterSeconds ?? 0;
    setRetryCountdown(initialSeconds);
    if (initialSeconds <= 0) {
      return;
    }

    const timer = window.setInterval(() => {
      setRetryCountdown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);

    return () => {
      window.clearInterval(timer);
    };
  }, [errorState]);

  const stageMeta = STAGE_METADATA[activeStage];
  const rubric = useMemo(
    () => computeMasteryRubric(progress.rubricScores),
    [progress.rubricScores]
  );

  const visibleEntries = useMemo(() => {
    if (threadScope === "all") {
      return entries;
    }
    return entries.filter((entry) => entry.stage === activeStage);
  }, [entries, threadScope, activeStage]);

  const starterPrompts = useMemo(
    () => getStarterPrompts(problem, activeStage),
    [problem, activeStage]
  );

  function handleFormSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting || draftMessage.trim().length === 0) {
      return;
    }
    setSampleNotice(null);
    onSubmitTurn();
  }

  function handleLoadSampleDraft() {
    const sample = getGuidedSampleDraft(problem, activeStage);
    onDraftMessageChange(sample.reasoning);
    if (activeStage === "DATA_STRUCTURE" && sample.selectedDataStructure) {
      onSelectedStructureChange(sample.selectedDataStructure);
    }
    if (
      activeStage === "EDGE_CASES" &&
      sample.pseudocode &&
      pseudocodeDraft.trim().length === 0
    ) {
      onPseudocodeDraftChange(sample.pseudocode);
    }
    setSampleNotice(
      `Loaded ${sample.label.toLowerCase()} for Stage ${stageMeta.code}. Review or edit, then click Evaluate Reasoning.`
    );
  }

  function handleComposerKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
      event.preventDefault();
      if (!submitting && draftMessage.trim().length > 0) {
        onSubmitTurn();
      }
    }
  }

  return (
    <section
      aria-label="Socratic reasoning workspace"
      className="flex flex-col space-y-5"
    >
      {/* Stage Objective & Mastery Rubric Header */}
      <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5">
        <div className="flex flex-col justify-between gap-3 border-b border-[var(--border-hairline)] pb-4 sm:flex-row sm:items-start">
          <div>
            <p className="font-mono text-[11px] uppercase tracking-wider text-[var(--accent-primary)]">
              Stage {stageMeta.code} · {stageMeta.title}
            </p>
            <p className="mt-1 text-sm leading-relaxed text-[var(--ink-primary)]">
              {stageMeta.objective}
            </p>
            <p className="mt-1 font-mono text-[11px] text-[var(--ink-muted)]">
              {stageMeta.guidanceNote}
            </p>
          </div>

          <div className="shrink-0 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 py-2 text-right">
            <p className="font-mono text-[10px] uppercase tracking-wider text-[var(--ink-muted)]">
              Weighted Mastery
            </p>
            <p className="font-serif text-xl font-medium text-[var(--ink-primary)]">
              {rubric.weightedTotal}/100
            </p>
            <p className="font-mono text-[10px] text-[var(--accent-primary)]">
              {rubric.tier}
            </p>
          </div>
        </div>

        {/* 4-Axis Compact Rubric Bar */}
        <div className="mt-4 grid gap-3 sm:grid-cols-4">
          {rubric.breakdown.map((axis) => (
            <div key={axis.key} className="space-y-1">
              <div className="flex items-center justify-between font-mono text-[11px]">
                <span className="text-[var(--ink-secondary)]">
                  {axis.key === "decomposition"
                    ? "Decomp (25%)"
                    : axis.key === "dataStructure"
                      ? "Struct (30%)"
                      : axis.key === "edgeCases"
                        ? "Edges (25%)"
                        : "Big-O (20%)"}
                </span>
                <span className="font-semibold text-[var(--ink-primary)]">
                  {axis.score}
                </span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                <div
                  className="h-full bg-[var(--accent-primary)] transition-all duration-300"
                  style={{ width: `${axis.score}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Stage 2 Data Structure Bench */}
      {activeStage === "DATA_STRUCTURE" ? (
        <DataStructureBench
          problem={problem}
          selectedStructure={selectedStructure}
          isStageCompleted={progress.completedStages.includes("DATA_STRUCTURE")}
          onSelectStructure={onSelectedStructureChange}
        />
      ) : null}

      {/* Coaching Thread */}
      <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
        <div className="flex items-center justify-between border-b border-[var(--border-hairline)] px-5 py-3">
          <h2 className="font-serif text-lg font-medium text-[var(--ink-primary)]">
            Socratic Coaching Thread
          </h2>

          <div
            role="group"
            aria-label="Thread stage filter"
            className="flex items-center rounded-md border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-0.5 font-mono text-[11px]"
          >
            <button
              type="button"
              onClick={() => setThreadScope("stage")}
              className={`rounded px-2.5 py-1 transition-colors cursor-pointer ${
                threadScope === "stage"
                  ? "bg-[var(--bg-surface)] font-semibold text-[var(--ink-primary)]"
                  : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
              }`}
            >
              Current Stage
            </button>
            <button
              type="button"
              onClick={() => setThreadScope("all")}
              className={`rounded px-2.5 py-1 transition-colors cursor-pointer ${
                threadScope === "all"
                  ? "bg-[var(--bg-surface)] font-semibold text-[var(--ink-primary)]"
                  : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
              }`}
            >
              Full Session ({entries.length})
            </button>
          </div>
        </div>

        <div className="max-h-[480px] space-y-4 overflow-y-auto p-5">
          {visibleEntries.length === 0 ? (
            <div className="space-y-4">
              <div className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-4">
                <p className="font-mono text-[11px] uppercase tracking-wider text-[var(--ink-secondary)]">
                  Stage {stageMeta.code} Verification Checklist
                </p>
                <ul className="mt-2.5 space-y-1.5">
                  {stageMeta.checklist.map((item) => (
                    <li
                      key={item}
                      className="flex items-start gap-2 text-xs text-[var(--ink-secondary)]"
                    >
                      <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--accent-primary)]" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div>
                <p className="font-mono text-[11px] uppercase tracking-wider text-[var(--ink-muted)]">
                  Starter Reasoning Prompts (click to populate draft)
                </p>
                <div className="mt-2 grid gap-2">
                  {starterPrompts.map((promptText, index) => (
                    <button
                      key={index}
                      type="button"
                      onClick={() => onDraftMessageChange(promptText)}
                      className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 py-2.5 text-left text-xs leading-relaxed text-[var(--ink-secondary)] transition-colors hover:border-[var(--accent-primary)] hover:text-[var(--ink-primary)] cursor-pointer"
                    >
                      {promptText}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            visibleEntries.map((entry) => {
              if (entry.role === "user") {
                return (
                  <article
                    key={entry.id}
                    className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-4"
                  >
                    <div className="flex items-center justify-between font-mono text-[11px] text-[var(--ink-muted)]">
                      <span className="font-semibold text-[var(--ink-secondary)]">
                        Learner · {STAGE_METADATA[entry.stage].code}{" "}
                        {STAGE_METADATA[entry.stage].shortLabel}
                      </span>
                      <time dateTime={entry.timestamp}>
                        {new Date(entry.timestamp).toLocaleTimeString([], {
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </time>
                    </div>
                    <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-[var(--ink-primary)]">
                      {entry.content}
                    </p>
                  </article>
                );
              }

              const { response } = entry;
              const nextStage = getNextStage(response.stage);
              const canContinueToNext =
                response.stagePassed &&
                nextStage !== null &&
                canAccessStage(progress.unlockedStages, nextStage) &&
                activeStage !== nextStage;

              return (
                <article
                  key={entry.id}
                  className="space-y-3 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] p-5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-hairline)] pb-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 py-0.5 font-mono text-xs font-semibold text-[var(--ink-primary)]">
                        Reasoning: {response.reasoningScore}/100
                      </span>
                      <span
                        className={`rounded border px-2 py-0.5 font-mono text-[11px] font-medium ${
                          response.stagePassed
                            ? "border-[#99F6E4] bg-[#F0FDFA] text-[var(--accent-primary)]"
                            : "border-[#FDE68A] bg-[#FFFBEB] text-[var(--accent-warn)]"
                        }`}
                      >
                        {response.stagePassed ? "Stage Passed" : "Keep Refining"}
                      </span>
                    </div>

                    <span className="font-mono text-[11px] text-[var(--ink-muted)]">
                      {response.providerMeta.provider} ·{" "}
                      {response.providerMeta.latencyMs}ms
                      {response.providerMeta.fallbackUsed ? " (failover)" : ""}
                    </span>
                  </div>

                  {response.guardrail.triggered ? (
                    <div className="rounded-md border border-[#FECACA] bg-[#FEF2F2] p-3 text-xs text-[var(--accent-danger)]">
                      <div className="flex items-start gap-2">
                        <ShieldAlert
                          className="mt-0.5 h-4 w-4 shrink-0"
                          aria-hidden="true"
                        />
                        <div>
                          <p className="font-mono text-[11px] font-semibold uppercase">
                            Guardrail Intercepted · {response.guardrail.category}
                          </p>
                          {response.guardrail.reason ? (
                            <p className="mt-0.5">{response.guardrail.reason}</p>
                          ) : null}
                        </div>
                      </div>
                    </div>
                  ) : null}

                  <p className="text-sm leading-relaxed text-[var(--ink-primary)]">
                    {response.feedbackSummary}
                  </p>

                  {response.confirmedInsights.length > 0 ||
                  response.logicGaps.length > 0 ? (
                    <div className="grid gap-3 sm:grid-cols-2">
                      {response.confirmedInsights.length > 0 ? (
                        <div className="rounded-md border border-[#99F6E4] bg-[#F0FDFA] p-3">
                          <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--accent-primary)]">
                            Confirmed Insights
                          </p>
                          <ul className="mt-1.5 space-y-1">
                            {response.confirmedInsights.map((insight) => (
                              <li
                                key={insight}
                                className="flex items-start gap-1.5 text-xs text-[var(--ink-primary)]"
                              >
                                <Check
                                  className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--accent-primary)]"
                                  aria-hidden="true"
                                />
                                <span>{insight}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      ) : null}

                      {response.logicGaps.length > 0 ? (
                        <div className="rounded-md border border-[#FDE68A] bg-[#FFFBEB] p-3">
                          <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--accent-warn)]">
                            Logic Gaps to Address
                          </p>
                          <ul className="mt-1.5 space-y-1">
                            {response.logicGaps.map((gap) => (
                              <li
                                key={gap}
                                className="flex items-start gap-1.5 text-xs text-[var(--ink-primary)]"
                              >
                                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--accent-warn)]" />
                                <span>{gap}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      ) : null}
                    </div>
                  ) : null}

                  <div className="border-l-2 border-[var(--accent-primary)] bg-[var(--bg-canvas)] px-4 py-3">
                    <p className="font-mono text-[10px] uppercase tracking-wider text-[var(--accent-primary)]">
                      Next Socratic Question
                    </p>
                    <p className="mt-1 text-sm font-medium leading-relaxed text-[var(--ink-primary)]">
                      {response.socraticPrompt}
                    </p>
                  </div>

                  {canContinueToNext ? (
                    <div className="pt-1">
                      <button
                        type="button"
                        onClick={() => onSelectStage(nextStage)}
                        className="inline-flex items-center gap-2 rounded-md bg-[var(--accent-primary)] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[var(--accent-primary-hover)] cursor-pointer"
                      >
                        <span>
                          Continue to {STAGE_METADATA[nextStage].code}{" "}
                          {STAGE_METADATA[nextStage].shortLabel}
                        </span>
                        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  ) : null}
                </article>
              );
            })
          )}
        </div>
      </div>

      {/* Reasoning Composer */}
      <form
        onSubmit={handleFormSubmit}
        className="space-y-4 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5"
      >
        {activeStage === "EDGE_CASES" ? (
          <div>
            <div className="flex items-center justify-between">
              <label
                htmlFor="stage-pseudocode-draft"
                className="font-mono text-xs font-medium text-[var(--ink-primary)]"
              >
                Pseudocode Draft{" "}
                <span className="text-[var(--ink-muted)]">(Stage 03 tracing)</span>
              </label>
              <span className="font-mono text-[11px] text-[var(--ink-muted)]">
                {pseudocodeDraft.length} / 4000
              </span>
            </div>
            <textarea
              id="stage-pseudocode-draft"
              value={pseudocodeDraft}
              onChange={(e) => onPseudocodeDraftChange(e.target.value)}
              maxLength={4000}
              rows={5}
              disabled={submitting}
              placeholder="Write structured pseudocode showing initialization, main transitions, and boundary guards..."
              className="mt-1.5 w-full rounded-md border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 font-mono text-xs leading-relaxed text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:border-[var(--accent-primary)] focus:bg-[var(--bg-surface)] focus:outline-none"
            />
          </div>
        ) : null}

        <div>
          <div className="flex items-center justify-between">
            <label
              htmlFor="reasoning-composer"
              className="text-xs font-semibold text-[var(--ink-primary)]"
            >
              Your Reasoning ({stageMeta.code} {stageMeta.shortLabel})
            </label>
            <span className="font-mono text-[11px] text-[var(--ink-muted)]">
              {draftMessage.length} / 4000 · Ctrl/Cmd+Enter to evaluate
            </span>
          </div>
          <textarea
            id="reasoning-composer"
            value={draftMessage}
            onChange={(e) => onDraftMessageChange(e.target.value)}
            onKeyDown={handleComposerKeyDown}
            maxLength={4000}
            rows={4}
            disabled={submitting}
            placeholder={stageMeta.promptPlaceholder}
            className="mt-1.5 w-full rounded-md border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2.5 text-sm leading-relaxed text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:border-[var(--accent-primary)] focus:bg-[var(--bg-surface)] focus:outline-none"
          />
        </div>

        {errorState ? (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-xs text-[var(--accent-danger)]"
          >
            <div className="flex items-start gap-2">
              <AlertTriangle
                className="mt-0.5 h-4 w-4 shrink-0"
                aria-hidden="true"
              />
              <div>
                <p className="font-semibold">
                  {errorState.message}
                  {errorState.status === 429 && retryCountdown > 0
                    ? ` Retry available in ${retryCountdown}s.`
                    : ""}
                </p>
                {errorState.details && errorState.details.length > 0 ? (
                  <p className="mt-0.5 font-mono text-[11px]">
                    {errorState.details.join(" · ")}
                  </p>
                ) : null}
              </div>
            </div>
            <button
              type="button"
              disabled={submitting || retryCountdown > 0}
              onClick={onRetryTurn}
              className="inline-flex items-center gap-1 rounded border border-[#FECACA] bg-white px-2.5 py-1 font-mono text-[11px] font-semibold text-[var(--accent-danger)] transition-colors hover:bg-[#FEF2F2] disabled:opacity-50 cursor-pointer"
            >
              <RotateCcw className="h-3 w-3" aria-hidden="true" />
              <span>Retry</span>
            </button>
          </div>
        ) : null}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={submitting}
              onClick={handleLoadSampleDraft}
              title="Populates a first-principles example for the current stage so you can test live evaluation without bypassing guardrails."
              className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--ink-primary)] transition-colors hover:border-[var(--accent-primary)] hover:text-[var(--accent-primary)] disabled:opacity-50 cursor-pointer"
            >
              <FileText className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Load Sample Draft (Demo)</span>
            </button>

            <button
              type="button"
              disabled={submitting || draftMessage.length === 0}
              onClick={() => {
                setSampleNotice(null);
                onDraftMessageChange("");
              }}
              className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-3 py-1.5 text-xs font-medium text-[var(--ink-secondary)] transition-colors hover:text-[var(--ink-primary)] disabled:opacity-50 cursor-pointer"
            >
              Clear Draft
            </button>
          </div>

          <button
            type="submit"
            disabled={submitting || draftMessage.trim().length === 0}
            className="inline-flex items-center gap-2 rounded-md bg-[var(--accent-primary)] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[var(--accent-primary-hover)] disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
          >
            {submitting ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                <span>Analyzing logic...</span>
              </>
            ) : (
              <>
                <Send className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Evaluate Reasoning</span>
              </>
            )}
          </button>
        </div>

        <p className="font-mono text-[11px] text-[var(--ink-muted)]">
          {sampleNotice ??
            "Sample Draft populates conceptual first-principles reasoning for the active stage only; submit via Evaluate Reasoning to run server checks."}
        </p>
      </form>
    </section>
  );
}
