<?php

use App\Modules\OperationsNavigationActivation;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Spatie\Permission\PermissionRegistrar;

return new class extends Migration
{
    public function up(): void
    {
        foreach (['activity.view', 'activity.export', 'audit.view', 'audit.export', 'analytics.view'] as $permission) {
            DB::table('permissions')->insertOrIgnore(['name' => $permission, 'guard_name' => 'web', 'created_at' => now(), 'updated_at' => now()]);
        }
        app(PermissionRegistrar::class)->forgetCachedPermissions();

        Schema::create('portal_analytics_buckets', function (Blueprint $table): void {
            $table->timestamp('bucket_start');
            $table->string('scope_key', 36);
            $table->string('module', 32);
            $table->string('operation', 64);
            $table->unsignedInteger('duration_ms');
            $table->string('result', 16);
            $table->unsignedBigInteger('requests')->default(1);
            $table->timestamp('updated_at');
            $table->unique(['bucket_start', 'scope_key', 'module', 'operation', 'duration_ms', 'result'], 'ops_analytics_bucket');
            $table->index(['scope_key', 'bucket_start', 'module'], 'ops_analytics_scope');
        });
        Schema::create('portal_analytics_adoption', function (Blueprint $table): void {
            $table->timestamp('bucket_start');
            $table->string('scope_key', 36);
            $table->string('module', 32);
            $table->string('cohort_key', 64);
            $table->unique(['bucket_start', 'scope_key', 'module', 'cohort_key'], 'ops_adoption_bucket');
            $table->index(['scope_key', 'bucket_start', 'module'], 'ops_adoption_scope');
        });
        Schema::create('portal_operations_health', function (Blueprint $table): void {
            $table->string('service', 16)->primary();
            $table->string('status', 16)->default('unavailable');
            $table->uuid('probe_id')->nullable();
            $table->string('probe_key', 64)->nullable();
            $table->timestamp('requested_at')->nullable();
            $table->timestamp('checked_at')->nullable();
        });
        Schema::create('portal_operations_exports', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignId('actor_user_id')->constrained('users')->restrictOnDelete();
            $table->uuid('workspace_team_id')->nullable();
            $table->string('scope_key', 36);
            $table->string('projection', 16);
            $table->string('state', 16);
            $table->text('encrypted_filters');
            $table->text('encrypted_csv')->nullable();
            $table->unsignedInteger('row_count')->nullable();
            $table->timestamp('expires_at');
            $table->timestamps();
            $table->index(['actor_user_id', 'expires_at']);
            $table->index(['expires_at', 'state']);
        });
        Schema::create('portal_operations_export_events', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('team_id')->nullable();
            $table->foreignId('actor_user_id')->nullable()->constrained('users')->restrictOnDelete();
            $table->uuid('export_id');
            $table->string('action', 16);
            $table->unsignedInteger('row_count')->nullable();
            $table->timestamp('created_at');
            $table->index(['team_id', 'created_at']);
            $table->index('created_at');
        });
        // Source history stays immutable. Index only existing event time and exact scope fields.
        foreach (['app_role_events', 'user_admin_events', 'account_security_event_audit', 'portal_authentication_setting_changes', 'portal_access_setting_changes', 'portal_mfa_rule_changes', 'portal_application_setting_changes', 'portal_navigation_changes', 'portal_navigation_catalog_changes', 'user_directory_export_events', 'portal_admission_events'] as $source) {
            Schema::table($source, fn (Blueprint $table) => $table->index('created_at', $source.'_ops_time'));
        }
        if (Schema::hasTable('team_events')) {
            Schema::table('team_events', fn (Blueprint $table) => $table->index(['team_id', 'created_at'], 'team_events_ops_scope_time'));
        }
        DB::transaction(fn () => app(OperationsNavigationActivation::class)->apply());
    }

    public function down(): void
    {
        throw new RuntimeException('Operations catalogue activation, event references and immutable export history require reviewed forward recovery.');
    }
};
