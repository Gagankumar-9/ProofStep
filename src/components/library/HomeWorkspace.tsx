"use client";

import { ArrowDown, Lock, Plus, ShieldCheck, Terminal } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { OPEN_CUSTOM_INTAKE_EVENT } from "@/components/layout/SiteHeader";
import { CURATED_PROBLEMS } from "@/lib/data/problems";
import { CustomIntakeModal } from "./CustomIntakeModal";
import { ProblemLibrary } from "./ProblemLibrary";
import { SkillProfileCard } from "./SkillProfileCard";

const MASTERY_LEDGER = [
  {
    code: "01",
    name: "Decompose",
    gate: "Quantify scale bounds, input/output invariants, and brute-force failure threshold.",
    unlockedByDefault: true,
  },
  {
    code: "02",
    name: "Data Structure",
    gate: "Justify representation invariants and Big-O time/space trade-offs over bottlenecks.",
    unlockedByDefault: false,
  },
  {
    code: "03",
    name: "Edge Cases",
    gate: "Stress-test boundary conditions and adversarial counterexamples against pseudocode.",
    unlockedByDefault: false,
  },
  {
    code: "04",
    name: "Synthesis",
    gate: "Unlock implementation synthesis only after foundational reasoning stages pass.",
    unlockedByDefault: false,
  },
] as const;

const METHODOLOGY_CARDS = [
  {
    icon: Lock,
    title: "Sequential Stage Locking",
    body: "Stage progression is signed with HMAC-SHA256 tokens bound to each problem ID. Skipping straight to implementation without passing prior reasoning thresholds is blocked server-side.",
  },
  {
    icon: ShieldCheck,
    title: "Server-Side Anti-Spoiler Guardrail",
    body: "Both incoming shortcut requests and outgoing model responses pass through a multi-language code-leak scanner that intercepts solution code during conceptual stages.",
  },
  {
    icon: Terminal,
    title: "Adversarial Edge-Case Verification",
    body: "Before synthesizing final code, learners test claimed invariants and pseudocode against hidden degenerate inputs, tie-breaks, and boundary constraints.",
  },
] as const;

export function HomeWorkspace() {
  const router = useRouter();
  const [intakeOpen, setIntakeOpen] = useState(false);

  const openModal = useCallback(() => {
    setIntakeOpen(true);
  }, []);

  const closeModal = useCallback(() => {
    setIntakeOpen(false);
  }, []);

  useEffect(() => {
    function handleOpenEvent() {
      setIntakeOpen(true);
    }

    window.addEventListener(OPEN_CUSTOM_INTAKE_EVENT, handleOpenEvent);

    const params = new URLSearchParams(window.location.search);
    if (params.get("intake") === "1") {
      setIntakeOpen(true);
      router.replace("/", { scroll: false });
    }

    return () => {
      window.removeEventListener(OPEN_CUSTOM_INTAKE_EVENT, handleOpenEvent);
    };
  }, [router]);

  return (
    <div className="bg-[var(--bg-canvas)] text-[var(--ink-primary)]">
      {/* Compact Editorial Masthead */}
      <section className="border-b border-[var(--border-hairline)] bg-[var(--bg-surface)]">
        <div className="mx-auto grid max-w-6xl gap-8 px-4 py-10 sm:px-6 lg:grid-cols-12 lg:items-start lg:py-12">
          <div className="min-w-0 lg:col-span-7">
            <p className="font-mono text-xs uppercase tracking-widest text-[var(--accent-primary)]">
              First-Principles Algorithmic Reasoning Studio
            </p>
            <h1 className="mt-3 font-serif text-3xl font-normal leading-[1.15] tracking-tight text-[var(--ink-primary)] sm:text-4xl lg:text-[42px]">
              Reason from first principles before writing a single line of code.
            </h1>
            <p className="mt-4 max-w-2xl text-sm leading-relaxed text-[var(--ink-secondary)] sm:text-base">
              ProofStep guides you through four locked mastery stages—from
              constraint decomposition to adversarial edge-case verification.
              Server-enforced anti-spoiler guardrails withhold ready-made code
              until every reasoning checkpoint is proven.
            </p>

            <div className="mt-6 flex flex-wrap items-center gap-3">
              <a
                href="#library"
                className="inline-flex items-center gap-2 rounded-md bg-[var(--accent-primary)] px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[var(--accent-primary-hover)]"
              >
                <span>Browse {CURATED_PROBLEMS.length} Curated Problems</span>
                <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
              <button
                type="button"
                onClick={openModal}
                className="inline-flex items-center gap-2 rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-4 py-2.5 text-xs font-semibold text-[var(--ink-primary)] transition-colors hover:border-[var(--accent-primary)] hover:text-[var(--accent-primary)] cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Paste Custom Problem</span>
              </button>
            </div>
          </div>

          <aside
            aria-label="Four-stage mastery ledger"
            className="min-w-0 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-5 lg:col-span-5"
          >
            <div className="flex items-center justify-between border-b border-[var(--border-hairline)] pb-3">
              <span className="font-serif text-base font-medium text-[var(--ink-primary)]">
                4-Stage Mastery Ledger
              </span>
              <span className="font-mono text-[11px] text-[var(--ink-muted)]">
                HMAC-Verified
              </span>
            </div>

            <ol className="mt-3 divide-y divide-[var(--border-hairline)]">
              {MASTERY_LEDGER.map((item) => (
                <li key={item.code} className="flex items-start gap-3 py-2.5">
                  <span
                    className={`mt-0.5 font-mono text-xs font-semibold ${
                      item.unlockedByDefault
                        ? "text-[var(--accent-primary)]"
                        : "text-[var(--ink-muted)]"
                    }`}
                  >
                    {item.code}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[var(--ink-primary)]">
                        {item.name}
                      </span>
                      {item.unlockedByDefault ? (
                        <span className="font-mono text-[10px] font-medium uppercase tracking-wider text-[var(--accent-primary)]">
                          Open
                        </span>
                      ) : (
                        <Lock
                          className="h-3 w-3 text-[var(--accent-warn)]"
                          aria-hidden="true"
                        />
                      )}
                    </div>
                    <p className="mt-0.5 text-xs leading-relaxed text-[var(--ink-secondary)]">
                      {item.gate}
                    </p>
                  </div>
                </li>
              ))}
            </ol>

            <p className="mt-3 border-t border-[var(--border-hairline)] pt-2.5 font-mono text-[11px] text-[var(--ink-muted)]">
              Cryptographic stage locking &amp; code-leak interception active.
            </p>
          </aside>
        </div>
      </section>

      {/* Methodology Strip */}
      <section
        id="methodology"
        aria-labelledby="methodology-heading"
        className="border-b border-[var(--border-hairline)] bg-[var(--bg-subtle)]"
      >
        <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
          <div className="mb-6 flex flex-col justify-between gap-2 sm:flex-row sm:items-baseline">
            <h2
              id="methodology-heading"
              className="font-serif text-2xl font-normal text-[var(--ink-primary)]"
            >
              Engineering Methodology
            </h2>
            <span className="font-mono text-xs text-[var(--ink-muted)]">
              Deterministic Guardrails · Dual-Provider Resilience
            </span>
          </div>

          <div className="grid gap-4 md:grid-cols-3">
            {METHODOLOGY_CARDS.map((card) => {
              const Icon = card.icon;
              return (
                <article
                  key={card.title}
                  className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5"
                >
                  <div className="flex items-center gap-2 text-[var(--accent-primary)]">
                    <Icon className="h-4 w-4" aria-hidden="true" />
                    <h3 className="font-serif text-lg font-medium text-[var(--ink-primary)]">
                      {card.title}
                    </h3>
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-[var(--ink-secondary)]">
                    {card.body}
                  </p>
                </article>
              );
            })}
          </div>
        </div>
      </section>

      {/* Adaptive Cross-Problem Skill Profile */}
      <SkillProfileCard onOpenIntake={openModal} />

      {/* Interactive Problem Library */}
      <ProblemLibrary onOpenIntake={openModal} />

      {/* Custom Problem Intake Modal */}
      <CustomIntakeModal
        isOpen={intakeOpen}
        onClose={closeModal}
        onCreated={() => {
          // ProblemLibrary listens for CUSTOM_PROBLEMS_CHANGED_EVENT
        }}
      />
    </div>
  );
}
