import React, { useEffect, useState } from "react";
import axios from "axios";
import { router } from "@inertiajs/react";
import { CalendarClock, X } from "lucide-react";
import Modal from "@/Components/Modal";
import RowAction from "@/Pages/Appointments/Components/RowAction";
import { CalendarIcon } from "@/Pages/Appointments/AppointmentsTable";
import { formatSchedule, toDatetimeLocal } from "@/utils/datetime";

export default function AppointmentsTableRescheduleButton({ appointment }) {
    const [open, setOpen] = useState(false);
    const [newDate, setNewDate] = useState("");
    const [processing, setProcessing] = useState(false);
    const [error, setError] = useState("");
    const [success, setSuccess] = useState("");

    useEffect(() => {
        if (open) {
            setNewDate(
                toDatetimeLocal(
                    appointment?.next_appointment_input ||
                        appointment?.date_of_visit_input ||
                        appointment?.next_appointment ||
                        appointment?.date_of_visit
                )
            );
            setError("");
            setSuccess("");
            setProcessing(false);
        }
    }, [open, appointment]);

    const handleReschedule = async () => {
        if (!newDate) {
            setError("Please choose a new date and time.");
            return;
        }

        setProcessing(true);
        setError("");
        setSuccess("");

        try {
            const response = await axios.put(
                `/appointments/${appointment.id}/reschedule`,
                {
                    date_of_visit: newDate,
                    next_appointment: newDate,
                }
            );

            setSuccess(
                response?.data?.message ||
                    "Appointment rescheduled successfully."
            );

            // Give the user a moment to read the confirmation, then close.
            setTimeout(() => {
                setOpen(false);
                router.reload({
                    only: ["appointments", "appointmentStats"],
                });
            }, 600);
        } catch (err) {
            const data = err?.response?.data;
            let message = "Failed to reschedule appointment.";

            if (data?.message) {
                message = data.message;
            } else if (data?.errors) {
                message = Object.values(data.errors)
                    .flat()
                    .filter(Boolean)
                    .join(" ");
            } else if (data?.error) {
                message = data.error;
            }

            setError(message);
        } finally {
            setProcessing(false);
        }
    };

    return (
        <>
            <RowAction
                tone="reschedule"
                onClick={() => setOpen(true)}
            >
                Reschedule
            </RowAction>

            <Modal show={open} onClose={() => !processing && setOpen(false)}>
                {/* Header */}
                <div className="flex items-start justify-between border-b border-clinic-line px-8 py-6">
                    <div className="flex items-start gap-4">
                        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#fdf1e1] text-clinic-accent">
                            <CalendarClock className="h-6 w-6" />
                        </span>
                        <div>
                            <h2 className="text-[20px] font-semibold text-clinic-ink">
                                Reschedule appointment
                            </h2>
                            <p className="mt-1 text-[14px] text-slate-500">
                                Move the visit for{" "}
                                {appointment?.patient_name}
                            </p>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={() => !processing && setOpen(false)}
                        className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
                        aria-label="Close"
                        disabled={processing}
                    >
                        <X className="h-5 w-5" />
                    </button>
                </div>

                {/* Body */}
                <div className="px-8 py-7">
                    {error && (
                        <div className="mb-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-[13px] text-red-700">
                            {error}
                        </div>
                    )}

                    {success && (
                        <div className="mb-5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-[13px] text-emerald-700">
                            {success}
                        </div>
                    )}

                    <div className="mb-5 flex items-center gap-3">
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#fdf1e1] text-clinic-accent">
                            <CalendarIcon className="h-4 w-4" />
                        </span>
                        <div>
                            <h3 className="text-[15px] font-semibold text-clinic-ink">
                                New date &amp; time
                            </h3>
                            <p className="text-[12px] text-slate-500">
                                Choose an available slot for the same service.
                            </p>
                        </div>
                    </div>

                    <div className="mb-6 grid grid-cols-2 gap-x-8 gap-y-4 rounded-xl border border-clinic-line bg-slate-50/60 px-4 py-4">
                        <div>
                            <p className="text-[12px] font-semibold uppercase tracking-[0.08em] text-slate-400">
                                Current visit
                            </p>
                            <p className="mt-1 text-[14px] font-semibold text-clinic-ink">
                                {formatSchedule(
                                    appointment?.next_appointment_raw
                                )}
                            </p>
                        </div>
                        <div>
                            <p className="text-[12px] font-semibold uppercase tracking-[0.08em] text-slate-400">
                                Service
                            </p>
                            <p className="mt-1 text-[14px] font-semibold text-clinic-ink">
                                {appointment?.service || "—"}
                            </p>
                        </div>
                    </div>

                    <label className="mb-2 block text-[13px] font-semibold text-clinic-ink">
                        New date &amp; time
                    </label>
                    <input
                        type="datetime-local"
                        value={newDate}
                        onChange={(e) => setNewDate(e.target.value)}
                        disabled={processing}
                        className="w-full rounded-xl border border-clinic-line bg-white px-4 py-3 text-[15px] text-clinic-ink focus:border-clinic-blue focus:outline-none focus:ring-2 focus:ring-clinic-blue/15 disabled:bg-slate-50"
                    />
                    <p className="mt-2 text-[12px] text-slate-500">
                        The time must fall on an admin-opened day and match an
                        available start slot.
                    </p>
                </div>

                {/* Footer */}
                <div className="flex items-center justify-end gap-3 border-t border-clinic-line bg-slate-50/60 px-8 py-5">
                    <button
                        type="button"
                        onClick={() => setOpen(false)}
                        disabled={processing}
                        className="rounded-xl border border-clinic-line bg-white px-6 py-3 text-[14px] font-semibold text-clinic-ink transition hover:bg-slate-50 disabled:opacity-60"
                    >
                        Cancel
                    </button>
                    <button
                        type="button"
                        onClick={handleReschedule}
                        disabled={processing}
                        className="flex items-center gap-2 rounded-xl bg-clinic-navy px-6 py-3 text-[14px] font-semibold text-white shadow-sm transition hover:bg-[#0f3a5c] disabled:opacity-60"
                    >
                        <CalendarIcon className="h-4 w-4" />
                        {processing ? "Rescheduling..." : "Save changes"}
                    </button>
                </div>
            </Modal>
        </>
    );
}
