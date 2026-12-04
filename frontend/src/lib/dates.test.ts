import { describe, expect, it } from "vitest";
import {
  formatDateIn,
  formatDateTimeIn,
  istDatetimeInputToUtcIso,
  istGreeting,
  istHeroDateBanner,
  nowIstDatetimeInput,
} from "./dates";

describe("formatDateIn", () => {
  it("converts UTC to Asia/Kolkata DD-MM-YYYY", () => {
    expect(formatDateIn("2026-03-31T20:00:00Z")).toBe("01-04-2026");
  });

  it("formats ISO YYYY-MM-DD due dates without shifting day and rejects invalid dates", () => {
    expect(formatDateIn("2026-12-10")).toBe("10-12-2026");
    expect(() => formatDateIn("2026-02-30")).toThrow(/Invalid date/);
  });

  it("formats UTC timestamp to Asia/Kolkata DD-MM-YYYY, HH:mm IST", () => {
    expect(formatDateTimeIn("2026-03-31T20:15:00Z")).toBe("01-04-2026, 01:45 IST");
    expect(formatDateTimeIn("2026-03-31T18:45:00Z")).toBe("01-04-2026, 00:15 IST");
  });

  it("formats and parses Asia/Kolkata datetime-local inputs cleanly", () => {
    const sample = new Date("2026-12-04T08:05:00Z");
    expect(nowIstDatetimeInput(sample)).toBe("2026-12-04T13:35");
    expect(istDatetimeInputToUtcIso("2026-12-04T13:35")).toBe("2026-12-04T08:05:00.000Z");
  });

  it("formats IST hero date banner and time-of-day greetings", () => {
    expect(istHeroDateBanner(new Date("2026-12-04T09:00:00Z"))).toBe("FRIDAY, DECEMBER 4");
    expect(istGreeting(new Date("2026-12-04T03:30:00Z"))).toBe("Good morning");
    expect(istGreeting(new Date("2026-12-04T09:00:00Z"))).toBe("Good afternoon");
    expect(istGreeting(new Date("2026-12-04T14:00:00Z"))).toBe("Good evening");
  });
});
