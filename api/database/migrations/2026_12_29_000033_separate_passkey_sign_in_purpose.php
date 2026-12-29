<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table): void {
            $table->boolean('passkey_factor_required')->default(false);
        });
        // Existing enrollments were previously mandatory after password sign-in.
        DB::table('users')->whereExists(fn ($query) => $query->selectRaw('1')->from('passkeys')->whereColumn('passkeys.user_id', 'users.id'))
            ->update(['passkey_factor_required' => true]);
    }

    public function down(): void
    {
        throw new RuntimeException('Passkey intent requires a reviewed forward-compatible recovery.');
    }
};
