import type { Meta, Penalty, PenaltyStatus, PenaltyView, Vote } from "./types.ts";

export type VoteMap = Record<string, { vote: Vote; byAdmin: boolean }>;

/** Everyone except the penalized player votes. All must say yes; one "no" rejects. */
export function penaltyStatus(p: Penalty, players: string[], votes: VoteMap): PenaltyStatus {
  if (p.override) return p.override;
  const voters = players.filter((id) => id !== p.targetId);
  if (voters.some((id) => votes[id]?.vote === "no")) return "rejected";
  if (voters.every((id) => votes[id]?.vote === "yes")) return "approved";
  return "pending";
}

export function buildPenaltyView(p: Penalty, players: string[], votes: VoteMap): PenaltyView {
  return {
    ...p,
    votes,
    voters: players.filter((id) => id !== p.targetId),
    status: penaltyStatus(p, players, votes),
  };
}

export interface LeaderRow {
  playerId: string;
  name: string;
  sips: number;
  penaltyStrokes: number;
  strokes: number;
  thru: number;
  parPlayed: number;
  toPar: number;
  perHole: (number | null)[]; // sips + approved penalties per hole, null if not played
  holePenalties: number[]; // approved penalty strokes per hole (also counted for unplayed holes)
}

export function leaderboard(
  meta: Meta,
  scores: Record<string, Record<number, number>>,
  penalties: PenaltyView[],
): LeaderRow[] {
  const rows = meta.players.map((pl) => {
    const s = scores[pl.id] ?? {};
    const approved = penalties.filter((p) => p.targetId === pl.id && p.status === "approved");
    let sips = 0;
    let thru = 0;
    let parPlayed = 0;
    const holePenalties = meta.holes.map((_, i) =>
      approved.filter((p) => p.hole === i).reduce((a, p) => a + p.strokes, 0),
    );
    const perHole = meta.holes.map((h, i) => {
      const v = s[i];
      if (typeof v !== "number") return null;
      sips += v;
      thru += 1;
      parPlayed += h.par;
      return v + holePenalties[i];
    });
    const penaltyStrokes = approved.reduce((a, p) => a + p.strokes, 0);
    const strokes = sips + penaltyStrokes;
    return {
      playerId: pl.id,
      name: pl.name,
      sips,
      penaltyStrokes,
      strokes,
      thru,
      parPlayed,
      toPar: strokes - parPlayed,
      perHole,
      holePenalties,
    };
  });
  // players who haven't started go last; the rest by to-par, then holes played
  return rows.sort(
    (a, b) =>
      Number(a.thru === 0) - Number(b.thru === 0) ||
      a.toPar - b.toPar ||
      b.thru - a.thru ||
      a.name.localeCompare(b.name),
  );
}

/** Golf-style positions: ties share a place ("T2"), players who haven't started get none. */
export function rankLabels(rows: LeaderRow[]): string[] {
  const started = rows.filter((r) => r.thru > 0);
  return rows.map((r) => {
    if (r.thru === 0) return "";
    const place = 1 + started.filter((o) => o.toPar < r.toPar).length;
    const tied = started.filter((o) => o.toPar === r.toPar).length > 1;
    return `${tied ? "T" : ""}${place}`;
  });
}

export function formatToPar(n: number): string {
  if (n === 0) return "E";
  return n > 0 ? `+${n}` : `${n}`;
}
