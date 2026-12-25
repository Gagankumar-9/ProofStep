"use client";

import { ArrowRight, CheckCircle2, Plus, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { CURATED_PROBLEMS } from "@/lib/data/problems";
import type { Difficulty } from "@/lib/domain/types";
import { CUSTOM_PROBLEMS_CHANGED_EVENT } from "@/lib/storage/custom-problems";
import {
  STUDIO_SESSIONS_UPDATED_EVENT,
  loadAllStoredSessions,
} from "@/lib/storage/studio-sessions";
import {
  computeSkillProfile,
  type CrossProblemSkillProfile,
} from "@/lib/studio/skill-profile";

const DIFFICULTY_STYLES: Record<Difficulty, string> = {
  Foundational:
    "border-[#99F6E4] bg-[#F0FDFA] text-[var(--accent-primary)]",
  Intermediate:
    "border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[var(--ink-secondary)]",
  Challenging:
    "border-[#FDE68A] bg-[#FFFBEB] text-[var(--accent-warn)]",
};

interface SkillProfileCardProps {
  onOpenIntake?: () => void;
}

export function SkillProfileCard({ onOpenIntake }: SkillProfileCardProps) {
  const [profile, setProfile] = useState<CrossProblemSkillProfile>(() =>
    computeSkillProfile([], CURATED_PROBLEMS)
  );

  useEffect(() => {
    function syncProfile() {
      const sessions = loadAllStoredSessions();
      setProfile(computeSkillProfile(sessions, CURATED_PROBLEMS));
    }

    syncProfile();
    window.addEventListener(STUDIO_SESSIONS_UPDATED_EVENT, syncProfile);
    window.addEventListener(CUSTOM_PROBLEMS_CHANGED_EVENT, syncProfile);
    window.addEventListener("storage", syncProfile);
    window.addEventListener("focus", syncProfile);

    return () => {
      window.removeEventListener(STUDIO_SESSIONS_UPDATED_EVENT, syncProfile);
      window.removeEventListener(CUSTOM_PROBLEMS_CHANGED_EVENT, syncProfile);
      window.removeEventListener("storage", syncProfile);
      window.removeEventListener("focus", syncProfile);
    };
  }, []);

  if (profile.attemptedCount === 0) {
    return (
      <section
        aria-labelledby="skill-profile-heading"
        className="mx-auto max-w-6xl px-4 pt-8 sm:px-6"
      >
        <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2.5">
                <h2
                  id="skill-profile-heading"
                  className="font-serif text-lg font-medium text-[var(--ink-primary)]"
                >
                  Adaptive Skill Profile
                </h2>
                <span className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-2 py-0.5 font-mono text-[11px] text-[var(--ink-secondary)]">
                  0 / {profile.totalCuratedCount} Curated Problems Mastered
                </span>
              </div>
              <p className="text-xs text-[var(--ink-secondary)]">
                Complete your first reasoning turns to populate real cross-problem metrics across all four diagnostic axes.
              </p>
            </div>

            {profile.recommendation ? (
              <Link
                href={`/studio/${profile.recommendation.problem.slug}`}
                className="inline-flex shrink-0 items-center gap-2 rounded-md bg-[var(--accent-primary)] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[var(--accent-primary-hover)]"
              >
                <span>Start Baseline Problem</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            ) : null}
          </div>

          <div className="mt-4 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
            {profile.axes.map((axis) => (
              <div
                key={axis.key}
                className="flex items-center justify-between rounded-md border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2.5"
              >
                <div>
                  <p className="text-xs font-medium text-[var(--ink-primary)]">
                    {axis.label}
                  </p>
                  <p className="font-mono text-[10px] text-[var(--ink-muted)]">
                    Weight {axis.weightPercent}%
                  </p>
                </div>
                <span className="font-mono text-sm font-medium text-[var(--ink-muted)]">
                  —
                </span>
              </div>
            ))}
          </div>

          {profile.recommendation ? (
            <p className="mt-3 font-mono text-[11px] text-[var(--ink-muted)]">
              Baseline target:{" "}
              <span className="font-medium text-[var(--ink-primary)]">
                {profile.recommendation.problem.title}
              </span>{" "}
              ({profile.recommendation.problem.difficulty}) —{" "}
              {profile.recommendation.reason}
            </p>
          ) : null}
        </div>
      </section>
    );
  }

  const showSeparateFocusTag =
    profile.focusAxis !== null &&
    profile.strongestAxis !== null &&
    profile.focusAxis.key !== profile.strongestAxis.key;

  return (
    <section
      aria-labelledby="skill-profile-heading"
      className="mx-auto max-w-6xl px-4 pt-8 sm:px-6"
    >
      <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5">
        <div className="grid gap-6 lg:grid-cols-12 lg:items-start">
          {/* Left Column: Real Telemetry + 4-Axis Progress Bars */}
          <div className="space-y-4 lg:col-span-7">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2
                id="skill-profile-heading"
                className="font-serif text-lg font-medium text-[var(--ink-primary)]"
              >
                Adaptive Skill Profile
              </h2>
              <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-[var(--ink-secondary)]">
                <ShieldCheck
                  className="h-3.5 w-3.5 text-[var(--accent-primary)]"
                  aria-hidden="true"
                />
                <span>Aggregated from local verified sessions</span>
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              <div className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2">
                <p className="font-mono text-[10px] uppercase tracking-wider text-[var(--ink-muted)]">
                  Attempted
                </p>
                <p className="mt-0.5 font-mono text-base font-semibold text-[var(--ink-primary)]">
                  {profile.attemptedCount}
                </p>
              </div>
              <div className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2">
                <p className="font-mono text-[10px] uppercase tracking-wider text-[var(--ink-muted)]">
                  Mastered
                </p>
                <p className="mt-0.5 font-mono text-base font-semibold text-[var(--ink-primary)]">
                  {profile.masteredCount} / {profile.totalCuratedCount}
                </p>
              </div>
              <div className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2">
                <p className="font-mono text-[10px] uppercase tracking-wider text-[var(--ink-muted)]">
                  Avg Mastery
                </p>
                <p className="mt-0.5 font-mono text-base font-semibold text-[var(--accent-primary)]">
                  {profile.overallAverageMastery}%
                </p>
              </div>
              <div className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2">
                <p className="font-mono text-[10px] uppercase tracking-wider text-[var(--ink-muted)]">
                  Guardrail Checks
                </p>
                <p className="mt-0.5 font-mono text-base font-semibold text-[var(--ink-primary)]">
                  {profile.totalGuardrailInterventions}
                </p>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              {profile.axes.map((axis) => {
                const isStrongest =
                  profile.strongestAxis?.key === axis.key &&
                  axis.averageScore > 0;
                const isFocus =
                  showSeparateFocusTag && profile.focusAxis?.key === axis.key;

                return (
                  <div
                    key={axis.key}
                    className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-[var(--ink-primary)]">
                        {axis.label}
                      </span>
                      <div className="flex items-center gap-1.5">
                        {isStrongest ? (
                          <span className="rounded border border-[#99F6E4] bg-[#F0FDFA] px-1.5 py-0.5 font-mono text-[10px] font-medium text-[var(--accent-primary)]">
                            Strongest
                          </span>
                        ) : null}
                        {isFocus ? (
                          <span className="rounded border border-[#FDE68A] bg-[#FFFBEB] px-1.5 py-0.5 font-mono text-[10px] font-medium text-[var(--accent-warn)]">
                            Focus Area
                          </span>
                        ) : null}
                        <span className="font-mono text-xs font-semibold text-[var(--ink-primary)]">
                          {axis.averageScore}%
                        </span>
                      </div>
                    </div>

                    <div
                      className="mt-2 h-2 w-full overflow-hidden rounded-sm border border-[var(--border-hairline)] bg-[var(--bg-surface)]"
                      role="progressbar"
                      aria-valuenow={axis.averageScore}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-label={axis.label}
                    >
                      <div
                        className="h-full bg-[var(--accent-primary)] transition-[width] duration-300"
                        style={{ width: `${axis.averageScore}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Right Column: Adaptive Recommendation or Complete Banner */}
          <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-4 lg:col-span-5">
            {profile.recommendation ? (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-[10px] uppercase tracking-wider text-[var(--accent-primary)]">
                    Adaptive Next Step
                  </span>
                  <span
                    className={`rounded-md border px-2 py-0.5 font-mono text-[10px] font-medium ${DIFFICULTY_STYLES[profile.recommendation.problem.difficulty]}`}
                  >
                    {profile.recommendation.problem.difficulty}
                  </span>
                </div>

                <div>
                  <h3 className="font-serif text-lg font-medium text-[var(--ink-primary)]">
                    {profile.recommendation.problem.title}
                  </h3>
                  <p className="mt-0.5 font-mono text-[11px] text-[var(--ink-muted)]">
                    {profile.recommendation.problem.category}
                  </p>
                </div>

                <p className="text-xs leading-relaxed text-[var(--ink-secondary)]">
                  {profile.recommendation.reason}
                </p>

                <Link
                  href={`/studio/${profile.recommendation.problem.slug}`}
                  className="inline-flex items-center gap-2 rounded-md bg-[var(--accent-primary)] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[var(--accent-primary-hover)]"
                >
                  <span>Practice Recommended Problem</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex items-center gap-2 text-[var(--accent-primary)]">
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                  <span className="font-mono text-[11px] font-semibold uppercase tracking-wider">
                    Curriculum Complete
                  </span>
                </div>
                <h3 className="font-serif text-lg font-medium text-[var(--ink-primary)]">
                  All {profile.totalCuratedCount} Curated Problems Mastered
                </h3>
                <p className="text-xs leading-relaxed text-[var(--ink-secondary)]">
                  You have verified all four reasoning stages across the entire curated catalog. Paste a new custom engineering prompt to keep testing your problem-solving discipline.
                </p>
                {onOpenIntake ? (
                  <button
                    type="button"
                    onClick={onOpenIntake}
                    className="inline-flex items-center gap-2 rounded-md bg-[var(--accent-primary)] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[var(--accent-primary-hover)] cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Paste Custom Problem</span>
                  </button>
                ) : null}
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
