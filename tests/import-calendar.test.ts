import { describe, expect, it } from "vitest";
import { formatInTimeZone, fromZonedTime } from "date-fns-tz";
import { parseTimeRange, signupWindow } from "../scripts/import-calendar";

const ny = (s: string) => fromZonedTime(s, "America/New_York");
const show = (d: Date) => formatInTimeZone(d, "America/New_York", "EEE MMM d HH:mm");

describe("calendar times", () => {
  it.each([
    ["9:30 AM - 1:30 PM", ["09:30", "13:30"]],
    ["12:30 - 1:45 pm", ["12:30", "13:45"]],
    ["7:30 - 11:30", ["07:30", "11:30"]],
    ["10:00 AM - 2:00PM", ["10:00", "14:00"]],
    ["11:30 - 2pm", ["11:30", "14:00"]],
    ["10:00-12:00", ["10:00", "12:00"]],
  ])("%s", (input, expected) => expect(parseTimeRange(input)).toEqual(expected));

  it("rejects what it can't read", () => {
    expect(parseTimeRange("Various Times*")).toBeNull();
    expect(parseTimeRange("11:30 - 2pm and 3-6pm")).toBeNull();
  });
});

describe("sign-up release", () => {
  const early = ny("2026-11-01T09:00");

  it("BAP-only Saturday opens Sunday 4 PM of its week and closes at the start", () => {
    const w = signupWindow("2026-11-21", ny("2026-11-21T10:00"), false, early)!;
    expect([show(w.opens), show(w.closes)]).toEqual(["Sun Nov 15 16:00", "Sat Nov 21 10:00"]);
  });

  it("BAP-only Sunday opens the Sunday before", () => {
    const w = signupWindow("2026-11-22", ny("2026-11-22T12:00"), false, early)!;
    expect(show(w.opens)).toBe("Sun Nov 15 16:00");
  });

  it("partner registration opens about two weeks out", () => {
    const w = signupWindow("2026-11-21", ny("2026-11-21T10:00"), true, early)!;
    expect(show(w.opens)).toBe("Sun Nov 8 16:00");
  });

  it("late additions open now; past events get nothing", () => {
    const now = ny("2026-11-10T19:00");
    const w = signupWindow("2026-11-15", ny("2026-11-15T10:00"), true, now)!;
    expect(w.opens).toBe(now);
    expect(show(w.closes)).toBe("Sun Nov 15 10:00");
    expect(signupWindow("2026-11-10", ny("2026-11-10T10:00"), false, now)).toBeNull();
  });
});
