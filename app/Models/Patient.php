<?php

namespace App\Models;

use App\Notifications\PatientEmailChangeNotification;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Illuminate\Notifications\Notifiable;

class Patient extends Authenticatable
{
    use Notifiable;

    protected $fillable = [
        'patient_name',
        'address',
        'telephone',
        'email',
        'age',
        'occupation',
        'password',
    ];

    protected $hidden = [
        'password',
        'remember_token',
        'pending_email_token',
    ];

    protected $casts = [
        'password' => 'hashed',
        'pending_email_expires_at' => 'datetime',
    ];

    public static function normalizeEmail(?string $email): ?string
    {
        return blank($email) ? null : mb_strtolower(trim($email));
    }

    public static function findByEmail(?string $email): ?self
    {
        $normalized = self::normalizeEmail($email);

        return $normalized === null
            ? null
            : self::whereRaw('LOWER(TRIM(email)) = ?', [$normalized])->first();
    }

    /**
     * Route mail to the pending new address for email-change verification;
     * every other notification goes to the current sign-in email.
     */
    public function routeNotificationForMail(?object $notification = null): string
    {
        return $notification instanceof PatientEmailChangeNotification
            ? $notification->newEmail
            : (string) $this->email;
    }

    public function shouldReceiveActivationEmail(): bool
    {
        return filled($this->email) && blank($this->password);
    }

    public function setEmailAttribute(?string $value): void
    {
        $this->attributes['email'] = self::normalizeEmail($value) ?? $value;
    }

    public function visitHistories()
    {
        return $this->hasMany(PatientVisitHistory::class);
    }

    public function appointments()
    {
        return $this->hasMany(Appointment::class);
    }

    public function bills()
    {
        return $this->hasMany(Bill::class);
    }
}
