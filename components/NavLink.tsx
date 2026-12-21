"use client";

import Link, { useLinkStatus } from "next/link";
import { ViewTransition, type ReactNode } from "react";

/**
 * A menu or tab link. The gold "you are here" fill is its own element with one shared view-transition name,
 * so when the screen changes it glides from the old tab to the new one instead of jumping.
 * While the next screen loads, the pressed link shows a soft gold tint at once (pages are dynamic, so
 * Li and Tal see that the tap registered).
 */
export function NavLink({
  href,
  current,
  indicator,
  className,
  describedBy,
  children,
}: {
  href: string;
  current: boolean;
  /** Shared-element name for the active fill: "menu-active" (desktop) or "tab-active" (phone). */
  indicator: string;
  className: string;
  describedBy?: string;
  children: ReactNode;
}) {
  return (
    <Link href={href} className={className} aria-current={current ? "page" : undefined} aria-describedby={describedBy}>
      {current ? (
        <ViewTransition name={indicator} share="nav-glide" default="none">
          <span className="nav-indicator" aria-hidden="true" />
        </ViewTransition>
      ) : null}
      <PendingHint />
      {children}
    </Link>
  );
}

function PendingHint() {
  const { pending } = useLinkStatus();
  return <span className="nav-pending" data-pending={pending ? "" : undefined} aria-hidden="true" />;
}
