import { test } from "node:test";
import assert from "node:assert/strict";
import { bigToPar, heroSummary, ordinal } from "./hero.ts";
import type { LeaderRow } from "./scoring.ts";
import type { Hole } from "./types.ts";

const holes: Hole[] = [1, 2, 3].map((i) => ({ bar: `Bar ${i}`, drink: "", par: 3, hazard: "none", notes: "" }));
const row = (id: string, name: string, toPar: number, thru: number): LeaderRow => ({
  playerId: id, name, sips: 0, penaltyStrokes: 0, strokes: 3 * thru + toPar, thru, parPlayed: 3 * thru, toPar,
  perHole: holes.map((_, i) => (i < thru ? 3 : null)), holePenalties: [0, 0, 0],
});

test("bigToPar uses a real minus", () => {
  assert.equal(bigToPar(-2), "−2");
  assert.equal(bigToPar(0), "E");
  assert.equal(bigToPar(3), "+3");
});
test("ordinals", () => {
  assert.deepEqual([1, 2, 3, 4, 11, 12, 21, 22].map(ordinal), ["1st", "2nd", "3rd", "4th", "11th", "12th", "21st", "22nd"]);
});
test("not started", () => {
  const h = heroSummary([row("a", "Ann", 0, 0)], holes, "a")!;
  assert.equal(h.subline, "Not started · Hole 1 is Bar 1, par 3");
  assert.deepEqual(h.segments, ["current", "todo", "todo"]);
});
test("leading, tied and trailing", () => {
  const rows = [row("a", "Ann", -2, 2), row("b", "Bo", 1, 2), row("c", "Cy", 1, 3)];
  assert.equal(heroSummary(rows, holes, "a")!.subline, "Leading by 3 · thru 2 holes");
  assert.equal(heroSummary(rows, holes, "b")!.subline, "Tied for 2nd of 3 · thru 2 holes · 3 back of Ann");
  const tie = [row("a", "Ann", 0, 1), row("b", "Bo", 0, 1)];
  assert.equal(heroSummary(tie, holes, "a")!.subline, "Tied for 1st with Bo · thru 1 hole");
});
test("trailing names who is next ahead", () => {
  const rows = [row("a", "Ann", -1, 2), row("b", "Bo", 0, 2), row("c", "Cy", 2, 2)];
  assert.equal(heroSummary(rows, holes, "c")!.subline, "3rd of 3 · thru 2 holes · 2 back of Bo");
});
