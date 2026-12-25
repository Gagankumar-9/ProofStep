"use client";

import { Plus, Search, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import {
  CURATED_PROBLEMS,
  PROBLEM_CATEGORIES,
  filterProblems,
} from "@/lib/data/problems";
import { DIFFICULTIES, type Difficulty, type ProblemSpec } from "@/lib/domain/types";
import {
  CUSTOM_PROBLEMS_CHANGED_EVENT,
  deleteCustomProblem,
  loadCustomProblems,
  type StoredCustomProblem,
} from "@/lib/storage/custom-problems";
import {
  STUDIO_SESSIONS_UPDATED_EVENT,
  clearStudioSession,
  loadAllSessionSummaries,
  type StudioSessionSummary,
} from "@/lib/storage/studio-sessions";
import { ProblemCard } from "./ProblemCard";

interface ProblemLibraryProps {
  onOpenIntake: () => void;
}

function matchesCustomFilters(
  problem: ProblemSpec,
  filters: {
    query: string;
    category: string;
    difficulty: Difficulty | "All";
  }
): boolean {
  if (filters.difficulty !== "All" && problem.difficulty !== filters.difficulty) {
    return false;
  }

  if (
    filters.category !== "All" &&
    problem.category.toLowerCase() !== filters.category.toLowerCase()
  ) {
    return false;
  }

  const trimmedQuery = filters.query.trim().toLowerCase();
  if (trimmedQuery.length > 0) {
    const fields = [
      problem.title,
      problem.category,
      problem.statement,
      ...problem.canonicalConcepts,
    ];
    return fields.some((field) => field.toLowerCase().includes(trimmedQuery));
  }

  return true;
}

export function ProblemLibrary({ onOpenIntake }: ProblemLibraryProps) {
  const [query, setQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<string>("All");
  const [selectedDifficulty, setSelectedDifficulty] = useState<
    Difficulty | "All"
  >("All");
  const [customRecords, setCustomRecords] = useState<StoredCustomProblem[]>([]);
  const [sessionSummaries, setSessionSummaries] = useState<
    Record<string, StudioSessionSummary>
  >({});

  useEffect(() => {
    setCustomRecords(loadCustomProblems());
    setSessionSummaries(loadAllSessionSummaries());

    function handleStorageSync() {
      setCustomRecords(loadCustomProblems());
      setSessionSummaries(loadAllSessionSummaries());
    }

    function handleSessionsSync() {
      setSessionSummaries(loadAllSessionSummaries());
    }

    window.addEventListener(CUSTOM_PROBLEMS_CHANGED_EVENT, handleStorageSync);
    window.addEventListener(STUDIO_SESSIONS_UPDATED_EVENT, handleSessionsSync);
    window.addEventListener("storage", handleStorageSync);
    window.addEventListener("focus", handleSessionsSync);
    return () => {
      window.removeEventListener(
        CUSTOM_PROBLEMS_CHANGED_EVENT,
        handleStorageSync
      );
      window.removeEventListener(
        STUDIO_SESSIONS_UPDATED_EVENT,
        handleSessionsSync
      );
      window.removeEventListener("storage", handleStorageSync);
      window.removeEventListener("focus", handleSessionsSync);
    };
  }, []);

  const availableCategories = useMemo(() => {
    const extraCategories = customRecords
      .map((item) => item.problem.category)
      .filter((cat) => !PROBLEM_CATEGORIES.includes(cat));
    return [...PROBLEM_CATEGORIES, ...Array.from(new Set(extraCategories))];
  }, [customRecords]);

  const filteredProblems = useMemo(() => {
    const customMatches = customRecords
      .map((record) => record.problem)
      .filter((problem) =>
        matchesCustomFilters(problem, {
          query,
          category: selectedCategory,
          difficulty: selectedDifficulty,
        })
      );

    const curatedMatches = filterProblems({
      query,
      category: selectedCategory === "All" ? undefined : selectedCategory,
      difficulty: selectedDifficulty === "All" ? undefined : selectedDifficulty,
    });

    return [...customMatches, ...curatedMatches];
  }, [customRecords, query, selectedCategory, selectedDifficulty]);

  const totalCount = CURATED_PROBLEMS.length + customRecords.length;
  const hasActiveFilters =
    query.trim().length > 0 ||
    selectedCategory !== "All" ||
    selectedDifficulty !== "All";

  function handleResetFilters() {
    setQuery("");
    setSelectedCategory("All");
    setSelectedDifficulty("All");
  }

  function handleDeleteCustom(slug: string) {
    const target = customRecords.find((record) => record.problem.slug === slug);
    const updated = deleteCustomProblem(slug);
    setCustomRecords(updated);
    if (target) {
      clearStudioSession(target.problem.id);
      setSessionSummaries(loadAllSessionSummaries());
    }
  }

  return (
    <section
      id="library"
      aria-labelledby="library-heading"
      className="mx-auto max-w-6xl px-4 py-12 sm:px-6"
    >
      <div className="flex flex-col justify-between gap-4 border-b border-[var(--border-hairline)] pb-6 sm:flex-row sm:items-end">
        <div>
          <p className="font-mono text-xs uppercase tracking-wider text-[var(--accent-primary)]">
            Curated &amp; Custom Workbench
          </p>
          <h2
            id="library-heading"
            className="mt-1 font-serif text-3xl font-normal tracking-tight text-[var(--ink-primary)]"
          >
            Algorithmic Problem Library
          </h2>
        </div>

        <div className="flex items-center gap-3">
          <span className="font-mono text-xs text-[var(--ink-muted)]">
            Showing {filteredProblems.length} of {totalCount} problems
          </span>
          <button
            type="button"
            onClick={onOpenIntake}
            className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--ink-primary)] transition-colors hover:border-[var(--accent-primary)] hover:text-[var(--accent-primary)] cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Paste Custom Problem</span>
          </button>
        </div>
      </div>

      <div className="mt-6 space-y-4 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--ink-muted)]"
              aria-hidden="true"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Search algorithmic problems"
              placeholder="Search by title, category, statement, or concept (e.g., heap, deque, topological)..."
              className="w-full rounded-md border border-[var(--border-strong)] bg-[var(--bg-canvas)] py-2 pl-9 pr-9 text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:border-[var(--accent-primary)] focus:bg-[var(--bg-surface)] focus:outline-none"
            />
            {query.length > 0 ? (
              <button
                type="button"
                aria-label="Clear search query"
                onClick={() => setQuery("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-[var(--ink-muted)] hover:text-[var(--ink-primary)] cursor-pointer"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {(["All", ...DIFFICULTIES] as const).map((level) => {
              const active = selectedDifficulty === level;
              return (
                <button
                  key={level}
                  type="button"
                  onClick={() => setSelectedDifficulty(level)}
                  className={`rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                    active
                      ? "border-[var(--accent-primary)] bg-[var(--accent-primary)] text-white"
                      : "border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]"
                  }`}
                >
                  {level}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-hairline)] pt-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSelectedCategory("All")}
              className={`rounded-md border px-2.5 py-1 font-mono text-[11px] transition-colors cursor-pointer ${
                selectedCategory === "All"
                  ? "border-[var(--ink-primary)] bg-[var(--ink-primary)] text-white"
                  : "border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--ink-secondary)] hover:border-[var(--border-strong)]"
              }`}
            >
              All Categories
            </button>
            {availableCategories.map((category) => {
              const active = selectedCategory === category;
              return (
                <button
                  key={category}
                  type="button"
                  onClick={() => setSelectedCategory(category)}
                  className={`rounded-md border px-2.5 py-1 font-mono text-[11px] transition-colors cursor-pointer ${
                    active
                      ? "border-[var(--ink-primary)] bg-[var(--ink-primary)] text-white"
                      : "border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--ink-secondary)] hover:border-[var(--border-strong)]"
                  }`}
                >
                  {category}
                </button>
              );
            })}
          </div>

          {hasActiveFilters ? (
            <button
              type="button"
              onClick={handleResetFilters}
              className="font-mono text-[11px] font-medium text-[var(--accent-primary)] hover:underline cursor-pointer"
            >
              Clear filters
            </button>
          ) : null}
        </div>
      </div>

      {filteredProblems.length === 0 ? (
        <div className="mt-6 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-6 py-12 text-center">
          <p className="font-serif text-xl text-[var(--ink-primary)]">
            No problems match the active filters.
          </p>
          <p className="mt-1.5 text-sm text-[var(--ink-secondary)]">
            Adjust your search query, category, or difficulty selection to inspect
            available problems.
          </p>
          <button
            type="button"
            onClick={handleResetFilters}
            className="mt-4 rounded-md bg-[var(--accent-primary)] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[var(--accent-primary-hover)] cursor-pointer"
          >
            Reset Filters
          </button>
        </div>
      ) : (
        <div className="mt-6 grid gap-4 md:grid-cols-2">
          {filteredProblems.map((problem) => (
            <ProblemCard
              key={problem.id}
              problem={problem}
              sessionSummary={sessionSummaries[problem.id]}
              onDeleteCustom={problem.isCustom ? handleDeleteCustom : undefined}
            />
          ))}
        </div>
      )}
    </section>
  );
}
