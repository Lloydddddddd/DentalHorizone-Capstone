import InputError from '@/Components/InputError';
import InputLabel from '@/Components/InputLabel';
import TextInput from '@/Components/TextInput';
import GuestLayout from '@/Layouts/GuestLayout';
import { Head, useForm } from '@inertiajs/react';

export default function ResetPassword({ token, email }) {
    const { data, setData, post, processing, errors, reset } = useForm({
        token: token,
        email: email || '',
        password: '',
        password_confirmation: '',
    });

    const submit = (e) => {
        e.preventDefault();
        post(route('patient.password.update'), {
            onFinish: () => reset('password', 'password_confirmation'),
        });
    };

    return (
        <GuestLayout>
            <Head title="Set your password" />
            <div className="flex min-h-screen items-center justify-center bg-clinic-navy px-4 py-10">
                <div className="w-full max-w-[440px] rounded-[24px] bg-white p-8 shadow-xl sm:p-10">
                    <p className="text-[12px] font-semibold uppercase tracking-[0.18em] text-clinic-accent">
                        Patient portal
                    </p>
                    <h1 className="mt-2 text-[1.8rem] font-semibold leading-tight tracking-[-0.02em] text-clinic-ink">
                        Set your password
                    </h1>
                    <p className="mt-2 text-[14px] text-slate-500">
                        Choose a password for your patient portal account.
                    </p>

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
                                required
                                onChange={(e) => setData('email', e.target.value)}
                            />
                            <InputError message={errors.email} className="mt-2" />
                        </div>

                        <div>
                            <InputLabel htmlFor="password" value="New password" />
                            <TextInput
                                id="password"
                                type="password"
                                name="password"
                                variant="clinic"
                                className="mt-2"
                                value={data.password}
                                autoComplete="new-password"
                                isFocused
                                required
                                onChange={(e) => setData('password', e.target.value)}
                            />
                            <InputError message={errors.password} className="mt-2" />
                        </div>

                        <div>
                            <InputLabel htmlFor="password_confirmation" value="Confirm password" />
                            <TextInput
                                id="password_confirmation"
                                type="password"
                                name="password_confirmation"
                                variant="clinic"
                                className="mt-2"
                                value={data.password_confirmation}
                                autoComplete="new-password"
                                required
                                onChange={(e) => setData('password_confirmation', e.target.value)}
                            />
                            <InputError message={errors.password_confirmation} className="mt-2" />
                        </div>

                        <InputError message={errors.token} />

                        {errors.token && (
                            <p className="text-[13px] text-slate-500">
                                This link can only be used once and expires after 60 minutes.{' '}
                                <a href={route('patient.password.request')} className="font-semibold text-clinic-blue hover:text-clinic-navy">
                                    Request a new set-password link
                                </a>
                            </p>
                        )}

                        <button
                            type="submit"
                            disabled={processing}
                            className="w-full rounded-xl bg-clinic-navy px-4 py-3.5 text-[15px] font-semibold text-white transition hover:bg-clinic-navy-soft disabled:opacity-60"
                        >
                            {processing ? 'Saving…' : 'Set password and sign in'}
                        </button>
                    </form>
                </div>
            </div>
        </GuestLayout>
    );
}
