import { createHash, randomBytes } from "node:crypto";
import { getStore } from "./store.ts";
import { buildPenaltyView, type VoteMap } from "./scoring.ts";
import type { GameState, Hole, Meta, Penalty, PenaltyType, Photo, Player, Vote } from "./types.ts";

export class GameError extends Error {
  constructor(message: string, public status = 400) {
    super(message);
  }
}

const k = (code: string, part: string) => `g:${code}:${part}`;
const hash = (s: string) => createHash("sha256").update(s).digest("hex");
export const newToken = () => randomBytes(24).toString("base64url");
export const newId = () => randomBytes(6).toString("base64url");

const CODE_CHARS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
function newCode() {
  const b = randomBytes(5);
  return Array.from(b, (x) => CODE_CHARS[x % CODE_CHARS.length]).join("");
}

export function normalizeCode(code: string) {
  const c = code.toUpperCase().trim();
  if (!/^[A-Z0-9]{4,8}$/.test(c)) throw new GameError("Unknown round", 404);
  return c;
}

// ---------- validation ----------

const str = (v: unknown, max: number) => String(v ?? "").trim().slice(0, max);
const int = (v: unknown, min: number, max: number) => {
  const n = Math.round(Number(v));
  if (!Number.isFinite(n) || n < min || n > max) throw new GameError(`Number must be ${min} to ${max}`);
  return n;
};

export function cleanHoles(raw: unknown): Hole[] {
  if (!Array.isArray(raw) || raw.length < 1 || raw.length > 18) throw new GameError("Need 1 to 18 holes");
  return raw.map((h: Record<string, unknown>, i) => ({
    bar: str(h?.bar, 60) || `Bar ${i + 1}`,
    drink: str(h?.drink, 80),
    par: int(h?.par, 1, 10),
    hazard: h?.hazard === "water" || h?.hazard === "bunker" ? h.hazard : "none",
    notes: str(h?.notes, 300),
  }));
}

export function cleanPenaltyTypes(raw: unknown): PenaltyType[] {
  if (!Array.isArray(raw) || raw.length > 30) throw new GameError("Bad penalty list");
  return raw
    .map((p: Record<string, unknown>) => ({
      id: str(p?.id, 20) || newId(),
      label: str(p?.label, 60),
      strokes: int(p?.strokes, 1, 50),
    }))
    .filter((p) => p.label);
}

export function cleanPlayers(raw: unknown, existing: Player[] = []): Player[] {
  if (!Array.isArray(raw) || raw.length < 1 || raw.length > 20) throw new GameError("Need 1 to 20 players");
  const ids = new Set(existing.map((p) => p.id));
  const out = raw
    .map((p: Record<string, unknown>) => ({
      id: typeof p?.id === "string" && ids.has(p.id) ? p.id : newId(),
      name: str(p?.name, 30),
    }))
    .filter((p) => p.name);
  if (out.length < 1) throw new GameError("Need at least one player");
  const names = new Set(out.map((p) => p.name.toLowerCase()));
  if (names.size !== out.length) throw new GameError("Player names must be different");
  return out;
}

// ---------- reads ----------

export async function getMeta(code: string): Promise<Meta> {
  const raw = await getStore().get(k(code, "meta"));
  if (!raw) throw new GameError("Round not found", 404);
  return JSON.parse(raw);
}

export async function getVersion(code: string): Promise<number> {
  return Number((await getStore().get(k(code, "v"))) ?? "0");
}

export async function getState(code: string): Promise<GameState> {
  const s = getStore();
  const [meta, claims, scoresRaw, pensRaw, votesRaw, photosRaw, version] = await Promise.all([
    getMeta(code),
    s.hgetall(k(code, "claims")),
    s.hgetall(k(code, "scores")),
    s.hgetall(k(code, "pens")),
    s.hgetall(k(code, "votes")),
    s.hgetall(k(code, "photos")),
    getVersion(code),
  ]);
  const playerIds = meta.players.map((p) => p.id);
  const known = new Set(playerIds);

  const scores: GameState["scores"] = {};
  for (const [f, v] of Object.entries(scoresRaw)) {
    const [pid, hole] = f.split("|");
    if (!known.has(pid)) continue;
    (scores[pid] ??= {})[Number(hole)] = Number(v);
  }

  const votesByPen: Record<string, VoteMap> = {};
  for (const [f, v] of Object.entries(votesRaw)) {
    const [penId, voter] = f.split("|");
    (votesByPen[penId] ??= {})[voter] = JSON.parse(String(v));
  }

  const penalties = Object.values(pensRaw)
    .map((v) => JSON.parse(String(v)) as Penalty)
    .filter((p) => known.has(p.targetId))
    .map((p) => buildPenaltyView(p, playerIds, votesByPen[p.id] ?? {}))
    .sort((a, b) => b.createdAt - a.createdAt);

  const photos = Object.values(photosRaw)
    .map((v) => JSON.parse(String(v)) as Photo)
    .sort((a, b) => b.createdAt - a.createdAt);

  return {
    version,
    meta,
    claimed: Object.keys(claims).filter((id) => known.has(id)),
    scores,
    penalties,
    photos,
  };
}

// ---------- auth ----------

export interface Actor {
  playerId: string | null;
  admin: boolean;
}

export async function resolveActor(code: string, headers: Headers): Promise<Actor> {
  const s = getStore();
  const actor: Actor = { playerId: null, admin: false };
  const adminTok = headers.get("x-admin-token");
  if (adminTok) {
    const h = await s.get(k(code, "admin"));
    if (h && h === hash(adminTok)) actor.admin = true;
  }
  const playerTok = headers.get("x-player-token");
  if (playerTok && playerTok.includes(":")) {
    const [pid, tok] = playerTok.split(":");
    const h = await s.hget(k(code, "claims"), pid);
    if (h && h === hash(tok)) actor.playerId = pid;
  }
  return actor;
}

async function bump(code: string) {
  await getStore().incr(k(code, "v"));
}

// ---------- writes ----------

export async function createGame(input: {
  name: unknown;
  players: unknown;
  holes: unknown;
  penaltyTypes: unknown;
}): Promise<{ code: string; adminToken: string }> {
  const s = getStore();
  const meta: Omit<Meta, "code"> = {
    name: str(input.name, 60) || "Bar Golf",
    players: cleanPlayers(input.players),
    holes: cleanHoles(input.holes),
    penaltyTypes: cleanPenaltyTypes(input.penaltyTypes),
    createdAt: Date.now(),
  };
  for (let attempt = 0; attempt < 10; attempt++) {
    const code = newCode();
    const full: Meta = { code, ...meta };
    if (await s.setNx(k(code, "meta"), JSON.stringify(full))) {
      const adminToken = newToken();
      await s.set(k(code, "admin"), hash(adminToken));
      await bump(code);
      return { code, adminToken };
    }
  }
  throw new GameError("Could not create a round, try again", 500);
}

function requirePlayer(a: Actor): string {
  if (!a.playerId) throw new GameError("Pick who you are first", 401);
  return a.playerId;
}
function requireAdmin(a: Actor) {
  if (!a.admin) throw new GameError("Only the commissioner can do that", 403);
}

type Body = Record<string, unknown>;

export async function runAction(code: string, actor: Actor, body: Body): Promise<Record<string, unknown>> {
  const s = getStore();
  const meta = await getMeta(code);
  const playerIds = meta.players.map((p) => p.id);
  const isPlayer = (id: unknown): id is string => typeof id === "string" && playerIds.includes(id);
  const holeIdx = (v: unknown) => int(v, 0, meta.holes.length - 1);

  switch (body.type) {
    case "claim": {
      const pid = body.playerId;
      if (!isPlayer(pid)) throw new GameError("Unknown player");
      const token = newToken();
      const existing = await s.hget(k(code, "claims"), pid);
      if (existing && !actor.admin) {
        throw new GameError("Someone already picked that name. Ask the commissioner to reset it.", 409);
      }
      await s.hset(k(code, "claims"), pid, hash(token));
      await bump(code);
      return { playerId: pid, token };
    }

    case "score": {
      const pid = body.playerId ?? actor.playerId;
      if (!isPlayer(pid)) throw new GameError("Unknown player");
      if (pid !== actor.playerId) requireAdmin(actor);
      const hole = holeIdx(body.hole);
      if (body.sips === null) {
        await s.hdel(k(code, "scores"), `${pid}|${hole}`);
      } else {
        await s.hset(k(code, "scores"), `${pid}|${hole}`, String(int(body.sips, 1, 30)));
      }
      await bump(code);
      return {};
    }

    case "propose": {
      const proposer = actor.playerId ?? (actor.admin ? "admin" : requirePlayer(actor));
      if (!isPlayer(body.targetId)) throw new GameError("Unknown player");
      let label: string;
      let strokes: number;
      if (body.typeId) {
        const t = meta.penaltyTypes.find((x) => x.id === body.typeId);
        if (!t) throw new GameError("Unknown penalty");
        label = t.label;
        strokes = t.strokes;
      } else {
        label = str(body.label, 60);
        strokes = int(body.strokes, 1, 50);
        if (!label) throw new GameError("Describe the penalty");
      }
      const pen: Penalty = {
        id: newId(),
        targetId: body.targetId,
        proposerId: proposer,
        label,
        strokes,
        hole: holeIdx(body.hole),
        createdAt: Date.now(),
      };
      await s.hset(k(code, "pens"), pen.id, JSON.stringify(pen));
      if (proposer !== "admin" && proposer !== pen.targetId) {
        await s.hset(k(code, "votes"), `${pen.id}|${proposer}`, JSON.stringify({ vote: "yes", byAdmin: false }));
      }
      await bump(code);
      return { penaltyId: pen.id };
    }

    case "vote": {
      const penRaw = await s.hget(k(code, "pens"), String(body.penaltyId));
      if (!penRaw) throw new GameError("Penalty not found", 404);
      const pen: Penalty = JSON.parse(penRaw);
      const voter = body.asPlayerId ?? actor.playerId;
      if (!isPlayer(voter)) throw new GameError("Pick who you are first", 401);
      const byAdmin = voter !== actor.playerId;
      if (byAdmin) requireAdmin(actor);
      if (voter === pen.targetId) throw new GameError("You can't vote on your own penalty");
      const vote: Vote | null = body.vote === "yes" || body.vote === "no" ? body.vote : null;
      if (vote === null) {
        await s.hdel(k(code, "votes"), `${pen.id}|${voter}`);
      } else {
        await s.hset(k(code, "votes"), `${pen.id}|${voter}`, JSON.stringify({ vote, byAdmin }));
      }
      await bump(code);
      return {};
    }

    case "override": {
      requireAdmin(actor);
      const penRaw = await s.hget(k(code, "pens"), String(body.penaltyId));
      if (!penRaw) throw new GameError("Penalty not found", 404);
      const pen: Penalty = JSON.parse(penRaw);
      if (body.result === "approved" || body.result === "rejected") pen.override = body.result;
      else delete pen.override;
      await s.hset(k(code, "pens"), pen.id, JSON.stringify(pen));
      await bump(code);
      return {};
    }

    case "deletePenalty": {
      requireAdmin(actor);
      await s.hdel(k(code, "pens"), String(body.penaltyId));
      await bump(code);
      return {};
    }

    case "updateCourse": {
      requireAdmin(actor);
      const holes = cleanHoles(body.holes);
      const next: Meta = {
        ...meta,
        name: str(body.name, 60) || meta.name,
        holes,
        penaltyTypes: cleanPenaltyTypes(body.penaltyTypes),
      };
      await s.set(k(code, "meta"), JSON.stringify(next));
      await bump(code);
      return {};
    }

    case "updatePlayers": {
      requireAdmin(actor);
      const players = cleanPlayers(body.players, meta.players);
      await s.set(k(code, "meta"), JSON.stringify({ ...meta, players }));
      await bump(code);
      return {};
    }

    case "resetClaim": {
      requireAdmin(actor);
      if (!isPlayer(body.playerId)) throw new GameError("Unknown player");
      await s.hdel(k(code, "claims"), body.playerId);
      await bump(code);
      return {};
    }

    case "deletePhoto": {
      const raw = await s.hget(k(code, "photos"), String(body.photoId));
      if (!raw) throw new GameError("Photo not found", 404);
      const photo: Photo = JSON.parse(raw);
      if (photo.playerId !== actor.playerId) requireAdmin(actor);
      await s.hdel(k(code, "photos"), photo.id);
      await bump(code);
      return {};
    }

    default:
      throw new GameError("Unknown action");
  }
}

export async function addPhoto(code: string, photo: Photo) {
  await getStore().hset(k(code, "photos"), photo.id, JSON.stringify(photo));
  await bump(code);
}
