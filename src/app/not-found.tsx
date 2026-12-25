import { ArrowLeft } from "lucide-react";
import Link from "next/link";

export default function NotFoundPage() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-16 sm:px-6">
      <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-8">
        <p className="font-mono text-xs uppercase tracking-widest text-[var(--accent-warn)]">
          404 · Not Found
        </p>
        <h1 className="mt-2 font-serif text-3xl font-normal text-[var(--ink-primary)]">
          Requested reasoning studio was not found.
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-[var(--ink-secondary)]">
          The problem slug does not match an entry in the curated algorithmic
          bank or local custom intake session.
        </p>
        <div className="mt-6">
          <Link
            href="/"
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
