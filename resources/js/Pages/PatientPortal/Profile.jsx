import InputError from '@/Components/InputError';
import InputLabel from '@/Components/InputLabel';
import TextInput from '@/Components/TextInput';
import { Head, Link, useForm, usePage } from '@inertiajs/react';

export default function Profile({ patient }) {
    const page = usePage();
    const status = page.props.status || page.props.flash?.status;
    const success = page.props.flash?.success || page.props.success;

    const { data, setData, patch, processing, errors } = useForm({
        telephone: patient.phone || '',
        address: patient.address || '',
        occupation: patient.occupation || '',
        email: patient.email,
    });

    const submit = (e) => {
        e.preventDefault();
        patch(route('patient.profile.update'));
    };

    return (
        <div className="min-h-screen bg-slate-50">
            <Head title="Your profile" />
            <header className="border-b border-clinic-line bg-white">
                <div className="mx-auto flex max-w-3xl items-center justify-between px-4 py-4 sm:px-6">
                    <div>
                        <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-clinic-accent">
                            Patient portal
                        </p>
                        <p className="text-[16px] font-semibold text-clinic-ink">Your profile</p>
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
                {status && (
                    <div className="mb-5 rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-[13.5px] text-sky-800">
                        {status}
                    </div>
                )}
                {success && (
                    <div className="mb-5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-[13.5px] text-emerald-700">
                        {success}
                    </div>
                )}
                {patient.pendingEmail && (
                    <div className="mb-5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-[13.5px] text-amber-800">
                        A verification link was sent to {patient.pendingEmail}. Your sign-in email
                        changes once you confirm it.
                    </div>
                )}

                <form onSubmit={submit} className="space-y-5 rounded-2xl border border-clinic-line bg-white p-6">
                    <div className="grid gap-5 sm:grid-cols-2">
                        <div>
                            <InputLabel value="Full name (clinic record)" />
                            <p className="mt-2 rounded-xl bg-slate-50 px-4 py-3 text-[14px] text-slate-600">
                                {patient.name}
                            </p>
                        </div>
                        <div>
                            <InputLabel value="Age (clinic record)" />
                            <p className="mt-2 rounded-xl bg-slate-50 px-4 py-3 text-[14px] text-slate-600">
                                {patient.age ?? '—'}
                            </p>
                        </div>
                    </div>
                    <p className="text-[12.5px] text-slate-400">
                        Name and age stay as recorded by the clinic. Ask staff to correct them.
                    </p>

                    <div>
                        <InputLabel htmlFor="telephone" value="Phone number" />
                        <TextInput
                            id="telephone"
                            type="text"
                            name="telephone"
                            variant="clinic"
                            className="mt-2"
                            value={data.telephone}
                            onChange={(e) => setData('telephone', e.target.value)}
                        />
                        <InputError message={errors.telephone} className="mt-2" />
                    </div>

                    <div>
                        <InputLabel htmlFor="address" value="Address" />
                        <TextInput
                            id="address"
                            type="text"
                            name="address"
                            variant="clinic"
                            className="mt-2"
                            value={data.address}
                            onChange={(e) => setData('address', e.target.value)}
                        />
                        <InputError message={errors.address} className="mt-2" />
                    </div>

                    <div>
                        <InputLabel htmlFor="occupation" value="Occupation" />
                        <TextInput
                            id="occupation"
                            type="text"
                            name="occupation"
                            variant="clinic"
                            className="mt-2"
                            value={data.occupation}
                            onChange={(e) => setData('occupation', e.target.value)}
                        />
                        <InputError message={errors.occupation} className="mt-2" />
                    </div>

                    <div>
                        <InputLabel htmlFor="email" value="Sign-in email" />
                        <TextInput
                            id="email"
                            type="email"
                            name="email"
                            variant="clinic"
                            className="mt-2"
                            value={data.email}
                            autoComplete="username"
                            onChange={(e) => setData('email', e.target.value)}
                        />
                        <InputError message={errors.email} className="mt-2" />
                        <InputError message={errors.token} className="mt-2" />
                        <p className="mt-2 text-[12.5px] text-slate-400">
                            Changing this sends a verification link to the new address. You keep
                            signing in with the current email until you confirm.
                        </p>
                    </div>

                    <button
                        type="submit"
                        disabled={processing}
                        className="w-full rounded-xl bg-clinic-navy px-4 py-3.5 text-[15px] font-semibold text-white transition hover:bg-clinic-navy-soft disabled:opacity-60"
                    >
                        {processing ? 'Saving…' : 'Save profile'}
                    </button>
                </form>
            </main>
        </div>
    );
}
