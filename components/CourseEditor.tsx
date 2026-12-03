"use client";

import type { Hole, PenaltyType } from "@/lib/types.ts";

export interface CourseDraft {
  name: string;
  holes: Hole[];
  penaltyTypes: PenaltyType[];
}

export function CourseEditor({ value, onChange }: { value: CourseDraft; onChange: (v: CourseDraft) => void }) {
  const setHole = (i: number, patch: Partial<Hole>) =>
    onChange({ ...value, holes: value.holes.map((h, j) => (j === i ? { ...h, ...patch } : h)) });
  const setPen = (i: number, patch: Partial<PenaltyType>) =>
    onChange({ ...value, penaltyTypes: value.penaltyTypes.map((p, j) => (j === i ? { ...p, ...patch } : p)) });

  return (
    <div className="stack">
      <label className="field">
        <span>Round name</span>
        <input value={value.name} maxLength={60} onChange={(e) => onChange({ ...value, name: e.target.value })} />
      </label>

      <h3>Holes</h3>
      {value.holes.map((h, i) => (
        <div className="card stack" key={i}>
          <div className="row between">
            <strong>Hole {i + 1}</strong>
            {value.holes.length > 1 && (
              <button
                type="button"
                className="link danger"
                onClick={() => onChange({ ...value, holes: value.holes.filter((_, j) => j !== i) })}
              >
                Remove
              </button>
            )}
          </div>
          <label className="field">
            <span>Bar</span>
            <input value={h.bar} maxLength={60} onChange={(e) => setHole(i, { bar: e.target.value })} />
          </label>
          <label className="field">
            <span>Drink</span>
            <input
              value={h.drink}
              maxLength={80}
              placeholder="e.g. Pint of beer"
              onChange={(e) => setHole(i, { drink: e.target.value })}
            />
          </label>
          <div className="row gap">
            <label className="field narrow">
              <span>Par</span>
              <input
                type="number"
                inputMode="numeric"
                min={1}
                max={10}
                value={h.par}
                onChange={(e) => setHole(i, { par: Number(e.target.value) })}
              />
            </label>
            <label className="field grow">
              <span>Hazard</span>
              <select value={h.hazard} onChange={(e) => setHole(i, { hazard: e.target.value as Hole["hazard"] })}>
                <option value="none">None</option>
                <option value="water">Water hazard (no bathroom)</option>
                <option value="bunker">Bunker hazard (shot)</option>
              </select>
            </label>
          </div>
          <label className="field">
            <span>Extra rules for this hole (optional)</span>
            <textarea
              rows={2}
              maxLength={300}
              value={h.notes}
              onChange={(e) => setHole(i, { notes: e.target.value })}
            />
          </label>
        </div>
      ))}
      {value.holes.length < 18 && (
        <button
          type="button"
          className="secondary"
          onClick={() =>
            onChange({
              ...value,
              holes: [
                ...value.holes,
                { bar: `Bar ${value.holes.length + 1}`, drink: "", par: 3, hazard: "none", notes: "" },
              ],
            })
          }
        >
          Add a hole
        </button>
      )}

      <h3>Penalties</h3>
      <div className="card stack">
        {value.penaltyTypes.map((p, i) => (
          <div className="row gap" key={p.id}>
            <input className="grow" value={p.label} maxLength={60} onChange={(e) => setPen(i, { label: e.target.value })} />
            <input
              className="strokes"
              type="number"
              inputMode="numeric"
              min={1}
              max={50}
              value={p.strokes}
              aria-label="Strokes"
              onChange={(e) => setPen(i, { strokes: Number(e.target.value) })}
            />
            <button
              type="button"
              className="icon"
              aria-label="Remove penalty"
              onClick={() => onChange({ ...value, penaltyTypes: value.penaltyTypes.filter((_, j) => j !== i) })}
            >
              ✕
            </button>
          </div>
        ))}
        <button
          type="button"
          className="secondary"
          onClick={() =>
            onChange({
              ...value,
              penaltyTypes: [
                ...value.penaltyTypes,
                { id: Math.random().toString(36).slice(2, 10), label: "", strokes: 2 },
              ],
            })
          }
        >
          Add a penalty
        </button>
      </div>
    </div>
  );
}

export function PlayersEditor({
  players,
  onChange,
}: {
  players: { id?: string; name: string }[];
  onChange: (p: { id?: string; name: string }[]) => void;
}) {
  return (
    <div className="card stack">
      {players.map((p, i) => (
        <div className="row gap" key={p.id ?? `new-${i}`}>
          <input
            className="grow"
            value={p.name}
            maxLength={30}
            placeholder={`Player ${i + 1}`}
            onChange={(e) => onChange(players.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))}
          />
          {players.length > 1 && (
            <button
              type="button"
              className="icon"
              aria-label="Remove player"
              onClick={() => onChange(players.filter((_, j) => j !== i))}
            >
              ✕
            </button>
          )}
        </div>
      ))}
      {players.length < 20 && (
        <button type="button" className="secondary" onClick={() => onChange([...players, { name: "" }])}>
          Add a player
        </button>
      )}
    </div>
  );
}
