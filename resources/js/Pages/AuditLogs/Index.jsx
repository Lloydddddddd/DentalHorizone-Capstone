import React, { useEffect, useState } from "react";
import { Head, Link, router } from "@inertiajs/react";
import {
    Activity,
    CalendarDays,
    Database,
    Download,
    FilterX,
    Printer,
    Search,
    ShieldCheck,
    Users,
} from "lucide-react";
import ClinicLayout from "@/Layouts/ClinicLayout";

const ACTION_LABELS = {
    created: "Created",
    updated: "Updated",
    deleted: "Deleted",
    archived: "Archived",
    restored: "Restored",
    booked: "Booked",
    booked_online: "Online booking",
    rescheduled: "Rescheduled",
    cancelled: "Cancelled",
    status_changed: "Status changed",
    payment_recorded: "Payment recorded",
    adjusted: "Bill adjusted",
    bill_voided: "Bill voided",
    bill_restored: "Bill restored",
    login: "Signed in",
    logout: "Signed out",
    login_failed: "Failed sign-in",
    password_changed: "Password changed",
    password_reset: "Password reset",
    profile_updated: "Profile updated",
    account_created: "Account created",
    account_deleted: "Account deleted",
};

const ACTION_STYLES = {
    created: "bg-[#dcf2ec] text-[#1f7a63]",
    restored: "bg-[#dcf2ec] text-[#1f7a63]",
    booked: "bg-[#dcf2ec] text-[#1f7a63]",
    booked_online: "bg-[#dcf2ec] text-[#1f7a63]",
    payment_recorded: "bg-[#dcf2ec] text-[#1f7a63]",
    bill_restored: "bg-[#dcf2ec] text-[#1f7a63]",
    account_created: "bg-[#dcf2ec] text-[#1f7a63]",
    updated: "bg-[#eaf0fb] text-clinic-blue",
    status_changed: "bg-[#eaf0fb] text-clinic-blue",
    profile_updated: "bg-[#eaf0fb] text-clinic-blue",
    rescheduled: "bg-[#fdf1e1] text-[#a5620d]",
    adjusted: "bg-[#fdf1e1] text-[#a5620d]",
    archived: "bg-[#fdf1e1] text-[#a5620d]",
    password_changed: "bg-[#fdf1e1] text-[#a5620d]",
    password_reset: "bg-[#fdf1e1] text-[#a5620d]",
    deleted: "bg-[#fbe5e5] text-[#c14848]",
    cancelled: "bg-[#fbe5e5] text-[#c14848]",
    bill_voided: "bg-[#fbe5e5] text-[#c14848]",
    login_failed: "bg-[#fbe5e5] text-[#c14848]",
    account_deleted: "bg-[#fbe5e5] text-[#c14848]",
    login: "bg-slate-100 text-slate-600",
    logout: "bg-slate-100 text-slate-600",
};

const ENTITY_LABELS = {
    patient: "Patient",
    appointment: "Appointment",
    bill: "Billing",
    service: "Dental service",
    slot: "Daily slot",
    user: "Account",
};

const EMPTY_FILTERS = {
    q: "",
    action: "",
    entity: "",
    user_id: "",
    date_from: "",
    date_to: "",
};

function actionLabel(action) {
    return ACTION_LABELS[action] || action.replaceAll("_", " ");
}

function entityLabel(entity) {
    return ENTITY_LABELS[entity] || entity.replaceAll("_", " ");
}

function formatDateTime(value) {
    if (!value) return "—";

    const date = new Date(String(value).replace(" ", "T"));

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

function paginationLabel(label) {
    return String(label)
        .replaceAll("&laquo;", "«")
        .replaceAll("&raquo;", "»");
}

function StatCard({ label, value, hint, icon: Icon, tone }) {
    return (
        <div className="rounded-xl border border-clinic-line bg-white p-5 shadow-[0_1px_2px_rgba(15,31,51,0.04)]">
            <div className="flex items-start justify-between gap-3">
                <p className="text-[12px] font-semibold uppercase tracking-wider text-slate-400">
                    {label}
                </p>
                <span
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${tone}`}
                >
                    <Icon className="h-4 w-4" />
                </span>
            </div>
            <p className="mt-3 text-[30px] font-semibold leading-none tracking-tight text-clinic-ink">
                {value}
            </p>
            {hint && <p className="mt-2 text-[12px] text-slate-500">{hint}</p>}
        </div>
    );
}

export default function AuditLogsIndex({
    logs,
    filters = EMPTY_FILTERS,
    actions = [],
    entities = [],
    users = [],
    stats = {},
}) {
    const initialFilters = { ...EMPTY_FILTERS, ...filters };
    const [form, setForm] = useState(initialFilters);

    useEffect(() => {
        setForm({ ...EMPTY_FILTERS, ...filters });
    }, [
        filters.q,
        filters.action,
        filters.entity,
        filters.user_id,
        filters.date_from,
        filters.date_to,
    ]);

    const update = (field, value) => {
        setForm((current) => ({ ...current, [field]: value }));
    };

    const applyFilters = (event) => {
        event.preventDefault();

        const params = {};

        Object.entries(form).forEach(([key, value]) => {
            if (String(value).trim() !== "") {
                params[key] = value;
            }
        });

        router.get(route("audit-logs.index"), params, {
            preserveScroll: true,
            replace: true,
        });
    };

    const resetFilters = () => {
        setForm({ ...EMPTY_FILTERS });
        router.get(route("audit-logs.index"), {}, {
            preserveScroll: true,
            replace: true,
        });
    };

    const exportParams = {};

    Object.entries(filters).forEach(([key, value]) => {
        if (String(value).trim() !== "") {
            exportParams[key] = value;
        }
    });

    const exportHref = route("audit-logs.export", exportParams);
    const hasActiveFilters = Object.values(filters).some(
        (value) => String(value).trim() !== ""
    );

    const statCards = [
        {
            label: "Total entries",
            value: stats.total ?? 0,
            hint: "All recorded clinic activity",
            icon: Database,
            tone: "bg-[#eaf0fb] text-clinic-blue",
        },
        {
            label: "Today",
            value: stats.today ?? 0,
            hint: "Entries recorded today",
            icon: CalendarDays,
            tone: "bg-[#dcf2ec] text-[#1f7a63]",
        },
        {
            label: "Last 7 days",
            value: stats.week ?? 0,
            hint: "Recent clinic activity",
            icon: Activity,
            tone: "bg-[#fdf1e1] text-[#a5620d]",
        },
        {
            label: "Active users",
            value: stats.users ?? 0,
            hint: "Accounts with recorded activity",
            icon: Users,
            tone: "bg-[#e9eef4] text-clinic-navy",
        },
    ];

    return (
        <ClinicLayout>
            <Head title="Audit Logs" />

            <style>{`
                @media print {
                    @page { size: A4 landscape; margin: 12mm; }
                    html, body { background: #fff !important; }
                    * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
                    .audit-page { max-width: none !important; padding: 0 !important; }
                    .audit-card { break-inside: avoid; box-shadow: none !important; }
                    .audit-table tr { break-inside: avoid; }
                }
            `}</style>

            <div className="audit-page mx-auto w-full max-w-[1600px] px-5 py-10 lg:px-16">
                <div className="mb-6 hidden print:block">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-slate-500">
                        Dental Horizone
                    </p>
                    <h1 className="mt-1 text-[26px] font-semibold text-clinic-ink">
                        Audit Logs
                    </h1>
                    <p className="mt-1 text-[13px] text-slate-600">
                        Read-only clinic activity trail · Generated{" "}
                        {new Date().toLocaleString("en-US")}
                    </p>
                </div>

                <div className="flex flex-col gap-5 pb-8 lg:flex-row lg:items-end lg:justify-between print:hidden">
                    <div>
                        <p className="text-[13px] font-semibold uppercase tracking-[0.18em] text-clinic-accent">
                            Security &amp; Accountability
                        </p>
                        <h1 className="mt-3 text-[2.75rem] font-semibold leading-tight tracking-[-0.02em] text-clinic-ink">
                            Audit Logs
                        </h1>
                        <p className="mt-2 max-w-2xl text-[15px] text-slate-500">
                            Review a read-only trail of patient, appointment,
                            billing, service, slot, and account activity.
                        </p>
                        <p className="mt-3 inline-flex items-center gap-2 rounded-full bg-[#eaf0fb] px-3 py-1 text-[12px] font-semibold text-clinic-blue">
                            <ShieldCheck className="h-3.5 w-3.5" />
                            Admin only · Read-only
                        </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-3">
                        <a
                            href={exportHref}
                            className="inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-clinic-line bg-white px-5 text-[14px] font-semibold text-clinic-ink transition hover:border-clinic-blue hover:bg-slate-50"
                        >
                            <Download className="h-4 w-4" />
                            Export CSV
                        </a>
                        <button
                            type="button"
                            onClick={() => window.print()}
                            className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-clinic-navy px-5 text-[14px] font-semibold text-white shadow-sm transition hover:bg-[#0f3a5c]"
                        >
                            <Printer className="h-4 w-4" />
                            Export PDF
                        </button>
                    </div>
                </div>

                <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4 print:hidden">
                    {statCards.map((card) => (
                        <StatCard key={card.label} {...card} />
                    ))}
                </div>

                <div className="mb-6 rounded-2xl border border-clinic-line bg-white p-4 shadow-[0_1px_2px_rgba(15,31,51,0.04)] print:hidden">
                    <form onSubmit={applyFilters} className="space-y-4">
                        <div className="grid gap-3 lg:grid-cols-[minmax(0,1.6fr)_repeat(3,minmax(0,1fr))]">
                            <div className="relative">
                                <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                                <input
                                    type="text"
                                    value={form.q}
                                    onChange={(event) =>
                                        update("q", event.target.value)
                                    }
                                    placeholder="Search description, action, record, or user..."
                                    className="h-11 w-full rounded-xl border border-clinic-line bg-white pl-11 pr-4 text-[14px] text-clinic-ink placeholder:text-slate-400 focus:border-clinic-blue focus:outline-none focus:ring-2 focus:ring-clinic-blue/15"
                                />
                            </div>

                            <select
                                value={form.action}
                                onChange={(event) =>
                                    update("action", event.target.value)
                                }
                                className="h-11 rounded-xl border border-clinic-line bg-white px-3 text-[14px] text-clinic-ink focus:border-clinic-blue focus:outline-none focus:ring-2 focus:ring-clinic-blue/15"
                                aria-label="Filter by action"
                            >
                                <option value="">All actions</option>
                                {actions.map((action) => (
                                    <option key={action} value={action}>
                                        {actionLabel(action)}
                                    </option>
                                ))}
                            </select>

                            <select
                                value={form.entity}
                                onChange={(event) =>
                                    update("entity", event.target.value)
                                }
                                className="h-11 rounded-xl border border-clinic-line bg-white px-3 text-[14px] text-clinic-ink focus:border-clinic-blue focus:outline-none focus:ring-2 focus:ring-clinic-blue/15"
                                aria-label="Filter by module"
                            >
                                <option value="">All modules</option>
                                {entities.map((entity) => (
                                    <option key={entity} value={entity}>
                                        {entityLabel(entity)}
                                    </option>
                                ))}
                            </select>

                            <select
                                value={form.user_id}
                                onChange={(event) =>
                                    update("user_id", event.target.value)
                                }
                                className="h-11 rounded-xl border border-clinic-line bg-white px-3 text-[14px] text-clinic-ink focus:border-clinic-blue focus:outline-none focus:ring-2 focus:ring-clinic-blue/15"
                                aria-label="Filter by user"
                            >
                                <option value="">All users</option>
                                {users.map((user) => (
                                    <option key={user.id} value={user.id}>
                                        {user.name} · {user.email}
                                    </option>
                                ))}
                            </select>
                        </div>

                        <div className="flex flex-col gap-3 border-t border-clinic-line pt-4 sm:flex-row sm:items-end sm:justify-between">
                            <div className="flex flex-wrap items-end gap-3">
                                <label className="text-[12px] font-semibold uppercase tracking-wider text-slate-400">
                                    From
                                    <input
                                        type="date"
                                        value={form.date_from}
                                        onChange={(event) =>
                                            update(
                                                "date_from",
                                                event.target.value
                                            )
                                        }
                                        className="mt-1 block h-10 rounded-lg border border-clinic-line bg-white px-3 text-[13px] font-normal normal-case tracking-normal text-clinic-ink focus:border-clinic-blue focus:outline-none focus:ring-2 focus:ring-clinic-blue/15"
                                    />
                                </label>

                                <label className="text-[12px] font-semibold uppercase tracking-wider text-slate-400">
                                    To
                                    <input
                                        type="date"
                                        value={form.date_to}
                                        onChange={(event) =>
                                            update("date_to", event.target.value)
                                        }
                                        className="mt-1 block h-10 rounded-lg border border-clinic-line bg-white px-3 text-[13px] font-normal normal-case tracking-normal text-clinic-ink focus:border-clinic-blue focus:outline-none focus:ring-2 focus:ring-clinic-blue/15"
                                    />
                                </label>
                            </div>

                            <div className="flex flex-wrap items-center gap-2">
                                {hasActiveFilters && (
                                    <button
                                        type="button"
                                        onClick={resetFilters}
                                        className="inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-clinic-line px-3 text-[13px] font-semibold text-slate-600 transition hover:border-clinic-blue hover:bg-slate-50 hover:text-clinic-ink"
                                    >
                                        <FilterX className="h-4 w-4" />
                                        Clear
                                    </button>
                                )}
                                <button
                                    type="submit"
                                    className="inline-flex h-10 items-center justify-center rounded-lg bg-clinic-navy px-5 text-[13px] font-semibold text-white transition hover:bg-[#0f3a5c]"
                                >
                                    Apply filters
                                </button>
                            </div>
                        </div>
                    </form>
                </div>

                <div className="audit-card overflow-hidden rounded-2xl border border-clinic-line bg-white shadow-[0_1px_2px_rgba(15,31,51,0.04)]">
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-clinic-line px-7 py-5">
                        <div>
                            <h2 className="text-[17px] font-semibold text-clinic-ink">
                                Activity trail
                            </h2>
                            <p className="mt-0.5 text-[13px] text-slate-500">
                                {logs.total ?? 0} matching{" "}
                                {(logs.total ?? 0) === 1 ? "entry" : "entries"}
                            </p>
                        </div>
                        <span className="rounded-full bg-[#eaf0fb] px-3 py-1 text-[12px] font-semibold text-clinic-blue">
                            Newest first
                        </span>
                    </div>

                    <div className="overflow-x-auto">
                        <table className="audit-table w-full min-w-[980px] text-left">
                            <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-400">
                                <tr>
                                    <th className="px-7 py-4">When</th>
                                    <th className="px-7 py-4">User</th>
                                    <th className="px-7 py-4">Action</th>
                                    <th className="px-7 py-4">Module</th>
                                    <th className="px-7 py-4">Description</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-[#edf0f4]">
                                {(logs.data ?? []).map((log) => (
                                    <tr
                                        key={log.id}
                                        className="align-top transition-colors hover:bg-slate-50/70"
                                    >
                                        <td className="whitespace-nowrap px-7 py-5 text-[13px] text-slate-600">
                                            {formatDateTime(log.timestamp)}
                                        </td>
                                        <td className="px-7 py-5">
                                            <p className="text-[13px] font-semibold text-clinic-ink">
                                                {log.user?.name ??
                                                    "Public / System"}
                                            </p>
                                            {log.user?.email && (
                                                <p className="mt-0.5 text-[12px] text-slate-400">
                                                    {log.user.email}
                                                </p>
                                            )}
                                        </td>
                                        <td className="whitespace-nowrap px-7 py-5">
                                            <span
                                                className={`inline-flex rounded-full px-3 py-1 text-[11px] font-semibold ${
                                                    ACTION_STYLES[log.action] ||
                                                    "bg-slate-100 text-slate-600"
                                                }`}
                                            >
                                                {actionLabel(log.action)}
                                            </span>
                                        </td>
                                        <td className="whitespace-nowrap px-7 py-5">
                                            <p className="text-[13px] font-semibold text-clinic-ink">
                                                {entityLabel(log.entity)}
                                            </p>
                                            {log.entity_id && (
                                                <p className="mt-0.5 text-[12px] text-slate-400">
                                                    #{log.entity_id}
                                                </p>
                                            )}
                                        </td>
                                        <td className="px-7 py-5 text-[13px] leading-relaxed text-slate-600">
                                            {log.description || "—"}
                                        </td>
                                    </tr>
                                ))}

                                {(logs.data ?? []).length === 0 && (
                                    <tr>
                                        <td
                                            colSpan={5}
                                            className="px-7 py-16 text-center"
                                        >
                                            <p className="text-[16px] font-medium text-slate-500">
                                                No audit entries found
                                            </p>
                                            <p className="mt-1 text-[14px] text-slate-400">
                                                {hasActiveFilters
                                                    ? "Try adjusting or clearing the filters."
                                                    : "Clinic activity will appear here as actions are recorded."}
                                            </p>
                                        </td>
                                    </tr>
                                )}
                            </tbody>
                        </table>
                    </div>

                    {(logs.last_page ?? 1) > 1 && (
                        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-clinic-line px-7 py-4">
                            <p className="text-[12px] text-slate-400">
                                Showing {logs.from ?? 0}–{logs.to ?? 0} of{" "}
                                {logs.total ?? 0}
                            </p>

                            <div className="flex flex-wrap items-center gap-1">
                                {(logs.links ?? []).map((link, index) => {
                                    const label = paginationLabel(link.label);

                                    if (!link.url) {
                                        return (
                                            <span
                                                key={`${label}-${index}`}
                                                className="rounded-lg px-3 py-1.5 text-[12px] font-medium text-slate-300"
                                            >
                                                {label}
                                            </span>
                                        );
                                    }

                                    return (
                                        <Link
                                            key={`${label}-${index}`}
                                            href={link.url}
                                            preserveScroll
                                            className={`rounded-lg px-3 py-1.5 text-[12px] font-semibold transition ${
                                                link.active
                                                    ? "bg-clinic-navy text-white"
                                                    : "text-slate-600 hover:bg-slate-100 hover:text-clinic-ink"
                                            }`}
                                        >
                                            {label}
                                        </Link>
                                    );
                                })}
                            </div>
                        </div>
                    )}
                </div>
            </div>
        </ClinicLayout>
    );
}
