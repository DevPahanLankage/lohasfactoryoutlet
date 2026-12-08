import Link from "next/link";
export function PageHeading({
  eyebrow = "Catalogue workspace",
  title,
  description,
  action,
}: {
  eyebrow?: string;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="mb-8 flex flex-wrap items-end justify-between gap-5">
      <div>
        <p className="mb-2 text-xs font-semibold uppercase tracking-[.16em] text-stone-600">
          {eyebrow}
        </p>
        <h1 className="text-3xl font-semibold tracking-tight md:text-4xl">{title}</h1>
        <p className="mt-3 max-w-2xl text-sm leading-relaxed text-stone-600">{description}</p>
      </div>
      {action}
    </div>
  );
}
export function StatusBadge({ status }: { status: string }) {
  return (
    <span
      className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${status === "active" || status === "Available" ? "bg-emerald-50 text-emerald-800" : status === "draft" || status === "Low stock" ? "bg-amber-50 text-amber-800" : "bg-stone-100 text-stone-600"}`}
    >
      {status === "active" ? "Published" : status.charAt(0).toUpperCase() + status.slice(1)}
    </span>
  );
}
export function EmptyState({
  title,
  description,
  href,
  label,
}: {
  title: string;
  description: string;
  href?: string;
  label?: string;
}) {
  return (
    <div className="rounded-xl border border-dashed border-stone-300 bg-white px-6 py-16 text-center">
      <span className="mx-auto mb-5 grid size-12 place-items-center rounded-full bg-stone-100 text-2xl text-stone-400">
        +
      </span>
      <h2 className="text-lg font-semibold">{title}</h2>
      <p className="mx-auto mb-6 mt-2 max-w-md text-sm text-stone-500">{description}</p>
      {href && (
        <Link className="admin-button inline-flex" href={href}>
          {label}
        </Link>
      )}
    </div>
  );
}
export function Pagination({
  total,
  page,
  perPage,
  base,
  query = {},
}: {
  total: number;
  page: number;
  perPage: number;
  base: string;
  query?: Record<string, string | undefined>;
}) {
  const pages = Math.max(1, Math.ceil(total / perPage));
  const url = (p: number) =>
    `${base}?${new URLSearchParams(Object.entries({ ...query, page: String(p) }).filter((v): v is [string, string] => typeof v[1] === "string"))}`;
  return (
    <div className="mt-5 flex flex-wrap items-center justify-between gap-4 text-sm text-stone-500">
      <p>
        {total} {total === 1 ? "record" : "records"} · Page {page} of {pages}
      </p>
      <div className="flex gap-4">
        {page > 1 && (
          <Link href={url(page - 1)} className="underline">
            Previous
          </Link>
        )}
        {page < pages && (
          <Link href={url(page + 1)} className="underline">
            Next
          </Link>
        )}
      </div>
    </div>
  );
}
