"use client";

import { useEffect, useRef, useState } from "react";
import { splashReady } from "@/components/Splash.tsx";
import { useRouter } from "next/navigation";
import { CourseEditor, PlayersEditor, type CourseDraft } from "@/components/CourseEditor.tsx";
import { DEFAULT_PENALTIES, defaultHoles } from "@/lib/defaults.ts";
import { setAdminToken } from "@/lib/client.ts";

export default function Home() {
  const router = useRouter();
  const [mode, setMode] = useState<"home" | "create">("home");
  const [joinCode, setJoinCode] = useState("");
  const [players, setPlayers] = useState<{ name: string }[]>(Array.from({ length: 5 }, () => ({ name: "" })));
  const [course, setCourse] = useState<CourseDraft>({
    name: "Bar Golf",
    holes: defaultHoles(6),
    penaltyTypes: DEFAULT_PENALTIES,
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const codeRef = useRef<HTMLInputElement>(null);
  useEffect(() => splashReady(), []);

  async function create() {
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/games", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...course, players }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not create the round");
      setAdminToken(data.code, data.adminToken);
      router.push(`/g/${data.code}`);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  if (mode === "create") {
    return (
      <main className="page stack">
        <button className="link" onClick={() => setMode("home")}>
          ← Back
        </button>
        <h1>Set up the course</h1>
        <p className="muted">You'll be the commissioner. You can change all of this later from the Admin tab.</p>
        <h3>Players</h3>
        <PlayersEditor players={players} onChange={setPlayers} />
        <CourseEditor value={course} onChange={setCourse} />
        {error && <p className="error">{error}</p>}
        <button className="primary big" disabled={busy} onClick={create}>
          {busy ? "Creating…" : "Create the round"}
        </button>
      </main>
    );
  }

  const code = joinCode.replace(/[^A-Za-z0-9]/g, "").toUpperCase().slice(0, 5);
  const ready = code.length === 5;

  async function join() {
    if (!ready || busy) return;
    setBusy(true);
    setError("");
    try {
      const res = await fetch(`/api/games/${code}`, { cache: "no-store" });
      if (res.status === 404) {
        setError("No round with that code. Check with whoever started it.");
        shake();
        setBusy(false);
        return;
      }
    } catch {
      // offline: let the round page show its own message
    }
    router.push(`/g/${code}`);
  }

  function shake() {
    const el = codeRef.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    el.animate(
      [0, -6, 6, -4, 4, 0].map((x) => ({ transform: `translateX(${x}px)` })),
      { duration: 320, easing: "ease-out" },
    );
  }

  return (
    <main className="page stack hero join">
      <div className="join-mascot">
        <img className="logo" src="/golfer.webp" alt="" width={200} height={232} />
      </div>
      <h1 className="join-title">Bar Golf</h1>
      <p className="muted">Live scorecard for the night. Count your sips, vote on penalties, share the photos.</p>
      <form
        className="card stack"
        onSubmit={(e) => {
          e.preventDefault();
          join();
        }}
      >
        <label className="field" htmlFor="join-code">
          <span>Got a round code?</span>
        </label>
        <input
          id="join-code"
          ref={codeRef}
          value={code}
          onChange={(e) => {
            setJoinCode(e.target.value);
            setError("");
          }}
          placeholder="ABCDE"
          autoCapitalize="characters"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          inputMode="text"
          maxLength={12}
          aria-describedby={error ? "join-error" : undefined}
          aria-invalid={!!error}
          className="code-input code-boxes"
        />
        {error && (
          <p id="join-error" className="error-inline" role="alert">
            {error}
          </p>
        )}
        <button className="primary" type="submit" disabled={!ready || busy}>
          {busy ? "Checking…" : "Join the round"}
        </button>
      </form>
      <button className="secondary" onClick={() => setMode("create")}>
        Start a new round
      </button>
    </main>
  );
}
