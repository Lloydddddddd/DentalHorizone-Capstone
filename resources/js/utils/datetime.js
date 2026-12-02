import dayjs from "dayjs";

/** Current local date/time in the format a datetime-local input expects. */
export function nowForDatetimeLocal() {
    return dayjs().format("YYYY-MM-DDTHH:mm");
}

/**
 * Convert any date-ish value (DB string, ISO string, dayjs object) into the
 * `YYYY-MM-DDTHH:mm` value a datetime-local input needs. Returns "" when the
 * value is missing or cannot be parsed.
 */
export function toDatetimeLocal(value) {
    if (!value) return "";

    const parsed = dayjs(value);

    return parsed.isValid() ? parsed.format("YYYY-MM-DDTHH:mm") : "";
}

/** Friendly schedule display, e.g. "Dec 2, 2026 · 9:00 AM". */
export function formatSchedule(value, fallback = "—") {
    if (!value) return fallback;

    const parsed = dayjs(value);

    return parsed.isValid() ? parsed.format("MMM D, YYYY · h:mm A") : fallback;
}

/** Format a money value for display. */
export function formatPeso(value) {
    return `₱${Number(value ?? 0).toLocaleString("en-PH", {
        minimumFractionDigits: 2,
    })}`;
}
