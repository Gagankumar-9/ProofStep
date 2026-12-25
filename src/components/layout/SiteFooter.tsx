"use client";

import Link from "next/link";
import { OPEN_RESPONSIBLE_AI_EVENT } from "./SiteHeader";

export function SiteFooter() {
  function handleOpenResponsibleModal() {
    window.dispatchEvent(new CustomEvent(OPEN_RESPONSIBLE_AI_EVENT));
  }

  return (
    <footer className="border-t border-[var(--border-hairline)] bg-[var(--bg-surface)]">
      <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-5 text-xs text-[var(--ink-muted)] sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <p className="font-sans">
          First-principles algorithmic coaching. Zero solution spoilers before mastery.
        </p>
        <div className="flex flex-wrap items-center gap-5 font-medium">
          <Link
            href="/#library"
            className="text-[var(--ink-secondary)] transition-colors hover:text-[var(--ink-primary)]"
          >
            Problem Library
          </Link>
          <Link
            href="/#methodology"
            className="text-[var(--ink-secondary)] transition-colors hover:text-[var(--ink-primary)]"
          >
            Methodology
          </Link>
          <button
            type="button"
            onClick={handleOpenResponsibleModal}
            className="text-[var(--ink-secondary)] transition-colors hover:text-[var(--ink-primary)] cursor-pointer"
          >
            Responsible AI &amp; Privacy
          </button>
        </div>
      </div>
    </footer>
  );
}
