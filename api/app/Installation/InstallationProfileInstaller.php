<?php

namespace App\Installation;

use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use RuntimeException;

final class InstallationProfileInstaller
{
    // Internal migration boundary, not an operational mode switch or public command.
    public function install(TeamsMode $mode): void
    {
        if (Schema::hasTable('portal_installation_profile')) {
            throw new RuntimeException('Installation profile already exists. Check it before running migrations.');
        }
        if ($mode === TeamsMode::TeamWorkspace && DB::table('users')->exists()) {
            throw new RuntimeException('Existing single-workspace accounts require a reviewed product migration before Teams can be installed.');
        }
        foreach (TeamSchema::TABLES as $table) {
            if (Schema::hasTable($table)) {
                throw new RuntimeException('Unexpected existing team schema. A reviewed product migration is required.');
            }
        }
        if ($mode === TeamsMode::TeamWorkspace) {
            TeamSchema::create();
        }

        Schema::create('portal_installation_profile', function (Blueprint $table): void {
            $table->unsignedTinyInteger('id')->primary();
            $table->string('teams_mode', 32);
            $table->unsignedSmallInteger('schema_contract');
            $table->timestamp('installed_at');
        });
        DB::table('portal_installation_profile')->insert([
            'id' => 1,
            'teams_mode' => $mode->value,
            'schema_contract' => ProductProfile::SCHEMA_CONTRACT,
            'installed_at' => now(),
        ]);
    }
}
