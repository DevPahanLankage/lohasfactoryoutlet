"use client";
import { useEffect, useRef } from "react";

export function FilterDisclosure({ children }: { children: React.ReactNode }) {
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const media = window.matchMedia("(min-width: 801px)");
    const update = () => {
      if (ref.current) ref.current.open = media.matches;
    };
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  return (
    <details ref={ref} className="catalogue-filters" open>
      <summary>
        Refine your edit <span aria-hidden="true">+</span>
      </summary>
      {children}
    </details>
  );
}
