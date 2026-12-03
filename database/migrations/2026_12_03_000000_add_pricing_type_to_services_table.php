<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('services', function (Blueprint $table) {
            // "fixed"    -> price is locked during billing (admin override only)
            // "variable" -> price may be adjusted during billing
            $table->string('pricing_type', 20)
                ->default('fixed')
                ->after('duration');
        });
    }

    public function down(): void
    {
        Schema::table('services', function (Blueprint $table) {
            $table->dropColumn('pricing_type');
        });
    }
};
