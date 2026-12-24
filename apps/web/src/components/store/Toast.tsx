"use client";

import { useStore } from "@/lib/store-context";

/** Short confirmations and errors, read out by screen readers. */
export function Toast() {
  const { toast } = useStore();
  return (
    <div className="toast-region" role="status" aria-live="polite">
      {toast ? <p className="toast">{toast}</p> : null}
    </div>
  );
}
