"use client";

import { useEffect, useState } from "react";
import type { IconName } from "@/lib/nav/menu";
import { Icon } from "./Icon";

/**
 * The tenant link's tab bar: the same bar as Tal's phone, for the page's own sections.
 * A tap scrolls to the section; the gold pill follows whichever section is on screen.
 */
export function SectionTabs({ tabs, label }: { tabs: readonly { id: string; label: string; icon: IconName }[]; label: string }) {
  const [active, setActive] = useState(tabs[0]?.id);

  useEffect(() => {
    const sections = tabs.map((t) => document.getElementById(t.id)).filter((el): el is HTMLElement => el !== null);
    const observer = new IntersectionObserver(
      (entries) => {
        // A short last section never reaches the middle of the screen: at the end of the page it is the one shown.
        // This also covers a tap that landed before the page's scripts were ready.
        const { scrollHeight, clientHeight, scrollTop } = document.documentElement;
        const last = sections.at(-1);
        if (last && scrollTop > 0 && scrollTop + clientHeight >= scrollHeight - 2) {
          setActive(last.id);
          return;
        }
        const seen = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (seen[0]) setActive(seen[0].target.id);
      },
      { rootMargin: "-30% 0px -50% 0px" },
    );
    for (const s of sections) observer.observe(s);
    return () => observer.disconnect();
  }, [tabs]);

  return (
    <nav className="tabbar-always" aria-label={label}>
      {tabs.map((t) => (
        <a
          key={t.id}
          href={`#${t.id}`}
          className="tab"
          aria-current={active === t.id ? "location" : undefined}
          data-current={active === t.id ? "" : undefined}
          onClick={() => setActive(t.id)}
        >
          {active === t.id ? <span className="nav-indicator" aria-hidden="true" /> : null}
          <span className="tab-icon">
            <Icon name={t.icon} />
          </span>
          <span className="nav-label">{t.label}</span>
        </a>
      ))}
    </nav>
  );
}
