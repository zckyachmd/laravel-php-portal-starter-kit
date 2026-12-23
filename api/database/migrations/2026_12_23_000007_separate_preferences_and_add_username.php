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
            $table->string('username', 32)->nullable()->unique();
        });

        Schema::create('user_preferences', function (Blueprint $table): void {
            $table->foreignId('user_id')->primary();
            $table->string('locale', 8)->default('en');
            $table->string('timezone', 64)->default('Asia/Jakarta');
            $table->string('appearance', 16)->default('system');
            $table->timestamps();
        });

        DB::table('users')->select('id', 'locale', 'timezone', 'appearance')->chunkById(500, function ($users): void {
            $preferences = [];
            foreach ($users as $user) {
                DB::table('users')->where('id', $user->id)->update(['username' => 'user-'.$user->id]);
                $preferences[] = [
                    'user_id' => $user->id,
                    'locale' => $user->locale,
                    'timezone' => $user->timezone,
                    'appearance' => $user->appearance,
                    'created_at' => now(),
                    'updated_at' => now(),
                ];
            }
            DB::table('user_preferences')->insert($preferences);
        });

        Schema::table('users', function (Blueprint $table): void {
            $table->string('username', 32)->nullable(false)->change();
            $table->dropColumn(['locale', 'timezone', 'appearance']);
        });

        Schema::table('user_preferences', function (Blueprint $table): void {
            $table->foreign('user_id')->references('id')->on('users')->cascadeOnDelete();
        });
    }

    public function down(): void
    {
        Schema::table('users', function (Blueprint $table): void {
            $table->string('locale', 8)->default('en');
            $table->string('timezone', 64)->default('Asia/Jakarta');
            $table->string('appearance', 16)->default('system');
        });
        DB::table('user_preferences')->chunkById(500, function ($preferences): void {
            foreach ($preferences as $preference) {
                DB::table('users')->where('id', $preference->user_id)->update([
                    'locale' => $preference->locale,
                    'timezone' => $preference->timezone,
                    'appearance' => $preference->appearance,
                ]);
            }
        }, 'user_id');
        Schema::dropIfExists('user_preferences');
        Schema::table('users', function (Blueprint $table): void {
            $table->dropUnique(['username']);
            $table->dropColumn('username');
        });
    }
};
