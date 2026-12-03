export type Hazard = "none" | "water" | "bunker";

export interface Hole {
  bar: string;
  drink: string;
  par: number;
  hazard: Hazard;
  notes: string;
}

export interface PenaltyType {
  id: string;
  label: string;
  strokes: number;
}

export interface Player {
  id: string;
  name: string;
}

export interface Meta {
  code: string;
  name: string;
  holes: Hole[];
  penaltyTypes: PenaltyType[];
  players: Player[];
  createdAt: number;
}

export interface Penalty {
  id: string;
  targetId: string;
  proposerId: string; // player id, or "admin"
  label: string;
  strokes: number;
  hole: number; // 0-based index
  createdAt: number;
  override?: "approved" | "rejected";
}

export type Vote = "yes" | "no";

export interface Photo {
  id: string;
  url: string;
  hole: number;
  playerId: string;
  createdAt: number;
}

export type PenaltyStatus = "pending" | "approved" | "rejected";

export interface PenaltyView extends Penalty {
  status: PenaltyStatus;
  votes: Record<string, { vote: Vote; byAdmin: boolean }>;
  voters: string[];
}

export interface GameState {
  version: number;
  meta: Meta;
  claimed: string[]; // player ids that have been claimed by a phone
  scores: Record<string, Record<number, number>>; // playerId -> hole -> sips
  penalties: PenaltyView[];
  photos: Photo[];
  you?: { playerId: string | null; admin: boolean };
}
