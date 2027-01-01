<?php

namespace App\Exceptions\Chat;

use App\Enums\Chat\ChatAdmissionDenial;
use RuntimeException;

final class ChatAdmissionDenied extends RuntimeException
{
    public function __construct(public readonly ChatAdmissionDenial $reason)
    {
        // Internal reason is typed. A future HTTP boundary must project one opaque denial.
        parent::__construct('Chat admission unavailable.');
    }
}
