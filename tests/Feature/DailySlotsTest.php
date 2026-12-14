<?php

namespace Tests\Feature;

use App\Models\Appointment;
use App\Models\DentistAvailability;
use App\Models\Patient;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\TestCase;

class DailySlotsTest extends TestCase
{
    use RefreshDatabase;

    private function staff(): User
    {
        return User::factory()->create(['username' => 'clinic_staff']);
    }

    public function test_daily_slots_list_shows_which_times_are_taken(): void
    {
        $date = now()->addDay()->startOfDay();

        $slot = DentistAvailability::create([
            'available_date' => $date->toDateString(),
            'max_slots' => 10,
            'start_time' => '09:00',
            'end_time' => '12:00',
            'is_closed' => false,
        ]);

        $patient = Patient::create([
            'patient_name' => 'Test Patient',
            'address' => 'Manila',
            'telephone' => '09170000000',
            'email' => 'patient@example.com',
            'age' => 30,
            'occupation' => 'Teacher',
        ]);

        Appointment::create([
            'patient_id' => $patient->id,
            'complaint' => 'Toothache',
            'date_of_visit' => null,
            'next_appointment' => $date->copy()->setTime(10, 0),
            'visit_status' => 'pending',
        ]);

        $this->actingAs($this->staff())
            ->get('/slots')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('Slots/Index')
                ->where('slots.0.id', $slot->id)
                ->where('slots.0.booked', 1)
                ->where('slots.0.taken_slots', ['10:00'])
            );
    }

    public function test_a_slot_with_bookings_cannot_be_deleted(): void
    {
        $date = now()->addDay()->startOfDay();

        $slot = DentistAvailability::create([
            'available_date' => $date->toDateString(),
            'max_slots' => 10,
            'start_time' => '09:00',
            'end_time' => '12:00',
            'is_closed' => false,
        ]);

        $patient = Patient::create([
            'patient_name' => 'Test Patient',
            'address' => 'Manila',
            'telephone' => '09170000000',
            'email' => 'patient@example.com',
            'age' => 30,
            'occupation' => 'Teacher',
        ]);

        Appointment::create([
            'patient_id' => $patient->id,
            'complaint' => 'Toothache',
            'date_of_visit' => null,
            'next_appointment' => $date->copy()->setTime(10, 0),
            'visit_status' => 'pending',
        ]);

        $this->actingAs($this->staff())
            ->delete("/slots/{$slot->id}")
            ->assertSessionHasErrors('delete');

        $this->assertDatabaseHas('dentist_availability', ['id' => $slot->id]);
    }

    public function test_an_ended_slot_with_historical_bookings_can_be_deleted(): void
    {
        $date = now()->subDay()->startOfDay();

        $slot = DentistAvailability::create([
            'available_date' => $date->toDateString(),
            'max_slots' => 10,
            'start_time' => '09:00',
            'end_time' => '12:00',
            'is_closed' => false,
        ]);

        $patient = Patient::create([
            'patient_name' => 'Test Patient',
            'address' => 'Manila',
            'telephone' => '09170000000',
            'email' => 'patient@example.com',
            'age' => 30,
            'occupation' => 'Teacher',
        ]);

        $appointment = Appointment::create([
            'patient_id' => $patient->id,
            'complaint' => 'Toothache',
            'date_of_visit' => $date->copy()->setTime(10, 0),
            'visit_status' => 'completed',
        ]);

        $this->actingAs($this->staff())
            ->delete("/slots/{$slot->id}")
            ->assertRedirect();

        $this->assertDatabaseMissing('dentist_availability', ['id' => $slot->id]);

        // Appointment history itself is untouched by deleting the day config.
        $this->assertDatabaseHas('appointments', ['id' => $appointment->id]);
    }
}
