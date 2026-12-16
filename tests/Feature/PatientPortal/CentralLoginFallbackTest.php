<?php

namespace Tests\Feature\PatientPortal;

use App\Models\Patient;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class CentralLoginFallbackTest extends TestCase
{
    use RefreshDatabase;

    private function activatedPatient(): Patient
    {
        $patient = Patient::create([
            'patient_name' => 'Kass',
            'email' => 'kass@example.com',
            'telephone' => '09171234567',
            'age' => 25,
            'occupation' => 'Student',
            'address' => 'Manila',
        ]);
        $patient->forceFill(['password' => 'patient-password-1'])->save();

        return $patient;
    }

    public function test_patient_credentials_on_the_staff_login_page_sign_in_to_the_patient_portal(): void
    {
        $patient = $this->activatedPatient();

        $this->post('/login', [
            'email' => 'kass@example.com',
            'password' => 'patient-password-1',
        ])->assertRedirect(route('patient.dashboard'));

        $this->assertAuthenticatedAs($patient, 'patient');
        $this->assertGuest('web');
    }

    public function test_staff_credentials_on_the_staff_login_page_still_sign_in_as_staff(): void
    {
        User::factory()->create([
            'username' => 'clinic_staff',
            'email' => 'staff@example.com',
            'password' => 'staff-password-1',
        ]);

        $this->post('/login', [
            'email' => 'staff@example.com',
            'password' => 'staff-password-1',
        ]);

        $this->assertAuthenticated('web');
        $this->assertGuest('patient');
    }

    public function test_wrong_credentials_on_the_staff_login_page_still_fail(): void
    {
        $this->activatedPatient();

        $this->post('/login', [
            'email' => 'kass@example.com',
            'password' => 'wrong-password',
        ])->assertSessionHasErrors('email');

        $this->assertGuest('patient');
        $this->assertGuest('web');
    }
}
