<?php

namespace App\Http\Controllers;

use App\Models\DentistAvailability;
use App\Services\AuditLogger;
use Illuminate\Http\Request;
use Carbon\Carbon;
use Inertia\Inertia;

class DentistAvailabilityController extends Controller
{
    /**
     * List all daily slots (with remaining count)
     */
    public function index(Request $request)
    {
        $query = DentistAvailability::query()->orderBy('available_date', 'asc');

        // Optional: filter by month
        if ($request->filled('month')) {
            $month = Carbon::parse($request->month . '-01');
            $query->whereMonth('available_date', $month->month)
                  ->whereYear('available_date', $month->year);
        }

        $records = $query->get();

        // Load every relevant booking once instead of querying per row.
        $intervalsByDate = $records->isEmpty()
            ? []
            : DentistAvailability::occupiedIntervalsBetween(
                Carbon::parse($records->min('available_date'))->startOfDay(),
                Carbon::parse($records->max('available_date'))->startOfDay()
            );

        $slots = $records->map(function (DentistAvailability $slot) use ($intervalsByDate) {
            $dateKey   = $slot->available_date->format('Y-m-d');
            $date      = $slot->availableDate();
            $intervals = $intervalsByDate[$dateKey] ?? [];
            $booked    = count($intervals);
            $remaining = $slot->remainingBookableSlots($intervals, null, $date);

            // One canonical status per slot. The page renders its pills and its
            // filter tabs from this same value, so they can never disagree.
            if ($slot->is_closed) {
                $status = 'closed';
            } elseif (! $slot->hasFutureStartTime($date)) {
                // Past dates and today after the last start time have ended.
                $status = 'ended';
            } elseif ($remaining <= 0) {
                $status = 'full';
            } elseif ($remaining <= 3) {
                $status = 'limited';
            } else {
                $status = 'open';
            }

            return [
                'id'              => $slot->id,
                'available_date'  => $dateKey,
                'max_slots'       => $slot->max_slots,
                'capacity'        => $slot->capacity(),
                'slot_count'      => count($slot->timeSlotKeys()),
                'booked'          => $booked,
                'remaining'       => $remaining,
                'start_time'      => $slot->start_time,
                'end_time'        => $slot->end_time,
                'is_closed'       => $slot->is_closed,
                'notes'           => $slot->notes,
                'status'          => $status,
            ];
        });

        return Inertia::render('Slots/Index', [
            'slots'   => $slots,
            'filters' => $request->only(['month']),
        ]);
    }

    /**
     * Store a new daily slot
     */
    public function store(Request $request)
    {
        $validated = $request->validate([
            'available_date' => 'required|date|after_or_equal:today|unique:dentist_availability,available_date',
            'max_slots'      => 'required|integer|min:1|max:100',
            'start_time'     => 'nullable|date_format:H:i',
            'end_time'       => 'nullable|date_format:H:i|after:start_time',
            'notes'          => 'nullable|string|max:255',
        ]);

        [$start, $end, $slotCount] = $this->resolveSchedule($validated);

        if ($end <= $start || $slotCount < 1) {
            return redirect()->back()->withErrors([
                'end_time' => 'End time must be after the start time.',
            ])->withInput();
        }

        if ($validated['max_slots'] > $slotCount) {
            return redirect()->back()->withErrors([
                'max_slots' => "Max patients cannot exceed the {$slotCount} appointment times between {$start} and {$end}.",
            ])->withInput();
        }

        // Persist the effective hours even when the form left them blank.
        $validated['start_time'] = $start;
        $validated['end_time']   = $end;

        // Creating a day means opening it. Closing is only done later from the
        // edit screen, where existing bookings must be preserved.
        $validated['is_closed'] = false;

        $slot = DentistAvailability::create($validated);

        AuditLogger::record(
            'created',
            'slot',
            $slot->id,
            'Opened slot for '.$this->auditDate($slot->availableDate())
                ." from {$start} to {$end} (max {$slot->max_slots} patients)."
        );

        return redirect()->back()->with('success', 'Daily slot created successfully.');
    }

    /**
     * Update an existing daily slot
     */
    public function update(Request $request, DentistAvailability $slot)
    {
        $validated = $request->validate([
            'max_slots'  => 'required|integer|min:1|max:100',
            'start_time' => 'nullable|date_format:H:i',
            'end_time'   => 'nullable|date_format:H:i|after:start_time',
            'is_closed'  => 'boolean',
            'notes'      => 'nullable|string|max:255',
        ]);

        // Fall back to the slot's current hours when the form omits them, so we
        // never validate against the wrong schedule.
        [$start, $end, $slotCount] = $this->resolveSchedule([
            'start_time' => $validated['start_time'] ?? $slot->startTime(),
            'end_time'   => $validated['end_time'] ?? $slot->endTime(),
        ]);

        if ($end <= $start || $slotCount < 1) {
            return redirect()->back()->withErrors([
                'end_time' => 'End time must be after the start time.',
            ])->withInput();
        }

        $booked = $slot->bookedCount();

        if ($validated['max_slots'] < $booked) {
            return redirect()->back()->withErrors([
                'max_slots' => "Cannot set max slots lower than already booked ($booked).",
            ])->withInput();
        }

        if ($validated['max_slots'] > $slotCount) {
            return redirect()->back()->withErrors([
                'max_slots' => "Max patients cannot exceed the {$slotCount} appointment times between {$start} and {$end}.",
            ])->withInput();
        }

        // Do not move the goalposts under existing bookings: every booked block
        // must still fit completely inside the new hours.
        $intervals    = DentistAvailability::occupiedIntervalsForDate($slot->availableDate());
        $newStart     = Carbon::parse($start);
        $newEnd       = Carbon::parse($end);
        $startMinutes = ($newStart->hour * 60) + $newStart->minute;
        $endMinutes   = ($newEnd->hour * 60) + $newEnd->minute;
        $outsideHours = [];

        foreach ($intervals as $interval) {
            if ($interval['start'] < $startMinutes || $interval['end'] > $endMinutes) {
                $outsideHours[] = sprintf(
                    '%02d:%02d',
                    intdiv($interval['start'], 60),
                    $interval['start'] % 60
                );
            }
        }

        if (! empty($outsideHours)) {
            return redirect()->back()->withErrors([
                'start_time' => 'Cannot change the hours: existing booking(s) at '
                    . implode(', ', array_unique($outsideHours)) . ' no longer fit inside the new range.',
            ])->withInput();
        }

        $validated['start_time'] = $start;
        $validated['end_time']   = $end;

        $before = [
            'max_slots' => (int) $slot->max_slots,
            'start_time' => $slot->startTime(),
            'end_time' => $slot->endTime(),
            'is_closed' => (bool) $slot->is_closed,
            'notes' => $slot->notes,
        ];

        $slot->update($validated);

        $changes = AuditLogger::changes($before, [
            'max_slots' => (int) $slot->max_slots,
            'start_time' => $slot->startTime(),
            'end_time' => $slot->endTime(),
            'is_closed' => (bool) $slot->is_closed,
            'notes' => $slot->notes,
        ], [
            'max_slots' => 'max patients',
            'start_time' => 'start',
            'end_time' => 'end',
            'is_closed' => 'closed',
            'notes' => 'notes',
        ]);

        if ($changes !== '') {
            AuditLogger::record(
                'updated',
                'slot',
                $slot->id,
                'Updated slot for '.$this->auditDate($slot->availableDate())
                    ." (#{$slot->id}): {$changes}."
            );
        }

        return redirect()->back()->with('success', 'Daily slot updated successfully.');
    }

    /**
     * Delete a daily slot
     */
    public function destroy(DentistAvailability $slot)
    {
        // Optional: prevent deleting if there are already bookings
        if ($slot->bookedCount() > 0) {
            return redirect()->back()->withErrors([
                'delete' => 'Cannot delete this day because there are existing appointments.',
            ]);
        }

        $slotId = $slot->id;
        $date = $this->auditDate($slot->availableDate());
        $hours = $slot->startTime().' to '.$slot->endTime();

        $slot->delete();

        AuditLogger::record(
            'deleted',
            'slot',
            $slotId,
            "Deleted slot for {$date} ({$hours})."
        );

        return redirect()->back()->with('success', 'Daily slot deleted successfully.');
    }

    /**
     * Public calendar data for a month.
     *
     * Returns one entry per admin-opened date with its live status so the
     * calendar can enable, disable, or mark dates as fully booked.
     */
    public function monthAvailability(Request $request)
    {
        $validated = $request->validate([
            'month'    => 'required|date_format:Y-m',
            'duration' => 'nullable|integer|min:5|max:480',
        ]);

        $requiredDuration = $this->resolveDuration($validated['duration'] ?? null);
        $start = Carbon::createFromFormat('Y-m', $validated['month'])->startOfMonth();
        $end   = $start->copy()->endOfMonth();
        $today = Carbon::today();

        $slots = DentistAvailability::query()
            ->whereBetween('available_date', [$start->toDateString(), $end->toDateString()])
            ->get();

        $intervalsByDate = DentistAvailability::occupiedIntervalsBetween($start, $end);

        $days = $slots->map(function (DentistAvailability $slot) use ($intervalsByDate, $today, $requiredDuration) {
            $dateKey   = $slot->available_date->format('Y-m-d');
            $date      = $slot->availableDate();
            $intervals = $intervalsByDate[$dateKey] ?? [];
            $remaining = $slot->remainingBookableSlots($intervals, $requiredDuration, $date);

            if ($date->lt($today)) {
                $status = 'past';
            } elseif ($slot->is_closed) {
                $status = 'closed';
            } elseif (! $slot->hasFutureStartTime($date)) {
                $status = 'ended';
            } elseif ($remaining > 0) {
                $status = 'available';
            } else {
                $status = 'full';
            }

            return [
                'date'              => $dateKey,
                'status'            => $status,
                'remaining'         => $remaining,
                'max_slots'         => (int) $slot->max_slots,
                'capacity'          => $slot->capacity(),
                'slot_count'        => count($slot->timeSlotKeys()),
                'required_duration' => $requiredDuration,
                'start_time'        => $slot->startTime(),
                'end_time'          => $slot->endTime(),
                'is_closed'         => (bool) $slot->is_closed,
            ];
        })->values();

        return response()->json([
            'month'             => $start->format('Y-m'),
            'today'             => $today->toDateString(),
            'required_duration' => $requiredDuration,
            'days'              => $days,
        ]);
    }

    /**
     * Public time-slot data for one date.
     *
     * Times are generated from the clinic's configured start/end hours and
     * marked unavailable when already booked, in the past, or the day is full.
     */
    public function timeSlots(Request $request)
    {
        $validated = $request->validate([
            'date'     => 'required|date_format:Y-m-d',
            'duration' => 'nullable|integer|min:5|max:480',
        ]);

        $requiredDuration = $this->resolveDuration($validated['duration'] ?? null);
        $date = Carbon::createFromFormat('Y-m-d', $validated['date'])->startOfDay();
        $slot = DentistAvailability::whereDate('available_date', $date->toDateString())->first();

        if (! $slot) {
            return response()->json([
                'exists'            => false,
                'date'              => $date->toDateString(),
                'is_closed'         => true,
                'remaining'         => 0,
                'max_slots'         => 0,
                'capacity'          => 0,
                'slot_count'        => 0,
                'required_duration' => $requiredDuration,
                'start_time'        => null,
                'end_time'          => null,
                'slots'             => [],
            ]);
        }

        $intervals = DentistAvailability::occupiedIntervalsForDate($date);
        $remaining = $slot->remainingBookableSlots($intervals, $requiredDuration, $date);

        return response()->json([
            'exists'            => true,
            'date'              => $date->toDateString(),
            'is_closed'         => (bool) $slot->is_closed,
            'remaining'         => $remaining,
            'max_slots'         => (int) $slot->max_slots,
            'capacity'          => $slot->capacity(),
            'slot_count'        => count($slot->timeSlotKeys()),
            'required_duration' => $requiredDuration,
            'start_time'        => $slot->startTime(),
            'end_time'          => $slot->endTime(),
            'slots'             => $slot->slotStates($intervals, $requiredDuration),
        ]);
    }

    /**
     * Resolve the effective clinic hours and how many appointment times they
     * generate, falling back to the default hours when a value is blank.
     *
     * @return array{0: string, 1: string, 2: int}
     */
    protected function resolveSchedule(array $validated): array
    {
        $start = $validated['start_time'] ?? DentistAvailability::DEFAULT_START_TIME;
        $end   = $validated['end_time'] ?? DentistAvailability::DEFAULT_END_TIME;

        return [$start, $end, DentistAvailability::countSlotsBetween($start, $end)];
    }

    /**
     * Normalise the requested appointment length, in minutes.
     */
    protected function resolveDuration($duration): int
    {
        $duration = (int) ($duration ?? 0);

        return $duration > 0 ? $duration : DentistAvailability::SLOT_INTERVAL_MINUTES;
    }

    /**
     * API-style endpoint: get remaining slots for a specific date
     * (We will use this later on the Landing page)
     */
    public function checkAvailability(Request $request)
    {
        $validated = $request->validate([
            'date'     => 'required|date_format:Y-m-d',
            'duration' => 'nullable|integer|min:5|max:480',
        ]);

        $requiredDuration = $this->resolveDuration($validated['duration'] ?? null);
        $date = Carbon::createFromFormat('Y-m-d', $validated['date'])->startOfDay();

        $slot = DentistAvailability::whereDate('available_date', $date->toDateString())->first();

        if (!$slot) {
            return response()->json([
                'exists'            => false,
                'message'           => 'No schedule set for this day.',
                'remaining'         => 0,
                'max_slots'         => 0,
                'required_duration' => $requiredDuration,
                'is_closed'         => true,
            ]);
        }

        $intervals = DentistAvailability::occupiedIntervalsForDate($date);

        return response()->json([
            'exists'            => true,
            'remaining'         => $slot->remainingBookableSlots($intervals, $requiredDuration, $date),
            'max_slots'         => $slot->max_slots,
            'booked'            => count($intervals),
            'required_duration' => $requiredDuration,
            'has_open_slot'     => $slot->hasAvailableSlot($intervals, $requiredDuration),
            'is_closed'         => $slot->is_closed,
            'start_time'        => $slot->start_time,
            'end_time'          => $slot->end_time,
            'notes'             => $slot->notes,
        ]);
    }

    /**
     * Human-readable date used in audit descriptions.
     */
    protected function auditDate(Carbon|string $date): string
    {
        try {
            return Carbon::parse($date)->format('M j, Y');
        } catch (\Throwable $exception) {
            return (string) $date;
        }
    }
}