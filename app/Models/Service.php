<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Service extends Model
{
    /** Fallback when a service has no duration configured. */
    public const DEFAULT_DURATION_MINUTES = 30;

    protected $fillable = ['name', 'description', 'price', 'duration'];

    protected $casts = [
        'duration' => 'integer',
    ];

    public function appointments()
    {
        return $this->belongsToMany(Appointment::class, 'appointment_service')
                    ->withPivot('note', 'teeth')
                    ->withTimestamps();
    }

    /**
     * Duration used for availability math, in minutes.
     */
    public function effectiveDuration(): int
    {
        $duration = (int) ($this->duration ?? 0);

        return $duration > 0 ? $duration : self::DEFAULT_DURATION_MINUTES;
    }
}
