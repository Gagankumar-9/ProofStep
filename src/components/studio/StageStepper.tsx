"use client";

import { CheckCircle2, Info, Lock } from "lucide-react";
import { useState } from "react";
import {
  STAGE_PASS_THRESHOLD,
  canAccessStage,
} from "@/lib/domain/state-machine";
import { COACHING_STAGES, type CoachingStage } from "@/lib/domain/types";
import { STAGE_METADATA } from "@/lib/studio/stage-meta";

interface StageStepperProps {
  activeStage: CoachingStage;
  unlockedStages: readonly CoachingStage[];
  completedStages: readonly CoachingStage[];
  stageBestScores: Partial<Record<CoachingStage, number>>;
  onSelectStage: (stage: CoachingStage) => void;
}

export function StageStepper({
  activeStage,
  unlockedStages,
  completedStages,
  stageBestScores,
  onSelectStage,
}: StageStepperProps) {
  const [lockedNotice, setLockedNotice] = useState<string | null>(null);

  function handleStageClick(stage: CoachingStage, index: number) {
    const unlocked = canAccessStage(unlockedStages, stage);
    if (unlocked) {
      setLockedNotice(null);
      onSelectStage(stage);
      return;
    }

    const meta = STAGE_METADATA[stage];
    const prevStage = COACHING_STAGES[index - 1];
    const prevLabel = prevStage
      ? `${STAGE_METADATA[prevStage].code} ${STAGE_METADATA[prevStage].shortLabel}`
      : "earlier stages";

    setLockedNotice(
      `Stage ${meta.code} (${meta.shortLabel}) is locked. Pass ${prevLabel} with a reasoning score of at least ${STAGE_PASS_THRESHOLD}/100 to unlock.`
    );
  }

  return (
    <div className="space-y-2">
      <nav aria-label="Mastery stage stepper">
        <ol className="grid gap-2 sm:grid-cols-4">
          {COACHING_STAGES.map((stage, index) => {
            const meta = STAGE_METADATA[stage];
            const isUnlocked = canAccessStage(unlockedStages, stage);
            const isActive = activeStage === stage;
            const isCompleted = completedStages.includes(stage);
            const bestScore = stageBestScores[stage];

            return (
              <li key={stage}>
                <button
                  type="button"
                  aria-current={isActive ? "step" : undefined}
                  aria-disabled={!isUnlocked}
                  onClick={() => handleStageClick(stage, index)}
                  className={`flex w-full items-center justify-between rounded-md border px-3.5 py-2.5 text-left transition-colors cursor-pointer ${
                    isActive
                      ? "border-[var(--accent-primary)] border-b-2 bg-[var(--bg-surface)]"
                      : isUnlocked
                        ? "border-[var(--border-strong)] bg-[var(--bg-surface)] hover:border-[var(--accent-primary)]"
                        : "border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[var(--ink-muted)] hover:border-[var(--border-strong)]"
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span
                      className={`font-mono text-xs font-semibold ${
                        isActive || isCompleted
                          ? "text-[var(--accent-primary)]"
                          : "text-[var(--ink-muted)]"
                      }`}
                    >
                      {meta.code}
                    </span>
                    <span
                      className={`truncate text-xs font-semibold ${
                        isActive
                          ? "text-[var(--ink-primary)]"
                          : isUnlocked
                            ? "text-[var(--ink-secondary)]"
                            : "text-[var(--ink-muted)]"
                      }`}
                    >
                      {meta.shortLabel}
                    </span>
                  </div>

                  <div className="ml-2 flex shrink-0 items-center gap-1.5">
                    {isCompleted ? (
                      <>
                        <CheckCircle2
                          className="h-3.5 w-3.5 text-[var(--accent-primary)]"
                          aria-hidden="true"
                        />
                        {bestScore !== undefined ? (
                          <span className="font-mono text-[11px] font-medium text-[var(--accent-primary)]">
                            {bestScore}%
                          </span>
                        ) : null}
                      </>
                    ) : isActive ? (
                      <span className="font-mono text-[10px] font-medium uppercase tracking-wider text-[var(--accent-primary)]">
                        Active
                      </span>
                    ) : isUnlocked ? (
                      <span className="font-mono text-[10px] uppercase tracking-wider text-[var(--ink-secondary)]">
                        Open
                      </span>
                    ) : (
                      <Lock
                        className="h-3.5 w-3.5 text-[var(--ink-muted)]"
                        aria-hidden="true"
                      />
                    )}
                  </div>
                </button>
              </li>
            );
          })}
        </ol>
      </nav>

      {lockedNotice ? (
        <div
          role="status"
          className="flex items-center justify-between gap-3 rounded-md border border-[#FDE68A] bg-[#FFFBEB] px-3.5 py-2 text-xs text-[var(--accent-warn)]"
        >
          <div className="flex items-center gap-2">
            <Info className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{lockedNotice}</span>
          </div>
          <button
            type="button"
            onClick={() => setLockedNotice(null)}
            className="font-mono text-[11px] font-medium underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      ) : null}
    </div>
  );
}
