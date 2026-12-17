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

class PaidBillAdjustmentTest extends TestCase
{
    use RefreshDatabase;

    private function staff(): User
    {
        // The users table requires a username; supply it explicitly because
        // the stock factory at HEAD does not include one.
        return User::factory()->create(['username' => 'clinic_staff']);
    }

    private function billWithItem(string $paymentStatus, float $amountPaid = 0, float $balance = 1000): array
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

        $service = Service::create([
            'name' => 'Cleaning',
            'description' => 'Routine cleaning',
            'price' => 1000,
            'duration' => 30,
            // Variable pricing allows staff adjustments on this bill.
            'pricing_type' => Service::PRICING_VARIABLE,
        ]);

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
            'service_id' => $service->id,
            'quantity' => 1,
            'unit_price' => 1000,
            'subtotal' => 1000,
        ]);

        return [$bill, $item];
    }

    private function adjust(Bill $bill, BillItem $item, float $newPrice = 1200)
    {
        return $this->actingAs($this->staff())->putJson("/billing/{$bill->id}/items", [
            'items' => [
                ['id' => $item->id, 'unit_price' => $newPrice],
            ],
        ]);
    }

    public function test_a_paid_bill_cannot_be_adjusted(): void
    {
        [$bill, $item] = $this->billWithItem('Paid', amountPaid: 1000, balance: 0);

        $this->adjust($bill, $item)
            ->assertSessionHasErrors('message');

        $this->assertEquals(1000, (float) $item->fresh()->unit_price);
        $this->assertEquals(1000, (float) $bill->fresh()->total_amount);
        $this->assertEquals(0, (float) $bill->fresh()->balance);
    }

    public function test_a_paid_bill_cannot_receive_a_payment_or_extra_charges(): void
    {
        [$bill, $item] = $this->billWithItem('paid', amountPaid: 1000, balance: 0);

        $this->actingAs($this->staff())->post("/billing/{$bill->id}/pay", [
            'amount' => 100,
            'payment_method' => 'Cash',
            'extra_charges' => [],
        ])->assertSessionHasErrors('message');

        $this->assertDatabaseCount('payments', 0);
        $this->assertEquals(1000, (float) $bill->fresh()->total_amount);
        $this->assertEquals(0, (float) $bill->fresh()->balance);
    }

    public function test_an_unpaid_bill_can_still_be_adjusted(): void
    {
        [$bill, $item] = $this->billWithItem('unpaid');

        $this->adjust($bill, $item)->assertRedirect();

        $this->assertEquals(1200, (float) $item->fresh()->unit_price);
        $this->assertEquals(1200, (float) $bill->fresh()->total_amount);
        $this->assertEquals(1200, (float) $bill->fresh()->balance);
        $this->assert_same_status($bill->fresh());
    }

    public function test_a_partial_bill_can_still_be_adjusted(): void
    {
        [$bill, $item] = $this->billWithItem('partial', amountPaid: 400, balance: 600);

        $this->adjust($bill, $item)->assertRedirect();

        $this->assertEquals(1200, (float) $item->fresh()->unit_price);
        $this->assertEquals(800, (float) $bill->fresh()->balance);
        $this->assertSame('partial', $bill->fresh()->payment_status);
    }

    private function assert_same_status(Bill $bill): void
    {
        $this->assertSame('unpaid', $bill->payment_status);
    }

    public function test_an_extra_charge_can_be_added_via_adjust_bill(): void
    {
        [$bill, $item] = $this->billWithItem('unpaid');

        $this->actingAs($this->staff())->put("/billing/{$bill->id}/items", [
            'items' => [
                ['id' => $item->id, 'unit_price' => 1000],
            ],
            'extra_charges' => [
                ['service_id' => $item->service_id, 'description' => 'After-care kit', 'amount' => 250],
            ],
        ])->assertRedirect();

        $this->assertDatabaseHas('bill_items', [
            'bill_id' => $bill->id,
            'service_id' => $item->service_id,
            'description' => 'After-care kit',
            'unit_price' => 250,
            'subtotal' => 250,
            'quantity' => 1,
        ]);
        $this->assertEquals(1250, (float) $bill->fresh()->total_amount);
        $this->assertEquals(1250, (float) $bill->fresh()->balance);
    }

    public function test_an_extra_charge_for_an_unrelated_service_is_rejected_in_adjust_bill(): void
    {
        [$bill, $item] = $this->billWithItem('unpaid');

        $otherService = Service::create([
            'name' => 'Jacket',
            'description' => null,
            'price' => 500,
            'duration' => 30,
            'pricing_type' => Service::PRICING_VARIABLE,
        ]);

        $this->actingAs($this->staff())->put("/billing/{$bill->id}/items", [
            'items' => [
                ['id' => $item->id, 'unit_price' => 1000],
            ],
            'extra_charges' => [
                ['service_id' => $otherService->id, 'description' => 'Not performed', 'amount' => 500],
            ],
        ])->assertSessionHasErrors('extra_charges.0.service_id');

        $this->assertDatabaseMissing('bill_items', ['description' => 'Not performed']);
        $this->assertEquals(1000, (float) $bill->fresh()->total_amount);
    }
}
