import { NextResponse } from "next/server";
import { createGame } from "@/lib/game.ts";
import { errorResponse } from "@/lib/http.ts";

export async function POST(req: Request) {
  try {
    const body = await req.json();
    return NextResponse.json(await createGame(body));
  } catch (e) {
    return errorResponse(e);
  }
}
