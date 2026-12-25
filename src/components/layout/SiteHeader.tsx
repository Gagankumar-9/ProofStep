"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { fetchHealthStatus, type HealthStatus } from "@/lib/http/client";
import { ResponsibleAiModal } from "./ResponsibleAiModal";

export const OPEN_CUSTOM_INTAKE_EVENT = "proofstep:open-intake";
export const OPEN_RESPONSIBLE_AI_EVENT = "proofstep:open-responsible-ai";

function getEngineLabel(health: HealthStatus | null, loading: boolean): {
  label: string;
  dotColor: string;
} {
  if (loading) {
    return {
      label: "Checking Engine",
      dotColor: "bg-[var(--ink-muted)]",
    };
  }

  if (!health) {
    return {
      label: "Offline Engine Ready",
      dotColor: "bg-[var(--ink-muted)]",
    };
  }

  if (health.providerStatus.mode === "live") {
    const providerName =
      health.providerStatus.primaryProvider === "adaption"
        ? "Adaption"
        : "Gemini";
    return {
      label: `Live · ${providerName}`,
      dotColor: "bg-[var(--accent-primary)]",
    };
  }

  return {
    label: "Offline Reasoning Engine",
    dotColor: "bg-[var(--accent-warn)]",
  };
}

export function SiteHeader() {
  const pathname = usePathname();
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [responsibleOpen, setResponsibleOpen] = useState(false);

  useEffect(() => {
    function handleOpenResponsible() {
      setResponsibleOpen(true);
    }

    window.addEventListener(OPEN_RESPONSIBLE_AI_EVENT, handleOpenResponsible);
    return () => {
      window.removeEventListener(
        OPEN_RESPONSIBLE_AI_EVENT,
        handleOpenResponsible
      );
    };
  }, []);

  useEffect(() => {
    let active = true;
    fetchHealthStatus()
      .then((result) => {
        if (active) {
          setHealth(result);
          setLoading(false);
        }
      })
      .catch(() => {
        if (active) {
          setHealth(null);
          setLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, []);

  const engine = getEngineLabel(health, loading);
  const isHome = pathname === "/";

  function handleOpenIntakeClick() {
    window.dispatchEvent(new CustomEvent(OPEN_CUSTOM_INTAKE_EVENT));
  }

  return (
    <>
      <header className="sticky top-0 z-40 h-14 border-b border-[var(--border-hairline)] bg-[var(--bg-surface)]">
      <div className="mx-auto flex h-full max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
        <Link
          href="/"
          className="flex items-center gap-2.5 text-[var(--ink-primary)] transition-opacity hover:opacity-85"
        >
          <svg
            width="20"
            height="20"
            viewBox="0 0 20 20"
            fill="none"
            aria-hidden="true"
            className="shrink-0"
          >
            <rect
              x="1.5"
              y="1.5"
              width="17"
              height="17"
              rx="3"
              stroke="var(--accent-primary)"
              strokeWidth="1.5"
            />
            <path
              d="M5.5 13.5H9.5V9.5H13.5V6.5"
              stroke="var(--accent-primary)"
              strokeWidth="1.6"
              strokeLinecap="square"
            />
          </svg>
          <span className="font-serif text-xl font-medium tracking-tight">
            ProofStep
          </span>
        </Link>

        <nav
          aria-label="Primary navigation"
          className="flex min-w-0 items-center gap-2 sm:gap-5"
        >
          <Link
            href="/#library"
            className="hidden text-sm font-medium text-[var(--ink-secondary)] transition-colors hover:text-[var(--ink-primary)] md:inline-block"
          >
            Problem Library
          </Link>
          <Link
            href="/#methodology"
            className="hidden text-sm font-medium text-[var(--ink-secondary)] transition-colors hover:text-[var(--ink-primary)] md:inline-block"
          >
            Methodology
          </Link>
          <button
            type="button"
            onClick={() => setResponsibleOpen(true)}
            className="hidden text-sm font-medium text-[var(--ink-secondary)] transition-colors hover:text-[var(--ink-primary)] sm:inline-block cursor-pointer"
          >
            Responsible AI
          </button>

          {isHome ? (
            <button
              type="button"
              onClick={handleOpenIntakeClick}
              className="shrink-0 whitespace-nowrap rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-[11px] font-medium text-[var(--ink-primary)] transition-colors hover:border-[var(--accent-primary)] hover:text-[var(--accent-primary)] sm:px-3 sm:text-xs cursor-pointer"
            >
              Custom Problem
            </button>
          ) : (
            <Link
              href="/?intake=1"
              className="shrink-0 whitespace-nowrap rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-[11px] font-medium text-[var(--ink-primary)] transition-colors hover:border-[var(--accent-primary)] hover:text-[var(--accent-primary)] sm:px-3 sm:text-xs"
            >
              Custom Problem
            </Link>
          )}

          <div
            className="flex min-w-0 items-center gap-1.5 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-2 py-1 sm:gap-2 sm:px-2.5"
            title={engine.label}
          >
            <span
              className={`h-1.5 w-1.5 shrink-0 rounded-full ${engine.dotColor}`}
              aria-hidden="true"
            />
            <span className="max-w-[92px] truncate font-mono text-[10px] font-medium text-[var(--ink-secondary)] sm:max-w-none sm:text-[11px]">
              {engine.label}
            </span>
          </div>
        </nav>
      </div>
    </header>

      <ResponsibleAiModal
        isOpen={responsibleOpen}
        onClose={() => setResponsibleOpen(false)}
      />
    </>
  );
}
