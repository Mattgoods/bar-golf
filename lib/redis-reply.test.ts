import { test } from "node:test";
import assert from "node:assert/strict";
import { pairsToRecord } from "./redis-reply.ts";

test("HGETALL flat array from Upstash becomes a map", () => {
  assert.deepEqual(pairsToRecord(["a|0", "4", "pen1", '{"x":1}']), { "a|0": "4", pen1: '{"x":1}' });
});
test("object replies and empty replies still work", () => {
  assert.deepEqual(pairsToRecord({ f: { x: 1 }, g: "2" }), { f: '{"x":1}', g: "2" });
  assert.deepEqual(pairsToRecord(null), {});
  assert.deepEqual(pairsToRecord([]), {});
});
