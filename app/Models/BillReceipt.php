<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

// One frozen receipt snapshot per payment.
class BillReceipt extends Model
{
    protected $fillable = [
        'bill_id', 'payment_id', 'receipt_number', 'payload', 'issued_at',
    ];

    protected $casts = [
        'payload' => 'array',
        'issued_at' => 'datetime',
    ];

    public function bill()
    {
        return $this->belongsTo(Bill::class);
    }

    public function payment()
    {
        return $this->belongsTo(Payment::class);
    }
}
