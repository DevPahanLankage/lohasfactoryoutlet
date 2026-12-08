"use client";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { commerceFetch } from "./client-api";
import type { Cart } from "../contracts";
export function CartIndicator() {
  const [count, setCount] = useState(0),
    path = usePathname();
  useEffect(() => {
    let active = true;
    const refresh = () => {
      void commerceFetch<{ cart: Cart | null }>("/api/commerce/cart")
        .then((r) => {
          if (active) setCount(r.cart?.count ?? 0);
        })
        .catch(() => {});
    };
    refresh();
    window.addEventListener("lohas-bag-changed", refresh);
    return () => {
      active = false;
      window.removeEventListener("lohas-bag-changed", refresh);
    };
  }, [path]);
  return count ? (
    <span className="bag-count" aria-label={`${count} items in your bag`}>
      {count > 99 ? "99+" : count}
    </span>
  ) : null;
}
