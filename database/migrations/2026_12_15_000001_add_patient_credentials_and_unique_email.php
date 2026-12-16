<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('patients', function (Blueprint $table) {
            if (! Schema::hasColumn('patients', 'password')) {
                $table->string('password')->nullable()->after('email');
            }

            if (! Schema::hasColumn('patients', 'remember_token')) {
                $table->rememberToken()->after('password');
            }

            // One email identifies exactly one Patient (multiple NULLs allowed).
            // Guarded: some databases already carry this index.
            $hasEmailUnique = collect(Schema::getIndexes('patients'))
                ->contains(fn ($index) => ($index['name'] ?? null) === 'patients_email_unique');

            if (! $hasEmailUnique) {
                $table->unique('email');
            }
        });

        if (! Schema::hasTable('patient_password_reset_tokens')) {
            Schema::create('patient_password_reset_tokens', function (Blueprint $table) {
                $table->string('email')->primary();
                $table->string('token');
                $table->timestamp('created_at')->nullable();
            });
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('patient_password_reset_tokens');

        Schema::table('patients', function (Blueprint $table) {
            $table->dropUnique(['email']);

            if (Schema::hasColumn('patients', 'remember_token')) {
                $table->dropColumn('remember_token');
            }

            if (Schema::hasColumn('patients', 'password')) {
                $table->dropColumn('password');
            }
        });
    }
};
