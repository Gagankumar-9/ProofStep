import { z } from "zod";

export const COACHING_STAGES = [
  "DECOMPOSE",
  "DATA_STRUCTURE",
  "EDGE_CASES",
  "SYNTHESIS",
] as const;

export const CoachingStageSchema = z.enum(COACHING_STAGES);
export type CoachingStage = z.infer<typeof CoachingStageSchema>;

export const DIFFICULTIES = [
  "Foundational",
  "Intermediate",
  "Challenging",
] as const;

export const DifficultySchema = z.enum(DIFFICULTIES);
export type Difficulty = z.infer<typeof DifficultySchema>;

const nonEmptyString = z.string().trim().min(1);
const scoreIntSchema = z.number().int().min(0).max(100);

export const ProblemExampleSchema = z.object({
  input: nonEmptyString,
  output: nonEmptyString,
  explanation: nonEmptyString,
});
export type ProblemExample = z.infer<typeof ProblemExampleSchema>;

export const HiddenEdgeCaseSchema = z.object({
  id: nonEmptyString,
  name: nonEmptyString,
  input: nonEmptyString,
  expectedBehavior: nonEmptyString,
  whyItBreaksNaive: nonEmptyString,
});
export type HiddenEdgeCase = z.infer<typeof HiddenEdgeCaseSchema>;

export const DataStructureTradeoffSchema = z.object({
  structure: nonEmptyString,
  timeComplexity: nonEmptyString,
  spaceComplexity: nonEmptyString,
  verdict: z.enum(["optimal", "viable", "bottleneck"]),
  reasoning: nonEmptyString,
});
export type DataStructureTradeoff = z.infer<typeof DataStructureTradeoffSchema>;

export const TraceStepSchema = z.object({
  stepNumber: z.number().int().min(0),
  title: nonEmptyString,
  lineFocus: nonEmptyString,
  variables: z.record(z.string(), z.string()),
  structureName: nonEmptyString,
  structureState: z.array(z.string()),
  note: nonEmptyString,
});
export type TraceStep = z.infer<typeof TraceStepSchema>;

export const ReferenceTraceSchema = z.object({
  inputLabel: nonEmptyString,
  steps: z.array(TraceStepSchema).min(4),
});
export type ReferenceTrace = z.infer<typeof ReferenceTraceSchema>;

export const ProblemSpecSchema = z.object({
  id: z.string().trim().min(1).max(100),
  slug: z.string().trim().min(1).max(120),
  title: z.string().trim().min(1).max(200),
  category: z.string().trim().min(1).max(100),
  difficulty: DifficultySchema,
  estimatedMinutes: z.number().int().positive(),
  statement: nonEmptyString,
  inputFormat: nonEmptyString,
  outputFormat: nonEmptyString,
  pedagogicalGoal: nonEmptyString,
  constraints: z.array(nonEmptyString).min(2),
  examples: z.array(ProblemExampleSchema).min(2),
  hiddenEdgeCases: z.array(HiddenEdgeCaseSchema).min(3),
  dataStructureTradeoffs: z.array(DataStructureTradeoffSchema).min(3),
  referenceTrace: ReferenceTraceSchema,
  canonicalConcepts: z.array(nonEmptyString).min(3),
  isCustom: z.boolean().default(false),
});
export type ProblemSpec = z.infer<typeof ProblemSpecSchema>;

export const RubricScoresSchema = z.object({
  decomposition: scoreIntSchema,
  dataStructure: scoreIntSchema,
  edgeCases: scoreIntSchema,
  complexity: scoreIntSchema,
});
export type RubricScores = z.infer<typeof RubricScoresSchema>;

export const GuardrailSeveritySchema = z.enum(["none", "advisory", "blocked"]);
export type GuardrailSeverity = z.infer<typeof GuardrailSeveritySchema>;

export const GuardrailCategorySchema = z.enum([
  "none",
  "code_request",
  "prompt_injection",
  "code_leak_intercepted",
  "stage_skip_attempt",
]);
export type GuardrailCategory = z.infer<typeof GuardrailCategorySchema>;

export const GuardrailStatusSchema = z.object({
  triggered: z.boolean(),
  severity: GuardrailSeveritySchema,
  category: GuardrailCategorySchema,
  reason: z.string().nullable(),
});
export type GuardrailStatus = z.infer<typeof GuardrailStatusSchema>;

export const ProviderMetaSchema = z.object({
  provider: z.enum(["adaption", "gemini", "offline"]),
  latencyMs: z.number().nonnegative(),
  fallbackUsed: z.boolean(),
});
export type ProviderMeta = z.infer<typeof ProviderMetaSchema>;

export const ConversationMessageSchema = z.object({
  role: z.enum(["user", "coach"]),
  stage: CoachingStageSchema,
  content: z.string().trim().min(1).max(8000),
  timestamp: nonEmptyString,
});
export type ConversationMessage = z.infer<typeof ConversationMessageSchema>;

export const CoachTurnRequestSchema = z.object({
  problemId: z.string().trim().min(1).max(100),
  customProblem: ProblemSpecSchema.optional(),
  stage: CoachingStageSchema,
  userMessage: z.string().trim().min(1).max(4000),
  conversationHistory: z.array(ConversationMessageSchema).max(24).default([]),
  stageToken: z.string().max(2048).optional(),
  selectedDataStructure: z.string().trim().max(120).optional(),
  pseudocodeDraft: z.string().max(4000).optional(),
});
export type CoachTurnRequest = z.infer<typeof CoachTurnRequestSchema>;

export const CoachTurnResponseSchema = z.object({
  stage: CoachingStageSchema,
  reasoningScore: scoreIntSchema,
  stagePassed: z.boolean(),
  unlockedStages: z.array(CoachingStageSchema).min(1),
  nextStageToken: z.string().min(1),
  socraticPrompt: z.string().min(1),
  feedbackSummary: z.string().min(1),
  confirmedInsights: z.array(z.string()),
  logicGaps: z.array(z.string()),
  rubricScores: RubricScoresSchema,
  guardrail: GuardrailStatusSchema,
  flowchartMermaid: z.string().nullable(),
  traceHighlightStep: z.number().int().min(0).nullable(),
  providerMeta: ProviderMetaSchema,
});
export type CoachTurnResponse = z.infer<typeof CoachTurnResponseSchema>;

export const EdgeFuzzRequestSchema = z.object({
  problemId: z.string().trim().min(1).max(100),
  customProblem: ProblemSpecSchema.optional(),
  pseudocode: z.string().trim().min(10).max(4000),
  claimedInvariant: z.string().trim().min(5).max(1000),
  stageToken: z.string().trim().min(1).max(2048),
});
export type EdgeFuzzRequest = z.infer<typeof EdgeFuzzRequestSchema>;

export const EdgeFuzzCaseSchema = z.object({
  id: nonEmptyString,
  name: nonEmptyString,
  input: nonEmptyString,
  expectedBehavior: nonEmptyString,
  predictedOutcome: z.enum(["pass", "fail", "uncertain"]),
  failureExplanation: z.string(),
  probingQuestion: z.string(),
});
export type EdgeFuzzCase = z.infer<typeof EdgeFuzzCaseSchema>;

export const EdgeFuzzResponseSchema = z.object({
  overallVerdict: z.enum(["robust", "partial", "flawed"]),
  passCount: z.number().int().min(0),
  totalCount: z.number().int().min(0),
  cases: z.array(EdgeFuzzCaseSchema),
  guardrail: GuardrailStatusSchema,
  providerMeta: ProviderMetaSchema,
});
export type EdgeFuzzResponse = z.infer<typeof EdgeFuzzResponseSchema>;

export const CustomIntakeRequestSchema = z.object({
  rawPrompt: z.string().trim().min(30).max(5000),
  titleHint: z.string().trim().max(120).optional(),
});
export type CustomIntakeRequest = z.infer<typeof CustomIntakeRequestSchema>;

export const CustomIntakeResponseSchema = z.object({
  problem: ProblemSpecSchema,
  initialStageToken: z.string().min(1),
  guardrail: GuardrailStatusSchema,
  providerMeta: ProviderMetaSchema,
});
export type CustomIntakeResponse = z.infer<typeof CustomIntakeResponseSchema>;

export const SessionProgressSchema = z.object({
  schemaVersion: z.literal(1),
  problemId: z.string().trim().min(1).max(100),
  currentStage: CoachingStageSchema,
  unlockedStages: z.array(CoachingStageSchema).min(1),
  completedStages: z.array(CoachingStageSchema),
  stageBestScores: z.partialRecord(CoachingStageSchema, scoreIntSchema),
  rubricScores: RubricScoresSchema,
  stageToken: z.string().nullable(),
  guardrailEventsCount: z.number().int().min(0),
  updatedAt: z.iso.datetime({ offset: true }),
});
export type SessionProgress = z.infer<typeof SessionProgressSchema>;
