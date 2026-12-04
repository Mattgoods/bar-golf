/** Normalises an HGETALL reply (flat array or object) into a field -> string map. */
export function pairsToRecord(raw: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (Array.isArray(raw)) {
    for (let i = 0; i + 1 < raw.length; i += 2) out[String(raw[i])] = typeof raw[i + 1] === "string" ? raw[i + 1] : JSON.stringify(raw[i + 1]);
  } else if (raw && typeof raw === "object") {
    for (const [f, v] of Object.entries(raw)) out[f] = typeof v === "string" ? v : JSON.stringify(v);
  }
  return out;
}
