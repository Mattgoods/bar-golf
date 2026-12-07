"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

const reduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const css = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const ms = (name: string) => parseFloat(css(name)) || 0;
const stop = (...els: (HTMLElement | null)[]) => els.forEach((el) => el?.getAnimations().forEach((a) => a.cancel()));

/**
 * Bottom sheet on phones (centered dialog on wide screens).
 * Rises in over --dur-sheet-in, drops out faster over --dur-sheet-out, stays mounted until the exit ends.
 * Esc, the backdrop, and dragging it down (phones) close it; focus is trapped inside and returns to the opener.
 */
export function Sheet({
  open,
  onClose,
  title,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
}) {
  const [mounted, setMounted] = useState(open);
  const panel = useRef<HTMLDivElement>(null);
  const scrim = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  if (open && !mounted) setMounted(true);

  // enter
  useLayoutEffect(() => {
    if (!open || !mounted) return;
    opener.current = document.activeElement as HTMLElement | null;
    document.body.classList.add("sheet-open");
    stop(scrim.current, panel.current);
    const still = reduced();
    const dur = still ? 0 : ms("--dur-sheet-in");
    scrim.current?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: still ? 0 : 220, easing: css("--ease-out") });
    panel.current?.animate(
      [
        { transform: "translateY(40px)", opacity: 0.4 },
        { transform: "none", opacity: 1 },
      ],
      { duration: dur, easing: css("--ease-out") },
    );
    panel.current?.querySelector<HTMLElement>("button, a, [tabindex]")?.focus({ preventScroll: true });
  }, [open, mounted]);

  // exit
  useEffect(() => {
    if (open || !mounted) return;
    stop(scrim.current, panel.current);
    const still = reduced();
    const dur = still ? 0 : ms("--dur-sheet-out");
    const ease = css("--ease-exit");
    const from = panel.current?.style.transform || "none";
    const fromScrim = scrim.current?.style.opacity || "1";
    if (scrim.current) scrim.current.style.opacity = "";
    scrim.current?.getAnimations().forEach((x) => x.cancel());
    scrim.current?.animate([{ opacity: fromScrim }, { opacity: 0 }], { duration: dur, easing: ease, fill: "forwards" });
    const a = panel.current?.animate(
      [
        { transform: from, opacity: 1 },
        { transform: "translateY(100%)", opacity: 0 },
      ],
      { duration: dur, easing: ease, fill: "forwards" },
    );
    const done = () => {
      if (panel.current) panel.current.style.transform = "";
      setMounted(false);
      document.body.classList.remove("sheet-open");
      opener.current?.focus({ preventScroll: true });
    };
    if (a && dur) a.onfinish = done;
    else done();
  }, [open, mounted]);

  useEffect(() => () => document.body.classList.remove("sheet-open"), []);

  // Drag down to close (phones): from the handle or title anywhere, or from the content when it's scrolled to the top.
  useEffect(() => {
    const el = panel.current;
    if (!mounted || !el) return;
    let state: "idle" | "pending" | "drag" = "idle";
    let sy = 0, sx = 0, dy = 0, lastY = 0, lastT = 0, v = 0;
    const set = (y: number) => {
      el.style.transform = y ? `translateY(${y}px)` : "";
      if (scrim.current) scrim.current.style.opacity = String(Math.max(0, 1 - y / el.offsetHeight));
    };
    const start = (e: TouchEvent) => {
      if (window.innerWidth >= 900 || e.touches.length !== 1) return;
      const t = e.target as Element;
      const fromTop = !!t.closest(".sheet-grab, .sheet-head") && !t.closest(".sheet-close");
      if (!fromTop && el.scrollTop > 0) return;
      stop(el);
      sy = lastY = e.touches[0].clientY;
      sx = e.touches[0].clientX;
      dy = v = 0;
      lastT = performance.now();
      state = "pending";
    };
    const move = (e: TouchEvent) => {
      if (state === "idle") return;
      const y = e.touches[0].clientY;
      const d = y - sy;
      if (state === "pending") {
        if (d > 8 && d > Math.abs(e.touches[0].clientX - sx)) state = "drag";
        else if (d < -4 || Math.abs(e.touches[0].clientX - sx) > 10) return void (state = "idle");
        else return;
      }
      e.preventDefault();
      const now = performance.now();
      v = 0.7 * ((y - lastY) / Math.max(1, now - lastT)) + 0.3 * v;
      lastY = y;
      lastT = now;
      dy = d > 0 ? d : -Math.sqrt(-d) * 2; // a little give upward
      set(dy);
    };
    const end = () => {
      if (state !== "drag") return void (state = "idle");
      state = "idle";
      if (dy > el.offsetHeight * 0.3 || v > 0.5) {
        onCloseRef.current();
        return;
      }
      const from = el.style.transform;
      const fromScrim = scrim.current?.style.opacity ?? "1";
      set(0);
      if (reduced()) return;
      el.animate([{ transform: from }, { transform: "none" }], { duration: ms("--dur-sheet-in"), easing: css("--ease-out") });
      scrim.current?.animate([{ opacity: fromScrim }, { opacity: 1 }], { duration: ms("--dur-sheet-in"), easing: css("--ease-out") });
    };
    el.addEventListener("touchstart", start, { passive: true });
    el.addEventListener("touchmove", move, { passive: false });
    el.addEventListener("touchend", end);
    el.addEventListener("touchcancel", end);
    return () => {
      el.removeEventListener("touchstart", start);
      el.removeEventListener("touchmove", move);
      el.removeEventListener("touchend", end);
      el.removeEventListener("touchcancel", end);
    };
  }, [mounted]);

  if (!mounted || typeof document === "undefined") return null;

  // Rendered in <body>: a card's backdrop-filter would otherwise trap this fixed layer inside the card.
  return createPortal(
    <div
      className="sheet-layer"
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.stopPropagation();
          onCloseRef.current();
        }
        if (e.key === "Tab" && panel.current) {
          const f = Array.from(panel.current.querySelectorAll<HTMLElement>("button:not(:disabled), a[href], [tabindex='0']"));
          if (!f.length) return;
          const first = f[0];
          const last = f[f.length - 1];
          if (e.shiftKey && document.activeElement === first) {
            e.preventDefault();
            last.focus();
          } else if (!e.shiftKey && document.activeElement === last) {
            e.preventDefault();
            first.focus();
          }
        }
      }}
    >
      <div ref={scrim} className="sheet-scrim" onClick={() => onCloseRef.current()} />
      <div ref={panel} className="sheet" role="dialog" aria-modal="true" aria-label={title}>
        <div className="sheet-grab" aria-hidden="true" />
        <div className="sheet-head">
          <h2>{title}</h2>
          <button type="button" className="sheet-close" aria-label="Close" onClick={() => onCloseRef.current()}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>
        <div className="sheet-body">{children}</div>
      </div>
    </div>,
    document.body,
  );
}
