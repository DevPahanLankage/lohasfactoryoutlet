"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { StoreContext } from "../contracts";
import { Icon } from "./icons";
import { CartIndicator } from "@/features/commerce/components/cart-indicator";

export function StoreHeader({
  categories,
}: {
  categories: StoreContext["categories"];
}) {
  const [menu, setMenu] = useState(false),
    [search, setSearch] = useState(false),
    path = usePathname();
  const menuButton = useRef<HTMLButtonElement>(null),
    searchButton = useRef<HTMLButtonElement>(null),
    searchInput = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (search) searchInput.current?.focus();
  }, [search]);
  const nav = [
    { name: "All pieces", href: "/shop" },
    ...categories
      .filter((c) => !c.parent_id)
      .map((c) => ({ name: c.name, href: `/categories/${c.slug}` })),
    { name: "Brands", href: "/brands" },
    { name: "About", href: "/about" },
    { name: "Contact", href: "/contact" },
  ];
  function close() {
    setMenu(false);
    setSearch(false);
  }
  return (
    <header
      className="store-header"
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          close();
          (search ? searchButton : menuButton).current?.focus();
        }
      }}
    >
      <div className="store-topline">
        <span>KADAWATHA, SRI LANKA</span>
        <Link href="/contact">
          A little closer to your next favourite{" "}
          <span aria-hidden="true">↗</span>
        </Link>
      </div>
      <div className="store-masthead store-container">
        <button
          ref={menuButton}
          className="store-icon mobile-menu-toggle"
          aria-label={menu ? "Close menu" : "Open menu"}
          aria-expanded={menu}
          aria-controls="store-navigation"
          onClick={() => {
            setMenu(!menu);
            setSearch(false);
          }}
        >
          <Icon name={menu ? "close" : "menu"} />
        </button>
        <Link
          href="/"
          className="store-wordmark"
          aria-label="LOHAS Factory Outlet home"
          onClick={close}
        >
          <span>
            LOHAS<span className="wordmark-dot">.</span>
          </span>
          <small>FACTORY OUTLET</small>
        </Link>
        <nav
          id="store-navigation"
          aria-label="Store navigation"
          className={`store-navigation ${menu ? "is-open" : ""}`}
        >
          {nav.map((n) => (
            <Link
              key={n.href}
              href={n.href}
              aria-current={path === n.href ? "page" : undefined}
              onClick={close}
            >
              {n.name}
            </Link>
          ))}
        </nav>
        <div className="store-tools">
          <button
            ref={searchButton}
            className="store-icon"
            aria-label={search ? "Close search" : "Open search"}
            aria-expanded={search}
            aria-controls="store-search"
            onClick={() => {
              setSearch(!search);
              setMenu(false);
            }}
          >
            <Icon name={search ? "close" : "search"} />
          </button>
          <Link
            className="store-icon account-link"
            href="/account"
            aria-label="Your account"
          >
            <Icon name="person" />
          </Link>
          <Link
            className="store-icon"
            href="/cart"
            aria-label="Shopping bag"
            onClick={close}
          >
            <Icon name="bag" />
            <CartIndicator />
          </Link>
        </div>
      </div>
      {search && (
        <form
          id="store-search"
          className="store-search store-container"
          action="/search"
        >
          <label htmlFor="header-search" className="sr-only">
            Search the catalogue
          </label>
          <input
            ref={searchInput}
            id="header-search"
            name="search"
            placeholder="Search pieces, brands, inspiration…"
            maxLength={120}
          />
          <button className="store-button">
            Search <Icon name="arrow" />
          </button>
        </form>
      )}
    </header>
  );
}
