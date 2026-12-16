<?php

namespace App\Http\Controllers\PatientPortal;

use App\Http\Controllers\Controller;
use App\Models\Patient;
use App\Services\PatientAccountMailer;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Password;
use Illuminate\Validation\Rules\Password as PasswordRule;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;

class AuthController extends Controller
{
    public function logout(Request $request)
    {
        Auth::guard('patient')->logout();
        // Regenerate the token only: invalidating the whole session would
        // also sign out any staff session sharing this browser.
        $request->session()->regenerateToken();

        return redirect()->route('login');
    }

    public function showForgotPassword()
    {
        return Inertia::render('PatientPortal/ForgotPassword');
    }

    public function sendForgotPassword(Request $request, PatientAccountMailer $mailer)
    {
        $request->validate([
            'email' => ['required', 'email', 'max:150'],
        ]);

        $patient = Patient::findByEmail($request->input('email'));

        if ($patient) {
            $mailer->sendSetPasswordLink($patient);
        }

        return back()->with('status', 'If an account exists for that email, a set-password link has been sent.');
    }

    public function showResetPassword(Request $request, string $token)
    {
        return Inertia::render('PatientPortal/ResetPassword', [
            'token' => $token,
            'email' => $request->query('email', ''),
        ]);
    }

    public function resetPassword(Request $request)
    {
        $request->validate([
            'token' => ['required', 'string'],
            'email' => ['required', 'email', 'max:150'],
            'password' => ['required', 'confirmed', PasswordRule::defaults()],
        ]);

        $email = Patient::normalizeEmail($request->input('email')) ?? '';

        $patient = null;

        $status = Password::broker('patients')->reset(
            [
                'email' => $email,
                'token' => $request->input('token'),
                'password' => $request->input('password'),
                'password_confirmation' => $request->input('password_confirmation'),
            ],
            function (Patient $user, string $password) use (&$patient) {
                $patient = $user;
                $user->forceFill(['password' => $password])->save();
            }
        );

        if ($status !== Password::PASSWORD_RESET || ! $patient) {
            throw ValidationException::withMessages([
                'token' => 'This password link is invalid or has expired. Please request a new one.',
            ]);
        }

        return redirect()->route('login')
            ->with('status', 'Your password has been set. Please sign in.');
    }
}
