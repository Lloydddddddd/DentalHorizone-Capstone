<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    /**
     * Give every existing service a usable duration so multi-service bookings
     * can reserve a realistic block of time.
     */
    public function up(): void
    {
        DB::table('services')
            ->whereNull('duration')
            ->orWhere('duration', '<=', 0)
            ->update(['duration' => 30]);
    }

    public function down(): void
    {
        // Nothing to undo: the old values were missing/invalid.
    }
};
