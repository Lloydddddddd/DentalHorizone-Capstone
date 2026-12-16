<?php

namespace App\Http\Controllers\PatientPortal;

use App\Http\Controllers\Controller;
use App\Models\Patient;
use App\Notifications\PatientEmailChangeNotification;
use Illuminate\Http\Request;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Throwable;

class ProfileController extends Controller
{
    public function edit(Request $request)
    {
        $patient = $request->user('patient');

        return Inertia::render('PatientPortal/Profile', [
            'patient' => [
                'name' => $patient->patient_name,
                'age' => $patient->age,
                'email' => $patient->email,
                'phone' => $patient->telephone,
                'address' => $patient->address,
                'occupation' => $patient->occupation,
                'pendingEmail' => $patient->pending_email,
            ],
        ]);
    }

    public function update(Request $request)
    {
        $patient = $request->user('patient');

        $data = $request->validate([
            'telephone' => ['nullable', 'string', 'max:50'],
            'address' => ['nullable', 'string', 'max:200'],
            'occupation' => ['nullable', 'string', 'max:100'],
            'email' => ['nullable', 'email', 'max:150'],
        ]);

        $patient->fill([
            'telephone' => $data['telephone'] ?? $patient->telephone,
            'address' => $data['address'] ?? $patient->address,
            'occupation' => $data['occupation'] ?? $patient->occupation,
        ]);

        $newEmail = Patient::normalizeEmail($data['email'] ?? null);

        if ($newEmail !== null && $newEmail !== $patient->email) {
            $existing = Patient::findByEmail($newEmail);

            if ($existing && $existing->id !== $patient->id) {
                throw ValidationException::withMessages([
                    'email' => 'This email is already registered to another patient.',
                ]);
            }

            $token = Str::random(48);

            $patient->forceFill([
                'pending_email' => $newEmail,
                'pending_email_token' => hash('sha256', $token),
                'pending_email_expires_at' => now()->addMinutes(60),
            ]);

            $patient->save();

            try {
                $patient->notify(new PatientEmailChangeNotification($token, $newEmail));
            } catch (Throwable $exception) {
                report($exception);
            }

            return redirect()->route('patient.profile.edit')
                ->with('status', 'We sent a verification link to your new email address. Your sign-in email changes once you confirm it.');
        }

        $patient->save();

        return redirect()->route('patient.profile.edit')
            ->with('success', 'Profile updated.');
    }

    public function verifyEmail(Request $request, string $token)
    {
        // The emailed token alone authorizes completion (like a password
        // reset link), so the link also works signed-out / on another device.
        $patient = Patient::where('pending_email_token', hash('sha256', $token))->first();

        $matches = $patient !== null
            && $patient->pending_email_expires_at !== null
            && $patient->pending_email_expires_at->isFuture();

        if (! $matches) {
            return redirect()->back(302, [], route('login'))
                ->withErrors(['token' => 'This verification link is invalid or has expired. Please request a new one.']);
        }

        $existing = Patient::findByEmail($patient->pending_email);

        if ($existing && $existing->id !== $patient->id) {
            return redirect()->back(302, [], route('login'))
                ->withErrors(['email' => 'This email is already registered to another patient.']);
        }

        $patient->forceFill([
            'email' => $patient->pending_email,
            'pending_email' => null,
            'pending_email_token' => null,
            'pending_email_expires_at' => null,
        ])->save();

        if ($request->user('patient')?->id === $patient->id) {
            return redirect()->route('patient.profile.edit')
                ->with('success', 'Your sign-in email has been updated.');
        }

        return redirect()->route('login')
            ->with('status', 'Your sign-in email has been updated. Please sign in with your new email.');
    }
}
