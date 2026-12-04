import { test } from "node:test";
import assert from "node:assert/strict";
import { buildPenaltyView } from "./scoring.ts";
import { DEFAULT_PREFS, diffEvents, leaderEvent, wants } from "./notify.ts";
import type { GameState, Meta, Penalty } from "./types.ts";

const meta: Meta = {
  code: "TEST1",
  name: "Test",
  createdAt: 0,
  penaltyTypes: [],
  players: ["a", "b", "c"].map((id) => ({ id, name: id.toUpperCase() })),
  holes: [
    { bar: "Pub One", drink: "Lager", par: 3, hazard: "none", notes: "" },
    { bar: "Pub Two", drink: "Cider", par: 4, hazard: "none", notes: "" },
  ],
};
const ids = meta.players.map((p) => p.id);
const state = (scores: GameState["scores"], pens: GameState["penalties"] = []): GameState => ({
  version: 1,
  meta,
  claimed: ids,
  scores,
  penalties: pens,
  photos: [],
});
const pen: Penalty = { id: "p1", targetId: "a", proposerId: "b", label: "Spill", strokes: 3, hole: 0, createdAt: 1 };
const yes = { vote: "yes" as const, byAdmin: false };

test("first score on a hole pings everyone but that player", () => {
  const ev = diffEvents(state({}), state({ a: { 0: 4 } }), "a");
  assert.equal(ev.length, 1);
  assert.equal(ev[0].kind, "hole");
  assert.equal(ev[0].title, "A finished Pub One");
  assert.match(ev[0].body, /4 sips \(\+1 on the hole\)\. Now \+1 thru 1/);
  assert.equal(wants(ev[0], "a", DEFAULT_PREFS), false);
  assert.equal(wants(ev[0], "b", DEFAULT_PREFS), true);
  assert.equal(wants(ev[0], "b", { ...DEFAULT_PREFS, hole: false }), false);
});

test("editing an existing score is quiet", () => {
  assert.equal(diffEvents(state({ a: { 0: 4 } }), state({ a: { 0: 5 } }), "a").length, 0);
});

test("new penalty asks the voters who haven't voted and tells the target", () => {
  const view = buildPenaltyView(pen, ids, { b: yes });
  const ev = diffEvents(state({}), state({}, [view]), "b");
  const vote = ev.find((e) => e.kind === "vote" && e.to !== "all" && e.to.includes("c"))!;
  assert.deepEqual(vote.to, ["c"]);
  const target = ev.find((e) => e.kind === "vote" && e.to !== "all" && e.to.includes("a"))!;
  assert.ok(target);
  assert.equal(wants(vote, "b", DEFAULT_PREFS), false);
});

test("penalty decision goes to everyone", () => {
  const before = buildPenaltyView(pen, ids, { b: yes });
  const after = buildPenaltyView(pen, ids, { b: yes, c: yes });
  const ev = diffEvents(state({}, [before]), state({}, [after]), "c");
  assert.equal(ev.length, 1);
  assert.equal(ev[0].kind, "penalty");
  assert.equal(ev[0].title, "Penalty: A +3");
});

test("lead change only fires for an outright new leader", () => {
  // only one player has played: no leader yet
  assert.equal(leaderEvent(state({ a: { 0: 3 } }), null).event, null);
  const s = state({ a: { 0: 3 }, b: { 0: 5 } });
  const first = leaderEvent(s, null);
  assert.equal(first.leader, "a");
  assert.equal(first.event?.title, "A takes the lead");
  assert.equal(leaderEvent(s, "a").event, null);
  // tie: quiet, keeps last leader
  assert.equal(leaderEvent(state({ a: { 0: 3 }, b: { 0: 3 } }), "a").event, null);
  assert.equal(leaderEvent(state({ a: { 0: 6 }, b: { 0: 3 } }), "a").leader, "b");
});
