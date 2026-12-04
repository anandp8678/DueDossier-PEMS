const DATE_ONLY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Dates are ISO strings (UTC timestamp or YYYY-MM-DD) from the API; display DD-MM-YYYY in IST. */
export function formatDateIn(iso: string): string {
  const trimmed = iso.trim();
  const dateMatch = DATE_ONLY_RE.exec(trimmed);
  if (dateMatch) {
    const [, yStr, mStr, dStr] = dateMatch;
    const year = Number(yStr);
    const month = Number(mStr);
    const day = Number(dStr);
    const utcCheck = new Date(Date.UTC(year, month - 1, day));
    if (
      utcCheck.getUTCFullYear() !== year ||
      utcCheck.getUTCMonth() !== month - 1 ||
      utcCheck.getUTCDate() !== day
    ) {
      throw new Error(`Invalid date: ${iso}`);
    }
    return `${dStr}-${mStr}-${yStr}`;
  }

  const d = new Date(trimmed);
  if (Number.isNaN(d.getTime())) throw new Error(`Invalid date: ${iso}`);
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)!.value;
  return `${get("day")}-${get("month")}-${get("year")}`;
}

/** Display UTC ISO timestamp as DD-MM-YYYY, HH:mm IST in Asia/Kolkata. */
export function formatDateTimeIn(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) throw new Error(`Invalid date: ${iso}`);
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)!.value;
  return `${get("day")}-${get("month")}-${get("year")}, ${get("hour")}:${get("minute")} IST`;
}

/** Today's date in India (YYYY-MM-DD), so "today" never shifts by the viewer's time zone. */
export function todayIstIsoDate(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
}

/** Current Asia/Kolkata YYYY-MM-DDTHH:mm string for HTML datetime-local inputs. */
export function nowIstDatetimeInput(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)!.value;
  return `${get("year")}-${get("month")}-${get("day")}T${get("hour")}:${get("minute")}`;
}

/** Convert an Asia/Kolkata YYYY-MM-DDTHH:mm input value into a UTC ISO string. */
export function istDatetimeInputToUtcIso(value: string): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value.trim());
  if (!m) return null;
  const parsed = new Date(`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:00+05:30`);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

export function isFutureIstDatetimeInput(value: string, skewMs = 120_000): boolean {
  const iso = istDatetimeInputToUtcIso(value);
  if (!iso) return false;
  return new Date(iso).getTime() > Date.now() + skewMs;
}

/** Uppercase India-time weekday/date banner like "FRIDAY, DECEMBER 4". */
export function istHeroDateBanner(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Kolkata",
    weekday: "long",
    month: "long",
    day: "numeric",
  })
    .format(now)
    .toUpperCase();
}

/** Time-of-day greeting in Asia/Kolkata. */
export function istGreeting(now: Date = new Date()): string {
  const hourPart = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    hourCycle: "h23",
  })
    .formatToParts(now)
    .find((p) => p.type === "hour")?.value;
  const hour = Number(hourPart ?? "12");
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}
