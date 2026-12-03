import { test } from "node:test";
import assert from "node:assert/strict";
import { buildPenaltyView, leaderboard, penaltyStatus, formatToPar } from "./scoring.ts";
import type { Meta, Penalty } from "./types.ts";

const players = ["a", "b", "c", "d", "e"];
const pen: Penalty = { id: "p1", targetId: "a", proposerId: "b", label: "Spill", strokes: 3, hole: 0, createdAt: 1 };
const yes = { vote: "yes" as const, byAdmin: false };
const no = { vote: "no" as const, byAdmin: false };

test("penalty needs every non-target player to approve", () => {
  assert.equal(penaltyStatus(pen, players, { b: yes, c: yes, d: yes }), "pending");
  assert.equal(penaltyStatus(pen, players, { b: yes, c: yes, d: yes, e: yes }), "approved");
  assert.equal(penaltyStatus(pen, players, { b: yes, c: no }), "rejected");
  // target's own vote is ignored
  assert.equal(penaltyStatus(pen, players, { a: no, b: yes, c: yes, d: yes, e: yes }), "approved");
});

test("commissioner override wins", () => {
  assert.equal(penaltyStatus({ ...pen, override: "approved" }, players, { c: no }), "approved");
  assert.equal(penaltyStatus({ ...pen, override: "rejected" }, players, {}), "rejected");
});

test("leaderboard counts sips, approved penalties and par played", () => {
  const meta: Meta = {
    code: "X", name: "t", createdAt: 0, penaltyTypes: [],
    players: [{ id: "a", name: "Al" }, { id: "b", name: "Bo" }],
    holes: [3, 3, 4].map((par) => ({ bar: "x", drink: "", par, hazard: "none" as const, notes: "" })),
  };
  const two = ["a", "b"];
  const approved = buildPenaltyView({ ...pen, targetId: "a", proposerId: "b" }, two, { b: yes });
  const pending = buildPenaltyView({ ...pen, id: "p2", targetId: "b", proposerId: "a" }, two, {});
  const rows = leaderboard(meta, { a: { 0: 2, 1: 3 }, b: { 0: 4 } }, [approved, pending]);
  const al = rows.find((r) => r.playerId === "a")!;
  const bo = rows.find((r) => r.playerId === "b")!;
  assert.deepEqual([al.strokes, al.thru, al.toPar, al.perHole], [8, 2, 2, [5, 3, null]]);
  assert.deepEqual([bo.strokes, bo.thru, bo.toPar], [4, 1, 1]);
  assert.equal(rows[0].playerId, "b");
});

test("formatToPar", () => {
  assert.equal(formatToPar(0), "E");
  assert.equal(formatToPar(2), "+2");
  assert.equal(formatToPar(-1), "-1");
});
