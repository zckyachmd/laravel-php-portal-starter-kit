<?php

use App\Services\Installation\SchemaChecks;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('installation_identity', function (Blueprint $table): void {
            $table->unsignedTinyInteger('id')->primary();
            $table->uuid('product_id');
            $table->string('teams_mode', 32);
            $table->unsignedSmallInteger('fingerprint_version');
            $table->char('identity_fingerprint', 64);
            $table->uuid('installation_id');
            $table->unsignedSmallInteger('schema_contract');
            $table->timestamp('installed_at');
        });
        $digest = DB::getDriverName() === 'pgsql'
            ? "{row}identity_fingerprint ~ '^[0-9a-f]{64}$'"
            : "length({row}identity_fingerprint) = 64 AND {row}identity_fingerprint NOT GLOB '*[^0-9a-f]*'";
        SchemaChecks::strictCheck('installation_identity', 'installation_identity_shape', "{row}id = 1 AND {row}teams_mode IN ('single_workspace', 'team_workspace') AND {row}fingerprint_version = 1 AND {row}schema_contract BETWEEN 1 AND 32767 AND ($digest)");
        if (DB::getDriverName() === 'pgsql') {
            DB::unprepared("CREATE FUNCTION protect_installation_identity() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Installation identity is immutable'; END; $$");
            DB::unprepared('CREATE TRIGGER installation_identity_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON installation_identity FOR EACH STATEMENT EXECUTE FUNCTION protect_installation_identity()');
        } else {
            DB::unprepared("CREATE TRIGGER installation_identity_immutable_insert BEFORE INSERT ON installation_identity WHEN EXISTS (SELECT 1 FROM installation_identity) BEGIN SELECT RAISE(ABORT, 'Installation identity already exists'); END");
            foreach (['UPDATE', 'DELETE'] as $operation) {
                $trigger = 'installation_identity_immutable_'.strtolower($operation);
                DB::unprepared("CREATE TRIGGER $trigger BEFORE $operation ON installation_identity BEGIN SELECT RAISE(ABORT, 'Installation identity is immutable'); END");
            }
        }
    }

    public function down(): void
    {
        throw_unless(app()->environment('testing'), RuntimeException::class, 'Restore the coherent backup for an installed database.');
        Schema::dropIfExists('installation_identity');
        if (DB::getDriverName() === 'pgsql') {
            DB::unprepared('DROP FUNCTION protect_installation_identity()');
        }
    }
};
