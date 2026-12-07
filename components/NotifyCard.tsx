"use client";

import { useCallback, useEffect, useState } from "react";
import { authHeaders, getAdminToken, getPlayerToken, setAdminToken, setPlayerToken } from "@/lib/client.ts";
import { ConfirmButton } from "./ConfirmButton.tsx";

let savedTimer = 0;
import { DEFAULT_PREFS, NOTIFY_KINDS, type NotifyPrefs } from "@/lib/notify.ts";

/*
 * Phone notifications.
 * iPhones only allow web push for apps added to the Home Screen, and that Home
 * Screen app has its own storage, separate from Safari. So while showing the
 * install steps we put this phone's player (and commissioner) token in the page
 * URL and the manifest's start_url; the Home Screen app reads them on first open
 * (takeInstallParams) and then drops them from the address.
 */

const prefsKey = (code: string) => `bg:n:${code}`;
const dismissKey = (code: string) => `bg:nd:${code}`;

function read(key: string) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function write(key: string, v: string | null) {
  try {
    if (v === null) localStorage.removeItem(key);
    else localStorage.setItem(key, v);
  } catch {}
}

/** Picks up identity carried over from Safari. Returns true if the URL should be cleaned. */
export function takeInstallParams(code: string): boolean {
  const q = new URLSearchParams(window.location.search);
  const join = q.get("join");
  const adm = q.get("adm");
  if (join && /^[\w-]+:[\w-]+$/.test(join) && !getPlayerToken(code)) setPlayerToken(code, join);
  if (adm && /^[\w-]+$/.test(adm) && !getAdminToken(code)) setAdminToken(code, adm);
  return !!(join || adm);
}

function installUrl(code: string) {
  const q = new URLSearchParams();
  const p = getPlayerToken(code);
  const a = getAdminToken(code);
  if (p) q.set("join", p);
  if (a) q.set("adm", a);
  const s = q.toString();
  return `/g/${code}${s ? `?${s}` : ""}`;
}

function setManifest(start: string) {
  let link = document.querySelector<HTMLLinkElement>('link[rel="manifest"]');
  if (!link) {
    link = document.createElement("link");
    link.rel = "manifest";
    document.head.appendChild(link);
  }
  link.href = `/api/manifest?start=${encodeURIComponent(start)}`;
}

// .muted inside cards is overridden by a dark-background rule; set the colour directly.
// Rendered after the tab content in <main> (a flex column) but shown first.
const top = { order: 9 };
const mutedStyle = { color: "var(--soft)" };

const isIOS = () =>
  /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const isStandalone = () =>
  window.matchMedia("(display-mode: standalone)").matches ||
  (navigator as unknown as { standalone?: boolean }).standalone === true;
const canPush = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

function b64ToBytes(b64: string) {
  const pad = "=".repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

async function registration() {
  return navigator.serviceWorker.register("/sw.js");
}

type Status = "loading" | "install" | "unsupported" | "blocked" | "off" | "on";

export function NotifyCard({ code, me, compact = false }: { code: string; me: string | null; compact?: boolean }) {
  const [status, setStatus] = useState<Status>("loading");
  const [prefs, setPrefs] = useState<NotifyPrefs>(DEFAULT_PREFS);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [saved, setSaved] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [showSteps, setShowSteps] = useState(false);

  useEffect(() => {
    setDismissed(read(dismissKey(code)) === "1");
    try {
      const saved = read(prefsKey(code));
      if (saved) setPrefs({ ...DEFAULT_PREFS, ...JSON.parse(saved) });
    } catch {}
    (async () => {
      // Keep the manifest pointed at this round, signed in as this phone's player.
      setManifest(installUrl(code));
      if (!canPush()) {
        setStatus(isIOS() && !isStandalone() ? "install" : "unsupported");
        return;
      }
      if (Notification.permission === "denied") return setStatus("blocked");
      try {
        const reg = await registration();
        const sub = await reg.pushManager.getSubscription();
        setStatus(sub && Notification.permission === "granted" ? "on" : "off");
      } catch {
        setStatus("off");
      }
    })();
  }, [code, me]);

  const send = useCallback(
    async (action: "save" | "test" | "remove", sub: PushSubscription, p: NotifyPrefs) => {
      const res = await fetch(`/api/games/${code}/push`, {
        method: "POST",
        headers: { "content-type": "application/json", ...authHeaders(code) },
        body: JSON.stringify({ action, subscription: sub.toJSON(), prefs: p }),
      });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || "Couldn't reach the server");
    },
    [code],
  );

  async function turnOn() {
    setBusy(true);
    setMsg("");
    try {
      const perm = await Notification.requestPermission();
      if (perm !== "granted") {
        setStatus(perm === "denied" ? "blocked" : "off");
        return;
      }
      const reg = await registration();
      await navigator.serviceWorker.ready;
      const { publicKey } = await (await fetch("/api/push", { cache: "no-store" })).json();
      const sub =
        (await reg.pushManager.getSubscription()) ??
        (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(publicKey) }));
      await send("test", sub, prefs);
      setStatus("on");
      setMsg("Done. You should get a test notification now.");
    } catch (e) {
      setMsg((e as Error).message || "Something went wrong");
    } finally {
      setBusy(false);
    }
  }

  async function withSub(fn: (sub: PushSubscription) => Promise<void>) {
    setBusy(true);
    setMsg("");
    try {
      const sub = await (await registration()).pushManager.getSubscription();
      if (!sub) {
        setStatus("off");
        return;
      }
      await fn(sub);
    } catch (e) {
      setMsg((e as Error).message || "Something went wrong");
    } finally {
      setBusy(false);
    }
  }

  function toggle(kind: keyof NotifyPrefs) {
    const next = { ...prefs, [kind]: !prefs[kind] };
    setPrefs(next);
    write(prefsKey(code), JSON.stringify(next));
    withSub(async (sub) => {
      await send("save", sub, next);
      setSaved(true);
      window.clearTimeout(savedTimer);
      savedTimer = window.setTimeout(() => setSaved(false), 1600);
    });
  }

  function openSteps() {
    setShowSteps(true);
    // Whatever address the Home Screen icon saves should sign this phone back in.
    const url = installUrl(code);
    history.replaceState(null, "", url);
    setManifest(url);
  }

  if (status === "loading") return null;

  if (compact) {
    if (dismissed || status === "unsupported") return null;
    if (status === "on") {
      if (!msg) return null;
      return (
        <section className="card stack" style={top}>
          <strong>Notifications are on</strong>
          <span className="small" style={mutedStyle}>
            {msg} Pick what pings you under Rules.
          </span>
        </section>
      );
    }
    return (
      <section className="card stack" style={top}>
        <div className="row between">
          <strong>Get pinged when stuff happens</strong>
          <button
            className="link small" style={mutedStyle}
            onClick={() => {
              write(dismissKey(code), "1");
              setDismissed(true);
            }}
          >
            Not now
          </button>
        </div>
        <span className="small" style={mutedStyle}>Hole finished, penalty votes, lead changes and photos, right on your lock screen.</span>
        <Body />
      </section>
    );
  }

  return (
    <section className="card stack" style={top}>
      <div className="row between">
        <h2>Notifications</h2>
        <span className={`saved-tag${saved ? " show" : ""}`} aria-live="polite">
          {saved ? "Saved ✓" : ""}
        </span>
      </div>
      <Body />
    </section>
  );

  function Body() {
    if (status === "install") {
      return showSteps ? (
        <ol className="stack small" style={{ paddingLeft: 20, margin: 0 }}>
          <li>
            Tap the <strong>Share</strong> button in Safari (the square with the arrow).
          </li>
          <li>
            Scroll down and tap <strong>Add to Home Screen</strong>, then <strong>Add</strong>.
          </li>
          <li>Open Bar Golf from the new icon on your Home Screen. You&apos;ll still be you.</li>
          <li>
            Tap <strong>Turn on notifications</strong> there and allow them.
          </li>
          <li style={mutedStyle}>Needs iOS 16.4 or newer.</li>
        </ol>
      ) : (
        <button className="button primary" onClick={openSteps}>
          Set up notifications
        </button>
      );
    }
    if (status === "unsupported") {
      return <span className="small" style={mutedStyle}>This browser can&apos;t do notifications. Try Chrome on Android, or Safari on iPhone.</span>;
    }
    if (status === "blocked") {
      return (
        <span className="small" style={mutedStyle}>
          Notifications are blocked for Bar Golf. Turn them on in your phone&apos;s Settings, under Notifications, then come back.
        </span>
      );
    }
    if (status === "off") {
      return (
        <>
          <button className="button primary" disabled={busy} onClick={turnOn}>
            {busy ? "Turning on…" : "Turn on notifications"}
          </button>
          {msg && <span className="small error">{msg}</span>}
        </>
      );
    }
    // on
    return (
      <>
        <span className="small" style={mutedStyle}>Pick what pings this phone.</span>
        {NOTIFY_KINDS.map((k) => (
          <button
            key={k.id}
            type="button"
            role="switch"
            aria-checked={prefs[k.id]}
            className="setting-row"
            onClick={() => toggle(k.id)}
          >
            <span className="setting-text">
              <strong>{k.label}</strong>
              {k.hint && <span>{k.hint}</span>}
            </span>
            <span className={`switch${prefs[k.id] ? " on" : ""}`} aria-hidden="true">
              <span className="knob" />
            </span>
          </button>
        ))}
        <div className="row gap wrap">
          <ConfirmButton
            className="button secondary mini"
            disabled={busy}
            label="Send a test"
            doneLabel="Sent"
            onRun={async () => {
              const sub = await (await registration()).pushManager.getSubscription();
              if (!sub) {
                setStatus("off");
                throw new Error("Notifications are off on this phone.");
              }
              await send("test", sub, prefs);
            }}
          />
          <ConfirmButton
            className="button secondary mini"
            disabled={busy}
            label="Turn off all"
            doneLabel="Turned off"
            onRun={async () => {
              const sub = await (await registration()).pushManager.getSubscription();
              if (sub) {
                await send("remove", sub, prefs);
                await sub.unsubscribe();
              }
            }}
            onDone={() => setStatus("off")}
          />
        </div>
        {msg && <span className="small" style={mutedStyle}>{msg}</span>}
      </>
    );
  }
}
