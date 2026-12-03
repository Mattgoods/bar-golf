import { NextResponse } from "next/server";
import { GameError } from "./game.ts";

export function errorResponse(e: unknown) {
  if (e instanceof GameError) return NextResponse.json({ error: e.message }, { status: e.status });
  console.error(e);
  return NextResponse.json({ error: "Something went wrong. Try again." }, { status: 500 });
}
