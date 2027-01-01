<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        $driver = DB::connection()->getDriverName();
        throw_unless(in_array($driver, ['pgsql', 'sqlite'], true), RuntimeException::class, 'Activity ledger requires verified database constraints.');

        Schema::create('activity_log', function (Blueprint $table): void {
            // Configured Spatie Activity model uses a UUIDv7 primary key.
            $table->uuid('id')->primary();
            $table->string('log_name', 64);
            $table->text('description');
            $table->string('subject_type')->nullable();
            $table->string('subject_id', 64)->nullable();
            $table->string('causer_type')->nullable();
            $table->uuid('causer_id')->nullable();
            $table->string('event', 64);
            $table->json('attribute_changes')->nullable();
            $table->json('properties')->nullable();

            $table->uuid('scope_team_id')->nullable();
            $table->string('actor_kind', 16);
            $table->string('module', 32);
            $table->string('target_type', 32);
            $table->string('target_ref', 64)->nullable();
            $table->unsignedBigInteger('revision')->nullable();
            $table->string('revision_domain', 64)->nullable();
            $table->string('outcome', 32);
            $table->boolean('activity_visible');
            $table->boolean('audit_visible');
            $table->timestamps();

            $table->index(['scope_team_id', 'created_at', 'id'], 'activity_scope_time_idx');
            $table->index(['log_name', 'event', 'created_at', 'id'], 'activity_event_time_idx');
            $table->index(['causer_type', 'causer_id', 'created_at'], 'activity_causer_time_idx');
            $table->index(['subject_type', 'subject_id', 'created_at'], 'activity_subject_time_idx');
            $table->unique(['revision_domain', 'revision'], 'activity_revision_domain_unique');
        });

        // Both supported database engines enforce the existing team lifecycle
        // invariant independently of other domains' revision counters.
        DB::statement("CREATE UNIQUE INDEX activity_team_revision_unique ON activity_log(scope_team_id, revision) WHERE log_name = 'team'");
        DB::statement("CREATE UNIQUE INDEX activity_policy_revision_unique ON activity_log(log_name, revision) WHERE log_name IN ('navigation', 'settings_app', 'settings_access')");
        // Actor/causer agreement must also be enforced by the source writer and
        // package model validation. Historical identities are not foreign keys.
        $predicate = "(actor_kind = 'account' AND causer_id IS NOT NULL AND causer_type IS NOT NULL) OR (actor_kind = 'system' AND causer_id IS NULL AND causer_type IS NULL)";
        $predicate = "($predicate) AND ((subject_type IS NULL AND subject_id IS NULL) OR (subject_type IS NOT NULL AND subject_id IS NOT NULL))";
        if ($driver === 'pgsql') {
            DB::statement("ALTER TABLE activity_log ADD CONSTRAINT activity_actor_check CHECK (($predicate) IS TRUE)");
        } else {
            foreach (['INSERT', 'UPDATE'] as $operation) {
                $trigger = 'activity_actor_'.strtolower($operation);
                $rowPredicate = str_replace(['actor_kind', 'causer_id', 'causer_type', 'subject_type', 'subject_id'], ['NEW.actor_kind', 'NEW.causer_id', 'NEW.causer_type', 'NEW.subject_type', 'NEW.subject_id'], $predicate);
                DB::unprepared("CREATE TRIGGER $trigger BEFORE $operation ON activity_log FOR EACH ROW WHEN NOT COALESCE(($rowPredicate), 0) BEGIN SELECT RAISE(ABORT, 'activity_actor_check'); END");
            }
        }
    }

    public function down(): void
    {
        throw_unless(app()->environment('testing'), RuntimeException::class, 'Restore the coherent backup for an installed database.');

        Schema::dropIfExists('activity_log');
    }
};
