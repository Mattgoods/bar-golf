import test from "node:test";
import assert from "node:assert/strict";
import { diffLive } from "./live.ts";
import type { GameState } from "./types.ts";

const base = (o: Partial<GameState> = {}): GameState => ({
  version: 1,
  meta: { code: "X", name: "t", holes: [], penaltyTypes: [], players: [{ id: "a", name: "Ann" }, { id: "b", name: "Bo" }], createdAt: 0 },
  claimed: [],
  scores: {},
  penalties: [],
  photos: [],
  ...o,
});

test("other player's score is reported, mine is not", () => {
  const ev = diffLive(base(), base({ scores: { a: { 0: 3 }, b: { 0: 4 } } }), "a");
  assert.deepEqual(ev.map((e) => e.text), ["Bo put down 4 on hole 1"]);
});

test("no events when nothing changed", () => {
  const s = base({ scores: { b: { 1: 2 } } });
  assert.equal(diffLive(s, s, "a").length, 0);
});

test("new penalty by someone else and its outcome", () => {
  const pen = { id: "p1", targetId: "a", proposerId: "b", label: "Spill", strokes: 3, hole: 0, createdAt: 0, status: "pending" as const, votes: {}, voters: [] };
  const e1 = diffLive(base(), base({ penalties: [pen] }), "a");
  assert.equal(e1[0].text, "Bo called Spill on Ann");
  const e2 = diffLive(base({ penalties: [pen] }), base({ penalties: [{ ...pen, status: "approved" }] }), "a");
  assert.equal(e2[0].text, "Spill on Ann was approved");
});

test("no outcome toast when my own vote settled it", () => {
  const pen = { id: "p1", targetId: "b", proposerId: "b", label: "Spill", strokes: 3, hole: 0, createdAt: 0, status: "pending" as const, votes: {}, voters: ["a"] };
  const next = { ...pen, status: "approved" as const, votes: { a: { vote: "yes" as const, byAdmin: false } } };
  assert.equal(diffLive(base({ penalties: [pen] }), base({ penalties: [next] }), "a").length, 0);
});
