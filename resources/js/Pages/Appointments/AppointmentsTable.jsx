import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { router } from "@inertiajs/react";
import axios from "axios";
import {
    AlertTriangle,
    Check,
    ChevronDown,
    ChevronRight,
    X,
} from "lucide-react";
import Modal from "@/Components/Modal";
import StatusPill from "@/Components/StatusPill";
import Toast from "@/Components/Toast";
import dayjs from "dayjs";
import RowAction from "@/Pages/Appointments/Components/RowAction";
import AppointmentsTableRescheduleButton from "@/Pages/Appointments/Components/AppointmentsTableRescheduleModal";
import { formatSchedule, formatPeso } from "@/utils/datetime";

const QUICK_STATUS_OPTIONS = [
    { value: "pending", label: "Pending" },
    { value: "rescheduled", label: "Rescheduled" },
    { value: "missed", label: "Missed" },
    { value: "completed", label: "Completed" },
    { value: "cancelled", label: "Cancelled" },
];

const STATUS_LABELS = QUICK_STATUS_OPTIONS.reduce(
    (labels, option) => ({ ...labels, [option.value]: option.label }),
    {}
);

/* ── Shared cancel confirmation ────────────────────────────────── */
function CancelConfirmModal({ appointment, show, processing, onClose, onConfirm }) {
    return (
        <Modal show={show} onClose={onClose} maxWidth="md">
            <div className="px-8 py-7">
                <div className="flex items-start gap-4">
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-red-50 text-red-500">
                        <AlertTriangle className="h-5 w-5" />
                    </span>
                    <div>
                        <h2 className="text-[18px] font-semibold text-clinic-ink">
                            Cancel appointment?
                        </h2>
                        <p className="mt-1 text-[14px] text-slate-500">
                            This will cancel the visit for{" "}
                            <span className="font-semibold text-clinic-ink">
                                {appointment.patient_name}
                            </span>{" "}
                            and void the linked bill.
                        </p>
                    </div>
                </div>

                <div className="mt-6 flex justify-end gap-3">
                    <button
                        type="button"
                        onClick={onClose}
                        disabled={processing}
                        className="rounded-xl border border-clinic-line bg-white px-5 py-2.5 text-[14px] font-semibold text-clinic-ink transition hover:bg-slate-50 disabled:opacity-50"
                    >
                        Keep appointment
                    </button>
                    <button
                        type="button"
                        onClick={onConfirm}
                        disabled={processing}
                        className="rounded-xl bg-red-600 px-5 py-2.5 text-[14px] font-semibold text-white shadow-sm transition hover:bg-red-700 disabled:opacity-60"
                    >
                        {processing ? "Cancelling..." : "Yes, cancel"}
                    </button>
                </div>
            </div>
        </Modal>
    );
}

/* ── Cancel button ─────────────────────────────────────────────── */
function CancelButton({ appointment, onNotify }) {
    const [open, setOpen] = useState(false);
    const [processing, setProcessing] = useState(false);

    const status = (appointment.visit_status || "").toLowerCase();
    if (
        status === "cancelled" ||
        status === "canceled" ||
        status === "completed"
    ) {
        return null;
    }

    const handleCancel = async () => {
        setProcessing(true);

        try {
            await axios.put(`/appointments/${appointment.id}/cancel`);
            setOpen(false);
            onNotify?.({
                type: "success",
                message: `Appointment for ${appointment.patient_name} has been cancelled.`,
            });
            router.reload({
                only: ["appointments", "appointmentStats"],
                preserveState: true,
                preserveScroll: true,
            });
        } catch (error) {
            console.error(error);
            onNotify?.({
                type: "error",
                message: "Failed to cancel appointment. Please try again.",
            });
        } finally {
            setProcessing(false);
        }
    };

    return (
        <>
            <RowAction tone="cancel" onClick={() => setOpen(true)}>
                Cancel
            </RowAction>

            <CancelConfirmModal
                appointment={appointment}
                show={open}
                processing={processing}
                onClose={() => !processing && setOpen(false)}
                onConfirm={handleCancel}
            />
        </>
    );
}

/* ── Clickable status menu ─────────────────────────────────────── */
function StatusMenu({ appointment, onNotify }) {
    const current = String(appointment.visit_status || "").toLowerCase();
    const [open, setOpen] = useState(false);
    const [coords, setCoords] = useState(null);
    const [processing, setProcessing] = useState(false);
    const [confirmOpen, setConfirmOpen] = useState(false);
    const buttonRef = useRef(null);
    const menuRef = useRef(null);

    const positionMenu = () => {
        const button = buttonRef.current;
        if (!button) return;

        const rect = button.getBoundingClientRect();
        const width = 184;
        const menuHeight = 236;
        const openUp =
            window.innerHeight - rect.bottom < menuHeight + 16 &&
            rect.top > menuHeight + 16;

        setCoords({
            left: Math.min(
                window.innerWidth - width - 8,
                Math.max(8, rect.right - width)
            ),
            ...(openUp
                ? { bottom: Math.max(8, window.innerHeight - rect.top + 6) }
                : { top: rect.bottom + 6 }),
        });
    };

    const toggleMenu = () => {
        if (open) {
            setOpen(false);
            return;
        }

        positionMenu();
        setOpen(true);
    };

    useEffect(() => {
        if (!open) return undefined;

        const handlePointerDown = (event) => {
            if (
                menuRef.current?.contains(event.target) ||
                buttonRef.current?.contains(event.target)
            ) {
                return;
            }
            setOpen(false);
        };
        const handleKeyDown = (event) => {
            if (event.key === "Escape") setOpen(false);
        };
        const handleReflow = () => positionMenu();

        document.addEventListener("mousedown", handlePointerDown);
        document.addEventListener("keydown", handleKeyDown);
        window.addEventListener("resize", handleReflow);
        window.addEventListener("scroll", handleReflow, true);

        return () => {
            document.removeEventListener("mousedown", handlePointerDown);
            document.removeEventListener("keydown", handleKeyDown);
            window.removeEventListener("resize", handleReflow);
            window.removeEventListener("scroll", handleReflow, true);
        };
    }, [open]);

    const reloadTable = () => {
        router.reload({
            only: ["appointments", "appointmentStats"],
            preserveState: true,
            preserveScroll: true,
        });
    };

    const applyStatus = async (nextStatus) => {
        if (nextStatus === current) {
            setOpen(false);
            return;
        }

        if (nextStatus === "cancelled") {
            setOpen(false);
            setConfirmOpen(true);
            return;
        }

        setProcessing(true);

        try {
            await axios.patch(`/appointments/${appointment.id}/status`, {
                visit_status: nextStatus,
            });
            setOpen(false);
            onNotify?.({
                type: "success",
                message: `${appointment.patient_name} marked as ${
                    STATUS_LABELS[nextStatus] ?? nextStatus
                }.`,
            });
            reloadTable();
        } catch (error) {
            console.error(error);
            onNotify?.({
                type: "error",
                message: "Failed to update status. Please try again.",
            });
        } finally {
            setProcessing(false);
        }
    };

    const confirmCancel = async () => {
        setProcessing(true);

        try {
            await axios.patch(`/appointments/${appointment.id}/status`, {
                visit_status: "cancelled",
            });
            setConfirmOpen(false);
            onNotify?.({
                type: "success",
                message: `Appointment for ${appointment.patient_name} has been cancelled.`,
            });
            reloadTable();
        } catch (error) {
            console.error(error);
            onNotify?.({
                type: "error",
                message: "Failed to cancel appointment. Please try again.",
            });
        } finally {
            setProcessing(false);
        }
    };

    return (
        <>
            <button
                ref={buttonRef}
                type="button"
                onClick={toggleMenu}
                disabled={processing}
                aria-haspopup="menu"
                aria-expanded={open}
                title="Change status"
                className="group inline-flex items-center gap-1 rounded-full transition focus:outline-none focus-visible:ring-2 focus-visible:ring-clinic-blue/40 disabled:opacity-60"
            >
                <StatusPill
                    status={appointment.visit_status}
                    className="transition group-hover:brightness-95"
                />
                <ChevronDown
                    className={`h-4 w-4 text-slate-400 transition ${
                        open ? "rotate-180" : ""
                    }`}
                />
            </button>

            {open &&
                coords &&
                createPortal(
                    <div
                        ref={menuRef}
                        role="menu"
                        style={{
                            position: "fixed",
                            left: coords.left,
                            top: coords.top,
                            bottom: coords.bottom,
                        }}
                        className="z-[90] w-[184px] overflow-hidden rounded-xl border border-clinic-line bg-white p-1.5 shadow-xl"
                    >
                        <p className="px-2.5 pb-1.5 pt-1 text-[10px] font-semibold uppercase tracking-[0.08em] text-slate-400">
                            Set status
                        </p>

                        {QUICK_STATUS_OPTIONS.map((option) => {
                            const active = option.value === current;

                            return (
                                <button
                                    key={option.value}
                                    type="button"
                                    role="menuitemradio"
                                    aria-checked={active}
                                    disabled={processing}
                                    onClick={() => applyStatus(option.value)}
                                    className={`flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-[13px] font-semibold transition disabled:opacity-50 ${
                                        option.value === "cancelled"
                                            ? "text-[#c14848] hover:bg-red-50"
                                            : "text-clinic-ink hover:bg-slate-50"
                                    }`}
                                >
                                    {option.label}
                                    {active && <Check className="h-3.5 w-3.5" />}
                                </button>
                            );
                        })}
                    </div>,
                    document.body
                )}

            <CancelConfirmModal
                appointment={appointment}
                show={confirmOpen}
                processing={processing}
                onClose={() => !processing && setConfirmOpen(false)}
                onConfirm={confirmCancel}
            />
        </>
    );
}

/* ─────────────────────────────────────────────────────────────────── */
/* Main table                                                          */
/* ─────────────────────────────────────────────────────────────────── */
export default function AppointmentsTable({ appointments, onViewDetails, onEdit }) {
    const rows = Array.isArray(appointments)
        ? appointments
        : appointments?.data ?? [];

    const [details, setDetails] = useState(null);
    const [toast, setToast] = useState(null);

    const handleView = (appt) => {
        if (onViewDetails) onViewDetails(appt);
        else setDetails(appt);
    };

    return (
        <>
            <div className="overflow-x-auto">
                <table className="w-full">
                    <thead>
                        <tr className="border-b border-clinic-line text-[12px] font-semibold uppercase tracking-[0.08em] text-slate-400">
                            <th className="px-7 py-4 text-center">Patient</th>
                            <th className="px-7 py-4 text-center">Service</th>
                            <th className="px-7 py-4 text-center">Date &amp; Time</th>
                            <th className="px-7 py-4 text-center">Status</th>
                            <th className="px-7 py-4 text-center">Balance</th>
                            <th className="px-7 py-4 text-center">Action</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-[#edf0f4]">
                        {rows.length === 0 && (
                            <tr>
                                <td colSpan={6} className="px-7 py-16 text-center">
                                    <p className="text-[16px] font-medium text-slate-500">
                                        No appointments found
                                    </p>
                                    <p className="mt-1 text-[14px] text-slate-400">
                                        New bookings will appear here.
                                    </p>
                                </td>
                            </tr>
                        )}

                        {rows.map((appt) => (
                            <tr
                                key={appt.id}
                                className="transition-colors hover:bg-slate-50/70"
                            >
                                <td className="px-7 py-5 text-center text-[15px] font-semibold text-clinic-ink">
                                    {appt.patient_name}
                                </td>

                                <td className="px-7 py-5 text-center text-[14px] text-slate-600">
                                    {appt.service || "—"}
                                </td>

                                <td className="px-7 py-5 text-center text-[14px]">
                                    {appt.next_appointment_raw ? (
                                        <>
                                            <p className="font-semibold text-clinic-ink">
                                                {dayjs(
                                                    appt.next_appointment_raw
                                                ).format("MMM D")}
                                            </p>
                                            <p className="text-[12px] text-slate-400">
                                                {dayjs(
                                                    appt.next_appointment_raw
                                                ).format("h:mm A")}
                                            </p>
                                        </>
                                    ) : (
                                        <span className="text-slate-400">—</span>
                                    )}
                                </td>

                                <td className="px-7 py-5 text-center">
                                    <StatusMenu
                                        appointment={appt}
                                        onNotify={setToast}
                                    />
                                </td>

                                <td className="px-7 py-5 text-center text-[14px] font-semibold text-clinic-ink">
                                    {formatPeso(appt.balance)}
                                </td>

                                <td className="px-7 py-5 text-center">
                                    <div className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1">
                                        <RowAction
                                            tone="view"
                                            onClick={() => handleView(appt)}
                                        >
                                            View
                                            <ChevronRight className="h-4 w-4" />
                                        </RowAction>

                                        <AppointmentsTableRescheduleButton
                                            appointment={appt}
                                        />

                                        <CancelButton
                                            appointment={appt}
                                            onNotify={setToast}
                                        />

                                        <RowAction
                                            tone="edit"
                                            onClick={() => onEdit?.(appt)}
                                        >
                                            Edit
                                        </RowAction>
                                    </div>
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>

            {/* Details modal (only used when no parent handler is provided) */}
            {!onViewDetails && (
                <AppointmentDetailsModal
                    appointment={details}
                    onClose={() => setDetails(null)}
                />
            )}

            <Toast
                type={toast?.type}
                message={toast?.message}
                onClose={() => setToast(null)}
            />
        </>
    );
}

/* ─────────────────────────────────────────────────────────────────── */
/* Appointment details modal                                            */
/* ─────────────────────────────────────────────────────────────────── */
export function AppointmentDetailsModal({ appointment, onClose }) {
    const show = !!appointment;

    return (
        <Modal show={show} onClose={onClose} maxWidth="2xl">
            {appointment && (
                <>
                    {/* Header */}
                    <div className="flex items-start justify-between border-b border-clinic-line px-8 py-6">
                        <div className="flex items-start gap-4">
                            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#fdf1e1] text-clinic-accent">
                                <CalendarIcon className="h-6 w-6" />
                            </span>
                            <div>
                                <h2 className="text-[20px] font-semibold text-clinic-ink">
                                    Appointment details
                                </h2>
                                <p className="mt-1 text-[14px] text-slate-500">
                                    Visit information for{" "}
                                    {appointment.patient_name}
                                </p>
                            </div>
                        </div>
                        <button
                            type="button"
                            onClick={onClose}
                            className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
                            aria-label="Close"
                        >
                            <X className="h-5 w-5" />
                        </button>
                    </div>

                    {/* Body */}
                    <div className="px-8 py-7">
                        <div className="grid grid-cols-2 gap-x-8 gap-y-6">
                            <Field
                                label="Patient"
                                value={appointment.patient_name}
                            />
                            <Field
                                label="Contact number"
                                value={appointment.patient_phone || "—"}
                            />
                        </div>

                        <div className="mt-6 grid grid-cols-2 gap-x-8 gap-y-6">
                            <Field
                                label="Date of visit"
                                value={formatSchedule(
                                    appointment.date_of_visit_raw ||
                                        appointment.date_of_visit
                                )}
                            />
                            <Field
                                label="Next appointment"
                                value={formatSchedule(
                                    appointment.next_appointment
                                )}
                            />
                        </div>

                        <div className="mt-6 grid grid-cols-2 gap-x-8 gap-y-6">
                            <Field
                                label="Status"
                                value={
                                    <StatusPill status={appointment.visit_status} />
                                }
                            />
                            <Field
                                label="Service"
                                value={appointment.service || "—"}
                            />
                        </div>

                        {Array.isArray(appointment.services) &&
                            appointment.services.length > 0 && (
                                <div className="mt-6">
                                    <p className="mb-2 text-[12px] font-semibold uppercase tracking-[0.08em] text-slate-400">
                                        Services
                                    </p>
                                    <div className="space-y-2">
                                        {appointment.services.map((service, index) => (
                                            <div
                                                key={service.id ?? index}
                                                className="flex items-start justify-between rounded-xl border border-clinic-line bg-slate-50/60 px-4 py-3"
                                            >
                                                <div>
                                                    <p className="text-[14px] font-semibold text-clinic-ink">
                                                        {service.name}
                                                    </p>
                                                    {service.note && (
                                                        <p className="mt-0.5 text-[12px] text-slate-500">
                                                            {service.note}
                                                        </p>
                                                    )}
                                                    {Array.isArray(service.teeth) &&
                                                        service.teeth.length >
                                                            0 && (
                                                            <p className="mt-0.5 text-[12px] text-slate-500">
                                                                Tooth:{" "}
                                                                {service.teeth.join(
                                                                    ", "
                                                                )}
                                                            </p>
                                                        )}
                                                </div>
                                                <p className="text-[14px] font-semibold text-clinic-ink">
                                                    {formatPeso(service.price)}
                                                </p>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            )}

                        <div className="my-7 border-t border-clinic-line" />

                        <div className="grid grid-cols-2 gap-x-8 gap-y-6">
                            <Field
                                label="Complaint"
                                value={
                                    appointment.fullComplaint ||
                                    appointment.complaint ||
                                    "—"
                                }
                            />
                            <Field
                                label="Note"
                                value={
                                    appointment.fullNote ||
                                    appointment.note ||
                                    "—"
                                }
                            />
                        </div>
                    </div>

                    {/* Financial summary */}
                    <div className="border-t border-clinic-line bg-slate-50/60 px-8 py-6">
                        <p className="mb-4 text-[12px] font-semibold uppercase tracking-[0.08em] text-slate-400">
                            Financial Summary
                        </p>
                        <div className="grid grid-cols-3 gap-8">
                            <Field
                                label="Debit"
                                value={formatPeso(appointment.debit)}
                                valueClass="text-clinic-ink"
                            />
                            <Field
                                label="Credit"
                                value={formatPeso(appointment.credit)}
                                valueClass="text-[#e98b2a]"
                            />
                            <Field
                                label="Balance"
                                value={formatPeso(appointment.balance)}
                                valueClass="text-[#157a64]"
                            />
                        </div>
                    </div>

                    {/* Footer */}
                    <div className="flex justify-end border-t border-clinic-line bg-slate-50/60 px-8 py-5">
                        <button
                            type="button"
                            onClick={onClose}
                            className="rounded-xl bg-clinic-navy px-6 py-3 text-[14px] font-semibold text-white shadow-sm transition hover:bg-[#0f3a5c]"
                        >
                            Close
                        </button>
                    </div>
                </>
            )}
        </Modal>
    );
}

export function Field({ label, value, valueClass = "text-clinic-ink" }) {
    return (
        <div>
            <p className="text-[12px] font-semibold uppercase tracking-[0.08em] text-slate-400">
                {label}
            </p>
            <div className={`mt-2 text-[15px] font-semibold ${valueClass}`}>
                {value}
            </div>
        </div>
    );
}

export function CalendarIcon(props) {
    return (
        <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            {...props}
        >
            <rect x="3" y="4.5" width="18" height="16" rx="2" />
            <path d="M3 9.5h18M8 3v3.5M16 3v3.5" />
        </svg>
    );
}
