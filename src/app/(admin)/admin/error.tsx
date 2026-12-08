"use client";
export default function AdminError({ reset }: { reset: () => void }) {
  return (
    <section className="admin-card max-w-xl space-y-4">
      <h1 className="text-xl font-semibold">We couldn’t load this workspace</h1>
      <p className="text-sm text-stone-500">
        Try again. If this continues, check your administrator membership and
        catalogue migration.
      </p>
      <button onClick={reset} className="admin-button">
        Try again
      </button>
    </section>
  );
}
