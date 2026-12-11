<?php

namespace Tests\Feature\Billing;

use App\Models\Appointment;
use App\Models\Bill;
use App\Models\BillItem;
use App\Models\Patient;
use App\Models\Service;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\TestCase;

class BillingServiceDisplayTest extends TestCase
{
    use RefreshDatabase;

    public function test_billing_list_headline_service_is_the_first_line_item_on_the_bill(): void
    {
        $patient = Patient::create([
            'patient_name' => 'Libertine Valduhueza',
            'address' => 'Manila',
            'telephone' => '09170000000',
            'email' => 'libertine@example.com',
            'age' => 30,
            'occupation' => 'Teacher',
        ]);

        $appointment = Appointment::create([
            'patient_id' => $patient->id,
            'complaint' => 'Toothache',
            'date_of_visit' => now()->subDay(),
            'visit_status' => 'completed',
        ]);

        $extraction = Service::create([
            'name' => 'Tooth Extraction',
            'description' => 'Extraction',
            'price' => 2500,
            'duration' => 30,
            'pricing_type' => Service::PRICING_FIXED,
        ]);
        $cleaning = Service::create([
            'name' => 'Cleaning',
            'description' => 'Cleaning',
            'price' => 500,
            'duration' => 30,
            'pricing_type' => Service::PRICING_FIXED,
        ]);

        $bill = Bill::create([
            'patient_id' => $patient->id,
            'appointment_id' => $appointment->id,
            'subtotal' => 3000,
            'discount' => 0,
            'total_amount' => 3000,
            'amount_paid' => 0,
            'balance' => 3000,
            'payment_status' => 'unpaid',
            'billing_date' => now()->subDay(),
        ]);

        // Tooth Extraction is the first (original) line; Cleaning was added later.
        BillItem::create([
            'bill_id' => $bill->id,
            'service_id' => $extraction->id,
            'quantity' => 1,
            'unit_price' => 2500,
            'subtotal' => 2500,
        ]);
        BillItem::create([
            'bill_id' => $bill->id,
            'service_id' => $cleaning->id,
            'quantity' => 1,
            'unit_price' => 500,
            'subtotal' => 500,
        ]);

        $staff = User::factory()->create(['username' => 'clinic_staff']);

        $this->actingAs($staff)
            ->get('/billing')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('Billing/Index')
                ->where('bills.0.id', $bill->id)
                ->where('bills.0.service', 'Tooth Extraction')
            );
    }
}
