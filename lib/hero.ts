import type { Hole } from "./types.ts";
import type { LeaderRow } from "./scoring.ts";

/** A real minus sign for big numbers: −2, E, +3. */
export const bigToPar = (n: number) => (n === 0 ? "E" : n > 0 ? `+${n}` : `−${Math.abs(n)}`);

export const ordinal = (n: number) => {
  const v = n % 100;
  if (v >= 11 && v <= 13) return `${n}th`;
  return `${n}${["th", "st", "nd", "rd"][n % 10] ?? "th"}`;
};

export interface Hero {
  name: string;
  playerId: string;
  toPar: number;
  sips: number;
  started: boolean;
  /** "2nd of 5 · thru 3 holes · 1 back of Sam" and friends */
  subline: string;
  /** per-hole segment state for the progress row */
  segments: ("under" | "par" | "over" | "current" | "todo")[];
  /** hole to open when the hero is tapped */
  holeIndex: number;
}

/** Everything the Board hero needs, as plain data so it can be tested. */
export function heroSummary(rows: LeaderRow[], holes: Hole[], meId: string | null): Hero | null {
  if (!rows.length) return null;
  const me = (meId && rows.find((r) => r.playerId === meId)) || rows[0];
  const started = rows.filter((r) => r.thru > 0);
  const firstTodo = me.perHole.findIndex((v) => v === null);
  const holeIndex = firstTodo === -1 ? holes.length - 1 : firstTodo;

  const segments = holes.map((h, i) => {
    const v = me.perHole[i];
    if (v === null) return i === holeIndex && firstTodo !== -1 ? "current" : "todo";
    return v < h.par ? "under" : v > h.par ? "over" : "par";
  }) as Hero["segments"];

  let subline: string;
  if (me.thru === 0) {
    const h = holes[0];
    subline = `Not started \u00b7 Hole 1 is ${h?.bar ?? "Bar 1"}, par ${h?.par ?? 3}`;
  } else {
    const ahead = started.filter((o) => o.toPar < me.toPar);
    const place = 1 + ahead.length;
    const tiedWith = started.filter((o) => o.playerId !== me.playerId && o.toPar === me.toPar);
    const thru = `thru ${me.thru} ${me.thru === 1 ? "hole" : "holes"}`;
    if (place === 1 && tiedWith.length) {
      subline = `Tied for 1st with ${tiedWith.map((t) => t.name).join(" and ")} \u00b7 ${thru}`;
    } else if (place === 1) {
      const next = started.filter((o) => o.playerId !== me.playerId).sort((a, b) => a.toPar - b.toPar)[0];
      subline = `${next ? `Leading by ${next.toPar - me.toPar}` : "Leading"} \u00b7 ${thru}`;
    } else {
      const nearest = [...ahead].sort((a, b) => b.toPar - a.toPar)[0];
      const pos = `${tiedWith.length ? "Tied for " : ""}${ordinal(place)} of ${rows.length}`;
      subline = `${pos} \u00b7 ${thru} \u00b7 ${me.toPar - nearest.toPar} back of ${nearest.name}`;
    }
  }

  return {
    name: me.name,
    playerId: me.playerId,
    toPar: me.toPar,
    sips: me.strokes,
    started: me.thru > 0,
    subline,
    segments,
    holeIndex,
  };
}
