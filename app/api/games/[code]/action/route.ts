import { NextResponse, after } from "next/server";
import { normalizeCode, resolveActor, runAction } from "@/lib/game.ts";
import { errorResponse } from "@/lib/http.ts";
import { notifyAfterChange, snapshotForNotify } from "@/lib/push.ts";

// actions that can lead to a phone notification
const NOTIFY_ACTIONS = new Set(["score", "propose", "vote", "override"]);

export async function POST(req: Request, ctx: { params: Promise<{ code: string }> }) {
  try {
    const code = normalizeCode((await ctx.params).code);
    const actor = await resolveActor(code, req.headers);
    const body = await req.json();
    const before = NOTIFY_ACTIONS.has(String(body?.type)) ? await snapshotForNotify(code) : null;
    const result = await runAction(code, actor, body);
    if (before) after(() => notifyAfterChange(code, before, actor.playerId));
    return NextResponse.json(result);
  } catch (e) {
    return errorResponse(e);
  }
}
