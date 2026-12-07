"use client";

import { useCallback, useEffect, useLayoutEffect, useRef } from "react";

export interface PillItem {
  key: string;
  label: React.ReactNode;
  ariaLabel?: string;
  className?: string;
}

/**
 * A sideways-scrolling row of choices with one gold pill that slides to the active item.
 * The pill is a gold layer clipped to the active item's box (clip-path only, so it never relayouts),
 * and it is positioned imperatively so live re-renders never restart a slide.
 */
export function PillRow({
  items,
  active,
  onPick,
  label,
  className = "",
  round = false,
}: {
  items: PillItem[];
  active: string;
  onPick: (key: string) => void;
  label: string;
  className?: string;
  round?: boolean;
}) {
  const rowRef = useRef<HTMLDivElement>(null);
  const first = useRef(true);

  const place = useCallback((animate: boolean) => {
    const row = rowRef.current;
    if (!row) return;
    const btn = row.querySelector<HTMLElement>(`[data-key="${CSS.escape(active)}"]`);
    if (!btn) return;
    const left = btn.offsetLeft;
    const right = row.scrollWidth - (btn.offsetLeft + btn.offsetWidth);
    row.classList.toggle("pill-instant", !animate);
    row.style.setProperty("--sw", `${row.scrollWidth}px`);
    row.style.setProperty("--pl", `${left}px`);
    row.style.setProperty("--pr", `${right}px`);
    row.style.setProperty("--pt", `${btn.offsetTop}px`);
    row.style.setProperty("--pb", `${row.scrollHeight - btn.offsetTop - btn.offsetHeight}px`);
    // keep the active item in view, with a little room for the edge fade
    const pad = 32;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (left - row.scrollLeft < pad || left + btn.offsetWidth - row.scrollLeft > row.clientWidth - pad) {
      row.scrollTo({ left: Math.max(0, left - row.clientWidth / 2 + btn.offsetWidth / 2), behavior: animate && !reduce ? "smooth" : "auto" });
    }
  }, [active]);

  const placeRef = useRef(place);
  placeRef.current = place;

  useLayoutEffect(() => {
    place(!first.current);
    first.current = false;
  }, [place]);

  // edge fade + re-place on resize (fonts loading, rotation)
  useEffect(() => {
    const row = rowRef.current;
    if (!row) return;
    const update = () => {
      const max = row.scrollWidth - row.clientWidth;
      row.style.setProperty("--fl", row.scrollLeft > 2 ? "28px" : "0px");
      row.style.setProperty("--fr", max - row.scrollLeft > 2 ? "28px" : "0px");
    };
    update();
    row.addEventListener("scroll", update, { passive: true });
    const ro = new ResizeObserver(() => (update(), placeRef.current(false)));
    ro.observe(row);
    return () => (row.removeEventListener("scroll", update), ro.disconnect());
  }, []);

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    const i = items.findIndex((x) => x.key === active);
    const n = items[i + (e.key === "ArrowRight" ? 1 : -1)];
    if (!n) return;
    e.preventDefault();
    onPick(n.key);
    rowRef.current?.querySelector<HTMLElement>(`[data-key="${CSS.escape(n.key)}"]`)?.focus();
  };

  return (
    <div ref={rowRef} className={`pill-row edge-fade ${round ? "round" : ""} ${className}`} role="group" aria-label={label} onKeyDown={onKey}>
      <span className="pill-slider" aria-hidden="true" />
      {items.map((it) => {
        const on = it.key === active;
        return (
          <button
            key={it.key}
            type="button"
            data-key={it.key}
            className={`pill-item ${on ? "on" : ""} ${it.className ?? ""}`}
            aria-pressed={on}
            aria-label={it.ariaLabel}
            onClick={() => onPick(it.key)}
          >
            {it.label}
          </button>
        );
      })}
    </div>
  );
}
