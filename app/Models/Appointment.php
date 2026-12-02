<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Factories\HasFactory;

class Appointment extends Model
{
    use HasFactory;

    protected $fillable = [
        'patient_id',
        'complaint',
        'date_of_visit',
        'next_appointment',
        'visit_status',
        'debit',
        'credit',
        'balance',
        'note',
    ];

    protected $casts = [
        'date_of_visit' => 'datetime',
        'next_appointment' => 'datetime',
    ];

    public function getDateOfVisitAttribute($value)
    {
        return $value 
            ? \Carbon\Carbon::parse($value)
                ->timezone('Asia/Manila')
                ->format('M d, Y h:i A') 
            : null;
    }

    public function getNextAppointmentAttribute($value)
    {
        return $value 
            ? \Carbon\Carbon::parse($value)
                ->timezone('Asia/Manila')
                ->format('M d, Y h:i A') 
            : null;
    }

    public function patient()
    {
        return $this->belongsTo(Patient::class);
    }

    public function bill()
    {
        return $this->hasOne(Bill::class, 'appointment_id');
    }

    public function services()
    {
        return $this->belongsToMany(Service::class, 'appointment_service')
                ->withPivot('note', 'teeth')
                ->withTimestamps();
    }

    /**
     * Mirror the linked bill's money fields onto the appointment so the
     * appointment table and the billing table always show the same balance.
     */
    public function syncFinancialsFromBill(?Bill $bill = null): void
    {
        $bill = $bill ?: $this->bill()->first();

        if (! $bill) {
            return;
        }

        $this->forceFill([
            'debit' => $bill->total_amount,
            'credit' => $bill->amount_paid,
            'balance' => $bill->balance,
        ])->save();
    }

    /**
     * Push the appointment's money fields into its bill. Used when an admin
     * edits the appointment's debit/credit/balance directly.
     */
    public function syncBillFromFinancials(): void
    {
        $bill = $this->bill()->first();

        if (! $bill) {
            return;
        }

        $wasVoided = strtolower($bill->payment_status ?? '') === 'cancelled';
        $total = (float) $this->debit;
        $paid = (float) $this->credit;
        $balance = $wasVoided
            ? max(0, $total - $paid)
            : max(0, (float) $this->balance);

        $status = 'unpaid';
        if ($total <= 0 || $balance <= 0) {
            $status = 'paid';
        } elseif ($paid > 0) {
            $status = 'partial';
        }

        $bill->update([
            'total_amount' => $total,
            'amount_paid' => $paid,
            'balance' => $balance,
            'payment_status' => $status,
        ]);

        $this->syncFinancialsFromBill($bill->fresh());
    }
}
