<?php

namespace App\Installation;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use RuntimeException;

final class InstallationProfile
{
    // Normal callers can verify only against the profile selected in product source.
    public function verifyMarker(): TeamsMode
    {
        return $this->assertMarker(ProductProfile::TEAMS_MODE);
    }

    public function verify(): TeamsMode
    {
        $mode = $this->verifyMarker();
        foreach (TeamSchema::TABLES as $table) {
            if (Schema::hasTable($table) !== ($mode === TeamsMode::TeamWorkspace)) {
                throw new RuntimeException('Installation team schema does not match the product source.');
            }
        }

        return $mode;
    }

    private function assertMarker(TeamsMode $expected): TeamsMode
    {
        if (! Schema::hasTable('portal_installation_profile')) {
            throw new RuntimeException('Installation profile is missing. Run the reviewed installation migration.');
        }
        $marker = DB::table('portal_installation_profile')->useWritePdo()->where('id', 1)->first();
        if ($marker === null || $marker->teams_mode !== $expected->value
            || (int) $marker->schema_contract !== ProductProfile::SCHEMA_CONTRACT) {
            throw new RuntimeException('Installation profile does not match the product source. A reviewed product migration is required.');
        }

        return $expected;
    }
}
