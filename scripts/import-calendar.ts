/**
 * Adds the upcoming events from the committee's outreach calendar sheet.
 *
 *   npx tsx scripts/import-calendar.ts "Outreach & Calendar Fall 2026 - Fall 26 Calendar.csv"          # show the plan
 *   npx tsx scripts/import-calendar.ts "Outreach & Calendar Fall 2026 - Fall 26 Calendar.csv" --apply  # create the events
 *
 * Sign-ups open at 4 PM New York time and stay open until the event starts:
 *   - BAP sign-up only: opens the Sunday before the event (its week).
 *   - Also needs the partner's own registration (a link or "reg" in Notes):
 *     opens the Sunday a week earlier (about two weeks out), leaving time to
 *     register with the partner.
 * Opening times that already passed open now.
 *
 * Rows that can't go live as-is (no location or spots, a location that
 * can't be found, or already confirmed through the old Google Form) are
 * created as drafts for the committee to finish. Events already in the
 * portal (same partner, title and start) are skipped, so re-running is safe.
 * Uses DATABASE_URL, so point it at the database you want.
 */
import "dotenv/config";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { PrismaPg } from "@prisma/adapter-pg";
import { formatInTimeZone, fromZonedTime } from "date-fns-tz";
import { PrismaClient } from "../src/generated/prisma/client";

const TZ = "America/New_York";
const STERN = { latitude: 40.72906, longitude: -73.99645, address: "44 W 4th St, New York, NY 10012" };
const SLUG_ALPHABET = "abcdefghijkmnpqrstuvwxyz23456789";
const HOUR = 3600_000;

// --- CSV ------------------------------------------------------------------

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') (cell += '"'), i++;
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") row.push(cell), (cell = "");
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell), rows.push(row), (row = []), (cell = "");
    } else cell += c;
  }
  if (cell || row.length) row.push(cell), rows.push(row);
  return rows;
}

// --- Times ----------------------------------------------------------------

type Clock = { h: number; m: number; period?: "AM" | "PM" };

function readClock(s: string): Clock | null {
  const m = /^(\d{1,2})(?::(\d{2}))?\s*([ap])?\.?m?\.?$/i.exec(s.trim());
  if (!m) return null;
  return { h: Number(m[1]), m: Number(m[2] ?? 0), period: m[3] ? (m[3].toLowerCase() === "a" ? "AM" : "PM") : undefined };
}

const to24 = (c: Clock, period: "AM" | "PM") => (c.h % 12) + (period === "PM" ? 12 : 0);

/** "9:30 AM - 1:30 PM", "12:30 - 1:45 pm", "7:30 - 11:30", "10:00 AM - 2:00PM" → ["HH:mm", "HH:mm"]. */
export function parseTimeRange(s: string): [string, string] | null {
  const parts = s.split(/\s*[-–]\s*/);
  if (parts.length !== 2) return null;
  const [a, b] = parts.map(readClock);
  if (!a || !b) return null;
  // A bare hour: 7–11 reads as morning, 12 and 1–6 as afternoon (events run in daytime).
  const guess = (c: Clock): "AM" | "PM" => (c.h >= 7 && c.h <= 11 ? "AM" : "PM");
  const endPeriod = b.period ?? (a.period && b.h < a.h && b.h !== 12 ? "PM" : a.period) ?? guess(b);
  let startPeriod = a.period ?? endPeriod;
  if (!a.period && to24(a, startPeriod) > to24(b, endPeriod)) startPeriod = "AM"; // "11:30 - 2pm"
  const fmt = (c: Clock, p: "AM" | "PM") => `${String(to24(c, p)).padStart(2, "0")}:${String(c.m).padStart(2, "0")}`;
  return [fmt(a, startPeriod), fmt(b, endPeriod)];
}

// --- Release schedule -------------------------------------------------------

/** yyyy-mm-dd shifted by whole days. */
function addDays(day: string, n: number): string {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** The Sunday before `day` (a week back when `day` is itself a Sunday). */
function sundayBefore(day: string): string {
  const dow = new Date(`${day}T12:00:00Z`).getUTCDay();
  return addDays(day, -(dow === 0 ? 7 : dow));
}

const at4pm = (day: string) => fromZonedTime(`${day}T16:00`, TZ);

/**
 * Opens 4 PM the Sunday before (a week earlier for partner registration),
 * or now if that's passed; closes when the event starts. Null once it has.
 */
export function signupWindow(day: string, startsAt: Date, external: boolean, now: Date): { opens: Date; closes: Date; note?: string } | null {
  if (startsAt <= now) return null;
  const opens = at4pm(external ? addDays(sundayBefore(day), -7) : sundayBefore(day));
  return opens < now ? { opens: now, closes: startsAt, note: "opens now" } : { opens, closes: startsAt };
}

// --- Geocoding ----------------------------------------------------------------

async function geocode(q: string): Promise<{ latitude: number; longitude: number } | null> {
  const url = `https://photon.komoot.io/api/?limit=1&lat=40.75&lon=-73.98&q=${encodeURIComponent(q)}`;
  const res = await fetch(url, { headers: { "User-Agent": "baphub-calendar-import" } });
  if (!res.ok) return null;
  const f = (await res.json()).features?.[0];
  if (!f) return null;
  const [longitude, latitude] = f.geometry.coordinates;
  // Only trust results in the five boroughs' rough box.
  if (latitude < 40.45 || latitude > 40.95 || longitude < -74.3 || longitude > -73.65) return null;
  return { latitude, longitude };
}

const looksLikeAddress = (s: string) => /\d/.test(s) && /\b(st|street|ave|avenue|road|rd|blvd|pl|place|sq|square)\b/i.test(s) && !/^\s*\d{1,2}(:\d{2})?\s*(am|pm)?\s*-/i.test(s);

// --- Main -------------------------------------------------------------------

async function main() {
  const file = process.argv[2];
  const apply = process.argv.includes("--apply");
  if (!file) {
    console.error('Usage: npx tsx scripts/import-calendar.ts "<calendar.csv>" [--apply]');
    process.exit(1);
  }
  const rows = parseCsv(readFileSync(file, "utf8"));
  const header = rows.findIndex((r) => r[0] === "Week #");
  const cols = rows[header];
  const col = (r: string[], name: string) => (r[cols.indexOf(name)] ?? "").trim();
  const now = new Date();
  const year = Number(formatInTimeZone(now, TZ, "yyyy"));

  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }) });
  try {
    const term = await db.term.findFirst({ where: { isCurrent: true } });
    if (!term) throw new Error("No current term. Create one under Manage first.");

    for (const r of rows.slice(header + 1)) {
      if (!/^\d+$/.test(col(r, "Week #")) || col(r, "Event?") !== "TRUE") continue;
      const [mm, dd] = col(r, "Date").split("/").map(Number);
      const day = `${year}-${String(mm).padStart(2, "0")}-${String(dd).padStart(2, "0")}`;
      const partnerOrg = col(r, "Organization");
      // Events go by the organization's name ("Letters of Love"), not the sheet's activity column.
      const title = partnerOrg || col(r, "Event");
      const label = `${day} ${partnerOrg} | ${title}`;
      if (day < formatInTimeZone(now, TZ, "yyyy-MM-dd")) continue; // past events stay in the tracker sheet

      const times = parseTimeRange(col(r, "Time"));
      if (!times) {
        console.log(`SKIP  ${label}: can't read the time "${col(r, "Time")}"`);
        continue;
      }
      const startsAt = fromZonedTime(`${day}T${times[0]}`, TZ);
      const endsAt = fromZonedTime(`${day}T${times[1]}`, TZ);
      if (startsAt <= now) continue; // past events stay in the tracker sheet

      const exists = await db.event.findFirst({ where: { termId: term.id, title, partnerOrg, startsAt } });
      if (exists) {
        console.log(`EXISTS ${label}`);
        continue;
      }

      const drafts: string[] = [];
      const notes = col(r, "Notes");
      const external = /https?:\/\/|\breg(istration)?\b/i.test(notes);
      const partnerLink = /https?:\/\/\S+/.exec(notes)?.[0];

      const location = col(r, "Location");
      let place: { latitude: number; longitude: number } | null = null;
      let address: string | null = null;
      let locationName: string | null = null;
      if (/\bKMC\b/i.test(location)) {
        place = STERN;
        address = STERN.address;
        locationName = location;
      } else if (location && looksLikeAddress(location)) {
        address = location.replace(/\.$/, "");
        place = await geocode(address.replace(/^meet at\s+/i, "").replace(/\s+just .*$/i, ""));
        if (!place) drafts.push("couldn't find the address on the map; drop the pin");
      } else {
        drafts.push(location ? `location "${location}" isn't an address` : "no location");
      }

      const spots = Number(col(r, "Spots"));
      const capacity = Number.isInteger(spots) && spots > 0 ? spots : 20;
      if (!(spots > 0)) drafts.push("no spot count (set to 20)");
      if (col(r, "Confirmation Sent?") === "TRUE") drafts.push("confirmations already sent through the Google Form");

      const window = signupWindow(day, startsAt, external, now);
      if (!window) drafts.push("already started");
      const opens = window?.opens ?? now;
      const closes = window?.closes ?? new Date(Math.min(startsAt.getTime() - HOUR, now.getTime() + HOUR));

      const instructions = external
        ? `This event also needs individual registration with ${partnerOrg}${partnerLink ? `: ${partnerLink}` : ""}. Once you're confirmed, the committee will email you the link and deadline.`
        : null;
      const points = Number(col(r, "Points")) || term.defaultEventPoints;
      const publish = drafts.length === 0;

      const when = (d: Date) => formatInTimeZone(d, TZ, "EEE MMM d h:mm a");
      console.log(
        `${publish ? "ADD  " : "DRAFT"} ${label} · ${times.join("–")} · ${points} pts · ${capacity} spots · ${external ? "partner reg" : "BAP only"}` +
          `\n      sign-ups ${when(opens)} → ${when(closes)}${window?.note ? ` (${window.note})` : ""}` +
          (drafts.length ? `\n      draft: ${drafts.join("; ")}` : ""),
      );
      if (!apply) continue;

      await db.event.create({
        data: {
          termId: term.id,
          slug: Array.from(randomBytes(8), (b) => SLUG_ALPHABET[b % SLUG_ALPHABET.length]).join(""),
          qrSecret: randomBytes(32).toString("base64url"),
          title,
          partnerOrg: partnerOrg || null,
          description: col(r, "Description") || null,
          instructions,
          locationName,
          address,
          latitude: place?.latitude ?? STERN.latitude,
          longitude: place?.longitude ?? STERN.longitude,
          startsAt,
          endsAt,
          capacity,
          points,
          minMinutes: Math.round((endsAt.getTime() - startsAt.getTime()) / 60_000),
          signupOpensAt: opens,
          signupClosesAt: closes,
          checkinMode: "LINK",
          publishedAt: publish ? now : null,
          createdById: "calendar-import",
        },
      });
    }
    if (!apply) console.log("\nNothing written. Re-run with --apply to create these.");
  } finally {
    await db.$disconnect();
  }
}

if (process.argv[1]?.endsWith("import-calendar.ts")) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
