<?php

namespace App\Http\Controllers;

use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Inertia\Inertia;
use Carbon\Carbon;
use App\Models\Appointment;
use App\Services\AuditLogger;
use Illuminate\Validation\ValidationException;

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
                ->select(
                    'bill_items.id as item_id',
                    'bill_items.service_id',
                    'bill_items.description',
                    'services.name',
                    'services.pricing_type',
                    'bill_items.quantity as qty',
                    'bill_items.unit_price',
                    'bill_items.subtotal',
                    'bill_items.teeth'
                )
                ->get()
                ->map(function ($item) {
                    $item->teeth = $item->teeth
                        ? (json_decode($item->teeth, true) ?: [])
                        : [];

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

        return Inertia::render('Billing/Index', [
            'bills' => $formattedBills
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

        $extraCharges = $validated['extra_charges'] ?? [];
        $extraChargeCount = count($extraCharges);
        $extraChargeTotal = round((float) collect($extraCharges)->sum('amount'), 2);

        // Extra charges must point at a service that belongs to this
        // appointment; otherwise they would show up under an unrelated service.
        $appointmentServiceIds = DB::table('appointment_service')
            ->where('appointment_id', $bill->appointment_id)
            ->pluck('service_id')
            ->map(fn ($id) => (int) $id)
            ->all();

        foreach ($extraCharges as $index => $charge) {
            if (! in_array((int) $charge['service_id'], $appointmentServiceIds, true)) {
                return back()->withErrors([
                    "extra_charges.$index.service_id" => 'The selected service is not part of this appointment.',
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
                DB::table('payments')->insert([
                    'bill_id' => $bill->id,
                    'amount' => $paymentAmount,
                    'payment_method' => $validated['payment_method'],
                    'payment_date' => Carbon::now(),
                    'created_at' => Carbon::now(),
                    'updated_at' => Carbon::now(),
                ]);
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
            'items'              => 'required|array|min:1',
            'items.*.id'         => 'required|integer|exists:bill_items,id',
            'items.*.unit_price' => 'required|numeric|min:0',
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

        $billItems = DB::table('bill_items')
            ->join('services', 'bill_items.service_id', '=', 'services.id')
            ->where('bill_items.bill_id', $bill->id)
            ->select(
                'bill_items.id',
                'bill_items.description',
                'bill_items.quantity',
                'bill_items.unit_price',
                'services.name',
                'services.pricing_type'
            )
            ->get()
            ->keyBy('id');

        $updates = [];
        $priceChanges = [];

        foreach ($validated['items'] as $row) {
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
                'id'         => $item->id,
                'unit_price' => $newPrice,
                'subtotal'   => round($newPrice * (int) $item->quantity, 2),
            ];
        }

        DB::transaction(function () use ($bill, $updates) {
            foreach ($updates as $update) {
                DB::table('bill_items')
                    ->where('id', $update['id'])
                    ->where('bill_id', $bill->id)
                    ->update([
                        'unit_price' => $update['unit_price'],
                        'subtotal'   => $update['subtotal'],
                        'updated_at' => Carbon::now(),
                    ]);
            }

            $subtotal = (float) DB::table('bill_items')
                ->where('bill_id', $bill->id)
                ->sum('subtotal');

            $discount = (float) $bill->discount;
            $total = max(0, $subtotal - $discount);
            $paid = (float) $bill->amount_paid;
            $balance = max(0, $total - $paid);

            $status = 'unpaid';
            if ($balance <= 0) {
                $status = 'paid';
            } elseif ($paid > 0) {
                $status = 'partial';
            }

            DB::table('bills')->where('id', $bill->id)->update([
                'subtotal'       => $subtotal,
                'total_amount'   => $total,
                'balance'        => $balance,
                'payment_status' => $status,
                'updated_at'     => Carbon::now(),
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

        if ($priceChanges !== []) {
            $shownChanges = array_slice($priceChanges, 0, 5);
            $extraChanges = count($priceChanges) - count($shownChanges);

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