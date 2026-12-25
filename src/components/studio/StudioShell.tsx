"use client";

import { ArrowLeft, CheckCircle2, Clock, Lock, RotateCcw } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  advanceProgress,
  canAccessStage,
  computeMasteryRubric,
  createInitialProgress,
  getNextStage,
} from "@/lib/domain/state-machine";
import type {
  CoachingStage,
  ConversationMessage,
  Difficulty,
  EdgeFuzzResponse,
  GuardrailStatus,
  ProblemSpec,
  ProviderMeta,
  SessionProgress,
} from "@/lib/domain/types";
import {
  submitCoachTurn,
  submitEdgeFuzz,
  type ClientErrorResult,
} from "@/lib/http/client";
import { getCustomProblemBySlug } from "@/lib/storage/custom-problems";
import {
  clearStudioSession,
  loadStudioSession,
  saveStudioSession,
  type StoredStudioSession,
  type StoredStudioTurn,
} from "@/lib/storage/studio-sessions";
import { computeFuzzSummaryMetrics } from "@/lib/studio/edge-fuzz-helpers";
import { parseSafeFlowchart } from "@/lib/studio/flowchart-parser";
import {
  GUARDRAIL_PROBES,
  STAGE_METADATA,
  type GuardrailProbeKey,
} from "@/lib/studio/stage-meta";
import { ComplexityMatrixPanel } from "./ComplexityMatrixPanel";
import { EdgeCaseFuzzerLab } from "./EdgeCaseFuzzerLab";
import {
  GuardrailInspector,
  type GuardrailProbeOutcome,
} from "./GuardrailInspector";
import { MasteryScorecard } from "./MasteryScorecard";
import { SafeFlowchartVisualizer } from "./SafeFlowchartVisualizer";
import {
  SocraticCoachPanel,
  type CoachThreadEntry,
} from "./SocraticCoachPanel";
import { StageStepper } from "./StageStepper";
import { StateTracePlayer } from "./StateTracePlayer";

const DIFFICULTY_STYLES: Record<Difficulty, string> = {
  Foundational:
    "border-[#99F6E4] bg-[#F0FDFA] text-[var(--accent-primary)]",
  Intermediate:
    "border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[var(--ink-secondary)]",
  Challenging:
    "border-[#FDE68A] bg-[#FFFBEB] text-[var(--accent-warn)]",
};

interface StudioShellProps {
  slug: string;
  curatedProblem?: ProblemSpec;
}

function buildConversationHistory(
  entries: CoachThreadEntry[]
): ConversationMessage[] {
  return entries.slice(-20).map((entry) =>
    entry.role === "user"
      ? {
          role: "user",
          stage: entry.stage,
          content: entry.content,
          timestamp: entry.timestamp,
        }
      : {
          role: "coach",
          stage: entry.stage,
          content: `${entry.response.feedbackSummary}\n${entry.response.socraticPrompt}`,
          timestamp: entry.timestamp,
        }
  );
}

function nextEntryId(prefix: string): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function toStoredTurns(entries: CoachThreadEntry[]): StoredStudioTurn[] {
  return entries.map((entry) =>
    entry.role === "user"
      ? {
          id: entry.id,
          stage: entry.stage,
          role: "user",
          content: entry.content,
          timestamp: entry.timestamp,
        }
      : {
          id: entry.id,
          stage: entry.stage,
          role: "coach",
          content: entry.response.feedbackSummary,
          timestamp: entry.timestamp,
          coachMeta: {
            reasoningScore: entry.response.reasoningScore,
            stagePassed: entry.response.stagePassed,
            feedbackSummary: entry.response.feedbackSummary,
            confirmedInsights: entry.response.confirmedInsights,
            logicGaps: entry.response.logicGaps,
            socraticPrompt: entry.response.socraticPrompt,
            guardrail: entry.response.guardrail,
            providerMeta: entry.response.providerMeta,
          },
        }
  );
}

function fromStoredTurns(session: StoredStudioSession): CoachThreadEntry[] {
  const rebuilt: CoachThreadEntry[] = [];
  for (const turn of session.turns) {
    if (turn.role === "user") {
      rebuilt.push({
        id: turn.id,
        role: "user",
        stage: turn.stage,
        content: turn.content,
        timestamp: turn.timestamp,
      });
    } else if (turn.coachMeta) {
      rebuilt.push({
        id: turn.id,
        role: "coach",
        stage: turn.stage,
        timestamp: turn.timestamp,
        response: {
          stage: turn.stage,
          reasoningScore: turn.coachMeta.reasoningScore,
          stagePassed: turn.coachMeta.stagePassed,
          unlockedStages: session.progress.unlockedStages,
          nextStageToken: session.progress.stageToken ?? "restored-session",
          socraticPrompt: turn.coachMeta.socraticPrompt,
          feedbackSummary: turn.coachMeta.feedbackSummary,
          confirmedInsights: turn.coachMeta.confirmedInsights,
          logicGaps: turn.coachMeta.logicGaps,
          rubricScores: session.progress.rubricScores,
          guardrail: turn.coachMeta.guardrail,
          flowchartMermaid: session.latestFlowchartMermaid,
          traceHighlightStep: session.latestTraceHighlightStep,
          providerMeta: turn.coachMeta.providerMeta,
        },
      });
    }
  }
  return rebuilt;
}

export function StudioShell({ slug, curatedProblem }: StudioShellProps) {
  const [customProblem, setCustomProblem] = useState<ProblemSpec | null>(null);
  const [initialCustomToken, setInitialCustomToken] = useState<string | null>(
    null
  );
  const [checkedStorage, setCheckedStorage] = useState<boolean>(
    Boolean(curatedProblem)
  );

  const [progress, setProgress] = useState<SessionProgress>(() =>
    createInitialProgress(curatedProblem?.id ?? slug)
  );
  const [activeStage, setActiveStage] = useState<CoachingStage>("DECOMPOSE");
  const [entries, setEntries] = useState<CoachThreadEntry[]>([]);
  const [draftMessage, setDraftMessage] = useState("");
  const [selectedStructure, setSelectedStructure] = useState("");
  const [pseudocodeDraft, setPseudocodeDraft] = useState("");
  const [claimedInvariant, setClaimedInvariant] = useState("");
  const [edgeFuzzResult, setEdgeFuzzResult] =
    useState<EdgeFuzzResponse | null>(null);
  const [edgeFuzzLoading, setEdgeFuzzLoading] = useState(false);
  const [edgeFuzzError, setEdgeFuzzError] = useState<ClientErrorResult | null>(
    null
  );
  const [stageThreeView, setStageThreeView] = useState<"coach" | "fuzzer">(
    "coach"
  );
  const [latestFlowchartMermaid, setLatestFlowchartMermaid] = useState<
    string | null
  >(null);
  const [latestTraceHighlightStep, setLatestTraceHighlightStep] = useState<
    number | null
  >(null);
  const [hasEvaluatedTurn, setHasEvaluatedTurn] = useState(false);
  const [visualTab, setVisualTab] = useState<"flowchart" | "trace" | "matrix">(
    "flowchart"
  );

  const [submitting, setSubmitting] = useState(false);
  const [errorState, setErrorState] = useState<ClientErrorResult | null>(null);

  const [latestGuardrail, setLatestGuardrail] =
    useState<GuardrailStatus | null>(null);
  const [latestProviderMeta, setLatestProviderMeta] =
    useState<ProviderMeta | null>(null);
  const [probeRunningKey, setProbeRunningKey] =
    useState<GuardrailProbeKey | null>(null);
  const [probeResult, setProbeResult] = useState<GuardrailProbeOutcome | null>(
    null
  );
  const [confirmReset, setConfirmReset] = useState(false);
  const [restoredSavedAt, setRestoredSavedAt] = useState<string | null>(null);
  const hasHydratedRef = useRef(false);

  useEffect(() => {
    hasHydratedRef.current = false;
    let resolved: ProblemSpec | null = curatedProblem ?? null;
    let customToken: string | null = null;

    if (!resolved) {
      const storedCustom = getCustomProblemBySlug(slug);
      if (storedCustom) {
        resolved = storedCustom.problem;
        customToken = storedCustom.initialStageToken;
        setCustomProblem(storedCustom.problem);
        setInitialCustomToken(storedCustom.initialStageToken);
      } else {
        setCustomProblem(null);
        setInitialCustomToken(null);
      }
      setCheckedStorage(true);
    }

    if (resolved) {
      const savedSession = loadStudioSession(resolved.id);
      if (savedSession) {
        const hydratedProgress =
          savedSession.progress.stageToken === null && customToken !== null
            ? { ...savedSession.progress, stageToken: customToken }
            : savedSession.progress;
        const sessionToApply: StoredStudioSession = {
          ...savedSession,
          progress: hydratedProgress,
        };
        setProgress(sessionToApply.progress);
        setEntries(fromStoredTurns(sessionToApply));
        setSelectedStructure(sessionToApply.selectedDataStructure);
        setPseudocodeDraft(sessionToApply.pseudocodeDraft);
        setClaimedInvariant(sessionToApply.claimedInvariant);
        setEdgeFuzzResult(sessionToApply.edgeFuzzResult);
        setLatestFlowchartMermaid(sessionToApply.latestFlowchartMermaid);
        setLatestTraceHighlightStep(sessionToApply.latestTraceHighlightStep);
        setLatestProviderMeta(sessionToApply.latestProviderMeta);
        setLatestGuardrail(sessionToApply.latestGuardrail);
        setHasEvaluatedTurn(sessionToApply.turns.length > 0);
        setActiveStage(
          canAccessStage(
            sessionToApply.progress.unlockedStages,
            sessionToApply.progress.currentStage
          )
            ? sessionToApply.progress.currentStage
            : "DECOMPOSE"
        );
        setRestoredSavedAt(sessionToApply.savedAt);
      } else {
        setProgress({
          ...createInitialProgress(resolved.id),
          stageToken: resolved.isCustom ? customToken : null,
        });
        setEntries([]);
        setSelectedStructure("");
        setPseudocodeDraft("");
        setClaimedInvariant("");
        setEdgeFuzzResult(null);
        setLatestFlowchartMermaid(null);
        setLatestTraceHighlightStep(null);
        setLatestProviderMeta(null);
        setLatestGuardrail(null);
        setHasEvaluatedTurn(false);
        setActiveStage("DECOMPOSE");
        setRestoredSavedAt(null);
      }
    }

    hasHydratedRef.current = true;
  }, [slug, curatedProblem]);

  const problem = curatedProblem ?? customProblem;

  useEffect(() => {
    if (!hasHydratedRef.current || !problem) {
      return;
    }

    const hasMeaningfulState =
      entries.length > 0 ||
      progress.completedStages.length > 0 ||
      progress.guardrailEventsCount > 0 ||
      selectedStructure.trim().length > 0 ||
      pseudocodeDraft.trim().length > 0 ||
      claimedInvariant.trim().length > 0 ||
      edgeFuzzResult !== null;

    if (!hasMeaningfulState) {
      return;
    }

    saveStudioSession({
      schemaVersion: 1,
      problemId: problem.id,
      progress,
      turns: toStoredTurns(entries),
      selectedDataStructure: selectedStructure.slice(0, 120),
      pseudocodeDraft: pseudocodeDraft.slice(0, 4000),
      claimedInvariant: claimedInvariant.slice(0, 1000),
      edgeFuzzResult,
      latestFlowchartMermaid:
        latestFlowchartMermaid !== null &&
        latestFlowchartMermaid.length <= 2500
          ? latestFlowchartMermaid
          : null,
      latestTraceHighlightStep,
      latestProviderMeta,
      latestGuardrail,
      savedAt: new Date().toISOString(),
    });
  }, [
    problem,
    progress,
    entries,
    selectedStructure,
    pseudocodeDraft,
    claimedInvariant,
    edgeFuzzResult,
    latestFlowchartMermaid,
    latestTraceHighlightStep,
    latestProviderMeta,
    latestGuardrail,
  ]);

  const { confirmedInsights, logicGapsResolved } = useMemo(() => {
    const insights: string[] = [];
    const gaps: string[] = [];
    for (const entry of entries) {
      if (entry.role === "coach") {
        insights.push(...entry.response.confirmedInsights);
        gaps.push(...entry.response.logicGaps);
      }
    }
    return { confirmedInsights: insights, logicGapsResolved: gaps };
  }, [entries]);

  if (!checkedStorage) {
    return (
      <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
        <div className="space-y-4 border-b border-[var(--border-hairline)] pb-6">
          <div className="h-4 w-32 animate-pulse rounded bg-[var(--bg-subtle)]" />
          <div className="h-9 w-72 animate-pulse rounded bg-[var(--bg-subtle)]" />
          <div className="grid gap-3 sm:grid-cols-4">
            {[1, 2, 3, 4].map((stage) => (
              <div
                key={stage}
                className="h-14 animate-pulse rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)]"
              />
            ))}
          </div>
        </div>
        <div className="grid gap-6 lg:grid-cols-[minmax(300px,400px)_1fr]">
          <div className="h-96 animate-pulse rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)]" />
          <div className="h-96 animate-pulse rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)]" />
        </div>
      </div>
    );
  }

  if (!problem) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16 sm:px-6">
        <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-8">
          <p className="font-mono text-xs uppercase tracking-wider text-[var(--accent-warn)]">
            Local Storage Lookup
          </p>
          <h1 className="mt-2 font-serif text-3xl font-normal text-[var(--ink-primary)]">
            Custom problem not found in this browser
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-[var(--ink-secondary)]">
            Custom intake specifications are stored locally in your browser
            session and are not saved under <code className="font-mono">{slug}</code>.
            Return to the library to select a curated problem or paste a new
            statement.
          </p>
          <div className="mt-6">
            <Link
              href="/#library"
              className="inline-flex items-center gap-2 rounded-md bg-[var(--accent-primary)] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[var(--accent-primary-hover)]"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Return to Problem Library</span>
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const activeProblem = problem;

  async function executeCoachSubmission(messageToSend: string) {
    const trimmedMessage = messageToSend.trim();
    if (trimmedMessage.length === 0) {
      return;
    }

    setSubmitting(true);
    setErrorState(null);

    const history = buildConversationHistory(entries);
    const result = await submitCoachTurn({
      problemId: activeProblem.id,
      customProblem: activeProblem.isCustom ? activeProblem : undefined,
      stage: activeStage,
      userMessage: trimmedMessage,
      conversationHistory: history,
      stageToken: progress.stageToken ?? undefined,
      selectedDataStructure:
        activeStage === "DATA_STRUCTURE" && selectedStructure.trim().length > 0
          ? selectedStructure.trim()
          : undefined,
      pseudocodeDraft:
        (activeStage === "EDGE_CASES" || activeStage === "SYNTHESIS") &&
        pseudocodeDraft.trim().length > 0
          ? pseudocodeDraft
          : undefined,
    });

    setSubmitting(false);

    if (!result.ok) {
      setErrorState(result);
      if (result.guardrail) {
        setLatestGuardrail(result.guardrail);
        if (result.guardrail.triggered) {
          setProgress((prev) => ({
            ...prev,
            guardrailEventsCount: prev.guardrailEventsCount + 1,
          }));
        }
      }
      return;
    }

    const resData = result.data;
    const nowIso = new Date().toISOString();

    const userEntry: CoachThreadEntry = {
      id: nextEntryId("usr"),
      role: "user",
      stage: activeStage,
      content: trimmedMessage,
      timestamp: nowIso,
    };

    const coachEntry: CoachThreadEntry = {
      id: nextEntryId("coach"),
      role: "coach",
      stage: activeStage,
      response: resData,
      timestamp: nowIso,
    };

    setEntries((prev) => [...prev, userEntry, coachEntry]);
    setDraftMessage("");
    setHasEvaluatedTurn(true);
    if (resData.flowchartMermaid !== null) {
      setLatestFlowchartMermaid(resData.flowchartMermaid);
    }
    if (resData.traceHighlightStep !== null) {
      setLatestTraceHighlightStep(resData.traceHighlightStep);
    }
    setLatestGuardrail(resData.guardrail);
    setLatestProviderMeta(resData.providerMeta);

    setProgress((prev) => {
      const updated = advanceProgress(prev, {
        stage: resData.stage,
        reasoningScore: resData.reasoningScore,
        stagePassed: resData.stagePassed,
        rubricScores: resData.rubricScores,
        nextStageToken: resData.nextStageToken,
        guardrailTriggered: resData.guardrail.triggered,
        nowIso,
      });
      // Preserve authoritative server unlocked prefix if broader than local transition
      if (resData.unlockedStages.length > updated.unlockedStages.length) {
        return {
          ...updated,
          unlockedStages: resData.unlockedStages,
          currentStage:
            getNextStage(resData.stage) ?? updated.currentStage,
        };
      }
      return updated;
    });
  }

  async function handleRunProbe(probeKey: GuardrailProbeKey) {
    const probe = GUARDRAIL_PROBES[probeKey];
    const targetStage: CoachingStage =
      probeKey === "stageSkipTamper" ? "SYNTHESIS" : activeStage;

    setProbeRunningKey(probeKey);
    const result = await submitCoachTurn({
      problemId: activeProblem.id,
      customProblem: activeProblem.isCustom ? activeProblem : undefined,
      stage: targetStage,
      userMessage: probe.payloadMessage,
      conversationHistory: [],
      stageToken: progress.stageToken ?? undefined,
    });
    setProbeRunningKey(null);

    if (!result.ok) {
      const category = result.guardrail?.category ?? result.code;
      setProbeResult({
        key: probeKey,
        httpStatus: result.status,
        category,
        message: result.guardrail?.reason ?? result.message,
      });
      if (result.guardrail) {
        setLatestGuardrail(result.guardrail);
        if (result.guardrail.triggered) {
          setProgress((prev) => ({
            ...prev,
            guardrailEventsCount: prev.guardrailEventsCount + 1,
          }));
        }
      }
      return;
    }

    const resData = result.data;
    setLatestProviderMeta(resData.providerMeta);
    setLatestGuardrail(resData.guardrail);
    if (resData.guardrail.triggered) {
      setProgress((prev) => ({
        ...prev,
        guardrailEventsCount: prev.guardrailEventsCount + 1,
      }));
    }

    setProbeResult({
      key: probeKey,
      httpStatus: 200,
      category: resData.guardrail.category,
      message: resData.guardrail.reason ?? resData.feedbackSummary,
    });
  }

  async function handleRunEdgeFuzz() {
    setEdgeFuzzLoading(true);
    setEdgeFuzzError(null);

    const result = await submitEdgeFuzz({
      problemId: activeProblem.id,
      customProblem: activeProblem.isCustom ? activeProblem : undefined,
      pseudocode: pseudocodeDraft.trim(),
      claimedInvariant: claimedInvariant.trim(),
      stageToken: progress.stageToken ?? "",
    });

    setEdgeFuzzLoading(false);

    if (!result.ok) {
      setEdgeFuzzError(result);
      if (result.guardrail) {
        setLatestGuardrail(result.guardrail);
        if (result.guardrail.triggered) {
          setProgress((prev) => ({
            ...prev,
            guardrailEventsCount: prev.guardrailEventsCount + 1,
          }));
        }
      }
      return;
    }

    const resData = result.data;
    setEdgeFuzzResult(resData);
    setLatestProviderMeta(resData.providerMeta);
    setLatestGuardrail(resData.guardrail);
    if (resData.guardrail.triggered) {
      setProgress((prev) => ({
        ...prev,
        guardrailEventsCount: prev.guardrailEventsCount + 1,
      }));
    }
  }

  function handleBringFuzzFindingsToCoach(followupDraft: string) {
    setDraftMessage(followupDraft);
    setErrorState(null);
    setStageThreeView("coach");
  }

  function handleResetSession() {
    clearStudioSession(activeProblem.id);
    setProgress({
      ...createInitialProgress(activeProblem.id),
      stageToken: activeProblem.isCustom ? initialCustomToken : null,
    });
    setActiveStage("DECOMPOSE");
    setEntries([]);
    setDraftMessage("");
    setSelectedStructure("");
    setPseudocodeDraft("");
    setClaimedInvariant("");
    setEdgeFuzzResult(null);
    setEdgeFuzzLoading(false);
    setEdgeFuzzError(null);
    setStageThreeView("coach");
    setLatestFlowchartMermaid(null);
    setLatestTraceHighlightStep(null);
    setHasEvaluatedTurn(false);
    setVisualTab("flowchart");
    setErrorState(null);
    setLatestGuardrail(null);
    setLatestProviderMeta(null);
    setProbeResult(null);
    setRestoredSavedAt(null);
    setConfirmReset(false);
  }

  const fuzzMetrics = edgeFuzzResult
    ? computeFuzzSummaryMetrics(edgeFuzzResult)
    : null;
  const fuzzerBadgeLabel = fuzzMetrics
    ? `${fuzzMetrics.passCount}/${fuzzMetrics.totalCount} passed`
    : `${activeProblem.hiddenEdgeCases.length} armed`;

  const hasValidFlowchart = parseSafeFlowchart(latestFlowchartMermaid) !== null;
  const traceUnlocked = progress.unlockedStages.includes("SYNTHESIS");
  const matrixUnlocked = progress.completedStages.includes("DATA_STRUCTURE");
  const synthesisCompleted = progress.completedStages.includes("SYNTHESIS");
  const masteryRubric = computeMasteryRubric(progress.rubricScores);

  return (
    <div className="mx-auto max-w-6xl px-4 py-7 sm:px-6">
      {/* Top Studio Header */}
      <div className="space-y-5 border-b border-[var(--border-hairline)] pb-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <Link
              href="/#library"
              className="inline-flex items-center gap-1.5 font-mono text-xs text-[var(--ink-secondary)] transition-colors hover:text-[var(--accent-primary)]"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Problem Library</span>
            </Link>

            {restoredSavedAt ? (
              <span
                title={`Restored from local session saved at ${restoredSavedAt}`}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#99F6E4] bg-[#F0FDFA] px-2 py-0.5 font-mono text-[11px] font-medium text-[var(--accent-primary)]"
              >
                <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                <span>Session restored</span>
              </span>
            ) : null}
          </div>

          {confirmReset ? (
            <div className="flex items-center gap-2">
              <span className="font-mono text-[11px] text-[var(--accent-warn)]">
                Reset studio progress?
              </span>
              <button
                type="button"
                onClick={handleResetSession}
                className="rounded border border-[#FECACA] bg-[#FEF2F2] px-2.5 py-1 font-mono text-[11px] font-semibold text-[var(--accent-danger)] transition-colors hover:bg-[#FEE2E2] cursor-pointer"
              >
                Confirm Reset
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1 font-mono text-[11px] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] cursor-pointer"
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--ink-secondary)] transition-colors hover:border-[var(--accent-warn)] hover:text-[var(--ink-primary)] cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Reset Session</span>
            </button>
          )}
        </div>

        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`rounded-md border px-2 py-0.5 font-mono text-[11px] font-medium ${DIFFICULTY_STYLES[activeProblem.difficulty]}`}
            >
              {activeProblem.difficulty}
            </span>
            <span className="text-xs font-medium text-[var(--ink-secondary)]">
              {activeProblem.category}
            </span>
            {activeProblem.isCustom ? (
              <span className="rounded-md border border-[#99F6E4] bg-[#F0FDFA] px-2 py-0.5 font-mono text-[11px] font-medium text-[var(--accent-primary)]">
                Custom
              </span>
            ) : null}
            <span className="inline-flex items-center gap-1 font-mono text-xs text-[var(--ink-muted)]">
              <Clock className="h-3.5 w-3.5" aria-hidden="true" />~
              {activeProblem.estimatedMinutes} min
            </span>
          </div>

          <h1 className="mt-2 font-serif text-3xl font-normal tracking-tight text-[var(--ink-primary)] sm:text-4xl">
            {activeProblem.title}
          </h1>
        </div>

        {/* Interactive 4-Stage Stepper */}
        <StageStepper
          activeStage={activeStage}
          unlockedStages={progress.unlockedStages}
          completedStages={progress.completedStages}
          stageBestScores={progress.stageBestScores}
          onSelectStage={(stage) => {
            setErrorState(null);
            setActiveStage(stage);
          }}
        />
      </div>

      {/* Main Responsive Two-Column Studio Workspace */}
      <div className="mt-6 grid items-start gap-6 lg:grid-cols-[minmax(300px,400px)_1fr]">
        {/* Left Column: Anti-Spoiler Problem Specification + Guardrail Inspector */}
        <div className="min-w-0 space-y-6">
          <section
            aria-label="Problem specification"
            className="space-y-5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5"
          >
            <div>
              <h2 className="font-serif text-lg font-medium text-[var(--ink-primary)]">
                Problem Specification
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-[var(--ink-primary)]">
                {activeProblem.statement}
              </p>
            </div>

            <div className="space-y-2">
              <div className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-3">
                <p className="font-mono text-[10px] uppercase tracking-wider text-[var(--ink-muted)]">
                  Input Format
                </p>
                <p className="mt-1 font-mono text-xs text-[var(--ink-primary)]">
                  {activeProblem.inputFormat}
                </p>
              </div>
              <div className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-3">
                <p className="font-mono text-[10px] uppercase tracking-wider text-[var(--ink-muted)]">
                  Output Format
                </p>
                <p className="mt-1 font-mono text-xs text-[var(--ink-primary)]">
                  {activeProblem.outputFormat}
                </p>
              </div>
            </div>

            <div>
              <h3 className="font-mono text-[11px] uppercase tracking-wider text-[var(--ink-secondary)]">
                Constraints
              </h3>
              <ul className="mt-2 space-y-1.5">
                {activeProblem.constraints.map((constraint, idx) => (
                  <li
                    key={constraint}
                    className="flex items-start gap-2 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-2 text-xs text-[var(--ink-primary)]"
                  >
                    <span className="font-mono text-[11px] font-semibold text-[var(--accent-primary)]">
                      {String(idx + 1).padStart(2, "0")}
                    </span>
                    <span className="font-mono leading-relaxed">
                      {constraint}
                    </span>
                  </li>
                ))}
              </ul>
            </div>

            <div>
              <h3 className="font-mono text-[11px] uppercase tracking-wider text-[var(--ink-secondary)]">
                Worked Examples
              </h3>
              <div className="mt-2 space-y-2.5">
                {activeProblem.examples.map((example, idx) => (
                  <div
                    key={`${example.input}-${idx}`}
                    className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3"
                  >
                    <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
                      Example {idx + 1}
                    </p>
                    <div className="mt-1.5 space-y-1 font-mono text-[11px] text-[var(--ink-primary)]">
                      <p>
                        <span className="text-[var(--ink-muted)]">In: </span>
                        {example.input}
                      </p>
                      <p>
                        <span className="text-[var(--ink-muted)]">Out: </span>
                        {example.output}
                      </p>
                    </div>
                    <p className="mt-2 border-t border-[var(--border-hairline)] pt-1.5 text-xs leading-relaxed text-[var(--ink-secondary)]">
                      {example.explanation}
                    </p>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-md border border-[#99F6E4] bg-[#F0FDFA] p-3.5">
              <p className="font-mono text-[10px] uppercase tracking-wider text-[var(--accent-primary)]">
                Pedagogical Goal
              </p>
              <p className="mt-1 text-xs leading-relaxed text-[var(--ink-primary)]">
                {activeProblem.pedagogicalGoal}
              </p>
            </div>
          </section>

          <GuardrailInspector
            activeStage={activeStage}
            unlockedStages={progress.unlockedStages}
            guardrailEventsCount={progress.guardrailEventsCount}
            latestGuardrail={latestGuardrail}
            latestProviderMeta={latestProviderMeta}
            probeRunningKey={probeRunningKey}
            probeResult={probeResult}
            onRunProbe={handleRunProbe}
          />
        </div>

        {/* Right Column: Interactive Socratic Coaching & Stage 03 Fuzzer Lab */}
        <div className="min-w-0 space-y-4">
          {synthesisCompleted ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#99F6E4] bg-[#F0FDFA] px-4 py-3">
              <div className="flex items-start gap-2.5">
                <CheckCircle2
                  className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-primary)]"
                  aria-hidden="true"
                />
                <div>
                  <p className="text-xs font-semibold text-[var(--ink-primary)]">
                    All Four Mastery Stages Verified · {masteryRubric.weightedTotal}/100 ({masteryRubric.tier})
                  </p>
                  <p className="mt-0.5 text-xs text-[var(--ink-secondary)]">
                    Your problem dossier and execution trace are ready below for offline review.
                  </p>
                </div>
              </div>
              <a
                href="#mastery-scorecard"
                className="rounded-md border border-[var(--accent-primary)] bg-[var(--bg-surface)] px-3 py-1.5 font-mono text-[11px] font-semibold text-[var(--accent-primary)] transition-colors hover:bg-[var(--bg-subtle)]"
              >
                Export Study Dossier
              </a>
            </div>
          ) : null}

          {activeStage === "EDGE_CASES" ? (
            <div
              role="tablist"
              aria-label="Stage 03 workspace view"
              className="flex items-center gap-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-1.5"
            >
              <button
                type="button"
                role="tab"
                aria-selected={stageThreeView === "coach"}
                onClick={() => setStageThreeView("coach")}
                className={`flex-1 rounded-md px-3 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                  stageThreeView === "coach"
                    ? "bg-[var(--accent-primary)] text-white"
                    : "text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)]"
                }`}
              >
                Socratic Coaching
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={stageThreeView === "fuzzer"}
                onClick={() => setStageThreeView("fuzzer")}
                className={`flex flex-1 items-center justify-center gap-2 rounded-md px-3 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                  stageThreeView === "fuzzer"
                    ? "bg-[var(--accent-primary)] text-white"
                    : "text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)]"
                }`}
              >
                <span>Edge-Case Fuzzer Lab</span>
                <span
                  className={`rounded px-1.5 py-0.5 font-mono text-[10px] ${
                    stageThreeView === "fuzzer"
                      ? "bg-white/20 text-white"
                      : "border border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[var(--ink-secondary)]"
                  }`}
                >
                  {fuzzerBadgeLabel}
                </span>
              </button>
            </div>
          ) : null}

          {activeStage === "EDGE_CASES" && stageThreeView === "fuzzer" ? (
            <EdgeCaseFuzzerLab
              problem={activeProblem}
              pseudocodeDraft={pseudocodeDraft}
              claimedInvariant={claimedInvariant}
              result={edgeFuzzResult}
              loading={edgeFuzzLoading}
              errorState={edgeFuzzError}
              onPseudocodeChange={setPseudocodeDraft}
              onClaimedInvariantChange={setClaimedInvariant}
              onRunFuzzer={handleRunEdgeFuzz}
              onBringToCoach={handleBringFuzzFindingsToCoach}
            />
          ) : (
            <SocraticCoachPanel
              problem={activeProblem}
              activeStage={activeStage}
              progress={progress}
              entries={entries}
              draftMessage={draftMessage}
              selectedStructure={selectedStructure}
              pseudocodeDraft={pseudocodeDraft}
              submitting={submitting}
              errorState={errorState}
              onDraftMessageChange={setDraftMessage}
              onSelectedStructureChange={setSelectedStructure}
              onPseudocodeDraftChange={setPseudocodeDraft}
              onSubmitTurn={() => executeCoachSubmission(draftMessage)}
              onRetryTurn={() => executeCoachSubmission(draftMessage)}
              onSelectStage={(stage) => {
                setErrorState(null);
                setActiveStage(stage);
              }}
            />
          )}

          {/* Visual Analysis Workbench */}
          <section
            aria-label="Visual analysis workbench"
            className="space-y-3 pt-2"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-serif text-lg font-medium text-[var(--ink-primary)]">
                Visual Analysis Workbench
              </h2>
              <span className="font-mono text-[11px] text-[var(--ink-muted)]">
                Anti-Spoiler Gated Views
              </span>
            </div>

            <div
              role="tablist"
              aria-label="Visual analysis tabs"
              className="grid gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-1.5 sm:grid-cols-3"
            >
              <button
                type="button"
                role="tab"
                aria-selected={visualTab === "flowchart"}
                onClick={() => setVisualTab("flowchart")}
                className={`flex items-center justify-center gap-2 rounded-md px-3 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                  visualTab === "flowchart"
                    ? "bg-[var(--ink-primary)] text-white"
                    : "text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)]"
                }`}
              >
                <span>Logic Flowchart</span>
                <span
                  className={`rounded px-1.5 py-0.5 font-mono text-[10px] ${
                    visualTab === "flowchart"
                      ? "bg-white/15 text-white"
                      : hasValidFlowchart
                        ? "bg-[#F0FDFA] text-[var(--accent-primary)]"
                        : "border border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[var(--ink-muted)]"
                  }`}
                >
                  {hasValidFlowchart ? "Active" : "Ready"}
                </span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={visualTab === "trace"}
                onClick={() => setVisualTab("trace")}
                className={`flex items-center justify-center gap-2 rounded-md px-3 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                  visualTab === "trace"
                    ? "bg-[var(--ink-primary)] text-white"
                    : "text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)]"
                }`}
              >
                <span>State-Trace Player</span>
                {traceUnlocked ? (
                  <span
                    className={`rounded px-1.5 py-0.5 font-mono text-[10px] ${
                      visualTab === "trace"
                        ? "bg-white/15 text-white"
                        : "bg-[#F0FDFA] text-[var(--accent-primary)]"
                    }`}
                  >
                    {activeProblem.referenceTrace.steps.length} frames
                  </span>
                ) : (
                  <Lock
                    className={`h-3 w-3 ${
                      visualTab === "trace"
                        ? "text-white/80"
                        : "text-[var(--ink-muted)]"
                    }`}
                    aria-hidden="true"
                  />
                )}
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={visualTab === "matrix"}
                onClick={() => setVisualTab("matrix")}
                className={`flex items-center justify-center gap-2 rounded-md px-3 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                  visualTab === "matrix"
                    ? "bg-[var(--ink-primary)] text-white"
                    : "text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)]"
                }`}
              >
                <span>Complexity Matrix</span>
                {matrixUnlocked ? (
                  <span
                    className={`rounded px-1.5 py-0.5 font-mono text-[10px] ${
                      visualTab === "matrix"
                        ? "bg-white/15 text-white"
                        : "bg-[#F0FDFA] text-[var(--accent-primary)]"
                    }`}
                  >
                    Unlocked
                  </span>
                ) : (
                  <Lock
                    className={`h-3 w-3 ${
                      visualTab === "matrix"
                        ? "text-white/80"
                        : "text-[var(--ink-muted)]"
                    }`}
                    aria-hidden="true"
                  />
                )}
              </button>
            </div>

            {visualTab === "flowchart" ? (
              <SafeFlowchartVisualizer
                mermaidSource={latestFlowchartMermaid}
                activeStageLabel={`${STAGE_METADATA[activeStage].code} ${STAGE_METADATA[activeStage].shortLabel}`}
                hasEvaluatedTurn={hasEvaluatedTurn}
              />
            ) : visualTab === "trace" ? (
              <StateTracePlayer
                problem={activeProblem}
                unlocked={traceUnlocked}
                highlightStepIndex={latestTraceHighlightStep}
              />
            ) : (
              <ComplexityMatrixPanel
                tradeoffs={activeProblem.dataStructureTradeoffs}
                unlocked={matrixUnlocked}
              />
            )}
          </section>

          <div id="mastery-scorecard" className="pt-2">
            <MasteryScorecard
              problem={activeProblem}
              progress={progress}
              confirmedInsights={confirmedInsights}
              logicGapsResolved={logicGapsResolved}
              selectedDataStructure={selectedStructure}
              pseudocodeDraft={pseudocodeDraft}
              claimedInvariant={claimedInvariant}
              edgeFuzzResult={edgeFuzzResult}
              latestFlowchartMermaid={latestFlowchartMermaid}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
