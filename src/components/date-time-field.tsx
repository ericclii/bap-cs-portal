"use client";

import { CalendarDays, Clock } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { DayPicker } from "react-day-picker";
import { TimeWheels } from "./time-wheels";
import { cx, inputBase } from "./ui";

// Values are New York wall-clock strings, `2026-11-08T09:00`, the same shape a
// datetime-local input uses, so the form and API don't change. The calendar
// only ever reads and writes the date part as plain calendar fields.

const DAY = new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric" });
const DAY_YEAR = new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric" });
// The year only when it isn't this one.
const dayLabel = (d: Date) => (d.getFullYear() === new Date().getFullYear() ? DAY : DAY_YEAR).format(d);

function toCalendarDate(value: string): Date | undefined {
  const [y, m, d] = value.slice(0, 10).split("-").map(Number);
  return y && m && d ? new Date(y, m - 1, d) : undefined;
}

function fromCalendarDate(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function timeLabel(hhmm: string) {
  const [h, m] = hhmm.split(":").map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}

/**
 * Reads a typed time into 24-hour `HH:mm`, or null if it isn't one. Takes
 * "9", "930", "9:30", "9:30p", "9:30 PM", "21:30" and "0930". Without AM/PM,
 * 13–23, 0 or a leading zero read as 24-hour, 12 as noon, and anything else
 * keeps the period the field already had.
 */
export function parseTime(input: string, current: string): string | null {
  const s = input.toLowerCase().replace(/[\s.]/g, "");
  const match = /^(\d{1,2})(?::?(\d{2}))?([ap])?m?$/.exec(s);
  if (!match) return null;
  const [, hs, ms = "0", p] = match;
  let h = Number(hs);
  const m = Number(ms);
  if (m > 59) return null;
  if (p) {
    if (h < 1 || h > 12) return null;
    h = (h % 12) + (p === "p" ? 12 : 0);
  } else if (h > 23) {
    return null;
  } else if (h >= 1 && h <= 11 && !hs.startsWith("0")) {
    if (Number(current.slice(0, 2)) >= 12) h += 12;
  }
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

/** True on a mouse-and-keyboard device, where typing a time beats the wheels. */
function useFinePointer() {
  const [fine, setFine] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(hover: hover) and (pointer: fine)");
    const update = () => setFine(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);
  return fine;
}

/**
 * A date button that opens a calendar, and a time control: a text field you
 * can type into on desktop (its clock opens the wheels), a button that opens
 * scroll wheels on touch.
 */
export function DateTimeField({ id, value, onChange, label }: { id: string; value: string; onChange: (value: string) => void; label: string }) {
  const [open, setOpen] = useState<"date" | "time" | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const date = toCalendarDate(value);
  const time = value.slice(11, 16);
  const fine = useFinePointer();
  // What's typed while the time field has focus; null shows the saved time.
  const [draft, setDraft] = useState<string | null>(null);
  const setTime = (t: string) => onChange(`${value.slice(0, 10)}T${t}`);
  const commitDraft = () => {
    if (draft === null) return;
    const t = parseTime(draft, time || "09:00");
    if (t && t !== time) setTime(t);
    setDraft(null);
  };

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(null);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(null);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={ref} className="relative flex gap-2">
      <button
        id={id}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open === "date"}
        aria-label={`${label}: ${date ? dayLabel(date) : "pick a date"}`}
        onClick={() => setOpen((o) => (o === "date" ? null : "date"))}
        className={cx(inputBase, "flex min-w-0 flex-1 items-center gap-2 text-left", open === "date" && "bg-surface ring-2 ring-crimson/60")}
      >
        <CalendarDays className="h-4 w-4 shrink-0 text-secondary" aria-hidden />
        <span className="truncate tabular-nums">{date ? dayLabel(date) : "Pick a date"}</span>
      </button>
      {fine ? (
        <div
          className={cx(
            "flex w-32 shrink-0 items-center gap-2 rounded-xl bg-fill pr-3.5 text-body text-text transition-[background-color,box-shadow] duration-200 focus-within:bg-surface focus-within:ring-2 focus-within:ring-crimson/60",
            open === "time" && "bg-surface ring-2 ring-crimson/60",
          )}
        >
          <button
            type="button"
            aria-haspopup="dialog"
            aria-expanded={open === "time"}
            aria-label={`${label} time: choose from wheels`}
            onClick={() => setOpen((o) => (o === "time" ? null : "time"))}
            className="grid shrink-0 place-items-center self-stretch pl-3.5 text-secondary transition-colors hover:text-text"
          >
            <Clock className="h-4 w-4" aria-hidden />
          </button>
          <input
            type="text"
            inputMode="text"
            autoComplete="off"
            spellCheck={false}
            aria-label={`${label} time`}
            title="Type a time, like 7pm or 19:30"
            value={draft ?? timeLabel(time)}
            onFocus={(e) => {
              setOpen(null);
              setDraft(timeLabel(time));
              e.currentTarget.select();
            }}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={commitDraft}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                e.currentTarget.blur();
              } else if (e.key === "Escape") {
                e.stopPropagation();
                setDraft(null);
                // Blur after the reset lands so commitDraft sees nothing to save.
                const el = e.currentTarget;
                requestAnimationFrame(() => el.blur());
              }
            }}
            className="min-w-0 flex-1 bg-transparent py-2.5 tabular-nums outline-none"
          />
        </div>
      ) : (
      <button
          type="button"
          aria-haspopup="dialog"
          aria-expanded={open === "time"}
          aria-label={`${label} time: ${timeLabel(time)}`}
          onClick={() => setOpen((o) => (o === "time" ? null : "time"))}
          className={cx(inputBase, "flex w-32 shrink-0 items-center gap-2 text-left", open === "time" && "bg-surface ring-2 ring-crimson/60")}
        >
          <Clock className="h-4 w-4 shrink-0 text-secondary" aria-hidden />
          <span className="tabular-nums">{timeLabel(time)}</span>
        </button>
      )}
      {open === "time" && (
        <div role="dialog" aria-label={`${label} time`} className="pop-in absolute top-full right-0 z-40 mt-2 space-y-2 rounded-2xl bg-surface p-3 shadow-pop">
          <TimeWheels label={label} value={time || "09:00"} onChange={setTime} />
          <button type="button" className="u-line mx-auto block h-9 text-body font-semibold text-crimson" onClick={() => setOpen(null)}>
            Done
          </button>
        </div>
      )}
      {open === "date" && (
        <div role="dialog" aria-label={`${label} date`} className="pop-in absolute top-full left-0 z-40 mt-2 rounded-2xl bg-surface p-3 shadow-pop [transform-origin:top_left]">
          <DayPicker
            mode="single"
            required
            animate
            selected={date}
            defaultMonth={date}
            onSelect={(d) => {
              onChange(`${fromCalendarDate(d)}T${time || "09:00"}`);
              setOpen(null);
            }}
            showOutsideDays
            classNames={{
              root: "relative",
              months: "relative overflow-hidden",
              month: "space-y-2",
              month_caption: "flex h-9 items-center justify-center",
              caption_label: "font-display text-headline font-bold",
              nav: "absolute inset-x-0 top-0 z-10 flex h-9 items-center justify-between",
              button_previous: "hit grid h-9 w-9 place-items-center rounded-full text-secondary transition-colors hover:bg-hover hover:hover-ring hover:text-text disabled:opacity-30",
              button_next: "hit grid h-9 w-9 place-items-center rounded-full text-secondary transition-colors hover:bg-hover hover:hover-ring hover:text-text disabled:opacity-30",
              chevron: "h-4 w-4 fill-current",
              month_grid: "border-collapse",
              weekdays: "",
              weekday: "h-8 w-10 text-caption font-semibold text-secondary",
              week: "",
              day: "p-0 text-center",
              day_button: "h-10 w-10 rounded-full text-body tabular-nums transition-colors duration-200 hover:bg-hover hover:hover-ring",
              today: "font-bold text-crimson",
              selected: "[&>button]:bg-crimson [&>button]:font-semibold [&>button]:text-on-crimson [&>button]:hover:bg-crimson-hover",
              outside: "text-tertiary",
              disabled: "opacity-30",
            }}
          />
        </div>
      )}
    </div>
  );
}
