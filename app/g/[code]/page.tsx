import { GameApp } from "@/components/GameApp.tsx";

export default async function GamePage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return <GameApp code={code.toUpperCase()} />;
}
