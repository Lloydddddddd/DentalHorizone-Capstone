<?php

namespace Tests\Feature\PatientPortal;

use App\Models\Patient;
use App\Notifications\PatientEmailChangeNotification;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Notification;
use Tests\TestCase;

class PatientProfileTest extends TestCase
{
    use RefreshDatabase;

    private Patient $patient;

    protected function setUp(): void
    {
        parent::setUp();

        $this->patient = Patient::create([
            'patient_name' => 'Maria Santos',
            'email' => 'maria@example.com',
            'telephone' => '09171234567',
            'age' => 34,
            'occupation' => 'Teacher',
            'address' => 'Quezon City',
        ]);
        $this->patient->forceFill(['password' => 'portal-password-1'])->save();
    }

    public function test_patient_can_update_contact_details(): void
    {
        $this->actingAs($this->patient, 'patient')
            ->patch(route('patient.profile.update'), [
                'telephone' => '09998887777',
                'address' => 'New Address, Manila',
                'occupation' => 'Nurse',
                'email' => 'maria@example.com',
            ])
            ->assertRedirect(route('patient.profile.edit'));

        $this->patient->refresh();
        $this->assertSame('09998887777', $this->patient->telephone);
        $this->assertSame('New Address, Manila', $this->patient->address);
        $this->assertSame('Nurse', $this->patient->occupation);
    }

    public function test_name_and_age_cannot_be_changed_via_profile(): void
    {
        $this->actingAs($this->patient, 'patient')
            ->patch(route('patient.profile.update'), [
                'patient_name' => 'Forged Name',
                'age' => 99,
                'telephone' => '09170000000',
                'email' => 'maria@example.com',
            ])
            ->assertRedirect(route('patient.profile.edit'));

        $this->patient->refresh();
        $this->assertSame('Maria Santos', $this->patient->patient_name);
        $this->assertSame(34, $this->patient->age);
    }

    public function test_email_change_requires_verification_before_login_identifier_changes(): void
    {
        Notification::fake();

        $this->actingAs($this->patient, 'patient')
            ->patch(route('patient.profile.update'), [
                'telephone' => '09171234567',
                'email' => 'maria.new@example.com',
            ])
            ->assertRedirect(route('patient.profile.edit'));

        // Not changed yet.
        $this->assertSame('maria@example.com', $this->patient->fresh()->email);

        $notification = Notification::sent($this->patient, PatientEmailChangeNotification::class)->first();
        $this->assertNotNull($notification);
        $this->assertSame('maria.new@example.com', $notification->newEmail);

        // The verification mail must be routed to the NEW inbox, not the old one.
        $this->assertSame(
            'maria.new@example.com',
            $this->patient->routeNotificationForMail($notification)
        );

        $this->actingAs($this->patient, 'patient')
            ->get(route('patient.profile.verifyEmail', $notification->token))
            ->assertRedirect(route('patient.profile.edit'));

        $this->assertSame('maria.new@example.com', $this->patient->fresh()->email);

        $this->post('/patient/logout');
        $this->assertGuest('patient');
        // actingAs(patient) switched the default guard; the staff form uses web.
        $this->app['auth']->shouldUse('web');

        $this->post('/login', [
            'email' => 'maria@example.com',
            'password' => 'portal-password-1',
        ])->assertSessionHasErrors('email');

        $this->post('/login', [
            'email' => 'maria.new@example.com',
            'password' => 'portal-password-1',
        ])->assertRedirect(route('patient.dashboard'));

        $this->assertAuthenticatedAs($this->patient, 'patient');
    }

    public function test_email_change_to_another_patients_email_is_rejected(): void
    {
        Patient::create([
            'patient_name' => 'Other Person',
            'email' => 'other@example.com',
            'telephone' => '09000000000',
            'age' => 40,
            'occupation' => 'None',
            'address' => 'Elsewhere',
        ]);

        $this->actingAs($this->patient, 'patient')
            ->patch(route('patient.profile.update'), [
                'email' => 'OTHER@example.com',
            ])
            ->assertSessionHasErrors('email');

        $this->assertSame('maria@example.com', $this->patient->fresh()->email);
    }

    public function test_invalid_verification_token_is_rejected(): void
    {
        $this->actingAs($this->patient, 'patient')
            ->get(route('patient.profile.verifyEmail', 'not-a-real-token'))
            ->assertSessionHasErrors('token');

        $this->assertSame('maria@example.com', $this->patient->fresh()->email);
    }

    public function test_verification_link_completes_change_signed_out_and_expired_link_fails(): void
    {
        Notification::fake();

        $this->actingAs($this->patient, 'patient')
            ->patch(route('patient.profile.update'), [
                'email' => 'maria.signedout@example.com',
            ])
            ->assertRedirect(route('patient.profile.edit'));

        $notification = Notification::sent($this->patient, PatientEmailChangeNotification::class)->first();
        $this->assertNotNull($notification);

        // Expired link is rejected even before the signed-out attempt.
        $this->patient->forceFill(['pending_email_expires_at' => now()->subMinute()])->save();

        $this->actingAs($this->patient, 'patient')
            ->get(route('patient.profile.verifyEmail', $notification->token))
            ->assertSessionHasErrors('token');
        $this->assertSame('maria@example.com', $this->patient->fresh()->email);

        // A fresh change completed from a signed-out session works.
        $this->actingAs($this->patient, 'patient')
            ->patch(route('patient.profile.update'), [
                'email' => 'maria.signedout@example.com',
            ]);
        $notification = Notification::sent($this->patient, PatientEmailChangeNotification::class)->last();

        $this->post(route('patient.logout'));
        $this->assertGuest('patient');

        $this->get(route('patient.profile.verifyEmail', $notification->token))
            ->assertRedirect(route('login'));

        $this->assertSame('maria.signedout@example.com', $this->patient->fresh()->email);
    }
}
