import type { DataStructureTradeoff, TraceStep } from "@/lib/domain/types";

export interface VariableDiffEntry {
  key: string;
  value: string;
  changed: boolean;
  isNew: boolean;
}

/**
 * Computes per-variable diff flags comparing `currentStep` against `previousStep`.
 * Frame 0 (no previousStep) always marks every variable with changed=false and isNew=false.
 */
export function computeVariableDiff(
  currentStep: TraceStep,
  previousStep?: TraceStep | null
): VariableDiffEntry[] {
  return Object.entries(currentStep.variables).map(([key, value]) => {
    if (!previousStep) {
      return {
        key,
        value,
        changed: false,
        isNew: false,
      };
    }

    const hadKey = Object.prototype.hasOwnProperty.call(
      previousStep.variables,
      key
    );
    if (!hadKey) {
      return {
        key,
        value,
        changed: false,
        isNew: true,
      };
    }

    const prevValue = previousStep.variables[key];
    return {
      key,
      value,
      changed: prevValue !== value,
      isNew: false,
    };
  });
}

/**
 * Clamps a requested step index cleanly into [0, Math.max(0, totalSteps - 1)].
 */
export function clampTraceStepIndex(
  index: number | null | undefined,
  totalSteps: number
): number {
  if (!Number.isFinite(totalSteps) || totalSteps <= 0) {
    return 0;
  }
  const maxIndex = Math.max(0, Math.floor(totalSteps) - 1);
  if (index === null || index === undefined || !Number.isFinite(index)) {
    return 0;
  }
  return Math.max(0, Math.min(maxIndex, Math.floor(index)));
}

const VERDICT_SORT_ORDER: Record<DataStructureTradeoff["verdict"], number> = {
  optimal: 0,
  viable: 1,
  bottleneck: 2,
};

/**
 * Returns a non-mutating copy of data structure trade-offs sorted optimal -> viable -> bottleneck.
 */
export function sortTradeoffsForMatrix(
  tradeoffs: readonly DataStructureTradeoff[]
): DataStructureTradeoff[] {
  return [...tradeoffs].sort(
    (a, b) => VERDICT_SORT_ORDER[a.verdict] - VERDICT_SORT_ORDER[b.verdict]
  );
}
