<?php

namespace Tests\Feature\Billing;

use App\Models\Appointment;
use App\Models\Bill;
use App\Models\BillItem;
use App\Models\BillReceipt;
use App\Models\Patient;
use App\Models\Service;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

class ReceiptTest extends TestCase
{
    use RefreshDatabase;

    private ?User $staffUser = null;

    private function staff(): User
    {
        return $this->staffUser ??= User::factory()->create(['username' => 'clinic_staff']);
    }

    private function billWithCleaningItem(array $billOverrides = []): array
    {
        $patient = Patient::create([
            'patient_name' => 'Libertine Valduhueza',
            'address' => 'Manila',
            'telephone' => '09279017358',
            'email' => 'libertine'.uniqid().'@example.com',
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
            'description' => 'Routine cleaning',
            'price' => 1000,
            'duration' => 30,
            'pricing_type' => Service::PRICING_VARIABLE,
        ]);

        $bill = Bill::create(array_merge([
            'patient_id' => $patient->id,
            'appointment_id' => $appointment->id,
            'subtotal' => 1000,
            'discount' => 0,
            'total_amount' => 1000,
            'amount_paid' => 0,
            'balance' => 1000,
            'payment_status' => 'unpaid',
            'billing_date' => now()->subDay(),
        ], $billOverrides));

        $item = BillItem::create([
            'bill_id' => $bill->id,
            'service_id' => $cleaning->id,
            'quantity' => 1,
            'unit_price' => 1000,
            'subtotal' => 1000,
        ]);

        return [$bill, $item, $appointment];
    }

    private function pay(Bill $bill, float $amount, string $method = 'Cash')
    {
        return $this->actingAs($this->staff())->post("/billing/{$bill->id}/pay", [
            'amount' => $amount,
            'payment_method' => $method,
        ]);
    }

    private function receiptUrl(Bill $bill, int $paymentId): string
    {
        return "/billing/{$bill->id}/payments/{$paymentId}/receipt";
    }

    private function paymentIdFor(Bill $bill, int $index = 0): int
    {
        return (int) DB::table('payments')
            ->where('bill_id', $bill->id)
            ->orderBy('id')
            ->pluck('id')
            ->get($index);
    }

    public function test_full_payment_freezes_a_printable_receipt_snapshot(): void
    {
        [$bill] = $this->billWithCleaningItem();

        $this->pay($bill, 1000)->assertRedirect();

        $this->assertDatabaseCount('bill_receipts', 1);

        $receipt = BillReceipt::firstOrFail();
        $expectedNumber = 'DH-'.now()->year.'-'.str_pad((string) $bill->id, 6, '0', STR_PAD_LEFT);

        $this->assertSame($expectedNumber, $receipt->receipt_number);
        $this->assertSame('Receipt', $receipt->payload['title']);
        $this->assertSame('Dental Horizone', $receipt->payload['clinic']['name']);
        $this->assertSame('Libertine Valduhueza', $receipt->payload['patient']['name']);
        $this->assertSame('09279017358', $receipt->payload['patient']['phone']);
        $this->assertEquals(1000, $receipt->payload['bill']['total']);
        $this->assertEquals(1000, $receipt->payload['bill']['amount_paid']);
        $this->assertEquals(0, $receipt->payload['bill']['balance']);
        $this->assertSame('Paid', $receipt->payload['bill']['status']);
        $this->assertSame('Cleaning', $receipt->payload['items'][0]['name']);
        $this->assertEquals(1000, $receipt->payload['items'][0]['subtotal']);
        $this->assertSame([], $receipt->payload['items'][0]['teeth']);
        $this->assertEquals(1000, $receipt->payload['payment']['amount']);
        $this->assertSame('Cash', $receipt->payload['payment']['method']);

        $this->actingAs($this->staff())
            ->get($this->receiptUrl($bill, $this->paymentIdFor($bill)))
            ->assertOk()
            ->assertSee('Receipt')
            ->assertSee($expectedNumber)
            ->assertSee('Dental Horizone')
            ->assertSee('Dipolog City')
            ->assertSee('Libertine Valduhueza')
            ->assertSee('Cleaning')
            ->assertSee('1,000.00')
            ->assertSee('Cash')
            ->assertSee('window.print', false);
    }

    public function test_partial_payments_have_no_receipt_until_the_final_payment_creates_the_single_receipt(): void
    {
        [$bill] = $this->billWithCleaningItem();

        $this->pay($bill, 400)->assertRedirect();
        // No snapshot and no printable receipt for a partial payment.
        $this->assertDatabaseCount('bill_receipts', 0);

        $this->actingAs($this->staff())
            ->get($this->receiptUrl($bill, $this->paymentIdFor($bill, 0)))
            ->assertNotFound();

        $this->pay($bill, 600)->assertRedirect();
        $this->assertDatabaseCount('bill_receipts', 1);

        $receipt = BillReceipt::firstOrFail();
        $this->assertSame(
            'DH-'.now()->year.'-'.str_pad((string) $bill->id, 6, '0', STR_PAD_LEFT),
            $receipt->receipt_number
        );
        $this->assertEquals(0, $receipt->payload['bill']['balance']);
        $this->assertEquals(1000, $receipt->payload['bill']['amount_paid']);

        // The single receipt carries the full payment history.
        $this->assertCount(2, $receipt->payload['payment_history']);
        $this->assertEquals(400, $receipt->payload['payment_history'][0]['amount']);
        $this->assertEquals(400, $receipt->payload['payment_history'][0]['cumulative_paid']);
        $this->assertEquals(600, $receipt->payload['payment_history'][0]['balance_after']);
        $this->assertEquals(600, $receipt->payload['payment_history'][1]['amount']);
        $this->assertEquals(1000, $receipt->payload['payment_history'][1]['cumulative_paid']);
        $this->assertEquals(0, $receipt->payload['payment_history'][1]['balance_after']);

        // Only the final payment's receipt is printable.
        $this->actingAs($this->staff())
            ->get($this->receiptUrl($bill, $this->paymentIdFor($bill, 0)))
            ->assertNotFound();

        $this->actingAs($this->staff())
            ->get($this->receiptUrl($bill, $this->paymentIdFor($bill, 1)))
            ->assertOk()
            ->assertSee('Payment history');
    }

    public function test_a_legacy_paid_bill_freezes_its_receipt_on_first_download(): void
    {
        [$bill] = $this->billWithCleaningItem([
            'amount_paid' => 1000,
            'balance' => 0,
            'payment_status' => 'paid',
        ]);

        $firstPaymentId = DB::table('payments')->insertGetId([
            'bill_id' => $bill->id,
            'amount' => 400,
            'payment_method' => 'GCash',
            'payment_date' => now()->subDays(2),
            'created_at' => now()->subDays(2),
            'updated_at' => now()->subDays(2),
        ]);
        $finalPaymentId = DB::table('payments')->insertGetId([
            'bill_id' => $bill->id,
            'amount' => 600,
            'payment_method' => 'Cash',
            'payment_date' => now()->subDay(),
            'created_at' => now()->subDay(),
            'updated_at' => now()->subDay(),
        ]);

        $this->assertDatabaseCount('bill_receipts', 0);

        // Earlier (partial) payments have no printable receipt.
        $this->actingAs($this->staff())
            ->get($this->receiptUrl($bill, $firstPaymentId))
            ->assertNotFound();
        $this->assertDatabaseCount('bill_receipts', 0);

        $this->actingAs($this->staff())
            ->get($this->receiptUrl($bill, $finalPaymentId))
            ->assertOk()
            ->assertSee('Receipt');

        $this->assertDatabaseCount('bill_receipts', 1);

        $receipt = BillReceipt::firstOrFail();
        $this->assertEquals(1000, $receipt->payload['bill']['amount_paid']);
        $this->assertEquals(0, $receipt->payload['bill']['balance']);
        $this->assertCount(2, $receipt->payload['payment_history']);
        $this->assertEquals(400, $receipt->payload['payment_history'][0]['amount']);
        $this->assertEquals(600, $receipt->payload['payment_history'][1]['amount']);

        $issuedAt = $receipt->issued_at;
        $payload = $receipt->payload;

        $this->actingAs($this->staff())
            ->get($this->receiptUrl($bill, $finalPaymentId))
            ->assertOk();

        $this->assertDatabaseCount('bill_receipts', 1);
        $this->assertTrue($issuedAt->equalTo($receipt->fresh()->issued_at));
        $this->assertSame($payload, $receipt->fresh()->payload);
    }

    public function test_a_cancelled_bills_receipt_is_not_printable_but_its_snapshot_is_kept(): void
    {
        [$bill, , $appointment] = $this->billWithCleaningItem();

        $this->pay($bill, 1000)->assertRedirect();
        $paymentId = $this->paymentIdFor($bill);

        $this->assertDatabaseCount('bill_receipts', 1);

        // Mirror the cancelled-appointment voiding of the bill.
        DB::table('appointments')->where('id', $appointment->id)->update(['visit_status' => 'cancelled']);
        DB::table('bills')->where('id', $bill->id)->update([
            'balance' => 0,
            'payment_status' => 'cancelled',
        ]);

        $this->actingAs($this->staff())
            ->get($this->receiptUrl($bill, $paymentId))
            ->assertNotFound();

        $this->actingAs($this->staff())
            ->getJson($this->receiptUrl($bill, $paymentId).'?format=json')
            ->assertNotFound();

        // The frozen snapshot survives for audit, it is simply not downloadable.
        $this->assertDatabaseCount('bill_receipts', 1);
        $receipt = BillReceipt::where('payment_id', $paymentId)->firstOrFail();
        $this->assertSame('Paid', $receipt->payload['bill']['status']);
        $this->assertEquals(1000, $receipt->payload['bill']['total']);
    }

    public function test_receipt_json_format_returns_the_snapshot_for_the_modal(): void
    {
        [$bill] = $this->billWithCleaningItem();
        $this->pay($bill, 1000)->assertRedirect();

        $this->actingAs($this->staff())
            ->getJson($this->receiptUrl($bill, $this->paymentIdFor($bill)).'?format=json')
            ->assertOk()
            ->assertJsonPath('payload.title', 'Receipt')
            ->assertJsonPath('payload.patient.name', 'Libertine Valduhueza')
            ->assertJsonPath('payload.payment.amount', 1000);
    }

    public function test_receipt_requires_staff_authentication(): void
    {
        [$bill] = $this->billWithCleaningItem();

        $this->get($this->receiptUrl($bill, 1))
            ->assertRedirect('/login');
    }

    public function test_a_payment_from_another_bill_returns_not_found(): void
    {
        [$bill] = $this->billWithCleaningItem();
        $this->pay($bill, 1000)->assertRedirect();
        $paymentId = $this->paymentIdFor($bill);

        [$otherBill] = $this->billWithCleaningItem([
            'amount_paid' => 1000,
            'balance' => 0,
            'payment_status' => 'paid',
        ]);

        $this->actingAs($this->staff())
            ->get($this->receiptUrl($otherBill, $paymentId))
            ->assertNotFound();
    }
}
