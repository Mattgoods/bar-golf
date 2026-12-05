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
 * Esc and the backdrop close it; focus is trapped inside and returns to the opener.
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
    scrim.current?.animate([{ opacity: 1 }, { opacity: 0 }], { duration: dur, easing: ease, fill: "forwards" });
    const a = panel.current?.animate(
      [
        { transform: "none", opacity: 1 },
        { transform: "translateY(100%)", opacity: 0 },
      ],
      { duration: dur, easing: ease, fill: "forwards" },
    );
    const done = () => {
      setMounted(false);
      document.body.classList.remove("sheet-open");
      opener.current?.focus({ preventScroll: true });
    };
    if (a && dur) a.onfinish = done;
    else done();
  }, [open, mounted]);

  useEffect(() => () => document.body.classList.remove("sheet-open"), []);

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
