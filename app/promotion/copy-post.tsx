"use client";

import { Glass } from "@/components/Glass";
import { useState } from "react";

/** "העתקה": puts the post's text on the clipboard. Posting it is done by hand, in Facebook or LinkedIn. */
export function CopyPost({ text, title, label = "העתקה" }: { text: string; title: string; label?: string }) {
  const [result, setResult] = useState<"copied" | "failed" | null>(null);
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setResult("copied");
    } catch {
      setResult("failed");
    }
  }
  return (
    <div className="btn-row" style={{ alignItems: "center" }}>
      <button type="button" className="btn btn-primary" onClick={copy} aria-label={`${label}: ${title}`}>
        <Glass kind="action" />
        {label}
      </button>
      <span className="muted" role="status">
        {result === "copied" ? "הטקסט הועתק." : result === "failed" ? "לא הצלחנו להעתיק. סמנו את הטקסט והעתיקו אותו." : ""}
      </span>
    </div>
  );
}
