import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dayjs from "dayjs";
import { CalendarDays, ChevronLeft, ChevronRight, Clock, Loader2 } from "lucide-react";

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const POLL_INTERVAL_MS = 60_000;

const DEFAULT_DURATION_MINUTES = 30;

function formatDuration(minutes) {
    const total = Number(minutes) > 0 ? Number(minutes) : DEFAULT_DURATION_MINUTES;
    const hours = Math.floor(total / 60);
    const rest = total % 60;

    if (hours && rest) return `${hours} hr ${rest} min`;
    if (hours) return `${hours} hr${hours === 1 ? "" : "s"}`;
    return `${rest} min`;
}

function slotReasonLabel(reason) {
    switch (reason) {
        case "closed":
            return "Clinic closed";
        case "full":
            return "Fully booked";
        case "past":
            return "Time has passed";
        case "booked":
            return "Already booked";
        case "closing":
            return "Does not fit before closing time";
        default:
            return "No longer available";
    }
}

export default function AvailabilityCalendar({
    value = "",
    onChange = () => {},
    disabled = false,
    refreshToken = 0,
    duration = 0,
    selectionKey = "",
}) {
    // The whole booking occupies one continuous block, so every availability
    // request carries the combined length of the selected services.
    const effectiveDuration =
        Number(duration) > 0 ? Math.round(Number(duration)) : DEFAULT_DURATION_MINUTES;

    const initialValue = value && value.includes("T") ? value : "";
    const initialDate = initialValue ? initialValue.split("T")[0] : null;

    const onChangeRef = useRef(onChange);
    const selectedTimeRef = useRef(initialValue ? initialValue.split("T")[1]?.slice(0, 5) : null);
    const lastEmittedRef = useRef(value || "");

    const [viewMonth, setViewMonth] = useState(() =>
        initialDate ? dayjs(initialDate).startOf("month") : dayjs().startOf("month")
    );
    const [days, setDays] = useState({});
    const [loadingMonth, setLoadingMonth] = useState(true);
    const [monthError, setMonthError] = useState("");
    const [selectedDate, setSelectedDate] = useState(initialDate);
    const [selectedTime, setSelectedTime] = useState(selectedTimeRef.current);
    const [timeSlots, setTimeSlots] = useState([]);
    const [loadingTimes, setLoadingTimes] = useState(false);
    const [timeError, setTimeError] = useState("");
    const [notice, setNotice] = useState("");
    // Bumped whenever the user picks a date so times refetch even when the
    // same date is clicked again (selectedDate alone would not change).
    const [timesRequestKey, setTimesRequestKey] = useState(0);

    useEffect(() => {
        onChangeRef.current = onChange;
    }, [onChange]);

    useEffect(() => {
        selectedTimeRef.current = selectedTime;
    }, [selectedTime]);

    const emit = useCallback((nextValue) => {
        lastEmittedRef.current = nextValue;
        onChangeRef.current(nextValue);
    }, []);

    const monthKey = viewMonth.format("YYYY-MM");

    // Load month availability, then keep it fresh while the calendar is open.
    useEffect(() => {
        let cancelled = false;

        const fetchMonth = async (quiet = false) => {
            if (!quiet) setLoadingMonth(true);

            try {
                const response = await fetch(
                    `/slots/availability?month=${monthKey}&duration=${effectiveDuration}`,
                    {
                        headers: { Accept: "application/json" },
                        cache: "no-store",
                    }
                );

                if (!response.ok) throw new Error("Failed to load availability");

                const json = await response.json();
                if (cancelled) return;

                const nextDays = {};
                (json.days || []).forEach((day) => {
                    nextDays[day.date] = day;
                });

                setDays(nextDays);
                setMonthError("");
            } catch (error) {
                if (!cancelled) {
                    setMonthError("Unable to load availability. Please try again.");
                }
            } finally {
                if (!cancelled && !quiet) setLoadingMonth(false);
            }
        };

        fetchMonth();
        const interval = window.setInterval(() => fetchMonth(true), POLL_INTERVAL_MS);

        const handleVisible = () => {
            if (document.visibilityState === "visible") fetchMonth(true);
        };

        window.addEventListener("focus", handleVisible);
        document.addEventListener("visibilitychange", handleVisible);

        return () => {
            cancelled = true;
            window.clearInterval(interval);
            window.removeEventListener("focus", handleVisible);
            document.removeEventListener("visibilitychange", handleVisible);
        };
    }, [monthKey, refreshToken, effectiveDuration]);

    // Load times for the selected date, and refresh them periodically too.
    useEffect(() => {
        if (!selectedDate) {
            setTimeSlots([]);
            setTimeError("");
            setLoadingTimes(false);
            return;
        }

        let cancelled = false;

        const fetchTimes = async (quiet = false) => {
            if (!quiet) setLoadingTimes(true);

            try {
                const response = await fetch(
                    `/slots/times?date=${selectedDate}&duration=${effectiveDuration}`,
                    {
                        headers: { Accept: "application/json" },
                        cache: "no-store",
                    }
                );

                if (!response.ok) throw new Error("Failed to load times");

                const json = await response.json();
                if (cancelled) return;

                const slots = json.slots || [];
                setTimeSlots(slots);
                setTimeError("");

                const currentTime = selectedTimeRef.current;
                if (currentTime && !slots.some((slot) => slot.time === currentTime && slot.available)) {
                    setSelectedTime(null);
                    emit("");
                    setNotice("That time was just taken. Please choose another slot.");
                }
            } catch (error) {
                if (!cancelled) setTimeError("Unable to load times. Please try again.");
            } finally {
                if (!cancelled && !quiet) setLoadingTimes(false);
            }
        };

        fetchTimes();
        const interval = window.setInterval(() => fetchTimes(true), POLL_INTERVAL_MS);

        return () => {
            cancelled = true;
            window.clearInterval(interval);
        };
    }, [selectedDate, timesRequestKey, emit, refreshToken, effectiveDuration]);

    // If the selected date is filled, closed, deleted, or navigated away from,
    // clear it. Wait until the month has loaded so an in-flight request does
    // not wipe a valid selection.
    useEffect(() => {
        if (!selectedDate || loadingMonth || monthError) return;

        const info = days[selectedDate];
        if (info && info.status === "available") return;

        setSelectedDate(null);
        setSelectedTime(null);
        setTimeSlots([]);
        emit("");
        setNotice("That date is no longer available. Please choose another date.");
    }, [days, selectedDate, emit, loadingMonth, monthError]);

    // Keep the component in sync when the parent clears or replaces the value.
    useEffect(() => {
        if (value === lastEmittedRef.current) return;
        lastEmittedRef.current = value || "";

        if (!value) {
            setSelectedDate(null);
            setSelectedTime(null);
            return;
        }

        const [date, time] = value.split("T");
        if (date) {
            setSelectedDate(date);
            const parsed = dayjs(date);
            if (parsed.isValid()) setViewMonth(parsed.startOf("month"));
        }
        setSelectedTime(time ? time.slice(0, 5) : null);
    }, [value]);

    // When the chosen services change, the previously selected start time may
    // no longer fit the new combination. Keep the date, but ask for a new time.
    const lastSelectionRef = useRef(selectionKey);

    useEffect(() => {
        if (lastSelectionRef.current === selectionKey) return;
        lastSelectionRef.current = selectionKey;

        if (!selectedTimeRef.current && !lastEmittedRef.current) return;

        setSelectedTime(null);
        setNotice("Your services changed. Please choose a new time for the updated visit length.");
        emit("");
    }, [selectionKey, emit]);

    const cells = useMemo(() => {
        const first = viewMonth.startOf("month");
        const offset = first.day();
        const total = viewMonth.daysInMonth();
        const items = Array.from({ length: offset }, () => null);

        for (let day = 1; day <= total; day += 1) {
            items.push(first.date(day));
        }

        while (items.length % 7 !== 0) items.push(null);

        return items;
    }, [viewMonth]);

    const today = dayjs().startOf("day");
    const previousDisabled = disabled || !viewMonth.isAfter(dayjs().startOf("month"));
    const availableTimeCount = timeSlots.filter((slot) => slot.available).length;
    const hasAnyOpenDate = Object.values(days).some((day) => day.status === "available");

    const selectDate = (dateKey, isAvailable) => {
        if (disabled || !isAvailable) return;

        setSelectedDate(dateKey);
        setSelectedTime(null);
        setTimeSlots([]);
        setNotice("");
        setTimesRequestKey((key) => key + 1);
        emit("");
    };

    const selectTime = (time) => {
        if (disabled || !selectedDate) return;

        setSelectedTime(time);
        setNotice("");
        emit(`${selectedDate}T${time}`);
    };

    return (
        <div className="w-full rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
            <div className="mb-4 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-clinic-navy">
                    <CalendarDays className="h-5 w-5 text-orange-500" />
                    <p className="text-[15px] font-semibold">{viewMonth.format("MMMM YYYY")}</p>
                </div>
                <div className="flex items-center gap-1">
                    <button
                        type="button"
                        onClick={() => setViewMonth((current) => current.subtract(1, "month"))}
                        disabled={previousDisabled}
                        aria-label="Previous month"
                        className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-600 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                        <ChevronLeft className="h-4 w-4" />
                    </button>
                    <button
                        type="button"
                        onClick={() => setViewMonth((current) => current.add(1, "month"))}
                        disabled={disabled}
                        aria-label="Next month"
                        className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-600 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                        <ChevronRight className="h-4 w-4" />
                    </button>
                </div>
            </div>

            <div className="mb-1 grid grid-cols-7 gap-1">
                {WEEKDAYS.map((label) => (
                    <div key={label} className="py-1 text-center text-[10px] font-bold uppercase tracking-wide text-slate-400 sm:text-[11px]">
                        {label}
                    </div>
                ))}
            </div>

            {loadingMonth ? (
                <div className="flex h-56 items-center justify-center text-slate-400">
                    <Loader2 className="mr-2 h-5 w-5 animate-spin" />
                    <span className="text-[13px]">Loading availability…</span>
                </div>
            ) : (
                <div className="grid grid-cols-7 gap-1">
                    {cells.map((day, index) => {
                        if (!day) return <div key={`empty-${index}`} className="h-10 sm:h-11" />;

                        const dateKey = day.format("YYYY-MM-DD");
                        const info = days[dateKey];
                        const isPast = day.isBefore(today, "day");
                        const isAvailable = !isPast && info?.status === "available";
                        const isSelected = selectedDate === dateKey;
                        const isToday = day.isSame(today, "day");
                        const reason = isPast
                            ? "Past date"
                            : info?.status === "closed"
                              ? "Clinic closed"
                              : info?.status === "ended"
                                ? "No more times left today"
                                : info?.status === "full"
                                  ? "No time fits your selected services"
                                  : "No schedule";

                        return (
                            <button
                                key={dateKey}
                                type="button"
                                onClick={() => selectDate(dateKey, isAvailable)}
                                disabled={disabled || !isAvailable}
                                aria-pressed={isSelected}
                                aria-label={`${day.format("MMMM D, YYYY")} — ${isAvailable ? `${info.remaining} slot${info.remaining === 1 ? "" : "s"} available` : reason}`}
                                title={isAvailable ? `${info.remaining} slot${info.remaining === 1 ? "" : "s"} available` : reason}
                                className={[
                                    "relative flex h-10 flex-col items-center justify-center rounded-lg text-[13px] font-semibold transition sm:h-11 sm:text-[14px]",
                                    isSelected
                                        ? "bg-orange-500 text-white shadow-md shadow-orange-500/30"
                                        : isAvailable
                                          ? "border border-transparent text-slate-700 hover:border-orange-200 hover:bg-orange-50"
                                          : "cursor-not-allowed bg-slate-50 text-slate-300",
                                    isToday && !isSelected ? "ring-1 ring-inset ring-clinic-navy/30" : "",
                                ].join(" ")}
                            >
                                <span>{day.date()}</span>
                                {isAvailable && (
                                    <span
                                        className={[
                                            "mt-0.5 h-1 w-1 rounded-full",
                                            isSelected ? "bg-white" : info.remaining <= 3 ? "bg-orange-500" : "bg-emerald-500",
                                        ].join(" ")}
                                    />
                                )}
                            </button>
                        );
                    })}
                </div>
            )}

            {monthError && (
                <p className="mt-3 text-[12px] font-medium text-red-600">{monthError}</p>
            )}

            {!loadingMonth && !monthError && !hasAnyOpenDate && (
                <p className="mt-3 text-[12px] text-slate-500">No open dates this month. Try the next month.</p>
            )}

            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-slate-100 pt-3 text-[10px] text-slate-500 sm:text-[11px]">
                <span className="flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-emerald-500" /> Available
                </span>
                <span className="flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-orange-500" /> Few slots left
                </span>
                <span className="flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-slate-200" /> Fully booked / unavailable
                </span>
            </div>

            <div className="mt-4 border-t border-slate-100 pt-4">
                {selectedDate ? (
                    <>
                        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                            <div>
                                <p className="flex items-center gap-2 text-[13px] font-semibold text-clinic-navy">
                                    <Clock className="h-4 w-4 text-orange-500" />
                                    {dayjs(selectedDate).format("dddd, MMMM D, YYYY")}
                                </p>
                                <p className="mt-1 text-[11px] text-slate-500">
                                    Each time below reserves {formatDuration(effectiveDuration)} for your selected services.
                                </p>
                            </div>
                            {!loadingTimes && (
                                <p className="text-[11px] font-medium text-slate-500">
                                    {availableTimeCount} start time{availableTimeCount === 1 ? "" : "s"} available
                                </p>
                            )}
                        </div>

                        {loadingTimes ? (
                            <div className="flex h-16 items-center justify-center text-slate-400">
                                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                <span className="text-[12px]">Loading times…</span>
                            </div>
                        ) : timeError ? (
                            <p className="text-[12px] font-medium text-red-600">{timeError}</p>
                        ) : timeSlots.length === 0 ? (
                            <p className="text-[12px] text-slate-500">No appointment times are configured for this date.</p>
                        ) : availableTimeCount === 0 ? (
                            <p className="text-[12px] font-medium text-red-600">
                                No times left for this date. Please choose another date.
                            </p>
                        ) : (
                            <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                                {timeSlots.map((slot) => {
                                    const isSelected = selectedTime === slot.time;

                                    return (
                                        <button
                                            key={slot.time}
                                            type="button"
                                            onClick={() => selectTime(slot.time)}
                                            disabled={disabled || !slot.available}
                                            aria-pressed={isSelected}
                                            title={
                                                slot.available
                                                    ? `Available: ${slot.label} to ${slot.end_label}`
                                                    : slotReasonLabel(slot.reason)
                                            }
                                            className={[
                                                "rounded-lg border px-2 py-2 text-[12px] font-semibold leading-tight transition sm:text-[13px]",
                                                isSelected
                                                    ? "border-orange-500 bg-orange-500 text-white shadow-sm"
                                                    : slot.available
                                                      ? "border-slate-200 bg-white text-slate-700 hover:border-orange-300 hover:bg-orange-50"
                                                      : "cursor-not-allowed border-slate-100 bg-slate-50 text-slate-300 line-through",
                                            ].join(" ")}
                                        >
                                            {slot.label}
                                            <span
                                                className={[
                                                    "mt-0.5 block text-[10px] font-normal",
                                                    isSelected ? "text-white/80" : "text-slate-400",
                                                ].join(" ")}
                                            >
                                                to {slot.end_label}
                                            </span>
                                        </button>
                                    );
                                })}
                            </div>
                        )}
                    </>
                ) : (
                    <p className="flex items-center gap-2 text-[12px] text-slate-500">
                        <CalendarDays className="h-4 w-4 text-slate-300" />
                        Select a highlighted date to see available times.
                    </p>
                )}

                {notice && (
                    <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-[12px] font-medium text-amber-700">
                        {notice}
                    </p>
                )}
            </div>
        </div>
    );
}
