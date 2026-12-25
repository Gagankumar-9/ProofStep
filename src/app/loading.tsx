export default function HomeLoading() {
  return (
    <div className="mx-auto max-w-6xl space-y-8 px-4 py-10 sm:px-6">
      <div className="grid gap-8 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-7">
          <div className="h-3.5 w-48 animate-pulse rounded bg-[var(--bg-subtle)]" />
          <div className="h-10 w-11/12 animate-pulse rounded bg-[var(--bg-subtle)]" />
          <div className="h-16 w-4/5 animate-pulse rounded bg-[var(--bg-subtle)]" />
        </div>
        <div className="space-y-3 lg:col-span-5">
          <div className="h-44 w-full animate-pulse rounded-md border border-[var(--border-hairline)] bg-[var(--bg-subtle)]" />
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        {[1, 2, 3, 4].map((item) => (
          <div
            key={item}
            className="h-40 animate-pulse rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5"
          />
        ))}
      </div>
    </div>
  );
}
