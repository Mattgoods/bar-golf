import { NextResponse } from "next/server";
import { normalizeCode, resolveActor, runAction } from "@/lib/game.ts";
import { errorResponse } from "@/lib/http.ts";

export async function POST(req: Request, ctx: { params: Promise<{ code: string }> }) {
  try {
    const code = normalizeCode((await ctx.params).code);
    const actor = await resolveActor(code, req.headers);
    const body = await req.json();
    return NextResponse.json(await runAction(code, actor, body));
  } catch (e) {
    return errorResponse(e);
  }
}
