import { NextResponse, after } from "next/server";
import { put } from "@vercel/blob";
import { addPhoto, getMeta, GameError, newId, normalizeCode, resolveActor } from "@/lib/game.ts";
import { errorResponse } from "@/lib/http.ts";
import { notifyPhoto } from "@/lib/push.ts";

const MAX_BYTES = 4 * 1024 * 1024;

export async function POST(req: Request, ctx: { params: Promise<{ code: string }> }) {
  try {
    const code = normalizeCode((await ctx.params).code);
    const actor = await resolveActor(code, req.headers);
    if (!actor.playerId) throw new GameError("Pick who you are first", 401);
    const meta = await getMeta(code);
    const form = await req.formData();
    const file = form.get("file");
    const hole = Number(form.get("hole"));
    if (!(file instanceof Blob)) throw new GameError("No photo attached");
    if (!file.type.startsWith("image/")) throw new GameError("That isn't an image");
    if (file.size > MAX_BYTES) throw new GameError("Photo is too big");
    if (!Number.isInteger(hole) || hole < 0 || hole >= meta.holes.length) throw new GameError("Bad hole");

    const id = newId();
    let url: string;
    if (process.env.BLOB_READ_WRITE_TOKEN) {
      const ext = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
      const res = await put(`games/${code}/${id}.${ext}`, file, {
        access: "public",
        contentType: file.type,
        addRandomSuffix: true,
      });
      url = res.url;
    } else {
      if (process.env.VERCEL) throw new GameError("Photo storage isn't set up yet", 500);
      const buf = Buffer.from(await file.arrayBuffer());
      url = `data:${file.type};base64,${buf.toString("base64")}`;
    }
    await addPhoto(code, { id, url, hole, playerId: actor.playerId, createdAt: Date.now() });
    const by = actor.playerId;
    after(() => notifyPhoto(code, by, hole));
    return NextResponse.json({ id, url });
  } catch (e) {
    return errorResponse(e);
  }
}
