"use client";

import { useCallback, useEffect, useLayoutEffect, useRef } from "react";

export type BarItem = {
  id: string;
  label: string;
  icon: React.ReactNode;
  badge?: number;
  /** opens a sheet instead of showing a page */
  popup?: boolean;
};

/** Lets the page swipe lean the lens toward the tab it's heading to. */
export type LensHandle = {
  lean: (toIndex: number, p: number) => void;
  settle: () => void;
};

const reduced = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const buzz = (ms: number) => {
  try {
    navigator.vibrate?.(ms);
  } catch {}
};

const HOLD_MS = 170;
const LIFT_SLOP = 10;

/**
 * Floating glass tab bar with a sliding "lens" over the selected tab.
 * The lens is positioned imperatively (CSS variables on its element), so React re-renders
 * from polling never touch it and a slide in progress keeps going.
 */
export function TabBar({
  items,
  selected,
  onSelect,
  lensRef,
}: {
  items: BarItem[];
  selected: string;
  onSelect: (id: string) => void;
  lensRef?: React.MutableRefObject<LensHandle | null>;
}) {
  const bar = useRef<HTMLElement>(null);
  const lens = useRef<HTMLDivElement>(null);
  const g = useRef({
    placed: false,
    down: false,
    lifted: false,
    timer: 0,
    pointerId: -1,
    startX: 0,
    startY: 0,
    lastX: 0,
    lastT: 0,
    v: 0,
    over: -1,
    raf: 0,
    swallow: false,
  });
  const itemsRef = useRef(items);
  itemsRef.current = items;
  const selIndex = Math.max(0, items.findIndex((t) => t.id === selected));
  const selRef = useRef(selIndex);
  selRef.current = selIndex;
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;

  const tabs = () => Array.from(bar.current?.querySelectorAll<HTMLElement>(":scope > [role=tab]") ?? []);

  /** Write the lens position. animate=false places it instantly. */
  const put = useCallback((x: number, w: number, sx = 1, sy = 1, animate = true) => {
    const el = lens.current;
    const b = bar.current;
    if (!el || !b) return;
    if (!animate) el.classList.add("instant");
    el.style.setProperty("--x", `${x}px`);
    el.style.setProperty("--w", `${w}px`);
    el.style.setProperty("--sx", String(sx));
    el.style.setProperty("--sy", String(sy));
    el.style.setProperty("--bw", `${b.clientWidth}px`);
    if (!animate) {
      void el.offsetWidth; // commit the jump before turning transitions back on
      el.classList.remove("instant");
    }
  }, []);

  const placeAt = useCallback(
    (i: number, animate: boolean) => {
      const t = tabs()[i];
      if (!t) return;
      put(t.offsetLeft, t.offsetWidth, 1, 1, animate && !reduced());
    },
    [put],
  );

  // Move the lens when the selection changes; first placement and resizes are instant.
  useLayoutEffect(() => {
    if (g.current.lifted) return;
    lens.current?.classList.remove("tracking");
    placeAt(selIndex, g.current.placed);
    g.current.placed = true;
    lens.current?.classList.add("ready");
  }, [selIndex, items.length, placeAt]);

  useEffect(() => {
    const b = bar.current;
    if (!b) return;
    const ro = new ResizeObserver(() => {
      if (!g.current.lifted) placeAt(selRef.current, false);
    });
    ro.observe(b);
    return () => ro.disconnect();
  }, [placeAt]);

  // Swipe support: lean toward a tab, or settle back on the selected one.
  useEffect(() => {
    if (!lensRef) return;
    lensRef.current = {
      lean(to, p) {
        const ts = tabs();
        const a = ts[selRef.current];
        const b = ts[to];
        if (!a || !b || reduced()) return;
        const x = a.offsetLeft + (b.offsetLeft - a.offsetLeft) * p;
        const w = a.offsetWidth + (b.offsetWidth - a.offsetWidth) * p;
        const s = Math.sin(Math.PI * p); // small stretch mid-way
        lens.current?.classList.add("tracking");
        put(x, w, 1 + 0.14 * s, 1 - 0.06 * s, true);
      },
      settle() {
        lens.current?.classList.remove("tracking");
        placeAt(selRef.current, true);
      },
    };
    return () => {
      lensRef.current = null;
    };
  }, [lensRef, put, placeAt]);

  // ---- press, hold and drag ----

  const nearest = (cx: number) => {
    let best = 0;
    let bestD = Infinity;
    tabs().forEach((t, i) => {
      const d = Math.abs(t.offsetLeft + t.offsetWidth / 2 - cx);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    });
    return best;
  };

  const follow = () => {
    const s = g.current;
    const b = bar.current;
    const t = tabs()[selRef.current];
    if (!b || !t) return;
    const rect = b.getBoundingClientRect();
    const w = t.offsetWidth;
    const cx = s.lastX - rect.left;
    const x = Math.min(Math.max(cx - w / 2, 4), rect.width - 4 - w);
    const k = Math.min(Math.abs(s.v) * 0.22, 0.32);
    put(x, w, 1 + k, 1 - k * 0.45, true);
    const over = nearest(x + w / 2);
    if (over !== s.over) {
      if (s.over !== -1) buzz(6);
      s.over = over;
    }
  };

  const tick = () => {
    const s = g.current;
    if (!s.lifted) return;
    if (performance.now() - s.lastT > 40) s.v *= 0.8; // finger paused: relax the stretch
    follow();
    s.raf = requestAnimationFrame(tick);
  };

  const lift = () => {
    const s = g.current;
    const b = bar.current;
    s.timer = 0;
    if (s.lifted || !s.down || !b) return;
    s.lifted = true;
    s.over = -1;
    s.v = 0;
    try {
      b.setPointerCapture(s.pointerId);
    } catch {}
    b.classList.add("dragging");
    lens.current?.classList.add("lifted");
    buzz(8);
    s.raf = requestAnimationFrame(tick);
  };

  const drop = (commit: boolean) => {
    const s = g.current;
    s.down = false;
    window.clearTimeout(s.timer);
    s.timer = 0;
    if (!s.lifted) return;
    s.lifted = false;
    cancelAnimationFrame(s.raf);
    bar.current?.classList.remove("dragging");
    lens.current?.classList.remove("lifted");
    const target = commit ? s.over : selRef.current;
    placeAt(target, true);
    if (commit) {
      s.swallow = true;
      window.setTimeout(() => (s.swallow = false), 60);
      const item = itemsRef.current[target];
      if (item && target !== selRef.current) {
        if (item.popup) placeAt(selRef.current, true); // a sheet opens; the lens goes back home
        onSelectRef.current(item.id);
      }
    }
  };

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0 || reduced()) return;
    const s = g.current;
    s.down = true;
    s.pointerId = e.pointerId;
    s.startX = s.lastX = e.clientX;
    s.startY = e.clientY;
    s.lastT = performance.now();
    window.clearTimeout(s.timer);
    s.timer = window.setTimeout(lift, HOLD_MS);
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const s = g.current;
    if (!s.down || e.pointerId !== s.pointerId) return;
    const now = performance.now();
    if (s.lifted) {
      const dt = Math.max(1, now - s.lastT);
      s.v = 0.6 * ((e.clientX - s.lastX) / dt) + 0.4 * s.v;
    }
    s.lastX = e.clientX;
    s.lastT = now;
    if (!s.lifted && Math.abs(e.clientX - s.startX) > LIFT_SLOP) {
      window.clearTimeout(s.timer);
      lift();
    }
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight" && e.key !== "Home" && e.key !== "End") return;
    const ts = tabs();
    const cur = ts.indexOf(document.activeElement as HTMLElement);
    if (cur === -1) return;
    e.preventDefault();
    const n = ts.length;
    const next = e.key === "Home" ? 0 : e.key === "End" ? n - 1 : (cur + (e.key === "ArrowRight" ? 1 : -1) + n) % n;
    ts[next].focus();
  };

  return (
    <nav
      ref={bar}
      className="tabbar"
      role="tablist"
      aria-label="Sections"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={() => drop(true)}
      onPointerCancel={() => drop(false)}
      onLostPointerCapture={() => g.current.lifted && drop(true)}
      onClickCapture={(e) => {
        if (g.current.swallow) {
          e.preventDefault();
          e.stopPropagation();
          g.current.swallow = false;
        }
      }}
      onContextMenu={(e) => e.preventDefault()}
      onKeyDown={onKeyDown}
    >
      <div ref={lens} className="lens" aria-hidden="true">
        {/* magnified copy of the row, seen through the lens: no ids, roles or handlers */}
        <div className="lens-mag" inert>
          <div className="lens-row">
            {items.map((t) => (
              <span key={t.id} className="tab-copy">
                <span className="tab-icon">
                  {t.icon}
                  {!!t.badge && <span className="tab-badge">{t.badge}</span>}
                </span>
                <span className="tab-label">{t.label}</span>
              </span>
            ))}
          </div>
        </div>
      </div>
      {items.map((t, i) => (
        <button
          key={t.id}
          type="button"
          role="tab"
          aria-selected={i === selIndex}
          aria-haspopup={t.popup ? "dialog" : undefined}
          tabIndex={i === selIndex ? 0 : -1}
          className="tab"
          onClick={() => onSelect(t.id)}
        >
          <span className="tab-icon">
            {t.icon}
            {!!t.badge && (
              <>
                <span className="tab-badge" aria-hidden="true">
                  {t.badge}
                </span>
                <span className="sr-only">, {t.badge} waiting</span>
              </>
            )}
          </span>
          <span className="tab-label">{t.label}</span>
        </button>
      ))}
    </nav>
  );
}
