<?php

namespace Tests\Feature\PatientPortal;

use App\Models\Appointment;
use App\Models\DentistAvailability;
use App\Models\Patient;
use App\Models\Service;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class PortalBookingTest extends TestCase
{
    use RefreshDatabase;

    private Patient $patient;

    private Service $service;

    protected function setUp(): void
    {
        parent::setUp();

        DentistAvailability::create([
            'available_date' => now()->addDay()->toDateString(),
            'max_slots' => 10,
            'start_time' => '09:00',
            'end_time' => '17:00',
            'is_closed' => false,
        ]);

        $this->service = Service::create([
            'name' => 'Cleaning', 'description' => null, 'price' => 500,
            'duration' => 30, 'pricing_type' => Service::PRICING_FIXED,
        ]);

        $this->patient = Patient::create([
            'patient_name' => 'Maria Santos',
            'email' => 'maria@example.com',
            'telephone' => '09171234567',
            'age' => 34,
            'occupation' => 'Teacher',
            'address' => 'QC',
        ]);
        $this->patient->forceFill(['password' => 'portal-password-1'])->save();
    }

    public function test_signed_in_patient_can_book_from_portal_despite_registered_email(): void
    {
        $this->actingAs($this->patient, 'patient')
            ->post(route('patient.book.store'), [
                'next_appointment' => now()->addDay()->setTime(10, 0)->format('Y-m-d\TH:i'),
                'services' => [$this->service->id],
                'complaint' => 'Check-up',
            ])
            ->assertRedirect();

        $appointment = Appointment::firstOrFail();
        $this->assertSame($this->patient->id, $appointment->patient_id);
        $this->assertDatabaseHas('bills', [
            'patient_id' => $this->patient->id,
            'appointment_id' => $appointment->id,
            'payment_status' => 'unpaid',
        ]);
    }

    public function test_portal_booking_cannot_be_redirected_to_another_patient_by_tampered_fields(): void
    {
        $other = Patient::create([
            'patient_name' => 'Other Person',
            'email' => 'other@example.com',
            'telephone' => '09000000000',
            'age' => 40,
            'occupation' => 'None',
            'address' => 'Elsewhere',
        ]);

        $this->actingAs($this->patient, 'patient')
            ->post(route('patient.book.store'), [
                'patient_name' => 'Other Person',
                'email' => 'other@example.com',
                'telephone' => '09000000000',
                'age' => 40,
                'next_appointment' => now()->addDay()->setTime(11, 0)->format('Y-m-d\TH:i'),
                'services' => [$this->service->id],
            ])
            ->assertRedirect();

        $this->assertSame(1, Appointment::count());
        $this->assertSame($this->patient->id, Appointment::firstOrFail()->patient_id);
        $this->assertSame(0, Appointment::where('patient_id', $other->id)->count());
    }

    public function test_guest_cannot_use_portal_booking(): void
    {
        $this->post(route('patient.book.store'), [
            'next_appointment' => now()->addDay()->setTime(10, 0)->format('Y-m-d\TH:i'),
            'services' => [$this->service->id],
        ])->assertRedirect(route('login'));

        $this->assertSame(0, Appointment::count());
    }
}
