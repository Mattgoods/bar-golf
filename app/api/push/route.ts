import { NextResponse } from "next/server";
import { getVapid } from "@/lib/push.ts";
import { errorResponse } from "@/lib/http.ts";

export const dynamic = "force-dynamic";

/** The public half of the push key, which phones need to sign up. */
export async function GET() {
  try {
    const { publicKey } = await getVapid();
    return NextResponse.json({ publicKey }, { headers: { "cache-control": "no-store" } });
  } catch (e) {
    return errorResponse(e);
  }
}
