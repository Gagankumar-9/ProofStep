"use client";

import { AlertTriangle, ArrowLeft, RotateCcw } from "lucide-react";
import Link from "next/link";
import { useEffect } from "react";

interface StudioErrorProps {
  error: Error & { digest?: string };
  reset: () => void;
}

export default function StudioError({ error, reset }: StudioErrorProps) {
  useEffect(() => {
    void error;
  }, [error]);

  return (
    <div className="mx-auto max-w-2xl px-4 py-16 sm:px-6">
      <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-8">
        <div className="flex items-center gap-2.5 text-[var(--accent-danger)]">
          <AlertTriangle className="h-5 w-5 shrink-0" aria-hidden="true" />
          <span className="font-mono text-xs font-semibold uppercase tracking-wider">
            Studio Session Error
          </span>
        </div>

        <h1 className="mt-3 font-serif text-2xl font-normal text-[var(--ink-primary)]">
          Unable to render this problem studio
        </h1>

        <p className="mt-2 text-sm leading-relaxed text-[var(--ink-secondary)]">
          A temporary issue interrupted the studio view. Retry loading this workspace or return to the problem library.
        </p>

        {error.digest ? (
          <p className="mt-3 font-mono text-[11px] text-[var(--ink-muted)]">
            Reference digest: {error.digest}
          </p>
        ) : null}

        <div className="mt-6 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={reset}
            className="inline-flex items-center gap-2 rounded-md bg-[var(--accent-primary)] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[var(--accent-primary-hover)] cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Retry Studio</span>
          </button>

          <Link
            href="/#library"
            className="inline-flex items-center gap-2 rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-4 py-2 text-xs font-medium text-[var(--ink-primary)] transition-colors hover:bg-[var(--bg-subtle)]"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Return to Problem Library</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
