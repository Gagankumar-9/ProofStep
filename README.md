# ProofStep — First-Principles Algorithmic Reasoning Studio

AI coding assistants routinely hand learners copy-paste implementations that bypass constraint analysis, asymptotic trade-offs, and invariant proofs. ProofStep enforces the opposite workflow: a server-locked four-stage Socratic reasoning studio that withholds implementation synthesis until the learner proves problem decomposition, strategy trade-offs, and adversarial edge-case resilience.

| Resource | Link |
| --- | --- |
| **Live App (Vercel)** | [https://proof-step-five.vercel.app/](https://proof-step-five.vercel.app/) |
| **Demo Video (YouTube, 2:59)** | [https://youtu.be/iFXD0xQEJhc](https://youtu.be/iFXD0xQEJhc) |
| **GitHub Repository** | [https://github.com/Gagankumar-9/ProofStep](https://github.com/Gagankumar-9/ProofStep) |

---

## Visual Walkthrough

### 1. Problem Library & Honest Adaptive Skill Profile
Browse 8 mathematically verified algorithmic problems across Greedy & Heaps, Sliding Window, Prefix Sums & Hashing, Graphs & Ordering, Stacks & Parsing, Shortest Path, Dynamic Programming, and Binary Search, alongside an adaptive skill profile calibrated solely from real saved sessions.

![ProofStep Home Library and Empty Skill Profile](docs/screenshots/01-home-library.png)

### 2. 4-Stage Socratic Studio, Live Guardrail Self-Test & Zero-XSS SVG Flowchart
Learners advance through cryptographically locked stages (`01 Decompose` -> `02 Data Structure` -> `03 Edge Cases` -> `04 Synthesis`), while the sidebar exposes live guardrail probes (`Test Anti-Spoiler`, `Test Injection Defense`, `Test Stage-Skip Lock`) and the workbench renders sanitized flowcharts using native React `<svg>` elements.

![4-Stage Studio, Live Guardrail Self-Test, and Logic Flowchart](docs/screenshots/02-studio-guardrails-flowchart.png)

### 3. Stage 03 Adversarial Edge-Case Fuzzer Lab
Before final synthesis unlocks, learners test their pseudocode and claimed loop invariant against hidden server-side boundary cases, inspect failing counterexamples, and feed those diagnostics back into Socratic coaching.

![Stage 03 Adversarial Edge-Case Fuzzer Lab](docs/screenshots/03-edge-case-fuzzer.png)

### 4. Stage 04 Execution State-Trace Player, Mastery Scorecard & Study Dossier
Unlocking Stage 04 opens the interactive frame-by-frame execution trace player with live variable diffing, finalizes the 4-axis weighted mastery scorecard, and enables progression-gated `.md` study dossier downloads.

![Stage 04 Execution State-Trace Player, Mastery Scorecard, and Dossier Export](docs/screenshots/04-mastery-trace-dossier.png)

### 5. Cross-Problem Adaptive Skill Profile Post-Mastery
Completed sessions synchronize back to the library view via local schema-validated storage, updating real 4-axis averages, strongest/focus indicators, mastery card badges, and next-problem recommendations.

![Adaptive Skill Profile Post-Mastery](docs/screenshots/05-skill-profile-mastered.png)

---

## Key Capabilities

- **Sequential 4-Stage Mastery Engine:** Enforces `01 Decompose` -> `02 Data Structure` -> `03 Edge Cases` -> `04 Synthesis` with a server-verified pass threshold of `>= 70/100` per stage and weighted mastery scoring (`Decomposition 25%`, `Data Structure 30%`, `Edge-Case Rigor 25%`, `Complexity Clarity 20%`).
- **Adversarial Edge-Case Fuzzer Lab:** Evaluates pseudocode drafts and claimed invariants against server-held boundary cases without leaking hidden answers beforehand, surfacing failing counterexamples and probing questions directly into the Stage 03 coach composer.
- **Interactive Visualization Workbench (Zero-XSS):** Renders flowcharts purely through React JSX `<svg>` nodes backed by deterministic parsing (`no external mermaid runtime`, `no dangerouslySetInnerHTML`), unlocks the Stage 02 sorted Big-O Complexity Matrix after structure mastery, and unlocks the Stage 04 State-Trace Player with frame playback and variable diff highlights.
- **Live Custom Problem Intake:** Converts arbitrary user-pasted algorithmic prompts into schema-validated `ProblemSpec` workspaces complete with quantitative constraints, examples, hidden edge cases, strategy trade-offs, and reference execution traces.
- **Adaptive Skill Profile & Anti-Spoiler Study Dossier:** Aggregates real session metrics locally in `localStorage` without fabricated baseline numbers, and exports progression-gated Markdown dossiers that omit locked trade-off matrices, locked reference traces, and unrun hidden edge cases.

---

## System Architecture & AI Routing

```mermaid
flowchart LR
  UI["Browser UI (Next.js App Router / React 19)"] --> API["Node.js API Routes (/api/health, /api/coach, /api/edge-fuzz, /api/intake)"]
  API --> SecIn["Input Security Pipeline: 64 KB Body Cap, Sliding-Window Rate Limiter, HMAC Stage Token Verify, Prompt-Injection & Code-Request Guard"]
  SecIn --> GW["Resilient AI Gateway (src/lib/ai/gateway.ts)"]
  GW --> Primary["Primary: Adaption Labs (gemma-4-31b-it, store: false)"]
  GW --> Fallback["Failover: Google Gemini (gemini-2.5-flash)"]
  GW --> Offline["Deterministic Offline Reasoning Engine"]
  Primary --> SecOut["Output Hardening: Zod v4 Schema Validation, Stage 01-03 Code-Leak Interceptor, Mermaid XSS Sanitizer"]
  Fallback --> SecOut
  Offline --> SecOut
  SecOut --> UI
```

---

## Security & Responsible AI Posture

| Threat Vector | Mitigation Implemented | Verified Module(s) |
| --- | --- | --- |
| Stage skipping / client token forgery | Stateless HMAC-SHA256 stage tokens bound to `problemId`, `unlockedStages`, and TTL; direct locked-stage requests return `HTTP 403 stage_skip_attempt`. | `src/lib/security/stage-token.ts`, `src/lib/domain/state-machine.ts`, `src/lib/http/handlers.ts` |
| Premature code spoilers | Pre-inference shortcut refusal in Stages 01–03 plus post-inference multi-language code-leak scanner redacting leaked blocks and capping score. | `src/lib/security/prompt-guard.ts`, `src/lib/security/code-leak-scanner.ts`, `src/lib/ai/prompts.ts` |
| Prompt injection & role hijacking | Normalized adversarial pattern screening plus XML-style tag escaping (`<student_input>`, `<pseudocode_draft>`) separating untrusted data from coach system instructions. | `src/lib/security/prompt-guard.ts`, `src/lib/ai/prompts.ts` |
| SVG / HTML XSS via generated diagrams | Strict Mermaid directive allowlist rejecting scripts, `click`, `href`, CSS styles, and raw HTML tags, parsed into React `<svg>` elements (`no external mermaid runtime`). | `src/lib/security/mermaid-sanitizer.ts`, `src/lib/studio/flowchart-parser.ts`, `src/components/studio/SafeFlowchartVisualizer.tsx` |
| Oversized payloads & endpoint abuse | Content-Type enforcement (`415`), streaming `64 KB` byte-cap abort (`413`), and memory-bounded sliding-window IP rate limiter (`429` + `Retry-After`). | `src/lib/http/api-helpers.ts`, `src/lib/security/rate-limit.ts` |
| Client storage tampering & schema drift | Browser `localStorage` payloads undergo Zod v4 parsing, ID consistency checks, and `isValidUnlockedPrefix` verification; invalid records are discarded safely. | `src/lib/storage/studio-sessions.ts`, `src/lib/storage/custom-problems.ts`, `src/lib/data/problems.ts` |
| Secret leakage to client bundles | `server-only` guards across environment, token, rate-limit, and AI gateway modules; Gemini API key passed exclusively via `x-goog-api-key` header; verified by static red-team audit tests. | `src/lib/env.ts`, `src/lib/ai/providers.ts`, `tests/security/red-team-audit.test.ts` |

**Deployment Scope Note:** ProofStep collects zero user accounts, tracking cookies, or server-side learner transcripts. Saved coaching sessions and custom intake problems remain strictly local in browser `localStorage` (with an inline two-step data wipe control inside the Responsible AI dialog), and the built-in sliding-window IP rate limiter operates per serverless runtime instance.

---

## Tech Stack & Project Structure

- **Framework & Runtime:** Next.js 15 (App Router, `nodejs` API runtime, `maxDuration = 30`), React 19, TypeScript (`strict`, `noUncheckedIndexedAccess`)
- **Styling & UI:** Tailwind CSS v4, Newsreader / Inter / IBM Plex Mono (`next/font/google`), Lucide icons
- **Validation & Security:** Zod v4, Node `node:crypto` HMAC-SHA256 stage tokens, strict CSP/security headers (`next.config.ts`)
- **AI Providers:** Adaption Labs Responses API (`gemma-4-31b-it`), optional Google Gemini (`gemini-2.5-flash`), deterministic offline fallback engine
- **Testing & Automation:** Vitest (`29` test files, `156` tests), Playwright Chromium E2E (`e2e/proofstep.spec.ts`), live Adaption smoke harness (`scripts/smoke-live.mjs`)

```text
proofstep/
├── docs/screenshots/               # High-resolution verified UI screenshots
├── e2e/proofstep.spec.ts           # Full Chromium end-to-end verification suite
├── scripts/smoke-live.mjs          # Live provider & guardrail verification script
├── src/
│   ├── app/
│   │   ├── api/                    # health, coach, edge-fuzz, and intake route handlers
│   │   ├── studio/[slug]/          # Dynamic reasoning studio page, loading & error boundaries
│   │   ├── error.tsx               # Root error boundary
│   │   ├── layout.tsx              # Typography, metadataBase, OG/Twitter tags & app shell
│   │   ├── loading.tsx             # Archival skeleton state
│   │   ├── not-found.tsx           # Editorial 404 recovery page
│   │   ├── opengraph-image.tsx     # Dynamic 1200x630 OpenGraph PNG card
│   │   └── page.tsx                # Library and adaptive skill profile entry
│   ├── middleware.ts               # Enforces true HTTP 404 on unknown studio slugs before streaming
│   ├── components/
│   │   ├── layout/                 # SiteHeader, SiteFooter, ResponsibleAiModal, useDialogFocusTrap
│   │   ├── library/                # HomeWorkspace, SkillProfileCard, ProblemLibrary, ProblemCard, CustomIntakeModal
│   │   └── studio/                 # StudioShell, StageStepper, SocraticCoachPanel, DataStructureBench,
│   │                               # EdgeCaseFuzzerLab, GuardrailInspector, SafeFlowchartVisualizer,
│   │                               # StateTracePlayer, ComplexityMatrixPanel, MasteryScorecard
│   └── lib/
│       ├── ai/                     # gateway, providers, prompts, json-extractor, offline-engine
│       ├── data/                   # 8 curated algorithmic specs, resolver, custom-intake normalizer
│       ├── domain/                 # Zod v4 schemas, rubric math, pure stage state machine
│       ├── http/                   # Bounded JSON/error API helpers, route handlers, typed browser client
│       ├── security/               # headers, stage-token, rate-limit, prompt-guard, code-leak-scanner, mermaid-sanitizer
│       ├── storage/                # Schema-versioned localStorage stores for sessions & custom problems
│       └── studio/                 # Pure UI helpers (flowchart-parser, trace-helpers, dossier-export, skill-profile, sample-drafts)
└── tests/                          # Vitest suites across ai, api, client, data, domain, foundation, security
```

---

## Local Setup & Verification Commands

### Installation & Local Configuration

```bash
npm ci
cp .env.example .env.local
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Populate `.env.local` with the generated 64-character hex string for `STAGE_TOKEN_SECRET`, set `AI_PROVIDER=adaption` alongside your `ADAPTION_API_KEY` (or `AI_PROVIDER=offline` for zero-key deterministic offline evaluation), and start the local server:

```bash
npm run dev
```

### Verification Suites

- **Full static & unit verification (`typecheck`, `lint`, `test`, `build`):**
  ```bash
  npm run verify
  ```
- **Deterministic headless Chromium E2E verification:**
  ```bash
  npm run test:e2e
  ```
- **Capture fresh desktop verification screenshots (`docs/screenshots/*.png`):**
  ```bash
  npm run screenshots
  ```
- **Live Adaption Labs end-to-end smoke harness (11 live API, guardrail, fuzzer, and intake checks):**
  ```bash
  npm run smoke:live
  ```
- **Verify a deployed production instance remotely:**
  ```bash
  SMOKE_BASE_URL=[https://your-deployment.vercel.app](https://your-deployment.vercel.app) npm run smoke:live
  ```

---

## Deploying to Vercel

1. Connect the repository to a Vercel project (`Framework Preset: Next.js`).
2. Configure the following **Environment Variables** in Vercel Project Settings (Production & Preview):
  - `AI_PROVIDER`: `adaption`
  - `ADAPTION_API_KEY`: `<your Adaption Labs API key>`
  - `ADAPTION_BASE_URL`: `https://api.prod.adaptionlabs.ai/api/v1`
  - `ADAPTION_MODEL`: `gemma-4-31b-it`
  - `GEMINI_API_KEY`: _(optional fallback key)_
  - `GEMINI_MODEL`: `gemini-2.5-flash`
  - `STAGE_TOKEN_SECRET`: `<freshly generated >= 32-char hex string; distinct from local>`
  - `RATE_LIMIT_MAX_REQUESTS`: `30`
  - `RATE_LIMIT_WINDOW_MS`: `60000`
  - `NEXT_PUBLIC_SITE_URL`: `https://<your-vercel-domain>`
3. All AI-backed routes (`/api/coach`, `/api/edge-fuzz`, `/api/intake`) declare `export const maxDuration = 30;` and `export const runtime = "nodejs";` for serverless headroom.
4. Once deployed, verify live endpoints end to end against production:
   ```bash
   SMOKE_BASE_URL=https://<your-vercel-domain> npm run smoke:live
   ```

---

## License

Released under the [MIT License](LICENSE).