"use client";

import {
  AlertTriangle,
  ArrowRight,
  FlaskConical,
  Loader2,
  RotateCcw,
  ShieldAlert,
} from "lucide-react";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import type {
  EdgeFuzzCase,
  EdgeFuzzResponse,
  ProblemSpec,
} from "@/lib/domain/types";
import type { ClientErrorResult } from "@/lib/http/client";
import {
  EDGE_FUZZ_LIMITS,
  buildCoachFollowupFromFuzzResult,
  buildNaiveBaselineDraft,
  computeFuzzSummaryMetrics,
  validateEdgeFuzzInputs,
} from "@/lib/studio/edge-fuzz-helpers";

interface EdgeCaseFuzzerLabProps {
  problem: ProblemSpec;
  pseudocodeDraft: string;
  claimedInvariant: string;
  result: EdgeFuzzResponse | null;
  loading: boolean;
  errorState: ClientErrorResult | null;
  onPseudocodeChange: (value: string) => void;
  onClaimedInvariantChange: (value: string) => void;
  onRunFuzzer: () => void;
  onBringToCoach: (followupDraft: string) => void;
}

const OUTCOME_PRIORITY: Record<EdgeFuzzCase["predictedOutcome"], number> = {
  fail: 0,
  uncertain: 1,
  pass: 2,
};

const OUTCOME_BADGE_STYLES: Record<
  EdgeFuzzCase["predictedOutcome"],
  { label: string; classes: string }
> = {
  fail: {
    label: "Fail",
    classes: "border-[#FECACA] bg-[#FEF2F2] text-[var(--accent-danger)]",
  },
  uncertain: {
    label: "Uncertain",
    classes: "border-[#FDE68A] bg-[#FFFBEB] text-[var(--accent-warn)]",
  },
  pass: {
    label: "Pass",
    classes: "border-[#99F6E4] bg-[#F0FDFA] text-[var(--accent-primary)]",
  },
};

export function EdgeCaseFuzzerLab({
  problem,
  pseudocodeDraft,
  claimedInvariant,
  result,
  loading,
  errorState,
  onPseudocodeChange,
  onClaimedInvariantChange,
  onRunFuzzer,
  onBringToCoach,
}: EdgeCaseFuzzerLabProps) {
  const [validationErrors, setValidationErrors] = useState<{
    pseudocodeError: string | null;
    invariantError: string | null;
  }>({ pseudocodeError: null, invariantError: null });
  const [retryCountdown, setRetryCountdown] = useState(0);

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

  const metrics = useMemo(
    () => (result ? computeFuzzSummaryMetrics(result) : null),
    [result]
  );

  const orderedCases = useMemo(() => {
    if (!result) {
      return [];
    }
    return [...result.cases].sort(
      (a, b) =>
        OUTCOME_PRIORITY[a.predictedOutcome] -
        OUTCOME_PRIORITY[b.predictedOutcome]
    );
  }, [result]);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const check = validateEdgeFuzzInputs(pseudocodeDraft, claimedInvariant);
    setValidationErrors({
      pseudocodeError: check.pseudocodeError,
      invariantError: check.invariantError,
    });
    if (!check.valid || loading) {
      return;
    }
    onRunFuzzer();
  }

  function handleLoadNaiveBaseline() {
    const demo = buildNaiveBaselineDraft(problem);
    onPseudocodeChange(demo.pseudocode);
    onClaimedInvariantChange(demo.claimedInvariant);
    setValidationErrors({ pseudocodeError: null, invariantError: null });
  }

  function handleClear() {
    onPseudocodeChange("");
    onClaimedInvariantChange("");
    setValidationErrors({ pseudocodeError: null, invariantError: null });
  }

  return (
    <section
      aria-label="Adversarial edge-case fuzzer lab"
      className="space-y-5"
    >
      {/* Header Banner */}
      <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <FlaskConical
                className="h-4 w-4 text-[var(--accent-primary)]"
                aria-hidden="true"
              />
              <h2 className="font-serif text-xl font-medium text-[var(--ink-primary)]">
                Adversarial Edge-Case Fuzzer
              </h2>
            </div>
            <p className="mt-1.5 text-sm leading-relaxed text-[var(--ink-secondary)]">
              Stress-test your pseudocode and loop invariant against hidden
              boundary inputs before unlocking final synthesis.
            </p>
          </div>

          <span className="shrink-0 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-2.5 py-1 font-mono text-xs font-medium text-[var(--ink-secondary)]">
            {problem.hiddenEdgeCases.length} hidden cases armed
          </span>
        </div>
      </div>

      {/* Synced Inputs Form */}
      <form
        onSubmit={handleSubmit}
        className="space-y-4 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5"
      >
        <div>
          <div className="flex items-center justify-between">
            <label
              htmlFor="fuzzer-pseudocode-draft"
              className="font-mono text-xs font-medium text-[var(--ink-primary)]"
            >
              Pseudocode Draft
            </label>
            <span className="font-mono text-[11px] text-[var(--ink-muted)]">
              {pseudocodeDraft.length} / {EDGE_FUZZ_LIMITS.maxPseudocode} (min{" "}
              {EDGE_FUZZ_LIMITS.minPseudocode})
            </span>
          </div>
          <textarea
            id="fuzzer-pseudocode-draft"
            value={pseudocodeDraft}
            onChange={(e) => {
              onPseudocodeChange(e.target.value);
              if (validationErrors.pseudocodeError) {
                setValidationErrors((prev) => ({
                  ...prev,
                  pseudocodeError: null,
                }));
              }
            }}
            maxLength={EDGE_FUZZ_LIMITS.maxPseudocode}
            rows={6}
            disabled={loading}
            placeholder="Write structured pseudocode showing initialization, loops/transitions, and edge guards..."
            className="mt-1.5 w-full rounded-md border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2.5 font-mono text-xs leading-relaxed text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:border-[var(--accent-primary)] focus:bg-[var(--bg-surface)] focus:outline-none"
          />
          {validationErrors.pseudocodeError ? (
            <p className="mt-1 font-mono text-[11px] text-[var(--accent-danger)]">
              {validationErrors.pseudocodeError}
            </p>
          ) : null}
        </div>

        <div>
          <div className="flex items-center justify-between">
            <label
              htmlFor="fuzzer-claimed-invariant"
              className="font-mono text-xs font-medium text-[var(--ink-primary)]"
            >
              Claimed Invariant
            </label>
            <span className="font-mono text-[11px] text-[var(--ink-muted)]">
              {claimedInvariant.length} / {EDGE_FUZZ_LIMITS.maxInvariant} (min{" "}
              {EDGE_FUZZ_LIMITS.minInvariant})
            </span>
          </div>
          <textarea
            id="fuzzer-claimed-invariant"
            value={claimedInvariant}
            onChange={(e) => {
              onClaimedInvariantChange(e.target.value);
              if (validationErrors.invariantError) {
                setValidationErrors((prev) => ({
                  ...prev,
                  invariantError: null,
                }));
              }
            }}
            maxLength={EDGE_FUZZ_LIMITS.maxInvariant}
            rows={3}
            disabled={loading}
            placeholder="State what remains true before and after every step (e.g., monotonicity, bounds, heap order, or visited guarantee)..."
            className="mt-1.5 w-full rounded-md border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-sm leading-relaxed text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:border-[var(--accent-primary)] focus:bg-[var(--bg-surface)] focus:outline-none"
          />
          {validationErrors.invariantError ? (
            <p className="mt-1 font-mono text-[11px] text-[var(--accent-danger)]">
              {validationErrors.invariantError}
            </p>
          ) : null}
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
              disabled={loading || retryCountdown > 0}
              onClick={onRunFuzzer}
              className="inline-flex items-center gap-1 rounded border border-[#FECACA] bg-white px-2.5 py-1 font-mono text-[11px] font-semibold text-[var(--accent-danger)] transition-colors hover:bg-[#FEF2F2] disabled:opacity-50 cursor-pointer"
            >
              <RotateCcw className="h-3 w-3" aria-hidden="true" />
              <span>Retry</span>
            </button>
          </div>
        ) : null}

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-hairline)] pt-4">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={loading}
              onClick={handleLoadNaiveBaseline}
              className="rounded-md border border-[var(--border-strong)] bg-[var(--bg-subtle)] px-3 py-1.5 font-mono text-[11px] font-medium text-[var(--ink-primary)] transition-colors hover:border-[var(--accent-primary)] hover:text-[var(--accent-primary)] disabled:opacity-50 cursor-pointer"
            >
              Load Naive Baseline (Demo)
            </button>
            <button
              type="button"
              disabled={
                loading ||
                (pseudocodeDraft.length === 0 && claimedInvariant.length === 0)
              }
              onClick={handleClear}
              className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--ink-secondary)] transition-colors hover:text-[var(--ink-primary)] disabled:opacity-50 cursor-pointer"
            >
              Clear
            </button>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center gap-2 rounded-md bg-[var(--accent-primary)] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[var(--accent-primary-hover)] disabled:cursor-not-allowed disabled:opacity-55 cursor-pointer"
          >
            {loading ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                <span>Stress-testing invariant...</span>
              </>
            ) : (
              <>
                <FlaskConical className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Run Edge-Case Fuzzer</span>
              </>
            )}
          </button>
        </div>
      </form>

      {/* Guardrail Alert + Verdict Scorecard */}
      {result && metrics ? (
        <div className="space-y-4">
          {result.guardrail.triggered ? (
            <div
              role="alert"
              className="rounded-md border border-[#FECACA] bg-[#FEF2F2] p-4 text-xs text-[var(--accent-danger)]"
            >
              <div className="flex items-start gap-2.5">
                <ShieldAlert
                  className="mt-0.5 h-4 w-4 shrink-0"
                  aria-hidden="true"
                />
                <div>
                  <p className="font-mono text-[11px] font-semibold uppercase">
                    Guardrail Intercepted · {result.guardrail.category}
                  </p>
                  {result.guardrail.reason ? (
                    <p className="mt-0.5">{result.guardrail.reason}</p>
                  ) : null}
                </div>
              </div>
            </div>
          ) : null}

          <div className="rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5">
                <span
                  className={`rounded-md border px-2.5 py-0.5 font-mono text-xs font-semibold ${
                    result.overallVerdict === "robust"
                      ? "border-[#99F6E4] bg-[#F0FDFA] text-[var(--accent-primary)]"
                      : result.overallVerdict === "partial"
                        ? "border-[#FDE68A] bg-[#FFFBEB] text-[var(--accent-warn)]"
                        : "border-[#FECACA] bg-[#FEF2F2] text-[var(--accent-danger)]"
                  }`}
                >
                  {metrics.verdictLabel}
                </span>
                <span className="font-serif text-lg font-medium text-[var(--ink-primary)]">
                  {metrics.passCount} / {metrics.totalCount} Cases Passed
                </span>
              </div>

              <span className="font-mono text-[11px] text-[var(--ink-muted)]">
                {result.providerMeta.provider} · {result.providerMeta.latencyMs}ms
                {result.providerMeta.fallbackUsed ? " (failover)" : ""}
              </span>
            </div>

            {/* Flat 1px-bordered pass bar */}
            <div className="mt-3 h-2 w-full overflow-hidden rounded-sm border border-[var(--border-hairline)] bg-[var(--bg-subtle)]">
              <div
                className={`h-full transition-all duration-300 ${
                  result.overallVerdict === "robust"
                    ? "bg-[var(--accent-primary)]"
                    : result.overallVerdict === "partial"
                      ? "bg-[var(--accent-warn)]"
                      : "bg-[var(--accent-danger)]"
                }`}
                style={{ width: `${metrics.passRatePercent}%` }}
              />
            </div>

            <div className="mt-3 flex flex-wrap gap-4 font-mono text-xs text-[var(--ink-secondary)]">
              <span>Passed: {metrics.passCount}</span>
              <span>Failed: {metrics.failCount}</span>
              <span>Uncertain: {metrics.uncertainCount}</span>
              <span>Pass Rate: {metrics.passRatePercent}%</span>
            </div>
          </div>

          <div className="space-y-3">
            {orderedCases.map((testCase) => {
              const badge = OUTCOME_BADGE_STYLES[testCase.predictedOutcome];
              return (
                <article
                  key={testCase.id}
                  className="space-y-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-serif text-base font-medium text-[var(--ink-primary)]">
                      {testCase.name}
                    </h3>
                    <span
                      className={`rounded border px-2 py-0.5 font-mono text-[11px] font-semibold ${badge.classes}`}
                    >
                      {badge.label}
                    </span>
                  </div>

                  <div className="grid gap-2 sm:grid-cols-2">
                    <div className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3">
                      <p className="font-mono text-[10px] uppercase tracking-wider text-[var(--ink-muted)]">
                        Counterexample Input
                      </p>
                      <p className="mt-1 font-mono text-xs text-[var(--ink-primary)]">
                        {testCase.input}
                      </p>
                    </div>
                    <div className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3">
                      <p className="font-mono text-[10px] uppercase tracking-wider text-[var(--ink-muted)]">
                        Expected Behavior
                      </p>
                      <p className="mt-1 font-mono text-xs text-[var(--ink-primary)]">
                        {testCase.expectedBehavior}
                      </p>
                    </div>
                  </div>

                  {testCase.failureExplanation.trim().length > 0 ? (
                    <div className="text-xs leading-relaxed text-[var(--ink-secondary)]">
                      <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-primary)]">
                        Diagnosis:{" "}
                      </span>
                      {testCase.failureExplanation}
                    </div>
                  ) : null}

                  {testCase.probingQuestion.trim().length > 0 ? (
                    <div className="border-l-2 border-[var(--accent-primary)] bg-[var(--bg-canvas)] px-3.5 py-2.5">
                      <p className="font-mono text-[10px] uppercase tracking-wider text-[var(--accent-primary)]">
                        Probing Question
                      </p>
                      <p className="mt-1 text-xs leading-relaxed text-[var(--ink-primary)]">
                        {testCase.probingQuestion}
                      </p>
                    </div>
                  ) : null}
                </article>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-4">
            <p className="text-xs text-[var(--ink-secondary)]">
              Bring these counterexample diagnostics into the Stage 03 Coach to
              defend your patch and unlock synthesis.
            </p>
            <button
              type="button"
              onClick={() =>
                onBringToCoach(buildCoachFollowupFromFuzzResult(result))
              }
              className="inline-flex items-center gap-2 rounded-md bg-[var(--accent-primary)] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[var(--accent-primary-hover)] cursor-pointer"
            >
              <span>Bring Findings to Socratic Coach</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      ) : null}
    </section>
  );
}
