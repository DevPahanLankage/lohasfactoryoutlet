export default function Loading() {
  return (
    <div
      role="status"
      aria-label="Loading administration"
      className="animate-pulse space-y-6"
    >
      <div className="h-10 w-60 rounded bg-stone-200" />
      <div className="grid gap-5 md:grid-cols-3">
        {[0, 1, 2].map((id) => (
          <div key={id} className="h-32 rounded-xl bg-white" />
        ))}
      </div>
      <div className="h-72 rounded-xl bg-white" />
      <span className="sr-only">Loading…</span>
    </div>
  );
}
