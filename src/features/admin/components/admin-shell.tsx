"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { signOut } from "@/features/auth/server/actions";

const navigation = [
  [
    "Overview",
    "/admin",
    "M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z",
  ],
  [
    "Products",
    "/admin/products",
    "M4 7l8-4 8 4v10l-8 4-8-4z M4 7l8 4 8-4 M12 11v10",
  ],
  ["Categories", "/admin/categories", "M3 6h7l2 2h9v12H3z"],
  ["Brands", "/admin/brands", "M3 3h8l10 10-8 8L3 11z M7 7h.01"],
  ["Inventory", "/admin/inventory", "M4 4h16v16H4z M4 10h16 M10 4v16"],
  ["Orders", "/admin/orders", "M6 3h12v18l-3-2-3 2-3-2-3 2z M9 8h6 M9 12h6"],
  [
    "Promotions",
    "/admin/promotions",
    "M5 19L19 5 M7 5a2 2 0 1 0 0 .1 M17 15a2 2 0 1 0 0 .1",
  ],
  ["Homepage", "/admin/homepage", "M3 3h18v18H3z M3 9h18 M9 9v12"],
  ["Banners", "/admin/banners", "M3 4h18v16H3z M3 15l5-5 5 5 3-3 5 5"],
  ["Store settings", "/admin/settings", "M4 7h16 M4 17h16 M8 4v6 M16 14v6"],
] as const;
export function AdminShell({
  children,
  email,
}: {
  children: React.ReactNode;
  email: string;
}) {
  const pathname = usePathname(),
    [open, setOpen] = useState(false);
  const current =
    navigation.find(([, href]) =>
      href === "/admin" ? pathname === href : pathname.startsWith(href),
    )?.[0] ?? "Catalogue";
  return (
    <div className="admin-app min-h-screen bg-[#f6f5f1] text-[#292a28]">
      <button
        className="fixed right-5 top-5 z-40 rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm lg:hidden"
        aria-expanded={open}
        aria-controls="admin-sidebar"
        onClick={() => setOpen(!open)}
      >
        {open ? "Close menu" : "Menu"}
      </button>
      {open && (
        <button
          aria-label="Close navigation"
          className="fixed inset-0 z-20 bg-black/35 lg:hidden"
          onClick={() => setOpen(false)}
        />
      )}
      <aside
        id="admin-sidebar"
        className={`${open ? "flex" : "hidden lg:flex"} fixed inset-y-0 left-0 z-30 w-60 flex-col overflow-y-auto border-r border-stone-200 bg-[#202923] text-white `}
      >
        <Link
          href="/admin"
          className="flex items-center gap-3 px-7 pb-9 pt-8"
          onClick={() => setOpen(false)}
        >
          <span className="grid size-10 place-items-center rounded-lg border border-white/30 font-serif text-2xl">
            L
          </span>
          <span>
            <span className="block text-xl font-semibold tracking-[.18em]">
              LOHAS
            </span>
            <span className="text-xs tracking-wide text-stone-300">
              FACTORY OUTLET
            </span>
          </span>
        </Link>
        <p className="px-7 pb-3 text-xs font-semibold uppercase tracking-widest text-stone-400">
          Workspace
        </p>
        <nav aria-label="Administration" className="space-y-1 px-3">
          {navigation.map(([label, href, path]) => {
            const active =
              href === "/admin" ? pathname === href : pathname.startsWith(href);
            return (
              <Link
                key={href}
                href={href}
                aria-current={active ? "page" : undefined}
                onClick={() => setOpen(false)}
                className={`flex items-center gap-3 rounded-lg px-4 py-3 text-sm transition-colors ${active ? "bg-[#e8eddf] font-semibold text-[#26352b]" : "text-stone-300 hover:bg-white/10 hover:text-white"}`}
              >
                <svg
                  aria-hidden="true"
                  width="19"
                  height="19"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d={path} />
                </svg>
                {label}
              </Link>
            );
          })}
        </nav>
        <div className="mt-auto border-t border-white/10 px-6 py-5">
          <p className="mb-1 text-sm font-medium">Store administrator</p>
          <p className="truncate text-xs text-stone-400" title={email}>
            {email}
          </p>
          <form action={signOut} className="mt-4">
            <button className="text-sm text-stone-300 underline underline-offset-4 hover:text-white">
              Sign out
            </button>
          </form>
        </div>
      </aside>
      <div className="lg:pl-60">
        <header className="flex h-20 items-center justify-between border-b border-stone-200 bg-white px-6 lg:px-10">
          <div className="flex items-center gap-3 text-sm">
            <span className="text-stone-500">Administration</span>
            <span className="text-stone-300">/</span>
            <span className="font-medium">{current}</span>
          </div>
          <span className="mr-20 hidden text-xs font-medium uppercase tracking-widest text-stone-500 sm:block lg:mr-0">
            Kadawatha · LKR
          </span>
        </header>
        <main id="main" className="mx-auto max-w-[1500px] p-5 md:p-8 lg:p-10">
          {children}
        </main>
        <footer className="px-8 pb-7 text-xs text-stone-600">
          LOHAS Factory Outlet · Store administration
        </footer>
      </div>
    </div>
  );
}
