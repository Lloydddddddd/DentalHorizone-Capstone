import { Head, Link, router } from '@inertiajs/react';

const peso = (value) =>
    `₱${Number(value || 0).toLocaleString(undefined, { minimumFractionDigits: 2 })}`;

const statusStyles = {
    completed: 'bg-emerald-50 text-emerald-700',
    confirmed: 'bg-sky-50 text-sky-700',
    pending: 'bg-amber-50 text-amber-700',
    rescheduled: 'bg-violet-50 text-violet-700',
    missed: 'bg-orange-50 text-orange-700',
    cancelled: 'bg-red-50 text-red-700',
    canceled: 'bg-red-50 text-red-700',
    paid: 'bg-emerald-50 text-emerald-700',
    partial: 'bg-amber-50 text-amber-700',
    unpaid: 'bg-slate-100 text-slate-600',
};

function Pill({ value }) {
    const label = value ? value.charAt(0).toUpperCase() + value.slice(1) : '—';
    return (
        <span className={`inline-flex rounded-full px-2.5 py-0.5 text-[12px] font-semibold ${statusStyles[value] || 'bg-slate-100 text-slate-600'}`}>
            {label}
        </span>
    );
}

export default function Dashboard({ patient, appointments = [], bills = [], outstandingBalance = 0 }) {
    return (
        <div className="min-h-screen bg-slate-50">
            <Head title="Patient portal" />
            <header className="border-b border-clinic-line bg-white">
                <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-4 sm:px-6">
                    <div>
                        <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-clinic-accent">
                            Patient portal
                        </p>
                        <p className="text-[16px] font-semibold text-clinic-ink">{patient.name}</p>
                    </div>
                    <div className="flex items-center gap-2">
                        <Link
                            href={route('patient.profile.edit')}
                            className="rounded-lg border border-clinic-line px-3 py-2 text-[13px] font-semibold text-slate-600 transition hover:bg-slate-50"
                        >
                            Profile
                        </Link>
                        <Link
                            href={route('patient.book.create')}
                            className="rounded-lg bg-clinic-navy px-3 py-2 text-[13px] font-semibold text-white transition hover:bg-clinic-navy-soft"
                        >
                            Book appointment
                        </Link>
                        <button
                            type="button"
                            onClick={() => router.post(route('patient.logout'))}
                            className="rounded-lg border border-clinic-line px-3 py-2 text-[13px] font-semibold text-slate-600 transition hover:bg-slate-50"
                        >
                            Sign out
                        </button>
                    </div>
                </div>
            </header>

            <main className="mx-auto max-w-5xl space-y-8 px-4 py-8 sm:px-6">
                <section className="rounded-2xl border border-clinic-line bg-white p-6">
                    <p className="text-[12px] font-semibold uppercase tracking-[0.18em] text-slate-400">
                        Outstanding balance
                    </p>
                    <p className="mt-1 text-[2rem] font-semibold text-clinic-ink">{peso(outstandingBalance)}</p>
                    <p className="mt-1 text-[13px] text-slate-500">
                        Cancelled appointments are excluded. Receipts unlock once a bill is fully paid.
                    </p>
                </section>

                <section>
                    <h2 className="text-[1.25rem] font-semibold text-clinic-ink">Appointments</h2>
                    {appointments.length === 0 ? (
                        <p className="mt-3 rounded-2xl border border-dashed border-clinic-line bg-white p-6 text-[14px] text-slate-500">
                            No appointments yet.
                        </p>
                    ) : (
                        <div className="mt-3 space-y-3">
                            {appointments.map((appointment) => (
                                <article key={appointment.id} className="rounded-2xl border border-clinic-line bg-white p-5">
                                    <div className="flex flex-wrap items-start justify-between gap-3">
                                        <div>
                                            <p className="font-semibold text-clinic-ink">
                                                {appointment.services.map((s) => s.name).join(', ') || 'Appointment'}
                                            </p>
                                            <p className="mt-0.5 text-[13px] text-slate-500">
                                                {appointment.schedule || 'Date to be confirmed'}
                                                {appointment.complaint ? ` · ${appointment.complaint}` : ''}
                                            </p>
                                        </div>
                                        <Pill value={appointment.status} />
                                    </div>
                                    {appointment.services.length > 0 && (
                                        <p className="mt-3 text-[13px] text-slate-500">
                                            Services availed:{' '}
                                            {appointment.services
                                                .map((s) => (s.teeth?.length ? `${s.name} (tooth ${s.teeth.join(', ')})` : s.name))
                                                .join(', ')}
                                        </p>
                                    )}
                                </article>
                            ))}
                        </div>
                    )}
                </section>

                <section>
                    <h2 className="text-[1.25rem] font-semibold text-clinic-ink">Bills &amp; payment history</h2>
                    {bills.length === 0 ? (
                        <p className="mt-3 rounded-2xl border border-dashed border-clinic-line bg-white p-6 text-[14px] text-slate-500">
                            No bills yet.
                        </p>
                    ) : (
                        <div className="mt-3 space-y-3">
                            {bills.map((bill) => (
                                <article key={bill.id} className="rounded-2xl border border-clinic-line bg-white p-5">
                                    <div className="flex flex-wrap items-start justify-between gap-3">
                                        <div>
                                            <p className="font-semibold text-clinic-ink">
                                                Bill #{String(bill.id).padStart(6, '0')}
                                            </p>
                                            <p className="mt-0.5 text-[13px] text-slate-500">
                                                {bill.billing_date}
                                                {bill.is_cancelled ? ' · Cancelled appointment — bill voided' : ''}
                                            </p>
                                        </div>
                                        <Pill value={bill.is_cancelled ? 'cancelled' : bill.payment_status} />
                                    </div>

                                    <dl className="mt-4 grid grid-cols-2 gap-3 text-[13.5px] sm:grid-cols-4">
                                        <div>
                                            <dt className="text-slate-400">Total</dt>
                                            <dd className="font-semibold text-clinic-ink">{peso(bill.total_amount)}</dd>
                                        </div>
                                        <div>
                                            <dt className="text-slate-400">Paid</dt>
                                            <dd className="font-semibold text-clinic-ink">{peso(bill.amount_paid)}</dd>
                                        </div>
                                        <div>
                                            <dt className="text-slate-400">Balance</dt>
                                            <dd className="font-semibold text-clinic-ink">
                                                {bill.is_cancelled ? 'Voided' : peso(bill.balance)}
                                            </dd>
                                        </div>
                                        <div>
                                            <dt className="text-slate-400">Items</dt>
                                            <dd className="text-slate-600">
                                                {bill.items.map((item) => item.name).join(', ') || '—'}
                                            </dd>
                                        </div>
                                    </dl>

                                    {bill.payments.length > 0 && (
                                        <ul className="mt-4 divide-y divide-clinic-line border-t border-clinic-line">
                                            {bill.payments.map((payment) => (
                                                <li key={payment.id} className="flex items-center justify-between py-2.5 text-[13.5px]">
                                                    <span className="text-slate-500">
                                                        {payment.date} · {payment.method}
                                                        {bill.is_cancelled ? ' · Cancelled appointment' : ''}
                                                    </span>
                                                    <span className="flex items-center gap-3">
                                                        <span className="font-semibold text-clinic-ink">{peso(payment.amount)}</span>
                                                        {bill.payment_status === 'paid' && !bill.is_cancelled &&
                                                            payment.id === Math.max(...bill.payments.map((p) => Number(p.id))) && (
                                                            <a
                                                                href={route('patient.receipt', [bill.id, payment.id])}
                                                                target="_blank"
                                                                rel="noreferrer"
                                                                className="rounded-lg border border-clinic-line px-2.5 py-1 text-[12px] font-semibold text-clinic-navy transition hover:bg-slate-50"
                                                            >
                                                                Print receipt
                                                            </a>
                                                        )}
                                                    </span>
                                                </li>
                                            ))}
                                        </ul>
                                    )}

                                    {!bill.is_cancelled && bill.payment_status !== 'paid' && (
                                        <p className="mt-3 text-[12.5px] text-slate-400">
                                            Receipts become available once this bill is fully paid.
                                        </p>
                                    )}
                                    {bill.is_cancelled && (
                                        <p className="mt-3 text-[12.5px] text-slate-400">
                                            Receipts are not issued for a cancelled appointment.
                                        </p>
                                    )}
                                </article>
                            ))}
                        </div>
                    )}
                </section>
            </main>
        </div>
    );
}
