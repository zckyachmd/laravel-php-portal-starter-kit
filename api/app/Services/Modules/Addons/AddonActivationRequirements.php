<?php

namespace App\Services\Modules\Addons;

/** Adapter-specific additional exact application capabilities, beyond view + activate. */
interface AddonActivationRequirements
{
    /** @return list<string> Must be a subset of the add-on's explicitly registered application definitions. */
    public function additionalActivationPermissions(): array;
}
