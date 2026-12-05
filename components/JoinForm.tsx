"use client";

import { useState } from "react";
import { normaliseCode } from "@/core/rooms";
import { ApiError, api, localRooms, type Mode } from "@/components/link";

/** Type the code shown on the TV to get to its room. */
export function JoinForm({ mode, onJoined, what }: { mode: Mode | null; onJoined: (id: string) => void; what: string }) {
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    const c = normaliseCode(code);
    if (!c) return setError("Codes are 6 letters and numbers, like K7P 4QX.");
    setBusy(true);
    try {
      if (mode === "local") {
        const id = localRooms.byCode(c);
        if (!id) throw new Error("No TV in this browser has that code. Without the phone remote set up, open this page in the same browser as the TV.");
        onJoined(id);
      } else onJoined((await api.pair(c)).id);
    } catch (err) {
      setError(err instanceof ApiError || err instanceof Error ? err.message : "That didn't work. Try again.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <form className="code-form" onSubmit={submit} noValidate>
      <div className="field">
        <label htmlFor="code">Code on the TV</label>
        <input id="code" className="code-input" type="text" inputMode="text" autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={9} placeholder="K7P 4QX" value={code} onChange={(e) => setCode(e.target.value)} aria-describedby={error ? "code-error" : undefined} aria-invalid={!!error} />
      </div>
      {error && (
        <p id="code-error" className="note note-warn" role="alert">
          {error}
        </p>
      )}
      <button className="btn btn-primary" type="submit" disabled={busy || !mode}>
        {busy ? "Opening…" : `Open the ${what}`}
      </button>
    </form>
  );
}
