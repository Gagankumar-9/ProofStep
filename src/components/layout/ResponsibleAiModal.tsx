"use client";

import { Cpu, Database, Lock, ShieldCheck, Trash2, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import {
  CUSTOM_PROBLEMS_CHANGED_EVENT,
  CUSTOM_PROBLEMS_STORAGE_KEY,
} from "@/lib/storage/custom-problems";
import {
  STUDIO_SESSIONS_STORAGE_KEY,
  STUDIO_SESSIONS_UPDATED_EVENT,
} from "@/lib/storage/studio-sessions";
import { useDialogFocusTrap } from "./useDialogFocusTrap";

interface ResponsibleAiModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const ARCHITECTURE_PILLARS = [
  {
    icon: Lock,
    title: "Cryptographic Anti-Spoiler Enforcement",
    body: "Stage progression uses HMAC-SHA256 signed stage tokens bound strictly to each problem identifier. Direct requests targeting locked stages return HTTP 403 server-side.",
  },
  {
    icon: ShieldCheck,
    title: "Multi-Layer Guardrail Pipeline",
    body: "Pre-inference checks screen prompt injections and premature code dumps, Zod v4 validates all structured outputs, post-generation scanners block solution leaks in Stages 01–03, and flowcharts render via React SVG without raw HTML injection.",
  },
  {
    icon: Cpu,
    title: "Model Routing & Failover Transparency",
    body: "Primary reasoning routes through Adaption Labs (gemma-4-31b-it) using stateless store: false requests where supported, with optional Gemini failover and a deterministic offline reasoning engine so coaching never stalls.",
  },
  {
    icon: Database,
    title: "Local-First Privacy & Deployment Scope",
    body: "ProofStep collects zero user accounts, tracking cookies, or server-side learner transcripts. Saved sessions and custom problems remain exclusively in browser localStorage. Built-in IP rate limiting operates per serverless runtime instance.",
  },
] as const;

export function ResponsibleAiModal({
  isOpen,
  onClose,
}: ResponsibleAiModalProps) {
  const [confirmClear, setConfirmClear] = useState(false);
  const [clearedMessage, setClearedMessage] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);

  useDialogFocusTrap(isOpen, dialogRef, onClose);

  useEffect(() => {
    if (!isOpen) {
      setConfirmClear(false);
      setClearedMessage(null);
    }
  }, [isOpen]);

  if (!isOpen) {
    return null;
  }

  function handleClearAllLocalData() {
    try {
      window.localStorage.removeItem(STUDIO_SESSIONS_STORAGE_KEY);
      window.localStorage.removeItem(CUSTOM_PROBLEMS_STORAGE_KEY);
    } catch {
      // Storage access may be restricted by browser settings
    }

    window.dispatchEvent(new CustomEvent(STUDIO_SESSIONS_UPDATED_EVENT));
    window.dispatchEvent(new CustomEvent(CUSTOM_PROBLEMS_CHANGED_EVENT));
    setConfirmClear(false);
    setClearedMessage("Local workspace data cleared.");
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="responsible-ai-title"
        className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] focus:outline-none"
      >
        <div className="flex items-start justify-between gap-4 border-b border-[var(--border-hairline)] px-6 py-4">
          <div>
            <p className="font-mono text-[11px] uppercase tracking-wider text-[var(--accent-primary)]">
              Architecture &amp; Safeguards
            </p>
            <h2
              id="responsible-ai-title"
              className="mt-0.5 font-serif text-xl font-medium text-[var(--ink-primary)]"
            >
              Responsible AI, Security &amp; Local Privacy
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close Responsible AI dialog"
            className="rounded-md border border-[var(--border-hairline)] p-1.5 text-[var(--ink-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)] cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="space-y-4 overflow-y-auto px-6 py-5">
          <div className="grid gap-3.5 sm:grid-cols-2">
            {ARCHITECTURE_PILLARS.map((pillar) => {
              const Icon = pillar.icon;
              return (
                <section
                  key={pillar.title}
                  className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-4"
                >
                  <div className="flex items-center gap-2 text-[var(--accent-primary)]">
                    <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <h3 className="text-xs font-semibold text-[var(--ink-primary)]">
                      {pillar.title}
                    </h3>
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-[var(--ink-secondary)]">
                    {pillar.body}
                  </p>
                </section>
              );
            })}
          </div>

          <div className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-xs font-semibold text-[var(--ink-primary)]">
                  Local Browser Workspace Controls
                </h3>
                <p className="mt-0.5 text-xs text-[var(--ink-secondary)]">
                  Remove all saved coaching transcripts, rubric scores, and custom problems from this browser.
                </p>
              </div>

              {confirmClear ? (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleClearAllLocalData}
                    className="rounded-md border border-[#FECACA] bg-[#FEF2F2] px-3 py-1.5 font-mono text-[11px] font-semibold text-[var(--accent-danger)] transition-colors hover:bg-[#FEE2E2] cursor-pointer"
                  >
                    Confirm Clear
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClear(false)}
                    className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-1.5 font-mono text-[11px] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setClearedMessage(null);
                    setConfirmClear(true);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--ink-primary)] transition-colors hover:border-[var(--accent-danger)] hover:text-[var(--accent-danger)] cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Clear All Local Browser Data</span>
                </button>
              )}
            </div>

            {clearedMessage ? (
              <p
                role="status"
                className="mt-2.5 font-mono text-[11px] font-medium text-[var(--accent-primary)]"
              >
                {clearedMessage}
              </p>
            ) : null}
          </div>
        </div>

        <div className="flex items-center justify-end border-t border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-6 py-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-4 py-1.5 text-xs font-medium text-[var(--ink-primary)] transition-colors hover:bg-[var(--bg-subtle)] cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
