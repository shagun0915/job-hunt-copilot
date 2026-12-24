import { cn } from "@/lib/utils";

// Every quarter hour, plus 23:59 for "due by end of day".
const TIMES = [
  ...Array.from({ length: 96 }, (_, i) => {
    const h = String(Math.floor(i / 4)).padStart(2, "0");
    return `${h}:${String((i % 4) * 15).padStart(2, "0")}`;
  }),
  "23:59",
];

function label(time: string) {
  const [h, m] = time.split(":");
  const hour = Number(h);
  return `${hour % 12 || 12}:${m} ${hour < 12 ? "AM" : "PM"}`;
}

/**
 * Date picker + time dropdown. Replaces `datetime-local`, whose popup in Safari
 * picks only the date, leaving the time to be typed segment by segment.
 * Submits `${name}Date` and `${name}Time`; read them with `readDateTime`.
 */
export function DateTimeField({
  name,
  defaultTime,
  required,
  className,
}: {
  name: string;
  defaultTime: string;
  required?: boolean;
  className?: string;
}) {
  const box = "h-8 min-w-0 rounded-lg border border-border bg-surface px-2 text-sm";
  return (
    <div className={cn("flex gap-2", className)}>
      <input
        type="date"
        name={`${name}Date`}
        required={required}
        aria-label="Date"
        className={cn(box, "flex-1")}
      />
      <select
        name={`${name}Time`}
        defaultValue={defaultTime}
        aria-label="Time"
        className={box}
      >
        {TIMES.map((t) => (
          <option key={t} value={t}>
            {label(t)}
          </option>
        ))}
      </select>
    </div>
  );
}
