"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Glass } from "./Glass";
import { useEffect, useState } from "react";

const EVERY_MS = 30_000;

/**
 * Keeps the open screen up to date (what Tal changes on his phone shows on Li's computer) and shows a small notice
 * when something new joins the user's own alerts. The refresh keeps typed text; it still waits while a field is in use.
 */
export function LiveRefresh({ ids, href, message }: { ids: string[] | null; href: string; message: string }) {
  const router = useRouter();
  const [seen, setSeen] = useState(ids);
  const [shown, setShown] = useState(false);
  // Adjusting state during render when the prop changes, as React recommends, not in an effect.
  if (ids !== null && ids.join() !== seen?.join()) {
    setSeen(ids);
    if (seen !== null && ids.some((id) => !seen.includes(id))) setShown(true);
    else if (ids.length === 0) setShown(false);
  }

  useEffect(() => {
    const refresh = () => {
      const typing = document.activeElement?.matches("input, textarea, select") ?? false;
      if (document.visibilityState === "visible" && !typing) router.refresh();
    };
    const timer = window.setInterval(refresh, EVERY_MS);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [router]);

  return (
    <div role="status" className="alert-toast-wrap">
      {shown ? (
        <div className="alert-toast">
          <span className="status status-attention">{message}</span>
          <Link className="btn btn-primary btn-sm" href={href} onClick={() => setShown(false)}>
            <Glass kind="action" />
            לרשימה
          </Link>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setShown(false)}>
            <Glass kind="soft" />
            סגירה
          </button>
        </div>
      ) : null}
    </div>
  );
}
