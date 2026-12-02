import React, { useEffect, useMemo, useRef, useState } from "react";
import axios from "axios";
import { router } from "@inertiajs/react";
import { CreditCard, Plus, Trash2, X } from "lucide-react";
import Modal from "@/Components/Modal";
import TextInput from "@/Components/TextInput";
import InputError from "@/Components/InputError";
import ToothExtractionPicker from "@/Components/ToothExtractionPicker";
import { CalendarIcon } from "@/Pages/Appointments/AppointmentsTable";
import { toDatetimeLocal, nowForDatetimeLocal } from "@/utils/datetime";

const STATUS_OPTIONS = [
    { value: "pending", label: "Pending" },
    { value: "confirmed", label: "Confirmed" },
    { value: "rescheduled", label: "Rescheduled" },
    { value: "missed", label: "Missed" },
    { value: "completed", label: "Completed" },
    { value: "cancelled", label: "Cancelled" },
];

const EMPTY_SERVICE = { id: "", note: "", teeth: [] };

function toServiceRows(appointment) {
    const rows = Array.isArray(appointment?.services)
        ? appointment.services.map((service) => ({
              id: service.id,
              note: service.note || service.pivot?.note || "",
              teeth: Array.isArray(service.teeth)
                  ? service.teeth
                  : [],
          }))
        : [];

    return rows.length ? rows : [{ ...EMPTY_SERVICE, teeth: [] }];
}

function initialForm(appointment, patient) {
    const isEdit = Boolean(appointment);

    return {
        patient_id: appointment?.patient_id || patient?.id || "",
        complaint: appointment?.complaint || "",
        services: toServiceRows(appointment),
        date_of_visit:
            toDatetimeLocal(
                appointment?.date_of_visit_input || appointment?.date_of_visit
            ) || nowForDatetimeLocal(),
        next_appointment: toDatetimeLocal(
            appointment?.next_appointment_input || appointment?.next_appointment
        ),
        no_next_appointment: !(
            appointment?.next_appointment_input || appointment?.next_appointment
        ),
        visit_status: appointment?.visit_status || "pending",
        debit: appointment?.debit ?? "",
        credit: appointment?.credit ?? "",
        balance: appointment?.balance ?? 0,
        note: appointment?.note || "",
    };
}

export default function AddAppointmentPopup({
    patient = null,
    appointment = null,
    mode = "add",
    services: servicesProp = [],
    onClose = () => {},
    onSaved = null,
}) {
    const isEdit = mode === "edit" && Boolean(appointment);

    const [data, setData] = useState(() => initialForm(appointment, patient));
    const [services, setServices] = useState(
        servicesProp.length ? servicesProp : []
    );
    const [processing, setProcessing] = useState(false);
    const [errors, setErrors] = useState({});
    const [localErrors, setLocalErrors] = useState({});

    const formBodyRef = useRef(null);

    useEffect(() => {
        if (patient?.id) {
            setData((prev) => ({ ...prev, patient_id: patient.id }));
        }
    }, [patient]);

    useEffect(() => {
        if (servicesProp.length) {
            setServices(servicesProp);
            return;
        }

        axios
            .get(route("services.list"))
            .then((res) => setServices(res.data.services || []))
            .catch(() => setServices([]));
    }, [servicesProp]);

    const isExtractionService = (serviceId) => {
        const service = services.find(
            (s) => String(s.id) === String(serviceId)
        );

        return !!service && /extraction/i.test(service.name || "");
    };

    const errorMessages = useMemo(
        () =>
            Object.values({ ...errors, ...localErrors })
                .flatMap((value) =>
                    Array.isArray(value) ? value : [value]
                )
                .filter(
                    (value) =>
                        typeof value === "string" && value.length > 0
                ),
        [errors, localErrors]
    );

    const handleDebitChange = (value) => {
        const debitNum = parseFloat(value) || 0;
        setData((prev) => ({
            ...prev,
            debit: value,
            balance: debitNum - (parseFloat(prev.credit) || 0),
        }));
    };

    const handleCreditChange = (value) => {
        const creditNum = parseFloat(value) || 0;
        setData((prev) => ({
            ...prev,
            credit: value,
            balance: (parseFloat(prev.debit) || 0) - creditNum,
        }));
    };

    const updateService = (index, key, value) => {
        setData((prev) => {
            const updated = prev.services.map((s, i) =>
                i === index ? { ...s, [key]: value } : s
            );

            if (key === "id") {
                updated[index].teeth = [];
            }

            return { ...prev, services: updated };
        });
    };

    const addService = () => {
        setData((prev) => ({
            ...prev,
            services: [...prev.services, { ...EMPTY_SERVICE, teeth: [] }],
        }));
    };

    const removeService = (index) => {
        setData((prev) => {
            const updated = prev.services.filter((_, i) => i !== index);
            const totalDebit = updated.reduce((sum, s) => {
                const serviceObj = services.find((x) => x.id == s.id);
                return sum + Number(serviceObj?.price || 0);
            }, 0);

            return {
                ...prev,
                services: updated.length
                    ? updated
                    : [{ ...EMPTY_SERVICE, teeth: [] }],
                debit: totalDebit,
                balance: totalDebit - (parseFloat(prev.credit) || 0),
            };
        });
    };

    const handleServiceChange = (index, value) => {
        updateService(index, "id", value);

        setData((prev) => {
            const updated = [...prev.services];
            updated[index].id = value;

            const totalDebit = updated.reduce((sum, s) => {
                const serviceObj = services.find((x) => x.id == s.id);
                return sum + Number(serviceObj?.price || 0);
            }, 0);

            return {
                ...prev,
                debit: totalDebit,
                balance: totalDebit - (parseFloat(prev.credit) || 0),
            };
        });
    };

    const handleSubmit = async (e) => {
        if (e) e.preventDefault();

        setLocalErrors({});
        setErrors({});

        const validationErrors = {};

        if (!data.complaint || !data.complaint.trim()) {
            validationErrors.complaint = "Complaint is required.";
        }

        if (!data.services || data.services.length === 0) {
            validationErrors.services = "Please select at least one service.";
        } else if (data.services.some((s) => !s.id)) {
            validationErrors.services =
                "Please select a service for every row.";
        }

        if (!data.date_of_visit) {
            validationErrors.date_of_visit = "Date of visit is required.";
        }

        if (!data.no_next_appointment && !data.next_appointment) {
            validationErrors.next_appointment =
                "Next appointment date is required unless 'No next appointment' is checked.";
        }
        if (data.no_next_appointment && data.next_appointment) {
            validationErrors.next_appointment =
                "Clear the next appointment date if 'No next appointment' is checked.";
        }

        if (!data.visit_status) {
            validationErrors.visit_status = "Visit status is required.";
        }

        if (parseFloat(data.debit) < 0) {
            validationErrors.debit = "Debit cannot be negative.";
        }
        if (parseFloat(data.credit) < 0) {
            validationErrors.credit = "Credit cannot be negative.";
        }

        if (Object.keys(validationErrors).length > 0) {
            setLocalErrors(validationErrors);
            requestAnimationFrame(() => {
                formBodyRef.current?.scrollTo({ top: 0, behavior: "smooth" });
            });
            return;
        }

        setProcessing(true);

        const payload = {
            ...data,
            debit: parseFloat(data.debit) || 0,
            credit: parseFloat(data.credit) || 0,
            balance: parseFloat(data.balance) || 0,
            services: data.services
                .filter((s) => s.id)
                .map((s) => ({
                    id: s.id,
                    note: s.note,
                    teeth: isExtractionService(s.id) ? s.teeth || [] : [],
                })),
        };

        try {
            if (isEdit) {
                await new Promise((resolve, reject) => {
                    router.put(
                        route("appointments.update", appointment.id),
                        payload,
                        {
                            onSuccess: () => resolve(),
                            onError: (errs) => reject(errs),
                        }
                    );
                });
            } else {
                await new Promise((resolve, reject) => {
                    router.post(route("appointments.store"), payload, {
                        onSuccess: () => resolve(),
                        onError: (errs) => reject(errs),
                    });
                });
            }

            onSaved?.();
            onClose();
        } catch (errs) {
            setErrors(errs || {});
            requestAnimationFrame(() => {
                formBodyRef.current?.scrollTo({ top: 0, behavior: "smooth" });
            });
        } finally {
            setProcessing(false);
        }
    };

    const labelClass =
        "mb-2 block text-[13px] font-semibold text-clinic-ink";

    return (
        <Modal
            show={true}
            onClose={() => !processing && onClose()}
            maxWidth="2xl"
        >
            {/* Header */}
            <div className="flex items-start justify-between border-b border-clinic-line px-8 py-6">
                <div className="flex items-start gap-4">
                    <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#fdf1e1] text-clinic-accent">
                        <CalendarIcon className="h-6 w-6" />
                    </span>
                    <div>
                        <h2 className="text-[20px] font-semibold text-clinic-ink">
                            {isEdit ? "Edit appointment" : "New appointment"}
                        </h2>
                        <p className="mt-1 text-[14px] text-slate-500">
                            {isEdit
                                ? "Update the visit details and billing."
                                : "Schedule a visit for an existing patient."}
                        </p>
                    </div>
                </div>
                <button
                    type="button"
                    onClick={() => !processing && onClose()}
                    className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
                    aria-label="Close"
                    disabled={processing}
                >
                    <X className="h-5 w-5" />
                </button>
            </div>

            {/* Body */}
            <form
                ref={formBodyRef}
                onSubmit={handleSubmit}
                className="max-h-[70vh] overflow-y-auto px-8 py-7"
            >
                {errorMessages.length > 0 && (
                    <div className="mb-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-[13px] text-red-700">
                        <p className="font-semibold">
                            This appointment could not be saved:
                        </p>
                        <ul className="mt-1 list-disc space-y-0.5 pl-5">
                            {errorMessages.map((message, index) => (
                                <li key={index}>{message}</li>
                            ))}
                        </ul>
                    </div>
                )}

                {/* Appointment details */}
                <div className="mb-5 flex items-center gap-3">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#fdf1e1] text-clinic-accent">
                        <CalendarIcon className="h-4 w-4" />
                    </span>
                    <div>
                        <h3 className="text-[15px] font-semibold text-clinic-ink">
                            Appointment details
                        </h3>
                        <p className="text-[12px] text-slate-500">
                            Patient, services, and schedule.
                        </p>
                    </div>
                </div>

                {/* Patient (read-only when editing) */}
                <div>
                    <label className={labelClass}>Patient</label>
                    <div className="w-full rounded-xl border border-clinic-line bg-slate-50 px-4 py-3 text-[15px] font-semibold text-clinic-ink">
                        {appointment?.patient_name || patient?.patient_name || "—"}
                    </div>
                    <InputError
                        message={localErrors.patient_id || errors.patient_id}
                        className="mt-1.5 text-[12px]"
                    />
                </div>

                {/* Complaint */}
                <div className="mt-5">
                    <label className={labelClass}>Complaint</label>
                    <TextInput
                        variant="clinic"
                        value={data.complaint}
                        onChange={(e) =>
                            setData((prev) => ({
                                ...prev,
                                complaint: e.target.value,
                            }))
                        }
                        placeholder="Enter the patient's primary concern"
                        disabled={processing}
                    />
                    <InputError
                        message={localErrors.complaint || errors.complaint}
                        className="mt-1.5 text-[12px]"
                    />
                </div>

                {/* Services */}
                <div className="mt-5">
                    <label className={labelClass}>Services</label>
                    <div className="space-y-3">
                        {data.services.map((srv, index) => (
                            <div
                                key={index}
                                className="flex items-center gap-3"
                            >
                                <select
                                    value={srv.id}
                                    onChange={(e) =>
                                        handleServiceChange(index, e.target.value)
                                    }
                                    disabled={processing}
                                    className="flex-1 rounded-xl border border-clinic-line bg-white px-4 py-3 text-[14px] text-clinic-ink focus:border-clinic-blue focus:outline-none focus:ring-2 focus:ring-clinic-blue/15"
                                    required
                                >
                                    <option value="">Select a service</option>
                                    {services.map((service) => (
                                        <option
                                            key={service.id}
                                            value={service.id}
                                        >
                                            {service.name} (₱{service.price})
                                        </option>
                                    ))}
                                </select>

                                <TextInput
                                    variant="clinic"
                                    value={srv.note}
                                    onChange={(e) =>
                                        updateService(
                                            index,
                                            "note",
                                            e.target.value
                                        )
                                    }
                                    placeholder="Service note"
                                    disabled={processing}
                                    className="flex-1"
                                />

                                {data.services.length > 1 && (
                                    <button
                                        type="button"
                                        onClick={() => removeService(index)}
                                        className="rounded-xl border border-red-200 bg-white p-3 text-red-500 transition hover:bg-red-50"
                                        aria-label="Remove service"
                                        disabled={processing}
                                    >
                                        <Trash2 className="h-4 w-4" />
                                    </button>
                                )}
                            </div>
                        ))}
                    </div>

                    <button
                        type="button"
                        onClick={addService}
                        disabled={processing}
                        className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-[#e6f6f2] px-4 py-2 text-[13px] font-semibold text-[#157a64] transition hover:bg-[#d6efe9] disabled:opacity-60"
                    >
                        <Plus className="h-4 w-4" />
                        Add another service
                    </button>

                    {data.services.map((srv, index) =>
                        isExtractionService(srv.id) ? (
                            <ToothExtractionPicker
                                key={`teeth-${index}`}
                                selected={srv.teeth || []}
                                onChange={(teeth) =>
                                    updateService(index, "teeth", teeth)
                                }
                                disabled={processing}
                            />
                        ) : null
                    )}

                    <InputError
                        message={localErrors.services || errors.services}
                        className="mt-1.5 text-[12px]"
                    />
                </div>

                {/* Date + next appointment */}
                <div className="mt-5 grid grid-cols-2 gap-5">
                    <div>
                        <label className={labelClass}>Date of visit</label>
                        <input
                            type="datetime-local"
                            value={data.date_of_visit || ""}
                            onChange={(e) =>
                                setData((prev) => ({
                                    ...prev,
                                    date_of_visit: e.target.value,
                                }))
                            }
                            disabled={processing}
                            className="w-full rounded-xl border border-clinic-line bg-white px-4 py-3 text-[15px] text-clinic-ink focus:border-clinic-blue focus:outline-none focus:ring-2 focus:ring-clinic-blue/15 disabled:bg-slate-50"
                        />
                        <InputError
                            message={
                                localErrors.date_of_visit ||
                                errors.date_of_visit
                            }
                            className="mt-1.5 text-[12px]"
                        />
                    </div>

                    <div>
                        <label className={labelClass}>Next appointment</label>
                        <input
                            type="datetime-local"
                            value={data.next_appointment}
                            onChange={(e) =>
                                setData((prev) => ({
                                    ...prev,
                                    next_appointment: e.target.value,
                                }))
                            }
                            disabled={processing || data.no_next_appointment}
                            className="w-full rounded-xl border border-clinic-line bg-white px-4 py-3 text-[15px] text-clinic-ink focus:border-clinic-blue focus:outline-none focus:ring-2 focus:ring-clinic-blue/15 disabled:bg-slate-50"
                        />
                        <label className="mt-2 flex items-center gap-2 text-[13px] text-slate-600">
                            <input
                                type="checkbox"
                                checked={data.no_next_appointment}
                                onChange={(e) => {
                                    const checked = e.target.checked;
                                    setData((prev) => ({
                                        ...prev,
                                        no_next_appointment: checked,
                                        next_appointment: checked
                                            ? ""
                                            : prev.next_appointment,
                                    }));
                                }}
                                disabled={processing}
                            />
                            No next appointment
                        </label>
                        <InputError
                            message={
                                localErrors.next_appointment ||
                                errors.next_appointment
                            }
                            className="mt-1.5 text-[12px]"
                        />
                    </div>
                </div>

                {/* Visit status */}
                <div className="mt-5">
                    <label className={labelClass}>Visit status</label>
                    <select
                        value={data.visit_status}
                        onChange={(e) =>
                            setData((prev) => ({
                                ...prev,
                                visit_status: e.target.value,
                            }))
                        }
                        disabled={processing}
                        className="w-full rounded-xl border border-clinic-line bg-white px-4 py-3 text-[15px] text-clinic-ink focus:border-clinic-blue focus:outline-none focus:ring-2 focus:ring-clinic-blue/15"
                    >
                        {STATUS_OPTIONS.map((o) => (
                            <option key={o.value} value={o.value}>
                                {o.label}
                            </option>
                        ))}
                    </select>
                    <InputError
                        message={
                            localErrors.visit_status || errors.visit_status
                        }
                        className="mt-1.5 text-[12px]"
                    />
                </div>

                {/* Billing details */}
                <div className="mt-7 border-t border-clinic-line pt-6">
                    <div className="mb-5 flex items-center gap-3">
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#e6f6f2] text-[#157a64]">
                            <CreditCard className="h-4 w-4" />
                        </span>
                        <div>
                            <h3 className="text-[15px] font-semibold text-clinic-ink">
                                Billing details
                            </h3>
                            <p className="text-[12px] text-slate-500">
                                Charges, payment, and notes.
                            </p>
                        </div>
                    </div>

                    <div className="mt-5 grid grid-cols-2 gap-5">
                        <div>
                            <label className={labelClass}>Debit</label>
                            <TextInput
                                variant="clinic"
                                type="number"
                                value={data.debit}
                                onChange={(e) =>
                                    handleDebitChange(e.target.value)
                                }
                                placeholder="0.00"
                                disabled={processing}
                            />
                            <InputError
                                message={localErrors.debit || errors.debit}
                                className="mt-1.5 text-[12px]"
                            />
                        </div>
                        <div>
                            <label className={labelClass}>Credit</label>
                            <TextInput
                                variant="clinic"
                                type="number"
                                value={data.credit}
                                onChange={(e) =>
                                    handleCreditChange(e.target.value)
                                }
                                placeholder="0.00"
                                disabled={processing}
                            />
                            <InputError
                                message={localErrors.credit || errors.credit}
                                className="mt-1.5 text-[12px]"
                            />
                        </div>
                    </div>

                    <div className="mt-5">
                        <label className={labelClass}>Balance</label>
                        <div className="w-full rounded-xl border border-clinic-line bg-[#e6f6f2] px-4 py-3 text-[15px] font-bold text-[#157a64]">
                            ₱
                            {Number(data.balance).toLocaleString("en-PH", {
                                minimumFractionDigits: 2,
                            })}
                        </div>
                        <InputError
                            message={localErrors.balance || errors.balance}
                            className="mt-1.5 text-[12px]"
                        />
                    </div>

                    <div className="mt-5">
                        <label className={labelClass}>Note</label>
                        <textarea
                            value={data.note}
                            onChange={(e) =>
                                setData((prev) => ({
                                    ...prev,
                                    note: e.target.value,
                                }))
                            }
                            placeholder="Additional notes..."
                            rows={4}
                            disabled={processing}
                            className="w-full rounded-xl border border-clinic-line bg-white px-4 py-3 text-[15px] text-clinic-ink placeholder:text-slate-400 focus:border-clinic-blue focus:outline-none focus:ring-2 focus:ring-clinic-blue/15 disabled:bg-slate-50"
                        />
                        <InputError
                            message={localErrors.note || errors.note}
                            className="mt-1.5 text-[12px]"
                        />
                    </div>
                </div>
            </form>

            {/* Footer */}
            <div className="flex items-center justify-end gap-3 border-t border-clinic-line bg-slate-50/60 px-8 py-5">
                <button
                    type="button"
                    onClick={() => !processing && onClose()}
                    disabled={processing}
                    className="rounded-xl border border-clinic-line bg-white px-6 py-3 text-[14px] font-semibold text-clinic-ink transition hover:bg-slate-50 disabled:opacity-60"
                >
                    Cancel
                </button>
                <button
                    type="button"
                    onClick={handleSubmit}
                    disabled={processing}
                    className="flex items-center gap-2 rounded-xl bg-clinic-navy px-6 py-3 text-[14px] font-semibold text-white shadow-sm transition hover:bg-[#0f3a5c] disabled:opacity-60"
                >
                    <CalendarIcon className="h-4 w-4" />
                    {processing
                        ? isEdit
                            ? "Updating..."
                            : "Saving..."
                        : isEdit
                        ? "Save changes"
                        : "Schedule appointment"}
                </button>
            </div>
        </Modal>
    );
}
