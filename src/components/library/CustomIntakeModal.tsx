"use client";

import { AlertTriangle, Loader2, ShieldAlert, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { useDialogFocusTrap } from "@/components/layout/useDialogFocusTrap";
import type { GuardrailStatus } from "@/lib/domain/types";
import { submitCustomProblemIntake } from "@/lib/http/client";
import {
  saveCustomProblem,
  type StoredCustomProblem,
} from "@/lib/storage/custom-problems";

const SAMPLE_TITLE_HINT = "Server Maintenance Window Merge";
const SAMPLE_RAW_PROMPT =
  "Given an array of scheduled server maintenance windows [start, end] where 1 <= intervals.length <= 10^5 and 0 <= start <= end <= 10^9, merge all overlapping maintenance windows (including intervals touching at an exact boundary endpoint such as [1, 4] and [4, 7]) and return the sorted list of non-overlapping consolidated intervals.";

interface CustomIntakeModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCreated: (record: StoredCustomProblem) => void;
}

export function CustomIntakeModal({
  isOpen,
  onClose,
  onCreated,
}: CustomIntakeModalProps) {
  const router = useRouter();
  const [titleHint, setTitleHint] = useState("");
  const [rawPrompt, setRawPrompt] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorState, setErrorState] = useState<{
    message: string;
    details?: string[];
    guardrail?: GuardrailStatus;
  } | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);

  useDialogFocusTrap(isOpen, dialogRef, onClose, submitting);

  if (!isOpen) {
    return null;
  }

  function handleLoadSample() {
    setTitleHint(SAMPLE_TITLE_HINT);
    setRawPrompt(SAMPLE_RAW_PROMPT);
    setErrorState(null);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmedPrompt = rawPrompt.trim();
    if (trimmedPrompt.length < 30) {
      setErrorState({
        message:
          "Please provide at least 30 characters describing the algorithmic problem and bounds.",
      });
      return;
    }

    setSubmitting(true);
    setErrorState(null);

    const result = await submitCustomProblemIntake({
      rawPrompt: trimmedPrompt,
      titleHint: titleHint.trim() || undefined,
    });

    if (!result.ok) {
      setSubmitting(false);
      setErrorState({
        message: result.message,
        details: result.details,
        guardrail: result.guardrail,
      });
      return;
    }

    const record: StoredCustomProblem = {
      problem: result.data.problem,
      initialStageToken: result.data.initialStageToken,
      createdAt: new Date().toISOString(),
    };

    saveCustomProblem(record);
    onCreated(record);
    setSubmitting(false);
    setTitleHint("");
    setRawPrompt("");
    onClose();
    router.push(`/studio/${record.problem.slug}`);
  }

  const trimmedLength = rawPrompt.trim().length;
  const isPromptReady = trimmedLength >= 30 && rawPrompt.length <= 5000;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#111827]/45 p-4"
      onClick={() => {
        if (!submitting) {
          onClose();
        }
      }}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="custom-intake-heading"
        className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] shadow-sm focus:outline-none"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between border-b border-[var(--border-hairline)] px-6 py-4">
          <div>
            <p className="font-mono text-[11px] uppercase tracking-wider text-[var(--accent-primary)]">
              Custom Problem Intake
            </p>
            <h2
              id="custom-intake-heading"
              className="mt-1 font-serif text-2xl font-medium text-[var(--ink-primary)]"
            >
              Structure an Algorithmic Statement
            </h2>
          </div>

          <button
            type="button"
            aria-label="Close custom intake dialog"
            disabled={submitting}
            onClick={onClose}
            className="rounded-md p-1.5 text-[var(--ink-muted)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)] disabled:opacity-50 cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <form
          onSubmit={handleSubmit}
          className="space-y-4 overflow-y-auto px-6 py-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-3.5 py-2.5">
            <p className="text-xs text-[var(--ink-secondary)]">
              ProofStep extracts quantitative constraints, hidden edge cases, and
              data structure trade-offs without revealing solution code.
            </p>
            <button
              type="button"
              onClick={handleLoadSample}
              disabled={submitting}
              className="shrink-0 rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 py-1 font-mono text-[11px] font-medium text-[var(--ink-primary)] transition-colors hover:border-[var(--accent-primary)] hover:text-[var(--accent-primary)] disabled:opacity-50 cursor-pointer"
            >
              Load Sample Problem
            </button>
          </div>

          <div>
            <label
              htmlFor="custom-title-hint"
              className="block text-xs font-medium text-[var(--ink-primary)]"
            >
              Title Hint <span className="text-[var(--ink-muted)]">(optional)</span>
            </label>
            <input
              id="custom-title-hint"
              type="text"
              value={titleHint}
              onChange={(e) => setTitleHint(e.target.value)}
              maxLength={120}
              disabled={submitting}
              placeholder="e.g., Server Maintenance Window Merge"
              className="mt-1.5 w-full rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:border-[var(--accent-primary)] focus:outline-none"
            />
          </div>

          <div>
            <div className="flex items-center justify-between">
              <label
                htmlFor="custom-raw-prompt"
                className="block text-xs font-medium text-[var(--ink-primary)]"
              >
                Problem Statement
              </label>
              <span
                className={`font-mono text-[11px] ${
                  trimmedLength > 0 && trimmedLength < 30
                    ? "text-[var(--accent-warn)]"
                    : "text-[var(--ink-muted)]"
                }`}
              >
                {rawPrompt.length} / 5000 chars (min 30)
              </span>
            </div>
            <textarea
              id="custom-raw-prompt"
              value={rawPrompt}
              onChange={(e) => setRawPrompt(e.target.value)}
              minLength={30}
              maxLength={5000}
              rows={6}
              required
              disabled={submitting}
              placeholder="Paste the problem description, input/output expectations, and numeric bounds..."
              className="mt-1.5 w-full rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2.5 font-sans text-sm leading-relaxed text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:border-[var(--accent-primary)] focus:outline-none"
            />
          </div>

          {errorState ? (
            <div
              role="alert"
              className={`rounded-md border p-3.5 text-xs ${
                errorState.guardrail?.triggered
                  ? "border-[#FDE68A] bg-[#FFFBEB] text-[var(--accent-warn)]"
                  : "border-[#FECACA] bg-[#FEF2F2] text-[var(--accent-danger)]"
              }`}
            >
              <div className="flex items-start gap-2.5">
                {errorState.guardrail?.triggered ? (
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                ) : (
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                )}
                <div className="space-y-1">
                  <p className="font-semibold">{errorState.message}</p>
                  {errorState.guardrail?.reason ? (
                    <p className="font-mono text-[11px]">
                      Guardrail ({errorState.guardrail.category}):{" "}
                      {errorState.guardrail.reason}
                    </p>
                  ) : null}
                  {errorState.details && errorState.details.length > 0 ? (
                    <ul className="list-disc pl-4 space-y-0.5">
                      {errorState.details.map((detail) => (
                        <li key={detail}>{detail}</li>
                      ))}
                    </ul>
                  ) : null}
                </div>
              </div>
            </div>
          ) : null}

          <div className="flex items-center justify-end gap-3 border-t border-[var(--border-hairline)] pt-4">
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className="rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-4 py-2 text-xs font-medium text-[var(--ink-secondary)] transition-colors hover:text-[var(--ink-primary)] disabled:opacity-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || !isPromptReady}
              className="inline-flex items-center gap-2 rounded-md bg-[var(--accent-primary)] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[var(--accent-primary-hover)] disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  <span>Structuring constraints &amp; edge cases...</span>
                </>
              ) : (
                <span>Structure &amp; Open Studio</span>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
