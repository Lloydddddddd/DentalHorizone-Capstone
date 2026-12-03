import React from "react";
import { Head, router } from "@inertiajs/react";
import {
    Activity,
    AlertCircle,
    BarChart3,
    CalendarDays,
    CheckCircle2,
    ChevronLeft,
    ChevronRight,
    Clock,
    Download,
    Printer,
    Receipt,
    TrendingDown,
    TrendingUp,
    UserCheck,
    UserPlus,
    Users,
    Wallet,
    XCircle,
} from "lucide-react";
import ClinicLayout from "@/Layouts/ClinicLayout";

const PERIODS = [
    { key: "daily", label: "Daily" },
    { key: "weekly", label: "Weekly" },
    { key: "monthly", label: "Monthly" },
    { key: "yearly", label: "Yearly" },
];

const TONES = {
    blue: "bg-[#eaf0fb] text-clinic-blue",
    green: "bg-[#e6f6f2] text-[#1f7a63]",
    amber: "bg-[#fdf1e1] text-[#a5620d]",
    red: "bg-[#fdecec] text-[#c14848]",
    navy: "bg-[#e9eef4] text-clinic-navy",
};

const peso = (value) =>
    `₱${Number(value || 0).toLocaleString("en-PH", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
    })}`;

function StatCard({ label, value, hint, icon: Icon, tone = "blue" }) {
    return (
        <div className="report-card rounded-xl border border-clinic-line bg-white p-5">
            <div className="flex items-start justify-between gap-3">
                <p className="text-[12px] font-semibold uppercase tracking-wider text-slate-400">
                    {label}
                </p>
                <span
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${TONES[tone]}`}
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

function SectionHeading({ icon: Icon, title, description, aside }) {
    return (
        <div className="flex flex-col gap-3 border-b border-clinic-line px-6 py-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#eaf0fb] text-clinic-blue">
                    <Icon className="h-5 w-5" />
                </span>
                <div>
                    <h2 className="text-[17px] font-semibold text-clinic-ink">{title}</h2>
                    <p className="text-[13px] text-slate-500">{description}</p>
                </div>
            </div>
            {aside}
        </div>
    );
}

export default function ReportsIndex({ report }) {
    if (!report) {
        return (
            <ClinicLayout>
                <Head title="Reports & Analytics" />
                <div className="mx-auto w-full max-w-[1600px] px-5 py-10 lg:px-16">
                    <p className="text-[15px] text-slate-500">No report data available.</p>
                </div>
            </ClinicLayout>
        );
    }

    const { period, appointments, financial, services, patients } = report;

    const go = (nextPeriod, date) => {
        router.get(
            route("reports.index"),
            { period: nextPeriod, date },
            { preserveScroll: true, preserveState: true, replace: true }
        );
    };

    const csvHref = route("reports.export", {
        period: period.key,
        date: period.anchor,
    });

    const rangeLabel = `${period.start} – ${period.end}`;

    return (
        <ClinicLayout>
            <Head title="Reports & Analytics" />

            <style>{`
                @media print {
                    @page { size: A4; margin: 14mm; }
                    html, body { background: #fff !important; }
                    * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
                    .report-page { max-width: none !important; padding: 0 !important; }
                    .report-card { break-inside: avoid; box-shadow: none !important; }
                    .report-table tr { break-inside: avoid; }
                }
            `}</style>

            <div className="report-page mx-auto w-full max-w-[1600px] px-5 py-10 lg:px-16">
                {/* Print-only header */}
                <div className="mb-6 hidden print:block">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-slate-500">
                        Dental Horizone
                    </p>
                    <h1 className="mt-1 text-[26px] font-semibold text-clinic-ink">
                        Reports &amp; Analytics
                    </h1>
                    <p className="mt-1 text-[13px] text-slate-600">
                        {period.label} · {rangeLabel} · Generated {report.generated_at}
                    </p>
                </div>

                {/* Screen header */}
                <div className="flex flex-col gap-5 pb-8 lg:flex-row lg:items-end lg:justify-between print:hidden">
                    <div>
                        <p className="text-[13px] font-semibold uppercase tracking-[0.18em] text-clinic-accent">
                            Analytics
                        </p>
                        <h1 className="mt-3 text-[2.75rem] font-semibold leading-tight tracking-[-0.02em] text-clinic-ink">
                            Reports &amp; Analytics
                        </h1>
                        <p className="mt-2 text-[15px] text-slate-500">
                            Review clinic activity, revenue, services, and patient growth.
                        </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-3">
                        <a
                            href={csvHref}
                            className="inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-clinic-line bg-white px-5 text-[14px] font-semibold text-clinic-ink transition hover:border-clinic-blue hover:bg-slate-50"
                        >
                            <Download className="h-4 w-4" />
                            Export Excel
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

                {/* Period controls */}
                <div className="mb-7 flex flex-col gap-4 rounded-2xl border border-clinic-line bg-white p-4 shadow-sm lg:flex-row lg:items-center lg:justify-between print:hidden">
                    <div className="flex flex-wrap items-center gap-1.5 rounded-xl bg-slate-50 p-1.5">
                        {PERIODS.map((item) => {
                            const active = period.key === item.key;

                            return (
                                <button
                                    key={item.key}
                                    type="button"
                                    onClick={() => go(item.key, period.anchor)}
                                    className={`rounded-lg px-4 py-2 text-[13px] font-semibold transition ${
                                        active
                                            ? "bg-white text-clinic-navy shadow-sm"
                                            : "text-slate-500 hover:text-clinic-ink"
                                    }`}
                                >
                                    {item.label}
                                </button>
                            );
                        })}
                    </div>

                    <div className="flex flex-wrap items-center gap-3">
                        <div className="flex items-center gap-2">
                            <button
                                type="button"
                                onClick={() => go(period.key, period.previous)}
                                aria-label="Previous period"
                                className="flex h-9 w-9 items-center justify-center rounded-lg border border-clinic-line text-slate-500 transition hover:border-clinic-blue hover:bg-slate-50 hover:text-clinic-ink"
                            >
                                <ChevronLeft className="h-4 w-4" />
                            </button>
                            <div className="min-w-[170px] text-center">
                                <p className="text-[14px] font-semibold text-clinic-ink">
                                    {period.label}
                                </p>
                                <p className="text-[12px] text-slate-400">{rangeLabel}</p>
                            </div>
                            <button
                                type="button"
                                onClick={() => go(period.key, period.next)}
                                aria-label="Next period"
                                className="flex h-9 w-9 items-center justify-center rounded-lg border border-clinic-line text-slate-500 transition hover:border-clinic-blue hover:bg-slate-50 hover:text-clinic-ink"
                            >
                                <ChevronRight className="h-4 w-4" />
                            </button>
                        </div>

                        <input
                            type="date"
                            value={period.anchor}
                            onChange={(event) => go(period.key, event.target.value)}
                            className="h-9 rounded-lg border border-clinic-line bg-white px-3 text-[13px] text-clinic-ink focus:border-clinic-blue focus:outline-none focus:ring-2 focus:ring-clinic-blue/15"
                            aria-label="Jump to date"
                        />

                        <button
                            type="button"
                            onClick={() =>
                                router.get(
                                    route("reports.index"),
                                    { period: period.key },
                                    {
                                        preserveScroll: true,
                                        preserveState: true,
                                        replace: true,
                                    }
                                )
                            }
                            className="h-9 rounded-lg border border-clinic-line px-3 text-[13px] font-semibold text-slate-600 transition hover:border-clinic-blue hover:bg-slate-50 hover:text-clinic-ink"
                        >
                            Today
                        </button>
                    </div>
                </div>

                <div className="space-y-6">
                    {/* Appointments */}
                    <section className="report-card overflow-hidden rounded-2xl border border-clinic-line bg-white shadow-sm">
                        <SectionHeading
                            icon={CalendarDays}
                            title="Appointment Report"
                            description="Visits scheduled or completed in this period."
                            aside={
                                <span className="inline-flex w-fit items-center gap-2 rounded-full bg-slate-100 px-3 py-1 text-[12px] font-semibold text-slate-600">
                                    {appointments.total} total
                                </span>
                            }
                        />
                        <div className="grid gap-4 p-6 sm:grid-cols-2 xl:grid-cols-4">
                            <StatCard
                                label="Total appointments"
                                value={appointments.total}
                                icon={CalendarDays}
                                tone="blue"
                            />
                            <StatCard
                                label="Completed"
                                value={appointments.completed}
                                icon={CheckCircle2}
                                tone="green"
                            />
                            <StatCard
                                label="Pending"
                                value={appointments.pending}
                                hint="Not yet completed or cancelled"
                                icon={Clock}
                                tone="amber"
                            />
                            <StatCard
                                label="Cancelled"
                                value={appointments.cancelled}
                                icon={XCircle}
                                tone="red"
                            />
                        </div>
                    </section>

                    {/* Financial */}
                    <section className="report-card overflow-hidden rounded-2xl border border-clinic-line bg-white shadow-sm">
                        <SectionHeading
                            icon={Wallet}
                            title="Financial Report"
                            description="Collected versus billed revenue, plus outstanding balances."
                        />
                        <div className="grid gap-4 p-6 md:grid-cols-3">
                            <StatCard
                                label="Payments collected"
                                value={peso(financial.collected)}
                                hint="Payments received in this period"
                                icon={Wallet}
                                tone="green"
                            />
                            <StatCard
                                label="Total billed"
                                value={peso(financial.billed)}
                                hint="Bills issued in this period"
                                icon={Receipt}
                                tone="blue"
                            />
                            <StatCard
                                label="Outstanding balance"
                                value={peso(financial.outstanding)}
                                hint="All unsettled bills as of today"
                                icon={AlertCircle}
                                tone="amber"
                            />
                        </div>

                        <div className="px-6 pb-6">
                            <div className="report-card overflow-hidden rounded-xl border border-clinic-line">
                                <div className="flex items-center justify-between border-b border-clinic-line bg-slate-50/70 px-5 py-3">
                                    <h3 className="text-[13px] font-semibold text-clinic-ink">
                                        Payments received in this period
                                    </h3>
                                    <span className="text-[12px] font-medium text-slate-500">
                                        {financial.payments.length} payment
                                        {financial.payments.length === 1 ? "" : "s"}
                                    </span>
                                </div>

                                {financial.payments.length === 0 ? (
                                    <p className="px-5 py-6 text-[13px] text-slate-500">
                                        No payments were recorded in this period.
                                    </p>
                                ) : (
                                    <div className="overflow-x-auto">
                                        <table className="report-table w-full text-left">
                                            <thead>
                                                <tr className="border-b border-clinic-line text-[11px] font-bold uppercase tracking-wider text-slate-400">
                                                    <th className="px-5 py-3">Date</th>
                                                    <th className="px-5 py-3">Patient</th>
                                                    <th className="px-5 py-3">Bill</th>
                                                    <th className="px-5 py-3">Method</th>
                                                    <th className="px-5 py-3 text-right">Amount</th>
                                                </tr>
                                            </thead>
                                            <tbody className="divide-y divide-clinic-line">
                                                {financial.payments.map((payment) => (
                                                    <tr key={payment.id} className="text-[13px]">
                                                        <td className="px-5 py-3 text-slate-600">
                                                            {payment.date}
                                                        </td>
                                                        <td className="px-5 py-3 font-medium text-clinic-ink">
                                                            {payment.patient_name}
                                                        </td>
                                                        <td className="px-5 py-3 text-slate-600">
                                                            #
                                                            {String(payment.bill_id).padStart(4, "0")}
                                                        </td>
                                                        <td className="px-5 py-3 capitalize text-slate-600">
                                                            {payment.method || "—"}
                                                        </td>
                                                        <td className="px-5 py-3 text-right font-semibold text-[#1f7a63]">
                                                            {peso(payment.amount)}
                                                        </td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                            <tfoot>
                                                <tr className="border-t border-clinic-line bg-slate-50/70 text-[13px]">
                                                    <td
                                                        className="px-5 py-3 font-semibold text-clinic-ink"
                                                        colSpan={4}
                                                    >
                                                        Total collected
                                                    </td>
                                                    <td className="px-5 py-3 text-right font-bold text-clinic-ink">
                                                        {peso(financial.collected)}
                                                    </td>
                                                </tr>
                                            </tfoot>
                                        </table>
                                    </div>
                                )}
                            </div>
                        </div>
                    </section>

                    {/* Services */}
                    <section className="report-card overflow-hidden rounded-2xl border border-clinic-line bg-white shadow-sm">
                        <SectionHeading
                            icon={BarChart3}
                            title="Service Report"
                            description="Most and least availed services with revenue per service."
                            aside={
                                <span className="inline-flex w-fit items-center gap-2 rounded-full bg-slate-100 px-3 py-1 text-[12px] font-semibold text-slate-600">
                                    {peso(services.total_revenue)} revenue
                                </span>
                            }
                        />

                        <div className="grid gap-4 p-6 sm:grid-cols-2">
                            <div className="report-card rounded-xl border border-emerald-200 bg-emerald-50/60 p-5">
                                <div className="flex items-center justify-between">
                                    <p className="text-[12px] font-semibold uppercase tracking-wider text-emerald-700">
                                        Most availed
                                    </p>
                                    <TrendingUp className="h-4 w-4 text-emerald-600" />
                                </div>
                                <p className="mt-2 text-[22px] font-semibold text-clinic-ink">
                                    {services.most?.name ?? "—"}
                                </p>
                                <p className="mt-1 text-[13px] text-slate-600">
                                    {services.most
                                        ? `${services.most.availed} visit${
                                              services.most.availed === 1 ? "" : "s"
                                          } · ${peso(services.most.revenue)}`
                                        : "No services billed in this period"}
                                </p>
                            </div>

                            <div className="report-card rounded-xl border border-slate-200 bg-slate-50/70 p-5">
                                <div className="flex items-center justify-between">
                                    <p className="text-[12px] font-semibold uppercase tracking-wider text-slate-500">
                                        Least availed
                                    </p>
                                    <TrendingDown className="h-4 w-4 text-slate-500" />
                                </div>
                                <p className="mt-2 text-[22px] font-semibold text-clinic-ink">
                                    {services.least?.name ?? "—"}
                                </p>
                                <p className="mt-1 text-[13px] text-slate-600">
                                    {services.least
                                        ? `${services.least.availed} visit${
                                              services.least.availed === 1 ? "" : "s"
                                          } · ${peso(services.least.revenue)}`
                                        : "No services billed in this period"}
                                </p>
                            </div>
                        </div>

                        <div className="px-6 pb-6">
                            <div className="report-card overflow-hidden rounded-xl border border-clinic-line">
                                <div className="overflow-x-auto">
                                    <table className="report-table w-full text-left">
                                        <thead>
                                            <tr className="border-b border-clinic-line bg-slate-50/70 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                                                <th className="px-5 py-3">Service</th>
                                                <th className="px-5 py-3 text-center">
                                                    Times availed
                                                </th>
                                                <th className="px-5 py-3 text-right">Revenue</th>
                                                <th className="px-5 py-3">Share</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-clinic-line">
                                            {services.rows.length === 0 ? (
                                                <tr>
                                                    <td
                                                        colSpan={4}
                                                        className="px-5 py-6 text-center text-[13px] text-slate-500"
                                                    >
                                                        No services were billed in this period.
                                                    </td>
                                                </tr>
                                            ) : (
                                                services.rows.map((service) => (
                                                    <tr key={service.id} className="text-[13px]">
                                                        <td className="px-5 py-3 font-medium text-clinic-ink">
                                                            {service.name}
                                                        </td>
                                                        <td className="px-5 py-3 text-center text-slate-600">
                                                            {service.availed}
                                                        </td>
                                                        <td className="px-5 py-3 text-right font-semibold text-clinic-ink">
                                                            {peso(service.revenue)}
                                                        </td>
                                                        <td className="px-5 py-3">
                                                            <div className="flex items-center gap-2">
                                                                <div
                                                                    className="w-24 shrink-0 overflow-hidden rounded-full bg-slate-100"
                                                                    style={{ height: "6px" }}
                                                                >
                                                                    <div
                                                                        className="h-full rounded-full bg-clinic-blue"
                                                                        style={{
                                                                            width: `${Math.min(
                                                                                100,
                                                                                service.share
                                                                            )}%`,
                                                                        }}
                                                                    />
                                                                </div>
                                                                <span className="text-[12px] text-slate-500">
                                                                    {service.share}%
                                                                </span>
                                                            </div>
                                                        </td>
                                                    </tr>
                                                ))
                                            )}
                                        </tbody>
                                        {services.rows.length > 0 && (
                                            <tfoot>
                                                <tr className="border-t border-clinic-line bg-slate-50/70 text-[13px]">
                                                    <td className="px-5 py-3 font-semibold text-clinic-ink">
                                                        Total
                                                    </td>
                                                    <td className="px-5 py-3 text-center font-semibold text-clinic-ink">
                                                        {services.total_availed}
                                                    </td>
                                                    <td className="px-5 py-3 text-right font-bold text-clinic-ink">
                                                        {peso(services.total_revenue)}
                                                    </td>
                                                    <td className="px-5 py-3 text-[12px] text-slate-500">
                                                        100%
                                                    </td>
                                                </tr>
                                            </tfoot>
                                        )}
                                    </table>
                                </div>
                            </div>
                        </div>
                    </section>

                    {/* Patients */}
                    <section className="report-card overflow-hidden rounded-2xl border border-clinic-line bg-white shadow-sm">
                        <SectionHeading
                            icon={Users}
                            title="Patient Report"
                            description="Registration totals plus new and returning patients."
                            aside={
                                <span className="inline-flex w-fit items-center gap-2 rounded-full bg-slate-100 px-3 py-1 text-[12px] font-semibold text-slate-600">
                                    {patients.registered_in_period} registered this period
                                </span>
                            }
                        />
                        <div className="grid gap-4 p-6 sm:grid-cols-2 xl:grid-cols-4">
                            <StatCard
                                label="Total registered"
                                value={patients.total_registered}
                                hint="All patient records"
                                icon={Users}
                                tone="navy"
                            />
                            <StatCard
                                label="New patients"
                                value={patients.new}
                                hint="First-ever visit in this period"
                                icon={UserPlus}
                                tone="green"
                            />
                            <StatCard
                                label="Returning patients"
                                value={patients.returning}
                                hint="Had a visit before this period"
                                icon={UserCheck}
                                tone="blue"
                            />
                            <StatCard
                                label="Active in period"
                                value={patients.active}
                                hint="Distinct patients with a visit"
                                icon={Activity}
                                tone="amber"
                            />
                        </div>
                    </section>
                </div>

                <p className="mt-6 text-[12px] text-slate-400 print:mt-4">
                    Generated on {report.generated_at}. Revenue excludes cancelled
                    appointments and voided bills.
                </p>
            </div>
        </ClinicLayout>
    );
}
