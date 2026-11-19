"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Avatar, Button, Empty, Group, inputBase, inputClass, Notice, Pill } from "@/components/ui";
import { api, errorMessage } from "@/lib/api-client";
import { formatDuration } from "@/lib/event-window";
import { formatDateTime, formatTime } from "@/lib/time";

type Review = {
  id: string;
  kind: "CHECKIN_LOCATION" | "CHECKOUT_LOCATION" | "EARLY_CHECKOUT";
  message: string | null;
  requestedAt: string;
  distanceM: number | null;
  accuracyM: number | null;
  latitude: number | null;
  longitude: number | null;
  event: { id: string; title: string; startsAt: string; endsAt: string; minMinutes: number; radiusMeters: number; points: number };
  signup: {
    netId: string;
    user: { name: string; image: string | null };
    attendance: { checkedInAt: string; checkedOutAt: string | null } | null;
  };
};

const KIND = {
  CHECKIN_LOCATION: { label: "Couldn't check in", approve: "Record check-in" },
  CHECKOUT_LOCATION: { label: "Couldn't check out", approve: "Record check-out" },
  EARLY_CHECKOUT: { label: "Left early", approve: "Allow (full points)" },
} as const;

/** A starting value: points in proportion to time stayed, rounded down to a half point. */
function suggestPartial(points: number, stayed: number | null, minMinutes: number) {
  if (stayed == null || minMinutes <= 0) return Math.floor(points) / 2;
  return Math.min(points - 0.5, Math.max(0, Math.floor((points * stayed) / minMinutes * 2) / 2));
}

export function ReviewList({ reviews }: { reviews: Review[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  // Early check-outs being approved for part of the points: review id → points typed.
  const [partial, setPartial] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);

  async function resolve(id: string, decision: "APPROVED" | "DENIED", points?: number) {
    setBusy(id);
    setError(null);
    try {
      await api(`/committee/reviews/${id}`, { body: { decision, note: notes[id] || null, points: points ?? null } });
      router.refresh();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  }

  if (reviews.length === 0) return <Empty title="Nothing to review" />;

  return (
    <div className="space-y-4">
      {error && <Notice tone="crimson">{error}</Notice>}
      <Group>
        {reviews.map((r) => {
          const a = r.signup.attendance;
          const stayed = a?.checkedOutAt ? Math.round((Date.parse(a.checkedOutAt) - Date.parse(a.checkedInAt)) / 60_000) : null;
          const partialText = partial[r.id];
          const partialPoints = partialText === undefined || partialText.trim() === "" ? NaN : Number(partialText);
          const partialValid = Number.isFinite(partialPoints) && partialPoints >= 0 && partialPoints < r.event.points && Number.isInteger(partialPoints * 4);
          return (
            <div key={r.id} className="space-y-3 px-4 py-4">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                <div className="flex min-w-0 items-start gap-3">
                  <Avatar name={r.signup.user.name} image={r.signup.user.image} />
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">{r.signup.user.name}</span>
                      <span className="text-footnote text-secondary">{r.signup.netId}</span>
                      <Pill tone="amber">{KIND[r.kind].label}</Pill>
                    </div>
                    <div className="text-footnote text-secondary">
                      <Link className="underline" href={`/committee/events/${r.event.id}`}>{r.event.title}</Link> · asked {formatDateTime(new Date(r.requestedAt))}
                    </div>
                    {r.message && <p className="max-w-prose text-footnote">&ldquo;{r.message}&rdquo;</p>}
                    <p className="text-footnote text-secondary">
                      {r.kind === "EARLY_CHECKOUT"
                        ? `Checked in ${formatTime(new Date(a!.checkedInAt))}, left after ${formatDuration(stayed)} (minimum ${formatDuration(r.event.minMinutes)}).`
                        : r.distanceM != null
                          ? `Phone reported ${r.distanceM} m from the venue (±${Math.round(r.accuracyM ?? 0)} m); the fence is ${r.event.radiusMeters} m.`
                          : "No location was shared."}
                      {r.latitude != null && (
                        <>
                          {" "}
                          <a className="underline" target="_blank" rel="noreferrer" href={`https://www.google.com/maps/search/?api=1&query=${r.latitude},${r.longitude}`}>See on map</a>
                        </>
                      )}
                    </p>
                  </div>
                </div>
              </div>
              <div className="flex flex-col gap-2 pl-11 sm:flex-row sm:items-center">
                {notes[r.id] !== undefined ? (
                  <>
                    <label className="sr-only" htmlFor={`note-${r.id}`}>Note for the record</label>
                    <input id={`note-${r.id}`} autoFocus className={`${inputClass} sm:max-w-sm`} placeholder="Saved with your decision" value={notes[r.id]} onChange={(e) => setNotes((n) => ({ ...n, [r.id]: e.target.value }))} />
                  </>
                ) : null}
                {partialText !== undefined ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="flex items-center gap-2 text-footnote">
                      <span className="sr-only">Points to award</span>
                      <input
                        autoFocus
                        type="number"
                        inputMode="decimal"
                        min={0}
                        max={r.event.points}
                        step={0.5}
                        className={`${inputBase} h-8 w-20 py-0 text-footnote tabular-nums`}
                        value={partialText}
                        onChange={(e) => setPartial((p) => ({ ...p, [r.id]: e.target.value }))}
                        onKeyDown={(e) => e.key === "Enter" && partialValid && resolve(r.id, "APPROVED", partialPoints)}
                      />
                      <span className="text-secondary">of {r.event.points} points</span>
                    </label>
                    <Button size="sm" disabled={busy !== null || !partialValid} onClick={() => resolve(r.id, "APPROVED", partialPoints)}>
                      {partialValid ? `Allow ${partialPoints} ${partialPoints === 1 ? "point" : "points"}` : "Allow"}
                    </Button>
                    <Button size="sm" variant="plain" onClick={() => setPartial(({ [r.id]: _, ...rest }) => rest)}>Back</Button>
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" variant="secondary" disabled={busy !== null} onClick={() => resolve(r.id, "APPROVED")}>{KIND[r.kind].approve}</Button>
                    {r.kind === "EARLY_CHECKOUT" && r.event.points > 0 && (
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={busy !== null}
                        onClick={() => setPartial((p) => ({ ...p, [r.id]: String(suggestPartial(r.event.points, stayed, r.event.minMinutes)) }))}
                      >
                        Allow partial points
                      </Button>
                    )}
                    <Button size="sm" variant="secondary" disabled={busy !== null} onClick={() => resolve(r.id, "DENIED")}>Deny</Button>
                    {notes[r.id] === undefined && (
                      <Button size="sm" variant="plain" onClick={() => setNotes((n) => ({ ...n, [r.id]: "" }))}>Add note</Button>
                    )}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </Group>
    </div>
  );
}
