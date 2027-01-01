<?php

use App\Enums\Installation\TeamsMode;
use App\Support\Installation\ProductProfile;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        $teams = ProductProfile::teamsMode() === TeamsMode::TeamWorkspace;

        Schema::create('invitations', function (Blueprint $table) use ($teams): void {
            $table->uuid('id')->primary();
            $table->string('scope', 8);
            $table->uuid('team_id')->nullable();
            $table->foreignId('app_role_id')->nullable()->constrained('roles')->restrictOnDelete();
            $table->uuid('team_role_id')->nullable();
            if ($teams) {
                $table->foreign('team_id')->references('id')->on('teams')->restrictOnDelete();
                $table->foreign(['team_id', 'team_role_id'])->references(['team_id', 'id'])->on('team_roles')->restrictOnDelete();
            }
            $table->foreignUuid('issuer_user_id')->constrained('users')->restrictOnDelete();
            $table->foreignUuid('recipient_user_id')->nullable()->constrained('users')->restrictOnDelete();
            $table->string('recipient_email', 255);
            $table->string('token_digest', 64)->unique();
            $table->string('state', 12)->default('pending');
            $table->string('delivery_method', 24);
            $table->string('delivery_state', 16);
            $table->unsignedBigInteger('invitation_epoch');
            $table->unsignedBigInteger('version')->default(1);
            $table->unsignedBigInteger('generation')->default(1);
            $table->unsignedBigInteger('role_version');
            $table->unsignedInteger('delivery_attempts')->default(0);
            $table->timestamp('sent_at')->nullable();
            $table->string('resolution_reason', 500)->nullable();
            $table->timestamp('expires_at');
            $table->timestamp('accepted_at')->nullable();
            $table->timestamp('resolved_at')->nullable();
            $table->timestamps();
            $table->index(['scope', 'team_id', 'created_at']);
            $table->index(['recipient_email', 'state']);
            $table->index(['recipient_user_id', 'state']);

            if ($teams) {
                $table->boolean('issuer_workspace')->default(false);
            }
            $table->string('recipient_kind', 16)->default('registered');
        });
    }

    public function down(): void
    {
        throw_unless(app()->environment('testing'), RuntimeException::class, 'Restore the coherent backup for an installed database.');

        Schema::dropIfExists('invitations');
    }
};
