"use client";

import dynamic from "next/dynamic";
import { useLayoutEffect, useRef, useSyncExternalStore } from "react";
import type { GlassOptics } from "./liquid-glass/glass-layer";

/** The drawing code is large: it loads after the page, and until it draws the CSS glass (app/glass.css) shows. */
const GlassLayer = dynamic(() => import("./liquid-glass/glass-layer"), { ssr: false });

/**
 * - `card`: milky glass that never moves (cards, the menu, the phone's tab bar)
 * - `frame`: the big sheet around the whole app, desktop only
 * - `action`: a lime button. `soft`: a gray button. Both swell under the pointer and give when pressed.
 */
export type GlassKind = "card" | "frame" | "action" | "soft";

const FRAME: GlassOptics = {
  bendMode: "radial",
  borderColor: "#ffffff",
  borderAlpha: 0.55,
  borderWidth: 0.95,
  outlineColor: "#000000",
  outlineAlpha: 0.08,
  outlineWidth: 0.1,
  saturation: 1.5,
  refraction: 1.5,
  bendDepth: 0.7,
  bendCurve: 12,
  dispersion: 0,
  light: 0.5,
  cursorLight: false,
  shadow: 0,
  dark: { tint: 0.34, tintColor: "#26272a" },
};
const ACTION: GlassOptics = { inner: 0.25, bevel: 0.7 };
const MILKY = { amount: 0.5, adaptive: false };

const DESKTOP = "(min-width: 1024px)";
const onDesktopChange = (changed: () => void) => {
  const query = window.matchMedia(DESKTOP);
  query.addEventListener("change", changed);
  return () => query.removeEventListener("change", changed);
};

let fast: boolean | undefined;
/** Whether a graphics card draws WebGL2 here. Without one every frame falls on the processor and scrolling stutters. */
function drawsFast(): boolean {
  if (fast === undefined) {
    const gl = document.createElement("canvas").getContext("webgl2", { failIfMajorPerformanceCaveat: true });
    // Chrome does not count its own software drawing as a caveat, so it is told by name.
    const named = gl?.getExtension("WEBGL_debug_renderer_info");
    const card = gl ? String(gl.getParameter(named ? named.UNMASKED_RENDERER_WEBGL : gl.RENDERER)) : "";
    fast = gl !== null && !/swiftshader|llvmpipe|basic render/i.test(card);
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
  }
  return fast;
}
const never = () => () => {};

/**
 * Liquid glass (Itay, 28.12.2026) for the element around it: put it as that element's FIRST child.
 * Without a graphics card that draws WebGL2 nothing is drawn and the CSS look stays. See DESIGN.md "Glass".
 */
export function Glass({ kind = "card" }: { kind?: GlassKind }) {
  const mark = useRef<HTMLElement>(null);
  const desktop = useSyncExternalStore(onDesktopChange, () => window.matchMedia(DESKTOP).matches, () => false);
  const able = useSyncExternalStore(never, drawsFast, () => false);
  const on = able && (kind !== "frame" || desktop);

  // The library finds its element by this attribute. A layout effect, so it is there before the glass starts.
  useLayoutEffect(() => {
    const host = mark.current?.parentElement;
    if (!host || !on) return;
    host.setAttribute("data-glass-host", "");
    return () => host.removeAttribute("data-glass-host");
  }, [on]);

  return (
    <>
      {!on ? null : kind === "action" ? (
        <GlassLayer material="tinted" optics={ACTION} />
      ) : kind === "soft" ? (
        <GlassLayer surface="hybrid" />
      ) : kind === "frame" ? (
        <GlassLayer surface="liquid" swell={false} tint={0.4} blur={5} optics={FRAME} />
      ) : (
        <GlassLayer surface="frosted" swell={false} look={MILKY} />
      )}
      <i ref={mark} hidden />
    </>
  );
}
