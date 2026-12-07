import React, { useEffect, useMemo, useRef, useState } from "react";
import { router } from "@inertiajs/react";
import {
    ArrowRight,
    Check,
    CreditCard,
    Plus,
    Stethoscope,
    Trash2,
    X,
} from "lucide-react";
import Modal from "@/Components/Modal";
import TextInput from "@/Components/TextInput";
import InputError from "@/Components/InputError";
import ToothExtractionPicker from "@/Components/ToothExtractionPicker";
import SearchableSelect from "@/Components/SearchableSelect";
import { CalendarIcon } from "@/Pages/Appointments/AppointmentsTable";

const STATUS_OPTIONS = [
    { value: "pending", label: "Pending" },
    { value: "confirmed", label: "Confirmed" },
    { value: "rescheduled", label: "Rescheduled" },
    { value: "cancelled", label: "Cancelled" },
];

const EMPTY_SERVICE = { id: "", note: "", teeth: [] };

const STEPS = [
    {
        title: "Patient & services",
        subtitle: "Who and what",
    },
    {
        title: "Schedule & status",
        subtitle: "When and where",
    },
    {
        title: "Billing & review",
        subtitle: "Charges & submit",
    },
];

const FIRST_STEP_FIELDS = ["patient_id", "complaint", "services"];
const SECOND_STEP_FIELDS = [
    "date_of_visit",
    "next_appointment",
    "no_next_appointment",
    "visit_status",
];

function formatSchedule(value) {
    if (!value) return "Not set";

    const date = new Date(value);

    return isNaN(date)
        ? value
        : date.toLocaleString("en-US", {
              month: "short",
              day: "numeric",
              year: "numeric",
              hour: "numeric",
              minute: "2-digit",
          });
}

/** Current local date/time in the format a datetime-local input expects. */
function nowForDatetimeLocal() {
    const now = new Date();
    const pad = (value) => String(value).padStart(2, "0");

    return [
        now.getFullYear(),
        "-",
        pad(now.getMonth() + 1),
        "-",
        pad(now.getDate()),
        "T",
        pad(now.getHours()),
        ":",
        pad(now.getMinutes()),
    ].join("");
}

export default function NewAppointmentModal({
    show,
    onClose,
    patients = [],
    services = [],
    onSaved,
}) {
    const [patientId, setPatientId] = useState("");
    const [complaint, setComplaint] = useState("");
    const [servicesList, setServicesList] = useState([
        { ...EMPTY_SERVICE, teeth: [] },
    ]);
    const [dateOfVisit, setDateOfVisit] = useState(nowForDatetimeLocal);
    const [nextAppointment, setNextAppointment] = useState("");
    const [noNextAppointment, setNoNextAppointment] = useState(false);
    const [visitStatus, setVisitStatus] = useState("pending");
    const [debit, setDebit] = useState("");
    const [credit, setCredit] = useState("");
    const [note, setNote] = useState("");
    const [processing, setProcessing] = useState(false);
    const [errors, setErrors] = useState({});
    const [step, setStep] = useState(1);

    const formBodyRef = useRef(null);

    /* Reset on open */
    useEffect(() => {
        if (show) {
            setStep(1);
            setPatientId("");
            setComplaint("");
            setServicesList([{ ...EMPTY_SERVICE, teeth: [] }]);
            // Default to now so the form is valid even when the user only
            // fills in the follow-up (next appointment) date.
            setDateOfVisit(nowForDatetimeLocal());
            setNextAppointment("");
            setNoNextAppointment(false);
            setVisitStatus("pending");
            setDebit("");
            setCredit("");
            setNote("");
            setErrors({});
            setProcessing(false);
        }
    }, [show]);

    /* Start each step at the top of the form body */
    useEffect(() => {
        if (show) {
            formBodyRef.current?.scrollTo({ top: 0, behavior: "smooth" });
        }
    }, [step, show]);

    /* Balance is derived */
    const balance = useMemo(() => {
        const d = parseFloat(debit) || 0;
        const c = parseFloat(credit) || 0;
        return d - c;
    }, [debit, credit]);

    /* Auto-fill debit from selected services */
    useEffect(() => {
        const total = servicesList.reduce((sum, s) => {
            const svc = services.find((x) => String(x.id) === String(s.id));
            return sum + (parseFloat(svc?.price) || 0);
        }, 0);
        if (total > 0) setDebit(String(total));
    }, [servicesList, services]);

    const addService = () =>
        setServicesList((prev) => [...prev, { ...EMPTY_SERVICE }]);

    const removeService = (index) =>
        setServicesList((prev) => prev.filter((_, i) => i !== index));

    const updateService = (index, key, value) =>
        setServicesList((prev) =>
            prev.map((s, i) =>
                i === index
                    ? {
                          ...s,
                          [key]: value,
                          // Changing the service invalidates previously picked teeth
                          ...(key === "id" ? { teeth: [] } : {}),
                      }
                    : s
            )
        );

    /* Tooth extraction services get the universal-numbering tooth picker */
    const isExtractionService = (serviceId) => {
        const service = services.find(
            (s) => String(s.id) === String(serviceId)
        );

        return !!service && /extraction/i.test(service.name || "");
    };

    const selectedPatient = patients.find(
        (p) => String(p.id) === String(patientId)
    );

    const selectedServiceNames = servicesList
        .map((srv) => services.find((s) => String(s.id) === String(srv.id)))
        .filter(Boolean)
        .map((s) => s.name);

    /* Only the fields on the current step are required to move forward. */
    const validateStep = (targetStep) => {
        const stepErrors = {};

        if (targetStep === 1 && !patientId) {
            stepErrors.patient_id = "Please select a patient.";
        }

        if (targetStep === 2 && !dateOfVisit) {
            stepErrors.date_of_visit = "Please choose the date of visit.";
        }

        if (Object.keys(stepErrors).length > 0) {
            setErrors((prev) => ({ ...prev, ...stepErrors }));
            return false;
        }

        // Clear the local/server messages for this step's required fields.
        setErrors((prev) => {
            const next = { ...prev };

            if (targetStep === 1) delete next.patient_id;
            if (targetStep === 2) delete next.date_of_visit;

            return next;
        });

        return true;
    };

    const goNext = () => {
        if (step >= STEPS.length || !validateStep(step)) return;
        setStep((current) => Math.min(STEPS.length, current + 1));
    };

    const goBack = () => setStep((current) => Math.max(1, current - 1));

    const jumpToStep = (targetStep) => {
        if (targetStep === step) return;

        if (targetStep < step) {
            setStep(targetStep);
            return;
        }

        if (validateStep(step)) {
            setStep(targetStep);
        }
    };

    const submit = (e) => {
        e.preventDefault();

        // Pressing Enter inside an earlier step should advance the wizard
        // instead of submitting a half-filled form.
        if (step < STEPS.length) {
            goNext();
            return;
        }

        const payload = {
            patient_id: patientId,
            complaint,
            date_of_visit: dateOfVisit,
            next_appointment: noNextAppointment ? null : nextAppointment || null,
            no_next_appointment: noNextAppointment,
            visit_status: visitStatus,
            debit: parseFloat(debit) || 0,
            credit: parseFloat(credit) || 0,
            balance,
            note,
            services: servicesList
                .filter((s) => s.id)
                .map((s) => ({
                    id: s.id,
                    note: s.note,
                    teeth: isExtractionService(s.id) ? s.teeth || [] : [],
                })),
        };

        setProcessing(true);
        setErrors({});

        router.post(route("appointments.store"), payload, {
            onSuccess: () => {
                setProcessing(false);
                onSaved ? onSaved() : onClose();
            },
            onError: (errs) => {
                setErrors(errs);
                setProcessing(false);

                // Jump to the step that owns the first rejected field.
                const errorKeys = Object.keys(errs);
                const touches = (fields) =>
                    errorKeys.some((key) =>
                        fields.some(
                            (field) =>
                                key === field || key.startsWith(`${field}.`)
                        )
                    );

                if (touches(FIRST_STEP_FIELDS)) {
                    setStep(1);
                } else if (touches(SECOND_STEP_FIELDS)) {
                    setStep(2);
                } else {
                    setStep(3);
                }

                // Show the reason at the top so a rejected save never looks
                // like the button simply did nothing.
                requestAnimationFrame(() => {
                    formBodyRef.current?.scrollTo({
                        top: 0,
                        behavior: "smooth",
                    });
                });
            },
        });
    };

    const errorMessages = useMemo(
        () =>
            Object.values(errors)
                .flatMap((value) => (Array.isArray(value) ? value : [value]))
                .filter((value) => typeof value === "string" && value.length > 0),
        [errors]
    );

    const labelClass =
        "mb-2 block text-[13px] font-semibold text-clinic-ink";

    return (
        <Modal show={show} onClose={onClose} maxWidth="2xl">
            {/* Header */}
            <div className="flex items-start justify-between border-b border-clinic-line px-8 py-6">
                <div className="flex items-start gap-4">
                    <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#fdf1e1] text-clinic-accent">
                        <CalendarIcon className="h-6 w-6" />
                    </span>
                    <div>
                        <h2 className="text-[20px] font-semibold text-clinic-ink">
                            New appointment
                        </h2>
                        <p className="mt-1 text-[14px] text-slate-500">
                            Schedule a visit for an existing patient.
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
            <form
                ref={formBodyRef}
                onSubmit={submit}
                className="max-h-[70vh] overflow-y-auto px-8 py-7"
            >
                {errorMessages.length > 0 && (
                    <div className="mb-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-[13px] text-red-700">
                        <p className="font-semibold">
                            Please review the highlighted fields:
                        </p>
                        <ul className="mt-1 list-disc space-y-0.5 pl-5">
                            {errorMessages.map((message, index) => (
                                <li key={index}>{message}</li>
                            ))}
                        </ul>
                    </div>
                )}

                {/* Step indicator */}
                <div
                    className="mb-7 flex items-center gap-1"
                    aria-label="Appointment form progress"
                >
                    {STEPS.map((item, index) => {
                        const stepNumber = index + 1;
                        const isActive = step === stepNumber;
                        const isComplete = step > stepNumber;

                        return (
                            <React.Fragment key={item.title}>
                                {index > 0 && (
                                    <div
                                        className={`mx-2 h-[1.5px] min-w-3 flex-1 rounded-full transition-colors sm:mx-3 ${
                                            step > index
                                                ? "bg-[#a9cdbc]"
                                                : "bg-[#e4ebe8]"
                                        }`}
                                    />
                                )}

                                <button
                                    type="button"
                                    onClick={() => jumpToStep(stepNumber)}
                                    disabled={processing}
                                    aria-current={
                                        isActive ? "step" : undefined
                                    }
                                    className="flex shrink-0 items-center gap-2.5 text-left disabled:cursor-not-allowed sm:gap-3"
                                >
                                    <span
                                        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[13px] font-semibold transition-colors sm:h-9 sm:w-9 ${
                                            isActive || isComplete
                                                ? "bg-[#157a64] text-white"
                                                : "bg-[#e6f6f2] text-[#7ba396]"
                                        }`}
                                    >
                                        {isComplete ? (
                                            <Check className="h-4 w-4" />
                                        ) : (
                                            stepNumber
                                        )}
                                    </span>
                                    <span className="min-w-0">
                                        <span
                                            className={`block text-[12px] font-semibold leading-tight sm:text-[13px] ${
                                                isActive
                                                    ? "text-clinic-ink"
                                                    : "text-slate-500"
                                            }`}
                                        >
                                            {item.title}
                                        </span>
                                        <span className="mt-0.5 hidden text-[11px] leading-tight text-slate-400 sm:block">
                                            {item.subtitle}
                                        </span>
                                    </span>
                                </button>
                            </React.Fragment>
                        );
                    })}
                </div>

                {/* Step 1: Patient & services */}
                {step === 1 && (
                    <div>
                        <StepHeading
                            icon={Stethoscope}
                            title="Patient & services"
                            description="Choose the patient and the treatments for this visit."
                        />

                        {/* Patient */}
                        <div>
                            <label className={labelClass}>Patient</label>
                            <SearchableSelect
                                options={patients.map((p) => ({
                                    value: p.id,
                                    label: p.patient_name,
                                }))}
                                value={patientId}
                                onChange={(value) => setPatientId(value)}
                                placeholder="Select a patient"
                                searchPlaceholder="Search patient name..."
                                emptyMessage="No patients found"
                                disabled={processing}
                            />
                            <InputError
                                message={errors.patient_id}
                                className="mt-1.5 text-[12px]"
                            />
                        </div>

                        {/* Complaint */}
                        <div className="mt-5">
                            <label className={labelClass}>Complaint</label>
                            <TextInput
                                variant="clinic"
                                value={complaint}
                                onChange={(e) => setComplaint(e.target.value)}
                                placeholder="Enter the patient's primary concern"
                                disabled={processing}
                            />
                            <InputError
                                message={errors.complaint}
                                className="mt-1.5 text-[12px]"
                            />
                        </div>

                        {/* Services */}
                        <div className="mt-5">
                            <label className={labelClass}>Services</label>
                            <div className="space-y-3">
                                {servicesList.map((srv, index) => (
                                    <div
                                        key={index}
                                        className="flex items-center gap-3"
                                    >
                                        <select
                                            value={srv.id}
                                            onChange={(e) =>
                                                updateService(
                                                    index,
                                                    "id",
                                                    e.target.value
                                                )
                                            }
                                            disabled={processing}
                                            className="flex-1 rounded-xl border border-clinic-line bg-white px-4 py-3 text-[14px] text-clinic-ink focus:border-clinic-blue focus:outline-none focus:ring-2 focus:ring-clinic-blue/15"
                                        >
                                            <option value="">
                                                Select a service
                                            </option>
                                            {services.map((s) => (
                                                <option key={s.id} value={s.id}>
                                                    {s.name} (₱{s.price})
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

                                        {servicesList.length > 1 && (
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    removeService(index)
                                                }
                                                className="rounded-xl border border-red-200 bg-white p-3 text-red-500 transition hover:bg-red-50"
                                                aria-label="Remove service"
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
                                className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-[#e6f6f2] px-4 py-2 text-[13px] font-semibold text-[#157a64] transition hover:bg-[#d6efe9]"
                            >
                                <Plus className="h-4 w-4" />
                                Add another service
                            </button>

                            {/* Tooth picker for every selected extraction service */}
                            {servicesList.map((srv, index) =>
                                isExtractionService(srv.id) ? (
                                    <ToothExtractionPicker
                                        key={`teeth-${index}`}
                                        selected={srv.teeth || []}
                                        onChange={(teeth) =>
                                            updateService(
                                                index,
                                                "teeth",
                                                teeth
                                            )
                                        }
                                        disabled={processing}
                                    />
                                ) : null
                            )}

                            <InputError
                                message={errors.services}
                                className="mt-1.5 text-[12px]"
                            />
                        </div>
                    </div>
                )}

                {/* Step 2: Schedule & status */}
                {step === 2 && (
                    <div>
                        <StepHeading
                            icon={CalendarIcon}
                            title="Schedule & status"
                            description="Set when the visit happens and its current status."
                        />

                        {/* Date + next appointment */}
                        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                            <div>
                                <label className={labelClass}>
                                    Date of visit
                                </label>
                                <input
                                    type="datetime-local"
                                    value={dateOfVisit}
                                    onChange={(e) =>
                                        setDateOfVisit(e.target.value)
                                    }
                                    disabled={processing}
                                    className="w-full rounded-xl border border-clinic-line bg-white px-4 py-3 text-[15px] text-clinic-ink focus:border-clinic-blue focus:outline-none focus:ring-2 focus:ring-clinic-blue/15"
                                />
                                <InputError
                                    message={errors.date_of_visit}
                                    className="mt-1.5 text-[12px]"
                                />
                            </div>

                            <div>
                                <label className={labelClass}>
                                    Next appointment
                                </label>
                                <input
                                    type="datetime-local"
                                    value={nextAppointment}
                                    onChange={(e) =>
                                        setNextAppointment(e.target.value)
                                    }
                                    disabled={
                                        processing || noNextAppointment
                                    }
                                    className="w-full rounded-xl border border-clinic-line bg-white px-4 py-3 text-[15px] text-clinic-ink focus:border-clinic-blue focus:outline-none focus:ring-2 focus:ring-clinic-blue/15 disabled:bg-slate-50"
                                />
                                <label className="mt-2 flex items-center gap-2 text-[13px] text-slate-600">
                                    <input
                                        type="checkbox"
                                        checked={noNextAppointment}
                                        onChange={(e) =>
                                            setNoNextAppointment(
                                                e.target.checked
                                            )
                                        }
                                    />
                                    No next appointment
                                </label>
                                <InputError
                                    message={errors.next_appointment}
                                    className="mt-1.5 text-[12px]"
                                />
                            </div>
                        </div>

                        {/* Visit status */}
                        <div className="mt-5">
                            <label className={labelClass}>Visit status</label>
                            <select
                                value={visitStatus}
                                onChange={(e) =>
                                    setVisitStatus(e.target.value)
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
                        </div>
                    </div>
                )}

                {/* Step 3: Billing & review */}
                {step === 3 && (
                    <div>
                        <StepHeading
                            icon={CreditCard}
                            tone="green"
                            title="Billing & review"
                            description="Confirm the charges and review the visit before saving."
                        />

                        {/* Debit / Credit */}
                        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                            <div>
                                <label className={labelClass}>Debit</label>
                                <TextInput
                                    variant="clinic"
                                    type="number"
                                    value={debit}
                                    onChange={(e) => setDebit(e.target.value)}
                                    placeholder="0.00"
                                    disabled={processing}
                                />
                            </div>
                            <div>
                                <label className={labelClass}>Credit</label>
                                <TextInput
                                    variant="clinic"
                                    type="number"
                                    value={credit}
                                    onChange={(e) => setCredit(e.target.value)}
                                    placeholder="0.00"
                                    disabled={processing}
                                />
                            </div>
                        </div>

                        {/* Balance (read-only, green) */}
                        <div className="mt-5">
                            <label className={labelClass}>Balance</label>
                            <div className="w-full rounded-xl border border-clinic-line bg-[#e6f6f2] px-4 py-3 text-[15px] font-bold text-[#157a64]">
                                ₱
                                {Number(balance).toLocaleString("en-PH", {
                                    minimumFractionDigits: 2,
                                })}
                            </div>
                        </div>

                        {/* Review summary */}
                        <div className="mt-5 rounded-xl border border-clinic-line bg-slate-50/70 p-4">
                            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">
                                Review before saving
                            </p>
                            <dl className="mt-3 grid gap-3 sm:grid-cols-3">
                                <div>
                                    <dt className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                                        Patient
                                    </dt>
                                    <dd className="mt-1 text-[13px] font-semibold text-clinic-ink">
                                        {selectedPatient?.patient_name ||
                                            "Not selected"}
                                    </dd>
                                </div>
                                <div>
                                    <dt className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                                        Services
                                    </dt>
                                    <dd className="mt-1 text-[13px] text-clinic-ink">
                                        {selectedServiceNames.length > 0
                                            ? selectedServiceNames.join(", ")
                                            : "None selected"}
                                    </dd>
                                </div>
                                <div>
                                    <dt className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                                        Visit
                                    </dt>
                                    <dd className="mt-1 text-[13px] text-clinic-ink">
                                        {formatSchedule(dateOfVisit)}
                                    </dd>
                                    {!noNextAppointment &&
                                        nextAppointment && (
                                            <dd className="mt-0.5 text-[11px] text-slate-500">
                                                Next:{" "}
                                                {formatSchedule(nextAppointment)}
                                            </dd>
                                        )}
                                </div>
                            </dl>
                        </div>

                        {/* Note */}
                        <div className="mt-5">
                            <label className={labelClass}>Note</label>
                            <textarea
                                value={note}
                                onChange={(e) => setNote(e.target.value)}
                                placeholder="Additional notes..."
                                rows={4}
                                disabled={processing}
                                className="w-full rounded-xl border border-clinic-line bg-white px-4 py-3 text-[15px] text-clinic-ink placeholder:text-slate-400 focus:border-clinic-blue focus:outline-none focus:ring-2 focus:ring-clinic-blue/15 disabled:bg-slate-50"
                            />
                        </div>
                    </div>
                )}
            </form>

            {/* Footer */}
            <div className="flex items-center justify-between gap-3 border-t border-clinic-line bg-slate-50/60 px-8 py-5">
                <button
                    type="button"
                    onClick={onClose}
                    className="rounded-xl border border-clinic-line bg-white px-6 py-3 text-[14px] font-semibold text-clinic-ink transition hover:bg-slate-50"
                >
                    Cancel
                </button>

                <div className="flex items-center gap-2.5">
                    {step > 1 && (
                        <button
                            type="button"
                            onClick={goBack}
                            disabled={processing}
                            className="rounded-xl border border-clinic-line bg-white px-5 py-3 text-[14px] font-semibold text-clinic-ink transition hover:bg-slate-50 disabled:opacity-60"
                        >
                            Back
                        </button>
                    )}

                    {step < STEPS.length ? (
                        <button
                            type="button"
                            onClick={goNext}
                            disabled={processing}
                            className="flex items-center gap-2 rounded-xl bg-clinic-navy px-6 py-3 text-[14px] font-semibold text-white shadow-sm transition hover:bg-[#0f3a5c] disabled:opacity-60"
                        >
                            Next
                            <ArrowRight className="h-4 w-4" />
                        </button>
                    ) : (
                        <button
                            type="button"
                            onClick={submit}
                            disabled={processing}
                            className="flex items-center gap-2 rounded-xl bg-clinic-navy px-6 py-3 text-[14px] font-semibold text-white shadow-sm transition hover:bg-[#0f3a5c] disabled:opacity-60"
                        >
                            <CalendarIcon className="h-4 w-4" />
                            {processing ? "Saving..." : "Schedule appointment"}
                        </button>
                    )}
                </div>
            </div>
        </Modal>
    );
}

function StepHeading({ icon: Icon, title, description, tone = "amber" }) {
    const tones = {
        amber: "bg-[#fdf1e1] text-clinic-accent",
        green: "bg-[#e6f6f2] text-[#157a64]",
        blue: "bg-[#eaf0fb] text-clinic-blue",
    };

    return (
        <div className="mb-5 flex items-center gap-3">
            <span
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${tones[tone]}`}
            >
                <Icon className="h-4 w-4" />
            </span>
            <div>
                <h3 className="text-[15px] font-semibold text-clinic-ink">
                    {title}
                </h3>
                <p className="text-[12px] text-slate-500">{description}</p>
            </div>
        </div>
    );
}