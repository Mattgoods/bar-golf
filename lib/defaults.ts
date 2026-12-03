import type { Hole, PenaltyType } from "./types.ts";

export const DEFAULT_PENALTIES: PenaltyType[] = [
  { id: "spill", label: "Spilled a drink", strokes: 3 },
  { id: "water", label: "Bathroom at a water hazard", strokes: 2 },
  { id: "bunker", label: "Failed the bunker shot", strokes: 2 },
  { id: "oob", label: "Out of bounds (puked, fell, fell off seat)", strokes: 3 },
  { id: "dnf", label: "Didn't finish the drink", strokes: 3 },
  { id: "kicked", label: "Refused service or kicked out", strokes: 5 },
  { id: "cheat", label: "Cheating", strokes: 10 },
];

export const DEFAULT_PARS = [3, 3, 4, 3, 4, 5];

export function defaultHoles(n = 6): Hole[] {
  return Array.from({ length: n }, (_, i) => ({
    bar: `Bar ${i + 1}`,
    drink: "",
    par: DEFAULT_PARS[i] ?? 3,
    hazard: "none" as const,
    notes: "",
  }));
}

export const SIP_RULE =
  "A sip starts when the glass touches your lips and ends when it leaves them.";

export const BASIC_RULES = [
  "Play the bars in order. Everyone drinks the hole's drink.",
  SIP_RULE,
  "Your score for a hole is the number of sips it took to finish the drink. Match the par to score even.",
  "Lowest total score at the end of the night wins.",
];

export const HAZARD_RULES: Record<"water" | "bunker", { title: string; rule: string }> = {
  water: {
    title: "Water hazard",
    rule: "No bathroom breaks at this bar. Going costs a penalty.",
  },
  bunker: {
    title: "Bunker hazard",
    rule: "Take a shot, downed in one, to get out of the bunker. Failing costs a penalty.",
  },
};

export const VOTING_RULE =
  "Anyone can propose a penalty. It only counts once every other player (not the one being penalized) votes yes. One no and it's thrown out. The commissioner can vote for anyone whose phone died, and has the final say.";
