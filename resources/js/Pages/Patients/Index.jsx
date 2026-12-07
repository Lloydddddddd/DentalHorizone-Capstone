import React, { useEffect, useState } from "react";
import { Head, router, usePage } from "@inertiajs/react";
import {
    Plus,
    Search,
    ChevronRight,
    ChevronDown,
    UserPlus,
    X,
    ClipboardList,
    Loader2,
    AlertCircle,
} from "lucide-react";
import ClinicLayout from "@/Layouts/ClinicLayout";
import Modal from "@/Components/Modal";
import InlineForm from "@/Pages/Patients/InlineForm";
import StatusPill from "@/Components/StatusPill";
import initials from "@/lib/initials";

function formatDate(value) {
    if (!value) return "—";
    const d = new Date(value);
    return isNaN(d)
        ? "—"
        : d.toLocaleDateString("en-US", {
              month: "short",
              day: "numeric",
              year: "numeric",
          });
}

function formatDateTime(value) {
    if (!value) return "—";
    // MySQL returns "YYYY-MM-DD HH:mm:ss"; Safari needs the T separator.
    const d = new Date(String(value).replace(" ", "T"));
    return isNaN(d)
        ? "—"
        : d.toLocaleString("en-US", {
              month: "short",
              day: "numeric",
              year: "numeric",
              hour: "numeric",
              minute: "2-digit",
          });
}

function formatCurrency(value) {
    const amount = Number(value ?? 0);
    return `₱${(Number.isFinite(amount) ? amount : 0).toLocaleString("en-US", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
    })}`;
}

const RECORD_STATUS_STYLES = {
    paid: "bg-[#dcf2ec] text-[#1f7a63]",
    partial: "bg-[#fcefd7] text-[#a5620d]",
    unpaid: "bg-[#fbe5e5] text-[#c14848]",
    cancelled: "bg-slate-100 text-slate-500",
};

const VISITS_PER_PAGE = 5;
const PAYMENT_PREVIEW_COUNT = 5;

export default function Index({ patients, totalPatients }) {
    const { props } = usePage();
    const patientsData = patients?.data ?? [];
    const csrfToken =
        props?.csrfToken ||
        document
            .querySelector('meta[name="csrf-token"]')
            ?.getAttribute("content");

    // Modals
    const [showAddModal, setShowAddModal] = useState(false);
    const [showEditModal, setShowEditModal] = useState(false);
    const [editingPatient, setEditingPatient] = useState(null);

    const [showRecordModal, setShowRecordModal] = useState(false);
    const [recordPatient, setRecordPatient] = useState(null);
    const [recordData, setRecordData] = useState(null);
    const [recordLoading, setRecordLoading] = useState(false);
    const [recordError, setRecordError] = useState(null);
    const [recordOpenId, setRecordOpenId] = useState(0);
    const [visitPage, setVisitPage] = useState(1);
    const [showAllPayments, setShowAllPayments] = useState(false);

    // Search + sort
    const [search, setSearch] = useState(props?.q || "");
    const [sort, setSort] = useState(props?.sort || "name");

    // Debounced search
    useEffect(() => {
        const t = setTimeout(() => {
            router.get(
                route("patients.index"),
                { q: search || undefined, sort: sort || undefined },
                {
                    preserveState: true,
                    replace: true,
                    only: ["patients", "flash"],
                }
            );
        }, 500);
        return () => clearTimeout(t);
    }, [search, sort]);

    const openRecord = async (patient) => {
        setRecordOpenId((id) => id + 1);
        setRecordPatient(patient);
        setShowRecordModal(true);
        setRecordData(null);
        setRecordError(null);
        setRecordLoading(true);
        setVisitPage(1);
        setShowAllPayments(false);

        try {
            const response = await fetch(
                route("patients.visitRecord", patient.id),
                {
                    headers: { Accept: "application/json" },
                    credentials: "same-origin",
                }
            );

            if (!response.ok) {
                throw new Error(
                    "Unable to load this patient's visit record. Please try again."
                );
            }

            setRecordData(await response.json());
        } catch (error) {
            setRecordError(
                error?.message ||
                    "Unable to load this patient's visit record. Please try again."
            );
        } finally {
            setRecordLoading(false);
        }
    };

    // Keep long patient histories compact: paginate visits and preview the
    // most recent payments until the user asks to see the rest.
    const recordVisits = recordData?.visits ?? [];
    const totalVisitPages = Math.max(
        1,
        Math.ceil(recordVisits.length / VISITS_PER_PAGE)
    );
    const currentVisitPage = Math.min(visitPage, totalVisitPages);
    const visibleVisits = recordVisits.slice(
        (currentVisitPage - 1) * VISITS_PER_PAGE,
        currentVisitPage * VISITS_PER_PAGE
    );
    const paymentHistory = recordData?.payment_history ?? [];
    const visiblePayments = showAllPayments
        ? paymentHistory
        : paymentHistory.slice(0, PAYMENT_PREVIEW_COUNT);

    return (
        <ClinicLayout>
            <Head title="Patients" />

            <div className="mx-auto w-full max-w-[1600px] px-5 py-10 lg:px-16">
                {/* ── Page header ───────────────────────────────────── */}
                <div className="flex flex-wrap items-end justify-between gap-4 pb-8">
                    <div>
                        <p className="text-[13px] font-semibold uppercase tracking-[0.18em] text-clinic-accent">
                            Patient Records
                        </p>
                        <h1 className="mt-3 text-[2.75rem] font-semibold leading-tight tracking-[-0.02em] text-clinic-ink">
                            Patients
                        </h1>
                        <p className="mt-3 text-[16px] text-slate-500">
                            Manage patient information and care history.
                        </p>
                    </div>

                    <button
                        type="button"
                        onClick={() => setShowAddModal(true)}
                        className="flex items-center gap-2.5 rounded-xl bg-clinic-navy px-6 py-3.5 text-[15px] font-semibold text-white shadow-sm transition hover:bg-[#0f3a5c]"
                    >
                        <Plus className="h-5 w-5" />
                        Add patient
                    </button>
                </div>

                {/* ── Flash ─────────────────────────────────────────── */}
                {props?.flash?.success && (
                    <div className="mb-6 rounded-xl border border-emerald-200 bg-emerald-50 px-5 py-3.5 text-[14px] text-emerald-800">
                        {props.flash.success}
                    </div>
                )}

                {/* ── Card ──────────────────────────────────────────── */}
                <div className="rounded-2xl border border-clinic-line bg-white shadow-[0_1px_2px_rgba(15,31,51,0.04)]">
                    {/* Toolbar */}
                    <div className="flex flex-wrap items-center justify-between gap-4 border-b border-clinic-line px-7 py-6">
                        <div className="relative w-full max-w-md">
                            <Search className="absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                            <input
                                type="text"
                                value={search}
                                onChange={(e) => setSearch(e.target.value)}
                                placeholder="Search patients..."
                                className="w-full rounded-xl border border-clinic-line bg-white py-3 pl-11 pr-4 text-[15px] text-clinic-ink placeholder:text-slate-400 focus:border-clinic-blue focus:outline-none focus:ring-2 focus:ring-clinic-blue/15"
                            />
                        </div>

                        <div className="flex items-center gap-2 text-[14px] text-slate-500">
                            <span className="font-bold text-clinic-ink">
                                {totalPatients ?? 0}
                            </span>
                            <span>active patients</span>
                        </div>
                    </div>

                    {/* Table — all columns centered */}
                    <div className="overflow-x-auto">
                        <table className="w-full">
                            <thead>
                                <tr className="border-b border-clinic-line text-[12px] font-semibold uppercase tracking-[0.08em] text-slate-400">
                                    <th className="px-7 py-4 text-center">Patient</th>
                                    <th className="px-7 py-4 text-center">Age</th>
                                    <th className="px-7 py-4 text-center">Contact</th>
                                    <th className="px-7 py-4 text-center">Last Visit</th>
                                    <th className="px-7 py-4 text-center">Status</th>
                                    <th className="px-7 py-4 text-center">Action</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-[#edf0f4]">
                                {patientsData.length === 0 && (
                                    <tr>
                                        <td colSpan={6} className="px-7 py-16 text-center">
                                            <p className="text-[16px] font-medium text-slate-500">
                                                No patients found
                                            </p>
                                            <p className="mt-1 text-[14px] text-slate-400">
                                                Try adjusting your search or add a new patient.
                                            </p>
                                        </td>
                                    </tr>
                                )}

                                {patientsData.map((p) => (
                                    <tr
                                        key={p.id}
                                        className="transition-colors hover:bg-slate-50/70"
                                    >
                                        <td className="px-7 py-5 text-center">
                                            <span className="text-[15px] font-semibold text-clinic-ink">
                                                {p.patient_name}
                                            </span>
                                        </td>

                                        <td className="px-7 py-5 text-center text-[15px] text-slate-600">
                                            {p.age ?? "—"}
                                        </td>

                                        <td className="px-7 py-5 text-center text-[15px] text-slate-600">
                                            {p.telephone || "—"}
                                        </td>

                                        <td className="px-7 py-5 text-center text-[15px] text-slate-600">
                                            {formatDate(
                                                p.last_visit ??
                                                    p.updated_at ??
                                                    p.created_at
                                            )}
                                        </td>

                                        <td className="px-7 py-5 text-center">
                                            <StatusPill status={p.status ?? "active"} />
                                        </td>

                                        <td className="px-7 py-5 text-center">
                                            <div className="inline-flex items-center gap-2">
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        setEditingPatient(p);
                                                        setShowEditModal(true);
                                                    }}
                                                    className="rounded-xl border border-clinic-line bg-white px-4 py-2 text-[13px] font-semibold text-clinic-ink transition hover:border-clinic-blue hover:bg-slate-50"
                                                >
                                                    Edit
                                                </button>

                                                <button
                                                    type="button"
                                                    onClick={() => openRecord(p)}
                                                    className="group inline-flex items-center gap-1.5 rounded-xl border border-clinic-line bg-white px-4 py-2 text-[13px] font-semibold text-clinic-ink transition hover:border-clinic-blue hover:bg-slate-50"
                                                >
                                                    View record
                                                    <ChevronRight className="h-4 w-4 text-slate-400 transition group-hover:translate-x-0.5 group-hover:text-clinic-blue" />
                                                </button>
                                            </div>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </div>
            </div>

            {/* ── Add Patient Modal ─────────────────────────────────── */}
            <Modal
                show={showAddModal}
                onClose={() => setShowAddModal(false)}
                maxWidth="2xl"
            >
                <div className="flex items-start justify-between border-b border-clinic-line px-8 py-6">
                    <div className="flex items-start gap-4">
                        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#eaf0fb] text-clinic-blue">
                            <UserPlus className="h-6 w-6" />
                        </span>
                        <div>
                            <h2 className="text-[20px] font-semibold text-clinic-ink">
                                Add a new patient
                            </h2>
                            <p className="mt-1 text-[14px] text-slate-500">
                                Create a patient profile for your clinic.
                            </p>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={() => setShowAddModal(false)}
                        className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
                        aria-label="Close"
                    >
                        <X className="h-5 w-5" />
                    </button>
                </div>

                <div className="px-8 py-7">
                    <InlineForm
                        onSuccess={() => {
                            setShowAddModal(false);
                            router.reload();
                        }}
                        onCancel={() => setShowAddModal(false)}
                    />
                </div>
            </Modal>

            {/* ── Edit Patient Modal ────────────────────────────────── */}
            <Modal
                show={showEditModal}
                onClose={() => setShowEditModal(false)}
                maxWidth="2xl"
            >
                <div className="flex items-start justify-between border-b border-clinic-line px-8 py-6">
                    <div className="flex items-start gap-4">
                        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#eaf0fb] text-clinic-blue">
                            <UserPlus className="h-6 w-6" />
                        </span>
                        <div>
                            <h2 className="text-[20px] font-semibold text-clinic-ink">
                                Edit patient
                            </h2>
                            <p className="mt-1 text-[14px] text-slate-500">
                                Update this patient's information.
                            </p>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={() => setShowEditModal(false)}
                        className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
                        aria-label="Close"
                    >
                        <X className="h-5 w-5" />
                    </button>
                </div>

                <div className="px-8 py-7">
                    <InlineForm
                        patient={editingPatient}
                        onSuccess={() => {
                            setShowEditModal(false);
                            router.reload();
                        }}
                        onCancel={() => setShowEditModal(false)}
                    />
                </div>
            </Modal>

            {/* ── Patient Record Modal ──────────────────────────────── */}
            <Modal
                key={recordOpenId}
                show={showRecordModal}
                onClose={() => setShowRecordModal(false)}
                maxWidth="3xl"
            >
                {recordPatient && (
                    <div className="flex flex-col">
                        {/* Header */}
                        <div className="flex items-start justify-between gap-4 border-b border-clinic-line px-8 py-6">
                            <div className="flex items-start gap-4">
                                <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#eaf0fb] text-clinic-blue">
                                    <ClipboardList className="h-6 w-6" />
                                </span>
                                <div>
                                    <h2 className="text-[22px] font-semibold leading-tight text-clinic-ink">
                                        {recordPatient.patient_name}
                                    </h2>
                                    <p className="mt-1 text-[14px] text-slate-500">
                                        Patient visit record · services,
                                        payments, and balances
                                    </p>
                                </div>
                            </div>

                            <button
                                type="button"
                                onClick={() => setShowRecordModal(false)}
                                className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
                                aria-label="Close"
                            >
                                <X className="h-5 w-5" />
                            </button>
                        </div>

                        {recordLoading && (
                            <div className="flex flex-col items-center justify-center gap-3 px-8 py-20 text-slate-500">
                                <Loader2 className="h-7 w-7 animate-spin text-clinic-blue" />
                                <p className="text-[14px]">
                                    Loading visit record…
                                </p>
                            </div>
                        )}

                        {!recordLoading && recordError && (
                            <div className="px-8 py-10">
                                <div className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 px-5 py-4 text-[14px] text-red-700">
                                    <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
                                    <p>{recordError}</p>
                                </div>
                                <div className="mt-4 flex justify-center">
                                    <button
                                        type="button"
                                        onClick={() => openRecord(recordPatient)}
                                        className="rounded-xl border border-clinic-line bg-white px-5 py-2.5 text-[14px] font-semibold text-clinic-ink transition hover:bg-slate-50"
                                    >
                                        Try again
                                    </button>
                                </div>
                            </div>
                        )}

                        {!recordLoading && !recordError && recordData && (
                            <>
                                {/* Summary */}
                                <div className="grid grid-cols-2 gap-3 px-8 pt-7 sm:grid-cols-4">
                                    <RecordStat
                                        label="Total visits"
                                        value={recordData.summary.total_visits}
                                    />
                                    <RecordStat
                                        label="Total billed"
                                        value={formatCurrency(
                                            recordData.summary.total_billed
                                        )}
                                    />
                                    <RecordStat
                                        label="Total paid"
                                        value={formatCurrency(
                                            recordData.summary.total_paid
                                        )}
                                        tone="paid"
                                    />
                                    <RecordStat
                                        label="Outstanding"
                                        value={formatCurrency(
                                            recordData.summary
                                                .outstanding_balance
                                        )}
                                        tone={
                                            recordData.summary
                                                .outstanding_balance > 0
                                                ? "due"
                                                : "paid"
                                        }
                                    />
                                </div>

                                {/* Patient details */}
                                <div className="mx-8 mt-4 grid gap-3 rounded-xl border border-clinic-line bg-slate-50/60 px-5 py-4 text-[13px] sm:grid-cols-2">
                                    <RecordDetail
                                        label="Age"
                                        value={
                                            recordData.patient.age
                                                ? `${recordData.patient.age} years old`
                                                : "—"
                                        }
                                    />
                                    <RecordDetail
                                        label="Contact number"
                                        value={
                                            recordData.patient.telephone || "—"
                                        }
                                    />
                                    <RecordDetail
                                        label="Email"
                                        value={recordData.patient.email || "—"}
                                    />
                                    <RecordDetail
                                        label="Occupation"
                                        value={
                                            recordData.patient.occupation || "—"
                                        }
                                    />
                                    <div className="sm:col-span-2">
                                        <RecordDetail
                                            label="Address"
                                            value={
                                                recordData.patient.address || "—"
                                            }
                                        />
                                    </div>
                                </div>

                                {/* Outstanding balances */}
                                {recordData.summary.outstanding_balance > 0 && (
                                    <div className="mx-8 mt-5 rounded-2xl border border-[#f2e3c9] bg-[#fdf9f3] px-5 py-4">
                                        <div className="flex flex-wrap items-end justify-between gap-2">
                                            <div>
                                                <p className="text-[11px] font-bold uppercase tracking-wider text-[#a5620d]">
                                                    Outstanding balance
                                                </p>
                                                <p className="mt-1 text-[26px] font-bold leading-none text-[#a5620d]">
                                                    {formatCurrency(
                                                        recordData.summary
                                                            .outstanding_balance
                                                    )}
                                                </p>
                                            </div>
                                            <p className="text-[12px] font-medium text-[#a5620d]">
                                                {
                                                    recordData.visits.filter(
                                                        (visit) =>
                                                            !visit.is_cancelled &&
                                                            visit.balance > 0
                                                    ).length
                                                }{" "}
                                                unpaid bill(s)
                                            </p>
                                        </div>
                                        <div className="mt-3 space-y-2 border-t border-[#f2e3c9] pt-3">
                                            {recordData.visits
                                                .filter(
                                                    (visit) =>
                                                        !visit.is_cancelled &&
                                                        visit.balance > 0
                                                )
                                                .map((visit) => (
                                                    <div
                                                        key={visit.bill_id}
                                                        className="flex justify-between gap-4 text-[13px]"
                                                    >
                                                        <span className="text-[#8a5310]">
                                                            Bill #
                                                            {String(
                                                                visit.bill_id
                                                            ).padStart(
                                                                4,
                                                                "0"
                                                            )}{" "}
                                                            ·{" "}
                                                            {formatDate(
                                                                visit.visit_date
                                                            )}
                                                        </span>
                                                        <span className="shrink-0 font-semibold text-[#a5620d]">
                                                            {formatCurrency(
                                                                visit.balance
                                                            )}
                                                        </span>
                                                    </div>
                                                ))}
                                        </div>
                                    </div>
                                )}

                                {/* Services availed */}
                                <div className="px-8 py-7">
                                    <div className="mb-3 flex items-center justify-between gap-3">
                                        <h3 className="text-[16px] font-semibold text-clinic-ink">
                                            Services availed
                                        </h3>
                                        <span className="text-[12px] text-slate-400">
                                            {recordVisits.length} visit
                                            {recordVisits.length === 1
                                                ? ""
                                                : "s"}
                                        </span>
                                    </div>

                                    {recordVisits.length === 0 ? (
                                        <div className="rounded-xl border border-dashed border-clinic-line px-5 py-8 text-center text-[14px] text-slate-400">
                                            No visits recorded for this patient
                                            yet.
                                        </div>
                                    ) : (
                                        <>
                                            <div className="space-y-3">
                                                {visibleVisits.map(
                                                    (visit, index) => (
                                                        <VisitCard
                                                            key={visit.bill_id}
                                                            visit={visit}
                                                            defaultOpen={
                                                                index === 0
                                                            }
                                                        />
                                                    )
                                                )}
                                            </div>

                                            {totalVisitPages > 1 && (
                                                <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                                                    <p className="text-[12px] text-slate-400">
                                                        Showing{" "}
                                                        {(currentVisitPage -
                                                            1) *
                                                            VISITS_PER_PAGE +
                                                            1}
                                                        –
                                                        {Math.min(
                                                            currentVisitPage *
                                                                VISITS_PER_PAGE,
                                                            recordVisits.length
                                                        )}{" "}
                                                        of {recordVisits.length}
                                                    </p>
                                                    <div className="flex items-center gap-2">
                                                        <button
                                                            type="button"
                                                            disabled={
                                                                currentVisitPage ===
                                                                1
                                                            }
                                                            onClick={() =>
                                                                setVisitPage(
                                                                    (page) =>
                                                                        Math.max(
                                                                            1,
                                                                            page -
                                                                                1
                                                                        )
                                                                )
                                                            }
                                                            className="rounded-lg border border-clinic-line bg-white px-3 py-1.5 text-[12px] font-semibold text-clinic-ink transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
                                                        >
                                                            Previous
                                                        </button>
                                                        <span className="text-[12px] font-medium text-slate-500">
                                                            Page{" "}
                                                            {currentVisitPage} of{" "}
                                                            {totalVisitPages}
                                                        </span>
                                                        <button
                                                            type="button"
                                                            disabled={
                                                                currentVisitPage ===
                                                                totalVisitPages
                                                            }
                                                            onClick={() =>
                                                                setVisitPage(
                                                                    (page) =>
                                                                        Math.min(
                                                                            totalVisitPages,
                                                                            page +
                                                                                1
                                                                        )
                                                                )
                                                            }
                                                            className="rounded-lg border border-clinic-line bg-white px-3 py-1.5 text-[12px] font-semibold text-clinic-ink transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
                                                        >
                                                            Next
                                                        </button>
                                                    </div>
                                                </div>
                                            )}
                                        </>
                                    )}
                                </div>

                                {/* Payment history */}
                                <div className="border-t border-clinic-line px-8 py-7">
                                    <div className="mb-3 flex items-center justify-between gap-3">
                                        <h3 className="text-[16px] font-semibold text-clinic-ink">
                                            Payment history
                                        </h3>
                                        <span className="text-[12px] text-slate-400">
                                            {paymentHistory.length} payment
                                            {paymentHistory.length === 1
                                                ? ""
                                                : "s"}
                                        </span>
                                    </div>

                                    {paymentHistory.length === 0 ? (
                                        <div className="rounded-xl border border-dashed border-clinic-line px-5 py-8 text-center text-[14px] text-slate-400">
                                            No payments recorded for this
                                            patient yet.
                                        </div>
                                    ) : (
                                        <>
                                            <div className="overflow-x-auto rounded-xl border border-clinic-line">
                                                <table className="w-full text-left text-[13px]">
                                                    <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-400">
                                                        <tr>
                                                            <th className="px-4 py-3">
                                                                Date
                                                            </th>
                                                            <th className="px-4 py-3">
                                                                Bill
                                                            </th>
                                                            <th className="px-4 py-3">
                                                                Method
                                                            </th>
                                                            <th className="px-4 py-3 text-right">
                                                                Amount
                                                            </th>
                                                        </tr>
                                                    </thead>
                                                    <tbody className="divide-y divide-[#edf0f4]">
                                                        {visiblePayments.map(
                                                            (payment) => (
                                                                <tr
                                                                    key={
                                                                        payment.id
                                                                    }
                                                                >
                                                                    <td className="whitespace-nowrap px-4 py-3 text-slate-600">
                                                                        {formatDateTime(
                                                                            payment.payment_date
                                                                        )}
                                                                    </td>
                                                                    <td className="whitespace-nowrap px-4 py-3 text-slate-600">
                                                                        #
                                                                        {String(
                                                                            payment.bill_id
                                                                        ).padStart(
                                                                            4,
                                                                            "0"
                                                                        )}
                                                                        {payment.is_cancelled && (
                                                                            <span className="ml-2 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold uppercase text-slate-500">
                                                                                Voided
                                                                            </span>
                                                                        )}
                                                                    </td>
                                                                    <td className="whitespace-nowrap px-4 py-3 capitalize text-slate-600">
                                                                        {payment.payment_method ||
                                                                            "—"}
                                                                    </td>
                                                                    <td className="whitespace-nowrap px-4 py-3 text-right font-semibold text-clinic-ink">
                                                                        {formatCurrency(
                                                                            payment.amount
                                                                        )}
                                                                    </td>
                                                                </tr>
                                                            )
                                                        )}
                                                    </tbody>
                                                </table>
                                            </div>

                                            {paymentHistory.length >
                                                PAYMENT_PREVIEW_COUNT && (
                                                <div className="mt-3 flex justify-center">
                                                    <button
                                                        type="button"
                                                        onClick={() =>
                                                            setShowAllPayments(
                                                                (shown) =>
                                                                    !shown
                                                            )
                                                        }
                                                        className="rounded-lg border border-clinic-line bg-white px-4 py-2 text-[12px] font-semibold text-clinic-ink transition hover:bg-slate-50"
                                                    >
                                                        {showAllPayments
                                                            ? `Show latest ${PAYMENT_PREVIEW_COUNT}`
                                                            : `Show all ${paymentHistory.length} payments`}
                                                    </button>
                                                </div>
                                            )}
                                        </>
                                    )}
                                </div>
                            </>
                        )}

                        {/* Footer */}
                        <div className="flex justify-end border-t border-clinic-line bg-slate-50/60 px-8 py-5">
                            <button
                                type="button"
                                onClick={() => setShowRecordModal(false)}
                                className="rounded-xl border border-clinic-line bg-white px-6 py-3 text-[14px] font-semibold text-clinic-ink transition hover:bg-slate-50"
                            >
                                Close record
                            </button>
                        </div>
                    </div>
                )}
            </Modal>
        </ClinicLayout>
    );
}

/* Summary card inside the patient record modal */
function RecordStat({ label, value, tone }) {
    const toneClass =
        tone === "paid"
            ? "text-[#1f7a63]"
            : tone === "due"
              ? "text-[#c14848]"
              : "text-clinic-ink";

    return (
        <div className="rounded-xl border border-clinic-line bg-white px-4 py-3">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                {label}
            </p>
            <p className={`mt-1 text-[18px] font-semibold ${toneClass}`}>
                {value}
            </p>
        </div>
    );
}

/* Small label/value pair in the patient details grid */
function RecordDetail({ label, value }) {
    return (
        <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                {label}
            </p>
            <p className="mt-0.5 font-medium text-clinic-ink">{value}</p>
        </div>
    );
}

/* One collapsible visit with its services, payment status, and balances */
function VisitCard({ visit, defaultOpen = false }) {
    const [open, setOpen] = useState(defaultOpen);
    const status = visit.is_cancelled
        ? "cancelled"
        : visit.payment_status || "unpaid";
    const balanceClass = visit.is_cancelled
        ? "text-slate-400"
        : visit.balance > 0
          ? "text-[#c14848]"
          : "text-[#1f7a63]";

    return (
        <div
            className={`rounded-2xl border ${
                visit.is_cancelled
                    ? "border-slate-200 bg-slate-50/40"
                    : "border-clinic-line bg-white"
            }`}
        >
            <button
                type="button"
                onClick={() => setOpen((value) => !value)}
                aria-expanded={open}
                className="flex w-full flex-wrap items-center justify-between gap-3 px-5 py-4 text-left transition hover:bg-slate-50/70"
            >
                <div>
                    <p className="text-[14px] font-semibold text-clinic-ink">
                        {formatDateTime(visit.visit_date)}
                    </p>
                    <p className="mt-0.5 text-[12px] text-slate-400">
                        Bill #{String(visit.bill_id).padStart(4, "0")}
                        {visit.appointment_id
                            ? ` · Appointment #${visit.appointment_id}`
                            : ""}
                    </p>
                </div>

                <div className="flex items-center gap-3">
                    <span
                        className={`inline-flex rounded-full px-3 py-1 text-[11px] font-semibold capitalize ${
                            RECORD_STATUS_STYLES[status] ||
                            RECORD_STATUS_STYLES.unpaid
                        }`}
                    >
                        {status}
                    </span>
                    <span className="flex flex-col items-end leading-tight">
                        <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                            Balance
                        </span>
                        <span
                            className={`text-[13px] font-semibold ${balanceClass}`}
                        >
                            {visit.is_cancelled
                                ? "Voided"
                                : formatCurrency(visit.balance)}
                        </span>
                    </span>
                    <ChevronDown
                        className={`h-4 w-4 shrink-0 text-slate-400 transition-transform ${
                            open ? "rotate-180" : ""
                        }`}
                    />
                </div>
            </button>

            {open && (
                <>
                    <div className="border-t border-clinic-line px-5 py-4">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                            Services availed
                        </p>
                        <div className="mt-2 space-y-2">
                            {visit.services.length === 0 && (
                                <p className="text-[13px] text-slate-400">
                                    No services recorded for this visit.
                                </p>
                            )}

                            {visit.services.map((item) => (
                                <div
                                    key={item.id}
                                    className="flex items-start justify-between gap-4 text-[13px]"
                                >
                                    <div className="min-w-0">
                                        <p className="font-medium text-clinic-ink">
                                            {item.quantity > 1
                                                ? `${item.quantity}× `
                                                : ""}
                                            {item.name}
                                            {item.description ? (
                                                <span className="text-slate-500">
                                                    {" "}
                                                    · {item.description}
                                                </span>
                                            ) : null}
                                        </p>

                                        {Array.isArray(item.teeth) &&
                                            item.teeth.length > 0 && (
                                                <div className="mt-1 flex flex-wrap items-center gap-1 text-[11px] text-slate-400">
                                                    <span>Tooth extracted:</span>
                                                    {[...item.teeth]
                                                        .map(Number)
                                                        .sort((a, b) => a - b)
                                                        .map((tooth) => (
                                                            <span
                                                                key={tooth}
                                                                className="rounded bg-[#eaf0fb] px-1.5 py-0.5 font-semibold text-clinic-blue"
                                                            >
                                                                {tooth}
                                                            </span>
                                                        ))}
                                                </div>
                                            )}
                                    </div>
                                    <span className="shrink-0 font-semibold text-clinic-ink">
                                        {formatCurrency(
                                            item.subtotal ??
                                                item.quantity * item.unit_price
                                        )}
                                    </span>
                                </div>
                            ))}
                        </div>
                    </div>

                    <div className="grid grid-cols-3 gap-3 border-t border-clinic-line bg-slate-50/60 px-5 py-3 text-[12px]">
                        <div>
                            <p className="text-slate-400">Billed</p>
                            <p className="mt-0.5 font-semibold text-clinic-ink">
                                {formatCurrency(visit.total_amount)}
                            </p>
                        </div>
                        <div>
                            <p className="text-slate-400">Paid</p>
                            <p className="mt-0.5 font-semibold text-clinic-ink">
                                {formatCurrency(visit.amount_paid)}
                            </p>
                        </div>
                        <div>
                            <p className="text-slate-400">Balance</p>
                            <p className={`mt-0.5 font-semibold ${balanceClass}`}>
                                {visit.is_cancelled
                                    ? "Voided"
                                    : formatCurrency(visit.balance)}
                            </p>
                        </div>
                    </div>
                </>
            )}
        </div>
    );
}