<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    /**
     * Bills that belong to appointments cancelled before this change still
     * carry an outstanding balance. Void them so the Billing page no longer
     * shows cancelled visits as collectible.
     */
    public function up(): void
    {
        DB::table('bills')
            ->join('appointments', 'bills.appointment_id', '=', 'appointments.id')
            ->whereIn('appointments.visit_status', ['cancelled', 'canceled'])
            ->update([
                'bills.balance' => 0,
                'bills.payment_status' => 'cancelled',
                'bills.updated_at' => now(),
            ]);
    }

    public function down(): void
    {
        // Voiding is a one-way data correction; amounts remain stored on the
        // bill so they can be restored manually if needed.
    }
};
