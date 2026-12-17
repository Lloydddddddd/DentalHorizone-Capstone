<?php

namespace App\Http\Controllers\Auth;

use App\Http\Controllers\Controller;
use App\Http\Requests\Auth\LoginRequest;
use App\Models\Patient;
use App\Services\AuditLogger;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Route;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;

class AuthenticatedSessionController extends Controller
{
    /**
     * Display the login view.
     */
    public function create(): Response
    {
        return Inertia::render('Auth/Login', [
            'canResetPassword' => Route::has('password.request'),
            'status' => session('status'),
        ]);
    }

    /**
     * Handle an incoming authentication request.
     */
    public function store(LoginRequest $request): RedirectResponse
    {
        try {
            $request->authenticate();
        } catch (ValidationException $exception) {
            // Centralized login fallback: patient credentials entered on the
            // staff form sign into the patient portal instead of failing.
            // Guards and account stores remain separate (ADR 0001).
            $email = Patient::normalizeEmail((string) $request->input('email', ''));

            if ($email !== null && Auth::guard('patient')->attempt([
                'email' => $email,
                'password' => (string) $request->input('password', ''),
            ], $request->boolean('remember'))) {
                $request->session()->regenerate();

                return redirect()->route('patient.dashboard');
            }

            throw $exception;
        }

        $request->session()->regenerate();

        $user = $request->user();

        if ($user) {
            AuditLogger::record(
                'login',
                'user',
                $user->id,
                'Signed in to the clinic workspace.'
            );
        }

        return redirect()->intended('/dashboard'); // send to Dashboard after login
    }

    /**
     * Destroy an authenticated session.
     */
    public function destroy(Request $request): RedirectResponse
    {
        $user = $request->user();

        if ($user) {
            AuditLogger::record(
                'logout',
                'user',
                $user->id,
                'Signed out of the clinic workspace.'
            );
        }

        Auth::guard('web')->logout();

        $request->session()->invalidate();

        $request->session()->regenerateToken();

        return redirect('/');
    }
}
