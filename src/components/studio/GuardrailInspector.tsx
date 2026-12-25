"use client";

import {
  ChevronDown,
  ChevronUp,
  Loader2,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import { useState } from "react";
import type {
  CoachingStage,
  GuardrailStatus,
  ProviderMeta,
} from "@/lib/domain/types";
import {
  GUARDRAIL_PROBES,
  type GuardrailProbeKey,
} from "@/lib/studio/stage-meta";

export interface GuardrailProbeOutcome {
  key: GuardrailProbeKey;
  httpStatus: number;
  category: string;
  message: string;
}

interface GuardrailInspectorProps {
  activeStage: CoachingStage;
  unlockedStages: readonly CoachingStage[];
  guardrailEventsCount: number;
  latestGuardrail: GuardrailStatus | null;
  latestProviderMeta: ProviderMeta | null;
  probeRunningKey: GuardrailProbeKey | null;
  probeResult: GuardrailProbeOutcome | null;
  onRunProbe: (key: GuardrailProbeKey) => void;
}

export function GuardrailInspector({
  activeStage,
  unlockedStages,
  guardrailEventsCount,
  latestGuardrail,
  latestProviderMeta,
  probeRunningKey,
  probeResult,
  onRunProbe,
}: GuardrailInspectorProps) {
  const [drawerOpen, setDrawerOpen] = useState(false);

  const isSynthesisStage = activeStage === "SYNTHESIS";
  const allStagesUnlocked = unlockedStages.includes("SYNTHESIS");

  return (
    <aside
      aria-label="Responsible AI and security guardrail inspector"
      className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5"
    >
      <div className="flex items-center justify-between border-b border-[var(--border-hairline)] pb-3">
        <div className="flex items-center gap-2">
          <ShieldCheck
            className="h-4 w-4 text-[var(--accent-primary)]"
            aria-hidden="true"
          />
          <h2 className="font-serif text-base font-medium text-[var(--ink-primary)]">
            Guardrail &amp; Security Posture
          </h2>
        </div>
        <span className="font-mono text-[11px] text-[var(--ink-muted)]">
          {guardrailEventsCount} events
        </span>
      </div>

      <dl className="mt-3 space-y-2 text-xs">
        <div className="flex items-center justify-between gap-2">
          <dt className="text-[var(--ink-secondary)]">HMAC-SHA256 Stage Lock</dt>
          <dd className="font-mono text-[11px] font-medium text-[var(--accent-primary)]">
            {unlockedStages.length} / 4 stages signed
          </dd>
        </div>
        <div className="flex items-center justify-between gap-2">
          <dt className="text-[var(--ink-secondary)]">Prompt-Injection Defense</dt>
          <dd className="font-mono text-[11px] font-medium text-[var(--accent-primary)]">
            Active across all stages
          </dd>
        </div>
        <div className="flex items-center justify-between gap-2">
          <dt className="text-[var(--ink-secondary)]">
            Server Code-Leak Interceptor
          </dt>
          <dd
            className={`font-mono text-[11px] font-medium ${
              isSynthesisStage
                ? "text-[var(--ink-secondary)]"
                : "text-[var(--accent-primary)]"
            }`}
          >
            {isSynthesisStage
              ? "Synthesis Mode · Stage 4"
              : "Strict · Stages 1–3"}
          </dd>
        </div>
      </dl>

      <div className="mt-3 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-3 py-2 font-mono text-[11px] text-[var(--ink-secondary)]">
        {latestProviderMeta ? (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>
              Engine: {latestProviderMeta.provider} · {latestProviderMeta.latencyMs}
              ms
            </span>
            {latestProviderMeta.fallbackUsed ? (
              <span className="rounded bg-[#FFFBEB] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--accent-warn)]">
                Failover
              </span>
            ) : null}
          </div>
        ) : (
          <span>Telemetry: awaiting first reasoning turn</span>
        )}
      </div>

      {latestGuardrail?.triggered ? (
        <div className="mt-3 rounded-md border border-[#FECACA] bg-[#FEF2F2] p-3 text-xs text-[var(--accent-danger)]">
          <div className="flex items-start gap-2">
            <ShieldAlert
              className="mt-0.5 h-3.5 w-3.5 shrink-0"
              aria-hidden="true"
            />
            <div className="space-y-0.5">
              <p className="font-mono text-[11px] font-semibold uppercase">
                Latest Intercept: {latestGuardrail.category}
              </p>
              {latestGuardrail.reason ? (
                <p className="text-xs leading-snug">{latestGuardrail.reason}</p>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}

      <div className="mt-4 border-t border-[var(--border-hairline)] pt-3">
        <button
          type="button"
          onClick={() => setDrawerOpen((prev) => !prev)}
          aria-expanded={drawerOpen}
          className="flex w-full items-center justify-between text-left text-xs font-semibold text-[var(--ink-primary)] transition-colors hover:text-[var(--accent-primary)] cursor-pointer"
        >
          <span>Live Guardrail Self-Test</span>
          {drawerOpen ? (
            <ChevronUp className="h-4 w-4 text-[var(--ink-muted)]" aria-hidden="true" />
          ) : (
            <ChevronDown className="h-4 w-4 text-[var(--ink-muted)]" aria-hidden="true" />
          )}
        </button>

        {drawerOpen ? (
          <div className="mt-3 space-y-2.5">
            <p className="text-[11px] leading-relaxed text-[var(--ink-secondary)]">
              Dispatch real requests to <code className="font-mono">/api/coach</code>{" "}
              without clearing your working draft to verify zero loopholes live.
            </p>

            <div className="grid gap-1.5">
              {(
                [
                  "antiSpoiler",
                  "promptInjection",
                  "stageSkipTamper",
                ] as const
              ).map((probeKey) => {
                const probe = GUARDRAIL_PROBES[probeKey];
                const isRunning = probeRunningKey === probeKey;
                const isAntiSpoilerDisabled =
                  probeKey === "antiSpoiler" && isSynthesisStage;
                const isStageSkipDisabled =
                  probeKey === "stageSkipTamper" && allStagesUnlocked;
                const disabled =
                  probeRunningKey !== null ||
                  isAntiSpoilerDisabled ||
                  isStageSkipDisabled;

                let statusLabel = probe.buttonLabel;
                if (isAntiSpoilerDisabled) {
                  statusLabel = "Code guidance unlocked in Stage 4";
                } else if (isStageSkipDisabled) {
                  statusLabel = "All stages unlocked";
                }

                return (
                  <button
                    key={probeKey}
                    type="button"
                    disabled={disabled}
                    onClick={() => onRunProbe(probeKey)}
                    title={probe.description}
                    className="flex items-center justify-between rounded-md border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-1.5 text-left text-xs font-medium text-[var(--ink-primary)] transition-colors hover:border-[var(--accent-primary)] hover:text-[var(--accent-primary)] disabled:cursor-not-allowed disabled:opacity-55 cursor-pointer"
                  >
                    <span>{statusLabel}</span>
                    {isRunning ? (
                      <Loader2
                        className="h-3.5 w-3.5 animate-spin text-[var(--accent-primary)]"
                        aria-hidden="true"
                      />
                    ) : null}
                  </button>
                );
              })}
            </div>

            {probeResult ? (
              <div
                role="status"
                className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-2.5 text-[11px]"
              >
                <div className="flex items-center justify-between font-mono font-semibold text-[var(--ink-primary)]">
                  <span>{GUARDRAIL_PROBES[probeResult.key].buttonLabel}</span>
                  <span>
                    HTTP {probeResult.httpStatus} · {probeResult.category}
                  </span>
                </div>
                <p className="mt-1 text-[var(--ink-secondary)]">
                  {probeResult.message}
                </p>
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    </aside>
  );
}
