"use client";

import { useRef, useState } from "react";

export const plainError = (e: unknown) => {
  const m = e instanceof Error ? e.message : "";
  if (!m || /failed to fetch|network|load failed/i.test(m)) return "Couldn't reach the server. Check your connection and try again.";
  return m;
};

/**
 * A button that confirms in place: busy while it runs, then a past-tense label with a check for 1.6s.
 * Width is locked while the label swaps so nothing shifts. A failure keeps the label and shows a plain-words error under it.
 */
export function ConfirmButton({
  label,
  doneLabel,
  onRun,
  onDone,
  className = "",
  disabled,
}: {
  label: string;
  doneLabel: string;
  onRun: () => Promise<unknown>;
  onDone?: () => void;
  className?: string;
  disabled?: boolean;
}) {
  const [state, setState] = useState<"idle" | "busy" | "done">("idle");
  const [err, setErr] = useState("");
  const [w, setW] = useState<number | undefined>();
  const ref = useRef<HTMLButtonElement>(null);

  async function click() {
    if (state !== "idle") return;
    setW(ref.current?.offsetWidth);
    setErr("");
    setState("busy");
    try {
      await onRun();
      setState("done");
      window.setTimeout(() => {
        setState("idle");
        setW(undefined);
        onDone?.();
      }, 1600);
    } catch (e) {
      setErr(plainError(e));
      setState("idle");
      setW(undefined);
    }
  }

  return (
    <>
      <button
        ref={ref}
        type="button"
        className={`${className} ${state === "done" ? "is-done" : ""}`}
        style={{ minWidth: w }}
        disabled={disabled || state === "busy"}
        aria-busy={state === "busy"}
        onClick={click}
      >
        {state === "busy" && <span className="spinner" aria-hidden="true" />}
        {state === "done" ? `${doneLabel} ✓` : label}
      </button>
      <span className="sr-only" aria-live="polite">
        {state === "done" ? doneLabel : ""}
      </span>
      {err && (
        <p className="error-inline" role="alert">
          {err}
        </p>
      )}
    </>
  );
}
