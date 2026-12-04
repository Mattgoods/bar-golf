/** Display-only formatting helpers: plural words, day labels and "how long ago" times. */

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

/** Today, Yesterday, Tuesday (2 to 6 days ago), otherwise Dec 3 (with the year if it isn't this year). */
export function dayLabel(ts: number, now = Date.now()): string {
  const d = new Date(ts);
  const n = new Date(now);
  const days = Math.round((startOfDay(n) - startOfDay(d)) / 86_400_000);
  if (days === 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days >= 2 && days <= 6) return d.toLocaleDateString(undefined, { weekday: "long" });
  return d.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    ...(d.getFullYear() !== n.getFullYear() ? { year: "numeric" } : {}),
  });
}

/** just now, 5 min ago, 2.5 hours ago, then the day label. */
export function timeAgo(ts: number, now = Date.now()): string {
  const s = Math.max(0, (now - ts) / 1000);
  if (s < 90) return "just now";
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  const h = s / 3600;
  if (h < 12) {
    const v = Math.round(h * 10) / 10;
    return `${v} ${v === 1 ? "hour" : "hours"} ago`;
  }
  return dayLabel(ts, now);
}

/** Full timestamp for tooltips. */
export const fullTime = (ts: number) =>
  new Date(ts).toLocaleString(undefined, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
