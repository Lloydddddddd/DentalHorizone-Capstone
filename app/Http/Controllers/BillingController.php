<?php

namespace App\Http\Controllers;

use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Inertia\Inertia;
use Carbon\Carbon;
use App\Models\Appointment;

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
                'patient_name' => $bill->patient_name,
                'service' => $mainService,
                'billing_date' => $bill->billing_date,
                'subtotal' => (float) $bill->subtotal,
                'discount' => (float) $bill->discount,
                'total_amount' => (float) $bill->total_amount,
                'amount_paid' => (float) $bill->amount_paid,
                'balance' => (float) $bill->balance,
                'payment_status' => $bill->payment_status,
                'items' => $items,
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
            'amount' => 'required|numeric|min:0.01',
            'payment_method' => 'required|string',
        ]);

        // Get the current bill
        $bill = DB::table('bills')->where('id', $billId)->first();

        if (!$bill) {
            return back()->withErrors(['message' => 'Bill not found.']);
        }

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

        // Prevent overpayment
        if ($validated['amount'] > $bill->balance) {
            return back()->withErrors(['amount' => 'Payment amount cannot exceed the remaining balance.']);
        }

        // Insert the payment record
        DB::table('payments')->insert([
            'bill_id' => $bill->id,
            'amount' => $validated['amount'],
            'payment_method' => $validated['payment_method'],
            'payment_date' => Carbon::now(),
            'created_at' => Carbon::now(),
            'updated_at' => Carbon::now(),
        ]);

        // Calculate new totals
        $newAmountPaid = $bill->amount_paid + $validated['amount'];
        $newBalance = $bill->total_amount - $newAmountPaid;
        
        // Determine status
        $status = 'partial';
        if ($newBalance <= 0) {
            $status = 'paid';
            $newBalance = 0; 
        }

        // Update the bill
        DB::table('bills')->where('id', $bill->id)->update([
            'amount_paid' => $newAmountPaid,
            'balance' => $newBalance,
            'payment_status' => $status,
            'updated_at' => Carbon::now(),
        ]);

        // Mirror the payment onto the appointment so its balance matches the
        // bill immediately.
        $appointment = Appointment::find($bill->appointment_id);
        if ($appointment) {
            $appointment->syncFinancialsFromBill();

            // A fully settled visit is finished, so move it out of the active
            // list. Cancelled and already-missed visits keep their status.
            $currentStatus = strtolower($appointment->visit_status ?? '');
            $activeStatuses = ['pending', 'confirmed', 'rescheduled', ''];

            if ($status === 'paid' && in_array($currentStatus, $activeStatuses, true)) {
                $appointment->visit_status = 'completed';
                $appointment->save();
            }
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
                'bill_items.quantity',
                'bill_items.unit_price',
                'services.name',
                'services.pricing_type'
            )
            ->get()
            ->keyBy('id');

        $isAdmin = (bool) ($request->user()?->is_admin);

        $updates = [];

        foreach ($validated['items'] as $row) {
            $item = $billItems->get($row['id']);

            if (! $item) {
                return back()->withErrors([
                    'items' => 'One of the selected line items does not belong to this bill.',
                ]);
            }

            $newPrice = round((float) $row['unit_price'], 2);
            $oldPrice = round((float) $item->unit_price, 2);

            if (
                $newPrice !== $oldPrice
                && strtolower($item->pricing_type ?? '') !== 'variable'
                && ! $isAdmin
            ) {
                return back()->withErrors([
                    'items' => "'{$item->name}' uses fixed pricing. Only an administrator can change it.",
                ]);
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

        // Keep the appointment's mirrored financial fields in sync.
        $appointment = Appointment::find($bill->appointment_id);
        if ($appointment) {
            $appointment->syncFinancialsFromBill();

            $freshBill = DB::table('bills')->where('id', $bill->id)->first();
            $currentStatus = strtolower($appointment->visit_status ?? '');
            $activeStatuses = ['pending', 'confirmed', 'rescheduled', ''];

            if (
                strtolower($freshBill->payment_status ?? '') === 'paid'
                && in_array($currentStatus, $activeStatuses, true)
            ) {
                $appointment->visit_status = 'completed';
                $appointment->save();
            }
        }

        return redirect()->back()->with('success', 'Bill items updated successfully.');
    }
}