"use client";

import { Button } from "@/components/ui/button";

export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <section className="space-y-4">
      <h1 className="text-3xl font-bold">Something went wrong</h1>
      <p>Please try again. If the problem continues, contact the store.</p>
      <Button type="button" onClick={reset}>
        Try again
      </Button>
    </section>
  );
}
