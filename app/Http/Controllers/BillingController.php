<?php

namespace App\Http\Controllers;

use App\Models\Appointment;
use App\Models\BillReceipt;
use App\Services\AuditLogger;
use Carbon\Carbon;
use Illuminate\Database\QueryException;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;

class BillingController extends Controller
{
    public function index()
    {
        // Fetch all bills joined with the patient's name and the linked
        // appointment so cancelled visits can be filtered in the UI.
        $bills = DB::table('bills')
            ->join('patients', 'bills.patient_id', '=', 'patients.id')
            ->leftJoin('appointments', 'bills.appointment_id', '=', 'appointments.id')
            ->select(
                'bills.*',
                'patients.patient_name',
                'patients.telephone as patient_phone',
                'appointments.visit_status as appointment_status'
            )
            ->orderBy('bills.created_at', 'desc')
            ->get();

        // Format of the data
        $formattedBills = $bills->map(function ($bill) {

            // Get the specific items
            $items = DB::table('bill_items')
                ->join('services', 'bill_items.service_id', '=', 'services.id')
                ->where('bill_items.bill_id', $bill->id)
                // Deterministic headline service: the earliest line on the
                // bill (the originally booked service) comes first.
                ->orderBy('bill_items.id')
                ->select(
                    'bill_items.id as item_id',
                    'bill_items.service_id',
                    'bill_items.description',
                    'services.name',
                    'services.pricing_type',
                    'bill_items.quantity as qty',
                    'bill_items.unit_price',
                    'bill_items.subtotal',
                    'bill_items.teeth',
                    'bill_items.is_added_service'
                )
                ->get()
                ->map(function ($item) {
                    $item->teeth = $item->teeth
                        ? (json_decode($item->teeth, true) ?: [])
                        : [];
                    $item->is_added_service = (bool) ($item->is_added_service ?? false);

                    return $item;
                });

            // Services that were availed on the linked appointment. The
            // payment modal lists these so staff can attach extra charges to
            // the correct service.
            $appointmentServices = DB::table('appointment_service')
                ->join('services', 'appointment_service.service_id', '=', 'services.id')
                ->where('appointment_service.appointment_id', $bill->appointment_id)
                ->select(
                    'services.id',
                    'services.name',
                    'services.price',
                    'services.pricing_type',
                    'appointment_service.note',
                    'appointment_service.teeth'
                )
                ->get()
                ->map(function ($service) {
                    $service->price = (float) $service->price;
                    $service->teeth = $service->teeth
                        ? (json_decode($service->teeth, true) ?: [])
                        : [];

                    return $service;
                });

            // Get the payment history
            $payments = DB::table('payments')
                ->where('bill_id', $bill->id)
                ->orderBy('payment_date', 'desc')
                ->get();

            $mainService = $items->first()->name ?? 'Consultation';

            $appointmentStatus = strtolower($bill->appointment_status ?? '');
            $isCancelled = in_array($appointmentStatus, ['cancelled', 'canceled'], true)
                || strtolower($bill->payment_status ?? '') === 'cancelled';

            return [
                'id' => $bill->id,
                'appointment_id' => $bill->appointment_id,
                'appointment_status' => $bill->appointment_status,
                'is_cancelled' => $isCancelled,
                'patient_id' => $bill->patient_id,
                'patient_name' => $bill->patient_name,
                'patient_phone' => $bill->patient_phone,
                'service' => $mainService,
                'billing_date' => $bill->billing_date,
                'updated_at' => $bill->updated_at,
                'subtotal' => (float) $bill->subtotal,
                'discount' => (float) $bill->discount,
                'total_amount' => (float) $bill->total_amount,
                'amount_paid' => (float) $bill->amount_paid,
                'balance' => (float) $bill->balance,
                'payment_status' => $bill->payment_status,
                'items' => $items,
                'appointment_services' => $appointmentServices,
                'payments' => $payments,
            ];
        });

        // Catalog options for the Adjust-bill "add a service" picker.
        $services = DB::table('services')
            ->select('id', 'name', 'price', 'pricing_type')
            ->orderBy('name')
            ->get()
            ->map(function ($service) {
                $service->price = (float) $service->price;

                return $service;
            });

        return Inertia::render('Billing/Index', [
            'bills' => $formattedBills,
            'services' => $services,
        ]);
    }

    public function recordPayment(Request $request, $billId)
    {
        $validated = $request->validate([
            'amount' => 'nullable|numeric|min:0',
            'discount' => 'nullable|numeric|min:0',
            'payment_method' => 'required|string',
            'extra_charges' => 'nullable|array',
            'extra_charges.*.service_id' => 'required|integer|exists:services,id',
            'extra_charges.*.description' => 'required|string|max:255',
            'extra_charges.*.amount' => 'required|numeric|min:0.01',
        ]);

        // Get the current bill
        $bill = DB::table('bills')->where('id', $billId)->first();

        if (! $bill) {
            return back()->withErrors(['message' => 'Bill not found.']);
        }

        $patientName = DB::table('patients')
            ->where('id', $bill->patient_id)
            ->value('patient_name') ?? 'Unknown patient';
        $billNumber = $this->auditBillNumber($bill->id);
        $balanceBefore = (float) $bill->balance;

        $appointmentStatus = strtolower(
            DB::table('appointments')
                ->where('id', $bill->appointment_id)
                ->value('visit_status') ?? ''
        );

        if (
            strtolower($bill->payment_status ?? '') === 'cancelled'
            || in_array($appointmentStatus, ['cancelled', 'canceled'], true)
        ) {
            return back()->withErrors([
                'message' => 'This bill belongs to a cancelled appointment and cannot receive payments.',
            ]);
        }

        // A paid bill is settled and final: no further payments or extra
        // charges may reopen its balance (mirrors the updateItems guard).
        if (strtolower($bill->payment_status ?? '') === 'paid') {
            return back()->withErrors([
                'message' => 'This bill is already paid in full and cannot receive payments or extra charges.',
            ]);
        }

        $extraCharges = $validated['extra_charges'] ?? [];
        $extraChargeCount = count($extraCharges);
        $extraChargeTotal = round((float) collect($extraCharges)->sum('amount'), 2);

        // Extra charges must point at a service that belongs to this
        // appointment, or one already on this bill (e.g. added through
        // Adjust Bill); otherwise they would show up under an unrelated service.
        $appointmentServiceIds = DB::table('appointment_service')
            ->where('appointment_id', $bill->appointment_id)
            ->pluck('service_id')
            ->map(fn ($id) => (int) $id)
            ->all();

        $billServiceIds = DB::table('bill_items')
            ->where('bill_id', $bill->id)
            ->where('is_added_service', true)
            ->pluck('service_id')
            ->map(fn ($id) => (int) $id)
            ->all();

        $allowedServiceIds = array_values(array_unique(array_merge(
            $appointmentServiceIds,
            $billServiceIds
        )));

        foreach ($extraCharges as $index => $charge) {
            if (! in_array((int) $charge['service_id'], $allowedServiceIds, true)) {
                return back()->withErrors([
                    "extra_charges.$index.service_id" => 'The selected service is not part of this appointment or bill.',
                ]);
            }
        }

        $paymentAmount = round((float) ($validated['amount'] ?? 0), 2);
        $discount = round((float) ($validated['discount'] ?? 0), 2);
        $previousPaid = (float) $bill->amount_paid;
        $status = $bill->payment_status;

        DB::transaction(function () use (
            $bill,
            $extraCharges,
            $paymentAmount,
            $discount,
            $previousPaid,
            $validated,
            &$status
        ) {
            // Persist each extra charge as a bill line item under its service.
            foreach ($extraCharges as $charge) {
                $amount = round((float) $charge['amount'], 2);

                DB::table('bill_items')->insert([
                    'bill_id' => $bill->id,
                    'service_id' => $charge['service_id'],
                    'description' => trim($charge['description']),
                    'quantity' => 1,
                    'unit_price' => $amount,
                    'subtotal' => $amount,
                    'teeth' => null,
                    'created_at' => Carbon::now(),
                    'updated_at' => Carbon::now(),
                ]);
            }

            // Recalculate from the stored line items so extra charges, prior
            // adjustments, and the original services are all accounted for.
            $subtotal = (float) DB::table('bill_items')
                ->where('bill_id', $bill->id)
                ->sum('subtotal');

            $discount = min($discount, $subtotal);
            $total = max(0, $subtotal - $discount);
            $balanceBeforePayment = max(0, $total - $previousPaid);

            if ($paymentAmount > $balanceBeforePayment + 0.001) {
                throw ValidationException::withMessages([
                    'amount' => 'Payment amount cannot exceed the remaining balance.',
                ]);
            }

            $newAmountPaid = min($total, $previousPaid + $paymentAmount);
            $newBalance = max(0, $total - $newAmountPaid);

            $status = 'unpaid';
            if ($newBalance <= 0) {
                $status = 'paid';
            } elseif ($newAmountPaid > 0) {
                $status = 'partial';
            }

            DB::table('bills')->where('id', $bill->id)->update([
                'subtotal' => $subtotal,
                'discount' => $discount,
                'total_amount' => $total,
                'amount_paid' => $newAmountPaid,
                'balance' => $newBalance,
                'payment_status' => $status,
                'updated_at' => Carbon::now(),
            ]);

            if ($paymentAmount > 0) {
                $paymentId = DB::table('payments')->insertGetId([
                    'bill_id' => $bill->id,
                    'amount' => $paymentAmount,
                    'payment_method' => $validated['payment_method'],
                    'payment_date' => Carbon::now(),
                    'created_at' => Carbon::now(),
                    'updated_at' => Carbon::now(),
                ]);

                // Freeze the bill's single receipt atomically with its final
                // payment: partial payments get no receipt of their own, the
                // finished receipt lists the whole payment history instead.
                if ($status === 'paid') {
                    $this->freezeReceipt(
                        (int) $bill->id,
                        (int) $paymentId,
                        $newAmountPaid,
                        $newBalance,
                        $this->paymentStatusLabel($status)
                    );
                }
            }
        });

        $freshBill = DB::table('bills')->where('id', $bill->id)->first();
        $newBalance = (float) ($freshBill->balance ?? 0);

        // Mirror the payment onto the appointment so its balance matches the
        // bill immediately.
        $appointment = Appointment::find($bill->appointment_id);
        $autoCompleted = false;

        if ($appointment) {
            $appointment->syncFinancialsFromBill();

            // A fully settled visit is finished, so move it out of the active
            // list. Cancelled and already-missed visits keep their status.
            $currentStatus = strtolower($appointment->visit_status ?? '');
            $activeStatuses = ['pending', 'confirmed', 'rescheduled', ''];

            if ($status === 'paid' && in_array($currentStatus, $activeStatuses, true)) {
                $appointment->visit_status = 'completed';
                $appointment->save();
                $autoCompleted = true;
            }
        }

        $parts = [];

        if ($paymentAmount > 0) {
            $parts[] = 'Payment '.$this->auditMoney($paymentAmount)
                .' via '.$validated['payment_method'];
        }

        if ($discount > 0) {
            $parts[] = 'discount '.$this->auditMoney($discount);
        }

        if ($extraChargeCount > 0) {
            $parts[] = $extraChargeCount.' extra charge'
                .($extraChargeCount === 1 ? '' : 's')
                .' totaling '.$this->auditMoney($extraChargeTotal);
        }

        $summary = $parts === [] ? 'Bill recalculated' : ucfirst(implode('; ', $parts));

        AuditLogger::record(
            $paymentAmount > 0 ? 'payment_recorded' : 'adjusted',
            'bill',
            $bill->id,
            "{$summary} on Bill #{$billNumber} for {$patientName}. Balance "
                .$this->auditMoney($balanceBefore)
                .' → '.$this->auditMoney($newBalance).'.'
        );

        if ($autoCompleted && $appointment) {
            AuditLogger::record(
                'status_changed',
                'appointment',
                $appointment->id,
                "Automatically marked appointment #{$appointment->id} for {$patientName} as completed after Bill #{$billNumber} was fully paid."
            );
        }

        return redirect()->back()->with('success', 'Payment recorded successfully.');
    }

    /**
     * Print a bill's single frozen receipt (its final payment's receipt,
     * which lists the full payment history).
     *
     * Staff may print any bill; patients (via the patient.receipt route)
     * may print only their own bills. Only fully paid bills offer a receipt.
     * A cancelled appointment voids its bill, so its payments are not
     * printable: the frozen snapshots stay on record for audit, but they
     * cannot be downloaded. Pre-feature paid bills freeze their snapshot on
     * first download, by whichever actor downloads first.
     */
    public function receipt(Request $request, $billId, $paymentId)
    {
        $bill = DB::table('bills')->where('id', $billId)->first();

        if (! $bill) {
            abort(404);
        }

        if ($request->route()?->getName() === 'patient.receipt') {
            $patient = $request->user('patient');

            if (! $patient || (int) $bill->patient_id !== (int) $patient->id) {
                abort(404);
            }
        }

        $payment = DB::table('payments')
            ->where('id', $paymentId)
            ->where('bill_id', $bill->id)
            ->first();

        if (! $payment) {
            abort(404);
        }

        if (strtolower((string) $bill->payment_status) !== 'paid') {
            abort(404);
        }

        $appointmentStatus = strtolower((string) DB::table('appointments')
            ->where('id', $bill->appointment_id)
            ->value('visit_status'));

        if (in_array($appointmentStatus, ['cancelled', 'canceled'], true)) {
            abort(404);
        }

        // One printable receipt per bill: only its final (settling) payment
        // resolves to the receipt, which lists the full payment history.
        $latestPaymentId = DB::table('payments')
            ->where('bill_id', $bill->id)
            ->max('id');

        if ((int) $payment->id !== (int) $latestPaymentId) {
            abort(404);
        }

        $receipt = BillReceipt::where('payment_id', $payment->id)->first()
            ?? BillReceipt::where('bill_id', $bill->id)->first();

        if (! $receipt) {
            $receipt = $this->freezeLegacyReceipt($bill, $payment);
        }

        if ($request->query('format') === 'json') {
            return response()->json([
                'payload' => $receipt->payload,
                'receipt_number' => $receipt->receipt_number,
            ]);
        }

        return response()
            ->view('billing.receipt', [
                'receipt' => $receipt,
                'payload' => $receipt->payload,
            ])
            ->header('Cache-Control', 'no-store, private');
    }

    /**
     * Freeze a snapshot for a payment recorded before receipts existed.
     * Cumulative paid and balance-after are reconstructed from the bill's
     * payment history in order; paid bills are immutable, so this is exact.
     */
    private function freezeLegacyReceipt($bill, $payment): BillReceipt
    {
        $cumulativePaid = round((float) DB::table('payments')
            ->where('bill_id', $bill->id)
            ->where('id', '<=', $payment->id)
            ->sum('amount'), 2);

        $total = (float) $bill->total_amount;
        $balanceAfter = max(0, round($total - $cumulativePaid, 2));
        $statusLabel = $cumulativePaid > 0 && $cumulativePaid >= $total
            ? 'Paid'
            : ($cumulativePaid > 0 ? 'Partial' : 'Unpaid');

        $payload = $this->buildReceiptPayload(
            (int) $bill->id,
            (int) $payment->id,
            $cumulativePaid,
            $balanceAfter,
            $statusLabel
        );

        try {
            return BillReceipt::create([
                'bill_id' => $bill->id,
                'payment_id' => $payment->id,
                'receipt_number' => $payload['receipt_number'],
                'payload' => $payload,
                'issued_at' => now(),
            ]);
        } catch (QueryException) {
            // A concurrent first print won the race; serve that snapshot.
            return BillReceipt::where('payment_id', $payment->id)->firstOrFail();
        }
    }

    /**
     * Create the immutable snapshot row for one payment. Called inside the
     * payment transaction, so a failure rolls the payment back.
     */
    private function freezeReceipt(int $billId, int $paymentId, float $cumulativePaid, float $balanceAfter, string $statusLabel): void
    {
        $payload = $this->buildReceiptPayload($billId, $paymentId, $cumulativePaid, $balanceAfter, $statusLabel);

        BillReceipt::create([
            'bill_id' => $billId,
            'payment_id' => $paymentId,
            'receipt_number' => $payload['receipt_number'],
            'payload' => $payload,
            'issued_at' => now(),
        ]);
    }

    /**
     * @return array<string, mixed>
     */
    private function buildReceiptPayload(int $billId, int $paymentId, float $cumulativePaid, float $balanceAfter, string $statusLabel): array
    {
        $bill = DB::table('bills')->where('id', $billId)->first();
        $payment = DB::table('payments')->where('id', $paymentId)->first();
        $patient = DB::table('patients')->where('id', $bill->patient_id)->first();

        $items = DB::table('bill_items')
            ->join('services', 'bill_items.service_id', '=', 'services.id')
            ->where('bill_items.bill_id', $billId)
            ->orderBy('bill_items.id')
            ->select(
                'services.name',
                'bill_items.description',
                'bill_items.quantity',
                'bill_items.unit_price',
                'bill_items.subtotal',
                'bill_items.teeth'
            )
            ->get()
            ->map(function ($item) {
                $teeth = $item->teeth ? (json_decode($item->teeth, true) ?: []) : [];

                return [
                    'name' => $item->name,
                    'description' => $item->description,
                    'quantity' => (int) $item->quantity,
                    'unit_price' => round((float) $item->unit_price, 2),
                    'subtotal' => round((float) $item->subtotal, 2),
                    'teeth' => array_values(array_map('intval', $teeth)),
                ];
            })
            ->values()
            ->all();

        $billingDate = $bill->billing_date ? Carbon::parse($bill->billing_date) : now();

        $total = round((float) $bill->total_amount, 2);
        $runningPaid = 0.0;

        $paymentHistory = DB::table('payments')
            ->where('bill_id', $billId)
            ->orderBy('payment_date')
            ->orderBy('id')
            ->get()
            ->map(function ($row) use (&$runningPaid, $total) {
                $amount = round((float) $row->amount, 2);
                $runningPaid = round($runningPaid + $amount, 2);

                return [
                    'date' => Carbon::parse($row->payment_date)->timezone('Asia/Manila')->format('M j, Y g:i A'),
                    'method' => $row->payment_method,
                    'amount' => $amount,
                    'cumulative_paid' => $runningPaid,
                    'balance_after' => max(0, round($total - $runningPaid, 2)),
                ];
            })
            ->values()
            ->all();

        return [
            'title' => 'Receipt',
            'receipt_number' => 'DH-'.$billingDate->year.'-'.str_pad((string) $billId, 6, '0', STR_PAD_LEFT),
            'clinic' => [
                'name' => config('clinic.name', 'Dental Horizone'),
                'address' => config('clinic.address'),
                'phone' => config('clinic.phone'),
                'email' => config('clinic.email'),
            ],
            'patient' => [
                'name' => $patient->patient_name ?? null,
                'phone' => $patient->telephone ?? null,
            ],
            'bill' => [
                'id' => $bill->id,
                'number' => str_pad((string) $bill->id, 6, '0', STR_PAD_LEFT),
                'billing_date' => Carbon::parse($bill->billing_date)->timezone('Asia/Manila')->format('M j, Y'),
                'subtotal' => round((float) $bill->subtotal, 2),
                'discount' => round((float) $bill->discount, 2),
                'total' => round((float) $bill->total_amount, 2),
                'amount_paid' => round($cumulativePaid, 2),
                'balance' => round($balanceAfter, 2),
                'status' => $statusLabel,
            ],
            'items' => $items,
            'payment' => [
                'id' => (int) $payment->id,
                'date' => Carbon::parse($payment->payment_date)->timezone('Asia/Manila')->format('M j, Y g:i A'),
                'method' => $payment->payment_method,
                'amount' => round((float) $payment->amount, 2),
            ],
            'payment_history' => $paymentHistory,
            'issued_at' => now()->toIso8601String(),
        ];
    }

    private function paymentStatusLabel(string $status): string
    {
        return match (strtolower($status)) {
            'paid' => 'Paid',
            'partial' => 'Partial',
            default => 'Unpaid',
        };
    }

    /**
     * Adjust the unit price of line items on a bill.
     *
     * Fixed-price services may only be changed by an administrator. Variable
     * services can be adjusted by any authenticated staff member. Prices are
     * written to this bill only, so the service catalog and other bills keep
     * their own captured history.
     */
    public function updateItems(Request $request, $billId)
    {
        $validated = $request->validate([
            'items' => 'nullable|array',
            'items.*.id' => 'required|integer|exists:bill_items,id',
            'items.*.unit_price' => 'required|numeric|min:0',
            // Services actually performed but not originally booked can be
            // added to this bill instead of forcing a new appointment.
            'new_items' => 'nullable|array|max:50',
            'new_items.*.service_id' => 'required|integer|exists:services,id',
            'new_items.*.quantity' => 'nullable|integer|min:1|max:100',
            'new_items.*.unit_price' => 'required|numeric|min:0',
            // Lines may be removed in Adjust Bill (e.g. a service added by
            // mistake, or one that was not actually performed).
            'deleted_item_ids' => 'nullable|array|max:50',
            'deleted_item_ids.*' => 'required|integer|exists:bill_items,id',
            // Custom extra charges (description + amount) recorded against a
            // service on this bill/appointment, e.g. an after-care kit.
            'extra_charges' => 'nullable|array|max:50',
            'extra_charges.*.service_id' => 'required|integer|exists:services,id',
            'extra_charges.*.description' => 'required|string|max:255',
            'extra_charges.*.amount' => 'required|numeric|min:0.01',
        ]);

        $bill = DB::table('bills')->where('id', $billId)->first();

        if (! $bill) {
            return back()->withErrors(['message' => 'Bill not found.']);
        }

        $patientName = DB::table('patients')
            ->where('id', $bill->patient_id)
            ->value('patient_name') ?? 'Unknown patient';
        $billNumber = $this->auditBillNumber($bill->id);

        $appointmentStatus = strtolower(
            DB::table('appointments')
                ->where('id', $bill->appointment_id)
                ->value('visit_status') ?? ''
        );

        if (
            strtolower($bill->payment_status ?? '') === 'cancelled'
            || in_array($appointmentStatus, ['cancelled', 'canceled'], true)
        ) {
            return back()->withErrors([
                'message' => 'This bill belongs to a cancelled appointment and cannot be adjusted.',
            ]);
        }

        // A paid bill is settled and final. Adjusting its prices would either
        // reopen a balance the patient was told is settled, or silently
        // overstate/understate what was actually paid.
        if (strtolower($bill->payment_status ?? '') === 'paid') {
            return back()->withErrors([
                'message' => 'A paid bill cannot be adjusted. Paid bills are final; please contact an administrator if this payment needs correction.',
            ]);
        }

        $billItems = DB::table('bill_items')
            ->join('services', 'bill_items.service_id', '=', 'services.id')
            ->where('bill_items.bill_id', $bill->id)
            ->select(
                'bill_items.id',
                'bill_items.service_id',
                'bill_items.description',
                'bill_items.quantity',
                'bill_items.unit_price',
                'bill_items.is_added_service',
                'services.name',
                'services.pricing_type'
            )
            ->get()
            ->keyBy('id');

        $deletes = [];
        $removedServices = [];

        foreach (array_unique($validated['deleted_item_ids'] ?? []) as $deletedId) {
            $item = $billItems->get($deletedId);

            if (! $item) {
                return back()->withErrors([
                    'items' => 'One of the selected line items does not belong to this bill.',
                ]);
            }

            $deletes[] = $item->id;
            $removedServices[] = ($item->name ?: 'Bill item')
                .' ×'.(int) $item->quantity
                ." ({$this->auditMoney((float) $item->unit_price * (int) $item->quantity)})";
        }

        $updates = [];
        $priceChanges = [];

        foreach ($validated['items'] ?? [] as $row) {
            if (in_array($row['id'], $deletes, true)) {
                continue;
            }
            $item = $billItems->get($row['id']);

            if (! $item) {
                return back()->withErrors([
                    'items' => 'One of the selected line items does not belong to this bill.',
                ]);
            }

            $newPrice = round((float) $row['unit_price'], 2);
            $oldPrice = round((float) $item->unit_price, 2);
            $isExtraCharge = trim((string) ($item->description ?? '')) !== '';

            // Fixed prices come from the Dental services module. Extra charges
            // are custom bill lines, so they stay editable here.
            if (
                $newPrice !== $oldPrice
                && ! $isExtraCharge
                && strtolower($item->pricing_type ?? '') !== 'variable'
            ) {
                return back()->withErrors([
                    'items' => "'{$item->name}' uses fixed pricing. Change its price in the Dental services module.",
                ]);
            }

            if ($newPrice !== $oldPrice) {
                $priceChanges[] = ($item->name ?: 'Bill item')
                    .' '.$this->auditMoney($oldPrice)
                    .' → '.$this->auditMoney($newPrice);
            }

            $updates[] = [
                'id' => $item->id,
                'unit_price' => $newPrice,
                'subtotal' => round($newPrice * (int) $item->quantity, 2),
            ];
        }

        // Newly performed services become new line items on this bill. Fixed
        // pricing is locked to the current catalog price; variable-priced
        // services use the price entered in the adjust dialog.
        $inserts = [];
        $addedServices = [];
        $newItemRows = $validated['new_items'] ?? [];

        if ($newItemRows !== []) {
            $catalog = DB::table('services')
                ->whereIn('id', collect($newItemRows)->pluck('service_id')->all())
                ->select('id', 'name', 'price', 'pricing_type')
                ->get()
                ->keyBy('id');

            foreach ($newItemRows as $row) {
                $service = $catalog->get($row['service_id']);

                if (! $service) {
                    return back()->withErrors([
                        'items' => 'One of the selected services no longer exists.',
                    ]);
                }

                $quantity = max(1, (int) ($row['quantity'] ?? 1));
                $unitPrice = strtolower($service->pricing_type ?? '') === 'variable'
                    ? round((float) $row['unit_price'], 2)
                    : round((float) $service->price, 2);

                $inserts[] = [
                    'bill_id' => $bill->id,
                    'service_id' => $service->id,
                    'description' => null,
                    'quantity' => $quantity,
                    'unit_price' => $unitPrice,
                    'subtotal' => round($unitPrice * $quantity, 2),
                    'teeth' => null,
                    'is_added_service' => true,
                ];

                $addedServices[] = ($service->name ?: 'Service')
                    ." ×{$quantity} ({$this->auditMoney($unitPrice * $quantity)})";
            }
        }

        // Extra charges become custom line items under a service that belongs
        // to this appointment or bill (including services added in this same
        // adjustment), mirroring the guard in recordPayment.
        $extraChargeInserts = [];
        $extraChargeChanges = [];
        $extraChargeRows = $validated['extra_charges'] ?? [];

        if ($extraChargeRows !== []) {
            $allowedServiceIds = array_values(array_unique(array_merge(
                DB::table('appointment_service')
                    ->where('appointment_id', $bill->appointment_id)
                    ->pluck('service_id')
                    ->map(fn ($id) => (int) $id)
                    ->all(),
                $billItems->pluck('service_id')->map(fn ($id) => (int) $id)->all(),
                collect($newItemRows)->pluck('service_id')->map(fn ($id) => (int) $id)->all(),
            )));

            $chargeCatalog = DB::table('services')
                ->whereIn('id', collect($extraChargeRows)->pluck('service_id')->all())
                ->pluck('name', 'id');

            foreach ($extraChargeRows as $index => $charge) {
                if (! in_array((int) $charge['service_id'], $allowedServiceIds, true)) {
                    return back()->withErrors([
                        "extra_charges.$index.service_id" => 'The selected service is not part of this appointment or bill.',
                    ]);
                }

                $amount = round((float) $charge['amount'], 2);
                $description = trim($charge['description']);

                $extraChargeInserts[] = [
                    'bill_id' => $bill->id,
                    'service_id' => (int) $charge['service_id'],
                    'description' => $description,
                    'quantity' => 1,
                    'unit_price' => $amount,
                    'subtotal' => $amount,
                    'teeth' => null,
                    'is_added_service' => false,
                ];

                $extraChargeChanges[] = "extra charge {$description} under "
                    .($chargeCatalog->get((int) $charge['service_id']) ?? 'service')
                    ." ({$this->auditMoney($amount)})";
            }
        }

        // A bill must keep at least one service line; deleting every line
        // is a cancellation, which has its own flow.
        if ($billItems->count() - count($deletes) + count($inserts) + count($extraChargeInserts) < 1) {
            return back()->withErrors([
                'items' => 'A bill must keep at least one service line. Cancel the appointment instead if the whole bill should be removed.',
            ]);
        }

        DB::transaction(function () use ($bill, $updates, $inserts, $deletes, $extraChargeInserts) {
            // Lock and re-read the bill so a payment settling it concurrently
            // cannot be overwritten by this adjustment's recomputation.
            $lockedBill = DB::table('bills')->where('id', $bill->id)->lockForUpdate()->first();

            if ($lockedBill && strtolower($lockedBill->payment_status ?? '') === 'paid') {
                throw ValidationException::withMessages([
                    'message' => 'A paid bill cannot be adjusted. Paid bills are final; please contact an administrator if this payment needs correction.',
                ]);
            }

            foreach ($updates as $update) {
                DB::table('bill_items')
                    ->where('id', $update['id'])
                    ->where('bill_id', $bill->id)
                    ->update([
                        'unit_price' => $update['unit_price'],
                        'subtotal' => $update['subtotal'],
                        'updated_at' => Carbon::now(),
                    ]);
            }

            foreach ($inserts as $insert) {
                DB::table('bill_items')->insert($insert + [
                    'created_at' => Carbon::now(),
                    'updated_at' => Carbon::now(),
                ]);
            }

            foreach ($extraChargeInserts as $insert) {
                DB::table('bill_items')->insert($insert + [
                    'created_at' => Carbon::now(),
                    'updated_at' => Carbon::now(),
                ]);
            }

            if ($deletes !== []) {
                DB::table('bill_items')
                    ->where('bill_id', $bill->id)
                    ->whereIn('id', $deletes)
                    ->delete();
            }

            $subtotal = (float) DB::table('bill_items')
                ->where('bill_id', $bill->id)
                ->sum('subtotal');

            $discount = (float) ($lockedBill->discount ?? $bill->discount);
            $total = max(0, $subtotal - $discount);
            $paid = (float) ($lockedBill->amount_paid ?? $bill->amount_paid);
            $balance = max(0, $total - $paid);

            $status = 'unpaid';
            if ($balance <= 0) {
                $status = 'paid';
            } elseif ($paid > 0) {
                $status = 'partial';
            }

            DB::table('bills')->where('id', $bill->id)->update([
                'subtotal' => $subtotal,
                'total_amount' => $total,
                'balance' => $balance,
                'payment_status' => $status,
                'updated_at' => Carbon::now(),
            ]);
        });

        $freshBill = DB::table('bills')->where('id', $bill->id)->first();

        // Keep the appointment's mirrored financial fields in sync.
        $appointment = Appointment::find($bill->appointment_id);
        $autoCompleted = false;

        if ($appointment) {
            $appointment->syncFinancialsFromBill();

            $currentStatus = strtolower($appointment->visit_status ?? '');
            $activeStatuses = ['pending', 'confirmed', 'rescheduled', ''];

            if (
                strtolower($freshBill->payment_status ?? '') === 'paid'
                && in_array($currentStatus, $activeStatuses, true)
            ) {
                $appointment->visit_status = 'completed';
                $appointment->save();
                $autoCompleted = true;
            }
        }

        $allChanges = array_merge(
            $priceChanges,
            $extraChargeChanges,
            array_map(fn (string $added) => "added {$added}", $addedServices),
            array_map(fn (string $removed) => "removed {$removed}", $removedServices)
        );

        if ($allChanges !== []) {
            $shownChanges = array_slice($allChanges, 0, 5);
            $extraChanges = count($allChanges) - count($shownChanges);

            AuditLogger::record(
                'adjusted',
                'bill',
                $bill->id,
                "Adjusted Bill #{$billNumber} for {$patientName}: "
                    .implode('; ', $shownChanges)
                    .($extraChanges > 0 ? " and {$extraChanges} more" : '')
                    .". New total {$this->auditMoney($freshBill->total_amount)}; balance {$this->auditMoney($freshBill->balance)}."
            );
        }

        if ($autoCompleted && $appointment) {
            AuditLogger::record(
                'status_changed',
                'appointment',
                $appointment->id,
                "Automatically marked appointment #{$appointment->id} for {$patientName} as completed after Bill #{$billNumber} was settled."
            );
        }

        return redirect()->back()->with('success', 'Bill items updated successfully.');
    }

    /**
     * Display bill numbers consistently with the billing screens.
     */
    protected function auditBillNumber($billId): string
    {
        return str_pad((string) $billId, 4, '0', STR_PAD_LEFT);
    }

    /**
     * Format a peso amount for audit descriptions.
     */
    protected function auditMoney($amount): string
    {
        return '₱'.number_format((float) $amount, 2);
    }
}
