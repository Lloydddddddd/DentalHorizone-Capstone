<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Service extends Model
{
    /** Fallback when a service has no duration configured. */
    public const DEFAULT_DURATION_MINUTES = 30;

    /** Price is locked during billing; only an admin can override it. */
    public const PRICING_FIXED = 'fixed';

    /** Price may be adjusted during billing to match the work performed. */
    public const PRICING_VARIABLE = 'variable';

    protected $fillable = ['name', 'description', 'price', 'duration', 'pricing_type'];

    protected $casts = [
        'duration' => 'integer',
    ];

    /**
     * Whether this service's price can be adjusted during billing.
     */
    public function isVariablePricing(): bool
    {
        return $this->pricing_type === self::PRICING_VARIABLE;
    }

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
