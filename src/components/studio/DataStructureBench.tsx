"use client";

import { ChevronDown, ChevronUp, Layers } from "lucide-react";
import { useMemo, useState } from "react";
import type { ProblemSpec } from "@/lib/domain/types";
import { getBlindDataStructureOptions } from "@/lib/studio/stage-meta";

interface DataStructureBenchProps {
  problem: ProblemSpec;
  selectedStructure: string;
  isStageCompleted: boolean;
  onSelectStructure: (structure: string) => void;
}

export function DataStructureBench({
  problem,
  selectedStructure,
  isStageCompleted,
  onSelectStructure,
}: DataStructureBenchProps) {
  const blindOptions = useMemo(
    () => getBlindDataStructureOptions(problem),
    [problem]
  );

  const isKnownOption = blindOptions.some(
    (opt) => opt.structure === selectedStructure
  );
  const [customMode, setCustomMode] = useState(
    selectedStructure.trim().length > 0 && !isKnownOption
  );
  const [showSummary, setShowSummary] = useState(false);

  function handleSelectCandidate(structure: string) {
    setCustomMode(false);
    onSelectStructure(structure);
  }

  function handleEnableCustomMode() {
    setCustomMode(true);
    if (isKnownOption) {
      onSelectStructure("");
    }
  }

  return (
    <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Layers
            className="h-4 w-4 text-[var(--accent-primary)]"
            aria-hidden="true"
          />
          <h3 className="font-serif text-base font-medium text-[var(--ink-primary)]">
            Candidate Data Structures (Blind Selection)
          </h3>
        </div>
        <button
          type="button"
          onClick={handleEnableCustomMode}
          className={`font-mono text-[11px] font-medium transition-colors cursor-pointer ${
            customMode
              ? "text-[var(--accent-primary)] underline"
              : "text-[var(--ink-secondary)] hover:text-[var(--accent-primary)]"
          }`}
        >
          Propose another structure
        </button>
      </div>

      <p className="mt-1 text-xs text-[var(--ink-secondary)]">
        Select the representation you want to defend in your explanation below.
        Verdicts and Big-O labels unlock after Stage 02 passes.
      </p>

      <div
        role="radiogroup"
        aria-label="Candidate data structures"
        className="mt-3 grid gap-2 sm:grid-cols-3"
      >
        {blindOptions.map((option) => {
          const selected = !customMode && selectedStructure === option.structure;
          return (
            <button
              key={option.id}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => handleSelectCandidate(option.structure)}
              className={`flex items-start gap-2 rounded-md border p-3 text-left transition-colors cursor-pointer ${
                selected
                  ? "border-[var(--accent-primary)] bg-[#F0FDFA] text-[var(--ink-primary)]"
                  : "border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]"
              }`}
            >
              <span
                aria-hidden="true"
                className={`mt-0.5 h-3.5 w-3.5 shrink-0 rounded-full border ${
                  selected
                    ? "border-4 border-[var(--accent-primary)] bg-white"
                    : "border-[var(--border-strong)] bg-white"
                }`}
              />
              <span className="text-xs font-medium leading-snug">
                {option.structure}
              </span>
            </button>
          );
        })}
      </div>

      {customMode ? (
        <div className="mt-3">
          <label
            htmlFor="custom-structure-input"
            className="block font-mono text-[11px] text-[var(--ink-secondary)]"
          >
            Custom Structure / Strategy Proposal
          </label>
          <input
            id="custom-structure-input"
            type="text"
            value={selectedStructure}
            onChange={(e) => onSelectStructure(e.target.value)}
            maxLength={120}
            placeholder="e.g., Monotonic stack of indices + sentinel guard"
            className="mt-1 w-full rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:border-[var(--accent-primary)] focus:outline-none"
          />
        </div>
      ) : null}

      {isStageCompleted ? (
        <div className="mt-4 border-t border-[var(--border-hairline)] pt-3">
          <button
            type="button"
            onClick={() => setShowSummary((prev) => !prev)}
            className="flex w-full items-center justify-between text-left font-mono text-xs font-medium text-[var(--accent-primary)] cursor-pointer"
          >
            <span>Verified Trade-Off Summary (Post-Mastery Review)</span>
            {showSummary ? (
              <ChevronUp className="h-4 w-4" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-4 w-4" aria-hidden="true" />
            )}
          </button>

          {showSummary ? (
            <div className="mt-2.5 space-y-2">
              {problem.dataStructureTradeoffs.map((row) => (
                <div
                  key={row.structure}
                  className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-[var(--ink-primary)]">
                      {row.structure}
                    </span>
                    <div className="flex items-center gap-2 font-mono text-[11px]">
                      <span className="text-[var(--ink-secondary)]">
                        Time: {row.timeComplexity}
                      </span>
                      <span className="text-[var(--ink-secondary)]">
                        Space: {row.spaceComplexity}
                      </span>
                      <span
                        className={`rounded px-1.5 py-0.5 uppercase ${
                          row.verdict === "optimal"
                            ? "bg-[#F0FDFA] text-[var(--accent-primary)]"
                            : row.verdict === "viable"
                              ? "bg-[var(--bg-subtle)] text-[var(--ink-secondary)]"
                              : "bg-[#FFFBEB] text-[var(--accent-warn)]"
                        }`}
                      >
                        {row.verdict}
                      </span>
                    </div>
                  </div>
                  <p className="mt-1.5 leading-relaxed text-[var(--ink-secondary)]">
                    {row.reasoning}
                  </p>
                </div>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
