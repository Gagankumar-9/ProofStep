export default function StudioLoading() {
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
