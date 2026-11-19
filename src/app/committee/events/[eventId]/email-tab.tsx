"use client";

import { useEffect, useMemo, useState } from "react";
import { EmailEditor } from "@/components/email-editor";
import { Button, Field, Group, Notice, Select, cx } from "@/components/ui";
import { api, errorMessage } from "@/lib/api-client";
import { findFillIns, TEMPLATE_INFO, type Template, type TemplateKey, type Vars } from "@/lib/email-format";
import type { ConsoleEvent } from "./types";

type Recipient = { signupId: string; netId: string; name: string; status: "APPLIED" | "SELECTED" | "WAITLISTED"; waitlistPos: number | null };
type Composer = { vars: Vars; templates: Record<TemplateKey, Template>; recipients: Recipient[] };
type Start = Exclude<TemplateKey, "signature"> | "blank";

const STARTS: Start[] = ["action_required", "confirmed", "waitlist", "reminder", "blank"];
const STATUS_LABEL = { APPLIED: "Signed up", SELECTED: "Confirmed", WAITLISTED: "Waitlist" } as const;

const GROUPS = [
  { key: "SELECTED", label: "Confirmed" },
  { key: "WAITLISTED", label: "Waitlist" },
  { key: "APPLIED", label: "Not picked yet" },
  { key: "all", label: "Everyone" },
] as const;

/** Write an email from a template and send it to some of the event's sign-ups. */
export function EmailTab({ event, onNotice }: { event: ConsoleEvent; onNotice: (m: string) => void }) {
  const [data, setData] = useState<Composer | null>(null);
  const [start, setStart] = useState<Start>("action_required");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [to, setTo] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  // Sending takes a second tap that names how many people it goes to.
  const [armed, setArmed] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<Composer>(`/committee/events/${event.id}/email`)
      .then((d) => {
        setData(d);
        setSubject(d.templates.action_required.subject);
        setBody(d.templates.action_required.body);
        const confirmed = d.recipients.filter((r) => r.status === "SELECTED");
        setTo(new Set((confirmed.length ? confirmed : d.recipients).map((r) => r.signupId)));
      })
      .catch((err) => setError(errorMessage(err)));
  }, [event.id]);

  // Any change to the email or its recipients needs a fresh confirmation.
  useEffect(() => setArmed(false), [subject, body, to]);

  const chosen = useMemo(() => data?.recipients.filter((r) => to.has(r.signupId)) ?? [], [data, to]);

  if (error && !data) return <Notice tone="crimson">{error}</Notice>;
  if (!data) return <div className="h-40 animate-pulse rounded-xl bg-fill" />;
  if (data.recipients.length === 0) return <p className="rounded-2xl bg-surface px-6 py-10 text-center text-footnote text-secondary">No one has signed up for this event yet.</p>;

  const inGroup = (g: (typeof GROUPS)[number]["key"]) => data.recipients.filter((r) => g === "all" || r.status === g);
  const fills = findFillIns(subject, body);
  // Preview as the first person it's going to.
  const first = chosen[0];
  const previewVars: Vars = {
    ...data.vars,
    first_name: first?.name.split(/\s+/)[0] ?? "",
    waitlist_position: first?.waitlistPos ? String(first.waitlistPos) : "",
  };

  function pickStart(next: Start) {
    setStart(next);
    const t = next === "blank" ? { subject: "", body: "Hi Volunteers,\n\n\n\nBest,\nCS Committee" } : data!.templates[next];
    setSubject(t.subject);
    setBody(t.body);
  }

  function toggle(id: string) {
    setTo((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  }

  async function send() {
    setBusy(true);
    setError(null);
    try {
      const res = await api<{ emailed: number }>(`/committee/events/${event.id}/email`, { body: { subject, body, signupIds: [...to] } });
      onNotice(`Email sent to ${res.emailed} ${res.emailed === 1 ? "person" : "people"}.`);
      setArmed(false);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      {error && <Notice tone="crimson">{error}</Notice>}

      <div className="grid gap-6 lg:grid-cols-2">
        <Field label="Start from" htmlFor="email-start" hint={start === "blank" ? undefined : "Edits here only change this email. Change the template itself under Manage."}>
          <Select id="email-start" value={start} onChange={(e) => pickStart(e.target.value as Start)}>
            {STARTS.map((s) => (
              <option key={s} value={s}>{s === "blank" ? "Blank" : `${TEMPLATE_INFO[s].name} template`}</option>
            ))}
          </Select>
        </Field>

        <div className="space-y-2">
          <p className="text-footnote font-medium">To</p>
          <div className="flex flex-wrap gap-1.5">
            {GROUPS.map((g) => {
              const people = inGroup(g.key);
              if (!people.length && g.key !== "all") return null;
              const active = people.length > 0 && people.length === to.size && people.every((p) => to.has(p.signupId));
              return (
                <button
                  key={g.key}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setTo(new Set(people.map((p) => p.signupId)))}
                  className={cx(
                    "rounded-full px-3 py-1 text-footnote font-medium transition-colors",
                    active ? "bg-crimson text-on-crimson" : "bg-fill text-secondary hover:text-text",
                  )}
                >
                  {g.label} <span className="tabular-nums">{people.length}</span>
                </button>
              );
            })}
          </div>
          <details className="group">
            <summary className="cursor-pointer text-footnote text-secondary hover:text-text">
              {chosen.length} {chosen.length === 1 ? "person" : "people"} picked · choose people
            </summary>
            <Group className="mt-2 max-h-72 overflow-y-auto">
              {data.recipients.map((r) => (
                <label key={r.signupId} className="flex cursor-pointer items-center gap-3 px-4 py-2.5 hover-tile">
                  <input type="checkbox" className="h-4 w-4 accent-crimson" checked={to.has(r.signupId)} onChange={() => toggle(r.signupId)} />
                  <span className="min-w-0 flex-1 truncate">
                    <span className="font-medium">{r.name}</span> <span className="text-footnote text-secondary">{r.netId}</span>
                  </span>
                  <span className="text-footnote text-secondary">
                    {STATUS_LABEL[r.status]}
                    {r.waitlistPos ? ` #${r.waitlistPos}` : ""}
                  </span>
                </label>
              ))}
            </Group>
          </details>
        </div>
      </div>

      <EmailEditor idPrefix="event-email" subject={subject} body={body} onSubject={setSubject} onBody={setBody} vars={previewVars} signature={data.templates.signature.body} />

      <div className="flex flex-wrap items-center gap-3">
        {armed ? (
          <>
            <Button size="lg" disabled={busy} onClick={send}>
              {busy ? "Sending…" : `Send to ${chosen.length} ${chosen.length === 1 ? "person" : "people"}`}
            </Button>
            <Button size="lg" variant="plain" disabled={busy} onClick={() => setArmed(false)}>Cancel</Button>
          </>
        ) : (
          <Button size="lg" disabled={chosen.length === 0 || fills.length > 0 || !subject.trim()} onClick={() => setArmed(true)}>
            Send email
          </Button>
        )}
        <span className="text-footnote text-secondary">
          {fills.length > 0
            ? "Fill in the highlighted parts first."
            : chosen.length === 0
              ? "Pick who to send it to."
              : "Each person gets their own copy; no one sees the others' addresses."}
        </span>
      </div>
    </div>
  );
}
