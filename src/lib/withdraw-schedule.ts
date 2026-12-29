/**
 * When withdrawals are open (withdrawal_rules.allowed_weekdays / open_time /
 * close_time, 0017), always in Cameroon time — the same rule
 * request_withdrawal applies on the server. Pure; shared by the withdraw page
 * and Admin > Withdrawal Rules.
 */

export const SCHEDULE_TIME_ZONE = "Africa/Douala";

export type WithdrawSchedule = {
  /** ISO weekdays, 1 = Monday ... 7 = Sunday. */
  allowed_weekdays?: number[] | null;
  /** "08:00:00"; null with close_time = all day. */
  open_time?: string | null;
  close_time?: string | null;
};

export const ALL_WEEKDAYS: readonly number[] = [1, 2, 3, 4, 5, 6, 7];

/** "08:00" / "08:00:00" -> 480, "24:00" -> 1440; null when empty or invalid. */
export function timeToMinutes(value: string | null | undefined): number | null {
  if (!value) return null;
  const m = value.match(/^(\d{1,2}):(\d{2})/);
  if (!m) return null;
  const minutes = Number(m[1]) * 60 + Number(m[2]);
  return minutes >= 0 && minutes <= 1440 ? minutes : null;
}

/** 480 -> "08:00", 1440 -> "24:00". */
export function minutesToTime(minutes: number): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
}

/** The opening window in minutes, or null for "all day". */
export function scheduleHours(s: WithdrawSchedule): { open: number; close: number } | null {
  const open = timeToMinutes(s.open_time);
  const close = timeToMinutes(s.close_time);
  if (open === null || close === null || open >= close) return null;
  return { open, close };
}

export function scheduleDays(s: WithdrawSchedule): number[] {
  const days = Array.isArray(s.allowed_weekdays) ? s.allowed_weekdays : ALL_WEEKDAYS;
  return ALL_WEEKDAYS.filter((d: number) => days.indexOf(d) >= 0);
}

const WEEKDAY_INDEX: Record<string, number> = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 };

/** ISO weekday and minutes since midnight, in Cameroon. */
export function doualaClock(date: Date = new Date()): { isodow: number; minutes: number } {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: SCHEDULE_TIME_ZONE,
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const get = (type: string) => parts.find((p: Intl.DateTimeFormatPart) => p.type === type)?.value ?? "";
  return {
    isodow: WEEKDAY_INDEX[get("weekday")] ?? 1,
    minutes: (Number(get("hour")) % 24) * 60 + Number(get("minute")),
  };
}

export type ScheduleState =
  | { open: true }
  | {
      open: false;
      reason: "day" | "hours";
      /** Next opening; null when no weekday is allowed at all. inDays 0 = later today. */
      next: { isodow: number; minutes: number; inDays: number } | null;
    };

export function scheduleState(s: WithdrawSchedule, clock = doualaClock()): ScheduleState {
  const days = scheduleDays(s);
  const hours = scheduleHours(s);
  const dayOk = days.indexOf(clock.isodow) >= 0;
  const hoursOk = hours === null || (clock.minutes >= hours.open && clock.minutes < hours.close);
  if (dayOk && hoursOk) return { open: true };

  const start = hours ? hours.open : 0;
  let next: { isodow: number; minutes: number; inDays: number } | null = null;
  for (let inDays = 0; inDays <= 7 && next === null; inDays++) {
    const isodow = ((clock.isodow - 1 + inDays) % 7) + 1;
    if (days.indexOf(isodow) < 0) continue;
    if (inDays === 0 && clock.minutes >= start) continue;
    next = { isodow, minutes: start, inDays };
  }
  return { open: false, reason: dayOk ? "hours" : "day", next };
}

/** Weekday name in `locale` for ISO weekday 1..7 (2024-01-01 was a Monday). */
export function weekdayName(isodow: number, locale: string): string {
  return new Intl.DateTimeFormat(locale, { weekday: "long", timeZone: "UTC" }).format(
    new Date(Date.UTC(2024, 0, isodow))
  );
}

/** "Saturday and Sunday" in `locale`. */
export function weekdayList(days: number[], locale: string): string {
  const names = days.map((d: number) => weekdayName(d, locale));
  try {
    return new Intl.ListFormat(locale, { style: "long", type: "conjunction" }).format(names);
  } catch {
    return names.join(", ");
  }
}
