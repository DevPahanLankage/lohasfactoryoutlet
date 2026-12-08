"use client";
import Link from "next/link";
export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <section className="store-container store-page store-empty">
      <p className="store-eyebrow">A brief pause</p>
      <h1>We couldn’t load this edit.</h1>
      <p>Please try again in a moment, or contact our Kadawatha store.</p>
      <button className="store-button" onClick={reset}>
        Try again
      </button>
      <Link className="store-text-link" href="/contact">
        Contact LOHAS ↗
      </Link>
    </section>
  );
}
