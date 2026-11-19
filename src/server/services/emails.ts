import "server-only";
import { after } from "next/server";
import { canonicalEmail } from "@/lib/netid";
import { findFillIns, renderEmail, TEMPLATE_KEYS, type TemplateKey, type Vars } from "@/lib/email-format";
import { nyLocalToUtc } from "@/lib/time";
import { db } from "../db";
import { loadTemplates, sendEmails, type OutgoingEmail } from "../email";
import { eventVars } from "../email-templates";
import { badRequest, notFound } from "../http";

export function isTemplateKey(key: string): key is TemplateKey {
  return (TEMPLATE_KEYS as readonly string[]).includes(key);
}

export async function saveTemplate(key: TemplateKey, subject: string, body: string, by: string) {
  if (key !== "signature" && !subject) throw badRequest("no_subject", "Add a subject");
  const data = { subject: key === "signature" ? "" : subject, body, updatedBy: by };
  await db.emailTemplate.upsert({ where: { key }, create: { key, ...data }, update: data });
}

/** Goes back to the built-in default. */
export async function resetTemplate(key: TemplateKey) {
  await db.emailTemplate.deleteMany({ where: { key } });
}

/** Placeholder values for previews in the template editor. */
export function sampleVars(): Vars {
  return {
    ...eventVars({
      id: "sample",
      slug: "sample-event",
      title: "Food Packing",
      partnerOrg: "Father's Heart Ministries",
      locationName: null,
      address: "545 East 11th Street, New York, NY 10009",
      instructions: "Meet at the side entrance on Avenue B.",
      description: "Guest food serving, assistance, and cleanup with Father's Heart Ministries",
      startsAt: nyLocalToUtc("2026-10-31T07:30"),
      endsAt: nyLocalToUtc("2026-10-31T11:30"),
      points: 4,
      minMinutes: 210,
      checkinMode: "LINK",
      term: { lateDropHours: 24, noShowPenalty: -1 },
    }),
    waitlist_position: "3",
    first_name: "Alex",
  };
}

const firstName = (name: string | null | undefined) => name?.trim().split(/\s+/)[0] ?? "";

/** What the composer needs: the event's placeholder values, who can be emailed and the templates. */
export async function emailComposer(eventId: string) {
  const event = await db.event.findUnique({ where: { id: eventId }, include: { term: { select: { lateDropHours: true, noShowPenalty: true } } } });
  if (!event) throw notFound("Event not found");
  const [signups, templates] = await Promise.all([
    db.signup.findMany({
      where: { eventId, status: { in: ["APPLIED", "SELECTED", "WAITLISTED"] } },
      include: { user: { select: { name: true } } },
      orderBy: [{ status: "asc" }, { waitlistPos: "asc" }, { createdAt: "asc" }],
    }),
    loadTemplates(),
  ]);
  return {
    vars: eventVars(event),
    templates,
    recipients: signups.map((s) => ({ signupId: s.id, netId: s.netId, name: s.user.name, status: s.status, waitlistPos: s.waitlistPos })),
  };
}

/** Sends a committee-written email to some of an event's sign-ups, filled in per person. */
export async function sendEventEmail(eventId: string, input: { subject: string; body: string; signupIds: string[] }) {
  const fills = findFillIns(input.subject, input.body);
  if (fills.length) throw badRequest("fill_ins", `Fill in ${fills.map((f) => `[[${f}]]`).join(", ")} before sending`);
  const event = await db.event.findUnique({ where: { id: eventId }, include: { term: { select: { lateDropHours: true, noShowPenalty: true } } } });
  if (!event) throw notFound("Event not found");
  const signups = await db.signup.findMany({ where: { eventId, id: { in: input.signupIds } }, include: { user: { select: { name: true } } } });
  if (signups.length !== new Set(input.signupIds).size) throw badRequest("stale", "Sign-ups changed. Reload and try again.");

  const templates = await loadTemplates();
  const base = eventVars(event);
  const emails: OutgoingEmail[] = signups.map((s) => ({
    to: canonicalEmail(s.netId),
    eventId,
    kind: "manual",
    ...renderEmail({ subject: input.subject, body: input.body }, templates.signature.body, {
      ...base,
      first_name: firstName(s.user.name),
      waitlist_position: s.waitlistPos ? String(s.waitlistPos) : "",
    }),
  }));
  after(() => sendEmails(emails));
  return { emailed: emails.length };
}
