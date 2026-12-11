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

class AdjustBillDeleteAddedServiceTest extends TestCase
{
    use RefreshDatabase;

    private ?User $staffUser = null;

    private function staff(): User
    {
        return $this->staffUser ??= User::factory()->create(['username' => 'clinic_staff']);
    }

    private function service(string $name, float $price, string $pricingType = Service::PRICING_VARIABLE): Service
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

        $cleaning = $this->service('Cleaning', 1000);
        $cleaning->appointments()->attach($appointment->id);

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

        return [$bill, $item, $appointment];
    }

    private function addExtractionViaAdjust(Bill $bill, BillItem $cleaningItem): BillItem
    {
        $extraction = $this->service('Extraction', 1500, Service::PRICING_FIXED);

        $this->actingAs($this->staff())
            ->put("/billing/{$bill->id}/items", [
                'items' => [['id' => $cleaningItem->id, 'unit_price' => 1000]],
                'new_items' => [
                    ['service_id' => $extraction->id, 'quantity' => 1, 'unit_price' => 1500],
                ],
            ])
            ->assertRedirect();

        return BillItem::where('bill_id', $bill->id)
            ->where('service_id', $extraction->id)
            ->firstOrFail();
    }

    public function test_a_previously_added_service_can_be_deleted_when_adjusting_again(): void
    {
        [$bill, $cleaningItem] = $this->billWithCleaningItem();
        $added = $this->addExtractionViaAdjust($bill, $cleaningItem);

        $this->assertEquals(2500, (float) $bill->fresh()->total_amount);

        $this->actingAs($this->staff())
            ->put("/billing/{$bill->id}/items", [
                'items' => [['id' => $cleaningItem->id, 'unit_price' => 1000]],
                'deleted_item_ids' => [$added->id],
            ])
            ->assertRedirect();

        $this->assertDatabaseMissing('bill_items', ['id' => $added->id]);
        $this->assertDatabaseHas('bill_items', ['id' => $cleaningItem->id]);

        $fresh = $bill->fresh();
        $this->assertEquals(1000, (float) $fresh->subtotal);
        $this->assertEquals(1000, (float) $fresh->total_amount);
        $this->assertEquals(1000, (float) $fresh->balance);
    }

    public function test_an_original_service_line_can_be_deleted_via_adjust_when_another_line_remains(): void
    {
        [$bill, $cleaningItem] = $this->billWithCleaningItem();

        $jacket = $this->service('Jacket', 500);
        $jacketItem = BillItem::create([
            'bill_id' => $bill->id,
            'service_id' => $jacket->id,
            'quantity' => 1,
            'unit_price' => 500,
            'subtotal' => 500,
        ]);
        $bill->update(['subtotal' => 1500, 'total_amount' => 1500, 'balance' => 1500]);

        $this->actingAs($this->staff())
            ->put("/billing/{$bill->id}/items", [
                'items' => [['id' => $jacketItem->id, 'unit_price' => 500]],
                'deleted_item_ids' => [$cleaningItem->id],
            ])
            ->assertRedirect();

        $this->assertDatabaseMissing('bill_items', ['id' => $cleaningItem->id]);
        $this->assertDatabaseHas('bill_items', ['id' => $jacketItem->id]);
        $this->assertEquals(500, (float) $bill->fresh()->total_amount);
    }

    public function test_the_last_remaining_service_line_cannot_be_deleted(): void
    {
        [$bill, $cleaningItem] = $this->billWithCleaningItem();

        $this->actingAs($this->staff())
            ->put("/billing/{$bill->id}/items", [
                'items' => [],
                'deleted_item_ids' => [$cleaningItem->id],
            ])
            ->assertSessionHasErrors('items');

        $this->assertDatabaseHas('bill_items', ['id' => $cleaningItem->id]);
        $this->assertEquals(1000, (float) $bill->fresh()->total_amount);
    }

    public function test_an_added_service_can_be_deleted_from_a_partial_bill(): void
    {
        [$bill, $cleaningItem] = $this->billWithCleaningItem('partial', amountPaid: 400, balance: 600);
        $added = $this->addExtractionViaAdjust($bill, $cleaningItem);

        $this->actingAs($this->staff())
            ->put("/billing/{$bill->id}/items", [
                'items' => [['id' => $cleaningItem->id, 'unit_price' => 1000]],
                'deleted_item_ids' => [$added->id],
            ])
            ->assertRedirect();

        $fresh = $bill->fresh();
        $this->assertEquals(1000, (float) $fresh->total_amount);
        $this->assertEquals(600, (float) $fresh->balance);
        $this->assertSame('partial', $fresh->payment_status);
    }

    public function test_extra_charge_can_be_recorded_against_an_added_service_in_add_payment(): void
    {
        [$bill, $cleaningItem] = $this->billWithCleaningItem('partial', amountPaid: 400, balance: 600);
        $added = $this->addExtractionViaAdjust($bill, $cleaningItem);

        // The extraction service is on the bill (added via Adjust) but was
        // never attached to the appointment itself.
        $this->actingAs($this->staff())
            ->post("/billing/{$bill->id}/pay", [
                'amount' => 0,
                'payment_method' => 'Cash',
                'extra_charges' => [
                    [
                        'service_id' => $added->service_id,
                        'description' => 'Additional work on extraction',
                        'amount' => 300,
                    ],
                ],
            ])
            ->assertRedirect();

        $this->assertDatabaseHas('bill_items', [
            'bill_id' => $bill->id,
            'service_id' => $added->service_id,
            'description' => 'Additional work on extraction',
        ]);

        $fresh = $bill->fresh();
        $this->assertEquals(2800, (float) $fresh->total_amount);
        $this->assertEquals(2400, (float) $fresh->balance);
    }
}
