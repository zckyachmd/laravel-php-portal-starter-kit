<?php

namespace App\Support\Chat\Spaces;

use App\Enums\Chat\ChatAdmissionDenial;
use App\Exceptions\Chat\ChatAdmissionDenied;
use App\Support\Chat\Admission\ChatAdmissionSnapshot;
use App\Support\Chat\ChatParticipantWindow;

/** Pure prospective admission math, never authorizes a caller or loads content. */
final class ChatSpaceWindow
{
    public static function first(int $highWatermark): ChatParticipantWindow
    {
        return new ChatParticipantWindow(1, $highWatermark, $highWatermark);
    }

    public static function rejoin(ChatParticipantWindow $before, ChatAdmissionSnapshot $admitted, ChatAdmissionSnapshot $current, int $highWatermark, bool $closed): ChatParticipantWindow
    {
        if (! $closed && $admitted->matches($current)) {
            throw new ChatAdmissionDenied(ChatAdmissionDenial::ReadmissionNotNeeded);
        }
        if (! $current->isMonotonicFrom($admitted) || $before->epoch >= ChatParticipantWindow::MAX_SEQUENCE || $highWatermark < $before->lastReadSequence) {
            throw new ChatAdmissionDenied(ChatAdmissionDenial::InvalidWindow);
        }

        return new ChatParticipantWindow($before->epoch + 1, $highWatermark, $highWatermark);
    }

    /** Only unchanged identity/access generations allow prospective policy readmission. */
    public static function canReadmitPolicy(ChatAdmissionSnapshot $admitted, ChatAdmissionSnapshot $current): bool
    {
        return $admitted->accessRevision === $current->accessRevision
            && $admitted->securityVersion === $current->securityVersion
            && $current->isMonotonicFrom($admitted)
            && ! $current->matches($admitted);
    }

    public static function current(ChatParticipantWindow $window, ChatAdmissionSnapshot $admitted, ChatAdmissionSnapshot $current, bool $closed, int $expectedEpoch, int $highWatermark): ChatParticipantWindow
    {
        if ($window->epoch !== $expectedEpoch) {
            throw new ChatAdmissionDenied(ChatAdmissionDenial::StaleEpoch);
        }
        if ($closed || ! $admitted->matches($current)) {
            throw new ChatAdmissionDenied(ChatAdmissionDenial::ContinuityUnproven);
        }
        if ($highWatermark < $window->lastReadSequence) {
            throw new ChatAdmissionDenied(ChatAdmissionDenial::InvalidWindow);
        }

        return $window;
    }
}
