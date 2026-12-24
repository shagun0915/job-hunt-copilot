import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/**
 * The one user is in India. The server runs in UTC, so every read and display
 * of a wall-clock time has to name the zone.
 */
export const APP_TIME_ZONE = "Asia/Kolkata";
const APP_OFFSET = "+05:30"; // India has no daylight saving

/** YYYY-MM-DD of an instant, as the user's calendar sees it. */
export function dayInAppZone(d: Date): string {
  return d.toLocaleDateString("en-CA", { timeZone: APP_TIME_ZONE });
}

export function startOfAppDay(d: Date): Date {
  return new Date(`${dayInAppZone(d)}T00:00:00${APP_OFFSET}`);
}

/**
 * A date or datetime read from an email. An explicit offset is respected;
 * without one it's IST, and a bare date means the end of that day.
 */
export function parseModelDate(value: string): Date | null {
  let iso = value.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) iso += `T23:59:00${APP_OFFSET}`;
  else if (iso.includes("T") && !/(Z|[+-]\d{2}:?\d{2})$/i.test(iso)) iso += APP_OFFSET;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function fmtDate(d: Date | string | null | undefined) {
  if (!d) return "—";
  const date = typeof d === "string" ? new Date(d) : d;
  return date.toLocaleDateString(undefined, {
    timeZone: APP_TIME_ZONE,
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function fmtDateTime(d: Date | string | null | undefined) {
  if (!d) return "—";
  const date = typeof d === "string" ? new Date(d) : d;
  return date.toLocaleString(undefined, {
    timeZone: APP_TIME_ZONE,
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

/** Combine a DateTimeField's two inputs; null when no date was picked. */
export function readDateTime(formData: FormData, name: string): Date | null {
  const date = String(formData.get(`${name}Date`) ?? "");
  if (!date) return null;
  const time = String(formData.get(`${name}Time`) ?? "") || "00:00";
  const value = new Date(`${date}T${time}:00${APP_OFFSET}`);
  return Number.isNaN(value.getTime()) ? null : value;
}

export function daysBetween(a: Date, b: Date) {
  return Math.round((a.getTime() - b.getTime()) / 86_400_000);
}

export function relativeDays(d: Date | string | null | undefined) {
  if (!d) return "";
  const date = typeof d === "string" ? new Date(d) : d;
  const diff = daysBetween(new Date(), date);
  if (diff === 0) return "today";
  if (diff === 1) return "yesterday";
  if (diff === -1) return "tomorrow";
  if (diff > 0) return `${diff}d ago`;
  return `in ${Math.abs(diff)}d`;
}

export function fmtSalary(min?: number | null, max?: number | null, note?: string | null) {
  const k = (n: number) => `$${Math.round(n / 1000)}k`;
  if (min && max) return `${k(min)}–${k(max)}`;
  if (min) return `${k(min)}+`;
  if (max) return `up to ${k(max)}`;
  return note ?? "—";
}
