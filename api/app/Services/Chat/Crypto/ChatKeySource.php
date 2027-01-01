<?php

namespace App\Services\Chat\Crypto;

interface ChatKeySource
{
    /** Null when deployment has no verified protected key ring. Never provision implicitly. */
    public function ring(): ?ChatKeyRing;
}
