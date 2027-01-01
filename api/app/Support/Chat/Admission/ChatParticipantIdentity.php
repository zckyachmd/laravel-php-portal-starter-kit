<?php

namespace App\Support\Chat\Admission;

use App\Enums\Chat\ChatAdmissionDenial;
use App\Enums\Installation\TeamsMode;
use App\Exceptions\Chat\ChatAdmissionDenied;
use App\Support\CanonicalUserId;
use App\Support\Chat\ChatScope;
use Illuminate\Support\Str;

/** Trusted identity selected by the current-authority resolver, not a request DTO. */
final readonly class ChatParticipantIdentity
{
    public string $id;

    public function __construct(public ChatScope $scope, string $id)
    {
        $valid = $scope->mode === TeamsMode::TeamWorkspace
            ? Str::isUuid($id)
            : CanonicalUserId::valid($id);
        if (! $valid) {
            throw new ChatAdmissionDenied(ChatAdmissionDenial::ScopeDenied);
        }
        $this->id = strtolower($id);
    }
}
