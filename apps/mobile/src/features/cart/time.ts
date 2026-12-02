import { chicagoPartsOf } from "@cotto/shared";

export const DAY_LABELS = ["Today", "Tomorrow"];

export function chicagoTodayYMD() {
  const fmt = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago", year: "numeric", month: "2-digit", day: "2-digit" });
  const [year, month, day] = fmt.format(new Date()).split("-").map(Number);
  return { year, month, day };
}

export function addDaysYMD({ year, month, day }: { year: number; month: number; day: number }, offset: number) {
  const anchor = new Date(Date.UTC(year, month - 1, day + offset, 12));
  return { year: anchor.getUTCFullYear(), month: anchor.getUTCMonth() + 1, day: anchor.getUTCDate() };
}

/** "6:15 PM" in Chicago time. */
export function formatClock(date: Date): string {
  const parts = chicagoPartsOf(date);
  const hour12 = parts.hour % 12 === 0 ? 12 : parts.hour % 12;
  return `${hour12}:${String(parts.minute).padStart(2, "0")} ${parts.hour < 12 ? "AM" : "PM"}`;
}

/** "Today 6:15 PM" / "Tomorrow 6:15 PM" / "Tue 6:15 PM", Chicago time. */
export function formatDayClock(date: Date): string {
  const today = chicagoTodayYMD();
  const ymd = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago", year: "numeric", month: "2-digit", day: "2-digit" })
    .format(date)
    .split("-")
    .map(Number);
  const sameDay = (o: number) => {
    const d = addDaysYMD(today, o);
    return d.year === ymd[0] && d.month === ymd[1] && d.day === ymd[2];
  };
  const day = sameDay(0)
    ? "Today"
    : sameDay(1)
      ? "Tomorrow"
      : new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", weekday: "short" }).format(date);
  return `${day} ${formatClock(date)}`;
}
