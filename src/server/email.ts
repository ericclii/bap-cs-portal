import "server-only";
import nodemailer from "nodemailer";
import { DEFAULT_TEMPLATES, renderEmail, TEMPLATE_KEYS, type Template, type TemplateKey, type Vars } from "@/lib/email-format";
import { db } from "./db";

/**
 * Sends email through the committee's Gmail account (free, ~500/day) using
 * an app password. Without credentials, messages are only logged to the
 * EmailMessage table so local development works with no setup.
 */
const gmailUser = process.env.GMAIL_USER;
const gmailPassword = process.env.GMAIL_APP_PASSWORD;
export const emailConfigured = Boolean(gmailUser && gmailPassword);

const transport = emailConfigured
  ? nodemailer.createTransport({ service: "gmail", auth: { user: gmailUser, pass: gmailPassword } })
  : null;

/** The committee's address. Everything goes out from it once GMAIL_APP_PASSWORD is set. */
export const COMMITTEE_ADDRESS = gmailUser || "bap.mu.cs@gmail.com";
const FROM_NAME = process.env.EMAIL_FROM_NAME || "Beta Alpha Psi Community Service";

export function appUrl(path = ""): string {
  const base = (process.env.BETTER_AUTH_URL ?? "http://localhost:3000").replace(/\/$/, "");
  return `${base}${path}`;
}

type Envelope = { to: string; kind: string; eventId?: string | null };
/** Either ready-made content, or a committee template rendered at send time. */
export type OutgoingEmail = Envelope & ({ subject: string; text: string; html?: string } | { template: TemplateKey; vars: Vars });
type RenderedEmail = Envelope & { subject: string; text: string; html?: string };

/** Every template, with the committee's edits over the defaults. */
export async function loadTemplates(): Promise<Record<TemplateKey, Template & { edited: boolean }>> {
  const rows = await db.emailTemplate.findMany();
  const byKey = new Map(rows.map((r) => [r.key, r]));
  return Object.fromEntries(
    TEMPLATE_KEYS.map((k) => {
      const row = byKey.get(k);
      return [k, row ? { subject: row.subject, body: row.body, edited: true } : { ...DEFAULT_TEMPLATES[k], edited: false }];
    }),
  ) as Record<TemplateKey, Template & { edited: boolean }>;
}

function render(message: OutgoingEmail, templates: Awaited<ReturnType<typeof loadTemplates>>): RenderedEmail {
  if (!("template" in message)) return message;
  const { template, vars, ...envelope } = message;
  return { ...envelope, ...renderEmail(templates[template], templates.signature.body, vars) };
}

export async function sendEmail(message: OutgoingEmail): Promise<void> {
  await sendEmails([message]);
}

async function deliver(message: RenderedEmail): Promise<void> {
  const record = await db.emailMessage.create({
    data: {
      to: message.to,
      subject: message.subject,
      body: message.text,
      kind: message.kind,
      eventId: message.eventId ?? null,
      status: transport ? "queued" : "logged",
    },
  });
  if (!transport) {
    if (process.env.NODE_ENV !== "test") console.info(`[email:logged] ${message.kind} → ${message.to}: ${message.subject}`);
    return;
  }
  try {
    await transport.sendMail({
      from: `"${FROM_NAME}" <${gmailUser}>`,
      to: message.to,
      subject: message.subject,
      text: message.text,
      ...(message.html ? { html: message.html } : {}),
    });
    await db.emailMessage.update({ where: { id: record.id }, data: { status: "sent", sentAt: new Date() } });
  } catch (err) {
    console.error("Email failed", err);
    await db.emailMessage.update({
      where: { id: record.id },
      data: { status: "failed", error: String((err as Error).message ?? err).slice(0, 500) },
    });
  }
}

/** Sends a batch sequentially (Gmail rate-limits parallel SMTP sessions). */
export async function sendEmails(messages: OutgoingEmail[]): Promise<void> {
  if (!messages.length) return;
  const templates = messages.some((m) => "template" in m) ? await loadTemplates() : null;
  for (const m of messages) await deliver(templates ? render(m, templates) : (m as RenderedEmail));
}

/** Canonical emails of everyone on the committee, for committee alerts. */
export async function committeeEmails(): Promise<string[]> {
  const members = await db.committeeMember.findMany({ select: { netId: true } });
  const bootstrap = (process.env.CHAIR_NETIDS ?? "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
  const netIds = [...new Set([...members.map((m) => m.netId), ...bootstrap])];
  return netIds.map((n) => `${n}@nyu.edu`);
}
