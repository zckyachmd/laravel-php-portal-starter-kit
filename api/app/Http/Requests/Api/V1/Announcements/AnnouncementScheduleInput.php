<?php

namespace App\Http\Requests\Api\V1\Announcements;

use Illuminate\Http\Request;

final class AnnouncementScheduleInput
{
    /** @return array<string,mixed> */
    public function validate(Request $request, bool $commit): array
    {
        $cancel = $request->route('action') === 'cancel-schedule';
        $rules = ['revision' => $this->versionRule(), 'policy_version' => $this->versionRule(),
            'scheduled_at' => $cancel ? ['prohibited'] : ['required', 'string', 'max:25'],
            'timezone' => $cancel ? ['prohibited'] : ['required', 'string', 'max:64']];
        if ($commit) {
            $rules['review_token'] = ['required', 'string', 'size:64'];
        }

        return $request->validate($rules);
    }

    private function versionRule(): array
    {
        return ['required', 'integer:strict', 'min:1', 'max:9007199254740990'];
    }
}
