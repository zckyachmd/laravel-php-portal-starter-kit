<?php

namespace App\Chat\Admission;

use App\Chat\ChatScope;
use App\Installation\TeamsMode;
use Illuminate\Support\Str;

/** Trusted identity selected by the current-authority resolver, not a request DTO. */
final readonly class ChatParticipantIdentity
{
    public string $id;

    public function __construct(public ChatScope $scope, string $id)
    {
        $valid = $scope->mode === TeamsMode::TeamWorkspace
            ? Str::isUuid($id)
            : preg_match('/\A[1-9][0-9]{0,19}\z/D', $id) === 1;
        if (! $valid) {
            throw new ChatAdmissionDenied(ChatAdmissionDenial::ScopeDenied);
        }
        $this->id = strtolower($id);
    }
}
