<?php

namespace App\Http\Controllers\PatientPortal;

use App\Http\Controllers\Controller;
use App\Models\Service;
use Carbon\Carbon;
use Illuminate\Http\Request;
use Inertia\Inertia;

class PortalController extends Controller
{
    public function dashboard(Request $request)
    {
        $patient = $request->user('patient');

        $appointments = $patient->appointments()
            ->with('services')
            ->orderBy('id')
            ->get()
            ->map(function ($appointment) {
                $schedule = $appointment->getRawOriginal('next_appointment')
                    ?? $appointment->getRawOriginal('date_of_visit');

                return [
                    'id' => $appointment->id,
                    'status' => $appointment->visit_status,
                    'complaint' => $appointment->complaint,
                    'schedule' => $schedule
                        ? Carbon::parse($schedule)->timezone('Asia/Manila')->format('M d, Y h:i A')
                        : null,
                    'services' => $appointment->services->map(fn ($service) => [
                        'name' => $service->name,
                        'teeth' => $this->decodeTeeth($service->pivot->teeth ?? null),
                    ])->values(),
                ];
            })
            ->values();

        $bills = $patient->bills()
            ->with(['items.service', 'payments', 'appointment'])
            ->orderBy('id')
            ->get()
            ->map(function ($bill) {
                $appointmentStatus = strtolower((string) ($bill->appointment?->visit_status ?? ''));
                $isCancelled = strtolower((string) $bill->payment_status) === 'cancelled'
                    || in_array($appointmentStatus, ['cancelled', 'canceled'], true);

                return [
                    'id' => $bill->id,
                    'appointment_id' => $bill->appointment_id,
                    'appointment_status' => $bill->appointment?->visit_status,
                    'is_cancelled' => $isCancelled,
                    'billing_date' => $bill->billing_date
                        ? Carbon::parse($bill->billing_date)->timezone('Asia/Manila')->format('M d, Y')
                        : null,
                    'subtotal' => (float) $bill->subtotal,
                    'discount' => (float) $bill->discount,
                    'total_amount' => (float) $bill->total_amount,
                    'amount_paid' => (float) $bill->amount_paid,
                    'balance' => (float) $bill->balance,
                    'payment_status' => $bill->payment_status,
                    'items' => $bill->items->map(fn ($item) => [
                        'name' => $item->service?->name ?? 'Service',
                        'quantity' => (int) $item->quantity,
                        'unit_price' => (float) $item->unit_price,
                        'subtotal' => (float) $item->subtotal,
                        'teeth' => $this->decodeTeeth($item->teeth ?? null),
                    ])->values(),
                    'payments' => $bill->payments->map(fn ($payment) => [
                        'id' => $payment->id,
                        'amount' => (float) $payment->amount,
                        'method' => $payment->payment_method,
                        'date' => $payment->payment_date
                            ? Carbon::parse($payment->payment_date)->timezone('Asia/Manila')->format('M d, Y')
                            : null,
                    ])->values(),
                ];
            })
            ->values();

        $outstandingBalance = (float) $bills
            ->reject(fn ($bill) => $bill['is_cancelled'])
            ->sum('balance');

        return Inertia::render('PatientPortal/Dashboard', [
            'patient' => [
                'name' => $patient->patient_name,
                'email' => $patient->email,
                'phone' => $patient->telephone,
                'address' => $patient->address,
                'occupation' => $patient->occupation,
                'age' => $patient->age,
            ],
            'appointments' => $appointments,
            'bills' => $bills,
            'outstandingBalance' => $outstandingBalance,
        ]);
    }

    public function bookForm(Request $request)
    {
        return Inertia::render('PatientPortal/Book', [
            'patient' => [
                'name' => $request->user('patient')->patient_name,
                'email' => $request->user('patient')->email,
            ],
            'services' => Service::orderBy('name')->get(['id', 'name', 'price', 'duration']),
        ]);
    }

    private function decodeTeeth(mixed $teeth): array
    {
        if (blank($teeth)) {
            return [];
        }

        if (is_array($teeth)) {
            return $teeth;
        }

        $decoded = json_decode((string) $teeth, true);

        return is_array($decoded) ? $decoded : [$teeth];
    }
}
