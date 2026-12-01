"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ConfirmButton } from "@/components/confirm-button";
import { Avatar, Button, cx, Group, Notice, Pill, inputBase } from "@/components/ui";
import { api, errorMessage } from "@/lib/api-client";
import { attendedMinutes, checkinWindowState, formatDuration } from "@/lib/event-window";
import { formatDateTime, formatTime } from "@/lib/time";
import { PersonReviews } from "../review-card";
import type { ConsoleEvent, Person } from "./types";
import { FOCUS_CLASS, rowId, useFocusRow } from "./use-focus-row";

const POLL_MS = 5000;

const pts = (n: number) => `${n} ${n === 1 ? "pt" : "pts"}`;
const isActive = (p: Person) => p.status === "APPLIED" || p.status === "SELECTED" || p.status === "WAITLISTED";
/** Who's going if nothing is changed: confirmed people, plus the top picks among those still waiting. */
const goingByDefault = (p: Person) => p.status === "SELECTED" || (p.status === "APPLIED" && p.suggested);

/**
 * The event's one roster. A checked box means going. Before anyone is
 * confirmed, everyone is in one list by priority with the top picks checked;
 * afterwards the list splits into Going, Waitlist and Dropped. Checkbox
 * changes collect into one save that emails everyone affected; attendance
 * actions apply at once.
 */
export function PeopleTab({ event, initialPeople, onNotice, focusId }: { event: ConsoleEvent; initialPeople: Person[]; onNotice: (m: string) => void; focusId: string | null }) {
  const router = useRouter();
  const [people, setPeople] = useState(initialPeople);
  // The committee's checkbox changes, by sign-up id, until saved.
  const [overrides, setOverrides] = useState<Map<string, boolean>>(new Map());
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [addNetId, setAddNetId] = useState("");
  const published = Boolean(event.selectionPublishedAt);
  const timing = { startsAt: new Date(event.startsAt), endsAt: new Date(event.endsAt), checkinOpensMinBefore: event.checkinOpensMinBefore, checkinClosesMinAfter: event.checkinClosesMinAfter };
  const live = checkinWindowState(timing) !== "before" && new Date() < new Date(new Date(event.endsAt).getTime() + 3 * 3600_000);

  const refresh = useCallback(async () => {
    try {
      const { people } = await api<{ people: Person[] }>(`/committee/events/${event.id}/people`);
      setPeople(people);
    } catch {
      // The next poll retries.
    }
  }, [event.id]);

  useEffect(() => {
    if (!live) return;
    const id = setInterval(() => document.visibilityState === "visible" && refresh(), POLL_MS);
    return () => clearInterval(id);
  }, [live, refresh]);

  useFocusRow(focusId, true);

  const going = useCallback((p: Person) => overrides.get(p.id) ?? goingByDefault(p), [overrides]);

  function toggle(p: Person) {
    setOverrides((m) => {
      const next = new Map(m);
      const want = !going(p);
      if (want === goingByDefault(p)) next.delete(p.id);
      else next.set(p.id, want);
      return next;
    });
  }

  const plan = useMemo(() => {
    const selected = people.filter(going);
    // People taken off the going list wait first, then the existing waitlist, then anyone new, by priority.
    const order = (p: Person) => (p.status === "SELECTED" ? 0 : p.status === "WAITLISTED" ? 1 : 2);
    const waitlist = people
      .filter((p) => isActive(p) && !going(p))
      .sort((a, b) => order(a) - order(b) || (order(a) === 1 ? (a.waitlistPos ?? 0) - (b.waitlistPos ?? 0) : (a.rank ?? 0) - (b.rank ?? 0)));
    const changes = people.filter((p) => (isActive(p) ? p.status === "APPLIED" || going(p) !== (p.status === "SELECTED") : going(p)));
    return { selected, waitlist, changes, waitPos: new Map(waitlist.map((p, i) => [p.id, i + 1])) };
  }, [people, going]);

  async function save() {
    setSaving(true);
    setError(null);
    try {
      const res = await api<{ selected: number; waitlisted: number; emailed: number }>(`/committee/events/${event.id}/selection`, {
        body: { selected: plan.selected.map((p) => p.id), waitlist: plan.waitlist.map((p) => p.id) },
      });
      onNotice(`${res.selected} going, ${res.waitlisted} on the waitlist. ${res.emailed} ${res.emailed === 1 ? "email" : "emails"} sent.`);
      setOverrides(new Map());
      await refresh();
      router.refresh();
    } catch (err) {
      setError(errorMessage(err));
      await refresh();
    } finally {
      setSaving(false);
    }
  }

  async function act(id: string, fn: () => Promise<unknown>, success?: string) {
    setBusyId(id);
    setError(null);
    try {
      await fn();
      if (success) onNotice(success);
      await refresh();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusyId(null);
    }
  }

  const byRank = (a: Person, b: Person) => (a.rank ?? 0) - (b.rank ?? 0);
  const groups = {
    going: people.filter((p) => p.status === "SELECTED").sort((a, b) => a.name.localeCompare(b.name)),
    waitlist: people.filter((p) => p.status === "WAITLISTED").sort((a, b) => (a.waitlistPos ?? 0) - (b.waitlistPos ?? 0)),
    waiting: people.filter((p) => p.status === "APPLIED").sort(byRank),
    out: people.filter((p) => !isActive(p)),
  };
  const over = plan.selected.length - event.capacity;
  // The first confirmation emails everyone; after that, only people whose status changes.
  const pending = published ? plan.changes.length : plan.selected.length + plan.waitlist.length;

  const addForm = (
    <form
      className="flex gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        const netId = addNetId.trim();
        act("add", () => api(`/committee/events/${event.id}/people`, { body: { netId } }), `Added ${netId} as going.`).then(() => setAddNetId(""));
      }}
    >
      <label htmlFor="add-netid" className="sr-only">NetID to add</label>
      <input id="add-netid" className={`${inputBase} h-8 w-36 py-1`} placeholder="Add by NetID" value={addNetId} onChange={(e) => setAddNetId(e.target.value)} autoCapitalize="none" />
      <Button type="submit" size="sm" variant="secondary" disabled={!addNetId.trim() || busyId !== null}>Add</Button>
    </form>
  );

  const row = (p: Person, detail: React.ReactNode) => (
    <PersonRow
      key={p.id}
      person={p}
      checked={going(p)}
      lockedIn={Boolean(p.attendance)}
      disabled={saving}
      onToggle={() => toggle(p)}
      change={published ? changeLabel(p, going(p)) : null}
      trailing={!published && !going(p) && isActive(p) ? `Waitlist ${plan.waitPos.get(p.id)}` : null}
      detail={detail}
      busy={busyId === p.id}
      focused={p.id === focusId}
      reviews={
        p.reviews.length > 0 && (
          <PersonReviews
            reviews={p.reviews}
            event={event}
            attendance={p.attendance}
            onResolved={async () => {
              await refresh();
              router.refresh();
            }}
          />
        )
      }
    >
      {p.status === "SELECTED" && (
        <AttendanceActions person={p} disabled={busyId !== null || saving} act={(fn, msg) => act(p.id, fn, msg)} base={`/committee/events/${event.id}/people/${p.id}`} />
      )}
      {published && isActive(p) && !p.attendance && (
        <ConfirmButton confirmLabel="Remove" disabled={busyId !== null || saving} onConfirm={() => act(p.id, () => api(`/committee/events/${event.id}/people/${p.id}`, { method: "PATCH", body: { status: "REMOVED" } }), `Removed ${p.name}. They weren't emailed.`)}>
          Remove
        </ConfirmButton>
      )}
    </PersonRow>
  );
  const priorityDetail = (p: Person) => `${pts(p.termPoints)} · signed up ${formatDateTime(new Date(p.signedUpAt))}${p.note ? ` · “${p.note}”` : ""}`;

  return (
    <div className="space-y-8">
      {error && <Notice tone="crimson">{error}</Notice>}


      {!published ? (
        <Section
          title="Signed up"
          count={groups.waiting.length + groups.going.length}
          action={addForm}
          intro={
            groups.waiting.length + groups.going.length > 0
              ? "Fewest points first, then earliest sign-up. Checked people are going; the rest join the waitlist in this order."
              : undefined
          }
        >
          {groups.waiting.length + groups.going.length === 0 ? (
            <Empty>No one has signed up yet.</Empty>
          ) : (
            [...groups.going, ...groups.waiting].sort(byRank).map((p) => row(p, priorityDetail(p)))
          )}
        </Section>
      ) : (
        <>
          <Section title="Going" count={groups.going.length} action={addForm}>
            {groups.going.length === 0 ? <Empty>No one is going.</Empty> : groups.going.map((p) => row(p, <AttendanceDetail person={p} event={event} />))}
          </Section>
          {groups.waiting.length > 0 && (
            <Section title="Not picked yet" count={groups.waiting.length}>
              {groups.waiting.map((p) => row(p, priorityDetail(p)))}
            </Section>
          )}
          {groups.waitlist.length > 0 && (
            <Section title="Waitlist" count={groups.waitlist.length}>
              {groups.waitlist.map((p) => row(p, `#${p.waitlistPos} · ${priorityDetail(p)}`))}
            </Section>
          )}
        </>
      )}

      {groups.out.length > 0 && (
        <Section title="Dropped or removed" count={groups.out.length}>
          {groups.out.map((p) =>
            row(
              p,
              <>
                {p.status === "REMOVED"
                  ? "Removed by committee"
                  : `${p.wasSelected ? "Dropped" : "Left waitlist"} ${p.droppedAt ? formatDateTime(new Date(p.droppedAt)) : ""}${p.dropReason ? ` · “${p.dropReason}”` : ""}`}
                {p.lateDrop && <span className="text-amber"> · Late drop</span>}
              </>,
            ),
          )}
        </Section>
      )}

      {pending > 0 && (
        <div className="sticky bottom-4 z-30 flex flex-col gap-3 rounded-2xl bg-surface px-4 py-3 shadow-pop sm:flex-row sm:items-center sm:justify-between">
          <p className="text-footnote">
            <span className="font-semibold tabular-nums">{plan.selected.length} of {event.capacity}</span> going ·{" "}
            <span className="tabular-nums">{plan.waitlist.length}</span> on the waitlist
            {over > 0 && <span className="font-medium text-crimson"> · {over} over the limit</span>}
          </p>
          <div className="flex gap-2">
            {overrides.size > 0 && (
              <Button variant="plain" disabled={saving} onClick={() => setOverrides(new Map())}>Reset</Button>
            )}
            <Button className="flex-1 sm:flex-none" disabled={saving || over > 0} onClick={save}>
              {saving ? "Sending…" : published ? `Save & email ${pending} ${pending === 1 ? "person" : "people"}` : `Confirm & email ${pending} ${pending === 1 ? "person" : "people"}`}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

/** What saving would do to someone whose checkbox was changed after confirmations went out. */
function changeLabel(p: Person, checked: boolean): string | null {
  if (p.status === "SELECTED" && !checked) return "To waitlist";
  if (p.status !== "SELECTED" && checked) return isActive(p) ? "Adding" : "Bringing back";
  if (p.status === "APPLIED") return "To waitlist";
  return null;
}

function PersonRow({
  person: p,
  checked,
  lockedIn,
  disabled,
  onToggle,
  change,
  trailing,
  detail,
  busy,
  focused,
  reviews,
  children,
}: {
  person: Person;
  checked: boolean;
  lockedIn: boolean;
  disabled: boolean;
  onToggle: () => void;
  change: string | null;
  trailing: string | null;
  detail: React.ReactNode;
  busy: boolean;
  focused: boolean;
  reviews: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <div id={rowId(p.id)} className={cx(focused && FOCUS_CLASS, busy && "opacity-60")}>
      <div className="flex flex-col gap-3 px-4 py-3 hover-tile md:flex-row md:items-center md:justify-between">
        <label className={cx("flex min-w-0 flex-1 items-center gap-3", !lockedIn && "cursor-pointer")}>
          <input
            type="checkbox"
            className="h-5 w-5 shrink-0 cursor-pointer accent-crimson disabled:cursor-default"
            checked={checked}
            disabled={disabled || lockedIn}
            onChange={onToggle}
            aria-label={`${p.name} is going`}
            title={lockedIn ? "Checked in, so they stay on the list" : undefined}
          />
          <Avatar name={p.name} image={p.image} />
          <span className={cx("min-w-0 transition-opacity", !checked && "opacity-70")}>
            <span className="flex flex-wrap items-center gap-2">
              <span className="font-medium">{p.name}</span>
              <span className="text-footnote text-secondary">{p.netId}</span>
              {!p.isCandidate && <Pill>Not a candidate</Pill>}
              {change && <Pill tone="blue">{change}</Pill>}
            </span>
            <span className="block text-footnote text-secondary">{detail}</span>
          </span>
        </label>
        {(children || trailing) && (
          <div className="flex shrink-0 flex-wrap items-center gap-2 pl-[4.75rem] md:pl-0">
            {trailing && <span className="text-footnote text-secondary tabular-nums">{trailing}</span>}
            {children}
          </div>
        )}
      </div>
      {reviews && <div className="px-4 pb-3 pl-[4.75rem]">{reviews}</div>}
    </div>
  );
}

function AttendanceActions({ person: p, disabled, act, base }: { person: Person; disabled: boolean; act: (fn: () => Promise<unknown>, msg?: string) => void; base: string }) {
  const a = p.attendance;
  if (!a) return <Button size="sm" variant="secondary" disabled={disabled} onClick={() => act(() => api(`${base}/checkin`, { body: {} }))}>Check in</Button>;
  if (a.checkedOutAt) return <Button size="sm" variant="plain" disabled={disabled} onClick={() => act(() => api(`${base}/undo-checkout`, { body: {} }))}>Undo check-out</Button>;
  return (
    <>
      <Button size="sm" variant="secondary" disabled={disabled} onClick={() => act(() => api(`${base}/checkout`, { body: {} }))}>Check out</Button>
      <ConfirmButton confirmLabel="Undo check-in" disabled={disabled} onConfirm={() => act(() => api(`${base}/undo-checkin`, { body: {} }))}>Undo check-in</ConfirmButton>
    </>
  );
}

function AttendanceDetail({ person: p, event }: { person: Person; event: ConsoleEvent }) {
  const a = p.attendance;
  const parts: React.ReactNode[] = [];
  if (!a) parts.push(new Date(event.startsAt) < new Date() ? "Not checked in" : `${pts(p.termPoints)} this term`);
  else {
    parts.push(`In ${formatTime(new Date(a.checkedInAt))}${a.checkInMethod === "COMMITTEE" ? " (committee)" : a.checkInDistanceM != null ? ` · ${a.checkInDistanceM} m` : ""}${a.checkInViaQr ? " · QR" : ""}`);
    if (a.checkedOutAt) parts.push(`Out ${formatTime(new Date(a.checkedOutAt))} · ${formatDuration(attendedMinutes(new Date(a.checkedInAt), new Date(a.checkedOutAt)))}`);
    else if (a.lastSeenAt) parts.push(a.lastSeenInside ? `Seen on site ${formatTime(new Date(a.lastSeenAt))}` : `Left area ${formatTime(new Date(a.leftAreaAt ?? a.lastSeenAt))}`);
  }
  return (
    <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
      <span>{parts.join(" · ")}</span>
      {a?.earlyCheckout && !p.reviews.some((r) => r.kind === "EARLY_CHECKOUT") && <span className="w-full text-amber">Left early: “{a.earlyReason}”</span>}
      {a?.leftAreaAt && !a.checkedOutAt && <Pill tone="amber">Phone left the area</Pill>}
      {p.outcome && <Pill tone={p.outcome === "ATTENDED" ? "green" : p.outcome === "EXCUSED" ? "neutral" : "amber"}>{p.points! > 0 ? "+" : ""}{p.points} pts</Pill>}
    </span>
  );
}

function Section({ title, count, action, intro, children }: { title: string; count: number; action?: React.ReactNode; intro?: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-headline font-semibold">
          {title} <span className="text-secondary tabular-nums">{count}</span>
        </h2>
        {action}
      </div>
      {intro && <p className="max-w-prose text-footnote text-secondary text-pretty">{intro}</p>}
      <Group>{children}</Group>
    </section>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="px-4 py-8 text-center text-footnote text-secondary">{children}</p>;
}
