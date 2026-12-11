<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('bill_items', function (Blueprint $table) {
            // True for lines added through Adjust Bill after the original
            // booking. These (and only these) may be deleted again from
            // Adjust Bill; original appointment lines stay locked.
            $table->boolean('is_added_service')->default(false)->after('subtotal');
        });
    }

    public function down(): void
    {
        Schema::table('bill_items', function (Blueprint $table) {
            $table->dropColumn('is_added_service');
        });
    }
};
