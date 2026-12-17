import InputError from '@/Components/InputError';
import InputLabel from '@/Components/InputLabel';
import TextInput from '@/Components/TextInput';
import GuestLayout from '@/Layouts/GuestLayout';
import { Head, Link, useForm } from '@inertiajs/react';

export default function ForgotPassword({ status }) {
    const { data, setData, post, processing, errors } = useForm({
        email: '',
    });

    const submit = (e) => {
        e.preventDefault();
        post(route('patient.password.email'));
    };

    return (
        <GuestLayout>
            <Head title="Forgot password" />
            <div className="flex min-h-screen items-center justify-center bg-clinic-navy px-4 py-10">
                <div className="w-full max-w-[440px] rounded-[24px] bg-white p-8 shadow-xl sm:p-10">
                    <p className="text-[12px] font-semibold uppercase tracking-[0.18em] text-clinic-accent">
                        Patient portal
                    </p>
                    <h1 className="mt-2 text-[1.8rem] font-semibold leading-tight tracking-[-0.02em] text-clinic-ink">
                        Set your password
                    </h1>
                    <p className="mt-2 text-[14px] text-slate-500">
                        Enter the email on your patient record and we will email you a secure
                        link to set your password. The same link activates new accounts.
                    </p>

                    {status && (
                        <div className="mt-5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-[13.5px] text-emerald-700">
                            {status}
                        </div>
                    )}

                    <form onSubmit={submit} className="mt-6 space-y-5">
                        <div>
                            <InputLabel htmlFor="email" value="Email address" />
                            <TextInput
                                id="email"
                                type="email"
                                name="email"
                                variant="clinic"
                                className="mt-2"
                                value={data.email}
                                autoComplete="username"
                                isFocused
                                required
                                onChange={(e) => setData('email', e.target.value)}
                            />
                            <InputError message={errors.email} className="mt-2" />
                        </div>

                        <button
                            type="submit"
                            disabled={processing}
                            className="w-full rounded-xl bg-clinic-navy px-4 py-3.5 text-[15px] font-semibold text-white transition hover:bg-clinic-navy-soft disabled:opacity-60"
                        >
                            {processing ? 'Sending…' : 'Email me a set-password link'}
                        </button>
                    </form>

                    <p className="mt-6 text-center text-[13.5px] text-slate-500">
                        <Link href={route('login')} className="font-semibold text-clinic-blue hover:text-clinic-navy">
                            Back to sign in
                        </Link>
                    </p>
                </div>
            </div>
        </GuestLayout>
    );
}
