<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('patients', function (Blueprint $table) {
            if (! Schema::hasColumn('patients', 'pending_email')) {
                $table->string('pending_email')->nullable()->after('email');
            }

            if (! Schema::hasColumn('patients', 'pending_email_token')) {
                $table->string('pending_email_token', 64)->nullable()->after('pending_email');
            }

            if (! Schema::hasColumn('patients', 'pending_email_expires_at')) {
                $table->timestamp('pending_email_expires_at')->nullable()->after('pending_email_token');
            }
        });
    }

    public function down(): void
    {
        Schema::table('patients', function (Blueprint $table) {
            $columns = array_values(array_filter(
                ['pending_email', 'pending_email_token', 'pending_email_expires_at'],
                fn (string $column) => Schema::hasColumn('patients', $column)
            ));

            if ($columns !== []) {
                $table->dropColumn($columns);
            }
        });
    }
};
