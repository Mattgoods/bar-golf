"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import type { GameState, PenaltyView, Photo } from "@/lib/types.ts";
import { formatToPar, leaderboard, rankLabels } from "@/lib/scoring.ts";
import { fullTime, plural, timeAgo } from "@/lib/format.ts";
import { bigToPar, heroSummary } from "@/lib/hero.ts";
import { flushScore, getStatus, peekPending, queueScore, resumeQueue, setSavedHandler, subscribe, type SaveStatus } from "@/lib/saveQueue.ts";
import { BASIC_RULES, HAZARD_RULES, VOTING_RULE } from "@/lib/defaults.ts";
import {
  api,
  authHeaders,
  getAdminToken,
  getPlayerToken,
  setAdminToken,
  setPlayerToken,
  shrinkImage,
} from "@/lib/client.ts";
import { NotifyCard, takeInstallParams } from "./NotifyCard.tsx";
import { CourseEditor, PlayersEditor, type CourseDraft } from "./CourseEditor.tsx";
import { TabBar, type BarItem, type LensHandle } from "./TabBar.tsx";
import { Sheet } from "./Sheet.tsx";
import { RollingNumber } from "./Rolling.tsx";
import { ConfirmButton } from "./ConfirmButton.tsx";
import { diffLive, type LiveEvent } from "../lib/live.ts";
import { PillRow } from "./PillRow.tsx";
import { splashReady } from "./Splash.tsx";
import { useSwipeTabs } from "./useSwipeTabs.ts";
import { AdminIcon, BoardIcon, ChevronIcon, HoleIcon, MoreIcon, PhotosIcon, RulesIcon, VotesIcon } from "./Icons.tsx";

type Tab = "board" | "hole" | "votes" | "photos" | "rules" | "admin";
const POLL_MS = 3000;

export function GameApp({ code }: { code: string }) {
  const [game, setGame] = useState<GameState | null>(null);
  const [loadError, setLoadError] = useState("");
  const [me, setMe] = useState<string | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [skipClaim, setSkipClaim] = useState(false);
  const [tab, setTab] = useState<Tab>("board");
  const [hole, setHole] = useState<number | null>(null);
  const [toast, setToast] = useState("");
  const [sync, setSync] = useState<Sync>({ at: 0, fails: 0 });
  const versionRef = useRef<number | null>(null);
  const prevGameRef = useRef<GameState | null>(null);
  const meRef = useRef<string | null>(null);
  const [queue, setQueue] = useState<LiveEvent[]>([]);
  const [fresh, setFresh] = useState<string[]>([]);

  const flash = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(""), 2500);
  }, []);

  const refresh = useCallback(
    async (force = false) => {
      try {
        const since = !force && versionRef.current !== null ? `?since=${versionRef.current}` : "";
        const sentToken = getPlayerToken(code);
        const res = await fetch(`/api/games/${code}${since}`, { cache: "no-store", headers: authHeaders(code) });
        const data = await res.json();
        if (!res.ok) {
          setLoadError(data.error || "Could not load the round");
          return false;
        }
        setSync({ at: Date.now(), fails: 0 });
        if (data.unchanged) return true;
        versionRef.current = data.version;
        // the commissioner reset this phone's name: forget it (only if this request carried our current token)
        if (sentToken && !data.you?.playerId && getPlayerToken(code) === sentToken) {
          setPlayerToken(code, null);
          setMe(null);
        }
        if (getAdminToken(code) && data.you && !data.you.admin) {
          setAdminToken(code, null);
          setIsAdmin(false);
        }
        // someone else's moves since the last look: toast them and flash their rows (never on first load, never my own)
        const before = prevGameRef.current;
        prevGameRef.current = data;
        if (before && document.visibilityState === "visible") {
          const evs = diffLive(before, data, meRef.current);
          if (evs.length) {
            const ids = evs.filter((e) => e.playerId).map((e) => e.playerId as string);
            if (ids.length) {
              setFresh((f) => [...new Set([...f, ...ids])]);
              window.setTimeout(() => setFresh((f) => f.filter((x) => !ids.includes(x))), 1800);
            }
            const shown: LiveEvent[] = evs.length > 3 ? [{ key: `m:${data.version}`, kind: "score", text: `${evs.length} updates from the group` }] : evs;
            setQueue((q) => [...q, ...shown].slice(-6));
          }
        }
        setGame(data);
        setLoadError("");
        return true;
      } catch {
        // offline for a moment; the next poll will retry, and the board shows it's stale
        setSync((s) => ({ ...s, fails: s.fails + 1 }));
        return false;
      }
    },
    [code],
  );

  useEffect(() => {
    meRef.current = me;
  }, [me]);

  // one live toast at a time, each for ~3s
  const liveNow = queue[0] ?? null;
  useEffect(() => {
    if (!liveNow) return;
    const t = window.setTimeout(() => setQueue((q) => q.slice(1)), 3200);
    return () => window.clearTimeout(t);
  }, [liveNow]);

  // identity from the device
  useEffect(() => {
    const m = window.location.hash.match(/admin=([\w-]+)/);
    if (m) {
      setAdminToken(code, m[1]);
      history.replaceState(null, "", window.location.pathname);
    }
    if (takeInstallParams(code)) history.replaceState(null, "", window.location.pathname);
    setIsAdmin(!!getAdminToken(code));
    const p = getPlayerToken(code);
    if (p) setMe(p.split(":")[0]);
  }, [code]);

  // scores that were tapped but not yet saved (offline, or the page closed): send them now
  useEffect(() => {
    setSavedHandler(() => refresh(true));
    resumeQueue(code);
    return () => setSavedHandler(null);
  }, [code, refresh]);

  // polling
  useEffect(() => {
    refresh(true);
    const t = window.setInterval(() => {
      if (document.visibilityState === "visible") refresh();
    }, POLL_MS);
    const onVis = () => document.visibilityState === "visible" && refresh();
    document.addEventListener("visibilitychange", onVis);
    return () => {
      window.clearInterval(t);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [refresh]);

  // default hole: first one I haven't scored
  useEffect(() => {
    if (!game || hole !== null) return;
    const mine = (me && game.scores[me]) || {};
    const next = game.meta.holes.findIndex((_, i) => mine[i] === undefined);
    setHole(next === -1 ? game.meta.holes.length - 1 : next);
  }, [game, me, hole]);

  const act = useCallback(
    async (body: Record<string, unknown>, ok?: string, quiet = false) => {
      try {
        const res = await api(code, body);
        await refresh(true);
        if (ok) flash(ok);
        return res;
      } catch (e) {
        if (!quiet) flash((e as Error).message);
        throw e;
      }
    },
    [code, refresh, flash],
  );

  useEffect(() => {
    if (game || loadError) splashReady();
  }, [game, loadError]);

  if (loadError && !game) {
    return (
      <main className="page stack hero">
        <h1>Hmm.</h1>
        <p>{loadError}</p>
        <ConfirmButton
          className="button"
          label="Try again"
          doneLabel="Loaded"
          onRun={async () => {
            if (!(await refresh(true))) throw new Error("Still can't load the round. Check the code or your connection.");
          }}
        />
        <Link className="button secondary" href="/">
          Back to start
        </Link>
      </main>
    );
  }
  if (!game || hole === null) {
    return (
      <main className="page hero">
        <p className="muted">Loading the course…</p>
      </main>
    );
  }

  if (!me && !(isAdmin && skipClaim)) {
    return (
      <ClaimView
        game={game}
        isAdmin={isAdmin}
        onSkip={() => setSkipClaim(true)}
        onClaim={async (playerId) => {
          try {
            const res = await api<{ playerId: string; token: string }>(code, { type: "claim", playerId });
            setPlayerToken(code, `${res.playerId}:${res.token}`);
            setMe(res.playerId);
            refresh(true);
          } catch (e) {
            flash((e as Error).message);
          }
        }}
        toast={toast}
      />
    );
  }

  const needsMyVote = game.penalties.filter(
    (p) => p.status === "pending" && me && p.voters.includes(me) && !p.votes[me],
  ).length;

  const ctx = { game, me, isAdmin, act, code, refresh, flash, fresh };

  return (
    <RoundShell
      ctx={ctx}
      tab={tab}
      setTab={setTab}
      hole={hole}
      setHole={setHole}
      sync={sync}
      needsMyVote={needsMyVote}
      toast={toast}
      live={liveNow}
    />
  );
}

const PAGE_LABEL: Record<Tab, string> = {
  board: "Board",
  hole: "Hole",
  votes: "Votes",
  photos: "Photos",
  rules: "Rules",
  admin: "Admin",
};

function RoundShell({
  ctx,
  tab,
  setTab,
  hole,
  setHole,
  sync,
  needsMyVote,
  toast,
  live,
}: {
  ctx: Ctx;
  tab: Tab;
  setTab: (t: Tab) => void;
  hole: number;
  setHole: (n: number) => void;
  sync: Sync;
  needsMyVote: number;
  toast: string;
  live?: LiveEvent | null;
}) {
  const { game, me, isAdmin, code } = ctx;
  const [moreOpen, setMoreOpen] = useState(false);
  const [meOpen, setMeOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const lensRef = useRef<LensHandle | null>(null);
  const mainRef = useRef<HTMLElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const titleText = tab === "hole" ? `Hole ${hole + 1}` : PAGE_LABEL[tab];

  // The inline title and the top blur band show once the large title / top of page has scrolled away.
  useEffect(() => {
    const el = titleRef.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setScrolled(!e.isIntersecting && e.boundingClientRect.top < 0), {
      rootMargin: "-72px 0px 0px 0px",
    });
    io.observe(el);
    return () => io.disconnect();
  }, [tab]);

  const pages: Tab[] = isAdmin ? ["board", "hole", "votes", "photos", "rules", "admin"] : ["board", "hole", "votes", "photos", "rules"];
  const barItems: BarItem[] = [
    { id: "board", label: "Board", icon: <BoardIcon /> },
    { id: "hole", label: "Hole", icon: <HoleIcon /> },
    { id: "votes", label: "Votes", icon: <VotesIcon />, badge: needsMyVote },
    { id: "photos", label: "Photos", icon: <PhotosIcon /> },
    { id: "more", label: "More", icon: <MoreIcon />, popup: true },
  ];
  const barSelected = tab === "rules" || tab === "admin" ? "more" : tab;
  const lensIndexOf = (p: string) => barItems.findIndex((b) => b.id === (p === "rules" || p === "admin" ? "more" : p));

  const go = useCallback(
    (t: Tab) => {
      setTab(t);
      window.scrollTo({ top: 0 });
    },
    [setTab],
  );

  useSwipeTabs({ target: mainRef, pages, current: tab, go: (p) => go(p as Tab), lens: lensRef, lensIndexOf });

  // Screen enter: on a tab change (never on a live refresh), the title and each block rise in, top to bottom.
  const firstTab = useRef(true);
  useLayoutEffect(() => {
    if (firstTab.current) {
      firstTab.current = false;
      return;
    }
    const main = mainRef.current;
    if (!main || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const blocks = Array.from(main.children) as HTMLElement[];
    blocks.forEach((el, i) => {
      el.style.setProperty("--i", String(i));
      el.classList.remove("entering");
      void el.offsetWidth; // restart if a previous cascade is still running
      el.classList.add("entering");
      el.addEventListener("animationend", function done(e) {
        if (e.target !== el) return;
        el.classList.remove("entering");
        el.removeEventListener("animationend", done);
      });
    });
  }, [tab]);

  const subline = `${me ? `You're ${nameOf(game, me)}` : "Commissioner"}${isAdmin && me ? " · Commissioner" : ""}`;

  return (
    <div className="app">
      <SideNav
        title={game.meta.name}
        subline={subline}
        tab={tab}
        isAdmin={isAdmin}
        needsMyVote={needsMyVote}
        onSelect={go}
        footer={
          <>
            <SyncStatus sync={sync} />
            <ShareButton code={code} />
          </>
        }
      />

      <div className="app-main">
        <div className="bar-top" data-on={scrolled ? "1" : "0"} aria-hidden="true" />
        <header className="appbar">
          <button
            type="button"
            className="hbtn avatar-btn"
            aria-label={`Menu: ${subline}`}
            aria-haspopup="dialog"
            {...glowProps}
            onClick={() => setMeOpen(true)}
          >
            <img src="/golfer-head.webp" alt="" width={44} height={44} />
          </button>
          <div className="appbar-title" data-on={scrolled ? "1" : "0"} aria-hidden={!scrolled}>
            {titleText}
          </div>
          <ShareButton code={code} className="hbtn code-btn" />
        </header>
        <div ref={sentinelRef} className="sentinel" aria-hidden="true" />

        <main ref={mainRef} className="page stack" role="tabpanel" aria-label={PAGE_LABEL[tab]}>
          <div className="large-title-wrap">
            <h1 ref={titleRef} className="large-title">
              {titleText}
            </h1>
            {tab === "hole" && <p className="large-sub">{game.meta.holes[hole]?.bar}</p>}
          </div>
          {tab === "board" && <Board {...ctx} sync={sync} onOpenHole={(i) => (setHole(i), go("hole"))} />}
          {tab === "hole" && <HoleView {...ctx} hole={hole} setHole={setHole} onSetDrink={isAdmin ? () => go("admin") : undefined} />}
          {tab === "votes" && <Votes {...ctx} />}
          {tab === "photos" && <Photos {...ctx} defaultHole={hole} />}
          {tab === "rules" && <Rules game={game} />}
          {tab === "admin" && isAdmin && <Admin {...ctx} />}
          {(tab === "board" || tab === "rules") && <NotifyCard code={code} me={me} compact={tab === "board"} />}
        </main>
      </div>

      <div className="bar-bottom" aria-hidden="true" />
      <TabBar
        items={barItems}
        selected={barSelected}
        lensRef={lensRef}
        onSelect={(id) => (id === "more" ? setMoreOpen(true) : go(id as Tab))}
      />

      <Sheet open={moreOpen} onClose={() => setMoreOpen(false)} title="More">
        <div className="sheet-list">
          <SheetRow
            icon={<RulesIcon />}
            label="Rules"
            detail="How it works, hazards, penalties and the course"
            current={tab === "rules"}
            onClick={() => (go("rules"), setMoreOpen(false))}
          />
          {isAdmin && (
            <SheetRow
              icon={<AdminIcon />}
              label="Admin"
              detail="Players, score fixes and the course"
              current={tab === "admin"}
              onClick={() => (go("admin"), setMoreOpen(false))}
            />
          )}
        </div>
      </Sheet>
      <Sheet open={meOpen} onClose={() => setMeOpen(false)} title="You">
        <div className="sheet-list">
          <div className="sheet-row" style={{ cursor: "default" }}>
            <span className="sheet-row-icon">
              <img src="/golfer-head.webp" alt="" width={28} height={28} style={{ borderRadius: "50%" }} />
            </span>
            <span className="sheet-row-text">
              <strong>{me ? nameOf(game, me) : "Commissioner"}</strong>
              <span>{isAdmin && me ? "Commissioner" : me ? "Player" : "Watching as commissioner"}</span>
            </span>
            <span />
          </div>
          <a className="sheet-row" href="/">
            <span className="sheet-row-icon"><HoleIcon /></span>
            <span className="sheet-row-text">
              <strong>Leave round</strong>
              <span>Back to the start screen. Your scores stay saved.</span>
            </span>
            <ChevronIcon />
          </a>
        </div>
      </Sheet>
      {toast && <div className="toast">{toast}</div>}
      <div className="live-region" role="status" aria-live="polite">
        {live && (
          <div key={live.key} className={`live-toast ${live.kind}`}>
            <span className="live-dot" aria-hidden="true" />
            {live.text}
          </div>
        )}
      </div>
    </div>
  );
}

function SheetRow({
  icon,
  label,
  detail,
  current,
  onClick,
}: {
  icon: React.ReactNode;
  label: string;
  detail: string;
  current: boolean;
  onClick: () => void;
}) {
  return (
    <button type="button" className={`sheet-row ${current ? "current" : ""}`} aria-current={current ? "page" : undefined} onClick={onClick}>
      <span className="sheet-row-icon">{icon}</span>
      <span className="sheet-row-text">
        <strong>{label}</strong>
        <span>{detail}</span>
      </span>
      <ChevronIcon />
    </button>
  );
}

/** Desktop (900px and up): sticky glass sidebar replacing the phone tab bar. */
function SideNav({
  title,
  subline,
  tab,
  isAdmin,
  needsMyVote,
  onSelect,
  footer,
}: {
  title: string;
  subline: string;
  tab: Tab;
  isAdmin: boolean;
  needsMyVote: number;
  onSelect: (t: Tab) => void;
  footer: React.ReactNode;
}) {
  const groups: { label: string; links: { id: Tab; icon: React.ReactNode; badge?: number }[] }[] = [
    {
      label: "Play",
      links: [
        { id: "board", icon: <BoardIcon size={20} /> },
        { id: "hole", icon: <HoleIcon size={20} /> },
        { id: "votes", icon: <VotesIcon size={20} />, badge: needsMyVote },
        { id: "photos", icon: <PhotosIcon size={20} /> },
      ],
    },
    { label: "Info", links: [{ id: "rules", icon: <RulesIcon size={20} /> }] },
  ];
  if (isAdmin) groups.push({ label: "Commissioner", links: [{ id: "admin", icon: <AdminIcon size={20} /> }] });
  return (
    <aside className="sidenav" aria-label="Sections">
      <a href="/" className="sidenav-brand">
        <img src="/golfer-head.webp" alt="" width={40} height={40} />
        <span>
          <strong>{title}</strong>
          <span className="muted small">{subline}</span>
        </span>
      </a>
      <nav>
        {groups.map((g) => (
          <div key={g.label} className="sidenav-group">
            <div className="nav-label" role="presentation">
              {g.label}
            </div>
            {g.links.map((l) => (
              <button
                key={l.id}
                type="button"
                className="sidenav-link"
                aria-current={tab === l.id ? "page" : undefined}
                onClick={() => onSelect(l.id)}
              >
                {l.icon}
                <span className="grow">{PAGE_LABEL[l.id]}</span>
                {!!l.badge && (
                  <span className="badge" aria-label={`${l.badge} waiting`}>
                    {l.badge}
                  </span>
                )}
              </button>
            ))}
          </div>
        ))}
      </nav>
      <div className="sidenav-foot">{footer}</div>
    </aside>
  );
}

type Ctx = {
  game: GameState;
  me: string | null;
  isAdmin: boolean;
  code: string;
  act: (body: Record<string, unknown>, ok?: string, quiet?: boolean) => Promise<unknown>;
  refresh: (force?: boolean) => Promise<boolean | void>;
  flash: (m: string) => void;
  fresh?: string[];
};

const nameOf = (g: GameState, id: string) =>
  id === "admin" ? "the commissioner" : g.meta.players.find((p) => p.id === id)?.name ?? "someone";

/** Header glass buttons grow when held, with a soft glow that follows the finger. */
const glowProps = {
  onPointerDown: (e: React.PointerEvent<HTMLElement>) => glowAt(e),
  onPointerMove: (e: React.PointerEvent<HTMLElement>) => e.buttons && glowAt(e),
};
function glowAt(e: React.PointerEvent<HTMLElement>) {
  const el = e.currentTarget;
  const r = el.getBoundingClientRect();
  el.style.setProperty("--gx", `${e.clientX - r.left}px`);
  el.style.setProperty("--gy", `${e.clientY - r.top}px`);
}

function ShareButton({ code, className = "chip" }: { code: string; className?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      className={className}
      aria-live="polite"
      {...(className.includes("hbtn") ? glowProps : {})}
      onClick={async () => {
        const url = `${window.location.origin}/g/${code}`;
        try {
          if (navigator.share) await navigator.share({ title: "Bar Golf", text: `Join the round: ${code}`, url });
          else {
            await navigator.clipboard.writeText(url);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          }
        } catch {}
      }}
    >
      {copied ? "Copied ✓" : `${code} ↗`}
    </button>
  );
}

function ClaimView({
  game,
  isAdmin,
  onClaim,
  onSkip,
  toast,
}: {
  game: GameState;
  isAdmin: boolean;
  onClaim: (id: string) => void;
  onSkip: () => void;
  toast: string;
}) {
  return (
    <main className="page stack hero">
      <h1>{game.meta.name}</h1>
      <p className="muted">Who are you? Pick your name. This phone will keep your scores.</p>
      <div className="stack">
        {game.meta.players.map((p) => {
          const taken = game.claimed.includes(p.id);
          return (
            <button key={p.id} className="primary big" disabled={taken && !isAdmin} onClick={() => onClaim(p.id)}>
              {p.name}
              {taken ? " (taken)" : ""}
            </button>
          );
        })}
      </div>
      <p className="muted small">Name already taken by mistake? Ask the commissioner to reset it.</p>
      {isAdmin && (
        <button className="link" onClick={onSkip}>
          I'm just the commissioner, skip
        </button>
      )}
      {toast && <div className="toast">{toast}</div>}
    </main>
  );
}

/** "5 min ago", kept fresh every 30s, with the full time on hover. */
function TimeAgo({ ts }: { ts: number }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(t);
  }, []);
  return (
    <time dateTime={new Date(ts).toISOString()} title={fullTime(ts)}>
      {timeAgo(ts, now)}
    </time>
  );
}

// ---------------- Board ----------------

type Sync = { at: number; fails: number };

/** "Live" while polls succeed; after two misses (or 15s quiet) say what time the scores are from. */
function SyncStatus({ sync }: { sync: Sync }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 5000);
    return () => window.clearInterval(t);
  }, []);
  if (!sync.at) return null;
  const stale = sync.fails >= 2 || now - sync.at > 15000;
  const time = new Date(sync.at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  return (
    <p className={`sync ${stale ? "stale" : "live"}`} role="status">
      <span className="sync-dot" aria-hidden="true" />
      {stale ? `Can't reach the scores. Showing them as of ${time}.` : "Live"}
    </p>
  );
}

const reducedMotion = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** When the order of a list changes, rows glide to their new place (FLIP). 420ms, no bounce. */
function useFlip(ref: React.RefObject<HTMLElement | null>, orderKey: string) {
  const prev = useRef<Map<string, number>>(new Map());
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const items = Array.from(el.children) as HTMLElement[];
    const next = new Map(items.map((it) => [it.dataset.key ?? "", it.offsetTop]));
    if (prev.current.size && !reducedMotion()) {
      const easing = getComputedStyle(document.documentElement).getPropertyValue("--ease-out").trim();
      items.forEach((it) => {
        const was = prev.current.get(it.dataset.key ?? "");
        const now = next.get(it.dataset.key ?? "") ?? 0;
        if (was !== undefined && Math.abs(was - now) > 1) {
          it.animate([{ transform: `translateY(${was - now}px)` }, { transform: "none" }], { duration: 420, easing });
        }
      });
    }
    prev.current = next;
  }, [ref, orderKey]);
}

/** Fades only the edge of a sideways-scrolling row that has more content (28px mask). */
function useEdgeFade() {
  const cleanup = useRef<(() => void) | null>(null);
  return useCallback((el: HTMLElement | null) => {
    cleanup.current?.();
    cleanup.current = null;
    if (!el) return;
    const update = () => {
      const max = el.scrollWidth - el.clientWidth;
      el.style.setProperty("--fl", el.scrollLeft > 2 ? "28px" : "0px");
      el.style.setProperty("--fr", max - el.scrollLeft > 2 ? "28px" : "0px");
    };
    update();
    el.addEventListener("scroll", update, { passive: true });
    const ro = new ResizeObserver(update);
    ro.observe(el);
    cleanup.current = () => {
      el.removeEventListener("scroll", update);
      ro.disconnect();
    };
  }, []);
}

/** Open/closed state remembered for the session, so live updates never snap a section shut. */
function useSessionOpen(key: string, openOnDesktop: boolean): [boolean, (v: boolean) => void] {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    let saved: string | null = null;
    try {
      saved = sessionStorage.getItem(key);
    } catch {}
    setOpen(saved === null ? openOnDesktop && window.matchMedia("(min-width: 900px)").matches : saved === "1");
  }, [key, openOnDesktop]);
  return [
    open,
    (v: boolean) => {
      setOpen(v);
      try {
        sessionStorage.setItem(key, v ? "1" : "0");
      } catch {}
    },
  ];
}

const parClass = (n: number) => (n < 0 ? "under" : n > 0 ? "over" : "even");

function Board({ game, me, sync, fresh, onOpenHole }: Ctx & { sync: Sync; onOpenHole: (i: number) => void }) {
  const rows = useMemo(() => leaderboard(game.meta, game.scores, game.penalties), [game]);
  const ranks = useMemo(() => rankLabels(rows), [rows]);
  const hero = useMemo(() => heroSummary(rows, game.meta.holes, me), [rows, game.meta.holes, me]);
  const pending = game.penalties.filter((p) => p.status === "pending").length;
  const totalPar = game.meta.holes.reduce((a, h) => a + h.par, 0);
  const listRef = useRef<HTMLOListElement>(null);
  const cardRef = useRef<HTMLElement>(null);
  const [cardOpen, setCardOpen] = useSessionOpen("bg:scorecard", true);
  const fade = useEdgeFade();
  useFlip(listRef, rows.map((r) => r.playerId).join("|"));
  const myRow = rows.find((r) => r.playerId === me);
  const gist = `par ${totalPar}${myRow ? (myRow.thru ? ` \u00b7 you're ${formatToPar(myRow.toPar)} through ${myRow.thru}` : " \u00b7 you haven't started") : ""}`;

  return (
    <>
      <SyncStatus sync={sync} />

      {hero && (
        <button
          type="button"
          className="score-hero"
          onClick={() => onOpenHole(hero.holeIndex)}
          aria-label={`${me ? "Your" : `${hero.name}'s`} score: ${formatToPar(hero.toPar)}, ${plural(hero.sips, "sip")}. ${hero.subline}. Open hole ${hero.holeIndex + 1}.`}
        >
          <span className="hero-eyebrow">{me ? "Your score" : "Leader"}</span>
          <span className="hero-row" aria-hidden="true">
            <span className={`hero-num ${parClass(hero.toPar)}`}>
              <RollingNumber value={bigToPar(hero.toPar)} ms={700} />
            </span>
            {hero.started && (
              <span className="hero-sips">
                <RollingNumber value={hero.sips} ms={700} /> {hero.sips === 1 ? "sip" : "sips"}
              </span>
            )}
          </span>
          <span className="hero-sub" aria-hidden="true">{hero.subline}</span>
          <span className="segs" aria-hidden="true">
            {hero.segments.map((st, i) => (
              <span key={i} className={`seg ${st}`} />
            ))}
          </span>
        </button>
      )}

      <section className="card" aria-label="Leaderboard">
        <div className="lb-head">
          <h2>Leaderboard</h2>
          <span aria-hidden="true">sips</span>
        </div>
        <ol className="leaders" ref={listRef}>
          {rows.map((r, i) => {
            const mine = r.playerId === me;
            const leader = r.thru > 0 && /^T?1$/.test(ranks[i]);
            return (
              <li key={r.playerId} data-key={r.playerId} className={`${mine ? "me" : ""}${fresh?.includes(r.playerId) ? " fresh" : ""}`.trim()}>
                <button
                  type="button"
                  className="lb-row"
                  onClick={() => {
                    setCardOpen(true);
                    window.setTimeout(() => cardRef.current?.scrollIntoView({ behavior: reducedMotion() ? "auto" : "smooth", block: "center" }), 60);
                  }}
                  aria-label={`${ranks[i] ? `${ranks[i]}, ` : ""}${r.name}${mine ? " (you)" : ""}, ${formatToPar(r.toPar)}, ${plural(r.strokes, "sip")}`}
                >
                  <span className="rank">{ranks[i]}</span>
                  <span className="who">
                    <span className="name">
                      {r.name}
                      {leader && <span className="crown"><HoleIcon size={16} /></span>}
                      {mine && <span className="you">You</span>}
                    </span>
                    <span className="muted small">
                      {r.thru === 0 ? "Not started" : r.thru === game.meta.holes.length ? "Finished" : `Thru ${r.thru}`}
                      {r.penaltyStrokes ? ` \u00b7 ${plural(r.penaltyStrokes, "penalty stroke")}` : ""}
                    </span>
                  </span>
                  <span className={`pill ${parClass(r.toPar)}`}>
                    <RollingNumber value={bigToPar(r.toPar)} ms={220} />
                  </span>
                  <span className="strokes">
                    <RollingNumber value={r.strokes} ms={220} />
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
        {pending > 0 && (
          <p className="muted small">
            {pending} penalt{pending === 1 ? "y is" : "ies are"} waiting for votes and not counted yet.
          </p>
        )}
      </section>

      <section className="card collapsible" aria-label="Scorecard" ref={cardRef}>
        <button type="button" className="coll-head" aria-expanded={cardOpen} aria-controls="scorecard-body" onClick={() => setCardOpen(!cardOpen)}>
          <span className="coll-text">
            <strong>Scorecard</strong>
            <span className="small muted">{gist}</span>
          </span>
          <span className={`coll-chev ${cardOpen ? "open" : ""}`}>
            <ChevronIcon />
          </span>
        </button>
        {cardOpen && (
          <div id="scorecard-body" className="coll-body">
            <div className="scroll-x edge-fade" ref={fade}>
              <table className="scorecard">
                <thead>
                  <tr>
                    <th>Hole</th>
                    {game.meta.holes.map((h, i) => (
                      <th key={i} className="hole-head">
                        <button className="hole-link" onClick={() => onOpenHole(i)} aria-label={`Open hole ${i + 1}, ${h.bar}`}>
                          <span>{i + 1}</span>
                        </button>
                      </th>
                    ))}
                    <th>Total</th>
                  </tr>
                  <tr className="par">
                    <th>Par</th>
                    {game.meta.holes.map((h, i) => (
                      <th key={i}>{h.par}</th>
                    ))}
                    <th>{totalPar}</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.playerId} className={r.playerId === me ? "me" : ""}>
                      <th>{r.name}</th>
                      {r.perHole.map((v, i) => {
                        const par = game.meta.holes[i].par;
                        const pen = r.holePenalties[i];
                        return (
                          <td key={i} className={v === null ? "" : v < par ? "under" : v > par ? "over" : ""}>
                            {v ?? "\u2013"}
                            {pen > 0 && <sup className="pen" title={`Includes ${pen} penalty`}>+{pen}</sup>}
                          </td>
                        );
                      })}
                      <td>
                        <strong>{r.strokes}</strong>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="muted small">Totals include approved penalties, marked +1, +2. Tap a hole number to open it.</p>
          </div>
        )}
      </section>
    </>
  );
}

// ---------------- Hole ----------------

const parWords = (sips: number, par: number) =>
  sips === par ? "Par" : sips < par ? `${par - sips} under par` : `${sips - par} over par`;

function HoleView({
  game,
  me,
  isAdmin,
  act,
  code,
  refresh,
  flash,
  hole,
  setHole,
  onSetDrink,
}: Ctx & { hole: number; setHole: (n: number) => void; onSetDrink?: () => void }) {
  const h = game.meta.holes[hole];
  const mySaved = me ? game.scores[me]?.[hole] : undefined;
  // Local value: taps show instantly; the save follows in the background (see lib/saveQueue.ts).
  const [value, setValue] = useState<number | null>(() => peekPending(code, hole) ?? mySaved ?? null);
  const status = useSyncExternalStore(
    subscribe,
    () => getStatus(code, hole),
    () => "idle" as SaveStatus,
  );

  // New hole (or a score changed by the commissioner): take the server's value unless a save of ours is pending.
  useEffect(() => {
    const st = getStatus(code, hole);
    if (st === "waiting" || st === "saving" || st === "failed") return;
    setValue(mySaved ?? null);
  }, [mySaved, hole, code]);
  useEffect(() => {
    setValue(peekPending(code, hole) ?? mySaved ?? null);
    // leaving this hole or screen: send anything still waiting right away
    return () => flushScore(code, hole);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hole, code]);

  const bump = (delta: 1 | -1) => {
    const next = value === null ? (delta === 1 ? 1 : null) : Math.min(30, Math.max(1, value + delta));
    if (next === null || next === value) return;
    setValue(next);
    queueScore(code, hole, next);
    try {
      navigator.vibrate?.(8);
    } catch {}
    const el = numRef.current;
    if (el && !reducedMotion()) {
      el.getAnimations().forEach((a) => a.cancel());
      el.animate([{ scale: 1 }, { scale: 1.08 }, { scale: 1 }], { duration: 260, easing: "cubic-bezier(.2, .9, .3, 1)" });
    }
  };
  const numRef = useRef<HTMLDivElement>(null);

  // "Saving…" only if it takes a moment; "Saved" holds 1.6s then fades.
  const [slow, setSlow] = useState(false);
  const [savedShown, setSavedShown] = useState<"off" | "on" | "fading">("off");
  useEffect(() => {
    setSlow(false);
    if (status === "waiting" || status === "saving") {
      const t = window.setTimeout(() => setSlow(true), 400);
      return () => window.clearTimeout(t);
    }
    if (status === "saved") {
      setSavedShown("on");
      const t1 = window.setTimeout(() => setSavedShown("fading"), 1600);
      const t2 = window.setTimeout(() => setSavedShown("off"), 1900);
      return () => (window.clearTimeout(t1), window.clearTimeout(t2));
    }
    setSavedShown("off");
  }, [status]);

  const holePenalties = game.penalties.filter((p) => p.hole === hole);
  const myScores = (me && game.scores[me]) || {};
  const nextHole = game.meta.holes.findIndex((_, i) => myScores[i] === undefined);
  const swipe = useRef<{ x: number; y: number } | null>(null);
  const [slide, setSlide] = useState<"left" | "right" | null>(null);
  const holePhotos = game.photos.filter((p) => p.hole === hole);

  return (
    <>
      <PillRow
        className="holes-picker"
        round
        label="Holes"
        active={String(hole)}
        onPick={(k) => {
          const n = Number(k);
          if (n !== hole) setSlide(n > hole ? "right" : "left");
          setHole(n);
        }}
        items={game.meta.holes.map((_, i) => {
          const done = !!me && game.scores[me]?.[i] !== undefined;
          const current = i === nextHole;
          return {
            key: String(i),
            label: (
              <>
                {i + 1}
                {done && <span className="played-dot" aria-hidden="true" />}
              </>
            ),
            ariaLabel: `Hole ${i + 1}${done ? ", played" : current ? ", up next" : ""}`,
            className: `hole-chip${current ? " current" : ""}`,
          };
        })}
      />

      <section
        key={hole}
        className={`card hole-card stack ${slide ? `from-${slide}` : ""}`}
        data-no-swipe
        onTouchStart={(e) => {
          const t = e.touches[0];
          swipe.current = { x: t.clientX, y: t.clientY };
        }}
        onTouchEnd={(e) => {
          const s0 = swipe.current;
          swipe.current = null;
          if (!s0 || (e.target as Element).closest("button, input, a, .stepper")) return;
          const t = e.changedTouches[0];
          const dx = t.clientX - s0.x;
          const dy = t.clientY - s0.y;
          if (Math.abs(dx) < 60 || Math.abs(dx) < 1.5 * Math.abs(dy)) return;
          const n = hole + (dx < 0 ? 1 : -1);
          if (n < 0 || n >= game.meta.holes.length) return;
          setSlide(dx < 0 ? "right" : "left");
          setHole(n);
        }}
      >
        <div className="row between">
          <span className="eyebrow">Hole {hole + 1}</span>
          <span className="par-pill">Par {h.par}</span>
        </div>
        <h2>{h.bar}</h2>
        {h.drink ? (
          <p className="drink">{h.drink}</p>
        ) : (
          <div className="row between">
            <p className="drink unset">Drink not set yet</p>
            {onSetDrink && (
              <button type="button" className="mini" onClick={onSetDrink}>
                Set drink
              </button>
            )}
          </div>
        )}
        {h.hazard !== "none" && (
          <div className={`hazard ${h.hazard}`}>
            <strong>{HAZARD_RULES[h.hazard].title}.</strong> {HAZARD_RULES[h.hazard].rule}
          </div>
        )}
        {h.notes && <p className="notes">{h.notes}</p>}
      </section>

      {me && (
        <section className="card stack">
          <h3>Your sips</h3>
          <div className="stepper">
            <button type="button" className="pop-btn" aria-label="One fewer sip" disabled={value === null || value <= 1} onClick={() => bump(-1)}>
              −
            </button>
            <div className="stepper-value">
              <div ref={numRef} className="num">
                {value === null ? <span aria-label="No sips logged yet">–</span> : <RollingNumber value={value} ms={220} label={plural(value, "sip")} />}
              </div>
              <span key={value === null ? "none" : parWords(value, h.par)} className={`par-words ${value === null ? "none" : parClass(value - h.par)}`}>
                {value === null ? "Tap + to log your sips" : value === 1 ? "Hole in one!" : parWords(value, h.par)}
              </span>
            </div>
            <button type="button" className="pop-btn" aria-label="One more sip" onClick={() => bump(1)}>
              +
            </button>
          </div>
          <div className="save-status" role="status" aria-live="polite">
            {status === "failed" ? (
              <span className="bad">Not saved yet. Will retry when you&apos;re back online.</span>
            ) : slow ? (
              <span className="muted-s">Saving…</span>
            ) : savedShown !== "off" ? (
              <span className={`ok ${savedShown === "fading" ? "fading" : ""}`}>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M5 12.5l4.5 4.5L19 7.5" />
                </svg>
                Saved
              </span>
            ) : null}
          </div>
        </section>
      )}

      <section className="card">
        <h3>Everyone on this hole</h3>
        <ul className="plain who-list">
          {game.meta.players.map((p) => {
            const v = game.scores[p.id]?.[hole];
            return (
              <li key={p.id} className="row between">
                <span>{p.name}</span>
                {v === undefined ? (
                  <span className="not-logged">Not logged</span>
                ) : (
                  <span className="row gap">
                    <span className="hole-sips">
                      <RollingNumber value={v} ms={220} label={plural(v, "sip")} />
                    </span>
                    <span className={`pill ${parClass(v - h.par)}`}>
                      <RollingNumber value={bigToPar(v - h.par)} ms={220} />
                    </span>
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      </section>

      <ProposePenalty game={game} me={me} isAdmin={isAdmin} hole={hole} code={code} refresh={refresh} />

      {holePenalties.length > 0 && (
        <section className="card stack">
          <h3>Penalties on this hole</h3>
          {holePenalties.map((p) => (
            <PenaltyRow key={p.id} p={p} game={game} me={me} isAdmin={isAdmin} act={act} />
          ))}
        </section>
      )}

      <section className="card stack">
        <div className="row between">
          <h3>Photos from here</h3>
          {me && <PhotoUpload code={code} hole={hole} refresh={refresh} flash={flash} />}
        </div>
        {holePhotos.length ? <PhotoGrid photos={holePhotos} game={game} me={me} isAdmin={isAdmin} act={act} /> : <p className="muted small">No photos from this bar yet.</p>}
      </section>
    </>
  );
}

function ProposePenalty({
  game,
  me,
  isAdmin,
  hole,
  code,
  refresh,
}: Pick<Ctx, "game" | "me" | "isAdmin" | "code" | "refresh"> & { hole: number }) {
  const [target, setTarget] = useState("");
  const [typeId, setTypeId] = useState("");
  const [open, setOpen] = useState(false);
  if (!me && !isAdmin) return null;
  const type = game.meta.penaltyTypes.find((t) => t.id === typeId);
  return (
    <section className="card stack">
      <h3>Call a penalty</h3>
      <div className="chips" role="group" aria-label="Who is it for?">
        {game.meta.players.map((p) => (
          <button key={p.id} type="button" className={`chip ${target === p.id ? "active" : ""}`} aria-pressed={target === p.id} onClick={() => setTarget(p.id)}>
            {p.id === me ? "Me" : p.name}
          </button>
        ))}
      </div>
      <div className="stack tight">
        {game.meta.penaltyTypes.map((t) => (
          <button
            key={t.id}
            type="button"
            className="option"
            disabled={!target}
            onClick={() => {
              setTypeId(t.id);
              setOpen(true);
            }}
          >
            <span>{t.label}</span>
            <span className="pen-amt">+{t.strokes}</span>
          </button>
        ))}
      </div>
      <p className="muted small">
        {target ? "Everyone except the penalized player has to vote yes." : "Pick who it's for, then the penalty."}
      </p>
      <Sheet open={open && !!target && !!type} onClose={() => setOpen(false)} title="Call a penalty">
        <div className="sheet-confirm">
          <p>
            Call <strong>+{type?.strokes}</strong> on <strong>{target ? nameOf(game, target) : ""}</strong> for {type?.label?.toLowerCase()}?
          </p>
          <p className="small soft-on-dark">It goes to a vote. Everyone else has to say yes before it counts.</p>
          <ConfirmButton
            className="primary"
            label="Call it"
            doneLabel="Called"
            onRun={async () => {
              await api(code, { type: "propose", targetId: target, typeId, hole });
              await refresh(true);
            }}
            onDone={() => {
              setOpen(false);
              setTarget("");
              setTypeId("");
            }}
          />
        </div>
      </Sheet>
    </section>
  );
}

// ---------------- Votes ----------------

function PenaltyRow({
  p,
  game,
  me,
  isAdmin,
  act,
  held,
  onVoting,
}: { p: PenaltyView; held?: boolean; onVoting?: (id: string) => void } & Pick<Ctx, "game" | "me" | "isAdmin" | "act">) {
  // `held`: just voted, so the buttons stay put long enough to show "Voted ✓" before the row moves
  const canVote = me && p.voters.includes(me) && (p.status === "pending" || held);
  const myVote = me ? p.votes[me]?.vote : undefined;
  const yes = p.voters.filter((v) => p.votes[v]?.vote === "yes").length;
  const [open, setOpen] = useState(false);
  return (
    <div className={`penalty ${p.status}`}>
      <div className="row between">
        <div>
          <strong>
            {nameOf(game, p.targetId)} +{p.strokes}
          </strong>
          <div className="small">{p.label}</div>
          <div className="muted small">
            Hole {p.hole + 1} · called by {p.proposerId === me ? "you" : nameOf(game, p.proposerId)} · <TimeAgo ts={p.createdAt} />
          </div>
        </div>
        <span className={`status ${p.status}`}>
          {p.status === "pending" ? (
            <>
              <RollingNumber value={yes} ms={220} /> of {p.voters.length} yes
            </>
          ) : p.status === "approved" ? (
            "Counts"
          ) : (
            "Thrown out"
          )}
          {p.override ? " (commissioner)" : ""}
        </span>
      </div>
      {canVote && (
        <div className="row gap">
          <ConfirmButton
            className={`vote yes ${myVote === "yes" ? "active" : ""}`}
            label="Yes, it counts"
            doneLabel="Voted yes"
            onRun={() => (onVoting?.(p.id), act({ type: "vote", penaltyId: p.id, vote: "yes" }, undefined, true))}
          />
          <ConfirmButton
            className={`vote no ${myVote === "no" ? "active" : ""}`}
            label="No"
            doneLabel="Voted no"
            onRun={() => (onVoting?.(p.id), act({ type: "vote", penaltyId: p.id, vote: "no" }, undefined, true))}
          />
        </div>
      )}
      {(isAdmin || p.status !== "pending") && (
        <button className="link small" onClick={() => setOpen(!open)}>
          {open ? "Hide votes" : "Show votes"}
        </button>
      )}
      {open && (
        <ul className="plain small">
          {p.voters.map((v) => {
            const vote = p.votes[v];
            return (
              <li key={v} className="row between">
                <span>
                  {nameOf(game, v)}: {vote ? (vote.vote === "yes" ? "yes" : "no") : "waiting"}
                  {vote?.byAdmin ? " (voted by the commissioner)" : ""}
                </span>
                {isAdmin && v !== me && (
                  <span className="row gap">
                    <button className="mini" onClick={() => act({ type: "vote", penaltyId: p.id, vote: "yes", asPlayerId: v }).catch(() => {})}>
                      Yes
                    </button>
                    <button className="mini" onClick={() => act({ type: "vote", penaltyId: p.id, vote: "no", asPlayerId: v }).catch(() => {})}>
                      No
                    </button>
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {isAdmin && open && (
        <div className="row gap wrap">
          <button className="mini" onClick={() => act({ type: "override", penaltyId: p.id, result: "approved" }, "Approved").catch(() => {})}>
            Force approve
          </button>
          <button className="mini" onClick={() => act({ type: "override", penaltyId: p.id, result: "rejected" }, "Thrown out").catch(() => {})}>
            Force reject
          </button>
          {p.override && (
            <button className="mini" onClick={() => act({ type: "override", penaltyId: p.id, result: null }, "Back to the vote").catch(() => {})}>
              Undo override
            </button>
          )}
          <button className="mini danger" onClick={() => act({ type: "deletePenalty", penaltyId: p.id }, "Deleted").catch(() => {})}>
            Delete
          </button>
        </div>
      )}
    </div>
  );
}

function Votes(ctx: Ctx) {
  const { game, me } = ctx;
  const [held, setHeld] = useState<string[]>([]);
  const hold = (id: string) => {
    setHeld((h) => [...h, id]);
    window.setTimeout(() => setHeld((h) => h.filter((x) => x !== id)), 2400);
  };
  const mine = game.penalties.filter(
    (p) => held.includes(p.id) || (p.status === "pending" && me && p.voters.includes(me) && !p.votes[me]),
  );
  const rest = game.penalties.filter((p) => !mine.includes(p));
  return (
    <>
      <section className="stack">
        <h2>Needs your vote</h2>
        {mine.length === 0 && <p className="muted">Nothing to vote on right now. When someone calls a penalty, it shows up here.</p>}
        {mine.map((p) => (
          <PenaltyRow key={p.id} p={p} {...ctx} held={held.includes(p.id)} onVoting={hold} />
        ))}
      </section>
      <section className="stack">
        <h2>All penalties</h2>
        {rest.length === 0 && <p className="muted">No penalties yet. Behave.</p>}
        {rest.map((p) => (
          <PenaltyRow key={p.id} p={p} {...ctx} />
        ))}
      </section>
    </>
  );
}

// ---------------- Photos ----------------

function PhotoUpload({ code, hole, refresh, flash }: { code: string; hole: number; refresh: Ctx["refresh"]; flash: Ctx["flash"] }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  return (
    <>
      <button className="chip" disabled={busy} onClick={() => input.current?.click()}>
        {busy ? "Uploading…" : "📷 Add photo"}
      </button>
      <input
        ref={input}
        type="file"
        accept="image/*"
        hidden
        onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (!file) return;
          setBusy(true);
          try {
            const blob = await shrinkImage(file);
            const fd = new FormData();
            fd.append("file", blob, "photo.jpg");
            fd.append("hole", String(hole));
            const res = await fetch(`/api/games/${code}/photo`, { method: "POST", headers: authHeaders(code), body: fd });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) throw new Error(data.error || "Upload failed");
            await refresh(true);
            flash("Photo added");
          } catch (err) {
            flash((err as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      />
    </>
  );
}

function PhotoGrid({ photos, game, me, isAdmin, act }: { photos: Photo[] } & Pick<Ctx, "game" | "me" | "isAdmin" | "act">) {
  const [open, setOpen] = useState<Photo | null>(null);
  return (
    <>
      <div className="photo-grid">
        {photos.map((p) => (
          <button key={p.id} className="photo" onClick={() => setOpen(p)}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={p.url} alt={`Photo by ${nameOf(game, p.playerId)} at hole ${p.hole + 1}`} loading="lazy" />
          </button>
        ))}
      </div>
      {open && (
        <div className="lightbox" onClick={() => setOpen(null)}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={open.url} alt="" />
          <div className="lightbox-bar" onClick={(e) => e.stopPropagation()}>
            <span>
              {nameOf(game, open.playerId)} · Hole {open.hole + 1}, {game.meta.holes[open.hole]?.bar} · <TimeAgo ts={open.createdAt} />
            </span>
            <span className="row gap">
              <a className="mini" href={open.url} target="_blank" rel="noreferrer" download>
                Save
              </a>
              {(open.playerId === me || isAdmin) && (
                <button
                  className="mini danger"
                  onClick={async () => {
                    await act({ type: "deletePhoto", photoId: open.id }, "Photo deleted").catch(() => {});
                    setOpen(null);
                  }}
                >
                  Delete
                </button>
              )}
              <button className="mini" onClick={() => setOpen(null)}>
                Close
              </button>
            </span>
          </div>
        </div>
      )}
    </>
  );
}

function Photos({ game, me, isAdmin, act, code, refresh, flash, defaultHole }: Ctx & { defaultHole: number }) {
  const [filter, setFilter] = useState<number | "all">("all");
  const shown = filter === "all" ? game.photos : game.photos.filter((p) => p.hole === filter);
  return (
    <>
      <div className="row between photos-bar">
        <span className="small muted">Everyone&apos;s photos from the night</span>
        {me && <PhotoUpload code={code} hole={filter === "all" ? defaultHole : filter} refresh={refresh} flash={flash} />}
      </div>
      <PillRow
        className="photo-filters"
        label="Show photos from"
        active={String(filter)}
        onPick={(k) => setFilter(k === "all" ? "all" : Number(k))}
        items={[
          { key: "all", label: `All (${game.photos.length})` },
          ...game.meta.holes.map((h, i) => ({ key: String(i), label: `${i + 1}. ${h.bar}` })),
        ]}
      />
      {me && (
        <p className="muted small">
          New photos go to hole {(filter === "all" ? defaultHole : filter) + 1}.
        </p>
      )}
      {shown.length ? (
        <PhotoGrid photos={shown} game={game} me={me} isAdmin={isAdmin} act={act} />
      ) : (
        <p className="muted">No photos yet. Everyone's photos from the night collect here.</p>
      )}
    </>
  );
}

// ---------------- Rules ----------------

function Rules({ game }: { game: GameState }) {
  const [howOpen, setHowOpen] = useSessionOpen("bg:how-open", false);
  return (
    <>
      <section className="card collapsible" aria-label="How it works">
        <button type="button" className="coll-head" aria-expanded={howOpen} aria-controls="how-body" onClick={() => setHowOpen(!howOpen)}>
          <span className="coll-text">
            <strong>How it works</strong>
            <span className="small muted">Lowest total wins · a sip is lips on to lips off</span>
          </span>
          <span className={`coll-chev ${howOpen ? "open" : ""}`}>
            <ChevronIcon />
          </span>
        </button>
        {howOpen && (
          <div id="how-body" className="coll-body">
            <ul>
              {BASIC_RULES.map((r) => (
                <li key={r}>{r}</li>
              ))}
            </ul>
          </div>
        )}
      </section>
      <section className="card stack">
        <h2>Hazards</h2>
        {(["water", "bunker"] as const).map((hz) => (
          <div key={hz} className={`hazard ${hz}`}>
            <strong>{HAZARD_RULES[hz].title}.</strong> {HAZARD_RULES[hz].rule}
          </div>
        ))}
      </section>
      <section className="card stack">
        <h2>Penalties</h2>
        <ul className="plain">
          {game.meta.penaltyTypes.map((p) => (
            <li key={p.id} className="row between">
              <span>{p.label}</span>
              <span className="over">+{p.strokes}</span>
            </li>
          ))}
        </ul>
        <p className="small">{VOTING_RULE}</p>
      </section>
      <section className="card stack">
        <h2>The course</h2>
        <ol className="course">
          {game.meta.holes.map((h, i) => (
            <li key={i}>
              <div className="row between">
                <strong>{h.bar}</strong>
                <span className="par-pill">Par {h.par}</span>
              </div>
              <div className="small">{h.drink || "Drink not set yet"}</div>
              {h.hazard !== "none" && <div className="small muted">{HAZARD_RULES[h.hazard].title}</div>}
              {h.notes && <div className="small muted">{h.notes}</div>}
            </li>
          ))}
        </ol>
      </section>
    </>
  );
}

// ---------------- Admin ----------------

function Admin({ game, act, code, flash, me }: Ctx) {
  const [course, setCourse] = useState<CourseDraft>({
    name: game.meta.name,
    holes: game.meta.holes,
    penaltyTypes: game.meta.penaltyTypes,
  });
  const [players, setPlayers] = useState<{ id?: string; name: string }[]>(game.meta.players);
  const [editFor, setEditFor] = useState(game.meta.players[0]?.id ?? "");

  return (
    <>
      <section className="card stack">
        <h2>Commissioner</h2>
        <p className="small">
          This phone has commissioner powers. To use them on another phone, open this private link there. Don't share
          it with the group.
        </p>
        <ConfirmButton
          className="secondary"
          label="Copy my commissioner link"
          doneLabel="Copied"
          onRun={async () => {
            try {
              await navigator.clipboard.writeText(`${window.location.origin}/g/${code}#admin=${getAdminToken(code)}`);
            } catch {
              throw new Error("Couldn't copy the link on this browser.");
            }
          }}
        />
      </section>

      <section className="stack">
        <h2>Players</h2>
        <div className="card stack">
          {game.meta.players.map((p) => (
            <div key={p.id} className="row between">
              <span>
                {p.name} {p.id === me && <span className="muted small">(this phone)</span>}
              </span>
              {game.claimed.includes(p.id) ? (
                <button className="mini" onClick={() => act({ type: "resetClaim", playerId: p.id }, `${p.name} can pick their name again`).catch(() => {})}>
                  Reset phone
                </button>
              ) : (
                <span className="muted small">Not joined</span>
              )}
            </div>
          ))}
        </div>
        <PlayersEditor players={players} onChange={setPlayers} />
        <button className="primary" onClick={() => act({ type: "updatePlayers", players }, "Players saved").catch(() => {})}>
          Save players
        </button>
      </section>

      <section className="stack">
        <h2>Fix a score</h2>
        <div className="card stack">
          <div className="chips">
            {game.meta.players.map((p) => (
              <button key={p.id} className={`chip ${editFor === p.id ? "active" : ""}`} onClick={() => setEditFor(p.id)}>
                {p.name}
              </button>
            ))}
          </div>
          {game.meta.holes.map((h, i) => (
            <ScoreFix key={`${editFor}-${i}`} hole={i} bar={h.bar} value={game.scores[editFor]?.[i]} onSave={(sips) => act({ type: "score", playerId: editFor, hole: i, sips }, "Score updated")} />
          ))}
        </div>
      </section>

      <section className="stack">
        <h2>Course and penalties</h2>
        <CourseEditor value={course} onChange={setCourse} />
        <button className="primary" onClick={() => act({ type: "updateCourse", ...course }, "Course saved").catch(() => {})}>
          Save course
        </button>
      </section>
    </>
  );
}

function ScoreFix({ hole, bar, value, onSave }: { hole: number; bar: string; value?: number; onSave: (v: number | null) => Promise<unknown> }) {
  const [v, setV] = useState(value === undefined ? "" : String(value));
  useEffect(() => setV(value === undefined ? "" : String(value)), [value]);
  const changed = v !== (value === undefined ? "" : String(value));
  return (
    <div className="row gap">
      <span className="grow small">
        {hole + 1}. {bar}
      </span>
      <input className="strokes" type="number" inputMode="numeric" min={1} max={30} value={v} onChange={(e) => setV(e.target.value)} aria-label={`Sips on hole ${hole + 1}`} />
      <button className="mini" disabled={!changed} onClick={() => onSave(v === "" ? null : Number(v)).catch(() => {})}>
        Save
      </button>
    </div>
  );
}
