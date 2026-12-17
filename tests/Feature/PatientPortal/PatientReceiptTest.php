<?php

namespace Tests\Feature\PatientPortal;

use App\Models\Appointment;
use App\Models\Bill;
use App\Models\BillItem;
use App\Models\BillReceipt;
use App\Models\Patient;
use App\Models\Service;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

class PatientReceiptTest extends TestCase
{
    use RefreshDatabase;

    private function activatedPatient(string $email = 'maria@example.com'): Patient
    {
        $patient = Patient::create([
            'patient_name' => 'Maria Santos',
            'email' => $email,
            'telephone' => '09171234567',
            'age' => 34,
            'occupation' => 'Teacher',
            'address' => 'Quezon City',
        ]);
        $patient->forceFill(['password' => 'portal-password-1'])->save();

        return $patient;
    }

    private function billWithPayment(Patient $patient, string $status, float $paid, float $balance): array
    {
        $service = Service::create([
            'name' => 'Cleaning', 'description' => null, 'price' => 1000,
            'duration' => 30, 'pricing_type' => Service::PRICING_FIXED,
        ]);
        $appointment = Appointment::create([
            'patient_id' => $patient->id,
            'complaint' => 'Cleaning',
            'date_of_visit' => now()->subDay(),
            'visit_status' => $status === 'cancelled' ? 'cancelled' : 'completed',
        ]);
        $bill = Bill::create([
            'patient_id' => $patient->id,
            'appointment_id' => $appointment->id,
            'subtotal' => 1000, 'discount' => 0, 'total_amount' => 1000,
            'amount_paid' => $paid, 'balance' => $balance,
            'payment_status' => $status, 'billing_date' => now()->subDay(),
        ]);
        BillItem::create([
            'bill_id' => $bill->id, 'service_id' => $service->id,
            'quantity' => 1, 'unit_price' => 1000, 'subtotal' => 1000,
        ]);
        $paymentId = DB::table('payments')->insertGetId([
            'bill_id' => $bill->id, 'amount' => $paid,
            'payment_method' => 'Cash', 'payment_date' => now()->subDay(),
            'created_at' => now(), 'updated_at' => now(),
        ]);

        return [$bill, $paymentId];
    }

    private function receiptUrl(Bill $bill, int $paymentId): string
    {
        return route('patient.receipt', [$bill->id, $paymentId]);
    }

    public function test_patient_can_download_receipt_for_own_paid_bill_and_legacy_snapshot_freezes_once(): void
    {
        $patient = $this->activatedPatient();
        [$bill, $paymentId] = $this->billWithPayment($patient, 'paid', 1000, 0);

        $this->assertDatabaseCount('bill_receipts', 0);

        $expectedNumber = 'DH-'.now()->year.'-'.str_pad((string) $bill->id, 6, '0', STR_PAD_LEFT).'-P1';

        $this->actingAs($patient, 'patient')
            ->get($this->receiptUrl($bill, $paymentId))
            ->assertOk()
            ->assertSee($expectedNumber)
            ->assertSee('Maria Santos');

        $this->assertDatabaseCount('bill_receipts', 1);
        $issuedAt = BillReceipt::firstOrFail()->issued_at;

        $this->actingAs($patient, 'patient')
            ->getJson($this->receiptUrl($bill, $paymentId).'?format=json')
            ->assertOk()
            ->assertJsonPath('receipt_number', $expectedNumber);

        $this->assertDatabaseCount('bill_receipts', 1);
        $this->assertTrue($issuedAt->equalTo(BillReceipt::firstOrFail()->issued_at));
    }

    public function test_patient_cannot_download_another_patients_receipt(): void
    {
        $patient = $this->activatedPatient();
        $other = $this->activatedPatient('other@example.com');
        [$otherBill, $otherPaymentId] = $this->billWithPayment($other, 'paid', 1000, 0);

        $this->actingAs($patient, 'patient')
            ->get($this->receiptUrl($otherBill, $otherPaymentId))
            ->assertNotFound();
    }

    public function test_partial_and_cancelled_bills_offer_no_patient_receipt(): void
    {
        $patient = $this->activatedPatient();
        [$partialBill, $partialPaymentId] = $this->billWithPayment($patient, 'partial', 400, 600);
        [$cancelledBill, $cancelledPaymentId] = $this->billWithPayment($patient, 'cancelled', 1000, 0);

        $this->actingAs($patient, 'patient')
            ->get($this->receiptUrl($partialBill, $partialPaymentId))
            ->assertNotFound();

        $this->actingAs($patient, 'patient')
            ->get($this->receiptUrl($cancelledBill, $cancelledPaymentId))
            ->assertNotFound();

        $this->actingAs($patient, 'patient')
            ->getJson($this->receiptUrl($cancelledBill, $cancelledPaymentId).'?format=json')
            ->assertNotFound();
    }

    public function test_paid_bill_on_a_cancelled_appointment_offers_no_receipt(): void
    {
        $patient = $this->activatedPatient();
        [$bill, $paymentId] = $this->billWithPayment($patient, 'paid', 1000, 0);

        // Inconsistent/legacy shape: bill still says paid, appointment cancelled.
        DB::table('appointments')->where('id', $bill->appointment_id)
            ->update(['visit_status' => 'cancelled']);

        $this->actingAs($patient, 'patient')
            ->get($this->receiptUrl($bill, $paymentId))
            ->assertNotFound();
    }

    public function test_guest_is_redirected_to_patient_login(): void
    {
        $patient = $this->activatedPatient();
        [$bill, $paymentId] = $this->billWithPayment($patient, 'paid', 1000, 0);

        $this->get($this->receiptUrl($bill, $paymentId))
            ->assertRedirect(route('login'));
    }
}
