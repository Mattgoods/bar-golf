"use client";

import { useEffect, useLayoutEffect, useRef } from "react";
import type { LensHandle } from "./TabBar.tsx";

/** Touches that start here never become a tab swipe. */
const IGNORE =
  ".tabbar, .scroll-x, .holes-picker, .pill-row, .chips, .photo-grid, .stepper, input, textarea, select, .lightbox, .sheet-layer, [data-no-swipe]";

const reduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const rubber = (d: number) => Math.sign(d) * (1 - 1 / ((Math.abs(d) * 0.55) / 160 + 1)) * 160;

/**
 * Horizontal swipe on the page content moves to the next or previous page (phone widths only).
 * The page follows the finger; past the ends it rubber-bands. `lensIndexOf` maps a page to its tab.
 */
export function useSwipeTabs({
  target,
  pages,
  current,
  go,
  lens,
  lensIndexOf,
}: {
  target: React.RefObject<HTMLElement | null>;
  pages: string[];
  current: string;
  go: (page: string) => void;
  lens: React.RefObject<LensHandle | null>;
  lensIndexOf: (page: string) => number;
}) {
  const live = useRef({ pages, current, go, lensIndexOf });
  live.current = { pages, current, go, lensIndexOf };
  const entering = useRef<1 | -1 | 0>(0);

  useEffect(() => {
    const el = target.current;
    if (!el) return;
    let state: "idle" | "pending" | "swipe" | "scroll" = "idle";
    let sx = 0, sy = 0, dx = 0, tx = 0, lastX = 0, lastT = 0, v = 0, raf = 0;

    const reset = () => {
      tx = 0;
      el.style.transform = "";
      el.style.opacity = "";
    };

    const start = (e: TouchEvent) => {
      state = "idle";
      if (e.touches.length !== 1 || window.innerWidth >= 900) return;
      if ((e.target as Element).closest?.(IGNORE) || document.body.classList.contains("sheet-open")) return;
      cancelAnimationFrame(raf);
      reset();
      const t = e.touches[0];
      sx = lastX = t.clientX;
      sy = t.clientY;
      dx = 0;
      v = 0;
      lastT = performance.now();
      state = "pending";
    };

    const move = (e: TouchEvent) => {
      if (state !== "pending" && state !== "swipe") return;
      const t = e.touches[0];
      const ddx = t.clientX - sx;
      const ddy = t.clientY - sy;
      if (state === "pending") {
        if (Math.abs(ddx) >= 14 && Math.abs(ddx) > 1.3 * Math.abs(ddy)) state = "swipe";
        else if (Math.abs(ddy) > 10) {
          state = "scroll";
          return;
        } else return;
      }
      e.preventDefault();
      const now = performance.now();
      v = 0.7 * ((t.clientX - lastX) / Math.max(1, now - lastT)) + 0.3 * v;
      lastX = t.clientX;
      lastT = now;
      dx = ddx;
      if (reduced()) return;
      const { pages, current, lensIndexOf } = live.current;
      const i = pages.indexOf(current);
      const to = i + (dx < 0 ? 1 : -1);
      if (to < 0 || to >= pages.length) {
        tx = rubber(dx);
        el.style.transform = `translateX(${tx}px)`;
        return;
      }
      tx = dx * 0.9;
      el.style.transform = `translateX(${tx}px)`;
      el.style.opacity = String(1 - Math.min(0.5, Math.abs(dx) / 700));
      const from = lensIndexOf(current);
      const toLens = lensIndexOf(pages[to]);
      if (toLens !== from) lens.current?.lean(toLens, Math.min(1, (Math.abs(dx) / window.innerWidth) * 1.4));
    };

    const springBack = () => {
      // critically damped spring from the release position and speed: no bounce
      const w = 22; // rad/s
      const x0 = tx;
      const v0 = v * 1000;
      const t0 = performance.now();
      const step = () => {
        const t = (performance.now() - t0) / 1000;
        const x = (x0 + (v0 + w * x0) * t) * Math.exp(-w * t);
        if (Math.abs(x) < 0.5 && t > 0.05) {
          reset();
          return;
        }
        el.style.transform = `translateX(${x}px)`;
        el.style.opacity = String(1 - Math.min(0.5, Math.abs(x) / 630));
        raf = requestAnimationFrame(step);
      };
      raf = requestAnimationFrame(step);
    };

    const end = () => {
      if (state !== "swipe") {
        state = "idle";
        return;
      }
      state = "idle";
      const { pages, current, go } = live.current;
      const i = pages.indexOf(current);
      const dir = dx < 0 ? 1 : -1;
      const to = i + dir;
      const W = window.innerWidth;
      const commit = to >= 0 && to < pages.length && (Math.abs(dx) > 0.22 * W || (Math.abs(v) > 0.45 && Math.abs(dx) > 40));
      if (commit) {
        entering.current = dir as 1 | -1;
        reset();
        go(pages[to]);
      } else {
        lens.current?.settle();
        if (reduced()) reset();
        else springBack();
      }
    };

    el.addEventListener("touchstart", start, { passive: true });
    el.addEventListener("touchmove", move, { passive: false });
    el.addEventListener("touchend", end);
    el.addEventListener("touchcancel", end);
    return () => {
      cancelAnimationFrame(raf);
      el.removeEventListener("touchstart", start);
      el.removeEventListener("touchmove", move);
      el.removeEventListener("touchend", end);
      el.removeEventListener("touchcancel", end);
    };
  }, [target, lens]);

  // The page we swiped to slides in from the side it came from.
  useLayoutEffect(() => {
    const dir = entering.current;
    entering.current = 0;
    const el = target.current;
    if (!dir || !el || reduced()) return;
    el.animate([{ transform: `translateX(${dir * 32}%)` }, { transform: "none" }], {
      duration: 460,
      easing: "cubic-bezier(.22, .9, .25, 1)",
    });
    el.animate([{ opacity: 0.35 }, { opacity: 1 }], { duration: 320, easing: "ease-out" });
  }, [current, target]);
}
