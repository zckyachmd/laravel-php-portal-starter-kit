<?php

namespace App\Chat\Messaging;

enum ChatMessageWriteDenial: string
{
    case Unavailable = 'unavailable';
    case InvalidInput = 'invalid_input';
    case OperationConflict = 'operation_conflict';
    case RateLimited = 'rate_limited';
    case SequenceUnavailable = 'sequence_unavailable';
}
