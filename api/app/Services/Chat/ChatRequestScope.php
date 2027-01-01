<?php

namespace App\Services\Chat;

use App\Enums\Installation\TeamsMode;
use App\Enums\Modules\AddonKey;
use App\Services\Installation\InstallationProfile;
use App\Services\Modules\Addons\AddonPolicy;
use App\Support\Chat\ChatScope;

final class ChatRequestScope
{
    public function __construct(private readonly InstallationProfile $profile, private readonly AddonPolicy $policy) {}

    public function direct(?string $team): ChatScope
    {
        $this->policy->requireEnabled(AddonKey::Chat);
        $mode = $this->profile->verifyMarker();
        abort_unless(($mode === TeamsMode::TeamWorkspace) === ($team !== null), 404);

        return ChatScope::forMode($mode, $team);
    }

    public function workspace(string $team): ChatScope
    {
        $this->policy->requireEnabled(AddonKey::Chat);

        return ChatScope::forMode(TeamsMode::TeamWorkspace, $team);
    }
}
