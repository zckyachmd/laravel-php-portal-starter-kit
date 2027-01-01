<?php

namespace App\Enums\Chat;

enum ChatMessageWriteDenial: string
{
    case Unavailable = 'unavailable';
    case InvalidInput = 'invalid_input';
    case OperationConflict = 'operation_conflict';
    case RateLimited = 'rate_limited';
    case ActionUnavailable = 'action_unavailable';
    case SequenceUnavailable = 'sequence_unavailable';
}
