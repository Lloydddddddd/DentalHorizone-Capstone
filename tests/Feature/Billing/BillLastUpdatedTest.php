<?php

namespace Tests\Feature\Billing;

use App\Models\Appointment;
use App\Models\Bill;
use App\Models\BillItem;
use App\Models\Patient;
use App\Models\Service;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\TestCase;

class BillLastUpdatedTest extends TestCase
{
    use RefreshDatabase;

    private function staff(): User
    {
        return User::factory()->create(['username' => 'clinic_staff']);
    }

    private function bill(): array
    {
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
            'date_of_visit' => now()->subDay(),
            'visit_status' => 'completed',
        ]);

        $cleaning = Service::create([
            'name' => 'Cleaning',
            'description' => 'Cleaning description',
            'price' => 1000,
            'duration' => 30,
            'pricing_type' => Service::PRICING_VARIABLE,
        ]);

        $bill = Bill::create([
            'patient_id' => $patient->id,
            'appointment_id' => $appointment->id,
            'subtotal' => 1000,
            'discount' => 0,
            'total_amount' => 1000,
            'amount_paid' => 0,
            'balance' => 1000,
            'payment_status' => 'unpaid',
            'billing_date' => now()->subDays(3),
        ]);

        $item = BillItem::create([
            'bill_id' => $bill->id,
            'service_id' => $cleaning->id,
            'quantity' => 1,
            'unit_price' => 1000,
            'subtotal' => 1000,
        ]);

        return [$bill, $item];
    }

    public function test_the_bill_payload_exposes_its_last_updated_timestamp(): void
    {
        [$bill] = $this->bill();

        $lastUpdated = Carbon::parse('2026-12-01 09:15:00');

        DB::table('bills')->where('id', $bill->id)->update([
            'updated_at' => $lastUpdated,
        ]);

        $this->actingAs($this->staff())
            ->get('/billing')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('Billing/Index')
                ->where('bills.0.id', $bill->id)
                ->where('bills.0.updated_at', $lastUpdated->toDateTimeString())
            );
    }

    public function test_adjusting_a_bill_moves_its_last_updated_timestamp(): void
    {
        [$bill, $item] = $this->bill();

        $lastUpdated = Carbon::parse('2026-12-01 09:15:00');

        DB::table('bills')->where('id', $bill->id)->update([
            'updated_at' => $lastUpdated,
        ]);

        $this->travelTo(Carbon::parse('2026-12-14 10:30:00'));

        $this->actingAs($this->staff())
            ->put("/billing/{$bill->id}/items", [
                'items' => [
                    ['id' => $item->id, 'unit_price' => 1200],
                ],
            ])
            ->assertRedirect();

        $fresh = $bill->fresh();

        $this->assertSame('2026-12-14 10:30:00', $fresh->updated_at->toDateTimeString());
        $this->assertTrue($fresh->updated_at->greaterThan($lastUpdated));

        // The refreshed page payload carries the new timestamp so the
        // View Bill modal can show when the adjustment happened.
        $this->get('/billing')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where('bills.0.id', $bill->id)
                ->where('bills.0.updated_at', '2026-12-14 10:30:00')
            );
    }
}
