import { test } from "node:test";
import assert from "node:assert/strict";
import { dayLabel, plural, timeAgo } from "./format.ts";

const now = new Date(2026, 11, 4, 21, 0).getTime();
test("plural", () => {
  assert.equal(plural(1, "sip"), "1 sip");
  assert.equal(plural(3, "penalty stroke"), "3 penalty strokes");
  assert.equal(plural(2, "penalty", "penalties"), "2 penalties");
});
test("timeAgo", () => {
  assert.equal(timeAgo(now - 30_000, now), "just now");
  assert.equal(timeAgo(now - 5 * 60_000, now), "5 min ago");
  assert.equal(timeAgo(now - 90 * 60_000, now), "1.5 hours ago");
  assert.equal(timeAgo(now - 60 * 60_000, now), "1 hour ago");
});
test("dayLabel", () => {
  assert.equal(dayLabel(now - 3600_000, now), "Today");
  assert.equal(dayLabel(new Date(2026, 11, 3, 23).getTime(), now), "Yesterday");
  assert.equal(dayLabel(new Date(2026, 10, 20).getTime(), now).includes("2026"), false);
  assert.equal(dayLabel(new Date(2025, 10, 20).getTime(), now).includes("2025"), true);
});
