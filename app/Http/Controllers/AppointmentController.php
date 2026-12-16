<?php

namespace App\Http\Controllers;

use App\Models\Appointment;
use App\Models\DentistAvailability;
use App\Models\Patient;
use App\Models\Service;
use App\Services\AuditLogger;
use App\Services\PatientAccountMailer;
use Carbon\Carbon;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class AppointmentController extends Controller
{
    public function index(Request $request)
    {
        $query = Appointment::with(['patient', 'services']);
        $now = Carbon::now();
        // Rows without a follow-up use their date of visit as the schedule date.
        $appointmentAt = 'COALESCE(next_appointment, date_of_visit)';

        $tab = $request->input('tab');
        if ($tab === 'upcoming') {
            $query->whereRaw("{$appointmentAt} > ?", [$now->toDateTimeString()])
                ->where('visit_status', '!=', 'cancelled');
        } elseif ($tab === 'missed') {
            $query->whereRaw("{$appointmentAt} < ?", [$now->toDateTimeString()])
                ->where('visit_status', '!=', 'cancelled');
        }

        if ($request->filled('search')) {
            $search = $request->input('search');
            $query->whereHas('patient', function ($q) use ($search) {
                $q->where('patient_name', 'like', "%{$search}%");
            });
        }

        if ($request->filled('status')) {
            $query->where('visit_status', $request->input('status'));
        }

        $query->orderByRaw("{$appointmentAt} desc");

        $appointments = $query->paginate(10)->withQueryString();
        $appointments->through(fn (Appointment $a) => $this->mapAppointment($a));

        return inertia('Appointments/Pages/Index', [
            'appointments' => $appointments,
            'appointmentStats' => $this->buildStats(),
            'patients' => $this->patientOptions(),
            'services' => $this->serviceOptions(),
            'filters' => $request->only(['search', 'status', 'tab', 'sort', 'direction']),
        ]);
    }

    public function upcoming(Request $request)
    {
        $now = Carbon::now();
        $appointmentAt = 'COALESCE(next_appointment, date_of_visit)';

        $query = Appointment::with(['patient', 'services'])
            ->whereRaw("{$appointmentAt} > ?", [$now->toDateTimeString()])
            ->where('visit_status', '!=', 'cancelled');

        if ($request->filled('search')) {
            $search = $request->input('search');
            $query->whereHas('patient', function ($q) use ($search) {
                $q->where('patient_name', 'like', "%{$search}%");
            });
        }

        if ($request->filled('status')) {
            $query->where('visit_status', $request->input('status'));
        }

        $appointments = $query->orderByRaw("{$appointmentAt} asc")
            ->paginate(10)
            ->withQueryString();
        $appointments->through(fn (Appointment $a) => $this->mapAppointment($a));

        return inertia('Appointments/Pages/Upcoming', [
            'appointments' => $appointments,
            'appointmentStats' => $this->buildStats(),
            'patients' => $this->patientOptions(),
            'services' => $this->serviceOptions(),
            'filters' => $request->only(['search', 'status']),
        ]);
    }

    public function missed(Request $request)
    {
        $now = Carbon::now();
        $appointmentAt = 'COALESCE(next_appointment, date_of_visit)';

        $query = Appointment::with(['patient', 'services'])
            ->whereRaw("{$appointmentAt} < ?", [$now->toDateTimeString()])
            ->where('visit_status', '!=', 'cancelled');

        if ($request->filled('search')) {
            $search = $request->input('search');
            $query->whereHas('patient', function ($q) use ($search) {
                $q->where('patient_name', 'like', "%{$search}%");
            });
        }

        if ($request->filled('status')) {
            $query->where('visit_status', $request->input('status'));
        }

        $appointments = $query->orderByRaw("{$appointmentAt} desc")
            ->paginate(10)
            ->withQueryString();
        $appointments->through(fn (Appointment $a) => $this->mapAppointment($a));

        return inertia('Appointments/Pages/Missed', [
            'appointments' => $appointments,
            'appointmentStats' => $this->buildStats(),
            'patients' => $this->patientOptions(),
            'services' => $this->serviceOptions(),
            'filters' => $request->only(['search', 'status']),
        ]);
    }

    protected function mapAppointment(Appointment $appt): array
    {
        $rawNextAppointment = $appt->getRawOriginal('next_appointment');
        $rawDateOfVisit = $appt->getRawOriginal('date_of_visit');

        $serviceNames = $appt->services->isNotEmpty()
            ? $appt->services->pluck('name')->join(', ')
            : '—';

        $balance = is_null($appt->balance) ? 0.0 : (float) $appt->balance;

        return [
            'id' => $appt->id,
            'patient_id' => $appt->patient_id,
            'complaint' => $appt->complaint,
            'date_of_visit' => $rawDateOfVisit,
            'date_of_visit_raw' => $rawDateOfVisit,
            'date_of_visit_input' => $rawDateOfVisit
                ? Carbon::parse($rawDateOfVisit)->format('Y-m-d\TH:i')
                : null,
            'next_appointment' => $rawNextAppointment,
            'next_appointment_raw' => $rawNextAppointment ?: $rawDateOfVisit,
            'next_appointment_input' => $rawNextAppointment
                ? Carbon::parse($rawNextAppointment)->format('Y-m-d\TH:i')
                : null,
            'visit_status' => $appt->visit_status,
            'appointment_status' => $appt->appointment_status ?? $appt->visit_status,
            'note' => $appt->note,
            'debit' => (float) $appt->debit,
            'credit' => (float) $appt->credit,
            'balance' => $balance,
            'patient_name' => $appt->patient?->patient_name ?? '—',
            'patient_phone' => $appt->patient?->telephone,
            'service' => $serviceNames,
            'services' => $appt->services->map(fn (Service $service) => [
                'id' => $service->id,
                'name' => $service->name,
                'price' => (float) $service->price,
                'duration_minutes' => $service->effectiveDuration(),
                'note' => $service->pivot?->note,
                'teeth' => $this->decodeTeeth($service->pivot?->teeth),
            ])->values()->all(),
            'fullComplaint' => $appt->complaint,
            'fullNote' => $appt->note,
        ];
    }

    protected function buildStats(): array
    {
        $now = Carbon::now();

        $dayStart = $now->copy()->startOfDay();
        $dayEnd = $now->copy()->endOfDay();
        $weekEnd = $now->copy()->addDays(7)->endOfDay();

        $today = Appointment::whereRaw('COALESCE(next_appointment, date_of_visit) BETWEEN ? AND ?', [
            $dayStart->toDateTimeString(),
            $dayEnd->toDateTimeString(),
        ])
            ->where('visit_status', '!=', 'cancelled')
            ->count();

        $remainingToday = Appointment::whereRaw('COALESCE(next_appointment, date_of_visit) BETWEEN ? AND ?', [
            $dayStart->toDateTimeString(),
            $dayEnd->toDateTimeString(),
        ])
            ->whereIn('visit_status', ['pending', 'confirmed'])
            ->whereRaw('COALESCE(next_appointment, date_of_visit) > ?', [$now->toDateTimeString()])
            ->count();

        $upcoming = Appointment::whereRaw('COALESCE(next_appointment, date_of_visit) BETWEEN ? AND ?', [
            $now->toDateTimeString(),
            $weekEnd->toDateTimeString(),
        ])
            ->where('visit_status', '!=', 'cancelled')
            ->count();

        $pending = Appointment::where('visit_status', 'pending')->count();

        return [
            'today' => $today,
            'remaining_today' => $remainingToday,
            'upcoming' => $upcoming,
            'pending' => $pending,
        ];
    }

    protected function patientOptions()
    {
        return Patient::select('id', 'patient_name')->orderBy('patient_name')->get();
    }

    protected function serviceOptions()
    {
        return Service::select('id', 'name', 'price')->orderBy('name')->get();
    }

    public function store(Request $request)
    {
        $validated = $request->validate([
            'patient_id' => 'required|exists:patients,id',
            'complaint' => 'required|string|max:200',
            'date_of_visit' => 'required|date',
            'next_appointment' => 'nullable|date',
            'no_next_appointment' => 'nullable|boolean',
            'visit_status' => 'required|in:pending,confirmed,rescheduled,missed,completed,cancelled',
            'debit' => 'nullable|numeric|min:0',
            'credit' => 'nullable|numeric|min:0',
            'balance' => 'nullable|numeric',
            'note' => 'nullable|string|max:500',
            'services' => 'required|array|min:1',
            'services.*.id' => 'required|exists:services,id',
            'services.*.note' => 'nullable|string|max:500',
            'services.*.teeth' => 'nullable|array',
            'services.*.teeth.*' => 'integer|between:1,32',
        ]);

        if ($request->boolean('no_next_appointment')) {
            $validated['next_appointment'] = null;
        } elseif ($request->filled('next_appointment')) {
            $validated['next_appointment'] = Carbon::parse($request->input('next_appointment'));
        }

        $validated['balance'] = ($validated['debit'] ?? 0) - ($validated['credit'] ?? 0);

        // The slot an appointment occupies is its next appointment, falling
        // back to its date of visit. Validate future slots against the same
        // availability data as the public booking page. Past dates are exempt
        // so staff can still back-fill visit history.
        $hasNextAppointment = ! empty($validated['next_appointment']);
        $scheduledAt = $hasNextAppointment
            ? Carbon::parse($validated['next_appointment'])
            : Carbon::parse($validated['date_of_visit']);
        $scheduleField = $hasNextAppointment ? 'next_appointment' : 'date_of_visit';
        $totalDuration = $this->servicesDuration($validated['services']);

        if ($scheduledAt->isFuture()) {
            if ($error = $this->scheduledSlotError($scheduledAt, null, null, $hasNextAppointment, $totalDuration)) {
                return redirect()->back()->withErrors([
                    $scheduleField => $error,
                ])->withInput();
            }
        }

        $appointment = Appointment::create([
            'patient_id' => $validated['patient_id'],
            'complaint' => $validated['complaint'],
            'date_of_visit' => $validated['date_of_visit'],
            'next_appointment' => $validated['next_appointment'],
            'visit_status' => $validated['visit_status'],
            'debit' => $validated['debit'] ?? 0,
            'credit' => $validated['credit'] ?? 0,
            'balance' => $validated['balance'],
            'note' => $validated['note'] ?? null,
        ]);

        foreach ($validated['services'] as $srv) {
            $teeth = $this->normalizeTeeth($srv['teeth'] ?? []);

            $appointment->services()->attach($srv['id'], [
                'note' => $srv['note'] ?? null,
                'teeth' => $teeth ? json_encode($teeth) : null,
            ]);
        }

        // BILLING
        $subtotal = $appointment->services->sum('price');
        if ($subtotal > 0) {
            $billId = DB::table('bills')->insertGetId([
                'patient_id' => $appointment->patient_id,
                'appointment_id' => $appointment->id,
                'subtotal' => $subtotal,
                'discount' => 0,
                'total_amount' => $subtotal,
                'amount_paid' => $validated['credit'] ?? 0,
                'balance' => $subtotal - ($validated['credit'] ?? 0),
                'payment_status' => ($validated['credit'] ?? 0) >= $subtotal ? 'paid' : (($validated['credit'] ?? 0) > 0 ? 'partial' : 'unpaid'),
                'billing_date' => now(),
                'created_at' => now(),
                'updated_at' => now(),
            ]);

            foreach ($appointment->services as $service) {
                DB::table('bill_items')->insert([
                    'bill_id' => $billId,
                    'service_id' => $service->id,
                    'quantity' => 1,
                    'unit_price' => $service->price,
                    'subtotal' => $service->price,
                    'teeth' => $service->pivot->teeth ?? null,
                    'created_at' => now(),
                    'updated_at' => now(),
                ]);
            }
        }

        // A visit created already marked cancelled should not keep a balance.
        $this->syncBillWithAppointmentStatus($appointment);

        $appointment->loadMissing(['patient', 'services']);
        $schedule = $appointment->getRawOriginal('next_appointment')
            ?: $appointment->getRawOriginal('date_of_visit');
        $serviceNames = $appointment->services->pluck('name')->join(', ') ?: 'No services';

        AuditLogger::record(
            'created',
            'appointment',
            $appointment->id,
            "Booked appointment #{$appointment->id} for "
                .($appointment->patient?->patient_name ?? 'Unknown patient')
                .' on '.$this->auditDate($schedule)
                .". Services: {$serviceNames}. Status: {$appointment->visit_status}."
        );

        return redirect()->route('appointments.index');
    }

    public function publicStore(Request $request)
    {
        $portalPatient = $request->user('patient');
        $isPortalBooking = $portalPatient !== null;

        $validated = $request->validate([
            'patient_name' => $isPortalBooking ? 'nullable|string|max:100' : 'required|string|max:100',
            'email' => $isPortalBooking ? 'nullable|email|max:100' : 'required|email|max:100',
            'telephone' => $isPortalBooking ? 'nullable|string|max:50' : 'required|string|max:50',
            'age' => $isPortalBooking ? 'nullable|integer|min:0' : 'required|integer|min:0',
            'occupation' => 'nullable|string|max:100',
            'address' => 'nullable|string|max:200',
            'next_appointment' => 'required|date_format:Y-m-d\TH:i',
            'services' => 'required|array|min:1',
            'services.*' => 'exists:services,id',
            'complaint' => 'nullable|string|max:200',
            'note' => 'nullable|string|max:500',
        ]);

        // Signed-in portal bookings always belong to the account holder:
        // identity fields come from the authenticated record, never input.
        if ($isPortalBooking) {
            $validated = array_merge($validated, [
                'patient_name' => $portalPatient->patient_name,
                'email' => $portalPatient->email,
                'telephone' => $portalPatient->telephone ?? '',
                'age' => $portalPatient->age ?? 0,
                'occupation' => $portalPatient->occupation,
                'address' => $portalPatient->address,
            ]);
        }

        // One booking per email: an address already registered to a patient
        // cannot be used to book again. The booker must use a different
        // email address (staff can still book for returning patients from
        // the staff Appointments module).
        if (! $isPortalBooking && $this->emailIsRegistered($validated['email'])) {
            throw ValidationException::withMessages([
                'email' => 'This email is already being used. If this is you, please sign in to the patient portal to book an appointment.',
            ]);
        }

        $appointmentAt = Carbon::createFromFormat('Y-m-d\TH:i', $validated['next_appointment'])->seconds(0);
        $dateKey = $appointmentAt->toDateString();
        $timeKey = $appointmentAt->format('H:i');

        if ($appointmentAt->lte(Carbon::now())) {
            throw ValidationException::withMessages([
                'next_appointment' => 'Please choose a future appointment date and time.',
            ]);
        }

        // Multiple services are performed in one continuous visit, so the
        // booking reserves the sum of their durations.
        $serviceIds = collect($validated['services'])
            ->map(fn ($id) => (int) $id)
            ->unique()
            ->values()
            ->all();

        $selectedServices = Service::whereIn('id', $serviceIds)->get();
        $totalDuration = (int) $selectedServices->sum(
            fn (Service $service) => $service->effectiveDuration()
        );

        if ($totalDuration <= 0) {
            $totalDuration = Service::DEFAULT_DURATION_MINUTES;
        }

        /**
         * Lock this day's availability row so two patients cannot take the last
         * slot (or the same time) at the same moment. All checks and the insert
         * happen inside one transaction.
         */
        $appointment = null;
        $bookedPatient = null;

        DB::transaction(function () use ($validated, $appointmentAt, $dateKey, $timeKey, $serviceIds, $totalDuration, &$appointment, &$bookedPatient, $isPortalBooking, $portalPatient) {
            $slot = DentistAvailability::whereDate('available_date', $dateKey)
                ->lockForUpdate()
                ->first();

            if (! $slot || $slot->is_closed) {
                throw ValidationException::withMessages([
                    'next_appointment' => 'Sorry, this day is fully booked or not available. Please choose another date.',
                ]);
            }

            if (! $slot->isBookableTime($timeKey)) {
                throw ValidationException::withMessages([
                    'next_appointment' => 'Please choose one of the available appointment times.',
                ]);
            }

            // Evaluate the request against the same duration-aware occupancy
            // data the public calendar uses.
            $intervals = DentistAvailability::occupiedIntervalsForDate($appointmentAt);

            if (! $slot->hasAvailableSlot($intervals, $totalDuration)) {
                throw ValidationException::withMessages([
                    'next_appointment' => 'Sorry, this day is fully booked or your selected services do not fit. Please choose another date.',
                ]);
            }

            $targetSlot = collect($slot->slotStates($intervals, $totalDuration))->firstWhere('time', $timeKey);

            if (! $targetSlot || ! $targetSlot['available']) {
                throw ValidationException::withMessages([
                    'next_appointment' => 'This time slot no longer fits the selected services. Please choose another.',
                ]);
            }

            // Re-check inside the transaction: a simultaneous booking may
            // have registered this email after the outer check ran.
            if (! $isPortalBooking && $this->emailIsRegistered($validated['email'])) {
                throw ValidationException::withMessages([
                    'email' => 'This email is already being used. If this is you, please sign in to the patient portal to book an appointment.',
                ]);
            }

            // Create the patient for this new email. occupation/address
            // are NOT NULL in the schema, so default them to empty strings.
            $patient = $isPortalBooking
                ? $portalPatient->fresh()
                : Patient::firstOrCreate(
                    ['email' => $validated['email']],
                    [
                        'patient_name' => $validated['patient_name'],
                        'telephone' => $validated['telephone'],
                        'age' => $validated['age'],
                        'occupation' => $validated['occupation'] ?? '',
                        'address' => $validated['address'] ?? '',
                    ]
                );

            $bookedPatient = $patient;

            $appointment = Appointment::create([
                'patient_id' => $patient->id,
                'complaint' => $validated['complaint'] ?? null,
                'date_of_visit' => null,
                'next_appointment' => $appointmentAt,
                'visit_status' => 'pending',
                'debit' => 0,
                'credit' => 0,
                'balance' => 0,
                'note' => $validated['note'] ?? null,
            ]);

            foreach ($serviceIds as $srvId) {
                $appointment->services()->attach($srvId, [
                    'note' => null,
                ]);
            }

            // BILLING FOR PUBLIC BOOKING
            $subtotal = $appointment->services->sum('price');
            if ($subtotal > 0) {
                $billId = DB::table('bills')->insertGetId([
                    'patient_id' => $appointment->patient_id,
                    'appointment_id' => $appointment->id,
                    'subtotal' => $subtotal,
                    'discount' => 0,
                    'total_amount' => $subtotal,
                    'amount_paid' => 0,
                    'balance' => $subtotal,
                    'payment_status' => 'unpaid',
                    'billing_date' => now(),
                    'created_at' => now(),
                    'updated_at' => now(),
                ]);

                foreach ($appointment->services as $service) {
                    DB::table('bill_items')->insert([
                        'bill_id' => $billId,
                        'service_id' => $service->id,
                        'quantity' => 1,
                        'unit_price' => $service->price,
                        'subtotal' => $service->price,
                        'teeth' => $service->pivot->teeth ?? null,
                        'created_at' => now(),
                        'updated_at' => now(),
                    ]);
                }
            }

            // The bill is the source of truth for money, so mirror it back
            // onto the appointment immediately after it is created.
            $appointment->syncFinancialsFromBill();
        });

        if ($appointment) {
            $appointment->loadMissing(['patient', 'services']);
            $serviceNames = $appointment->services->pluck('name')->join(', ') ?: 'No services';

            AuditLogger::record(
                'booked_online',
                'appointment',
                $appointment->id,
                'Online booking for '
                    .($appointment->patient?->patient_name ?? $validated['patient_name'])
                    .' on '.$this->auditDate($appointment->getRawOriginal('next_appointment'))
                    .". Services: {$serviceNames}. Status: {$appointment->visit_status}."
            );

            if ($bookedPatient && $bookedPatient->shouldReceiveActivationEmail()) {
                app(PatientAccountMailer::class)->sendSetPasswordLink($bookedPatient);
            }
        }

        return redirect()->back()->with('success', 'Your appointment request has been submitted!');
    }

    public function reschedule(Request $request, $id)
    {
        $validated = $request->validate([
            'date_of_visit' => 'required|date',
            'next_appointment' => 'nullable|date',
        ]);

        $appointment = Appointment::findOrFail($id);
        $appointment->loadMissing(['patient', 'services']);
        $previousSchedule = $appointment->getRawOriginal('next_appointment')
            ?: $appointment->getRawOriginal('date_of_visit');

        $hasNextAppointment = ! empty($validated['next_appointment']);
        $scheduledAt = $hasNextAppointment
            ? Carbon::parse($validated['next_appointment'])
            : Carbon::parse($validated['date_of_visit']);
        $totalDuration = (int) $appointment->services->sum(
            fn (Service $service) => $service->effectiveDuration()
        );

        if ($totalDuration <= 0) {
            $totalDuration = Service::DEFAULT_DURATION_MINUTES;
        }

        if ($scheduledAt->isFuture()) {
            $rawOriginal = $appointment->getRawOriginal('next_appointment')
                ?: $appointment->getRawOriginal('date_of_visit');
            $originalAt = $rawOriginal ? Carbon::parse($rawOriginal) : null;

            if ($error = $this->scheduledSlotError($scheduledAt, $appointment->id, $originalAt, $hasNextAppointment, $totalDuration)) {
                return response()->json(['message' => $error], 422);
            }
        }

        $newAt = $validated['next_appointment'] ?? $validated['date_of_visit'];

        // The record uses one of two fields as its scheduled slot:
        //  - next_appointment when the patient booked a slot (date_of_visit is
        //    the actual walk-in/first visit), or
        //  - date_of_visit when there is no follow-up.
        // Move only the field that is currently holding the schedule so a
        // reschedule does not fabricate a "next appointment" that mirrors the
        // visit time.
        if (! empty($appointment->getRawOriginal('next_appointment'))) {
            $appointment->next_appointment = $newAt;
        } else {
            $appointment->date_of_visit = $newAt;
            $appointment->next_appointment = null;
        }

        $appointment->visit_status = 'rescheduled';
        $appointment->save();

        $this->syncBillWithAppointmentStatus($appointment);

        AuditLogger::record(
            'rescheduled',
            'appointment',
            $appointment->id,
            "Rescheduled appointment #{$appointment->id} for "
                .($appointment->patient?->patient_name ?? 'Unknown patient')
                .' from '.$this->auditDate($previousSchedule)
                .' to '.$this->auditDate($newAt).'.'
        );

        return response()->json(['message' => 'Appointment rescheduled successfully']);
    }

    public function edit($id)
    {
        $appointment = Appointment::with(['patient', 'services'])->findOrFail($id);

        return inertia('Appointments/Pages/Edit', [
            'appointment' => $appointment,
            'services' => Service::all(),
        ]);
    }

    public function update(Request $request, $id)
    {
        $validated = $request->validate([
            'complaint' => 'required|string|max:200',
            'date_of_visit' => 'required|date',
            'next_appointment' => 'nullable|date',
            'no_next_appointment' => 'nullable|boolean',
            'visit_status' => 'required|in:pending,confirmed,rescheduled,missed,completed,cancelled',
            'debit' => 'nullable|numeric|min:0',
            'credit' => 'nullable|numeric|min:0',
            'balance' => 'nullable|numeric',
            'note' => 'nullable|string|max:500',
            'services' => 'required|array|min:1',
            'services.*.id' => 'required|exists:services,id',
            'services.*.note' => 'nullable|string|max:500',
            'services.*.teeth' => 'nullable|array',
            'services.*.teeth.*' => 'integer|between:1,32',
        ]);

        if ($request->boolean('no_next_appointment')) {
            $validated['next_appointment'] = null;
        } elseif ($request->filled('next_appointment')) {
            $validated['next_appointment'] = Carbon::parse($request->input('next_appointment'));
        }

        $validated['balance'] = ($validated['debit'] ?? 0) - ($validated['credit'] ?? 0);

        $appointment = Appointment::findOrFail($id);
        $appointment->loadMissing(['patient', 'services']);

        $before = [
            'schedule' => $appointment->getRawOriginal('next_appointment')
                ?: $appointment->getRawOriginal('date_of_visit'),
            'status' => $appointment->visit_status,
            'services' => $appointment->services->pluck('name')->join(', ') ?: 'No services',
            'debit' => (float) $appointment->debit,
            'credit' => (float) $appointment->credit,
            'balance' => (float) $appointment->balance,
        ];

        $hasNextAppointment = ! empty($validated['next_appointment']);
        $scheduledAt = $hasNextAppointment
            ? Carbon::parse($validated['next_appointment'])
            : Carbon::parse($validated['date_of_visit']);
        $scheduleField = $hasNextAppointment ? 'next_appointment' : 'date_of_visit';
        $totalDuration = $this->servicesDuration($validated['services']);

        if ($scheduledAt->isFuture()) {
            $rawOriginal = $appointment->getRawOriginal('next_appointment')
                ?: $appointment->getRawOriginal('date_of_visit');
            $originalAt = $rawOriginal ? Carbon::parse($rawOriginal) : null;

            if ($error = $this->scheduledSlotError($scheduledAt, $appointment->id, $originalAt, $hasNextAppointment, $totalDuration)) {
                return redirect()->back()->withErrors([
                    $scheduleField => $error,
                ])->withInput();
            }
        }

        $appointment->update([
            'complaint' => $validated['complaint'],
            'date_of_visit' => $validated['date_of_visit'],
            'next_appointment' => $validated['next_appointment'],
            'visit_status' => $validated['visit_status'],
            'debit' => $validated['debit'] ?? 0,
            'credit' => $validated['credit'] ?? 0,
            'balance' => $validated['balance'],
            'note' => $validated['note'] ?? null,
        ]);

        $appointment->services()->sync(
            collect($validated['services'])->mapWithKeys(function ($srv) {
                $teeth = $this->normalizeTeeth($srv['teeth'] ?? []);

                return [
                    $srv['id'] => [
                        'note' => $srv['note'] ?? null,
                        'teeth' => $teeth ? json_encode($teeth) : null,
                    ],
                ];
            })
        );

        $appointment = $appointment->fresh();

        // The admin just edited debit/credit/balance, so push those values
        // into the bill first, then let the status sync void/restore it.
        $appointment->syncBillFromFinancials();
        $this->syncBillWithAppointmentStatus($appointment);

        $appointment->load('services');
        $after = [
            'schedule' => $appointment->getRawOriginal('next_appointment')
                ?: $appointment->getRawOriginal('date_of_visit'),
            'status' => $appointment->visit_status,
            'services' => $appointment->services->pluck('name')->join(', ') ?: 'No services',
            'debit' => (float) $appointment->debit,
            'credit' => (float) $appointment->credit,
            'balance' => (float) $appointment->balance,
        ];

        $changes = [];

        if ((string) $before['schedule'] !== (string) $after['schedule']) {
            $changes[] = 'schedule: '.$this->auditDate($before['schedule'])
                .' → '.$this->auditDate($after['schedule']);
        }

        if ((string) $before['status'] !== (string) $after['status']) {
            $changes[] = "status: {$before['status']} → {$after['status']}";
        }

        if ((string) $before['services'] !== (string) $after['services']) {
            $changes[] = "services: {$before['services']} → {$after['services']}";
        }

        $financialChanges = AuditLogger::changes($before, $after, [
            'debit' => 'debit',
            'credit' => 'credit',
            'balance' => 'balance',
        ]);

        if ($financialChanges !== '') {
            $changes[] = $financialChanges;
        }

        AuditLogger::record(
            'updated',
            'appointment',
            $appointment->id,
            "Updated appointment #{$appointment->id} for "
                .($appointment->patient?->patient_name ?? 'Unknown patient')
                .($changes !== [] ? ': '.implode('; ', $changes).'.' : ' (no tracked field changes).')
        );

        return redirect()->route('appointments.index')->with('success', 'Appointment updated successfully.');
    }

    /**
     * Keep only valid Universal Numbering System tooth numbers (1-32),
     * de-duplicated and sorted.
     */
    protected function emailIsRegistered(string $email): bool
    {
        return Patient::whereRaw('LOWER(TRIM(email)) = ?', [mb_strtolower(trim($email))])->exists();
    }

    protected function normalizeTeeth(array $teeth = []): array
    {
        return collect($teeth)
            ->map(fn ($tooth) => (int) $tooth)
            ->filter(fn ($tooth) => $tooth >= 1 && $tooth <= 32)
            ->unique()
            ->sort()
            ->values()
            ->all();
    }

    /**
     * Teeth are stored as a JSON string on the pivot; normalise that back to
     * an integer array for the edit form.
     */
    protected function decodeTeeth($teeth): array
    {
        if (is_array($teeth)) {
            return array_values(array_map('intval', $teeth));
        }

        if (is_string($teeth) && $teeth !== '') {
            $decoded = json_decode($teeth, true);

            return is_array($decoded)
                ? array_values(array_map('intval', $decoded))
                : [];
        }

        return [];
    }

    /**
     * Keep the bill in step with the appointment status.
     *
     * Cancelled appointments have their bill voided (balance cleared and
     * status set to "cancelled") while keeping the original amounts for
     * logging. If the appointment is reactivated, the balance/status is
     * recalculated from the stored amounts.
     */
    protected function syncBillWithAppointmentStatus(Appointment $appointment): void
    {
        $bills = DB::table('bills')
            ->where('appointment_id', $appointment->id)
            ->get();

        if ($bills->isEmpty()) {
            return;
        }

        $isCancelled = $appointment->visit_status === 'cancelled';
        $appointment->loadMissing('patient');
        $patientName = $appointment->patient?->patient_name ?? 'Unknown patient';

        foreach ($bills as $bill) {
            $billNumber = $this->auditBillNumber($bill->id);

            if ($isCancelled) {
                $wasCancelled = strtolower($bill->payment_status ?? '') === 'cancelled';

                DB::table('bills')->where('id', $bill->id)->update([
                    'balance' => 0,
                    'payment_status' => 'cancelled',
                    'updated_at' => now(),
                ]);

                if (! $wasCancelled) {
                    AuditLogger::record(
                        'bill_voided',
                        'bill',
                        $bill->id,
                        "Voided Bill #{$billNumber} for {$patientName} because appointment #{$appointment->id} was cancelled."
                    );
                }

                continue;
            }

            // Only reactivate bills that were voided by a cancellation.
            if ($bill->payment_status !== 'cancelled') {
                continue;
            }

            $total = (float) $bill->total_amount;
            $paid = (float) $bill->amount_paid;
            $balance = max(0, $total - $paid);
            $status = $balance <= 0
                ? 'paid'
                : ($paid > 0 ? 'partial' : 'unpaid');

            DB::table('bills')->where('id', $bill->id)->update([
                'balance' => $balance,
                'payment_status' => $status,
                'updated_at' => now(),
            ]);

            AuditLogger::record(
                'bill_restored',
                'bill',
                $bill->id,
                "Restored Bill #{$billNumber} for {$patientName} after appointment #{$appointment->id} was reactivated. Balance: {$this->auditMoney($balance)}."
            );
        }

        // Mirror the resulting bill values back onto the appointment so both
        // balance columns stay identical.
        $appointment->syncFinancialsFromBill();
    }

    public function cancel($id)
    {
        $appointment = Appointment::findOrFail($id);
        $appointment->loadMissing('patient');
        $previousStatus = $appointment->visit_status;
        $hadBill = DB::table('bills')->where('appointment_id', $appointment->id)->exists();

        $appointment->visit_status = 'cancelled';
        $appointment->save();

        $this->syncBillWithAppointmentStatus($appointment);

        AuditLogger::record(
            'cancelled',
            'appointment',
            $appointment->id,
            "Cancelled appointment #{$appointment->id} for "
                .($appointment->patient?->patient_name ?? 'Unknown patient')
                ." (previous status: {$previousStatus})."
                .($hadBill ? ' Linked bill voided.' : '')
        );

        return response()->json(['message' => 'Appointment cancelled successfully']);
    }

    /**
     * Quick status update used by the clickable status pill on the
     * appointments table. Cancelling still voids/restores the linked bill
     * through the same sync used by the dedicated cancel endpoint.
     */
    public function updateStatus(Request $request, $id)
    {
        $validated = $request->validate([
            'visit_status' => 'required|in:pending,rescheduled,missed,completed,cancelled',
        ]);

        $appointment = Appointment::findOrFail($id);
        $appointment->loadMissing('patient');
        $previousStatus = $appointment->visit_status;
        $newStatus = $validated['visit_status'];
        $hadBill = DB::table('bills')->where('appointment_id', $appointment->id)->exists();

        $appointment->visit_status = $newStatus;
        $appointment->save();

        $this->syncBillWithAppointmentStatus($appointment);

        $billNote = '';
        if ($hadBill && $newStatus === 'cancelled' && $previousStatus !== 'cancelled') {
            $billNote = ' Linked bill voided.';
        } elseif ($hadBill && $previousStatus === 'cancelled' && $newStatus !== 'cancelled') {
            $billNote = ' Linked bill restored.';
        }

        AuditLogger::record(
            'status_changed',
            'appointment',
            $appointment->id,
            "Changed appointment #{$appointment->id} status for "
                .($appointment->patient?->patient_name ?? 'Unknown patient')
                .": {$previousStatus} → {$newStatus}."
                .$billNote
        );

        return response()->json([
            'message' => 'Appointment status updated successfully',
        ]);
    }

    public function create() {}

    public function show(string $id) {}

    public function destroy(string $id) {}

    /**
     * Appointments that still occupy a time slot (anything not cancelled).
     */
    protected function activeAppointmentQuery()
    {
        return Appointment::query()->where(function ($query) {
            $query->whereNull('visit_status')
                ->orWhereNotIn('visit_status', ['cancelled', 'Canceled', 'CANCELLED']);
        });
    }

    /**
     * Validate a future appointment time against the day's availability.
     *
     * Returns an error message when the slot cannot be used, or null when it
     * is fine. Uses the same occupancy data as the public booking page so a
     * staff edit can never double-book a time the public page considers taken.
     *
     * @param  Carbon  $at  The date/time being scheduled.
     * @param  int|null  $ignoreId  Appointment being moved, excluded from conflicts.
     * @param  Carbon|null  $ignoreDate  The appointment's current date, so moving
     *                                   within an already-full day is still allowed.
     * @param  bool  $requireSchedule  Whether the time must be an admin-opened
     *                                 bookable slot. False for date_of_visit
     *                                 walk-in records, which only need to avoid
     *                                 clashing with an existing booking.
     * @param  int|null  $durationMinutes  How long the visit occupies the dentist,
     *                                     in minutes. Defaults to a single slot.
     */
    protected function scheduledSlotError(
        Carbon $at,
        ?int $ignoreId = null,
        ?Carbon $ignoreDate = null,
        bool $requireSchedule = true,
        ?int $durationMinutes = null
    ): ?string {
        $dateKey = $at->toDateString();
        $timeKey = $at->format('H:i');

        $durationMinutes = (int) ($durationMinutes ?? 0);

        if ($durationMinutes <= 0) {
            $durationMinutes = DentistAvailability::SLOT_INTERVAL_MINUTES;
        }

        $startMinutes = ($at->hour * 60) + $at->minute;
        $endMinutes = $startMinutes + $durationMinutes;

        $slot = $requireSchedule
            ? DentistAvailability::whereDate('available_date', $dateKey)->first()
            : null;

        if ($requireSchedule && (! $slot || $slot->is_closed)) {
            return 'Sorry, this day is not open for appointments. Please choose another date.';
        }

        if ($requireSchedule) {
            if (! $slot->isBookableTime($timeKey)) {
                return 'Please choose one of the available appointment times.';
            }

            [$closeHour, $closeMinute] = array_map('intval', explode(':', $slot->endTime()));
            $closeMinutes = ($closeHour * 60) + $closeMinute;

            if ($endMinutes > $closeMinutes) {
                return 'The selected services do not fit before closing time. Please choose an earlier appointment.';
            }
        }

        // Compare against the unified occupancy date (next_appointment, or the
        // date of visit when there is no follow-up), using each appointment's
        // full service block rather than just its start time.
        $intervals = DentistAvailability::occupiedIntervalsForDate($at, $ignoreId);

        if (DentistAvailability::intervalsOverlap($intervals, $startMinutes, $endMinutes)) {
            return 'This time slot is already taken. Please choose another.';
        }

        if (! $requireSchedule) {
            return null;
        }

        // Only re-check daily capacity when the appointment moves to a new day;
        // otherwise an appointment kept on an already-full day would be rejected.
        $movesIntoNewDay = ! $ignoreDate || ! $ignoreDate->isSameDay($at);

        if ($movesIntoNewDay && max(0, $slot->capacity() - count($intervals)) <= 0) {
            return 'Sorry, this day is fully booked. Please choose another date.';
        }

        return null;
    }

    /**
     * Total minutes occupied by the given services.
     *
     * Accepts both the public payload (`services` = [1, 2]) and the staff
     * payload (`services` = [{ id: 1, ... }, ...]).
     */
    protected function servicesDuration(array $services): int
    {
        $ids = collect($services)
            ->map(function ($service) {
                if (is_array($service)) {
                    return (int) ($service['id'] ?? 0);
                }

                return (int) $service;
            })
            ->filter()
            ->unique()
            ->values()
            ->all();

        if (empty($ids)) {
            return Service::DEFAULT_DURATION_MINUTES;
        }

        $total = (int) Service::whereIn('id', $ids)->get()->sum(
            fn (Service $service) => $service->effectiveDuration()
        );

        return $total > 0 ? $total : Service::DEFAULT_DURATION_MINUTES;
    }

    /**
     * Human-readable date used in audit descriptions.
     */
    protected function auditDate($value): string
    {
        if (empty($value)) {
            return 'no scheduled date';
        }

        try {
            return Carbon::parse($value)->format('M j, Y g:i A');
        } catch (\Throwable $exception) {
            return (string) $value;
        }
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
