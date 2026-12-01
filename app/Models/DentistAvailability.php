<?php

namespace App\Models;

use Carbon\Carbon;
use Illuminate\Database\Eloquent\Model;

class DentistAvailability extends Model
{
    /** Minutes between generated appointment times. */
    public const SLOT_INTERVAL_MINUTES = 30;

    /** Default clinic hours when a day has none configured. */
    public const DEFAULT_START_TIME = '09:00';
    public const DEFAULT_END_TIME   = '17:00';

    protected $table = 'dentist_availability';

    protected $fillable = [
        'available_date',
        'max_slots',
        'start_time',
        'end_time',
        'is_closed',
        'notes',
    ];

    protected $casts = [
        'available_date' => 'date',
        'is_closed'      => 'boolean',
        'max_slots'      => 'integer',
    ];

    /**
     * The day this slot belongs to, normalised to midnight.
     */
    public function availableDate(): Carbon
    {
        return $this->available_date instanceof Carbon
            ? $this->available_date->copy()->startOfDay()
            : Carbon::parse($this->available_date)->startOfDay();
    }

    /**
     * Booked start times (H:i) for every date in a range.
     *
     * An appointment counts on the date of its next appointment, falling back
     * to the date of visit when no follow-up is set. Cancelled appointments do
     * not occupy a slot.
     *
     * @return array<string, array<int, string>>
     */
    public static function bookedTimesBetween(Carbon $start, Carbon $end): array
    {
        $appointments = Appointment::query()
            ->whereRaw('COALESCE(next_appointment, date_of_visit) BETWEEN ? AND ?', [
                $start->copy()->startOfDay()->toDateTimeString(),
                $end->copy()->endOfDay()->toDateTimeString(),
            ])
            ->where(function ($query) {
                $query->whereNull('visit_status')
                      ->orWhereRaw("LOWER(visit_status) <> 'cancelled'");
            })
            ->get(['next_appointment', 'date_of_visit']);

        $grouped = [];

        foreach ($appointments as $appointment) {
            $raw = $appointment->getRawOriginal('next_appointment')
                ?: $appointment->getRawOriginal('date_of_visit');

            if (! $raw) {
                continue;
            }

            $at = Carbon::parse($raw);
            $grouped[$at->toDateString()][] = $at->format('H:i');
        }

        return $grouped;
    }

    /**
     * Booked start times (H:i) for a single date.
     *
     * @return array<int, string>
     */
    public static function bookedTimesForDate(Carbon $date): array
    {
        return self::bookedTimesBetween($date, $date)[$date->toDateString()] ?? [];
    }

    /**
     * Occupied time blocks for every date in a range.
     *
     * A block starts at the appointment time and lasts for the combined
     * duration of its services. This is what makes multi-service bookings
     * reserve a continuous window instead of a single 30-minute slot.
     *
     * @return array<string, array<int, array{start: int, end: int}>>
     */
    public static function occupiedIntervalsBetween(Carbon $start, Carbon $end, ?int $excludeAppointmentId = null): array
    {
        $appointments = Appointment::query()
            ->with('services')
            ->whereRaw('COALESCE(next_appointment, date_of_visit) BETWEEN ? AND ?', [
                $start->copy()->startOfDay()->toDateTimeString(),
                $end->copy()->endOfDay()->toDateTimeString(),
            ])
            ->when($excludeAppointmentId, fn ($query) => $query->where('id', '!=', $excludeAppointmentId))
            ->where(function ($query) {
                $query->whereNull('visit_status')
                      ->orWhereRaw("LOWER(visit_status) <> 'cancelled'");
            })
            ->get(['id', 'next_appointment', 'date_of_visit']);

        $grouped = [];

        foreach ($appointments as $appointment) {
            $raw = $appointment->getRawOriginal('next_appointment')
                ?: $appointment->getRawOriginal('date_of_visit');

            if (! $raw) {
                continue;
            }

            $at = Carbon::parse($raw);
            $duration = (int) $appointment->services->sum(
                fn (Service $service) => $service->effectiveDuration()
            );

            if ($duration <= 0) {
                $duration = Service::DEFAULT_DURATION_MINUTES;
            }

            $startMinutes = ($at->hour * 60) + $at->minute;

            $grouped[$at->toDateString()][] = [
                'start' => $startMinutes,
                'end'   => min(24 * 60, $startMinutes + $duration),
            ];
        }

        return $grouped;
    }

    /**
     * Occupied time blocks for a single date.
     *
     * @return array<int, array{start: int, end: int}>
     */
    public static function occupiedIntervalsForDate(Carbon $date, ?int $excludeAppointmentId = null): array
    {
        return self::occupiedIntervalsBetween($date, $date, $excludeAppointmentId)[$date->toDateString()] ?? [];
    }

    /**
     * Number of appointment times generated between two clock times.
     */
    public static function countSlotsBetween(?string $start, ?string $end): int
    {
        $slot = new self([
            'start_time' => $start,
            'end_time'   => $end,
        ]);

        return count($slot->timeSlotKeys());
    }

    /**
     * How many patients this day can actually accept.
     *
     * Capped by the number of generated appointment times so a max_slots value
     * larger than the configured hours cannot advertise phantom capacity.
     */
    public function capacity(): int
    {
        return min((int) $this->max_slots, count($this->timeSlotKeys()));
    }

    /**
     * Count how many appointments already occupy this date.
     *
     * Cancelled appointments do NOT count.
     */
    public function bookedCount(?array $bookedTimes = null): int
    {
        $bookedTimes ??= self::bookedTimesForDate($this->availableDate());

        return count($bookedTimes);
    }

    /**
     * Remaining bookable capacity for this day.
     */
    public function remainingSlots(?array $bookedTimes = null): int
    {
        if ($this->is_closed) {
            return 0;
        }

        return max(0, $this->capacity() - $this->bookedCount($bookedTimes));
    }

    /**
     * Check if the day can accept a booking of the required duration.
     */
    public function hasAvailableSlot(?array $intervals = null, ?int $requiredDuration = null): bool
    {
        return $this->hasOpenTimeSlot($intervals, null, $requiredDuration);
    }

    /**
     * Clinic opening time as H:i.
     */
    public function startTime(): string
    {
        return $this->formatTime($this->start_time, self::DEFAULT_START_TIME);
    }

    /**
     * Clinic closing time as H:i.
     */
    public function endTime(): string
    {
        return $this->formatTime($this->end_time, self::DEFAULT_END_TIME);
    }

    /**
     * Every bookable time for this day, based on the configured clinic hours.
     *
     * @return array<int, string>
     */
    public function timeSlotKeys(): array
    {
        $start = self::minutesOfTime($this->startTime());
        $end   = self::minutesOfTime($this->endTime());

        if ($end <= $start) {
            return [];
        }

        $slots = [];

        for ($minutes = $start; $minutes < $end; $minutes += self::SLOT_INTERVAL_MINUTES) {
            $slots[] = self::minutesToTime($minutes);
        }

        return $slots;
    }

    /**
     * Whether a time (H:i) falls on one of the generated appointment times.
     */
    public function isBookableTime(string $time): bool
    {
        return in_array($time, $this->timeSlotKeys(), true);
    }

    /**
     * Generated start times that can still be booked on this date: not in the
     * past, fitting before closing, and not already occupied.
     *
     * This is what makes unused slots "expire" as the day goes on, without
     * writing anything to the database.
     *
     * @return array<int, string>
     */
    public function bookableStartTimes(
        ?array $intervals = null,
        ?int $requiredDuration = null,
        ?Carbon $date = null
    ): array {
        if ($this->is_closed) {
            return [];
        }

        $date ??= $this->availableDate();

        if ($date->lt(Carbon::today())) {
            return [];
        }

        $intervals ??= self::occupiedIntervalsForDate($date);
        $requiredDuration = $this->normaliseDuration($requiredDuration);
        $closeMinutes = self::minutesOfTime($this->endTime());
        $nowMinutes   = self::nowMinutes();

        return array_values(array_filter(
            $this->timeSlotKeys(),
            function (string $time) use ($intervals, $requiredDuration, $closeMinutes, $nowMinutes, $date) {
                $startMinutes = self::minutesOfTime($time);
                $endMinutes   = $startMinutes + $requiredDuration;

                if ($date->isToday() && $startMinutes <= $nowMinutes) {
                    return false;
                }

                if ($endMinutes > $closeMinutes) {
                    return false;
                }

                return ! self::intervalsOverlap($intervals, $startMinutes, $endMinutes);
            }
        ));
    }

    /**
     * How many more appointments this day can still take right now.
     *
     * Limited by both the daily capacity and the start times that have not
     * passed yet, so an afternoon shows far fewer remaining slots than a
     * morning with the same bookings.
     */
    public function remainingBookableSlots(
        ?array $intervals = null,
        ?int $requiredDuration = null,
        ?Carbon $date = null
    ): int {
        $date ??= $this->availableDate();
        $intervals ??= self::occupiedIntervalsForDate($date);

        $capacityLeft = max(0, $this->capacity() - count($intervals));
        $freeStarts   = count($this->bookableStartTimes($intervals, $requiredDuration, $date));

        return min($capacityLeft, $freeStarts);
    }

    /**
     * Whether any generated start time is still ahead of us today (or the day
     * is in the future at all). Used to tell "fully booked" apart from
     * "the clinic day has already ended".
     */
    public function hasFutureStartTime(?Carbon $date = null): bool
    {
        $date ??= $this->availableDate();

        if ($date->lt(Carbon::today())) {
            return false;
        }

        if (! $date->isToday()) {
            return count($this->timeSlotKeys()) > 0;
        }

        $nowMinutes = self::nowMinutes();

        foreach ($this->timeSlotKeys() as $time) {
            if (self::minutesOfTime($time) > $nowMinutes) {
                return true;
            }
        }

        return false;
    }

    /**
     * Whether the day has at least one start time where the full required
     * duration fits, is not already occupied, and has not passed.
     */
    public function hasOpenTimeSlot(
        ?array $intervals = null,
        ?Carbon $date = null,
        ?int $requiredDuration = null
    ): bool {
        if ($this->is_closed) {
            return false;
        }

        return $this->remainingBookableSlots($intervals, $requiredDuration, $date) > 0;
    }

    /**
     * Generated time slots with their live availability state.
     *
     * @return array<int, array<string, mixed>>
     */
    public function slotStates(?array $intervals = null, ?int $requiredDuration = null): array
    {
        $intervals ??= self::occupiedIntervalsForDate($this->availableDate());
        $requiredDuration = $this->normaliseDuration($requiredDuration);

        $date        = $this->availableDate();
        $isPastDate  = $date->lt(Carbon::today());
        $nowMinutes  = self::nowMinutes();
        $closeMinutes = self::minutesOfTime($this->endTime());
        $remaining   = max(0, $this->capacity() - count($intervals));

        return array_map(function (string $time) use ($intervals, $requiredDuration, $remaining, $isPastDate, $date, $nowMinutes, $closeMinutes) {
            $startMinutes = self::minutesOfTime($time);
            $endMinutes   = $startMinutes + $requiredDuration;

            $isBooked   = self::intervalsOverlap($intervals, $startMinutes, $endMinutes);
            $fits       = $endMinutes <= $closeMinutes;
            $isPastTime = $isPastDate || ($date->isToday() && $startMinutes <= $nowMinutes);
            $isFullDay  = $remaining <= 0;

            $reason = null;

            if ($this->is_closed) {
                $reason = 'closed';
            } elseif ($isFullDay) {
                $reason = 'full';
            } elseif ($isPastTime) {
                $reason = 'past';
            } elseif ($isBooked) {
                $reason = 'booked';
            } elseif (! $fits) {
                $reason = 'closing';
            }

            return [
                'time'        => $time,
                'label'       => Carbon::parse($time)->format('g:i A'),
                'end_time'    => self::minutesToTime($endMinutes),
                'end_label'   => Carbon::parse(self::minutesToTime($endMinutes))->format('g:i A'),
                'duration'    => $requiredDuration,
                'available'   => $reason === null,
                'booked'      => $isBooked,
                'is_past'     => $isPastTime,
                'fits'        => $fits,
                'reason'      => $reason,
            ];
        }, $this->timeSlotKeys());
    }

    /**
     * Do any occupied blocks overlap the given minute range?
     *
     * @param array<int, array{start: int, end: int}> $intervals
     */
    public static function intervalsOverlap(array $intervals, int $start, int $end): bool
    {
        foreach ($intervals as $interval) {
            if ($start < $interval['end'] && $end > $interval['start']) {
                return true;
            }
        }

        return false;
    }

    protected function normaliseDuration(?int $duration): int
    {
        $duration = (int) ($duration ?? 0);

        return $duration > 0 ? $duration : self::SLOT_INTERVAL_MINUTES;
    }

    protected static function minutesOfTime(string $time): int
    {
        [$hours, $minutes] = array_map('intval', explode(':', $time));

        return ($hours * 60) + $minutes;
    }

    protected static function minutesToTime(int $minutes): string
    {
        $minutes = max(0, min(24 * 60, $minutes));

        return sprintf('%02d:%02d', intdiv($minutes, 60), $minutes % 60);
    }

    protected static function nowMinutes(): int
    {
        return (Carbon::now()->hour * 60) + Carbon::now()->minute;
    }

    protected function formatTime($value, string $fallback): string
    {
        if (blank($value)) {
            return $fallback;
        }

        return Carbon::parse($value)->format('H:i');
    }
}
