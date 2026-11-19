"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { ConfirmButton } from "@/components/confirm-button";
import { Button, inputBase } from "@/components/ui";
import { api, errorMessage } from "@/lib/api-client";

/** An adjustment's points, with Edit (inline) and Delete. */
export function AdjustmentPoints({ id, points, fromTracker }: { id: string; points: number; fromTracker: boolean }) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(String(points));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    const next = Number(value);
    if (next === points) return setEditing(false);
    setBusy(true);
    setError(null);
    try {
      await api(`/committee/points/adjustments/${id}`, { method: "PATCH", body: { points: next } });
      setEditing(false);
      router.refresh();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  if (!editing) {
    return (
      <div className="flex shrink-0 items-center gap-1">
        <span className={`mr-2 font-semibold tabular-nums ${points > 0 ? "text-green" : "text-amber"}`}>{points > 0 ? "+" : ""}{points}</span>
        <Button size="sm" variant="secondary" className="text-secondary! hover:text-text!" onClick={() => { setValue(String(points)); setEditing(true); }}>Edit</Button>
        <ConfirmButton
          confirmLabel="Delete"
          onConfirm={async () => {
            await api(`/committee/points/adjustments/${id}`, { method: "DELETE" });
            router.refresh();
          }}
        >
          Delete
        </ConfirmButton>
      </div>
    );
  }

  const valid = value.trim() !== "" && Number.isFinite(Number(value)) && Number(value) !== 0 && Math.abs(Number(value)) <= 50;
  return (
    <form
      className="flex shrink-0 flex-col items-end gap-1"
      onSubmit={(e) => {
        e.preventDefault();
        if (valid) save();
      }}
    >
      <div className="flex items-center gap-2">
        <label htmlFor={`adj-${id}`} className="sr-only">Points</label>
        <input
          id={`adj-${id}`}
          type="number"
          inputMode="decimal"
          step="0.25"
          min={-50}
          max={50}
          autoFocus
          className={`${inputBase} h-8 w-20 py-1 text-right tabular-nums`}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => e.key === "Escape" && setEditing(false)}
        />
        <Button type="submit" size="sm" disabled={busy || !valid}>{busy ? "Saving…" : "Save"}</Button>
        <Button size="sm" variant="plain" disabled={busy} onClick={() => setEditing(false)}>Cancel</Button>
      </div>
      {error ? (
        <p className="text-footnote text-crimson">{error}</p>
      ) : fromTracker ? (
        <p className="text-footnote text-secondary">The next tracker sync replaces this.</p>
      ) : null}
    </form>
  );
}
