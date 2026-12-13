<?php

namespace Tests\Feature\Billing;

use App\Models\Appointment;
use App\Models\Bill;
use App\Models\BillItem;
use App\Models\Patient;
use App\Models\Service;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class AdjustBillAddServiceTest extends TestCase
{
    use RefreshDatabase;

    private function staff(): User
    {
        return User::factory()->create(['username' => 'clinic_staff']);
    }

    private function service(string $name, float $price, string $pricingType = Service::PRICING_FIXED): Service
    {
        return Service::create([
            'name' => $name,
            'description' => "{$name} description",
            'price' => $price,
            'duration' => 30,
            'pricing_type' => $pricingType,
        ]);
    }

    private function billWithCleaningItem(string $paymentStatus = 'unpaid', float $amountPaid = 0, float $balance = 1000): array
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

        $cleaning = $this->service('Cleaning', 1000, Service::PRICING_VARIABLE);

        $bill = Bill::create([
            'patient_id' => $patient->id,
            'appointment_id' => $appointment->id,
            'subtotal' => 1000,
            'discount' => 0,
            'total_amount' => 1000,
            'amount_paid' => $amountPaid,
            'balance' => $balance,
            'payment_status' => $paymentStatus,
            'billing_date' => now()->subDay(),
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

    public function test_admin_can_add_a_new_fixed_price_service_to_an_unpaid_bill(): void
    {
        [$bill, $cleaningItem] = $this->billWithCleaningItem();
        $extraction = $this->service('Extraction', 1500, Service::PRICING_FIXED);

        $this->actingAs($this->staff())
            ->put("/billing/{$bill->id}/items", [
                'items' => [
                    ['id' => $cleaningItem->id, 'unit_price' => 1000],
                ],
                'new_items' => [
                    // Submitted price must be ignored for fixed pricing.
                    ['service_id' => $extraction->id, 'quantity' => 2, 'unit_price' => 9999],
                ],
            ])
            ->assertRedirect();

        $added = BillItem::where('bill_id', $bill->id)
            ->where('service_id', $extraction->id)
            ->firstOrFail();

        $this->assertSame(2, (int) $added->quantity);
        $this->assertEquals(1500, (float) $added->unit_price);
        $this->assertEquals(3000, (float) $added->subtotal);

        $fresh = $bill->fresh();
        $this->assertEquals(4000, (float) $fresh->subtotal);
        $this->assertEquals(4000, (float) $fresh->total_amount);
        $this->assertEquals(4000, (float) $fresh->balance);
        $this->assertSame('unpaid', $fresh->payment_status);
    }

    public function test_admin_can_add_a_variable_service_at_a_custom_price_to_a_partial_bill(): void
    {
        [$bill, $cleaningItem] = $this->billWithCleaningItem('partial', amountPaid: 400, balance: 600);
        $orthodontics = $this->service('Orthodontics Adjustment', 600, Service::PRICING_VARIABLE);

        $this->actingAs($this->staff())
            ->put("/billing/{$bill->id}/items", [
                'items' => [
                    ['id' => $cleaningItem->id, 'unit_price' => 1000],
                ],
                'new_items' => [
                    ['service_id' => $orthodontics->id, 'quantity' => 1, 'unit_price' => 500],
                ],
            ])
            ->assertRedirect();

        $added = BillItem::where('bill_id', $bill->id)
            ->where('service_id', $orthodontics->id)
            ->firstOrFail();

        $this->assertEquals(500, (float) $added->unit_price);

        $fresh = $bill->fresh();
        $this->assertEquals(1500, (float) $fresh->total_amount);
        $this->assertEquals(1100, (float) $fresh->balance);
        $this->assertSame('partial', $fresh->payment_status);
    }

    public function test_a_service_cannot_be_added_to_a_paid_bill(): void
    {
        [$bill, $cleaningItem] = $this->billWithCleaningItem('paid', amountPaid: 1000, balance: 0);
        $extraction = $this->service('Extraction', 1500);

        $this->actingAs($this->staff())
            ->put("/billing/{$bill->id}/items", [
                'items' => [
                    ['id' => $cleaningItem->id, 'unit_price' => 1000],
                ],
                'new_items' => [
                    ['service_id' => $extraction->id, 'quantity' => 1, 'unit_price' => 1500],
                ],
            ])
            ->assertSessionHasErrors('message');

        $this->assertSame(1, BillItem::where('bill_id', $bill->id)->count());
        $this->assertEquals(1000, (float) $bill->fresh()->total_amount);
    }
}
