"use client";

import { useState } from "react";
import { Button, inputBase, inputClass, Notice, Pill } from "@/components/ui";
import { api, errorMessage } from "@/lib/api-client";
import { formatDuration } from "@/lib/event-window";
import { formatDateTime, formatTime } from "@/lib/time";

export type ReviewData = {
  id: string;
  kind: "CHECKIN_LOCATION" | "CHECKOUT_LOCATION" | "EARLY_CHECKOUT";
  status: "OPEN" | "APPROVED" | "DENIED";
  message: string | null;
  requestedAt: string;
  distanceM: number | null;
  accuracyM: number | null;
  latitude: number | null;
  longitude: number | null;
  resolution: string | null;
  awardPoints: number | null;
};

type Props = {
  review: ReviewData;
  event: { points: number; minMinutes: number; radiusMeters: number };
  attendance: { checkedInAt: string; checkedOutAt: string | null } | null;
  /** Called after a decision is saved, so the screen can reload. */
  onResolved: (decision: "APPROVED" | "DENIED") => void | Promise<void>;
};

export const REVIEW_KIND = {
  CHECKIN_LOCATION: { label: "Couldn't check in", approve: "Record check-in" },
  CHECKOUT_LOCATION: { label: "Couldn't check out", approve: "Record check-out" },
  EARLY_CHECKOUT: { label: "Left early", approve: "Allow (full points)" },
} as const;

/** A starting value: points in proportion to time stayed, rounded down to a half point. */
function suggestPartial(points: number, stayed: number | null, minMinutes: number) {
  if (stayed == null || minMinutes <= 0) return Math.floor(points) / 2;
  return Math.min(points - 0.5, Math.max(0, Math.floor((points * stayed) / minMinutes * 2) / 2));
}

function decisionText(r: ReviewData) {
  if (r.status === "DENIED") return "Denied";
  if (r.awardPoints != null) return `Allowed ${r.awardPoints} ${r.awardPoints === 1 ? "point" : "points"}`;
  return "Approved";
}

/**
 * What someone told the committee, the facts behind it, and (while it's open)
 * the decision. Used on the Reviews list and on each person in an event.
 */
export function ReviewBody({ review: r, event, attendance: a, onResolved }: Props) {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  // Set while an early check-out is being approved for part of the points.
  const [partial, setPartial] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const stayed = a?.checkedOutAt ? Math.round((Date.parse(a.checkedOutAt) - Date.parse(a.checkedInAt)) / 60_000) : null;
  const partialPoints = partial === null || partial.trim() === "" ? NaN : Number(partial);
  const partialValid = Number.isFinite(partialPoints) && partialPoints >= 0 && partialPoints < event.points && Number.isInteger(partialPoints * 4);

  async function resolve(decision: "APPROVED" | "DENIED", points?: number) {
    setBusy(true);
    setError(null);
    try {
      await api(`/committee/reviews/${r.id}`, { body: { decision, note: note || null, points: points ?? null } });
      await onResolved(decision);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-w-0 space-y-2">
      <div className="space-y-1">
        {r.message && <p className="max-w-prose text-footnote break-words">&ldquo;{r.message}&rdquo;</p>}
        <p className="text-footnote text-secondary">
          Asked {formatDateTime(new Date(r.requestedAt))}.{" "}
          {r.kind === "EARLY_CHECKOUT"
            ? a
              ? `Checked in ${formatTime(new Date(a.checkedInAt))}, left after ${formatDuration(stayed)} (minimum ${formatDuration(event.minMinutes)}).`
              : "The check-in was since removed."
            : r.distanceM != null
              ? `Phone reported ${r.distanceM} m from the venue (±${Math.round(r.accuracyM ?? 0)} m); the fence is ${event.radiusMeters} m.`
              : "No location was shared."}
          {r.latitude != null && (
            <>
              {" "}
              <a className="underline" target="_blank" rel="noreferrer" href={`https://www.google.com/maps/search/?api=1&query=${r.latitude},${r.longitude}`}>See on map</a>
            </>
          )}
        </p>
      </div>
      {error && <Notice tone="crimson">{error}</Notice>}
      {r.status !== "OPEN" ? (
        <p className="flex flex-wrap items-center gap-2 text-footnote">
          <Pill tone={r.status === "APPROVED" ? "green" : "neutral"}>{decisionText(r)}</Pill>
          {r.resolution && <span className="text-secondary break-words">{r.resolution}</span>}
        </p>
      ) : (
        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
          {note !== null && (
            <input aria-label="Note for the record" autoFocus maxLength={500} className={`${inputClass} sm:max-w-sm`} placeholder="Saved with your decision" value={note} onChange={(e) => setNote(e.target.value)} />
          )}
          {partial !== null ? (
            <div className="flex flex-wrap items-center gap-2">
              <label className="flex items-center gap-2 text-footnote">
                <span className="sr-only">Points to award</span>
                <input
                  autoFocus
                  type="number"
                  inputMode="decimal"
                  min={0}
                  max={event.points}
                  step={0.5}
                  className={`${inputBase} h-8 w-20 py-0 text-footnote tabular-nums`}
                  value={partial}
                  onChange={(e) => setPartial(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && partialValid && resolve("APPROVED", partialPoints)}
                />
                <span className="text-secondary">of {event.points} points</span>
              </label>
              <Button size="sm" disabled={busy || !partialValid} onClick={() => resolve("APPROVED", partialPoints)}>
                {partialValid ? `Allow ${partialPoints} ${partialPoints === 1 ? "point" : "points"}` : "Allow"}
              </Button>
              <Button size="sm" variant="plain" onClick={() => setPartial(null)}>Back</Button>
            </div>
          ) : (
            <div className="flex flex-wrap gap-x-3 gap-y-2 [&>*]:ms-0!">
              <Button size="sm" variant="secondary" disabled={busy} onClick={() => resolve("APPROVED")}>{REVIEW_KIND[r.kind].approve}</Button>
              {r.kind === "EARLY_CHECKOUT" && event.points > 0 && (
                <Button size="sm" variant="secondary" disabled={busy} onClick={() => setPartial(String(suggestPartial(event.points, stayed, event.minMinutes)))}>
                  Allow partial points
                </Button>
              )}
              <Button size="sm" variant="secondary" disabled={busy} onClick={() => resolve("DENIED")}>Deny</Button>
              {note === null && <Button size="sm" variant="plain" onClick={() => setNote("")}>Add note</Button>}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** A person's reviews, listed under their row on an event screen. */
export function PersonReviews({
  reviews,
  onResolved,
  ...rest
}: Omit<Props, "review" | "onResolved"> & { reviews: ReviewData[]; onResolved: (review: ReviewData, decision: "APPROVED" | "DENIED") => void | Promise<void> }) {
  if (reviews.length === 0) return null;
  return (
    <div className="space-y-2">
      {[...reviews]
        .sort((a, b) => Date.parse(a.requestedAt) - Date.parse(b.requestedAt))
        .map((r) => (
          <div key={r.id} className="space-y-2 rounded-xl bg-fill px-3 py-2.5">
            <Pill tone={r.status === "OPEN" ? "amber" : "neutral"}>{REVIEW_KIND[r.kind].label}</Pill>
            <ReviewBody review={r} onResolved={(decision) => onResolved(r, decision)} {...rest} />
          </div>
        ))}
    </div>
  );
}
