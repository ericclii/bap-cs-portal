"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Avatar, Button, cx, Group, inputBase, Notice, Pill, Select } from "@/components/ui";
import { api, errorMessage } from "@/lib/api-client";
import { formatDuration } from "@/lib/event-window";
import { formatTime } from "@/lib/time";
import { PersonReviews, type ReviewData } from "../review-card";
import type { ConsoleEvent } from "./types";
import { FOCUS_CLASS, rowId, useFocusRow } from "./use-focus-row";

type Outcome = "ATTENDED" | "NO_SHOW" | "EXCUSED";

type Row = {
  signupId: string;
  netId: string;
  name: string;
  image: string | null;
  status: string;
  checkedInAt: string | null;
  checkedOutAt: string | null;
  minutes: number | null;
  flags: string[];
  suggested: { outcome: Outcome; points: number };
  current: { outcome: Outcome; points: number; note: string | null } | null;
  dropReason: string | null;
  attendance: { checkedInAt: string; checkedOutAt: string | null } | null;
  reviews: ReviewData[];
};

type Draft = { outcome: Outcome; points: number; note: string };

export function FinalizeTab({ event, onNotice, focusId }: { event: ConsoleEvent; onNotice: (m: string) => void; focusId: string | null }) {
  const router = useRouter();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [penalty, setPenalty] = useState(-1);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<{ rows: Row[]; noShowPenalty: number }>(`/committee/events/${event.id}/finalize`)
      .then(({ rows, noShowPenalty }) => {
        setRows(rows);
        setPenalty(noShowPenalty);
        setDrafts(
          Object.fromEntries(
            rows.map((r) => [r.signupId, r.current ? { ...r.current, note: r.current.note ?? "" } : { ...r.suggested, note: "" }]),
          ),
        );
      })
      .catch((err) => setError(errorMessage(err)));
  }, [event.id]);

  useFocusRow(focusId, rows !== null);

  /**
   * Reloads after a review decision. Only that person's result moves to the new
   * suggestion (not when a location request is denied, which changes nothing);
   * everyone's unsaved edits stay.
   */
  async function reviewed(signupId: string, review: ReviewData, decision: "APPROVED" | "DENIED") {
    const next = await api<{ rows: Row[] }>(`/committee/events/${event.id}/finalize`);
    setRows(next.rows);
    const row = next.rows.find((r) => r.signupId === signupId);
    if (row && (decision === "APPROVED" || review.kind === "EARLY_CHECKOUT")) {
      setDrafts((d) => ({ ...d, [signupId]: { ...row.suggested, note: d[signupId]?.note ?? "" } }));
    }
    // Updates the open-review count in the committee tabs.
    router.refresh();
  }

  if (error && !rows) return <Notice tone="crimson">{error}</Notice>;
  if (!rows) return <div className="h-40 animate-pulse rounded-xl bg-fill" />;
  if (rows.length === 0) return <p className="rounded-2xl bg-surface px-6 py-10 text-center text-footnote text-secondary">No one was confirmed for this event.</p>;

  const defaultPoints = (o: Outcome) => (o === "ATTENDED" ? event.points : o === "NO_SHOW" ? penalty : 0);
  const update = (id: string, patch: Partial<Draft>) => setDrafts((d) => ({ ...d, [id]: { ...d[id], ...patch } }));
  const total = Object.values(drafts).reduce((s, d) => s + d.points, 0);

  async function save() {
    setBusy(true);
    setError(null);
    try {
      const outcomes = rows!.map((r) => ({ signupId: r.signupId, ...drafts[r.signupId] }));
      const res = await api<{ saved: number; emailed: number }>(`/committee/events/${event.id}/finalize`, { body: { outcomes } });
      onNotice(`Points awarded to ${res.saved} ${res.saved === 1 ? "person" : "people"}. ${res.emailed} ${res.emailed === 1 ? "email" : "emails"} sent.`);
      router.refresh();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      {error && <Notice tone="crimson">{error}</Notice>}

      <Group>
        {rows.map((r) => {
          const d = drafts[r.signupId];
          return (
            <div key={r.signupId} id={rowId(r.signupId)} className={cx("grid gap-3 px-4 py-3 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center", r.signupId === focusId && FOCUS_CLASS)}>
              <div className="flex min-w-0 items-start gap-3">
                <Avatar name={r.name} image={r.image} size={28} />
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{r.name}</span>
                    <span className="text-footnote text-secondary">{r.netId}</span>
                  </div>
                  <div className="text-footnote text-secondary">
                    {r.status === "DROPPED"
                      ? `Dropped late${r.dropReason ? `: “${r.dropReason}”` : ""}`
                      : r.checkedInAt
                        ? `In ${formatTime(new Date(r.checkedInAt))}${r.checkedOutAt ? ` · out ${formatTime(new Date(r.checkedOutAt))} · ${formatDuration(r.minutes)}` : ""}`
                        : "Didn't check in"}
                  </div>
                  {r.flags.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {r.flags.map((f) => <Pill key={f} tone="amber">{f}</Pill>)}
                    </div>
                  )}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 pl-10 lg:pl-0">
                <label className="sr-only" htmlFor={`o-${r.signupId}`}>Result for {r.name}</label>
                <Select
                  size="sm"
                  className="w-36"
                  id={`o-${r.signupId}`}
                  value={d.outcome}
                  onChange={(e) => {
                    const outcome = e.target.value as Outcome;
                    update(r.signupId, { outcome, points: defaultPoints(outcome) });
                  }}
                >
                  <option value="ATTENDED">Attended</option>
                  <option value="NO_SHOW">No-show</option>
                  <option value="EXCUSED">Excused</option>
                </Select>
                <label className="sr-only" htmlFor={`p-${r.signupId}`}>Points for {r.name}</label>
                <input id={`p-${r.signupId}`} type="number" step={0.5} min={-50} max={50} className={`${inputBase} h-8 w-20 py-0 text-footnote`} value={d.points} onChange={(e) => update(r.signupId, { points: Number(e.target.value) })} />
                <label className="sr-only" htmlFor={`n-${r.signupId}`}>Note for {r.name}</label>
                <input id={`n-${r.signupId}`} className={`${inputBase} h-8 w-48 py-0 text-footnote`} placeholder="Note (optional)" maxLength={300} value={d.note} onChange={(e) => update(r.signupId, { note: e.target.value })} />
              </div>
              {r.reviews.length > 0 && (
                <div className="pl-10 lg:col-span-2">
                  <PersonReviews
                    reviews={r.reviews}
                    event={event}
                    attendance={r.attendance}
                    onResolved={(review, decision) => reviewed(r.signupId, review, decision)}
                  />
                </div>
              )}
            </div>
          );
        })}
      </Group>

      <div className="flex flex-wrap items-center gap-3">
        <Button size="lg" disabled={busy} onClick={save}>{busy ? "Saving…" : event.finalizedAt ? "Save changes" : "Award points & email results"}</Button>
        <span className="text-footnote text-secondary tabular-nums">{total >= 0 ? "+" : ""}{total} points total across {rows.length} people</span>
      </div>
    </div>
  );
}
