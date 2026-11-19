import "server-only";
import { formatInTimeZone } from "date-fns-tz";
import type { Vars } from "@/lib/email-format";
import { formatEventRange, formatTime, TIMEZONE } from "@/lib/time";
import { appUrl, type OutgoingEmail } from "./email";

type EventInfo = {
  id: string;
  slug: string;
  title: string;
  partnerOrg: string | null;
  locationName: string | null;
  address: string | null;
  instructions: string | null;
  description?: string | null;
  startsAt: Date;
  endsAt: Date;
  points: number;
  minMinutes: number;
  checkinMode: "LINK" | "QR";
  term?: { lateDropHours: number; noShowPenalty: number };
};

function lateDropRule(e: EventInfo): string {
  const hours = e.term?.lateDropHours ?? 24;
  const penalty = Math.abs(e.term?.noShowPenalty ?? -1);
  return `Drops within ${hours} hours of the start may cost ${penalty} point${penalty === 1 ? "" : "s"} unless the committee excuses them.`;
}

const SIGNOFF = "\n\n— BAP Community Service Committee";

function eventBlock(e: EventInfo): string {
  const lines = [
    `${e.title}${e.partnerOrg ? ` with ${e.partnerOrg}` : ""}`,
    formatEventRange(e.startsAt, e.endsAt),
    [e.locationName, e.address].filter(Boolean).join(", "),
  ].filter(Boolean);
  return lines.map((l) => `  ${l}`).join("\n");
}

function checkinHowTo(e: EventInfo): string {
  const how =
    e.checkinMode === "QR"
      ? "When you arrive, scan the QR code shown by the BAP committee member on site, then tap Check in."
      : "When you arrive, open your event page and tap Check in. Your phone will ask for your location once.";
  return `${how}\nEvent page: ${appUrl(`/events/${e.slug}`)}`;
}

/** "Partner | Title", unless the title already names the partner. */
export function eventName(e: { title: string; partnerOrg: string | null }): string {
  const partner = e.partnerOrg?.trim();
  return partner && !e.title.toLowerCase().includes(partner.toLowerCase()) ? `${partner} | ${e.title}` : e.title;
}

const fmtPoints = (n: number) => String(Math.round(n * 100) / 100);

/** Placeholder values for an event (see PLACEHOLDERS in lib/email-format). */
export function eventVars(e: EventInfo): Vars {
  const where = [e.locationName, e.address].filter(Boolean).join(", ");
  const query = e.address || e.locationName || "";
  const at = (f: string) => formatInTimeZone(e.startsAt, TIMEZONE, f);
  const penalty = e.term?.noShowPenalty ?? -1;
  return {
    event_name: eventName(e),
    event_heading: { text: `${eventName(e)} (${fmtPoints(e.points)} CS)`, heading: true },
    points: fmtPoints(e.points),
    description: e.description?.trim() ?? "",
    date: at("EEEE, MMMM d"),
    short_date: at("MMM. d").replace("May.", "May"),
    day: at("EEEE"),
    time: `${formatTime(e.startsAt)} - ${formatTime(e.endsAt)}`,
    location: query ? { text: where, href: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}` } : "",
    instructions: e.instructions?.trim() ?? "",
    checkin:
      e.checkinMode === "QR"
        ? "When you arrive, scan the QR code shown by the BAP committee member on site, then tap Check in."
        : "When you arrive, open the event page and tap Check in (your phone will ask for your location once).",
    event_link: appUrl(`/events/${e.slug}`),
    penalty: String(penalty),
    late_drop_rule: lateDropRule(e),
    waitlist_position: "",
    first_name: "",
  };
}

export function selectedEmail(to: string, e: EventInfo): OutgoingEmail {
  return { to, eventId: e.id, kind: "selected", template: "confirmed", vars: eventVars(e) };
}

export function waitlistedEmail(to: string, e: EventInfo, position: number): OutgoingEmail {
  return { to, eventId: e.id, kind: "waitlisted", template: "waitlist", vars: { ...eventVars(e), waitlist_position: String(position) } };
}

export function promotedEmail(to: string, e: EventInfo): OutgoingEmail {
  return { ...selectedEmail(to, e), kind: "promoted" };
}

export function spotOpenEmail(to: string, e: EventInfo): OutgoingEmail {
  return {
    to,
    eventId: e.id,
    kind: "spot_open",
    subject: `Spot open, first to claim: ${e.title}`,
    text: `Someone dropped out of an event you're waitlisted for:\n\n${eventBlock(e)}\n\nThe spot goes to whoever claims it first. Claim it here: ${appUrl(`/events/${e.slug}`)}${SIGNOFF}`,
  };
}

export function reminderEmail(to: string, e: EventInfo): OutgoingEmail {
  return { to, eventId: e.id, kind: "reminder", template: "reminder", vars: eventVars(e) };
}

export function pointsRecordedEmail(
  to: string,
  e: EventInfo,
  outcome: "ATTENDED" | "NO_SHOW" | "EXCUSED",
  points: number,
  termTotal: number,
  next: { name: string; points: number; due: string } | null,
): OutgoingEmail {
  const what =
    outcome === "ATTENDED"
      ? `You attended: ${points >= 0 ? "+" : ""}${points} points awarded.`
      : outcome === "EXCUSED"
        ? "Your absence was excused: no points added or removed."
        : `You were marked as a no-show: ${points} point${Math.abs(points) === 1 ? "" : "s"}.`;
  return {
    to,
    eventId: e.id,
    kind: "points_recorded",
    subject: `Points awarded: ${e.title}`,
    text: `${what}\n\n${eventBlock(e)}\n\nYour total this term: ${termTotal} points.${next ? `\nNext checkpoint: ${next.name}, ${next.points} points ${next.due === "End of semester" ? "by the end of the semester" : `by ${next.due}`}.` : ""}\nSee your history: ${appUrl("/")}\n\nThink this is wrong? Reply to this email.${SIGNOFF}`,
  };
}

export function canceledEmail(to: string, e: EventInfo): OutgoingEmail {
  return {
    to,
    eventId: e.id,
    kind: "canceled",
    subject: `Canceled: ${e.title}`,
    text: `This community service event has been canceled:\n\n${eventBlock(e)}\n\nYou don't need to do anything, and this won't affect your points. Look for other events at ${appUrl("/")}.${SIGNOFF}`,
  };
}

export function restoredEmail(to: string, e: EventInfo): OutgoingEmail {
  return {
    to,
    eventId: e.id,
    kind: "restored",
    subject: `Back on: ${e.title}`,
    text: `Good news: this event is happening after all, and you're still confirmed:\n\n${eventBlock(e)}\n\n${checkinHowTo(e)}${SIGNOFF}`,
  };
}

export function committeeAlertEmail(
  to: string,
  e: EventInfo,
  kind: "early_checkout" | "location_review" | "late_drop",
  who: string,
  detail: string,
): OutgoingEmail {
  const subject = {
    early_checkout: `Early check-out: ${who} at ${e.title}`,
    location_review: `Location review needed: ${who} at ${e.title}`,
    late_drop: `Late drop: ${who} from ${e.title}`,
  }[kind];
  return {
    to,
    eventId: e.id,
    kind: `alert_${kind}`,
    subject,
    text: `${who}: ${detail}\n\n${eventBlock(e)}\n\nReview it here: ${appUrl(`/committee/events/${e.id}`)}\n\n(Sent at ${formatTime(new Date())}.)`,
  };
}
