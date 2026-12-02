<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    /**
     * Appointments that were fully paid before the auto-complete rule was
     * introduced still sit in Pending/Rescheduled. Mark those settled visits
     * as completed so they no longer linger in the active list.
     *
     * Missed and cancelled visits are intentionally left untouched.
     */
    public function up(): void
    {
        DB::table('appointments')
            ->join('bills', 'bills.appointment_id', '=', 'appointments.id')
            ->whereIn('appointments.visit_status', ['pending', 'confirmed', 'rescheduled'])
            ->where('bills.payment_status', 'paid')
            ->where('bills.balance', '<=', 0)
            ->update([
                'appointments.visit_status' => 'completed',
                'appointments.updated_at' => now(),
            ]);
    }

    public function down(): void
    {
        // Status backfill is a one-way data correction.
    }
};
