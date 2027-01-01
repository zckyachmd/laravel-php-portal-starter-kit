<?php

namespace App\Support\Chat;

use App\Enums\Installation\TeamsMode;
use App\Support\CanonicalUserId;
use Illuminate\Support\Str;
use InvalidArgumentException;

/** Canonical pair identity only; eligibility of both members is a separate check. */
final class ChatDirectPair
{
    /** @return array{0:string,1:string} */
    public static function canonical(ChatScope $scope, string $first, string $second): array
    {
        if ($scope->mode === TeamsMode::TeamWorkspace) {
            if (! Str::isUuid($first) || ! Str::isUuid($second)) {
                throw new InvalidArgumentException('Invalid chat participant pair.');
            }
            $first = strtolower($first);
            $second = strtolower($second);
        } elseif (! CanonicalUserId::valid($first) || ! CanonicalUserId::valid($second)) {
            throw new InvalidArgumentException('Invalid chat participant pair.');
        }

        if ($first === $second) {
            throw new InvalidArgumentException('Invalid chat participant pair.');
        }

        return strcmp($first, $second) < 0 ? [$first, $second] : [$second, $first];
    }
}
