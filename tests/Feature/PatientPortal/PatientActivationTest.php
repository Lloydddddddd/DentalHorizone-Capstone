<?php

namespace Tests\Feature\PatientPortal;

use App\Models\DentistAvailability;
use App\Models\Patient;
use App\Models\Service;
use App\Models\User;
use App\Notifications\PatientSetPasswordNotification;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Notification;
use Tests\TestCase;

class PatientActivationTest extends TestCase
{
    use RefreshDatabase;

    private function bookableDay(): void
    {
        DentistAvailability::create([
            'available_date' => now()->addDay()->toDateString(),
            'max_slots' => 10,
            'start_time' => '09:00',
            'end_time' => '17:00',
            'is_closed' => false,
        ]);
    }

    private function service(): Service
    {
        return Service::create([
            'name' => 'Dental Cleaning',
            'description' => 'Routine cleaning',
            'price' => 1500,
            'duration' => 30,
            'pricing_type' => Service::PRICING_FIXED,
        ]);
    }

    private function bookOnline(string $email = 'maria@example.com'): Patient
    {
        $this->bookableDay();

        $this->post('/appointments/public-store', [
            'patient_name' => 'Maria Santos',
            'email' => $email,
            'telephone' => '09171234567',
            'age' => 34,
            'occupation' => 'Teacher',
            'address' => 'Quezon City',
            'next_appointment' => now()->addDay()->setTime(10, 0)->format('Y-m-d\TH:i'),
            'services' => [$this->service()->id],
            'complaint' => 'Cleaning',
            'note' => null,
        ])->assertRedirect();

        return Patient::where('email', $email)->firstOrFail();
    }

    private function sentTokenFor(Patient $patient): string
    {
        $notification = Notification::sent($patient, PatientSetPasswordNotification::class)->first();
        $this->assertNotNull($notification, 'Expected a set-password notification to be sent.');

        return $notification->token;
    }

    public function test_online_booking_sends_activation_link_and_patient_sets_first_password_then_signs_in(): void
    {
        Notification::fake();

        $patient = $this->bookOnline();

        // Dormant: no password yet, and signing in must fail.
        $this->assertNull($patient->password);
        Notification::assertSentTo($patient, PatientSetPasswordNotification::class);

        $this->post('/login', [
            'email' => 'maria@example.com',
            'password' => 'whatever-pass',
        ])->assertSessionHasErrors('email');
        $this->assertGuest('patient');

        $token = $this->sentTokenFor($patient);

        $this->get("/patient/reset-password/{$token}?email={$patient->email}")
            ->assertOk()
            ->assertInertia(fn ($page) => $page
                ->component('PatientPortal/ResetPassword')
                ->where('token', $token)
                ->where('email', $patient->email));

        $this->post('/patient/reset-password', [
            'token' => $token,
            'email' => $patient->email,
            'password' => 'new-password-123',
            'password_confirmation' => 'new-password-123',
        ])->assertRedirect(route('login'));

        // Setting a password does not sign the patient in automatically.
        $this->assertGuest('patient');
        $this->assertNotNull($patient->fresh()->password);

        $this->post('/login', [
            'email' => 'maria@example.com',
            'password' => 'new-password-123',
        ])->assertRedirect(route('patient.dashboard'));

        $this->assertAuthenticatedAs($patient, 'patient');
    }

    public function test_an_invalid_or_expired_token_cannot_set_a_password(): void
    {
        Notification::fake();

        $patient = $this->bookOnline();

        $this->post('/patient/reset-password', [
            'token' => 'not-a-real-token',
            'email' => $patient->email,
            'password' => 'new-password-123',
            'password_confirmation' => 'new-password-123',
        ])->assertSessionHasErrors('token');

        $this->assertNull($patient->fresh()->password);
        $this->assertGuest('patient');
    }

    public function test_forgot_password_reissues_the_same_set_password_link(): void
    {
        Notification::fake();

        $patient = $this->bookOnline();
        Notification::fake();
        $patient->forceFill(['password' => null])->save();

        $this->post('/patient/forgot-password', ['email' => $patient->email])
            ->assertRedirect()
            ->assertSessionHasNoErrors();

        $token = $this->sentTokenFor($patient);

        $this->post('/patient/reset-password', [
            'token' => $token,
            'email' => $patient->email,
            'password' => 'recovered-password-1',
            'password_confirmation' => 'recovered-password-1',
        ])->assertRedirect(route('login'));

        $this->assertGuest('patient');
        $this->assertNotNull($patient->fresh()->password);
    }

    public function test_an_expired_token_cannot_set_a_password(): void
    {
        Notification::fake();

        $patient = $this->bookOnline();
        $token = $this->sentTokenFor($patient);

        DB::table('patient_password_reset_tokens')
            ->where('email', $patient->email)
            ->update(['created_at' => now()->subMinutes(61)]);

        $this->post('/patient/reset-password', [
            'token' => $token,
            'email' => $patient->email,
            'password' => 'new-password-123',
            'password_confirmation' => 'new-password-123',
        ])->assertSessionHasErrors('token');

        $this->assertNull($patient->fresh()->password);
    }

    public function test_staff_cannot_create_a_patient_with_a_duplicate_email(): void
    {
        Patient::create([
            'patient_name' => 'Maria Santos',
            'email' => 'maria@example.com',
            'telephone' => '09170000000',
            'age' => 34,
            'occupation' => 'Teacher',
            'address' => 'Quezon City',
        ]);

        $this->actingAs(User::factory()->create(['username' => 'clinic_staff']))
            ->post('/patients', [
                'patient_name' => 'Other Maria',
                'email' => 'MARIA@example.com',
                'telephone' => '09179999999',
                'age' => 20,
                'occupation' => 'Student',
                'address' => 'QC',
            ])
            ->assertSessionHasErrors('email');

        $this->assertSame(1, Patient::count());
    }
}
