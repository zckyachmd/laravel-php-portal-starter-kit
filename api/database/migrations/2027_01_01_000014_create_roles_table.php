<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        $teams = config('permission.teams');
        $tableNames = config('permission.table_names');
        $columnNames = config('permission.column_names');

        Schema::create($tableNames['roles'], static function (Blueprint $table) use ($teams, $columnNames) {
            $table->id(); // role id
            if ($teams || config('permission.testing')) { // permission.testing is a fix for sqlite testing
                $table->unsignedBigInteger($columnNames['team_foreign_key'])->nullable();
                $table->index($columnNames['team_foreign_key'], 'roles_team_foreign_key_index');
            }
            $table->string('name');
            $table->string('guard_name');
            $table->timestamps();
            if ($teams || config('permission.testing')) {
                $table->unique([$columnNames['team_foreign_key'], 'name', 'guard_name']);
            } else {
                $table->unique(['name', 'guard_name']);
            }
            $table->string('name_key')->nullable()->unique();
            $table->text('description')->nullable();
            $table->string('system_kind', 40)->nullable()->unique();
            $table->timestamp('archived_at')->nullable();
            $table->unsignedBigInteger('version')->nullable();
            $table->unsignedBigInteger('definition_version')->nullable();
        });

        if (DB::getDriverName() === 'pgsql') {
            DB::statement("CREATE OR REPLACE FUNCTION protect_role_definition() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Defined role is protected' USING ERRCODE = '23503'; END $$");
            DB::statement('CREATE TRIGGER protect_defined_role_delete BEFORE DELETE ON roles FOR EACH ROW WHEN (OLD.name_key IS NOT NULL) EXECUTE FUNCTION protect_role_definition()');
            DB::statement('CREATE TRIGGER protect_defined_role_update BEFORE UPDATE OF id, name_key ON roles FOR EACH ROW WHEN (OLD.name_key IS NOT NULL AND (NEW.name_key IS NULL OR NEW.id <> OLD.id)) EXECUTE FUNCTION protect_role_definition()');
        } else {
            foreach (['DELETE', 'UPDATE OF id, name_key'] as $event) {
                $name = $event === 'DELETE' ? 'delete' : 'update';
                $condition = $event === 'DELETE' ? 'OLD.name_key IS NOT NULL' : 'OLD.name_key IS NOT NULL AND (NEW.name_key IS NULL OR NEW.id <> OLD.id)';
                DB::statement("CREATE TRIGGER protect_defined_role_$name BEFORE $event ON roles WHEN $condition BEGIN SELECT RAISE(ABORT, 'Defined role is protected'); END");
            }
        }
    }

    public function down(): void
    {
        throw_unless(app()->environment('testing'), RuntimeException::class, 'Restore the coherent backup for an installed database.');

        Schema::dropIfExists(config('permission.table_names.roles'));
        if (DB::getDriverName() === 'pgsql') {
            DB::statement('DROP FUNCTION IF EXISTS protect_role_definition()');
        }
    }
};
