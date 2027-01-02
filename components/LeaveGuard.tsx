"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, type ReactNode } from "react";
import { ConfirmDialog } from "./ConfirmButton";

/**
 * Work that is not saved yet: a link to another screen, the search box, "יציאה" and the back button open a ConfirmDialog
 * first, and nothing moves until `confirmLabel` is pressed. Closing or reloading the tab gets the browser's own question.
 * A link marked `data-leave-ok` is let through.
 * `onLeave` runs before moving on; when it throws, the person stays. `backTo` is where the back button leads.
 */
export function LeaveGuard({
  active,
  title,
  text,
  confirmLabel,
  onLeave,
  backTo,
}: {
  active: boolean;
  title: string;
  text: ReactNode;
  confirmLabel: string;
  onLeave?: () => Promise<void>;
  backTo?: string;
}) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const go = useRef<() => void>(() => {});
  const leaving = useRef(false);
  const on = useRef(active);
  const extraEntry = useRef(false);

  useEffect(() => {
    on.current = active;
    // The back button can't be stopped, so it gets an extra entry of this same screen to go back to.
    if (active && !extraEntry.current) {
      extraEntry.current = true;
      window.history.pushState(null, "", window.location.href);
    }
  }, [active]);

  useEffect(() => {
    const guarded = () => on.current && !leaving.current;
    const ask = (next: () => void) => {
      go.current = next;
      if (!dialog.current?.open) dialog.current?.showModal();
    };

    function onClick(e: MouseEvent) {
      if (!guarded() || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const link = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!link || (link.target && link.target !== "_self") || link.hasAttribute("download") || link.closest("[data-leave-ok]")) return;
      const url = new URL(link.href, window.location.href);
      if (url.origin !== window.location.origin || url.pathname === window.location.pathname) return;
      e.preventDefault();
      e.stopPropagation();
      ask(() => router.push(url.pathname + url.search + url.hash));
    }

    // The search box and "יציאה" are forms of the shell, outside <main>'s own forms.
    function onSubmit(e: SubmitEvent) {
      const form = e.target as HTMLFormElement;
      if (!guarded() || !form.matches('[role="search"], .menu-footer, .sheet-footer')) return;
      const button = e.submitter;
      e.preventDefault();
      e.stopPropagation();
      ask(() => form.requestSubmit(button));
    }

    function onPop() {
      if (!extraEntry.current || leaving.current) return;
      if (!on.current) {
        extraEntry.current = false;
        window.history.back();
        return;
      }
      window.history.pushState(null, "", window.location.href);
      ask(() => (backTo ? router.replace(backTo) : window.history.go(-2)));
    }

    const onUnload = (e: BeforeUnloadEvent) => {
      if (guarded()) e.preventDefault();
    };

    // Capture on window: before React, and so before <Link>, sees the click.
    window.addEventListener("click", onClick, true);
    window.addEventListener("submit", onSubmit, true);
    window.addEventListener("popstate", onPop);
    window.addEventListener("beforeunload", onUnload);
    return () => {
      window.removeEventListener("click", onClick, true);
      window.removeEventListener("submit", onSubmit, true);
      window.removeEventListener("popstate", onPop);
      window.removeEventListener("beforeunload", onUnload);
    };
  }, [router, backTo]);

  async function leave() {
    if (leaving.current) return;
    leaving.current = true;
    try {
      await onLeave?.();
    } catch {
      leaving.current = false;
      return;
    }
    go.current();
  }

  return <ConfirmDialog ref={dialog} title={title} text={text} confirmLabel={confirmLabel} onConfirm={leave} />;
}
