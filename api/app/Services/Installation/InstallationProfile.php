<?php

namespace App\Services\Installation;

use App\Enums\Installation\TeamsMode;
use App\Support\Installation\ProductProfile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;
use RuntimeException;

final class InstallationProfile
{
    public function verifyMarker(): TeamsMode
    {
        $profile = ProductProfile::current();
        $marker = $this->assertIdentity($profile);
        throw_unless((int) $marker->schema_contract === $profile['schema_contract'], RuntimeException::class, 'Installation schema contract does not match the product release. A reviewed deployment is required.');

        return TeamsMode::from($profile['teams_mode']);
    }

    public function verify(): TeamsMode
    {
        $mode = $this->verifyMarker();
        CanonicalSchema::verify($mode);
        $this->verifyProtection();

        return $mode;
    }

    public function verifyIdentity(): object
    {
        return $this->assertIdentity(ProductProfile::current());
    }

    /** @param array{manifest_version:1,product_id:string,teams_mode:string,schema_contract:int} $profile */
    private function assertIdentity(array $profile): object
    {
        throw_unless(Schema::hasTable('installation_identity'), RuntimeException::class, 'Installation identity is missing. A reviewed installation is required.');
        $rows = DB::table('installation_identity')->useWritePdo()->limit(2)->get(['id', 'product_id', 'teams_mode', 'fingerprint_version', 'identity_fingerprint', 'installation_id', 'schema_contract', 'installed_at']);
        $marker = $rows->first();
        throw_unless($rows->count() === 1 && $marker !== null && (int) $marker->id === 1
            && $marker->product_id === $profile['product_id'] && $marker->teams_mode === $profile['teams_mode']
            && (int) $marker->fingerprint_version === $profile['manifest_version']
            && is_string($marker->identity_fingerprint) && hash_equals(ProductProfile::fingerprint($profile), $marker->identity_fingerprint)
            && Str::isUuid($marker->installation_id, 7) && $marker->installed_at !== null,
            RuntimeException::class, 'Installation identity does not match the product source. A reviewed fresh installation is required.');

        return $marker;
    }

    private function verifyProtection(): void
    {
        $driver = DB::getDriverName();
        $triggers = match ($driver) {
            'pgsql' => DB::table('pg_catalog.pg_trigger')->useWritePdo()->whereRaw("tgrelid = 'installation_identity'::regclass")->whereIn('tgenabled', ['O', 'A'])->pluck('tgname')->all(),
            'sqlite' => DB::table('sqlite_master')->useWritePdo()->where('type', 'trigger')->where('tbl_name', 'installation_identity')->pluck('name')->all(),
            default => throw new RuntimeException('Unsupported database.'),
        };
        $required = $driver === 'pgsql' ? ['installation_identity_immutable'] : ['installation_identity_immutable_insert', 'installation_identity_immutable_update', 'installation_identity_immutable_delete', 'installation_identity_shape_insert', 'installation_identity_shape_update'];
        $shape = $driver !== 'pgsql' || DB::table('pg_catalog.pg_constraint')->useWritePdo()->whereRaw("conrelid = 'installation_identity'::regclass")->where('conname', 'installation_identity_shape')->where('convalidated', true)->exists();
        throw_unless($shape && array_diff($required, $triggers) === [], RuntimeException::class, 'Missing installation identity protection.');
    }
}
