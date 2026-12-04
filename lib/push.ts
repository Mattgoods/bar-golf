import { createHash } from "node:crypto";
import webpush, { type PushSubscription } from "web-push";
import { getStore } from "./store.ts";
import { getState } from "./game.ts";
import { cleanPrefs, diffEvents, leaderEvent, photoEvent, wants, type NotifyEvent, type NotifyPrefs } from "./notify.ts";
import type { GameState } from "./types.ts";

const k = (code: string, part: string) => `g:${code}:${part}`;
const VAPID_KEY = "push:vapid";
const SUBJECT = "https://bar-golf-pi.vercel.app";

interface SubRecord {
  sub: PushSubscription;
  playerId: string | null;
  prefs: NotifyPrefs;
}

/** VAPID keys are made once and kept in the database, so there's nothing to configure. */
export async function getVapid(): Promise<{ publicKey: string; privateKey: string }> {
  const s = getStore();
  const raw = await s.get(VAPID_KEY);
  if (raw) return JSON.parse(raw);
  const keys = webpush.generateVAPIDKeys();
  await s.setNx(VAPID_KEY, JSON.stringify(keys));
  return JSON.parse((await s.get(VAPID_KEY))!);
}

const subId = (endpoint: string) => createHash("sha256").update(endpoint).digest("hex").slice(0, 32);

export function cleanSubscription(raw: unknown): PushSubscription {
  const r = raw as PushSubscription | null;
  if (
    !r ||
    typeof r.endpoint !== "string" ||
    !/^https:\/\//.test(r.endpoint) ||
    r.endpoint.length > 1000 ||
    typeof r.keys?.p256dh !== "string" ||
    typeof r.keys?.auth !== "string"
  ) {
    throw new Error("Bad subscription");
  }
  return { endpoint: r.endpoint, keys: { p256dh: r.keys.p256dh.slice(0, 200), auth: r.keys.auth.slice(0, 100) } };
}

export async function saveSubscription(code: string, sub: PushSubscription, playerId: string | null, prefs: unknown) {
  const rec: SubRecord = { sub, playerId, prefs: cleanPrefs(prefs) };
  await getStore().hset(k(code, "push"), subId(sub.endpoint), JSON.stringify(rec));
}

export async function removeSubscription(code: string, endpoint: string) {
  await getStore().hdel(k(code, "push"), subId(endpoint));
}

async function subscriptions(code: string): Promise<Record<string, SubRecord>> {
  const raw = await getStore().hgetall(k(code, "push"));
  const out: Record<string, SubRecord> = {};
  for (const [id, v] of Object.entries(raw)) {
    try {
      out[id] = JSON.parse(String(v));
    } catch {}
  }
  return out;
}

export async function hasSubscriptions(code: string) {
  return Object.keys(await getStore().hgetall(k(code, "push"))).length > 0;
}

async function sendOne(code: string, id: string, rec: SubRecord, e: NotifyEvent | { title: string; body: string; tag: string }) {
  const { publicKey, privateKey } = await getVapid();
  const payload = JSON.stringify({ title: e.title, body: e.body, tag: e.tag, url: `/g/${code}` });
  try {
    await webpush.sendNotification(rec.sub, payload, {
      vapidDetails: { subject: SUBJECT, publicKey, privateKey },
      TTL: 60 * 30,
      urgency: "high",
      topic: e.tag.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 32) || undefined,
    });
  } catch (err) {
    const status = (err as { statusCode?: number }).statusCode;
    if (status === 404 || status === 410) await getStore().hdel(k(code, "push"), id);
    else console.error("push failed", status, (err as Error).message);
  }
}

export async function sendEvents(code: string, events: NotifyEvent[]) {
  if (!events.length) return;
  const subs = await subscriptions(code);
  const jobs: Promise<void>[] = [];
  for (const [id, rec] of Object.entries(subs)) {
    for (const e of events) {
      if (wants(e, rec.playerId, cleanPrefs(rec.prefs))) jobs.push(sendOne(code, id, rec, e));
    }
  }
  await Promise.allSettled(jobs);
}

export async function sendTest(code: string, endpoint: string) {
  const subs = await subscriptions(code);
  const id = subId(endpoint);
  const rec = subs[id];
  if (!rec) throw new Error("This phone isn't signed up yet");
  await sendOne(code, id, rec, { title: "Bar Golf", body: "Notifications are on. See you at the first tee.", tag: "test" });
}

/** Snapshot to diff against, or null when no phone has notifications on (so nothing extra runs). */
export async function snapshotForNotify(code: string): Promise<GameState | null> {
  try {
    if (!(await hasSubscriptions(code))) return null;
    return await getState(code);
  } catch (e) {
    console.error("notify snapshot failed", e);
    return null;
  }
}

/** Compares against the snapshot and pings phones. Never throws. */
export async function notifyAfterChange(code: string, before: GameState, actorId: string | null) {
  try {
    const after = await getState(code);
    const events = diffEvents(before, after, actorId);
    const s = getStore();
    const last = await s.get(k(code, "leader"));
    const lead = leaderEvent(after, last);
    if (lead.event) {
      events.push(lead.event);
      await s.set(k(code, "leader"), lead.leader!);
    }
    await sendEvents(code, events);
  } catch (e) {
    console.error("notify failed", e);
  }
}

export async function notifyPhoto(code: string, playerId: string, hole: number) {
  try {
    if (!(await hasSubscriptions(code))) return;
    await sendEvents(code, [photoEvent(await getState(code), playerId, hole)]);
  } catch (e) {
    console.error("notify failed", e);
  }
}
