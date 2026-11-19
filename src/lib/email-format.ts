// Email templates: defaults, placeholders and the renderer. Pure, so the
// server sends with it and the committee's editors preview with it live.
//
// Template syntax (kept small enough to edit in a plain text box):
//   {{placeholder}}       filled in per event and person (see PLACEHOLDERS)
//   **bold**  *italic*    inline emphasis
//   [link text](url)      a link; the url can be a placeholder
//   [[fill in]]           something the sender must replace before sending
// A blank line starts a new paragraph. A line whose placeholders are all
// empty (say an event with no description) is left out.

export const TEMPLATE_KEYS = ["confirmed", "waitlist", "reminder", "action_required", "signature"] as const;
export type TemplateKey = (typeof TEMPLATE_KEYS)[number];

export type Template = { subject: string; body: string };

export const TEMPLATE_INFO: Record<TemplateKey, { name: string; when: string }> = {
  confirmed: { name: "Confirmed", when: "Sent automatically when someone is picked for an event or gets a spot off the waitlist." },
  waitlist: { name: "Waitlist", when: "Sent automatically when someone is put on the waitlist." },
  reminder: { name: "Reminder", when: "Sent automatically to confirmed people the day before the event." },
  action_required: { name: "Action required", when: "Never sent automatically. Start from it when emailing an event's volunteers, e.g. when the partner needs individual registration." },
  signature: { name: "Signature", when: "Added to the end of every email above." },
};

const DETAILS = `{{event_heading}}
*{{description}}*
**Date:** {{date}}
**Time:** {{time}}
**Location:** {{location}}
{{instructions}}`;

const ARRIVAL = "Please arrive 15 minutes before the starting time and stay for the entire duration of the event. Arriving late or leaving early will result in a {{penalty}} point penalty.";

export const DEFAULT_TEMPLATES: Record<TemplateKey, Template> = {
  confirmed: {
    subject: "[CONFIRMED] {{event_name}}",
    body: `Hi Volunteers,

Thank you for signing up! You are **confirmed** for {{day}}'s {{event_name}} event. The details are below:

${DETAILS}

**Attendance Instructions:**
{{checkin}} Tap Check out on the [event page]({{event_link}}) when you leave. Failure to follow the attendance instructions will result in a {{penalty}} point penalty.

${ARRIVAL}

Can't make it anymore? Drop out on the [event page]({{event_link}}) as early as possible so someone on the waitlist can take your spot. {{late_drop_rule}}

Thank you! We look forward to seeing you there.

Best,
CS Committee`,
  },
  waitlist: {
    subject: "[WAITLIST] {{event_name}}",
    body: `Hi Volunteers,

Thank you for signing up! You are **waitlisted** (#{{waitlist_position}}) for the {{event_name}} event on {{short_date}}.

**Event Details:**
{{event_heading}}
*{{description}}*

**Time:** {{time}}
**Location:** {{location}}

If any spots open up, we will notify you of the opportunity to fill in!

Best,
CS Committee`,
  },
  reminder: {
    subject: "[REMINDER] {{event_name}} Reminder",
    body: `This is a reminder that you are confirmed to attend {{day}}'s {{event_name}} event! Please see the event details below:

**{{date}}**
{{event_heading}}
*{{time}}*
*{{description}}*
**Location:** {{location}}
{{instructions}}

**Attendance Instructions:**
{{checkin}} Tap Check out on the [event page]({{event_link}}) when you leave. Failure to follow the attendance instructions will result in a {{penalty}} point penalty.

${ARRIVAL}

Thank you! We look forward to seeing you there.

Best,
CS Committee`,
  },
  action_required: {
    subject: "[ACTION REQUIRED] {{event_name}} Event Confirmation",
    body: `Hi Volunteers,

Thank you for signing up! You have been chosen for the {{event_name}} event on {{date}}.

**URGENT: Individual Registration Required**
All selected volunteers must register individually through the organization's website using [this link]([[registration link]]). Once you have signed up, please reply to this email with proof of your registration. **The registration deadline is EOD [[deadline]]. Failure to register will result in a {{penalty}} CS point deduction.**

**Event Details:**
${DETAILS}

${ARRIVAL}

Thank you! We look forward to seeing you there.

Best,
CS Committee`,
  },
  signature: {
    subject: "",
    body: `--
* * * * *
Adrien, Sonika, Max, Emma, Rick
______________________
Community Service Committee
Mu Chapter | Beta Alpha Psi
Stern School of Business | NYU
bap.mu.cs@gmail.com`,
  },
};

export const PLACEHOLDERS: { key: string; about: string }[] = [
  { key: "event_name", about: "Partner | Title" },
  { key: "event_heading", about: "Event name and points, bold red" },
  { key: "points", about: "CS points for the event" },
  { key: "description", about: "Event description" },
  { key: "date", about: "Saturday, October 31" },
  { key: "short_date", about: "Oct. 31" },
  { key: "day", about: "Saturday" },
  { key: "time", about: "7:30 AM - 11:30 AM" },
  { key: "location", about: "Address, linked to Google Maps" },
  { key: "instructions", about: "What to wear, bring, where to meet" },
  { key: "checkin", about: "How check-in works for this event" },
  { key: "event_link", about: "The event's page in the portal" },
  { key: "penalty", about: "No-show penalty, e.g. -1" },
  { key: "late_drop_rule", about: "The late-drop rule for the term" },
  { key: "waitlist_position", about: "Their place on the waitlist" },
  { key: "first_name", about: "The recipient's first name" },
];

/** A placeholder's value: plain text, a link, or the red event heading. */
export type VarValue = string | { text: string; href: string } | { text: string; heading: true };
export type Vars = Record<string, VarValue>;

const textOf = (v: VarValue | undefined) => (v === undefined ? "" : typeof v === "string" ? v : v.text);

const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const PLACEHOLDER = /\{\{\s*([a-z_]+)\s*\}\}/g;
const FILL_IN = /\[\[([^\][]+)\]\]/g;

/** `[[fill ins]]` left in a template, which must be replaced before sending. */
export function findFillIns(...texts: string[]): string[] {
  return [...new Set(texts.flatMap((t) => [...t.matchAll(FILL_IN)].map((m) => m[1].trim())))];
}

/** Drops lines whose placeholders are all empty and squeezes extra blank lines. */
function prepare(body: string, vars: Vars): string[] {
  const lines = body.replace(/\r\n/g, "\n").split("\n").filter((line) => {
    const keys = [...line.matchAll(PLACEHOLDER)].map((m) => m[1]).filter((k) => k in vars);
    return keys.length === 0 || keys.some((k) => textOf(vars[k]).trim() !== "");
  });
  const out: string[] = [];
  for (const line of lines) {
    if (line.trim() === "" && (out.length === 0 || out[out.length - 1].trim() === "")) continue;
    out.push(line);
  }
  while (out.length && out[out.length - 1].trim() === "") out.pop();
  return out;
}

/** Subject lines: placeholders as plain text, no formatting. */
export function renderSubject(subject: string, vars: Vars): string {
  return subject.replace(PLACEHOLDER, (all, k: string) => (k in vars ? textOf(vars[k]) : all)).replace(/\s+/g, " ").trim();
}

/** Plain-text version, for mail clients that don't show HTML. */
export function renderText(body: string, vars: Vars): string {
  return prepare(body, vars)
    .join("\n")
    .replace(/\[([^\]\n]+)\]\(([^)\n]+)\)/g, (_all, label: string, url: string) => {
      const href = url.replace(PLACEHOLDER, (a, k: string) => (k in vars ? (typeof vars[k] === "object" && "href" in (vars[k] as object) ? (vars[k] as { href: string }).href : textOf(vars[k])) : a));
      return `${label} (${href})`;
    })
    .replace(PLACEHOLDER, (all, k: string) => (k in vars ? textOf(vars[k]) : all))
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/\*(?=\S)([^*\n]+?)(?<=\S)\*/g, "$1");
}

const HEADING_STYLE = "color:#a6192e;font-weight:700";
const LINK_STYLE = "color:#1155cc";
const FILL_STYLE = "background:#fde68a;border-radius:3px;padding:0 2px";

/**
 * HTML version. Placeholders and fill-ins become private-use tokens before
 * the markup pass, so nothing in an event's text is read as formatting.
 */
export function renderHtml(body: string, vars: Vars, opts: { muted?: boolean } = {}): string {
  const values: VarValue[] = [];
  const fills: string[] = [];
  const tokenized = prepare(body, vars)
    .join("\n")
    .replace(PLACEHOLDER, (all, k: string) => (k in vars ? `${values.push(vars[k]) - 1}` : all))
    .replace(FILL_IN, (_all, f: string) => `${fills.push(f.trim()) - 1}`);

  const valueHtml = (v: VarValue) =>
    typeof v === "string"
      ? escapeHtml(v).replace(/\n/g, "<br>")
      : "heading" in v
        ? `<span style="${HEADING_STYLE}">${escapeHtml(v.text)}</span>`
        : `<a href="${escapeHtml(v.href)}" style="${LINK_STYLE}">${escapeHtml(v.text)}</a>`;
  const fillHtml = (i: number) => `<mark style="${FILL_STYLE}">[[${escapeHtml(fills[i])}]]</mark>`;

  const inline = (s: string) =>
    escapeHtml(s)
      .replace(/\[([^\]\n]+)\]\(([^)\n]+)\)/g, (_all, label: string, url: string) => {
        const fill = /^(\d+)$/.exec(url.trim());
        if (fill) return `<a href="#" style="${LINK_STYLE}">${label}</a> ${fillHtml(Number(fill[1]))}`;
        const href = url.replace(/(\d+)/g, (_a, i: string) => {
          const v = values[Number(i)];
          return escapeHtml(typeof v === "object" && "href" in v ? v.href : textOf(v));
        });
        return `<a href="${href}" style="${LINK_STYLE}">${label}</a>`;
      })
      .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
      .replace(/\*(?=\S)([^*\n]+?)(?<=\S)\*/g, "<em>$1</em>")
      .replace(/(\d+)/g, (_a, i: string) => valueHtml(values[Number(i)]))
      .replace(/(\d+)/g, (_a, i: string) => fillHtml(Number(i)));

  const color = opts.muted ? "color:#80868b;" : "";
  return tokenized
    .split(/\n\s*\n/)
    .map((para) => `<p style="margin:0 0 16px;${color}">${para.split("\n").map(inline).join("<br>")}</p>`)
    .join("");
}

/** A full email: the body, then the signature, wrapped for mail clients. */
export function renderEmail(template: Template, signature: string, vars: Vars) {
  const sig = signature.trim();
  return {
    subject: renderSubject(template.subject, vars),
    text: renderText(template.body, vars) + (sig ? `\n\n${renderText(sig, vars)}` : ""),
    html:
      `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.5;color:#202124">` +
      renderHtml(template.body, vars) +
      (sig ? `<div style="margin-top:24px">${renderHtml(sig, vars, { muted: true })}</div>` : "") +
      `</div>`,
  };
}
