import InputError from '@/Components/InputError';
import InputLabel from '@/Components/InputLabel';
import TextInput from '@/Components/TextInput';
import { Head, Link, useForm, usePage } from '@inertiajs/react';

export default function Book({ patient, services = [] }) {
    const page = usePage();
    const success = page.props.flash?.success || page.props.success;

    const { data, setData, post, processing, errors, reset } = useForm({
        next_appointment: '',
        services: [],
        complaint: '',
        note: '',
    });

    const toggleService = (id) => {
        setData(
            'services',
            data.services.includes(id)
                ? data.services.filter((s) => s !== id)
                : [...data.services, id]
        );
    };

    const submit = (e) => {
        e.preventDefault();
        post(route('patient.book.store'), {
            onSuccess: () => reset('services'),
        });
    };

    return (
        <div className="min-h-screen bg-slate-50">
            <Head title="Book an appointment" />
            <header className="border-b border-clinic-line bg-white">
                <div className="mx-auto flex max-w-3xl items-center justify-between px-4 py-4 sm:px-6">
                    <div>
                        <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-clinic-accent">
                            Patient portal
                        </p>
                        <p className="text-[16px] font-semibold text-clinic-ink">Book an appointment</p>
                    </div>
                    <Link
                        href={route('patient.dashboard')}
                        className="rounded-lg border border-clinic-line px-3 py-2 text-[13px] font-semibold text-slate-600 transition hover:bg-slate-50"
                    >
                        Back to my records
                    </Link>
                </div>
            </header>

            <main className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
                {success && (
                    <div className="mb-5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-[13.5px] text-emerald-700">
                        {success}
                    </div>
                )}

                <form onSubmit={submit} className="space-y-6 rounded-2xl border border-clinic-line bg-white p-6">
                    <p className="text-[13.5px] text-slate-500">
                        Booking for <span className="font-semibold text-clinic-ink">{patient.name}</span> ({patient.email}).
                        To cancel or reschedule an existing appointment, please contact the clinic.
                    </p>

                    <div>
                        <InputLabel htmlFor="next_appointment" value="Date and time" />
                        <TextInput
                            id="next_appointment"
                            type="datetime-local"
                            name="next_appointment"
                            variant="clinic"
                            className="mt-2"
                            value={data.next_appointment}
                            required
                            onChange={(e) => setData('next_appointment', e.target.value)}
                        />
                        <InputError message={errors.next_appointment} className="mt-2" />
                    </div>

                    <div>
                        <InputLabel value="Services" />
                        <div className="mt-2 space-y-2">
                            {services.map((service) => (
                                <label
                                    key={service.id}
                                    className="flex cursor-pointer items-center justify-between rounded-xl border border-clinic-line px-4 py-3 text-[14px] text-slate-700 transition hover:bg-slate-50"
                                >
                                    <span className="flex items-center gap-3">
                                        <input
                                            type="checkbox"
                                            checked={data.services.includes(service.id)}
                                            onChange={() => toggleService(service.id)}
                                            className="h-4 w-4 rounded border-clinic-line text-clinic-navy focus:ring-clinic-blue/30"
                                        />
                                        {service.name}
                                    </span>
                                    <span className="text-slate-400">
                                        ₱{Number(service.price).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                                    </span>
                                </label>
                            ))}
                        </div>
                        <InputError message={errors.services} className="mt-2" />
                    </div>

                    <div>
                        <InputLabel htmlFor="complaint" value="Reason for visit (optional)" />
                        <TextInput
                            id="complaint"
                            type="text"
                            name="complaint"
                            variant="clinic"
                            className="mt-2"
                            value={data.complaint}
                            maxLength={200}
                            onChange={(e) => setData('complaint', e.target.value)}
                        />
                        <InputError message={errors.complaint} className="mt-2" />
                    </div>

                    <button
                        type="submit"
                        disabled={processing}
                        className="w-full rounded-xl bg-clinic-navy px-4 py-3.5 text-[15px] font-semibold text-white transition hover:bg-clinic-navy-soft disabled:opacity-60"
                    >
                        {processing ? 'Booking…' : 'Book appointment'}
                    </button>
                </form>
            </main>
        </div>
    );
}
