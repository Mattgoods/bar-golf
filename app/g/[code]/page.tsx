import type { Metadata } from "next";
import { GameApp } from "@/components/GameApp.tsx";

export const metadata: Metadata = {
  appleWebApp: { capable: true, title: "Bar Golf", statusBarStyle: "black-translucent" },
};

export default async function GamePage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return <GameApp code={code.toUpperCase()} />;
}
