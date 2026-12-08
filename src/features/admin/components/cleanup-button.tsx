"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { retryImageCleanup } from "../server/actions";
export function CleanupButton() {
  const [pending, start] = useTransition(),
    [message, setMessage] = useState("");
  const router = useRouter();
  return (
    <div>
      <button
        className="admin-button admin-secondary"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const result = await retryImageCleanup();
            setMessage(
              result.ok
                ? result.data.pending
                  ? "Some files are waiting or need another retry. Unused uploads wait 15 minutes before removal."
                  : "Cleanup completed."
                : result.error.message,
            );
            router.refresh();
          })
        }
      >
        {pending ? "Cleaning…" : "Retry file cleanup"}
      </button>
      <p role="status" className="mt-2 text-sm text-stone-500">
        {message}
      </p>
    </div>
  );
}
