<?php

namespace Tests\Feature\PatientPortal;

use App\Models\Appointment;
use App\Models\Bill;
use App\Models\BillItem;
use App\Models\Patient;
use App\Models\Service;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

class PortalRecordsTest extends TestCase
{
    use RefreshDatabase;

    private function patientWithHistory(): Patient
    {
        $patient = Patient::create([
            'patient_name' => 'Maria Santos',
            'email' => 'maria@example.com',
            'telephone' => '09171234567',
            'age' => 34,
            'occupation' => 'Teacher',
            'address' => 'Quezon City',
        ]);
        $patient->forceFill(['password' => 'portal-password-1'])->save();

        $cleaning = Service::create([
            'name' => 'Cleaning', 'description' => null, 'price' => 500,
            'duration' => 30, 'pricing_type' => Service::PRICING_FIXED,
        ]);
        $extraction = Service::create([
            'name' => 'Tooth Extraction', 'description' => null, 'price' => 2500,
            'duration' => 30, 'pricing_type' => Service::PRICING_VARIABLE,
        ]);

        // Completed visit, partially paid.
        $completed = Appointment::create([
            'patient_id' => $patient->id,
            'complaint' => 'Toothache',
            'date_of_visit' => now()->subDays(4)->setTime(14, 0),
            'visit_status' => 'completed',
        ]);
        $completed->services()->attach($extraction->id, ['teeth' => json_encode([30])]);

        $completedBill = Bill::create([
            'patient_id' => $patient->id,
            'appointment_id' => $completed->id,
            'subtotal' => 2500, 'discount' => 0, 'total_amount' => 2500,
            'amount_paid' => 1000, 'balance' => 1500,
            'payment_status' => 'partial', 'billing_date' => now()->subDays(4),
        ]);
        BillItem::create([
            'bill_id' => $completedBill->id, 'service_id' => $extraction->id,
            'quantity' => 1, 'unit_price' => 2500, 'subtotal' => 2500,
            'teeth' => json_encode([30]),
        ]);
        DB::table('payments')->insert([
            'bill_id' => $completedBill->id, 'amount' => 1000,
            'payment_method' => 'gcash', 'payment_date' => now()->subDays(4),
            'created_at' => now(), 'updated_at' => now(),
        ]);

        // Upcoming visit.
        $upcoming = Appointment::create([
            'patient_id' => $patient->id,
            'complaint' => 'Check-up',
            'next_appointment' => now()->addDay()->setTime(10, 0),
            'visit_status' => 'confirmed',
        ]);
        $upcoming->services()->attach($cleaning->id);

        Bill::create([
            'patient_id' => $patient->id,
            'appointment_id' => $upcoming->id,
            'subtotal' => 500, 'discount' => 0, 'total_amount' => 500,
            'amount_paid' => 0, 'balance' => 500,
            'payment_status' => 'unpaid', 'billing_date' => now(),
        ]);

        // Cancelled appointment: bill voided, payment stays visible in history.
        $cancelled = Appointment::create([
            'patient_id' => $patient->id,
            'complaint' => 'Jacket fitting',
            'date_of_visit' => now()->subDays(2)->setTime(11, 0),
            'visit_status' => 'cancelled',
        ]);
        $cancelledBill = Bill::create([
            'patient_id' => $patient->id,
            'appointment_id' => $cancelled->id,
            'subtotal' => 500, 'discount' => 0, 'total_amount' => 500,
            'amount_paid' => 500, 'balance' => 0,
            'payment_status' => 'cancelled', 'billing_date' => now()->subDays(2),
        ]);
        DB::table('payments')->insert([
            'bill_id' => $cancelledBill->id, 'amount' => 500,
            'payment_method' => 'cash', 'payment_date' => now()->subDays(2),
            'created_at' => now(), 'updated_at' => now(),
        ]);

        return $patient;
    }

    public function test_patient_sees_full_history_and_balance_excludes_void_bills(): void
    {
        $patient = $this->patientWithHistory();

        $this->actingAs($patient, 'patient')
            ->get(route('patient.dashboard'))
            ->assertOk()
            ->assertInertia(fn ($page) => $page
                ->component('PatientPortal/Dashboard')
                ->where('outstandingBalance', 2000)
                ->has('appointments', 3)
                ->where('appointments.0.status', 'completed')
                ->where('appointments.0.services.0.name', 'Tooth Extraction')
                ->where('appointments.1.status', 'confirmed')
                ->where('appointments.2.status', 'cancelled')
                ->has('bills', 3)
                ->where('bills.0.payment_status', 'partial')
                ->where('bills.0.payments.0.amount', 1000)
                ->where('bills.2.is_cancelled', true)
                ->where('bills.2.payments.0.amount', 500));
    }

    public function test_patient_never_sees_another_patients_data(): void
    {
        $patient = $this->patientWithHistory();

        $other = Patient::create([
            'patient_name' => 'Secret Other Person',
            'email' => 'other@example.com',
            'telephone' => '09000000000',
            'age' => 40,
            'occupation' => 'None',
            'address' => 'Elsewhere',
        ]);
        $otherAppointment = Appointment::create([
            'patient_id' => $other->id,
            'complaint' => 'Secret complaint',
            'date_of_visit' => now()->subDay(),
            'visit_status' => 'completed',
        ]);
        Bill::create([
            'patient_id' => $other->id,
            'appointment_id' => $otherAppointment->id,
            'subtotal' => 9999, 'discount' => 0, 'total_amount' => 9999,
            'amount_paid' => 0, 'balance' => 9999,
            'payment_status' => 'unpaid', 'billing_date' => now(),
        ]);

        $this->actingAs($patient, 'patient')
            ->get(route('patient.dashboard'))
            ->assertOk()
            ->assertDontSee('Secret Other Person')
            ->assertDontSee('Secret complaint')
            ->assertDontSee('9999');
    }

    public function test_guest_is_redirected_to_patient_login(): void
    {
        $this->get(route('patient.dashboard'))
            ->assertRedirect(route('login'));
    }
}
