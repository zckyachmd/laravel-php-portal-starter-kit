<?php

namespace App\Modules;

use App\Auth\AccessSettings;
use App\Auth\AuthenticationSettings;

/** Frozen Authentication consolidation catalogue for the one-time v3 navigation migration. */
final class UnifiedAuthenticationNavigationRegistry extends ModuleRegistry
{
    /** @return list<array{key:string,label_en:string,label_id:string,description_en:string,description_id:string,scope:string,availability:string,route_key:?string,permission:?string,permission_any_of?:list<string>,icon:string,protected:bool,shown:bool}> */
    public function modules(): array
    {
        $prior = new ActivatedAccessNavigationRegistry;
        $modules = [];
        foreach ($prior->modules() as $module) {
            if ($module['key'] === 'settings-access-registration') {
                continue;
            }
            if ($module['key'] === 'settings-authentication') {
                $module['description_en'] = 'Authentication, registration, access and account recovery policy.';
                $module['description_id'] = 'Kebijakan autentikasi, pendaftaran, akses dan pemulihan akun.';
                $module['permission'] = null;
                $module['permission_any_of'] = [AuthenticationSettings::VIEW, AccessSettings::VIEW];
            }
            $modules[] = $module;
        }

        return $modules;
    }

    /** @return list<array{id:string,kind:string,parent_id:?string,position:int,label_en:string,label_id:string,icon:?string,module_key:?string,shown:bool,locked:bool}> */
    public function defaults(): array
    {
        return array_values(array_filter((new ActivatedAccessNavigationRegistry)->defaults(), fn (array $node): bool => $node['id'] !== 'settings-access-registration'));
    }
}
