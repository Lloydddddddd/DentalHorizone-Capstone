<?php

namespace Tests\Feature;

use App\Models\Appointment;
use App\Models\DentistAvailability;
use App\Models\Patient;
use App\Models\Service;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Tests\TestCase;

class BookingDuplicateEmailTest extends TestCase
{
    use RefreshDatabase;

    private function bookableDay(): Carbon
    {
        $date = now()->addDay()->startOfDay();

        DentistAvailability::create([
            'available_date' => $date->toDateString(),
            'max_slots' => 10,
            'start_time' => '09:00',
            'end_time' => '17:00',
            'is_closed' => false,
        ]);

        return $date;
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

    private function payload(array $overrides = []): array
    {
        return array_merge([
            'patient_name' => 'Paul Andrew',
            'email' => 'paul@example.com',
            'telephone' => '09171234567',
            'age' => 30,
            'occupation' => 'Teacher',
            'address' => 'Manila',
            'next_appointment' => now()->addDay()->setTime(10, 0)->format('Y-m-d\TH:i'),
            'services' => [$this->service()->id],
            'complaint' => 'Toothache',
            'note' => null,
        ], $overrides);
    }

    private function existingPatient(): Patient
    {
        return Patient::create([
            'patient_name' => 'Paul Andrew',
            'email' => 'paul@example.com',
            'telephone' => '09170000000',
            'age' => 31,
            'occupation' => 'Teacher',
            'address' => 'Manila',
        ]);
    }

    public function test_booking_is_blocked_when_the_email_is_already_registered_even_with_the_same_name(): void
    {
        $this->bookableDay();
        $this->existingPatient();

        $response = $this->post('/appointments/public-store', $this->payload([
            // Case differences must not bypass the check.
            'email' => 'PAUL@Example.COM',
        ]));

        $response->assertSessionHasErrors('email');

        $this->assertStringContainsString(
            'already being used',
            session('errors')->first('email')
        );

        $this->assertSame(1, Patient::count());
        $this->assertDatabaseCount('appointments', 0);
    }

    public function test_booking_with_a_new_email_proceeds(): void
    {
        $this->bookableDay();
        $this->existingPatient();

        $this->post('/appointments/public-store', $this->payload([
            'email' => 'someone-else@example.com',
        ]))->assertRedirect();

        $this->assertSame(2, Patient::count());
        $this->assertSame(1, Appointment::count());
    }
}
