import type { GameState } from "./types.ts";

export interface LiveEvent {
  key: string;
  text: string;
  kind: "score" | "penalty" | "vote" | "photo";
  playerId?: string; // whose row to flash on the Board
}

/** What changed between two polls that someone else did. My own actions are left out. */
export function diffLive(prev: GameState, next: GameState, me: string | null): LiveEvent[] {
  const out: LiveEvent[] = [];
  const name = (id: string) => next.meta.players.find((p) => p.id === id)?.name ?? "Someone";
  for (const p of next.meta.players) {
    if (p.id === me) continue;
    const a = prev.scores[p.id] || {};
    const b = next.scores[p.id] || {};
    for (const h of Object.keys(b)) {
      const i = Number(h);
      if (b[i] !== a[i]) out.push({ key: `s:${p.id}:${i}:${b[i]}`, kind: "score", playerId: p.id, text: `${p.name} put down ${b[i]} on hole ${i + 1}` });
    }
  }
  const before = new Map(prev.penalties.map((x) => [x.id, x]));
  for (const pen of next.penalties) {
    const old = before.get(pen.id);
    if (!old && pen.proposerId !== me) {
      out.push({ key: `p:${pen.id}`, kind: "penalty", text: `${pen.proposerId === "admin" ? "The commissioner" : name(pen.proposerId)} called ${pen.label} on ${name(pen.targetId)}` });
    } else if (old && old.status === "pending" && pen.status !== "pending" && !(me && pen.votes[me] && !old.votes[me])) {
      // (skipped when my own vote just settled it: I already saw that in place)
      out.push({ key: `v:${pen.id}:${pen.status}`, kind: "vote", text: `${pen.label} on ${name(pen.targetId)} was ${pen.status}` });
    }
  }
  const seen = new Set(prev.photos.map((x) => x.id));
  for (const ph of next.photos) {
    if (!seen.has(ph.id) && ph.playerId !== me) out.push({ key: `ph:${ph.id}`, kind: "photo", text: `${name(ph.playerId)} added a photo on hole ${ph.hole + 1}` });
  }
  return out;
}
