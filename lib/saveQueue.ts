"use client";

import { api } from "./client.ts";

/**
 * Score saves that never get lost. A change is stored on the phone straight away, sent after a short pause
 * (so quick taps become one save), and retried until the server has it: on reconnect, on coming back to the app,
 * and every few seconds. Stored items also survive closing the page.
 */
export type SaveStatus = "idle" | "waiting" | "saving" | "saved" | "failed";
interface Item {
  code: string;
  hole: number;
  sips: number;
  seq: number;
}

const items = new Map<string, Item>();
const status = new Map<string, SaveStatus>();
const timers = new Map<string, number>();
const listeners = new Set<() => void>();
let seq = 0;
let started = false;
let onSaved: ((code: string) => void) | null = null;

const k = (code: string, hole: number) => `${code}:${hole}`;
const storeKey = (code: string) => `bg:q:${code}`;

function persist(code: string) {
  const list = [...items.values()].filter((i) => i.code === code);
  try {
    if (list.length) localStorage.setItem(storeKey(code), JSON.stringify(list));
    else localStorage.removeItem(storeKey(code));
  } catch {}
}
function set(key: string, s: SaveStatus) {
  status.set(key, s);
  listeners.forEach((l) => l());
}

export const getStatus = (code: string, hole: number): SaveStatus => status.get(k(code, hole)) ?? "idle";
export const peekPending = (code: string, hole: number): number | undefined => items.get(k(code, hole))?.sips;
export function subscribe(l: () => void) {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}
export const setSavedHandler = (fn: ((code: string) => void) | null) => {
  onSaved = fn;
};

async function send(key: string) {
  const it = items.get(key);
  if (!it) return;
  set(key, "saving");
  try {
    await api(it.code, { type: "score", hole: it.hole, sips: it.sips });
    onSaved?.(it.code);
    if (items.get(key)?.seq === it.seq) {
      items.delete(key);
      persist(it.code);
      set(key, "saved");
    } // otherwise a newer tap is already queued and has its own timer
  } catch {
    if (items.get(key)?.seq === it.seq) {
      set(key, "failed");
      window.clearTimeout(timers.get(key));
      timers.set(key, window.setTimeout(() => send(key), 5000));
    }
  }
}

function retryFailed() {
  for (const [key, s] of status) if (s === "failed") send(key);
}

function start() {
  if (started || typeof window === "undefined") return;
  started = true;
  window.addEventListener("online", retryFailed);
  document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && retryFailed());
}

export function queueScore(code: string, hole: number, sips: number, delay = 600) {
  start();
  const key = k(code, hole);
  items.set(key, { code, hole, sips, seq: ++seq });
  persist(code);
  window.clearTimeout(timers.get(key));
  set(key, "waiting");
  timers.set(key, window.setTimeout(() => send(key), delay));
}

/** Send now (used when leaving a hole or screen). */
export function flushScore(code: string, hole: number) {
  const key = k(code, hole);
  const s = status.get(key);
  if (items.has(key) && (s === "waiting" || s === "failed")) {
    window.clearTimeout(timers.get(key));
    send(key);
  }
}

/** Pick up anything left unsent from an earlier visit. */
export function resumeQueue(code: string) {
  start();
  try {
    const raw = localStorage.getItem(storeKey(code));
    if (!raw) return;
    for (const it of JSON.parse(raw) as Item[]) {
      const key = k(code, it.hole);
      if (!items.has(key)) {
        items.set(key, { ...it, seq: ++seq });
        send(key);
      }
    }
  } catch {}
}
