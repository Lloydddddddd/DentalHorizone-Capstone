<?php

namespace App\Services;

use App\Models\Patient;
use App\Notifications\PatientSetPasswordNotification;
use Illuminate\Support\Facades\Password;
use Throwable;

/**
 * Sends the unified set-password email (first-time activation and password
 * reset share one flow). Mail failures must never break the clinic action
 * that triggered the email, so they are reported and swallowed.
 */
class PatientAccountMailer
{
    public function sendSetPasswordLink(Patient $patient): bool
    {
        if (! $patient->email) {
            return false;
        }

        try {
            $token = Password::broker('patients')->createToken($patient);

            $patient->notify(new PatientSetPasswordNotification($token, $patient->email));

            return true;
        } catch (Throwable $exception) {
            report($exception);

            return false;
        }
    }
}
