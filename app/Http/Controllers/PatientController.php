<?php

namespace App\Http\Controllers;

use App\Models\ArchivedPatient;
use App\Models\Patient;
use App\Services\AuditLogger;
use App\Services\PatientAccountMailer;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Redirect;
use Inertia\Inertia;

class PatientController extends Controller
{
    /**
     * Display a listing of the resource.
     */
    public function index(Request $request)
    {
        $search = $request->input('q');
        $sort = $request->input('sort', 'name');

        $query = Patient::query();

        if ($sort === 'date') {
            $query->orderBy('created_at', 'desc');
        } elseif ($sort === 'name_desc') {
            $query->orderBy('patient_name', 'desc');
        } else {
            $query->orderBy('patient_name', 'asc');
        }

        if ($search) {
            $query->where(function ($q) use ($search) {
                $q->where('patient_name', 'like', "%{$search}%")
                    ->orWhere('telephone', 'like', "%{$search}%")
                    ->orWhere('email', 'like', "%{$search}%")
                    ->orWhere('occupation', 'like', "%{$search}%");
            });
        }

        $patients = $query->paginate(20)->withQueryString();

        // Total unfiltered count — kept in sync with what DashboardController reports
        $totalPatients = Patient::count();

        return Inertia::render('Patients/Index', [
            'patients' => $patients,
            'totalPatients' => $totalPatients,
            'q' => $search,
            'sort' => $sort,
        ]);
    }

    /**
     * Store a newly created resource in storage.
     */
    public function store(Request $request, PatientAccountMailer $mailer)
    {
        $data = $request->validate([
            'patient_name' => 'required|string|max:100',
            'age' => 'nullable|integer',
            'occupation' => 'nullable|string|max:100',
            'telephone' => 'nullable|string|max:50',
            'address' => 'nullable|string|max:200',
            'email' => $this->emailRule(),
        ]);

        // Normalize optional age values so they write cleanly to the database.
        $data['age'] = $data['age'] === '' ? 0 : $data['age'];

        $patient = Patient::create($data);

        if ($patient->shouldReceiveActivationEmail()) {
            $mailer->sendSetPasswordLink($patient);
        }

        AuditLogger::record(
            'created',
            'patient',
            $patient->id,
            "Created patient \"{$patient->patient_name}\" (#{$patient->id})."
        );

        return Redirect::route('patients.index')->with('success', 'Patient created.');
    }

    /**
     * Display the specified resource.
     */
    public function show(string $id)
    {
        $patient = Patient::findOrFail($id);

        return Inertia::render('Patients/Show', [
            'patient' => $patient,
        ]);
    }

    /**
     * Return the patient's visit record: services availed, payment history,
     * and outstanding balances. Bills are the source of truth so the numbers
     * always match the Billing module.
     */
    public function visitRecord(string $id)
    {
        $patient = Patient::findOrFail($id);

        $bills = DB::table('bills')
            ->leftJoin('appointments', 'bills.appointment_id', '=', 'appointments.id')
            ->where('bills.patient_id', $patient->id)
            ->select(
                'bills.id',
                'bills.appointment_id',
                'bills.subtotal',
                'bills.discount',
                'bills.total_amount',
                'bills.amount_paid',
                'bills.balance',
                'bills.payment_status',
                'bills.billing_date',
                'appointments.visit_status as appointment_status',
                'appointments.date_of_visit'
            )
            ->orderByDesc('bills.billing_date')
            ->orderByDesc('bills.id')
            ->get();

        $billIds = $bills->pluck('id')->all();

        $items = empty($billIds)
            ? collect()
            : DB::table('bill_items')
                ->join('services', 'bill_items.service_id', '=', 'services.id')
                ->whereIn('bill_items.bill_id', $billIds)
                ->select(
                    'bill_items.id',
                    'bill_items.bill_id',
                    'bill_items.service_id',
                    'bill_items.description',
                    'bill_items.quantity',
                    'bill_items.unit_price',
                    'bill_items.subtotal',
                    'bill_items.teeth',
                    'services.name',
                    'services.pricing_type'
                )
                ->orderBy('bill_items.id')
                ->get()
                ->groupBy('bill_id');

        $payments = empty($billIds)
            ? collect()
            : DB::table('payments')
                ->whereIn('bill_id', $billIds)
                ->orderByDesc('payment_date')
                ->orderByDesc('id')
                ->get()
                ->groupBy('bill_id');

        $visits = $bills->map(function ($bill) use ($items, $payments) {
            $billItems = $items->get($bill->id, collect());
            $billPayments = $payments->get($bill->id, collect());

            $appointmentStatus = strtolower($bill->appointment_status ?? '');
            $paymentStatus = strtolower($bill->payment_status ?? '');
            $isCancelled = $paymentStatus === 'cancelled'
                || in_array($appointmentStatus, ['cancelled', 'canceled'], true);

            $services = $billItems->map(function ($item) {
                return [
                    'id' => $item->id,
                    'service_id' => $item->service_id,
                    'name' => $item->name,
                    'description' => $item->description,
                    'pricing_type' => $item->pricing_type,
                    'quantity' => (float) $item->quantity,
                    'unit_price' => (float) $item->unit_price,
                    'subtotal' => (float) $item->subtotal,
                    'teeth' => $item->teeth
                        ? (json_decode($item->teeth, true) ?: [])
                        : [],
                ];
            })->values();

            return [
                'bill_id' => $bill->id,
                'appointment_id' => $bill->appointment_id,
                'visit_date' => $bill->date_of_visit ?: $bill->billing_date,
                'billing_date' => $bill->billing_date,
                'appointment_status' => $bill->appointment_status,
                'payment_status' => $isCancelled ? 'cancelled' : $bill->payment_status,
                'is_cancelled' => $isCancelled,
                'subtotal' => (float) $bill->subtotal,
                'discount' => (float) $bill->discount,
                'total_amount' => (float) $bill->total_amount,
                'amount_paid' => (float) $bill->amount_paid,
                'balance' => $isCancelled ? 0.0 : (float) $bill->balance,
                'services' => $services,
                'payments' => $billPayments->map(function ($payment) {
                    return [
                        'id' => $payment->id,
                        'amount' => (float) $payment->amount,
                        'payment_method' => $payment->payment_method,
                        'payment_date' => $payment->payment_date,
                    ];
                })->values(),
            ];
        })->values();

        // Cancelled visits are shown for history but never counted toward
        // billed revenue, collected payments, or outstanding balances.
        $activeVisits = $visits->where('is_cancelled', false);

        $paymentHistory = $visits
            ->flatMap(function ($visit) {
                return collect($visit['payments'])->map(function ($payment) use ($visit) {
                    return [
                        'id' => $payment['id'],
                        'bill_id' => $visit['bill_id'],
                        'visit_date' => $visit['visit_date'],
                        'payment_date' => $payment['payment_date'],
                        'payment_method' => $payment['payment_method'],
                        'amount' => $payment['amount'],
                        'is_cancelled' => $visit['is_cancelled'],
                    ];
                });
            })
            ->sortByDesc('payment_date')
            ->values();

        return response()->json([
            'patient' => [
                'id' => $patient->id,
                'patient_name' => $patient->patient_name,
                'age' => $patient->age,
                'telephone' => $patient->telephone,
                'email' => $patient->email,
                'address' => $patient->address,
                'occupation' => $patient->occupation,
            ],
            'summary' => [
                'total_visits' => $visits->count(),
                'completed_visits' => $activeVisits->count(),
                'total_billed' => round($activeVisits->sum('total_amount'), 2),
                'total_paid' => round($activeVisits->sum('amount_paid'), 2),
                'outstanding_balance' => round($activeVisits->sum('balance'), 2),
            ],
            'visits' => $visits,
            'payment_history' => $paymentHistory,
        ]);
    }

    /**
     * Show the form for creating a new resource.
     */
    public function create()
    {
        return Inertia::render('Patients/Form', [
            'patient' => new Patient,
        ]);
    }

    /**
     * Show the form for editing the specified resource.
     */
    public function edit(string $id)
    {
        $patient = Patient::findOrFail($id);

        return Inertia::render('Patients/Form', [
            'patient' => $patient,
        ]);
    }

    /**
     * Update the specified resource in storage.
     */
    public function update(Request $request, string $id, PatientAccountMailer $mailer)
    {
        $patient = Patient::findOrFail($id);
        $previousEmail = $patient->email;

        $data = $request->validate([
            'patient_name' => 'required|string|max:100',
            'age' => 'nullable|integer',
            'occupation' => 'nullable|string|max:100',
            'telephone' => 'nullable|string|max:50',
            'address' => 'nullable|string|max:200',
            'email' => $this->emailRule($patient->id),
        ]);

        $data['age'] = $data['age'] === '' ? 0 : $data['age'];

        $before = $patient->only([
            'patient_name',
            'age',
            'occupation',
            'telephone',
            'address',
            'email',
        ]);

        $patient->update($data);

        if ($patient->email !== $previousEmail && $patient->shouldReceiveActivationEmail()) {
            $mailer->sendSetPasswordLink($patient);
        }

        $changes = AuditLogger::changes($before, $patient->only(array_keys($before)), [
            'patient_name' => 'name',
            'age' => 'age',
            'occupation' => 'occupation',
            'telephone' => 'contact number',
            'address' => 'address',
            'email' => 'email',
        ]);

        AuditLogger::record(
            'updated',
            'patient',
            $patient->id,
            "Updated patient \"{$patient->patient_name}\" (#{$patient->id})"
                .($changes !== '' ? ": {$changes}." : ' (no field changes).')
        );

        return Redirect::route('patients.index')->with('success', 'Patient updated.');
    }

    /**
     * Remove the specified resource from storage.
     */
    public function destroy(string $id)
    {
        $patient = Patient::findOrFail($id);
        $patientId = $patient->id;
        $patientName = $patient->patient_name;

        $patient->delete();

        AuditLogger::record(
            'deleted',
            'patient',
            $patientId,
            "Deleted patient \"{$patientName}\" (#{$patientId})."
        );

        return Redirect::route('patients.index')->with('success', 'Patient deleted.');
    }

    /**
     * Archive the specified patient (copy to archived_patients and delete original).
     */
    public function archive(string $id)
    {
        $patient = Patient::findOrFail($id);

        // Copy patient data into archived_patients table
        DB::table('archived_patients')->insert([
            'patient_name' => $patient->patient_name,
            'address' => $patient->address ?? '',
            'telephone' => $patient->telephone ?? '',
            'age' => $patient->age ?? 0,
            'occupation' => $patient->occupation ?? '',
            'complaint' => $patient->complaint ?? '',
            'date_of_visit' => $patient->date_of_visit ?? now(),
            'next_appointment' => $patient->next_appointment,
            'service' => $patient->service ?? '',
            'patient_status' => 'Inactive',
            'visit_status' => $patient->visit_status ?? 'none',
            'status' => 'inactive',
            'email' => $patient->email ?? null,
            'debit' => $patient->debit ?? 0,
            'credit' => $patient->credit ?? 0,
            'user_id' => $patient->user_id ?? 1, // Default to 1 if user_id is null
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        // Remove original patient
        $patientId = $patient->id;
        $patientName = $patient->patient_name;
        $patient->delete();

        AuditLogger::record(
            'archived',
            'patient',
            $patientId,
            "Archived patient \"{$patientName}\" (#{$patientId})."
        );

        return Redirect::route('patients.index')->with('success', 'Patient archived successfully.');
    }

    /**
     * Display a listing of archived patients.
     */
    public function archivedIndex(Request $request)
    {
        $search = $request->input('q');
        $sort = $request->input('sort', 'name');

        $query = ArchivedPatient::query();

        if ($sort === 'date') {
            $query->orderBy('created_at', 'desc');
        } elseif ($sort === 'name_desc') {
            $query->orderBy('patient_name', 'desc');
        } else {
            $query->orderBy('patient_name', 'asc');
        }

        if ($search) {
            $query->where(function ($q) use ($search) {
                $q->where('patient_name', 'like', "%{$search}%")
                    ->orWhere('telephone', 'like', "%{$search}%")
                    ->orWhere('email', 'like', "%{$search}%")
                    ->orWhere('occupation', 'like', "%{$search}%");
            });
        }

        $archived = $query->paginate(20)->withQueryString();

        return Inertia::render('ArchivedPatients/Index', [
            'archivedPatients' => $archived,
            'q' => $search,
            'sort' => $sort,
        ]);
    }

    /**
     * Restore an archived patient back into patients table.
     */
    public function restore(string $id)
    {
        $arch = ArchivedPatient::findOrFail($id);

        $data = [
            'patient_name' => $arch->patient_name,
            'address' => $arch->address,
            'telephone' => $arch->telephone,
            'age' => $arch->age,
            'occupation' => $arch->occupation,
            'complaint' => $arch->complaint,
            'date_of_visit' => $arch->date_of_visit ?? now(),
            'next_appointment' => $arch->next_appointment,
            'service' => $arch->service,
            'patient_status' => 'Active',
            'visit_status' => $arch->visit_status ?? 'none',
            'status' => 'active',
            'debit' => $arch->debit ?? 0,
            'credit' => $arch->credit ?? 0,
            'email' => $arch->email ?? null,
        ];

        $patient = Patient::create($data);
        $archivedId = $arch->id;

        $arch->delete();

        AuditLogger::record(
            'restored',
            'patient',
            $patient->id,
            "Restored patient \"{$patient->patient_name}\" (#{$patient->id}) from archived record #{$archivedId}."
        );

        return Redirect::route('archived-patients.index')->with('success', 'Patient restored.');
    }

    /**
     * One email identifies exactly one Patient (the portal login ID).
     * Comparison is case-insensitive, matching the booking duplicate check.
     */
    private function emailRule(?int $ignorePatientId = null): array
    {
        return [
            'nullable',
            'email',
            'max:150',
            function (string $attribute, mixed $value, \Closure $fail) use ($ignorePatientId) {
                if (blank($value)) {
                    return;
                }

                $existing = Patient::findByEmail($value);

                if ($existing && $existing->id !== $ignorePatientId) {
                    $fail('This email is already registered to another patient.');
                }
            },
        ];
    }
}
