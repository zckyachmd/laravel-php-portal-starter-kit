<?php

namespace App\Exceptions\Chat;

use RuntimeException;

final class ChatCryptoUnavailable extends RuntimeException
{
    public function __construct()
    {
        parent::__construct('Chat encryption unavailable.');
    }
}
