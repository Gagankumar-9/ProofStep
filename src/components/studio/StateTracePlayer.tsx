"use client";

import {
  ChevronLeft,
  ChevronRight,
  Lock,
  Pause,
  Play,
  RotateCcw,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import type { ProblemSpec } from "@/lib/domain/types";
import {
  clampTraceStepIndex,
  computeVariableDiff,
} from "@/lib/studio/trace-helpers";

interface StateTracePlayerProps {
  problem: ProblemSpec;
  unlocked: boolean;
  highlightStepIndex: number | null;
}

const PLAYBACK_INTERVAL_MS = 1400;

export function StateTracePlayer({
  problem,
  unlocked,
  highlightStepIndex,
}: StateTracePlayerProps) {
  const steps = problem.referenceTrace.steps;
  const [activeIndex, setActiveIndex] = useState<number>(() =>
    clampTraceStepIndex(highlightStepIndex, steps.length)
  );
  const [isPlaying, setIsPlaying] = useState(false);

  useEffect(() => {
    if (!unlocked || highlightStepIndex === null) {
      return;
    }
    setActiveIndex(clampTraceStepIndex(highlightStepIndex, steps.length));
    setIsPlaying(false);
  }, [unlocked, highlightStepIndex, steps.length]);

  useEffect(() => {
    if (!unlocked || !isPlaying) {
      return;
    }

    const intervalId = window.setInterval(() => {
      setActiveIndex((prev) => {
        if (prev >= steps.length - 1) {
          setIsPlaying(false);
          return prev;
        }
        return prev + 1;
      });
    }, PLAYBACK_INTERVAL_MS);

    return () => {
      window.clearInterval(intervalId);
    };
  }, [unlocked, isPlaying, steps.length]);

  const safeIndex = clampTraceStepIndex(activeIndex, steps.length);
  const currentStep = steps[safeIndex];
  const prevStep = safeIndex > 0 ? steps[safeIndex - 1] : null;

  const variableDiffs = useMemo(() => {
    if (!currentStep) {
      return [];
    }
    return computeVariableDiff(currentStep, prevStep);
  }, [currentStep, prevStep]);

  if (!unlocked) {
    return (
      <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6">
        <div className="flex items-start gap-3">
          <div className="rounded-md border border-[#FDE68A] bg-[#FFFBEB] p-2 text-[var(--accent-warn)]">
            <Lock className="h-4 w-4" aria-hidden="true" />
          </div>
          <div>
            <p className="font-mono text-[11px] uppercase tracking-wider text-[var(--accent-warn)]">
              Locked Until Stage 04 · Synthesis
            </p>
            <h3 className="mt-1 font-serif text-lg font-medium text-[var(--ink-primary)]">
              Interactive Execution State-Trace Player
            </h3>
            <p className="mt-1.5 text-sm leading-relaxed text-[var(--ink-secondary)]">
              The reference execution trace ({steps.length} frames) unlocks
              automatically at <strong>Stage 04 (Synthesis)</strong> after passing
              Decomposition, Data Structure, and Edge-Case verification.
            </p>
          </div>
        </div>
      </div>
    );
  }

  if (!currentStep) {
    return null;
  }

  function handleReset() {
    setIsPlaying(false);
    setActiveIndex(0);
  }

  function handlePrev() {
    setIsPlaying(false);
    setActiveIndex((prev) => Math.max(0, prev - 1));
  }

  function handleNext() {
    setIsPlaying(false);
    setActiveIndex((prev) => Math.min(steps.length - 1, prev + 1));
  }

  function handleTogglePlay() {
    if (isPlaying) {
      setIsPlaying(false);
      return;
    }
    if (safeIndex >= steps.length - 1) {
      setActiveIndex(0);
    }
    setIsPlaying(true);
  }

  return (
    <div className="space-y-4 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-hairline)] pb-3">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-wider text-[var(--accent-primary)]">
            Reference Execution Trace
          </p>
          <p className="mt-0.5 font-mono text-xs text-[var(--ink-primary)]">
            {problem.referenceTrace.inputLabel}
          </p>
        </div>

        <span className="rounded border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-2.5 py-1 font-mono text-xs font-semibold text-[var(--ink-primary)]">
          Frame {safeIndex + 1} / {steps.length}
        </span>
      </div>

      {/* Playback Toolbar + Scrubber */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            aria-label="Reset trace to first frame"
            onClick={handleReset}
            className="inline-flex items-center gap-1 rounded-md border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2.5 py-1.5 font-mono text-[11px] font-medium text-[var(--ink-primary)] transition-colors hover:border-[var(--accent-primary)] cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Reset</span>
          </button>

          <button
            type="button"
            aria-label="Previous trace frame"
            disabled={safeIndex === 0}
            onClick={handlePrev}
            className="inline-flex items-center gap-1 rounded-md border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2.5 py-1.5 font-mono text-[11px] font-medium text-[var(--ink-primary)] transition-colors hover:border-[var(--accent-primary)] disabled:opacity-45 cursor-pointer"
          >
            <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Prev</span>
          </button>

          <button
            type="button"
            onClick={handleTogglePlay}
            className="inline-flex items-center gap-1.5 rounded-md bg-[var(--accent-primary)] px-3 py-1.5 font-mono text-[11px] font-semibold text-white transition-colors hover:bg-[var(--accent-primary-hover)] cursor-pointer"
          >
            {isPlaying ? (
              <>
                <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Pause</span>
              </>
            ) : (
              <>
                <Play className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Play</span>
              </>
            )}
          </button>

          <button
            type="button"
            aria-label="Next trace frame"
            disabled={safeIndex >= steps.length - 1}
            onClick={handleNext}
            className="inline-flex items-center gap-1 rounded-md border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2.5 py-1.5 font-mono text-[11px] font-medium text-[var(--ink-primary)] transition-colors hover:border-[var(--accent-primary)] disabled:opacity-45 cursor-pointer"
          >
            <span>Next</span>
            <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>

        {/* Step Scrubber Pills */}
        <div
          role="group"
          aria-label="Trace step scrubber"
          className="flex flex-wrap items-center gap-1"
        >
          {steps.map((step, idx) => {
            const active = idx === safeIndex;
            return (
              <button
                key={step.stepNumber}
                type="button"
                aria-current={active ? "step" : undefined}
                onClick={() => {
                  setIsPlaying(false);
                  setActiveIndex(idx);
                }}
                className={`h-7 min-w-7 rounded border px-2 font-mono text-xs font-medium transition-colors cursor-pointer ${
                  active
                    ? "border-[var(--accent-primary)] bg-[var(--accent-primary)] text-white"
                    : "border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]"
                }`}
              >
                {step.stepNumber}
              </button>
            );
          })}
        </div>
      </div>

      {/* Active Frame Canvas */}
      <div className="space-y-4 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-4">
        <div>
          <h4 className="font-serif text-base font-medium text-[var(--ink-primary)]">
            Step {currentStep.stepNumber}: {currentStep.title}
          </h4>
          <div className="mt-2 rounded border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-3 py-2 font-mono text-xs text-[var(--ink-primary)]">
            {currentStep.lineFocus}
          </div>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          {/* Variables Watch Table */}
          <div className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3.5">
            <p className="font-mono text-[10px] uppercase tracking-wider text-[var(--ink-muted)]">
              Variables Watch
            </p>
            <div className="mt-2 divide-y divide-[var(--border-hairline)]">
              {variableDiffs.map((entry) => (
                <div
                  key={entry.key}
                  className="flex items-center justify-between gap-2 py-1.5 font-mono text-xs"
                >
                  <span className="text-[var(--ink-secondary)]">
                    {entry.key}
                  </span>
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-[var(--ink-primary)]">
                      {entry.value}
                    </span>
                    {entry.isNew ? (
                      <span className="rounded border border-[#99F6E4] bg-[#F0FDFA] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--accent-primary)]">
                        New
                      </span>
                    ) : entry.changed ? (
                      <span className="rounded border border-[#FDE68A] bg-[#FFFBEB] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--accent-warn)]">
                        Changed
                      </span>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Data Structure State Inspector */}
          <div className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3.5">
            <p className="font-mono text-[10px] uppercase tracking-wider text-[var(--ink-muted)]">
              Structure State · {currentStep.structureName}
            </p>
            <div className="mt-2.5 flex flex-wrap gap-2">
              {currentStep.structureState.map((cell, idx) => (
                <div
                  key={`${cell}-${idx}`}
                  className="flex items-center overflow-hidden rounded border border-[var(--border-strong)] bg-[var(--bg-canvas)] font-mono text-xs"
                >
                  <span className="border-r border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-1.5 py-1 text-[10px] text-[var(--ink-muted)]">
                    [{idx}]
                  </span>
                  <span className="px-2.5 py-1 font-medium text-[var(--ink-primary)]">
                    {cell}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Step Annotation */}
        <div className="border-l-2 border-[var(--accent-primary)] bg-[var(--bg-surface)] px-4 py-2.5">
          <p className="font-mono text-[10px] uppercase tracking-wider text-[var(--accent-primary)]">
            Invariant Note
          </p>
          <p className="mt-1 text-xs leading-relaxed text-[var(--ink-primary)]">
            {currentStep.note}
          </p>
        </div>
      </div>
    </div>
  );
}
