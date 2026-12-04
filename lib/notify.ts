import { formatToPar, leaderboard } from "./scoring.ts";
import type { GameState } from "./types.ts";

/** Kinds of phone notification. Each phone can switch any of them off. */
export type NotifyKind = "hole" | "vote" | "penalty" | "leader" | "photo";

export const NOTIFY_KINDS: { id: NotifyKind; label: string; hint: string }[] = [
  { id: "hole", label: "Someone finishes a hole", hint: "Their sips and where they stand" },
  { id: "vote", label: "A penalty needs your vote", hint: "Also when one is proposed against you" },
  { id: "penalty", label: "A penalty is approved or thrown out", hint: "" },
  { id: "leader", label: "New leader", hint: "When someone takes the lead outright" },
  { id: "photo", label: "Photo posted", hint: "" },
];

export type NotifyPrefs = Record<NotifyKind, boolean>;
export const DEFAULT_PREFS: NotifyPrefs = { hole: true, vote: true, penalty: true, leader: true, photo: true };

export function cleanPrefs(raw: unknown): NotifyPrefs {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const out = { ...DEFAULT_PREFS };
  for (const k of NOTIFY_KINDS) if (typeof r[k.id] === "boolean") out[k.id] = r[k.id] as boolean;
  return out;
}

export interface NotifyEvent {
  kind: NotifyKind;
  /** Player ids who get it. "all" means every phone. */
  to: string[] | "all";
  /** Player ids who never get it (usually whoever caused it). */
  except: string[];
  title: string;
  body: string;
  /** Same tag replaces an older notification instead of stacking. */
  tag: string;
}

const nameOf = (g: GameState, id: string) =>
  id === "admin" ? "The commissioner" : g.meta.players.find((p) => p.id === id)?.name ?? "Someone";

/** The player leading outright among those who have played, or null on a tie or before anyone plays. */
export function soleLeader(g: GameState): string | null {
  const played = leaderboard(g.meta, g.scores, g.penalties).filter((r) => r.thru > 0);
  if (played.length < 2) return null;
  if (played[0].toPar === played[1].toPar) return null;
  return played[0].playerId;
}

/**
 * Works out what to tell phones by comparing the round before and after one change.
 * `actorId` is whoever made the change; they don't get pinged about their own move.
 */
export function diffEvents(before: GameState, after: GameState, actorId: string | null): NotifyEvent[] {
  const out: NotifyEvent[] = [];
  const except = actorId ? [actorId] : [];
  const rows = leaderboard(after.meta, after.scores, after.penalties);

  // someone finished a hole (first score for that hole, not an edit)
  for (const [pid, holes] of Object.entries(after.scores)) {
    for (const [h, sips] of Object.entries(holes)) {
      const hole = Number(h);
      if (before.scores[pid]?.[hole] !== undefined) continue;
      const info = after.meta.holes[hole];
      if (!info) continue;
      const row = rows.find((r) => r.playerId === pid);
      const onHole = formatToPar(sips - info.par);
      const standing = row ? ` Now ${formatToPar(row.toPar)} thru ${row.thru}.` : "";
      out.push({
        kind: "hole",
        to: "all",
        except: [pid, ...except],
        title: `${nameOf(after, pid)} finished ${info.bar}`,
        body: `${sips} sip${sips === 1 ? "" : "s"} (${onHole} on the hole).${standing}`,
        tag: `hole-${pid}-${hole}`,
      });
    }
  }

  const beforePens = new Map(before.penalties.map((p) => [p.id, p]));
  for (const p of after.penalties) {
    const prev = beforePens.get(p.id);
    const bar = after.meta.holes[p.hole]?.bar ?? `hole ${p.hole + 1}`;
    const target = nameOf(after, p.targetId);
    const what = `${p.label}, +${p.strokes} at ${bar}`;

    if (!prev && p.status === "pending") {
      const waiting = p.voters.filter((id) => !p.votes[id]);
      if (waiting.length) {
        out.push({
          kind: "vote",
          to: waiting,
          except,
          title: `Vote: ${target} ${p.label.toLowerCase()}?`,
          body: `${nameOf(after, p.proposerId)} wants ${target} +${p.strokes} at ${bar}. Tap to vote.`,
          tag: `pen-${p.id}`,
        });
      }
      out.push({
        kind: "vote",
        to: [p.targetId],
        except,
        title: "You've been called out",
        body: `${nameOf(after, p.proposerId)} proposed ${what}. The others are voting.`,
        tag: `pen-${p.id}`,
      });
    }

    const was = prev?.status ?? "pending";
    if (p.status !== "pending" && p.status !== was) {
      const ok = p.status === "approved";
      out.push({
        kind: "penalty",
        to: "all",
        except,
        title: ok ? `Penalty: ${target} +${p.strokes}` : `Penalty thrown out`,
        body: ok ? `${p.label} at ${bar} is on the card.` : `${target} is off the hook for ${p.label.toLowerCase()} at ${bar}.`,
        tag: `pen-${p.id}`,
      });
    }
  }

  return out;
}

/** Lead change, decided against the last leader we announced (kept in the store). */
export function leaderEvent(after: GameState, lastAnnounced: string | null): { event: NotifyEvent | null; leader: string | null } {
  const leader = soleLeader(after);
  if (!leader || leader === lastAnnounced) return { event: null, leader: lastAnnounced };
  const row = leaderboard(after.meta, after.scores, after.penalties).find((r) => r.playerId === leader)!;
  return {
    leader,
    event: {
      kind: "leader",
      to: "all",
      except: [],
      title: `${nameOf(after, leader)} takes the lead`,
      body: `${formatToPar(row.toPar)} thru ${row.thru}.`,
      tag: "leader",
    },
  };
}

export function photoEvent(g: GameState, playerId: string, hole: number): NotifyEvent {
  return {
    kind: "photo",
    to: "all",
    except: [playerId],
    title: `${nameOf(g, playerId)} posted a photo`,
    body: `At ${g.meta.holes[hole]?.bar ?? `hole ${hole + 1}`}.`,
    tag: `photo-${playerId}-${hole}`,
  };
}

export function wants(e: NotifyEvent, playerId: string | null, prefs: NotifyPrefs): boolean {
  if (!prefs[e.kind]) return false;
  if (playerId && e.except.includes(playerId)) return false;
  if (e.to === "all") return true;
  return !!playerId && e.to.includes(playerId);
}
