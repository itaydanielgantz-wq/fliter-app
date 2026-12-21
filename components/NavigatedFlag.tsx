"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

/**
 * Marks <html data-navigated> after the first move between screens. The cards' rise-in (.reveal) plays on
 * the first load only; switching tabs afterwards is a quick crossfade, so moving around never feels slow.
 */
export function NavigatedFlag() {
  const pathname = usePathname();
  const first = useRef(pathname);
  useEffect(() => {
    if (pathname !== first.current) document.documentElement.dataset.navigated = "";
  }, [pathname]);
  return null;
}
