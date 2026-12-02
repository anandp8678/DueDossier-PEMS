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
