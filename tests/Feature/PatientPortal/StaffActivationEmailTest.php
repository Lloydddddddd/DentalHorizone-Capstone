<?php

namespace Tests\Feature\PatientPortal;

use App\Models\Patient;
use App\Models\User;
use App\Notifications\PatientSetPasswordNotification;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Notification;
use Tests\TestCase;

class StaffActivationEmailTest extends TestCase
{
    use RefreshDatabase;

    private User $staff;

    protected function setUp(): void
    {
        parent::setUp();

        $this->staff = User::factory()->create(['username' => 'clinic_staff']);
    }

    private function payload(array $overrides = []): array
    {
        return array_merge([
            'patient_name' => 'Juan Dela Cruz',
            'age' => 45,
            'occupation' => 'Engineer',
            'telephone' => '09182345678',
            'address' => 'Makati',
            'email' => 'juan@example.com',
        ], $overrides);
    }

    private function dormantPatient(array $overrides = []): Patient
    {
        return Patient::create(array_merge([
            'patient_name' => 'Juan Dela Cruz',
            'telephone' => '09182345678',
            'age' => 45,
            'occupation' => 'Engineer',
            'address' => 'Makati',
            'email' => 'juan@example.com',
        ], $overrides));
    }

    public function test_staff_creating_a_patient_with_an_email_sends_activation(): void
    {
        Notification::fake();

        $this->actingAs($this->staff)
            ->post('/patients', $this->payload())
            ->assertRedirect(route('patients.index'));

        $patient = Patient::firstOrFail();
        Notification::assertSentTo($patient, PatientSetPasswordNotification::class);
    }

    public function test_staff_adding_an_email_to_an_email_less_patient_sends_activation(): void
    {
        $patient = $this->dormantPatient(['email' => null]);

        Notification::fake();

        $this->actingAs($this->staff)
            ->put("/patients/{$patient->id}", $this->payload())
            ->assertRedirect(route('patients.index'));

        Notification::assertSentTo($patient->fresh(), PatientSetPasswordNotification::class);
    }

    public function test_staff_changing_a_dormant_patients_email_sends_activation_to_the_new_address(): void
    {
        $patient = $this->dormantPatient();

        Notification::fake();

        $this->actingAs($this->staff)
            ->put("/patients/{$patient->id}", $this->payload(['email' => 'new-juan@example.com']))
            ->assertRedirect(route('patients.index'));

        $patient->refresh();
        $this->assertSame('new-juan@example.com', $patient->email);

        $sent = Notification::sent($patient, PatientSetPasswordNotification::class)->first();
        $this->assertNotNull($sent);
        $this->assertSame('new-juan@example.com', $sent->email);
    }

    public function test_editing_a_patient_without_changing_email_sends_nothing(): void
    {
        $patient = $this->dormantPatient();

        Notification::fake();

        $this->actingAs($this->staff)
            ->put("/patients/{$patient->id}", $this->payload(['telephone' => '09990001111']))
            ->assertRedirect(route('patients.index'));

        Notification::assertNothingSent();
    }

    public function test_activated_patients_never_receive_activation_mail(): void
    {
        $patient = $this->dormantPatient();
        $patient->forceFill(['password' => 'already-set-password'])->save();

        Notification::fake();

        $this->actingAs($this->staff)
            ->put("/patients/{$patient->id}", $this->payload(['email' => 'changed@example.com']))
            ->assertRedirect(route('patients.index'));

        Notification::assertNothingSent();
    }
}
