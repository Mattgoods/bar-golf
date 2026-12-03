import { NextResponse } from "next/server";
import { getState, getVersion, getMeta, normalizeCode, resolveActor } from "@/lib/game.ts";
import { errorResponse } from "@/lib/http.ts";

export const dynamic = "force-dynamic";

export async function GET(req: Request, ctx: { params: Promise<{ code: string }> }) {
  try {
    const code = normalizeCode((await ctx.params).code);
    const since = new URL(req.url).searchParams.get("since");
    if (since !== null) {
      const v = await getVersion(code);
      if (v > 0 && String(v) === since) return NextResponse.json({ unchanged: true, version: v });
      if (v === 0) await getMeta(code); // 404 for unknown rounds
    }
    const [state, actor] = await Promise.all([getState(code), resolveActor(code, req.headers)]);
    return NextResponse.json({ ...state, you: actor }, { headers: { "cache-control": "no-store" } });
  } catch (e) {
    return errorResponse(e);
  }
}
