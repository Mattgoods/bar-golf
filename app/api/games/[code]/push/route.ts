import { NextResponse } from "next/server";
import { getMeta, normalizeCode, resolveActor } from "@/lib/game.ts";
import { errorResponse } from "@/lib/http.ts";
import { cleanSubscription, removeSubscription, saveSubscription, sendTest } from "@/lib/push.ts";

/** Sign this phone up (or update its choices), send a test, or sign it out. */
export async function POST(req: Request, ctx: { params: Promise<{ code: string }> }) {
  try {
    const code = normalizeCode((await ctx.params).code);
    await getMeta(code);
    const actor = await resolveActor(code, req.headers);
    const body = await req.json();
    let sub;
    try {
      sub = cleanSubscription(body?.subscription);
    } catch {
      return NextResponse.json({ error: "This phone couldn't sign up for notifications" }, { status: 400 });
    }
    if (body.action === "remove") {
      await removeSubscription(code, sub.endpoint);
      return NextResponse.json({});
    }
    await saveSubscription(code, sub, actor.playerId, body.prefs);
    if (body.action === "test") await sendTest(code, sub.endpoint);
    return NextResponse.json({});
  } catch (e) {
    return errorResponse(e);
  }
}
