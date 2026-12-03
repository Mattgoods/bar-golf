"use client";

const safe = {
  get(k: string) {
    try {
      return localStorage.getItem(k);
    } catch {
      return null;
    }
  },
  set(k: string, v: string | null) {
    try {
      if (v === null) localStorage.removeItem(k);
      else localStorage.setItem(k, v);
    } catch {}
  },
};

export const playerKey = (code: string) => `bg:p:${code}`;
export const adminKey = (code: string) => `bg:a:${code}`;
export const getPlayerToken = (code: string) => safe.get(playerKey(code));
export const setPlayerToken = (code: string, v: string | null) => safe.set(playerKey(code), v);
export const getAdminToken = (code: string) => safe.get(adminKey(code));
export const setAdminToken = (code: string, v: string | null) => safe.set(adminKey(code), v);

export function authHeaders(code: string): Record<string, string> {
  const h: Record<string, string> = {};
  const p = getPlayerToken(code);
  const a = getAdminToken(code);
  if (p) h["x-player-token"] = p;
  if (a) h["x-admin-token"] = a;
  return h;
}

export async function api<T = Record<string, unknown>>(code: string, body: Record<string, unknown>): Promise<T> {
  const res = await fetch(`/api/games/${code}/action`, {
    method: "POST",
    headers: { "content-type": "application/json", ...authHeaders(code) },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Something went wrong");
  return data as T;
}

/** Shrinks a phone photo to at most 1600px on the long side, as JPEG. */
export async function shrinkImage(file: File, max = 1600): Promise<Blob> {
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bmp.width * scale);
    canvas.height = Math.round(bmp.height * scale);
    canvas.getContext("2d")!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.82));
    return blob ?? file;
  } catch {
    return file;
  }
}
